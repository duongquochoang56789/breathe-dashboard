# Breathe Tide

Bản máy chủ dùng Node.js 24 trở lên, không cần cài thêm thư viện. Dữ liệu từng ID và phiên tập trung nằm trong SQLite, ngoài thư mục public. Mỗi ID mới có không gian trống.

## Chạy thử trên máy

1. Mở Terminal tại thư mục chứa server.mjs. Chạy `node test-server.mjs` và `node test-restart.mjs` để kiểm tra bằng dữ liệu tạm.
2. Chạy `node server.mjs invite` và giữ mã mời. Mỗi mã chỉ dùng một lần trong 24 giờ. Cần thêm người thì chạy lại lệnh này.
3. Chạy `node server.mjs` rồi mở [Breathe](http://127.0.0.1:4173/). Chọn **Dùng mã mời**, đặt ID từ 3 đến 32 ký tự và mật khẩu ít nhất 12 ký tự.
4. Chọn việc ở đồng hồ rồi bấm **Bắt đầu**. Sau khi thu nhỏ, bấm thời gian còn lại phía trên trang để mở lại phiên. Vào **Tổng quan** để xem thống kê và thêm lịch riêng. Lời nhắc xuất hiện trong ứng dụng khi đang mở. Giờ lịch theo Việt Nam.
5. Để kiểm tra dữ liệu riêng, đăng xuất và tạo ID thứ hai bằng mã mời khác. Đợi trạng thái Đang lưu biến mất trước khi đóng tab. Nếu hai tab cùng sửa, máy chủ từ chối bản cũ. Sao chép nội dung chưa lưu trước khi tải lại.

## Nhạc và Google Calendar

Dùng **Chọn tệp nhạc** cho âm thanh trên máy. Đĩa chạy khi nhận được trạng thái phát. Nhạc Của Tui chỉ có lối mở bên ngoài trong bản HTML cá nhân.

Vào **Tổng quan → Tài khoản** để nhập mã ứng dụng công khai. Không nhập khóa bí mật. Trong ứng dụng Spotify Developer, đăng ký đúng địa chỉ trả về Breathe hiển thị, gồm dấu / cuối. Trong Google Cloud bật Calendar API, tạo OAuth Client loại web và khai báo đúng nguồn JavaScript. Lưu mã rồi bấm Kết nối ở mỗi dịch vụ. Phiên liên kết chỉ giữ trong tab hiện tại. Kết nối trong ChatGPT và trong ứng dụng là hai phiên độc lập.

Breathe đọc khung giờ bận trên lịch Google chính trong 7 ngày, không đọc tiêu đề. Lịch riêng lưu trong Breathe, không ghi ngược Google. Đóng tab sẽ dừng cảnh báo. Khi chạy phiên tập trung, trạng thái Spotify được kiểm tra định kỳ và có thể trễ vài giây.

## Trước khi mời người dùng qua Internet

Máy chủ chỉ nghe trên 127.0.0.1. Muốn sử dụng từ máy khác, cần triển khai sau reverse proxy HTTPS, đặt PUBLIC_ORIGIN bằng nguồn HTTPS thực, giữ nguyên Host, giới hạn tần suất và kích thước yêu cầu. Đăng ký lại địa chỉ OAuth cho tên miền. Chỉ chuyển tiếp đến máy chủ Node. Không chia sẻ thư mục data hoặc toàn bộ thư mục dự án. Sao lưu SQLite và kiểm tra khôi phục trước khi vận hành. Bản này chưa có quy trình quên mật khẩu, thu hồi tài khoản hay kiểm thử tải thực tế.
