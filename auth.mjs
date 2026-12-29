import { DatabaseSync } from 'node:sqlite';
import {createAssistantProvider} from './assistant-provider.mjs';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { chmodSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const COOKIE_NAME = 'breathe_session';
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = Math.floor(SESSION_TTL_MS / 1000);
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_BLOCK_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const INVITE_TOKEN_BYTES = 32;
const SESSION_TOKEN_BYTES = 32;
const SALT_BYTES = 16;
const PASSWORD_KEY_LENGTH = 64;
const SCRYPT_OPTIONS = {
  N: 1 << 17,
  r: 8,
  p: 1,
  maxmem: 256 * 1024 * 1024
};
const USERNAME_MIN = 3;
const USERNAME_MAX = 32;
const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;

const INVALID_BODY = Symbol('invalid body');

class RegistrationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function derivePassword(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, PASSWORD_KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

async function hashPassword(password) {
  const salt = randomBytes(SALT_BYTES);
  const derived = await derivePassword(password, salt);
  return {
    salt: salt.toString('base64url'),
    hash: derived.toString('base64url')
  };
}

async function verifyPassword(password, saltText, hashText) {
  const salt = Buffer.from(saltText, 'base64url');
  const expected = Buffer.from(hashText, 'base64url');
  const actual = await derivePassword(password, salt);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function validateUsername(username) {
  if (typeof username !== 'string') return 'Tên đăng nhập không hợp lệ.';
  const length = [...username].length;
  if (length < USERNAME_MIN || length > USERNAME_MAX) {
    return 'Tên đăng nhập phải từ 3 đến 32 ký tự.';
  }
  if (username.trim() !== username || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(username)) {
    return 'Tên đăng nhập không hợp lệ.';
  }
  return null;
}

function validatePassword(password) {
  if (typeof password !== 'string') return 'Mật khẩu không hợp lệ.';
  const length = [...password].length;
  if (length < PASSWORD_MIN || length > PASSWORD_MAX) {
    return 'Mật khẩu phải từ 12 đến 128 ký tự.';
  }
  return null;
}

function usernameKeyFor(username) {
  return username.normalize('NFKC').toLowerCase();
}

function loginLimitKeyFor(username, scope = 'login') {
  return hashToken(`${scope}\n${usernameKeyFor(username)}`);
}

function parseStoredData(value) {
  if (value === null || value === undefined) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function accountFromRow(row) {
  return {
    id: row.id,
    username: row.username,
    revision: row.revision,
    data: parseStoredData(row.data_json)
  };
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  for (const [name, value] of Object.entries(extraHeaders)) {
    headers.set(name, value);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(status, error, extraHeaders = {}) {
  return jsonResponse({ error }, status, extraHeaders);
}

function methodNotAllowed(allow) {
  return errorResponse(405, 'Phương thức không được hỗ trợ.', { allow });
}

function secureSuffix(request) {
  return new URL(request.url).protocol === 'https:' ? '; Secure' : '';
}

function sessionCookie(token, request) {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secureSuffix(request)}`;
}

function expiredSessionCookie(request) {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureSuffix(request)}`;
}

function readCookie(request, name) {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const value = part.slice(index + 1).trim();
    return value || null;
  }
  return null;
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return INVALID_BODY;
  }
}

export function createStore(dbPath = ':memory:', {assistantProvider=createAssistantProvider({apiKey:process.env.OPENCODE_API_KEY,model:process.env.OPENCODE_MODEL,tier:process.env.OPENCODE_TIER||"console"})} = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      username_key TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0,
      data_json TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invites (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS login_limits (
      limit_key TEXT PRIMARY KEY,
      failures INTEGER NOT NULL,
      window_start INTEGER NOT NULL,
      blocked_until INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets(user_id);
    CREATE TABLE IF NOT EXISTS assistant_usage (
      id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, requested_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS assistant_usage_user_time ON assistant_usage(user_id,requested_at);
    CREATE INDEX IF NOT EXISTS assistant_usage_time ON assistant_usage(requested_at);
  `);

  const dummySalt = randomBytes(SALT_BYTES);
  let closed = false;

  function inTransaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      throw error;
    }
  }

  function invite() {
    const token = randomBytes(INVITE_TOKEN_BYTES).toString('base64url');
    const now = Date.now();
    db.prepare('INSERT INTO invites (token_hash, expires_at, created_at) VALUES (?, ?, ?)')
      .run(hashToken(token), now + INVITE_TTL_MS, now);
    return token;
  }

  function createResetToken(username) {
    if (typeof username !== 'string' || !username.trim()) {
      throw new Error('Tên đăng nhập không hợp lệ.');
    }
    const user = db.prepare('SELECT id, username FROM users WHERE username_key = ?')
      .get(usernameKeyFor(username.trim()));
    if (!user) {
      throw new Error(`Không tìm thấy tài khoản "${username}".`);
    }
    const token = randomBytes(INVITE_TOKEN_BYTES).toString('base64url');
    const now = Date.now();
    const expiresAt = now + RESET_TTL_MS;
    db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(hashToken(token), user.id, expiresAt, now);
    return { token, username: user.username, expiresAt };
  }

  function revokeUser(username, { deleteAccount = false } = {}) {
    if (typeof username !== 'string' || !username.trim()) {
      throw new Error('Tên đăng nhập không hợp lệ.');
    }
    const user = db.prepare('SELECT id, username FROM users WHERE username_key = ?')
      .get(usernameKeyFor(username.trim()));
    if (!user) {
      throw new Error(`Không tìm thấy tài khoản "${username}".`);
    }
    return inTransaction(() => {
      const sessionsRevoked = Number(db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id).changes);
      const resetsRevoked = Number(db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id).changes);
      let deleted = false;
      if (deleteAccount) {
        deleted = Number(db.prepare('DELETE FROM users WHERE id = ?').run(user.id).changes) === 1;
      }
      return { username: user.username, sessionsRevoked, resetsRevoked, deleted };
    });
  }

  function listUsers() {
    const now = Date.now();
    return db.prepare(`
      SELECT u.id, u.username, u.revision, u.created_at,
        (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions
      FROM users u
      ORDER BY u.created_at ASC
    `).all(now).map(row => ({
      id: row.id,
      username: row.username,
      revision: row.revision,
      created_at: row.created_at,
      active_sessions: Number(row.active_sessions)
    }));
  }

  function backup(destPath) {
    if (typeof destPath !== 'string' || !destPath.trim()) {
      throw new Error('Đường dẫn sao lưu không hợp lệ.');
    }
    const target = resolve(destPath.trim());
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    const tmpPath = `${target}.tmp-${process.pid}-${Date.now()}`;
    const escaped = tmpPath.replaceAll("'", "''");
    try {
      db.exec(`VACUUM INTO '${escaped}'`);
      chmodSync(tmpPath, 0o600);
      renameSync(tmpPath, target);
      return target;
    } catch (error) {
      try { rmSync(tmpPath, { force: true }); } catch {}
      throw error;
    }
  }

  function authenticate(request) {
    const token = readCookie(request, COOKIE_NAME);
    if (!token) return null;
    const tokenHash = hashToken(token);
    const row = db.prepare(`
      SELECT s.expires_at, u.id, u.username, u.revision, u.data_json
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(tokenHash);
    if (!row) return null;
    if (row.expires_at <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    return row;
  }

  function recordLoginFailure(limitKey, now) {
    const current = db.prepare('SELECT failures, window_start, blocked_until FROM login_limits WHERE limit_key = ?').get(limitKey);
    if (current && current.blocked_until > now) return;
    let failures = 1;
    let windowStart = now;
    if (current && now - current.window_start < LOGIN_WINDOW_MS) {
      failures = current.failures + 1;
      windowStart = current.window_start;
    }
    const blockedUntil = failures >= LOGIN_MAX_FAILURES ? now + LOGIN_BLOCK_MS : 0;
    db.prepare(`
      INSERT INTO login_limits (limit_key, failures, window_start, blocked_until)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(limit_key) DO UPDATE SET
        failures = excluded.failures,
        window_start = excluded.window_start,
        blocked_until = excluded.blocked_until
    `).run(limitKey, failures, windowStart, blockedUntil);
  }

  async function register(request) {
    const body = await readJsonBody(request);
    if (!isRecord(body)) return errorResponse(400, 'Dữ liệu gửi lên không hợp lệ.');
    if (typeof body.invite !== 'string' || body.invite.length === 0) {
      return errorResponse(400, 'Mã mời không hợp lệ hoặc đã hết hạn.');
    }
    const usernameProblem = validateUsername(body.username);
    if (usernameProblem) return errorResponse(400, usernameProblem);
    const passwordProblem = validatePassword(body.password);
    if (passwordProblem) return errorResponse(400, passwordProblem);

    const inviteHash = hashToken(body.invite);
    const now = Date.now();
    const inviteRow = db.prepare('SELECT used_at, expires_at FROM invites WHERE token_hash = ?').get(inviteHash);
    if (!inviteRow || inviteRow.used_at !== null || inviteRow.expires_at <= now) {
      return errorResponse(400, 'Mã mời không hợp lệ hoặc đã hết hạn.');
    }

    const usernameKey = usernameKeyFor(body.username);
    const existing = db.prepare('SELECT 1 AS present FROM users WHERE username_key = ?').get(usernameKey);
    if (existing) return errorResponse(409, 'Tên đăng nhập đã được sử dụng.');

    const { salt, hash } = await hashPassword(body.password);
    const userId = randomUUID();
    const sessionToken = randomBytes(SESSION_TOKEN_BYTES).toString('base64url');

    try {
      inTransaction(() => {
        const at = Date.now();
        const consumed = db.prepare('UPDATE invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
          .run(at, inviteHash, at);
        if (Number(consumed.changes) !== 1) throw new RegistrationError('INVITE');
        const created = db.prepare(`
          INSERT INTO users (id, username, username_key, password_salt, password_hash, revision, data_json, created_at)
          VALUES (?, ?, ?, ?, ?, 0, NULL, ?)
          ON CONFLICT(username_key) DO NOTHING
        `).run(userId, body.username, usernameKey, salt, hash, at);
        if (Number(created.changes) !== 1) throw new RegistrationError('USERNAME');
        db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
          .run(hashToken(sessionToken), userId, at + SESSION_TTL_MS, at);
      });
    } catch (error) {
      if (error instanceof RegistrationError) {
        if (error.code === 'INVITE') {
          return errorResponse(400, 'Mã mời không hợp lệ hoặc đã hết hạn.');
        }
        return errorResponse(409, 'Tên đăng nhập đã được sử dụng.');
      }
      throw error;
    }

    return jsonResponse({
      id: userId,
      username: body.username,
      revision: 0,
      data: null
    }, 200, {
      'set-cookie': sessionCookie(sessionToken, request)
    });
  }

  async function login(request) {
    const body = await readJsonBody(request);
    if (!isRecord(body) || typeof body.username !== 'string' || typeof body.password !== 'string') {
      return errorResponse(400, 'Dữ liệu gửi lên không hợp lệ.');
    }
    if (body.username.length === 0 || body.password.length === 0) {
      return errorResponse(400, 'Tên đăng nhập và mật khẩu là bắt buộc.');
    }

    const now = Date.now();
    const limitKey = loginLimitKeyFor(body.username);
    const limit = db.prepare('SELECT blocked_until FROM login_limits WHERE limit_key = ?').get(limitKey);
    if (limit && limit.blocked_until > now) {
      const retryAfter = Math.max(1, Math.ceil((limit.blocked_until - now) / 1000));
      return errorResponse(429, 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau.', {
        'retry-after': String(retryAfter)
      });
    }

    const user = db.prepare(`
      SELECT id, username, revision, data_json, password_salt, password_hash
      FROM users
      WHERE username_key = ?
    `).get(usernameKeyFor(body.username));

    let valid = false;
    if (user) {
      valid = await verifyPassword(body.password, user.password_salt, user.password_hash);
    } else {
      await derivePassword(body.password, dummySalt);
    }

    if (!valid) {
      recordLoginFailure(limitKey, Date.now());
      return errorResponse(401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
    }

    db.prepare('DELETE FROM login_limits WHERE limit_key = ?').run(limitKey);
    const sessionToken = randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
    const at = Date.now();
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(hashToken(sessionToken), user.id, at + SESSION_TTL_MS, at);

    return jsonResponse(accountFromRow(user), 200, {
      'set-cookie': sessionCookie(sessionToken, request)
    });
  }

  function me(request) {
    const session = authenticate(request);
    if (!session) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
    return jsonResponse(accountFromRow(session));
  }

  async function saveData(request) {
    const session = authenticate(request);
    if (!session) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
    if (request.headers.get('x-breathe-user') !== session.id) {
      return errorResponse(403, 'Phiên đăng nhập không khớp với người dùng.');
    }

    const body = await readJsonBody(request);
    if (!isRecord(body)) return errorResponse(400, 'Dữ liệu gửi lên không hợp lệ.');
    if (!Number.isSafeInteger(body.revision) || body.revision < 0) {
      return errorResponse(400, 'Phiên bản dữ liệu không hợp lệ.');
    }
    if (!isRecord(body.data) || !hasOwn(body.data, 'planner') || !hasOwn(body.data, 'flow')) {
      return errorResponse(400, 'Dữ liệu phải gồm planner và flow.');
    }

    let snapshot;
    try {
      snapshot = JSON.stringify({
        planner: body.data.planner,
        flow: body.data.flow
      });
    } catch {
      return errorResponse(400, 'Dữ liệu gửi lên không hợp lệ.');
    }

    const current = db.prepare('SELECT revision, data_json FROM users WHERE id = ?').get(session.id);
    if (!current) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
    if (body.revision !== current.revision) {
      return jsonResponse({
        error: 'Dữ liệu đã thay đổi. Đang đồng bộ lại.',
        revision: current.revision,
        data: parseStoredData(current.data_json)
      }, 409);
    }

    const nextRevision = current.revision + 1;
    const saved = db.prepare('UPDATE users SET data_json = ?, revision = ? WHERE id = ? AND revision = ?')
      .run(snapshot, nextRevision, session.id, body.revision);
    if (Number(saved.changes) !== 1) {
      const latest = db.prepare('SELECT revision, data_json FROM users WHERE id = ?').get(session.id);
      if (!latest) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
      return jsonResponse({
        error: 'Dữ liệu đã thay đổi. Đang đồng bộ lại.',
        revision: latest.revision,
        data: parseStoredData(latest.data_json)
      }, 409);
    }
    return jsonResponse({ revision: nextRevision });
  }

  async function resetPassword(request) {
    const body = await readJsonBody(request);
    if (!isRecord(body) || typeof body.username !== 'string' || typeof body.token !== 'string' || typeof body.newPassword !== 'string') {
      return errorResponse(400, 'Dữ liệu gửi lên không hợp lệ.');
    }
    if (!body.username.trim() || !body.token.trim()) {
      return errorResponse(400, 'Tên đăng nhập và mã đặt lại là bắt buộc.');
    }
    const passwordProblem = validatePassword(body.newPassword);
    if (passwordProblem) return errorResponse(400, passwordProblem);

    const now = Date.now();
    const resetLimitKey = loginLimitKeyFor(body.username, 'reset');
    const limit = db.prepare('SELECT blocked_until FROM login_limits WHERE limit_key = ?').get(resetLimitKey);
    if (limit && limit.blocked_until > now) {
      const retryAfter = Math.max(1, Math.ceil((limit.blocked_until - now) / 1000));
      return errorResponse(429, 'Quá nhiều lần thử đặt lại mật khẩu. Vui lòng thử lại sau.', {
        'retry-after': String(retryAfter)
      });
    }

    const user = db.prepare('SELECT id, username, revision, data_json FROM users WHERE username_key = ?')
      .get(usernameKeyFor(body.username));
    const tokenHash = hashToken(body.token.trim());
    const resetRow = user
      ? db.prepare('SELECT user_id, used_at, expires_at FROM password_resets WHERE token_hash = ?').get(tokenHash)
      : null;

    if (!user || !resetRow || resetRow.user_id !== user.id || resetRow.used_at !== null || resetRow.expires_at <= now) {
      recordLoginFailure(resetLimitKey, Date.now());
      return errorResponse(400, 'Mã đặt lại không hợp lệ hoặc đã hết hạn.');
    }

    const { salt, hash } = await hashPassword(body.newPassword);
    const sessionToken = randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
    try {
      inTransaction(() => {
        const at = Date.now();
        const consumed = db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND user_id = ? AND used_at IS NULL AND expires_at > ?')
          .run(at, tokenHash, user.id, at);
        if (Number(consumed.changes) !== 1) throw new RegistrationError('RESET');
        db.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?')
          .run(salt, hash, user.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
        db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(user.id);
        db.prepare('DELETE FROM login_limits WHERE limit_key IN (?, ?)')
          .run(resetLimitKey, loginLimitKeyFor(user.username, 'login'));
        db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
          .run(hashToken(sessionToken), user.id, at + SESSION_TTL_MS, at);
      });
    } catch (error) {
      if (error instanceof RegistrationError && error.code === 'RESET') {
        recordLoginFailure(resetLimitKey, Date.now());
        return errorResponse(400, 'Mã đặt lại không hợp lệ hoặc đã hết hạn.');
      }
      throw error;
    }

    return jsonResponse(accountFromRow(user), 200, {
      'set-cookie': sessionCookie(sessionToken, request)
    });
  }

  async function changePassword(request) {
    const session = authenticate(request);
    if (!session) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
    if (request.headers.get('x-breathe-user') !== session.id) {
      return errorResponse(403, 'Phiên đăng nhập không khớp với người dùng.');
    }

    const body = await readJsonBody(request);
    if (!isRecord(body) || typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string') {
      return errorResponse(400, 'Dữ liệu gửi lên không hợp lệ.');
    }
    if (!body.currentPassword) {
      return errorResponse(400, 'Mật khẩu hiện tại là bắt buộc.');
    }
    const passwordProblem = validatePassword(body.newPassword);
    if (passwordProblem) return errorResponse(400, passwordProblem);

    const user = db.prepare('SELECT id, password_salt, password_hash FROM users WHERE id = ?').get(session.id);
    if (!user) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
    const valid = await verifyPassword(body.currentPassword, user.password_salt, user.password_hash);
    if (!valid) return errorResponse(401, 'Mật khẩu hiện tại không đúng.');

    const { salt, hash } = await hashPassword(body.newPassword);
    const nextSessionToken = randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
    inTransaction(() => {
      const at = Date.now();
      db.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?')
        .run(salt, hash, session.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(session.id);
      db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
        .run(hashToken(nextSessionToken), session.id, at + SESSION_TTL_MS, at);
    });

    return jsonResponse({ ok: true }, 200, {
      'set-cookie': sessionCookie(nextSessionToken, request)
    });
  }

  function logoutAll(request) {
    const session = authenticate(request);
    if (!session) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
    if (request.headers.get('x-breathe-user') !== session.id) {
      return errorResponse(403, 'Phiên đăng nhập không khớp với người dùng.');
    }
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(session.id);
    return jsonResponse({ ok: true }, 200, {
      'set-cookie': expiredSessionCookie(request)
    });
  }

  function exportData(request) {
    const session = authenticate(request);
    if (!session) return errorResponse(401, 'Bạn cần đăng nhập để tiếp tục.');
    const safeName = String(session.username).replace(/[^a-zA-Z0-9_-]/g, '_') || 'user';
    return jsonResponse({
      exportedAt: new Date().toISOString(),
      username: session.username,
      revision: session.revision,
      data: parseStoredData(session.data_json)
    }, 200, {
      'content-disposition': `attachment; filename="breathe-backup-${safeName}.json"`
    });
  }

  function logout(request) {
    const token = readCookie(request, COOKIE_NAME);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    return jsonResponse({ ok: true }, 200, {
      'set-cookie': expiredSessionCookie(request)
    });
  }


  function reserveAssistantRequest(userId, now) {
    return inTransaction(()=>{
      db.prepare('DELETE FROM assistant_usage WHERE requested_at < ?').run(now-86400000);
      const daily=db.prepare('SELECT COUNT(*) AS n FROM assistant_usage WHERE user_id = ?').get(userId).n;
      const burst=db.prepare('SELECT COUNT(*) AS n FROM assistant_usage WHERE user_id = ? AND requested_at >= ?').get(userId,now-60000).n;
      const total=db.prepare('SELECT COUNT(*) AS n FROM assistant_usage').get().n;
      if(daily>=30||burst>=5||total>=200)return false;
      db.prepare('INSERT INTO assistant_usage(user_id,requested_at) VALUES (?,?)').run(userId,now);
      return true;
    });
  }

  async function assistantChat(request) {
    const session=authenticate(request);
    if(!session)return errorResponse(401,'Bạn cần đăng nhập.');
    if(request.headers.get('x-breathe-user')!==session.id)return errorResponse(403,'Phiên đăng nhập không khớp.');
    const input=await readJsonBody(request);
    if(!isRecord(input)||typeof input.question!=='string'||!input.question.trim()||input.question.length>1000)
      return errorResponse(400,'Nhập câu hỏi tối đa 1000 ký tự.');
    const now=Date.now();
    if(!assistantProvider.configured)return jsonResponse({mode:'local',reason:'not_configured',answer:null});
    if(!reserveAssistantRequest(session.id,now))return jsonResponse({mode:'local',reason:'rate_limit',answer:null});
    const result=await assistantProvider.ask(input.question,parseStoredData(session.data_json),now);
    if(authenticate(request)?.id!==session.id)return errorResponse(401,'Phiên đã hết hạn.');
    return jsonResponse(result);
  }

  async function handle(request) {
    try {
      const { pathname } = new URL(request.url);
      const method = request.method.toUpperCase();

      if (pathname === '/api/assistant/chat') {
        if (method !== 'POST') return methodNotAllowed('POST');
        return await assistantChat(request);
      }
      if (pathname === '/api/health') {
        if (method !== 'GET') return methodNotAllowed('GET');
        return jsonResponse({ ok: true, status: 'healthy' });
      }
      if (pathname === '/api/register') {
        if (method !== 'POST') return methodNotAllowed('POST');
        return await register(request);
      }
      if (pathname === '/api/login') {
        if (method !== 'POST') return methodNotAllowed('POST');
        return await login(request);
      }
      if (pathname === '/api/reset-password') {
        if (method !== 'POST') return methodNotAllowed('POST');
        return await resetPassword(request);
      }
      if (pathname === '/api/change-password') {
        if (method !== 'POST') return methodNotAllowed('POST');
        return await changePassword(request);
      }
      if (pathname === '/api/me') {
        if (method !== 'GET') return methodNotAllowed('GET');
        return me(request);
      }
      if (pathname === '/api/data') {
        if (method !== 'PUT') return methodNotAllowed('PUT');
        return await saveData(request);
      }
      if (pathname === '/api/export') {
        if (method !== 'GET') return methodNotAllowed('GET');
        return exportData(request);
      }
      if (pathname === '/api/logout') {
        if (method !== 'POST') return methodNotAllowed('POST');
        return logout(request);
      }
      if (pathname === '/api/logout-all') {
        if (method !== 'POST') return methodNotAllowed('POST');
        return logoutAll(request);
      }
      return errorResponse(404, 'Không tìm thấy.');
    } catch {
      return errorResponse(500, 'Đã xảy ra lỗi máy chủ.');
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    db.close();
  }

  return { handle, invite, createResetToken, revokeUser, listUsers, backup, close };
}
