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

## Breathe Assistant V1

Bấm nút **Trợ lý** ở góc dưới phải để xem việc hôm nay, việc quá hạn, lời nhắc đến giờ, lịch sắp tới và gợi ý thứ tự ưu tiên. Dùng mục **Lời nhắc mới** để chọn nội dung và giờ Việt Nam; có thể hoãn 5 hoặc 15 phút, đánh dấu đã xem, hoặc bỏ lời nhắc. Việc có ngày hoàn thành được nhắc lúc 09:00; lịch cá nhân được nhắc trước 10 phút. Công việc hoàn thành hoặc đổi ngày sẽ cập nhật lời nhắc.

- GitHub Pages: dữ liệu lưu trên trình duyệt, không có tài khoản máy chủ. Hộp nhắc kiểm tra định kỳ khi tab mở và khi quay lại; hệ điều hành/trình duyệt có thể làm chậm tab nền. Chưa có Web Push khi đóng trang.
- Máy chủ Node: lưu lời nhắc trong flow của tài khoản hiện tại qua cơ chế đồng bộ hiện hữu. Không có API key nào trong mã phía trình duyệt.
- Chế độ trợ lý hiện tại dùng quy tắc xử lý dữ liệu, chưa gọi OpenCode. Google Calendar và Spotify giữ cách kết nối riêng. Các giai đoạn tiếp theo là API OpenCode phía máy chủ, bộ lập lịch chạy liên tục và thông báo nền.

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

## Nhánh thử nghiệm kết nối OpenCode (chưa merge)

Bản này bổ sung server endpoint `POST /api/assistant/chat` và nút **Hỏi AI qua OpenCode** trong bản có tài khoản. GitHub Pages không gọi API này. Không có key hoặc khi AI lỗi, UI vẫn dùng trợ lý theo quy tắc và nhắc việc như V1.

Thiết lập biến môi trường **trên máy chủ**, không lưu vào GitHub hoặc file HTML:

- `OPENCODE_API_KEY`: khóa riêng của dịch vụ.
- `OPENCODE_MODEL`: ID model đúng trong catalog của tài khoản, không có model mặc định.
- `OPENCODE_TIER`: `console` (mặc định) hoặc `go` nếu dùng gói Go.

Chỉ khi bấm Hỏi AI mới gửi câu hỏi cùng tối đa 24 việc chưa hoàn thành (tên, ngày) và tối đa 12 cuộc hẹn trong 14 ngày (tên, thời điểm). Không truyền ghi chú, mật khẩu, cookie hay OAuth token. Câu trả lời là văn bản, không có quyền thay đổi lịch hoặc nhiệm vụ. Hạn mức bảo vệ thử nghiệm: 5 yêu cầu/người/phút, 30/người/24 giờ và 200 toàn máy chủ/24 giờ. Kiểm tra và điều chỉnh dựa trên chi phí thực tế trước pilot.

Trước khi merge: chạy `node test-assistant.mjs`, `node test-server.mjs`, `node test-restart.mjs` với Node 24+; kiểm tra hai tài khoản qua trình duyệt, thực hiện một câu hỏi bằng key cấu hình từ máy chủ, xác minh fallback khi mất mạng. Chưa có bộ lập lịch máy chủ liên tục, Web Push hay Google Calendar OAuth nền. Không coi nhắc việc khi đóng tab là đã hoạt động.
