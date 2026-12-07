# Cài đặt

## Chạy trang web trên máy

Trang dùng ES module nên cần một web server nhỏ:

```bash
git clone https://github.com/chocolat-e/interactable-duck.git
cd interactable-duck
python scripts/build_data.py
python -m http.server 8000
```

Sau đó mở `http://localhost:8000`.

## Thêm file STL

1. Chép file vào `models/`, mỗi cụm một thư mục con, ví dụ `models/chan_trai/hong.stl`.
2. Chạy `python scripts/build_data.py` để cập nhật manifest và danh sách tệp.
3. Sửa `models/manifest.json` nếu muốn đặt tên, màu, số lượng in hoặc vị trí cho từng chi tiết.

## Thêm trang tài liệu

Tạo file `.md` trong `docs/<nhóm>/`. Tiêu đề trang lấy từ dòng `# ` đầu tiên, thứ tự theo số ở đầu tên file. Tên nhóm đặt trong `docs/<nhóm>/_meta.json`.
