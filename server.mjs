import {createServer} from 'node:http';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFile,mkdir} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {createStore} from './auth.mjs';

const cap=12*1024*1024;
const types={mp3:'audio/mpeg',js:'text/javascript; charset=utf-8',html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',ttf:'font/ttf',jpg:'image/jpeg',png:'image/png',txt:'text/plain; charset=utf-8',svg:'image/svg+xml',xml:'application/xml; charset=utf-8',webmanifest:'application/manifest+json; charset=utf-8',ico:'image/x-icon'};
const error=(status,message)=>Response.json({error:message},{status});

const IP_WINDOW_MS=15*60*1000;
const IP_MAX_AUTH=30;
const RATE_LIMITED_PATHS=new Set(['/api/login','/api/register','/api/reset-password']);

function createIpLimiter({windowMs=IP_WINDOW_MS,max=IP_MAX_AUTH}={}){
  const buckets=new Map();
  return ip=>{
    const now=Date.now();
    if(buckets.size>5000){
      for(const [k,list] of buckets){
        const kept=list.filter(t=>now-t<windowMs);
        if(kept.length)buckets.set(k,kept);
        else buckets.delete(k);
      }
    }
    const list=(buckets.get(ip)||[]).filter(t=>now-t<windowMs);
    if(list.length>=max){
      buckets.set(ip,list);
      return Math.max(1,Math.ceil((list[0]+windowMs-now)/1000));
    }
    list.push(now);
    buckets.set(ip,list);
    return 0;
  };
}

function parseOrigins(origin,allowedOrigins){
  const raw=Array.isArray(allowedOrigins)&&allowedOrigins.length?allowedOrigins:[origin];
  const allowedSet=new Set();
  const hostMap=new Map();
  for(const entry of raw){
    const normalized=new URL(entry).origin;
    const host=new URL(normalized).host;
    allowedSet.add(normalized);
    if(!hostMap.has(host))hostMap.set(host,new Set());
    hostMap.get(host).add(normalized);
  }
  return {allowedSet,hostMap};
}

function resolveRequestOrigin(req,hostMap,allowedSet){
  const host=String(req.headers.host||'').trim();
  if(!host||!hostMap.has(host))return null;
  const candidates=hostMap.get(host);
  const forwarded=String(req.headers['x-forwarded-proto']||'').split(',')[0].trim().toLowerCase();
  if(forwarded==='https'||forwarded==='http'){
    const candidate=`${forwarded}://${host}`;
    if(allowedSet.has(candidate))return candidate;
  }
  const preferredHttp=`http://${host}`;
  const preferredHttps=`https://${host}`;
  if(candidates.has(preferredHttps)&&!candidates.has(preferredHttp))return preferredHttps;
  if(candidates.has(preferredHttp))return preferredHttp;
  return [...candidates][0];
}

function clientIp(req){
  const remote=req.socket?.remoteAddress||'unknown';
  const isLoopback=remote==='127.0.0.1'||remote==='::1'||remote==='::ffff:127.0.0.1';
  if(isLoopback){
    const cf=req.headers['cf-connecting-ip'];
    if(typeof cf==='string'&&cf.trim())return cf.trim();
    const xff=req.headers['x-forwarded-for'];
    if(typeof xff==='string'&&xff.trim())return xff.split(',')[0].trim();
  }
  return remote;
}

export function createApp({dbPath=':memory:',origin='http://127.0.0.1:4173',allowedOrigins,publicConfig={}}={}){
  const {allowedSet,hostMap}=parseOrigins(origin,allowedOrigins);
  const configPayload={
    spotifyClientId:String(publicConfig.spotifyClientId||'').trim(),
    googleClientId:String(publicConfig.googleClientId||'').trim()
  };
  const store=createStore(dbPath);
  async function handle(req){
    const url=new URL(req.url),path=url.pathname;
    if(!allowedSet.has(url.origin))return error(403,'Địa chỉ không hợp lệ.');
    if(path==='/api/config'){
      if(req.method!=='GET')return error(405,'Chỉ hỗ trợ GET.');
      return Response.json(configPayload,{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
    }
    if(path.startsWith('/api/')){
      if(req.method!=='GET'){
        if(req.headers.get('origin')!==url.origin)return error(403,'Sai nguồn gửi.');
        if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return error(415,'Cần dữ liệu JSON.');
        if(+req.headers.get('content-length')>cap)return error(413,'Dữ liệu quá lớn.');
      }
      return store.handle(req);
    }
    if(req.method!=='GET')return error(405,'Chỉ hỗ trợ GET.');
    const file=path==='/'?'index.html':path.slice(1),type=types[file.split('.').pop()];
    if(!type||!/^(assets\/)?[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file))return error(404,'Không tìm thấy.');
    try{
      let data=await readFile(new URL('./public/'+file,import.meta.url));
      if(file==='app.js')data=data.toString().replace(/function seed\(\) \{[\s\S]*?function loadState\(\)/,'function seed(){return blankState()}\nfunction loadState()');
      if(file==='studio.js')data=data.toString().replace(/<a class="nct-fav".*?<\/a>/g,'');
      return new Response(data,{headers:{'Content-Type':type,'Cache-Control':'no-cache'}});
    }catch{return error(404,'Không tìm thấy.');}
  }
  return {
    handle,
    invite:store.invite,
    createResetToken:store.createResetToken,
    revokeUser:store.revokeUser,
    listUsers:store.listUsers,
    backup:store.backup,
    close:store.close,
    allowedOrigins:[...allowedSet],
    resolveOrigin:req=>resolveRequestOrigin(req,hostMap,allowedSet)
  };
}

function timestampForBackup(){
  const d=new Date();
  const p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  process.umask(0o077);
  const port=Number(process.env.PORT||4173);
  const localOrigin=`http://127.0.0.1:${port}`;
  const configuredOrigins=String(process.env.PUBLIC_ORIGIN||'')
    .split(',')
    .map(s=>s.trim())
    .filter(Boolean)
    .map(s=>new URL(s).origin);
  const allowLocal=process.env.ALLOW_LOCAL_ORIGIN!=='0';
  const origins=configuredOrigins.length
    ?[...configuredOrigins,...(allowLocal?[localOrigin]:[])]
    :[localOrigin];
  const primaryOrigin=origins[0];
  const publicConfig={
    spotifyClientId:process.env.SPOTIFY_CLIENT_ID||'',
    googleClientId:process.env.GOOGLE_CLIENT_ID||''
  };
  // Managed hosts: BREATHE_DATA_DIR must be absolute; DB and backups live there.
  const envDataDir=String(process.env.BREATHE_DATA_DIR||'').trim();
  if(envDataDir&&!isAbsolute(envDataDir)){
    console.error('BREATHE_DATA_DIR phải là đường dẫn tuyệt đối.');
    process.exit(1);
  }
  const dataDir=envDataDir||fileURLToPath(new URL('./data/',import.meta.url));
  // Managed hosts: bind publicly only with explicit HTTPS PUBLIC_ORIGIN and ALLOW_LOCAL_ORIGIN=0.
  const securePublicOrigin=configuredOrigins.length>0&&configuredOrigins.every(o=>o.startsWith('https://'));
  const bind=process.env.BREATHE_BIND==='0.0.0.0'&&securePublicOrigin&&!allowLocal?'0.0.0.0':'127.0.0.1';
  await mkdir(dataDir,{recursive:true,mode:0o700});
  const dbPath=join(dataDir,'workspace.sqlite');
  const app=createApp({origin:primaryOrigin,allowedOrigins:origins,publicConfig,dbPath});
  const cmd=process.argv[2];
  try{
    if(cmd==='invite'){
      console.log(app.invite());
      app.close();
    }else if(cmd==='reset-token'){
      const username=process.argv[3];
      if(!username)throw new Error('Cú pháp: node server.mjs reset-token <username>');
      const info=app.createResetToken(username);
      console.log(JSON.stringify(info,null,2));
      app.close();
    }else if(cmd==='revoke'){
      const username=process.argv[3];
      if(!username)throw new Error('Cú pháp: node server.mjs revoke <username> [--delete]');
      const deleteAccount=process.argv.includes('--delete');
      const result=app.revokeUser(username,{deleteAccount});
      console.log(JSON.stringify(result,null,2));
      app.close();
    }else if(cmd==='list-users'){
      const users=app.listUsers();
      console.log(JSON.stringify(users,null,2));
      app.close();
    }else if(cmd==='backup'){
      const dest=process.argv[3]||join(envDataDir?join(dataDir,'backups'):fileURLToPath(new URL('./backups/',import.meta.url)),`workspace-${timestampForBackup()}.sqlite`);
      const saved=app.backup(dest);
      console.log(saved);
      app.close();
    }else{
      const checkIp=createIpLimiter();
      const server=createServer(async(req,res)=>{
        try{
          const resolvedOrigin=app.resolveOrigin(req);
          if(!resolvedOrigin){res.writeHead(403);res.end();return}
          const reqPath=new URL(req.url,resolvedOrigin).pathname;
          if(req.method==='POST'&&RATE_LIMITED_PATHS.has(reqPath)){
            const retryAfter=checkIp(clientIp(req));
            if(retryAfter>0){
              res.writeHead(429,{'Content-Type':'application/json','Retry-After':String(retryAfter),'Cache-Control':'no-store'});
              res.end(JSON.stringify({error:'Quá nhiều yêu cầu từ địa chỉ này. Vui lòng thử lại sau.'}));
              return;
            }
          }
          let size=0,chunks=[];
          for await(const chunk of req){
            size+=chunk.length;
            if(size>cap){
              res.writeHead(413,{'Content-Type':'application/json'});
              res.end(JSON.stringify({error:'Tối đa 12 MB.'}));
              return;
            }
            chunks.push(chunk);
          }
          const r=await app.handle(new Request(resolvedOrigin+req.url,{method:req.method,headers:req.headers,body:size?Buffer.concat(chunks):undefined}));
          const securityHeaders={
            'X-Frame-Options':'DENY',
            'Referrer-Policy':'no-referrer',
            'X-Content-Type-Options':'nosniff',
            'Cache-Control':'no-store'
          };
          if(resolvedOrigin.startsWith('https:')){
            securityHeaders['Strict-Transport-Security']='max-age=31536000; includeSubDomains';
          }
          res.writeHead(r.status,{...securityHeaders,...Object.fromEntries(r.headers)});
          res.end(Buffer.from(await r.arrayBuffer()));
        }catch{res.writeHead(400);res.end();}
      });
      server.on('error',e=>{console.error(e.message);process.exitCode=1;});
      server.listen(port,bind,()=>console.log('Breathe · '+app.allowedOrigins.join(' , ')));
      server.on('close',app.close);
    }
  }catch(err){
    console.error(err.message||err);
    app.close();
    process.exitCode=1;
  }
}
