# Core GDD — kiến trúc và dữ liệu đang chạy

## 1. Cấu trúc và các phase

```text
src/game/GameApp.jsx                điều phối phase, modal, lưu game
src/game/rules.js                   reducer thuần, kinh tế, ngày/đêm, thắng/thua
src/game/catalog.js                 Items, sáu loài Wolf, Spawner, tiến hóa, damage
src/game/PhasePanels.jsx            FarmDayPhase, NightInvestigation, túi đồ, sổ tay
src/game/FirstPersonScene.jsx        cảnh góc nhìn thứ nhất, chọn mục tiêu bằng E
src/game/worldModels.js             mô hình và manh mối 3D, thần sói, thương nhân
src/game/worldMath.js               va chạm, vùng tương tác, chuẩn hóa bàn phím
src/game/PveEngine.js               PvE 3D: chiêu sói, né/đỡ, chó hỗ trợ
src/game/PveCombat.jsx              CombatPhase 3D
src/game/forge.js                   đồ rơi từ sói, thợ rèn, đơn hàng làng, len
src/game/herding.js                 mini game lùa cừu (logic thuần, có test)
src/game/HerdingGame.jsx            canvas mini game lùa cừu
src/game/Blacksmith.jsx             bảng rèn đồ
dev/combat.html                    fixture QA độc lập, không đụng bản lưu
docs/state-example.json            ví dụ dữ liệu có thể serialize thành JSON
```

`useReducer(gameReducer)` là nguồn dữ liệu duy nhất cho luật chơi. React state cục bộ chỉ giữ góc nhìn giao diện và modal; Three.js dùng ref cho camera, vị trí người chơi và mesh. Không đưa scene, mesh, DOM hoặc AudioContext vào bản lưu.

Luồng:

```text
day --NIGHT--> night --CHECK tìm đúng sói--> reveal --COMBAT--> combat
combat --WON_FIGHT--> night --DAWN--> day
day --SELL khi gold >= 200--> win
NIGHT / DAWN --wolfCount > sheepCount * 0.5--> lose
combat --HP bằng 0--> lose
```

Phase `day` chứa FarmDayPhase; `night` chứa NightInvestigation và điều tra tại chỗ; `combat` dùng cảnh 3D `PveCombat.jsx`. Phase `reveal` phát hoạt ảnh xé lông/hú, không tiêu thêm tài nguyên. Phím E chọn lại mục tiêu tại thời điểm nhấn, dùng khoảng cách tới bề mặt và vùng cơ thể thay vì đòi raycast đúng một pixel. Có kiểm tra đường nhìn để không tương tác xuyên tường/hàng rào.

## 2. Data model và backend

Các dữ liệu có thẩm quyền:

- `Player`: `id`, `hp`, `maxHp`, `energy`, `maxEnergy`, `weapon`, `ammo`, `armor`, `damageBuff`.
- `Armor`: `itemId`, `durability`, `maxDurability`.
- `Sheep`: `id`, `age` (`adult`/`baby`), `bornDay`, `penId`, `isSheared`.
- `Wolf`: `id` duy nhất, `type`, `invadedDay`, `penId`, `evolution`, `hp`, `speed`, `damage`, `disguise`, `tells`, `dogDetect`, `evasion`, `eatRate`, `eatenProgress`, `specialMechanic`.
- `Inventory`: object `itemId -> số lượng nguyên`. `Items` là catalog tĩnh, chứa `id`, `price`, `shop`, mô tả và thuộc tính trang bị.
- `Farm`: `roof`, `weather`, `fed`, `nextSunny`, `pastureOpen`, `outside` (số cừu còn ngoài bãi), `integrity`.
- `Player.forge`: `{ weapon, armor }`, cấp 0–5 do thợ rèn nâng. `Order`: đơn hàng làng của ngày.
- `Dog`: `exhaustedThroughNight`, `lastScan`.
- `Combat`: `wolfHp`, `wolfMaxHp`, `dogUsed`, `shieldAvailable`, `bleedTurns`, `lastStrike`.

`flock` và `wolves` là hai tập thực thể riêng. `residents` là ảnh chụp dân cư ca đêm, trộn cừu thật và ngụy trang với nhãn ẩn danh để tên không tiết lộ sói. Sói bỏ sót tồn tại qua ngày. Các trường gốc `hp`, `sheep`, `energy`, `combatHp`, `fullMoon`, `deityStage` được `projection()` tính lại để giao diện đọc thuận tiện; backend chỉ cần giữ Player và các thực thể nguồn.

