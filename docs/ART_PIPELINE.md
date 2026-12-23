# Làm hình: model, Blender, chụp ảnh kiểm tra

## Hiện game dựng hình thế nào

Toàn bộ model trong game được dựng bằng code Three.js (`worldModels.js`, `worldLandscape.js`…). Vân gỗ và mặt đất là shader trong `worldSurface.js`, không dùng ảnh texture. File GLB từ Blender chưa được nạp vào game.

## Phong cách

**Chưa chốt**, đang chờ góp ý về mẫu giếng (xem `STATUS.md`). Hướng đang thử:

- Khối mập, cạnh bo tròn, hoạt hình; không tả thực.
- Màu trơn theo bảng màu của game: gỗ nâu `0x8a5a33`/`0x5f3c22`, đá xám `0x9c968b`/`0x86807a`, ngói đỏ `0x8a3f2c`.
- Mọi khối kín, không có lỗ hở. Đây là điều chủ dự án từng phàn nàn: kiểm tra cả từ bên trong.

## Blender

Blender 5.3: `C:/Program Files/Blender Foundation/Blender 5.3/blender.exe`. Các lệnh dưới chạy trong Git Bash, từ thư mục gốc dự án.

### Kết nối trực tiếp với Blender đang mở

Chủ dự án làm một lần mỗi khi mở Blender: tab **Scripting** → **Open** → `tools/blender/bridge.py` → **Run Script**. Sau đó:

```sh
python tools/blender/send.py -c "print(bpy.app.version_string)"   # thử kết nối
python tools/blender/send.py tools/blender/build_well.py           # dựng giếng
```

- Cầu nối nghe ở `127.0.0.1:9876` và chạy mọi mã Python nhận được, nên chỉ dùng trên máy này. Báo từ chối kết nối nghĩa là cần chạy lại `bridge.py`.
- `build_well.py` chỉ xoá và dựng lại collection `Well`, không đụng vật khác. Script mới gửi qua cầu nối cũng nên theo cách này.
- **Không gửi `build_sheep.py` qua cầu nối**: nó xoá sạch cảnh đang mở. Chỉ chạy ngầm.

Chụp khung nhìn Blender để tự xem (thay đường dẫn ảnh):

```sh
python tools/blender/send.py -c "
area = next(a for a in bpy.context.screen.areas if a.type == 'VIEW_3D')
with bpy.context.temp_override(window=bpy.context.window, area=area, region=next(r for r in area.regions if r.type == 'WINDOW')):
    bpy.ops.screen.screenshot_area(filepath=r'C:/duong/dan/anh.png')
"
```

### Chạy ngầm (dựng lại con cừu)

```sh
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup \
  --python tools/blender/build_sheep.py -- --out public/assets/models/sheep.glb --preview C:/duong/dan/preview.png
```

Tạo `sheep.glb` với các hoạt ảnh `Idle`, `Walk`, `Graze`, `Startle`. Trục Blender: Z hướng lên, mặt cừu quay về -Y; trong game thành +Z.

## Chụp cảnh game bằng Edge chạy ngầm

Chạy `npm run dev` trước, xem đúng cổng Vite in ra. `OUT` là một thư mục tạm có sẵn, dạng `C:/...`, nằm ngoài dự án:

```sh
OUT="C:/duong/dan/tam"
timeout 60 "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new \
  --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars \
  --window-size=960,540 --virtual-time-budget=9000 \
  --user-data-dir="$OUT/edgeprof" --screenshot="$OUT/canh.png" \
  "http://localhost:3000/dev/scenery.html?shot=1&view=To%C3%A0n%20c%E1%BA%A3nh"
```

- `view` là tên góc nhìn trong `dev/scenery.jsx`, mã hoá URL: Toàn cảnh, Nhà chủ trại, Trong nhà, Chuồng cừu, Đàn cừu, Lò rèn, Quầy hàng, Mực, Đường quê, Cánh đồng phía đông, Rừng phía bắc, Cỏ ven rào.
- Một ảnh mất khoảng 40 giây. Edge có thể không tự thoát, nên `timeout` báo mã 124 dù đã chụp xong: kiểm tra bằng việc file ảnh có tồn tại, không dựa vào mã thoát.
- Chụp từng ảnh một. Lần thử hai Edge song song cùng lúc với chạy test (2026-12-23) không ra ảnh nào.
- `&night=1` bật ban đêm nhưng ảnh **chưa tối hẳn**: trời chuyển tối dần theo khung hình (`nightBlend` trong `FirstPersonScene.jsx`), mà chạy ngầm chỉ vẽ được ít khung. Muốn kiểm tra ban đêm thì mở trang trong Edge thường, hoặc cho `nightBlend` bắt đầu đúng giá trị khi chụp.
- Trời mưa chưa có tham số URL, chỉ có nút bấm trên trang.

## Kinh nghiệm

- Màu trong shader mặt đất là màu tuyến tính: chọn tối hơn nhiều so với màu muốn thấy.
- Shader nhận gỗ theo màu nâu và mặt đứng. Vật màu nâu không phải gỗ sẽ bị vân gỗ.
- Bash heredoc chứa đoạn Python dài đôi khi lỗi: ghi script ra file rồi chạy.
