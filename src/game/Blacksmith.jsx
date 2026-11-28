import { tr } from './i18n.js';
import { sound } from './audio.js';
import { forgeCost, canForge, FORGE_MAX, MATERIALS, WEAPON_BONUS_PER_LEVEL, ARMOR_REDUCTION_PER_LEVEL } from './forge.js';

const pct = value => `${Math.round(value * 100)}%`;
const KINDS = [
  { id: 'weapon', name: 'Rèn vũ khí', effect: level => `+${pct(level * WEAPON_BONUS_PER_LEVEL)} sát thương nông cụ và súng` },
  { id: 'armor', name: 'Rèn giáp da sói', effect: level => `Giảm ${pct(level * ARMOR_REDUCTION_PER_LEVEL)} sát thương nhận vào` },
];

export default function Blacksmith({ state, dispatch }) {
  const day = state.phase === 'day', forge = state.player.forge || { weapon: 0, armor: 0 };
  return <div className="blacksmith-panel">
    <p className="modal-copy">{tr('Ông thợ rèn già từng nghe về vị thần trong rừng. "Sói càng được ban sức mạnh, thứ chúng để lại càng quý. Mang về đây, tôi rèn cho cậu thứ xứng tầm."')}</p>
    <div className="material-row">{['fang', 'pelt', 'essence', 'wool'].map(id => <span key={id} title={tr(MATERIALS[id].description)}>{tr(MATERIALS[id].name)} <b>{state.inventory[id] || 0}</b></span>)}</div>
    {KINDS.map(kind => {
      const level = forge[kind.id] || 0, next = level < FORGE_MAX ? forgeCost(kind.id, level + 1) : null;
      const parts = next ? [`${next.gold} xu`, next.fang && `${next.fang} nanh`, next.pelt && `${next.pelt} da`, next.essence && `${next.essence} tinh hoa`].filter(Boolean).join(' · ') : '';
      return <section className="forge-row" key={kind.id}>
        <div><strong>{tr(kind.name)} · {tr(`cấp ${level}/${FORGE_MAX}`)}</strong><small>{tr(level ? kind.effect(level) : 'Chưa rèn')}</small>
          {next && <small>{tr(`Cấp ${level + 1}: ${kind.effect(level + 1)}`)}</small>}</div>
        <button className="button primary" disabled={!day || !next || !canForge(state, kind.id)} onClick={() => { dispatch({ type: 'FORGE', kind: kind.id }); sound('buy'); }}>{tr(next ? `Rèn · ${parts}` : 'Đã tối đa')}</button>
      </section>;
    })}
    <p className="modal-copy">{tr(day ? 'Sói tiến hóa mỗi 3 ngày. Sói đã tiến hóa mới để lại Tinh hoa thần, thứ cần cho rèn cấp 3 trở lên.' : 'Lò rèn đã tắt. Quay lại vào ban ngày.')}</p>
  </div>;
}
