# Breathe

Không gian làm việc cá nhân kết hợp việc cần làm, mục tiêu, thói quen, lịch, đồng hồ tập trung và âm nhạc. Thuần Vanilla JS/CSS + Node.js 24+ `node:sqlite` (0 thư viện npm).

**Dùng ngay trực tuyến (GitHub Pages 24/7):** [https://breathe.brand.io.vn/](https://breathe.brand.io.vn/) — triển khai và cập nhật từ nhánh `main` qua `./scripts/deploy-pages.sh` (đẩy bản tĩnh lên nhánh `gh-pages`).

![Bờ biển trong chế độ tập trung](public/assets/shore.jpg)

## Xem thử nhanh (không cần server)

1. Chọn **Code → Download ZIP** trên GitHub rồi giải nén.
2. Mở **public/preview.html** bằng trình duyệt. Dữ liệu lưu trong `localStorage`, không cần đăng nhập.
3. Chọn **+ Việc**, lưu một việc rồi bấm **▶** cạnh tên việc để vào màn hình tập trung.

## Tính năng nổi bật

- **Đồng bộ đa tab & đa thiết bị (3-way auto-merge):** Khi hai tab hoặc thiết bị cùng sửa, máy chủ trả về bản mới nhất kèm trạng thái `409`; trình duyệt tự động gộp việc, mục tiêu, bước, thói quen, cảm xúc và nhật ký tập trung thay vì khóa tab.
- **Chuỗi thói quen xuyên tuần / xuyên năm:** Đếm chuỗi liên tiếp xuyên qua các tuần, tháng và năm (`offsetDate`), không bị cắt ở ranh giới tuần.
- **Quản lý vòng đời tài khoản đầy đủ:** Mã mời 1 lần (24 giờ), quên/đặt lại mật khẩu bằng mã 1 lần (1 giờ), đổi mật khẩu trong Thiết lập, đăng xuất mọi thiết bị, thu hồi/xóa tài khoản, tải bản sao lưu JSON cá nhân.
- **Sẵn sàng HTTPS & OAuth:** Hỗ trợ `PUBLIC_ORIGIN` nhiều nguồn (reverse proxy Caddy / Cloudflare Tunnel), header bảo mật HSTS, giới hạn tần suất theo IP, cấu hình sẵn `SPOTIFY_CLIENT_ID` / `GOOGLE_CLIENT_ID` công khai và nút **Sao chép** URI/origin 1 chạm.
- **Sao lưu SQLite an toàn:** `VACUUM INTO` nguyên tử qua CLI và script `scripts/backup.sh` xoay vòng theo ngày.

## Chạy bản tài khoản riêng trên máy

Yêu cầu Node.js 24 trở lên:

```sh
node server.mjs invite
node server.mjs
```

Mở [Breathe trên máy](http://127.0.0.1:4173/), chọn **Dùng mã mời** và tạo ID (3–32 ký tự, mật khẩu tối thiểu 12 ký tự). Xem chi tiết triển khai HTTPS, OAuth và vận hành tại [HUONG-DAN.md](HUONG-DAN.md).

## Lệnh quản trị CLI

```sh
node server.mjs invite                       # Tạo mã mời dùng 1 lần (24 giờ)
node server.mjs list-users                   # Xem danh sách tài khoản & số phiên hoạt động
node server.mjs reset-token <username>       # Tạo mã đặt lại mật khẩu 1 lần (1 giờ)
node server.mjs revoke <username> [--delete] # Thu hồi phiên (hoặc xóa hẳn tài khoản)
node server.mjs backup [duong-dan.sqlite]    # Sao lưu nóng SQLite bằng VACUUM INTO
```

## Kiểm thử

```sh
node test-server.mjs
node test-restart.mjs
node test-upgrades.mjs
```
