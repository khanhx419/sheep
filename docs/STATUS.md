# Trạng thái dự án

Cập nhật: 2026-12-23. File này chỉ ghi hiện trạng và việc tiếp theo; lịch sử thay đổi xem `git log`.

## Hiện trạng

- Code game mới nhất: commit `fa56933`. 107/107 test qua, build được.
- Chơi được trọn vòng: ngày → đêm → soi cừu → đánh sói → sáng → bán trại.
- Script Blender (`bridge.py`, `send.py`, `build_well.py`) và bộ tài liệu đã nằm trong repo.

## Đang làm dở: chốt phong cách model bằng Blender

Chủ dự án muốn làm thử một model trong Blender, góp ý cho tới khi ưng, rồi làm các model khác theo đúng phong cách đó.

- Đã dựng mẫu đầu tiên là **giếng nước** (`tools/blender/build_well.py`) trong Blender đang mở.
- **Chưa có góp ý** về mẫu này, nên phong cách chưa chốt.
- Giếng mới chưa xuất GLB và chưa vào game. Game vẫn dùng giếng dựng bằng code trong `worldLandscape.js`.

Bước tiếp theo:

1. Kết nối lại Blender (cách làm trong `ART_PIPELINE.md`), dựng lại giếng và hỏi góp ý: tròn trịa hay thô ráp, chi tiết nhiều hay ít, màu, tỷ lệ.
2. Khi đã ưng, ghi phong cách vào mục "Phong cách" của `ART_PIPELINE.md`.
3. Xuất GLB, viết phần nạp GLB cho game (hiện **chưa có `GLTFLoader`**), thay giếng cũ.
4. Làm tiếp chuồng, nhà, hàng rào và cảnh quanh trại. Đây là các phần chủ dự án thấy còn xấu.

## Việc còn lại

Hình ảnh:

- `public/assets/models/sheep.glb` đã có xương và 4 hoạt ảnh nhưng game chưa dùng. Chủ dự án thấy con cừu cũ "cũng khá", nên hỏi trước khi thay. Nếu thay, phải giữ được dấu hiệu sói và hoạt ảnh vạch lông.
- Cừu có búi lông trắng ở cổ chân, mắt, mõm, đuôi do các lớp che của hoạt ảnh vạch lông. Đã đề xuất thu nhỏ hoặc chỉ hiện ban đêm, chưa được trả lời.
- Ruộng xa và đường đất vẫn là màu trơn.
- Chưa chụp kiểm tra cảnh ban đêm và trời mưa sau đợt làm lại mặt đất, bầu trời.

Luật chơi:

- Đơn giản hoá phần cân bùa/xúc xắc: đã đề xuất, đang hoãn.

## Lỗi đã biết, chưa sửa

- **Mô tả mái che sai:** `catalog.js` ghi "không cần cỏ khô", nhưng trong `rules.js` mái chỉ giảm 8 sát thương sét đánh chuồng. Cần sửa mô tả hoặc đổi luật.
- **Sói trắng thiếu sương:** mô tả nói có sương trắng che tầm nhìn (`specialMechanic: 'whiteout'`), nhưng trận PvE không dùng trường này. Cần làm hiệu ứng hoặc bỏ mô tả.

## Quyết định đã chốt

- Không lo "sói mạnh nhanh hơn năng lượng điều tra": tông đơ (pin 2 xu) và bia đã bù được.
- Chó là chó chăn cừu tên Mực (không còn là Shiba), giúp lùa cừu.
- Sói được thần rừng ban sức mạnh nên đồ rơi mạnh dần, thợ rèn nâng cấp tương xứng.
- Chỉ soi gần thì dấu hiệu hé một chút; bấm Kiểm tra thì lông mới vạch ra.
- Không tự bật toàn màn hình.
