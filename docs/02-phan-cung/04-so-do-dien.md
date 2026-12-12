# Sơ đồ điện

Sơ đồ đấu nối của Interactable Duck, dựa trên sơ đồ gốc của Open Duck Mini V2. Bản này dùng **servo bus UART Zhongling** thay cho Feetech STS3215. Sơ đồ cũng có ở tab **Sơ đồ điện** trên thanh tab, mở ra là toàn màn hình.

> **An toàn:** luôn tắt công tắc và rút giắc pin trước khi sửa dây.

<div data-wiring="../../electronics/so-do-dien.json"></div>

## Cách xem

- **Bấm vào một linh kiện** để xem nó nối với những gì. Bảng kết nối chỉ còn các dây của linh kiện đó.
- **Bấm vào một dây** (hoặc một dòng trong bảng) để xem dây đó đi từ chân nào tới chân nào. Dây được chọn sẽ sáng lên và có hiệu ứng chạy dọc dây.
- **Bấm vào tên net** trong cột Net (ví dụ `GND`, `5V`, `SDA`) để xem mọi điểm thông nhau trên net đó.
- **Các nút dưới cùng** (Pin 7.4V, 5V, I2C…) lọc theo loại dây.
- Bấm vào khung rồi cuộn để phóng to, kéo để di chuyển, phím `0` để về vừa khung, `Esc` để bỏ chọn.
- Ô vuông nhỏ trên dây là chỗ nối rẽ. Trong bảng, đầu dây ghi "Dây N" nghĩa là nối rẽ vào dây số N.

## Chân GPIO trên Raspberry Pi

Lấy theo mã nguồn [Open_Duck_Mini_Runtime](https://github.com/apirrone/Open_Duck_Mini_Runtime). Đổi chân nào thì sửa luôn trong mã.

| Chức năng | GPIO | Chân header | Ghi chú |
| --- | --- | --- | --- |
| Nguồn 5V từ UBEC | 5V | 2 (GND: 6) | Không cắm thêm nguồn vào cổng PWR IN |
| IMU BNO055 SDA / SCL | GPIO2 / GPIO3 | 3 / 5 | Vin lấy từ chân 1 (3.3V), địa chỉ 0x28 |
| Công tắc bàn chân trái | GPIO22 | 15 | Pull-up trong, chạm đất thì xuống mức thấp |
| Công tắc bàn chân phải | GPIO27 | 13 | Như trên |
| Servo anten trái / phải | GPIO13 / GPIO12 | 33 / 32 | PWM 50 Hz, nguồn 5V từ chân 4 |
| LED mắt trái / phải | GPIO24 / GPIO23 | 18 / 16 | Mỗi LED nối tiếp điện trở 100 Ω |
| Đèn chiếu | GPIO25 | 22 | |
| I2S BCLK / LRCLK | GPIO18 / GPIO19 | 12 / 35 | Mic và ampli dùng chung |
| I2S mic (vào Pi) | GPIO20 | 38 | |
| I2S ampli (ra từ Pi) | GPIO21 | 40 | |
| Bảng servo | cổng micro-USB "USB" | | Cáp micro-USB ↔ USB-C 15 cm |

## Lưu ý khi dùng servo Zhongling

- **Điện áp:** bus servo lấy thẳng 7.4V từ pin (đầy là 8.4V). Kiểm tra servo Zhongling bạn mua chịu được 2S (thường ghi 6–8.4V).
- **Thứ tự chân trên đầu cắm** (V+, GND, tín hiệu) có thể khác Feetech. Đo hoặc xem datasheet trước khi cắm, cắm ngược có thể cháy servo.
- **Phần mềm:** runtime gốc dùng `rustypot` cho giao thức Feetech. Servo Zhongling dùng giao thức khác, nên phải thay phần điều khiển servo (`rustypot_position_hwi.py`) và đặt đúng tốc độ baud.
- **ID servo** trong sơ đồ (chân phải 10–14, chân trái 20–24, cổ 30–33) theo quy ước của runtime gốc. Đặt ID cho từng con trước khi nối chung một bus.
- **Bảng servo Waveshare** chỉ làm cầu USB ↔ UART bán song công. Nếu servo Zhongling dùng mức TTL tương tự thì vẫn dùng được, nhưng cần thử trước với một con.

## Tệp gốc

Mọi file về điện nằm trong thư mục [`electronics/`](../../electronics/so-do-dien.json):

- [`so-do-dien.json`](../../electronics/so-do-dien.json): dữ liệu của sơ đồ tương tác ở trên. Sửa file này để thêm linh kiện, đổi chân hay đổi đường dây.
- [Sơ đồ gốc dạng ảnh](../../electronics/open_duck_mini_v2_wiring_diagram.png) và [file Draw.io](../../electronics/open_duck_mini_v2_wiring_diagram.drawio) của Open Duck Mini V2.
- [Nguồn sơ đồ trên TNKR](https://tnkr.ai/open-duck-mini/open-duck-mini-v2?tab=documentation#overview)
