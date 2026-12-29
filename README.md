# Breathe

Không gian làm việc cá nhân kết hợp việc cần làm, mục tiêu, thói quen, lịch và thời gian tập trung.

![Bờ biển trong chế độ tập trung](public/assets/shore.jpg)

## Xem thử trên máy

1. Chọn **Code → Download ZIP** trên GitHub rồi giải nén.
2. Mở **public/preview.html** bằng trình duyệt. Bản này lưu dữ liệu trên máy và không cần đăng nhập.
3. Chọn **+ Việc**, lưu một việc rồi bấm **▶** cạnh tên việc để mở màn hình tập trung. Thử thu nhỏ đồng hồ và thêm lịch hẹn.

## Dùng tài khoản riêng

Cài Node.js 24 trở lên, mở Terminal tại thư mục dự án rồi chạy lần lượt các lệnh sau. Giữ lại mã mời được in ra ở bước đầu.

```sh
node server.mjs invite
node server.mjs
```

Mở [Breathe trên máy](http://127.0.0.1:4173/), chọn **Dùng mã mời** và tạo ID. Xem [hướng dẫn kết nối và vận hành](HUONG-DAN.md) để cấu hình Spotify và Google Calendar.

## Kiểm thử

```sh
node test-server.mjs
node test-restart.mjs
```

Hai bài kiểm tra dùng dữ liệu tạm để xác minh đăng nhập, phân tách dữ liệu từng ID và lưu sau khi khởi động lại.
