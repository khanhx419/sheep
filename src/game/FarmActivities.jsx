import { tr } from './i18n.js';
import { useState } from 'react';
import { constructionOptions, dailyFarmTasks, visibleHerdCount, merchantAvailable, nextMerchantDay } from './rules.js';
export default function FarmActivities({ state, dispatch, onAdvance = type => dispatch({ type }), onHerd }) {
  const [confirm, setConfirm] = useState(false), f = state.farm, day = state.phase === 'day';
  const satiety = Math.round(state.flock.reduce((sum, s) => sum + (s.hunger ?? 100), 0) / Math.max(1, state.flock.length));
  const tasks = dailyFarmTasks(state);
  const construction = constructionOptions(f);
  const blocked = option => !day || f.upgradedDay === state.day || !option.available || state.gold < option.cost;
  return <div className="farm-activities"><h2>{tr(day ? 'Một ngày ở Trại Sương' : 'Nhà của chủ trại')}</h2>
    {day ? tr(<section className="daily-farm-tasks" aria-label="Việc hôm nay">
      <h3>Việc hôm nay</h3>
      <ul>{tasks.map(task => <li key={task.id} data-done={task.done}>
        <span role="img" aria-label={task.done ? 'Đã hoàn thành' : 'Chưa hoàn thành'}>{task.done ? '✓' : '○'}</span>
        <div>{task.label}{task.detail && <small>{task.detail}</small>}</div>
      </li>)}</ul>
      {tasks.some(task => !task.done) && <p>Việc chưa xong: sát thương vũ khí giảm 20% trong đêm.</p>}
    </section>) : <p className="modal-copy">{tr('Ngủ sẽ bỏ qua phần canh gác còn lại. Sói chưa tìm ra vẫn ăn cừu.')}</p>}
    {tr(<div className="pen-condition">
      <span>{f.integrity ? `Độ bền chuồng · ${f.integrity}/100` : 'Chuồng bị phá'}</span>
      <progress max="100" value={f.integrity} aria-label="Độ bền chuồng" />
      {f.integrity === 0 && <small>Chuồng bị phá. Sói còn sống có thể bắt thêm cừu.</small>}
      {day && f.lightning && <small>{`Sét đánh chuồng, mất ${f.lightningDamage} điểm độ bền.`}</small>}
    </div>)}
    <div className="activity-grid">
    <button disabled={!day || !state.inventory.hay || satiety === 100} onClick={() => dispatch({ type: 'FEED' })}>{tr("Cho ăn cỏ khô · 1 bó")}<small>{tr("Độ no đàn: ")}{tr(satiety)}{tr("% · Kho: ")}{tr(state.inventory.hay)}{tr(" bó")}</small></button>
    <button disabled={blocked(construction.fence)} onClick={() => dispatch({ type: 'UPGRADE_FARM', item: 'fence' })}>{tr("Gia cố hàng rào · ")}{construction.fence.cost}{tr(" xu")}<small>{tr("Cấp ")}{f.fenceLevel}{tr("/3 · giảm hư hại do sói và sét")}</small></button>
    <button disabled={blocked(construction.expand)} onClick={() => dispatch({ type: 'UPGRADE_FARM', item: 'expand' })}>{tr("Mở rộng chuồng · ")}{construction.expand.cost}{tr(" xu")}<small>{tr("Sức chứa ")}{f.capacity}{tr(" → ")}{Math.min(16, f.capacity + 4)}{tr(" cừu")}</small></button>
    <button disabled={blocked(construction.roof)} onClick={() => dispatch({ type: 'UPGRADE_FARM', item: 'roof' })}>{tr("Lắp mái che · 8 xu")}<small>{tr(f.roof ? 'Đã hoàn thành' : 'Giảm hư hại do sét đánh')}</small></button>
    {tr(day && construction.repair.available && <button disabled={blocked(construction.repair)} onClick={() => dispatch({ type: 'UPGRADE_FARM', item: 'repair' })}>{`Sửa chuồng · ${construction.repair.cost} xu`}<small>Hồi tối đa 40 điểm độ bền</small></button>)}
    <p className="modal-copy">{tr("Một chuồng chung · ")}{visibleHerdCount(state)}/{f.capacity}{tr(" con.")}</p>
    <button disabled={!day} onClick={() => f.pastureOpen ? onHerd?.() : dispatch({ type: 'PASTURE' })}>{tr(f.pastureOpen ? 'Cùng chó lùa cừu về chuồng' : 'Mở cửa cho cừu ra đồng')}<small>{tr(f.pastureOpen ? `${f.outside} con đang ở bãi phía tây` : 'Đàn đang ở trong chuồng')}</small></button>
    </div><p className="modal-copy">{tr("Cắt cỏ: đi tới bãi cỏ riêng phía đông, bước vào từng luống rồi nhấn E. Mỗi luống cho 2 bó, tối đa 2 luống/ngày nắng. Đã cắt ")}{tr(f.grassCut)}{tr("/2 luống hôm nay.")}</p><p className="modal-copy">{tr("Kho: ")}{tr(state.inventory.hay)}{tr("/12 bó cỏ khô · ")}{tr(state.inventory.battery)}{tr(" pin · ")}{tr(state.inventory.clipper)}{tr(" tông đơ.")}<br />{tr("Thời tiết mai: ")}{tr(f.nextSunny ? 'Nắng (búp bê)' : '25% mưa · nếu mưa, 20% có sét đánh chuồng')}</p>
    <p className="modal-copy">{tr(merchantAvailable(state) ? 'Thương nhân đang ở sân trại hôm nay.' : `Thương nhân sẽ ghé lại ngày ${nextMerchantDay(state.day)}.`)}{tr(" Lịch ghé: ngày 1, 3, 5… Hãy dự trữ cỏ và pin cho ngày nghỉ.")}</p>
    {day && <section className="village-order"><h3>{tr('Đơn hàng của làng hôm nay')}</h3><p>{tr(state.order.text)}{tr(` · thưởng ${state.order.reward} xu`)}</p><button className="button secondary" disabled={state.order.done || (state.inventory[state.order.item] || 0) < state.order.need} onClick={() => dispatch({ type: 'DELIVER_ORDER' })}>{tr(state.order.done ? 'Đã giao hôm nay' : `Giao hàng · có ${state.inventory[state.order.item] || 0}/${state.order.need}`)}</button><small>{tr('Lông cừu: nhìn một con cừu lớn ban ngày rồi cạo lấy len (mọc lại sau 3 ngày). Nanh, da sói: hạ sói ban đêm.')}</small></section>}
    {tr(day && f.pastureOpen && <p className="pasture-warning" role="status">Đàn đang ngoài bãi. Gọi cừu về trước khi nghỉ hoặc bắt đầu ca gác.</p>)}
    {tr(!confirm ? <button className="button secondary full" onClick={() => setConfirm(true)}>Nằm lên giường · Ngủ đến sáng</button> : <div><p className="modal-copy">Bỏ qua {day ? 'cả đêm sắp tới' : 'phần đêm còn lại'}? Sói vẫn xuất hiện, ăn cừu và có thể khiến bạn mất trại.</p><div className="inspect-actions"><button className="button secondary" onClick={() => setConfirm(false)}>Ở lại</button><button className="button primary" onClick={() => { onAdvance('SLEEP'); setConfirm(false); }}>Ngủ đến sáng mai</button></div></div>)}
  </div>;
}
