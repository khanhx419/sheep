# Dưới Lớp Lông — Trại Sương

Game 3D góc nhìn thứ nhất chạy trên web (React 19, Three.js, Vite 6, JavaScript thuần): nuôi cừu, tìm sói giả dạng ban đêm, đánh sói, đủ 200 xu thì bán trại để thắng.

**Bắt đầu phiên mới:** đọc file này rồi `docs/STATUS.md` (đang làm dở gì, việc tiếp theo). Không cần lịch sử chat cũ. Chỉ mở file khác khi việc đang làm cần tới:

| Cần gì | Đọc |
|---|---|
| Đang dở gì, việc tiếp theo, lỗi đã biết | `docs/STATUS.md` |
| Luật chơi, công thức, mô hình dữ liệu | `docs/CORE_GDD.md` |
| Làm model, Blender, chụp ảnh kiểm tra hình | `docs/ART_PIPELINE.md` |
| Mô tả tính năng và điều khiển cho người chơi | `README.md` |

Khi tài liệu và code khác nhau thì code đúng; sửa luôn tài liệu.

## Cách làm việc với chủ dự án

- Trả lời bằng tiếng Việt, dễ hiểu, ít thuật ngữ.
- Dùng trình duyệt **Edge**. Không đề nghị cài extension Chrome; tự chụp ảnh bằng Edge chạy ngầm.
- Commit và push thẳng lên `main`, nhưng chỉ khi được yêu cầu.
- Quan tâm mức dùng token: tránh đọc cả file lớn hay render Blender lặp lại không cần thiết.
- Không tự bật toàn màn hình khi vào game (đã yêu cầu bỏ).

## Lệnh

```sh
npm ci
npm run dev      # http://localhost:3000, cổng bận thì Vite tự nhảy sang 3001
npm test         # node:test, khoảng 5 giây
npm run build
node --test src/game/herding.test.js   # chạy riêng một file
```

`npm test` liệt kê từng file trong `package.json`: thêm file test mới thì phải thêm tên vào đó. Cảnh báo chunk lớn hơn 500 kB khi build là bình thường.

## Bản đồ code

Entry: `src/main.jsx` → `src/game/GameApp.jsx` (phase, modal, lưu game). Mọi thứ nằm trong `src/game/`.

| Phần | File |
|---|---|
| Luật, reducer, ngày/đêm, bản lưu | `rules.js` |
| Vật phẩm, sáu loài sói, sinh sói, sát thương | `catalog.js` |
| Đồ rơi, thợ rèn, đơn hàng làng | `forge.js`, `Blacksmith.jsx` |
| Cân bùa, xúc xắc | `charms.js`, `MysticBalance.jsx`, `DiceCup.jsx`, `DiceCupScene.jsx`, `diceCupMotion.js` |
| Lùa cừu | `herding.js` (logic), `HerdingGame.jsx` (canvas 2D) |
| Chiến đấu | `PveEngine.js` (logic), `PveCombat.jsx` (cảnh, HUD), `combatAnimation.js`, `combatCharms.js` |
| Cảnh trại, soi cừu | `FirstPersonScene.jsx` (gồm `FieldInspection`) |
| Va chạm, vị trí, tương tác, phím | `worldMath.js` |
| Model cừu, sói, chó, người, chuồng | `worldModels.js` (`createModelKit`) |
| Nhà, giếng, quầy hàng | `worldLandscape.js` |
| Cảnh xa, bãi cỏ, cây, trời, không khí | `worldCountryside.js`, `worldMeadow.js`, `worldPlanting.js`, `worldAtmosphere.js`, `worldAmbience.js` |
| Vân gỗ, mặt đất, bụi cỏ (shader) | `worldSurface.js` |
| Hoạt ảnh cừu, chó, vạch lông | `farmAnimation.js` |
| Bảng sinh hoạt, túi đồ, sổ tay, HUD | `FarmActivities.jsx`, `PhasePanels.jsx`, `InGameHUD.jsx` |
| Dịch Việt/Anh | `i18n.js`, `locales/en.js` |
| Âm thanh | `audio.js` |

Trang thử trong `dev/*.html` (`scenery`, `combat`, `farm`, `charms`, `investigation`, `meadow`) không đọc hay ghi bản lưu của người chơi. Mở tại `http://localhost:3000/dev/<tên>.html`.

## Quy tắc khi sửa code

- **Luật chơi chỉ nằm trong reducer thuần** `gameReducer`. Giao diện chỉ `dispatch`. Không đưa mesh, DOM hay AudioContext vào state.
- `gameReducer` luôn trả về bản sao đã qua `projection()`, kể cả khi action bị từ chối: test dùng `deepEqual`, không dùng `equal`.
- Ngẫu nhiên phải truyền vào được (`random`, `roll`, `seed`) để test.
- Thêm trường vào state: đặt mặc định trong `newGame()`/`projection()` và kiểm tra `migrateSave`/`readSave`, để bản lưu `under-the-wool-v3` cũ vẫn mở được.
- **Chữ hiển thị viết tiếng Việt, bọc `tr()`**, rồi thêm bản tiếng Anh vào `locales/en.js`. Phần thay đổi trong câu dùng `{x}`.
- Không để lộ sói qua tên hay nhãn: giao diện dùng `farmAnimals()` (nhãn #01, #02…).
- Vật cản mới ngoài sân: thêm vùng va chạm trong `worldMath.js` (`OUTDOOR_WALLS`), rồi chạy test để chắc lối đi không bị chặn.
- Model: dùng `mat()` (có cache theo màu) và `bake()` gộp mesh. Phần cần cử động phải có `userData.part`; lớp lông che có `userData.cover`, nếu không sẽ bị gộp mất.
- `worldModels.test.js` giới hạn số mesh (chuồng/nhà < 85, toàn cảnh ≤ 100). Ưu tiên gộp mesh, chỉ nới giới hạn khi có lý do.
- Tài nguyên Three.js tạo ra phải có `dispose()`.
- Hoạt ảnh tính từ tư thế gốc, không cộng dồn qua từng khung hình.

## Trước khi báo xong

1. `npm test` và `npm run build` đều qua.
2. Đổi hình ảnh thì chụp và tự xem ảnh, theo `docs/ART_PIPELINE.md`.
3. Đổi luật thì cập nhật `docs/CORE_GDD.md`; đổi thứ người chơi thấy thì cập nhật `README.md`.
4. **Cập nhật `docs/STATUS.md`**: xoá việc đã xong, ghi việc dở, quyết định mới của chủ dự án và bước tiếp theo.