Ánh xạ backend sau này: bảng `players`, `sheep`, `wolves`, `inventory_stacks(player_id,item_id,quantity)`, `farm_runs`, `combat_sessions`. Dùng `type` để tham chiếu catalog loài và `itemId` để tham chiếu catalog vật phẩm. Các command phù hợp endpoint gồm `BUY`, `USE`, `NIGHT`, `CHECK`, `STRIKE`, `DAMAGE`, `DAWN`, `SELL`. Backend cần tự tính giá, RNG, HP, nguồn thu và tỉ lệ sói; không tin các bản sao UI hay sát thương do client tự gửi.

Lưu cục bộ: khóa `under-the-wool-v3`. Tải được bản v2 và chuyển tiền, HP, đàn cừu, ngày sang một buổi sáng theo GDD mới. Bản v2 vẫn nằm ở khóa cũ. Phiên bản mới không còn tự thắng sau 5 đêm. Vị trí camera và những viên đạn đang bay không được lưu; tải lại giữa combat sẽ bắt đầu lại nhịp trận đấu, giữ HP/giáp/đạn và hỗ trợ chó đã dùng.

## 3. Kinh tế và sinh tồn

- Mỗi cừu lớn sống hết ngày tạo 1 xu, nếu đàn được ăn. Cừu con lớn khi `newDay - bornDay >= 2`, không tạo tiền sớm.
- Mỗi sáng cừu mất 65 độ no. Mở cổng khi trời khô thì gặm cỏ +4 mỗi giây; một bó cỏ khô đưa cả đàn lên 100. Mọi con phải đạt 70 độ no khi vào đêm mới có thu nhập. Mái che không thay thức ăn, chỉ giảm 8 sát thương sét đánh chuồng.
- Cạo lông tốn 1 năng lượng và 1 pin, giá pin 2 xu. Kiểm tra bộ phận khác tốn 1 năng lượng. Năng lượng mỗi đêm `energyForDay(day) = min(5, 3 + floor((day-1)/5))`: ngày 1–5 có 3, ngày 6–10 có 4, từ ngày 11 có 5. Bia hồi 2, không vượt trần.
- Thương nhân ghé ban ngày các ngày lẻ (1, 3, 5…). Mưa có xác suất 25%. Búp bê đã dùng bảo đảm sáng tiếp theo nắng.
- Chó chăn cừu Mực: H ban đêm để đánh hơi, báo **số** mùi sói trong chuồng (sói con không có mùi); sau đó nghỉ đến sáng, không hỗ trợ chiến đấu.
- Mở cổng cho đàn ra bãi; muốn đóng cổng phải chơi mini game lùa cừu cùng Mực (60 giây). Về hết trong 30 giây thưởng 3 xu, chậm hơn thưởng 1 xu. Con còn ngoài bãi khi trời tối có thể mất (tối đa 1/2/3 theo độ khó).
- Việc bắt buộc mỗi ngày: cho ăn, cắt cỏ khi nắng, và chỉ sửa chuồng khi độ bền dưới 60. Không còn bắt buộc phải tiêu tiền xây dựng.
- Ngủ qua đêm hồi 30 HP.
- Sói thường/dại/trắng ăn một cừu/đêm; gầy và con tích lũy 0,5 để hai đêm ăn một; Alpha ăn hai.
- Thắng chỉ qua command `SELL` vào ban ngày khi có ít nhất 200 xu. Sói phải **vượt** 50% cừu thật mới thua, bằng 50% vẫn chưa thua. HP hết hoặc đàn không còn cừu cũng kết thúc lượt.

## 4. Spawner và tiến hóa

`spawnWeights(day)` lọc theo các mốc:

| Ngày | Thường | Dại | Con | Gầy | Alpha | Trắng |
|---|---:|---:|---:|---:|---:|---:|
| 1–3 | 65 | 35 | 0 | 0 | 0 | 0 |
| 4–7 | 30 | 25 | 25 | 20 | 0 | 0 |
| 8+ | 20 | 20 | 15 | 15 | 18 | 12 |

