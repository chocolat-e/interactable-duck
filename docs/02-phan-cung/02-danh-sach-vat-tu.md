# Danh sách vật tư

## Chi tiết in 3D

Bảng dưới đây được tạo tự động từ `models/manifest.json`. Sửa trường `qty` trong manifest để đổi số lượng in.

<div data-parts-table></div>

## Linh kiện điện tử và phần cứng

Theo danh sách vật tư của Open Duck Mini V2, đổi servo Feetech STS3215 sang **servo bus UART Zhongling**. Cách nối từng linh kiện xem ở trang [Sơ đồ điện](04-so-do-dien.md). Giá chỉ để tham khảo.

| Linh kiện | Số lượng | Nơi mua | Giá tham khảo | Ghi chú |
| --- | --- | --- | --- | --- |
| Servo bus UART Zhongling | 14 | | | Thay cho Feetech STS3215 7.4V. Chân phải 5, chân trái 5, cổ và đầu 4 |
| Bảng điều khiển servo | 1 | Waveshare | €5.00 | Cầu USB ↔ UART cho bus servo |
| Raspberry Pi Zero 2 W | 1 | Amazon | $26.08 | Header 40 chân phải tự hàn |
| Thẻ nhớ SD | 1 | Amazon | €10.00 | |
| IMU BNO055 | 1 | Amazon | $40.00 | I2C, địa chỉ 0x28 |
| Camera Raspberry Pi | 1 | Aliexpress | €5.00 | |
| Mic I2S Adafruit | 1 | Amazon | $15.00 | |
| Ampli | 1 | Amazon | €5.00 | |
| Servo 9g | 2 | Amazon | €3.33 | Anten |
| Công tắc bàn chân | 4 | Aliexpress | €4.00 | 2 cái mỗi chân |
| LED | 2 | | | Mắt |
| Điện trở 100 Ω ¼ W | 2 | | | Nối tiếp với mỗi LED mắt |
| LED đèn chiếu | 3 | Amazon | €0.20 | |
| Chóa phản xạ đèn chiếu | 1 | Aliexpress | €2.00 | |
| Tấm tản sáng cho mắt | 1 | Amazon | €0.16 | |
| Pin 18650 | 2 | Nkon | €5.00 | Chọn loại xả dòng cao, ví dụ 3000 mAh 30 A |
| Đế pin 18650 | 1 | Amazon | €4.99 | |
| Mạch BMS 2S | 2 | Amazon | €8.40 | |
| Mạch hạ áp 5V (UBEC) | 1 | Amazon | €4.00 | |
| Công tắc nguồn nhỏ | 1 | Amazon | €4.49 | |
| Giắc DC 2.1 mm | 2 | Amazon | €1.00 | |
| Cáp micro-USB ↔ USB-C 15 cm | 1 | Amazon | €7.00 | Pi ↔ bảng servo |
| Cáp micro-USB ↔ USB-C 50 cm | 1 | Amazon | €6.00 | |
| Ống bọc dây | 1 | Amazon | €9.00 | |
| Ốc cấy nhiệt M3 cho chi tiết in 3D | 1 bộ | Amazon | €5.99 | |
| Vòng bi | 3 | Amazon | €3.50 | |

Sơ đồ gốc có thêm một **mạch sạc USB-C 2S** nhưng danh sách vật tư chưa ghi, nên cần mua thêm nếu muốn sạc pin ngay trên robot.
