# Tổng quan

Interactable Duck là robot vịt hai chân cỡ nhỏ, dựa trên [Open Duck Mini v2](https://github.com/apirrone/Open_Duck_Mini). Mục tiêu là một robot in 3D được tại nhà, tự lắp ráp, và học dáng đi bằng học tăng cường.

Dự án đang ở giai đoạn thiết kế cơ khí. Tài liệu sẽ được bổ sung dần theo tiến độ.

## Tiến độ

| Giai đoạn | Nội dung | Trạng thái |
| --- | --- | --- |
| Thiết kế CAD | Thân, chân, đầu, xuất STL | Đang làm |
| In và lắp ráp | In thử, chỉnh dung sai, lắp khung | Tiếp theo |
| Điện tử | Servo, nguồn, IMU, bộ điều khiển | Chưa bắt đầu |
| Mô phỏng | Huấn luyện dáng đi trong mô phỏng | Chưa bắt đầu |
| Chạy thật | Chuyển chính sách sang robot thật | Chưa bắt đầu |

## Cấu trúc repo

- `models/`: file STL của từng chi tiết, cùng `manifest.json` mô tả tên, cụm, màu và số lượng in
- `docs/`: tài liệu hiển thị ở tab **Tài liệu**
- `project.json`: tên, mô tả, đường dẫn hiển thị ở tab **Tổng quan**
