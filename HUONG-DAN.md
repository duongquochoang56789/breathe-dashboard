# Breathe Tide — Hướng dẫn sử dụng, OAuth & Vận hành HTTPS

Bản máy chủ dùng **Node.js 24 trở lên**, không cần cài thư viện ngoài. Dữ liệu từng ID và phiên tập trung nằm trong SQLite WAL (`data/workspace.sqlite`), tách khỏi thư mục `public/`. Mỗi ID mới có không gian trống.

## 1. Chạy thử trên máy

1. Mở Terminal tại thư mục chứa `server.mjs`. Chạy kiểm thử bằng dữ liệu tạm:
   ```sh
   node test-server.mjs
   node test-restart.mjs
   node test-upgrades.mjs
   ```
2. Sinh mã mời (mỗi mã dùng 1 lần trong 24 giờ):
   ```sh
   node server.mjs invite
   ```
3. Khởi chạy server và mở [http://127.0.0.1:4173/](http://127.0.0.1:4173/):
   ```sh
   node server.mjs
   ```
4. Chọn **Dùng mã mời**, đặt ID (3–32 ký tự) và mật khẩu (12–128 ký tự).
5. Khi mở nhiều tab hoặc thiết bị cùng tài khoản, Breathe tự đồng bộ qua `BroadcastChannel` và tự gộp (3-way merge) khi xảy ra xung đột phiên bản `409`.

## 2. Quản lý tài khoản & Sao lưu

| Việc cần làm | Lệnh CLI / Thao tác |
| :--- | :--- |
| Tạo mã mời mới (24h) | `node server.mjs invite` |
| Xem danh sách tài khoản | `node server.mjs list-users` |
| Cấp mã đặt lại mật khẩu (1h) | `node server.mjs reset-token <username>` → người dùng chọn **Quên mật khẩu** ở màn hình đăng nhập |
| Thu hồi toàn bộ phiên | `node server.mjs revoke <username>` |
| Xóa tài khoản & dữ liệu | `node server.mjs revoke <username> --delete` |
| Sao lưu SQLite nóng | `node server.mjs backup` (hoặc `./scripts/backup.sh` cho cron, giữ mặc định 14 ngày) |
| Đổi mật khẩu / Xuất JSON / Đăng xuất mọi thiết bị | Mở **Thiết lập → Tài khoản & Sao lưu** ngay trong ứng dụng |

## 3. Nhạc (Spotify) và Google Calendar

- **Tệp nhạc máy cục bộ:** Dùng **Chọn tệp nhạc** ngay trên thanh hoặc màn hình tập trung.
- **OAuth trực tiếp:** Vào **Tổng quan → Tài khoản**, nhập **Spotify Client ID** / **Google OAuth Client ID** (chỉ mã công khai, tuyệt đối không nhập Client Secret). Có thể đặt sẵn mặc định trên server qua biến môi trường:
  ```sh
  SPOTIFY_CLIENT_ID=... GOOGLE_CLIENT_ID=... node server.mjs
  ```
- Bấm nút **Sao chép** ngay cạnh hai địa chỉ trong hộp thoại **Tài khoản** để dán chính xác vào:
  - **Spotify Developer Dashboard → Redirect URIs:** đúng URL Breathe hiển thị (giữ dấu `/` cuối).
  - **Google Cloud Console → Calendar API → OAuth Client (Web) → Authorized JavaScript origins:** đúng nguồn `https://...` (hoặc `http://127.0.0.1:4173`).
- Phiên OAuth chỉ giữ trong bộ nhớ tab hiện tại. Breathe chỉ đọc khung giờ bận 7 ngày trên lịch chính (không đọc tiêu đề cuộc hẹn) và không ghi ngược lên Google.

## 4. Triển khai ra Internet qua HTTPS

### Cách A — Chia sẻ nhanh bằng Cloudflare Quick Tunnel

```sh
cloudflared tunnel --url http://127.0.0.1:4173
# Lấy URL https://<slug>.trycloudflare.com rồi chạy:
PUBLIC_ORIGIN="https://<slug>.trycloudflare.com" ALLOW_LOCAL_ORIGIN=1 node server.mjs
```

### Cách B — Tên miền riêng với Caddy (khuyến nghị lâu dài)

1. Xem mẫu [Caddyfile.example](Caddyfile.example), đổi `breathe.example.com` thành tên miền thật.
2. Chạy server Node trên loopback với `PUBLIC_ORIGIN="https://breathe.example.com" ALLOW_LOCAL_ORIGIN=0 node server.mjs`.
3. Caddy tự cấp/gia hạn chứng chỉ TLS HTTPS và gửi header `X-Forwarded-Proto: https` để Breathe bật cookie `Secure` và header `Strict-Transport-Security`.

### Cách C — Docker

```sh
docker build -t breathe-dashboard .
docker run -d --name breathe \
  -p 127.0.0.1:4173:4173 \
  -e PUBLIC_ORIGIN="https://breathe.example.com" \
  -v breathe_data:/app/data \
  -v breathe_backups:/app/backups \
  breathe-dashboard
```

### Lưu ý vận hành

- Không bao giờ chia sẻ thư mục `data/`, `backups/` hoặc tệp `.sqlite` ra công khai.
- Thiết lập cron chạy `scripts/backup.sh` hằng ngày và kiểm tra khôi phục định kỳ.
- Server có giới hạn tốc độ mặc định (30 yêu cầu/15 phút/IP cho đăng nhập, đăng ký, đặt lại mật khẩu và 5 lần sai/15 phút theo ID).