Mỗi lần chọn: lấy `roll = random() * tổng trọng số`, trừ lần lượt cho đến khi `< 0`. Số sói mới:

```js
count = Math.min(
  1 + Math.floor(Math.max(0, day - 4) / 4),
  Math.max(1, Math.ceil(sheepCount * 0.3))
);
evolution = Math.floor((day - 1) / 3);
hp = baseHp + evolution * (type === 'alpha' ? 8 : 4);
speed = baseSpeed * (1 + evolution * 0.1);
```

Không có cừu thì không spawn. Sói cũ vẫn có mặt, được áp dụng tiến hóa của đêm hiện tại. Mỗi đêm 7, 14, 21… đặt `tells=[]`, `tell=null`, `hidden=true`. Mô hình không hiện móng, mắt đỏ, răng, sườn hay bụng khác lạ khi hidden. Cạo lông luôn xác định sói, kể cả sói trắng và trăng tròn. Hình bóng thần sói tăng theo `clamp((day-1)/14, 0, 1)` ở rìa rừng.

## 5. Đồ rơi, thợ rèn và kinh tế phụ

Sói được vị thần rừng ban sức mạnh, tiến hóa mỗi 3 ngày (`tier`). Hạ sói rơi `wolfDrops`: luôn có nanh; da 55% + 8%/tier (Alpha luôn có); Tinh hoa thần chỉ khi tier ≥ 1, nhiều hơn ở tier cao, Alpha/Trắng luôn có 1. Thợ rèn (sân phía bắc, ban ngày) nâng vũ khí (+18%/cấp sát thương) và giáp da sói (−7%/cấp sát thương nhận), tối đa cấp 5. Từ cấp 3 cần Tinh hoa thần, nên muốn đồ mạnh phải hạ sói đã tiến hóa.

Ban ngày có thể cạo len từ cừu lớn (cần tông đơ, không tốn pin, mọc lại sau 3 ngày). Đêm đó con cừu trông như đã cạo, dễ lẫn với sói gầy. Mỗi ngày làng có một đơn hàng (cỏ khô, len, nanh hoặc da), phần thưởng tăng theo ngày.

## 6. Độ bền giáp

`absorbDamage()` dùng bản sao dữ liệu, không sửa Player cũ:

```js
absorbed = Math.min(player.armor?.durability || 0, incoming);
newDurability = oldDurability - absorbed;
newHp = Math.max(0, oldHp - (incoming - absorbed));
```

Chó chặn một đòn trước bước trừ giáp, tăng 5% sát thương trận hiện tại. Đi kiểm tra chuồng đặt `exhaustedThroughNight = day` nên chó nghỉ hết đêm đó, sáng hôm sau hồi phục. Đòn sói dại xuyên qua giáp gây chảy máu 3 lượt, mỗi lượt mất 2 HP. Sương trắng của sói trắng (`whiteout`) chưa được làm trong trận PvE. Sói gầy có 30% né được đòn đánh. Súng sát thương cao hơn nông cụ; phát bị né vẫn tốn đạn.

## 7. Nhịp chiến đấu PvE

Hằng số nằm ở đầu `PveEngine.js`. Sói lần lượt qua các trạng thái `wait → windup → strike → recover`, thêm `stagger` (choáng) và `roar` (gầm).

- Chuỗi ba đòn: bấm J đúng nhịp để nối đòn, đòn thứ ba đẩy lùi sói. Bấm quá sớm làm đứt chuỗi và chậm thêm 0,35 giây.
- Thanh choáng 100 điểm: đòn thường 11, súng 18, đòn kết 28, phản đòn nhân 1,6; đỡ hoàn hảo cộng 35. Đầy thì sói choáng 1,8 giây và mất chiêu đang ra.
- Dưới nửa máu, sói gầm một lần rồi tăng nhịp 1,18 lần.

## 8. Kiểm chứng

`npm test`: luật GDD, điều kiện bán trại, ngưỡng 50%, trưởng thành, mưa/thức ăn, cooldown chó, giáp, đạn, trăng tròn, bảng spawn, chiêu sói PvE, bùa, lùa cừu, bản dịch và giới hạn va chạm/tương tác E. Mô hình 3D có kiểm tra geometry riêng. `dev/combat.html` cho phép thử từng loài bằng chính `PveCombat.jsx`, không đọc/ghi localStorage.
