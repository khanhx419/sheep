import { tr } from './i18n.js';
import { useState } from 'react';
import { dailyFarmTasks, visibleHerdCount, merchantAvailable, nextMerchantDay } from './rules.js';
export default function FarmActivities({ state, dispatch }) {
  const [confirm, setConfirm] = useState(false), f = state.farm, day = state.phase === 'day';
  const satiety = Math.round(state.flock.reduce((sum, s) => sum + (s.hunger ?? 100), 0) / Math.max(1, state.flock.length));
  const tasks = dailyFarmTasks(state);
  return <div className="farm-activities"><h2>{tr(day ? 'Một ngày ở Trại Sương' : 'Nhà của chủ trại')}</h2>
    {day ? tr(<section className="daily-farm-tasks" aria-label="Việc hôm nay">
      <h3>Việc hôm nay</h3>
      <ul>{tasks.map(task => <li key={task.id} data-done={task.done}>
        <span role="img" aria-label={task.done ? 'Đã hoàn thành' : 'Chưa hoàn thành'}>{task.done ? '✓' : '○'}</span>
        <div>{task.label}{task.detail && <small>{task.detail}</small>}</div>
      </li>)}</ul>
    </section>) : <p className="modal-copy">{tr('Ngủ sẽ bỏ qua phần canh gác còn lại. Sói chưa tìm ra vẫn ăn cừu.')}</p>}
    <div className="activity-grid">
    <button disabled={!day || !state.inventory.hay || satiety === 100} onClick={() => dispatch({ type: 'FEED' })}>{tr("Cho ăn cỏ khô · 1 bó")}<small>{tr("Độ no đàn: ")}{tr(satiety)}{tr("% · Kho: ")}{tr(state.inventory.hay)}{tr(" bó")}</small></button>
    <button disabled={!day || f.upgradedDay === state.day || f.fenceLevel >= 3 || state.gold < 4 + f.fenceLevel * 4} onClick={() => dispatch({ type: 'UPGRADE_FARM', item: 'fence' })}>{tr("Gia cố hàng rào · ")}{tr(4 + f.fenceLevel * 4)}{tr(" xu")}<small>{tr("Cấp ")}{tr(f.fenceLevel)}{tr("/3 · từ rào tạm đến rào kiên cố")}</small></button>
    <button disabled={!day || f.upgradedDay === state.day || f.expansion >= 2 || state.gold < 6 + f.expansion * 6} onClick={() => dispatch({ type: 'UPGRADE_FARM', item: 'expand' })}>{tr("Mở rộng chuồng · ")}{tr(6 + f.expansion * 6)}{tr(" xu")}<small>{tr("Sức chứa ")}{tr(f.capacity)}{tr(" → ")}{tr(Math.min(16, f.capacity + 4))}{tr(" cừu")}</small></button>
    <button disabled={!day || f.upgradedDay === state.day || f.roof || state.gold < 8} onClick={() => dispatch({ type: 'UPGRADE_FARM', item: 'roof' })}>{tr("Lắp mái che · 8 xu")}<small>{tr(f.roof ? 'Đã hoàn thành' : 'Giữ chuồng khô khi mưa')}</small></button>
    <p className="modal-copy">{tr("Một chuồng chung · ")}{visibleHerdCount(state)}/{f.capacity}{tr(" con.")}</p>
    <button disabled={!day} onClick={() => dispatch({ type: 'PASTURE' })}>{tr(f.pastureOpen ? 'Gọi cừu về chuồng' : 'Mở cửa cho cừu ra đồng')}<small>{tr(f.pastureOpen ? 'Đàn đang ở bãi phía tây' : 'Đàn đang ở trong chuồng')}</small></button>
    </div><p className="modal-copy">{tr("Cắt cỏ: đi tới bãi cỏ riêng phía đông, bước vào từng luống rồi nhấn E. Mỗi luống cho 2 bó, tối đa 2 luống/ngày nắng. Đã cắt ")}{tr(f.grassCut)}{tr("/2 luống hôm nay.")}</p><p className="modal-copy">{tr("Kho: ")}{tr(state.inventory.hay)}{tr("/12 bó cỏ khô · ")}{tr(state.inventory.battery)}{tr(" pin · ")}{tr(state.inventory.clipper)}{tr(" tông đơ.")}<br />{tr("Thời tiết mai: ")}{tr(f.nextSunny ? 'Nắng (búp bê)' : '25% mưa · xác suất độc lập mỗi ngày')}</p>
    <p className="modal-copy">{tr(merchantAvailable(state) ? 'Thương nhân đang ở sân trại hôm nay.' : `Thương nhân sẽ ghé lại ngày ${nextMerchantDay(state.day)}.`)}{tr(" Lịch ghé: ngày 1, 3, 5… Hãy dự trữ cỏ và pin cho ngày nghỉ.")}</p>
    {tr(!confirm ? <button className="button secondary full" onClick={() => setConfirm(true)}>Nằm lên giường · Ngủ đến sáng</button> : <div><p className="modal-copy">Bỏ qua {day ? 'cả đêm sắp tới' : 'phần đêm còn lại'}? Sói vẫn xuất hiện, ăn cừu và có thể khiến bạn mất trại.</p><div className="inspect-actions"><button className="button secondary" onClick={() => setConfirm(false)}>Ở lại</button><button className="button primary" onClick={() => { dispatch({ type: 'SLEEP' }); setConfirm(false); }}>Ngủ đến sáng mai</button></div></div>)}
  </div>;
}
