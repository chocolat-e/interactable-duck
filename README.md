# Interactable Duck

Robot vịt hai chân in 3D, mã nguồn mở, dựa trên
[Open Duck Mini v2](https://github.com/apirrone/Open_Duck_Mini).

Repo này chứa luôn trang web của dự án. Trang là web tĩnh, chạy trên GitHub Pages, không cần server, và có ba tab:

- **Tổng quan**: tên, mô tả, người duy trì, thống kê từ GitHub (sao, fork, người đóng góp), mô hình 3D và các commit gần đây.
- **Tài liệu**: trình xem 3D lớn ở trên, cho phép xem lắp ráp hoặc tách rời, xem từng chi tiết, đổi góc nhìn, bật xuyên thấu và kéo thả STL từ máy vào xem thử. Bên dưới là tài liệu viết bằng markdown trong `docs/`.
- **Sơ đồ điện**: sơ đồ đấu dây tương tác. Bấm vào linh kiện hoặc dây để xem dây đó nối từ chân nào tới chân nào, kèm bảng kết nối có ô tìm kiếm.
- **Tệp**: cây thư mục của cả repo, xem trước STL dạng 3D, ảnh, markdown và code, kèm nút tải xuống và mở trên GitHub.

Khi `models/` chưa có STL, trang hiển thị một con vịt tạm dựng từ khối cơ bản.

## Cấu trúc

```
project.json            tên, mô tả, repo, link, ảnh, sơ đồ điện
models/                 file STL + manifest.json
electronics/            sơ đồ điện: so-do-dien.json (bản tương tác), ảnh và file Draw.io gốc
docs/<nhóm>/<trang>.md  tài liệu (nhóm đặt tên trong _meta.json)
data/                   sinh tự động bởi scripts/build_data.py, không sửa tay
scripts/build_data.py   sinh manifest, mục lục tài liệu, danh sách tệp
index.html, assets/     mã nguồn trang web
```

## Thêm file STL

1. Chép file vào `models/`, mỗi cụm một thư mục con, ví dụ `models/chan_trai/hong.stl`.
2. Chạy `python scripts/build_data.py`.
3. Sửa `models/manifest.json` nếu muốn:

```jsonc
{
  "units": "mm",       // đơn vị của STL, dùng để hiển thị kích thước
  "upAxis": "z",       // CAD thường dùng Z hướng lên; đổi thành "y" nếu mô hình bị nằm ngang
  "parts": [
    {
      "file": "chan_trai/hong.stl",
      "name": "Hông trái",
      "group": "Chân trái",
      "qty": 2,                  // số lượng cần in, hiện trong bảng vật tư
      "color": "#f2f2ef",
      "position": [0, 0, 0],     // tuỳ chọn, cùng đơn vị với STL
      "rotation": [0, 0, 0],     // tuỳ chọn, đơn vị độ
      "description": "In PETG"   // tuỳ chọn
    }
  ]
}
```

> Khi xuất STL từ assembly trong CAD (Onshape, Fusion 360…), hãy xuất từng chi tiết **ở đúng vị trí trong assembly**. Như vậy các chi tiết tự khớp vào nhau mà không cần `position` hay `rotation`.

Trong một trang tài liệu bất kỳ, viết `<div data-parts-table></div>` để chèn bảng chi tiết in 3D (tên, link tải, số lượng) sinh từ manifest.

GitHub giới hạn mỗi file 100 MB. Với STL lớn hãy dùng [Git LFS](https://git-lfs.com) (`git lfs track "*.stl"`); workflow đã bật `lfs: true`.

## Thêm tài liệu

- Tạo file `.md` trong `docs/<nhóm>/`. Số ở đầu tên file và thư mục (`01-`, `02-`…) quyết định thứ tự.
- Tiêu đề trang lấy từ dòng `# ` đầu tiên. Tên nhóm đặt trong `docs/<nhóm>/_meta.json`: `{ "title": "Phần cứng" }`.
- Link và ảnh dùng đường dẫn tương đối như trên GitHub.
- Chạy `python scripts/build_data.py` để cập nhật mục lục.

## Thông tin dự án

Sửa `project.json`:

- `links`: thêm Discord hay trang khác vào đây.
- `gallery`: danh sách đường dẫn ảnh, hiện ở tab Tổng quan.
- `wiring`: đường dẫn sơ đồ điện, hiện ở tab **Sơ đồ điện** và nút "Sơ đồ điện" trong khung 3D. Là file `.json` thì vẽ sơ đồ tương tác, là ảnh thì hiện ảnh.

## Sửa sơ đồ điện

Sơ đồ tương tác vẽ từ [`electronics/so-do-dien.json`](electronics/so-do-dien.json):

- `parts`: linh kiện, gồm vị trí (`x`, `y`, `w`, `h`), tên, ghi chú và các cổng (`ports`). Mỗi cổng nằm trên một cạnh (`l`, `r`, `t`, `b`), cách góc trên hoặc góc trái một khoảng `at`.
- `cables`: cáp nối `"linh_kien.cong"` với `"linh_kien.cong"`. Mỗi cáp có một hoặc nhiều dây (`wires`): màu `c`, loại `k` (bat, v5, v3, gnd, gpio, i2c, audio, bus, data), `net`, tên chân ở hai đầu `a` và `b`.
- Muốn rẽ nhánh từ một cáp khác thì dùng `{ "splice": "<id cáp>", "at": [x, y] }`. Muốn bẻ đường dây qua một làn thì dùng `"via": [{ "x": 650 }]`.

Trong trang tài liệu, viết `<div data-wiring="../../electronics/so-do-dien.json"></div>` để nhúng sơ đồ.

## Chạy trên máy

```bash
python scripts/build_data.py
python -m http.server 8000
# mở http://localhost:8000
```

## Đưa lên mạng

1. Vào **Settings → Pages** của repo, ở mục **Source** chọn **GitHub Actions**.
2. Push lên `main`. Workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) sẽ sinh dữ liệu rồi deploy.
3. Trang có địa chỉ `https://<tên-github>.github.io/interactable-duck/`.

Thống kê ở tab Tổng quan lấy từ GitHub API công khai, nên chỉ hiện khi repo ở chế độ public.

## Công nghệ

[three.js](https://threejs.org), [marked](https://marked.js.org) và [DOMPurify](https://github.com/cure53/DOMPurify), tải từ CDN qua import map. HTML/CSS/JS thuần, không có bước build.

## Giấy phép

[Apache-2.0](LICENSE)
