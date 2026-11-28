// Wolf trophies, blacksmith upgrades and village orders.
// The forest god keeps strengthening the wolves (evolution tier every 3 days),
// so later wolves drop more divine essence and only that unlocks the top levels.
export const MATERIALS = {
  fang: { id: 'fang', name: 'Nanh sói', price: 0, shop: 'material', description: 'Rơi khi hạ sói. Thợ rèn dùng để mài lưỡi nông cụ.' },
  pelt: { id: 'pelt', name: 'Da sói', price: 0, shop: 'material', description: 'Tấm da dày, thợ rèn khâu vào giáp.' },
  essence: { id: 'essence', name: 'Tinh hoa thần', price: 0, shop: 'material', description: 'Ánh sáng của vị thần rừng còn sót trong sói đã tiến hóa. Cần cho rèn cấp cao.' },
  wool: { id: 'wool', name: 'Lông cừu', price: 0, shop: 'material', description: 'Cạo từ cừu thật ban ngày. Giao cho đơn hàng của làng.' },
};
export const FORGE_MAX = 5;
export const WEAPON_BONUS_PER_LEVEL = .18;
export const ARMOR_REDUCTION_PER_LEVEL = .07;

// Wolf tier = Math.floor((day - 1) / 3). Drops grow with the god's blessing.
export function wolfDrops(wolf, random = Math.random) {
  const tier = Math.max(0, wolf?.evolution || 0), big = wolf?.type === 'alpha', white = wolf?.type === 'white';
  const drops = { fang: 1 + Number(big) + Number(tier >= 3) };
  const pelt = Number(big || random() < .55 + tier * .08) + Number(tier >= 4 && random() < .5);
  if (pelt) drops.pelt = pelt;
  const essence = (tier >= 1 && random() < Math.min(.9, .2 + tier * .15) ? 1 + Math.floor(tier / 3) : 0) + Number(big || white);
  if (essence) drops.essence = essence;
  return drops;
}

export function forgeCost(kind, level) {
  if (!['weapon', 'armor'].includes(kind) || !Number.isInteger(level) || level < 1 || level > FORGE_MAX) return null;
  return {
    gold: 3 + level * 3,
    fang: kind === 'weapon' ? level + 1 : Math.ceil(level / 2),
    pelt: kind === 'armor' ? level + 1 : Math.floor(level / 2),
    essence: Math.max(0, level - 2) * (level === FORGE_MAX ? 2 : 1),
  };
}
export function canForge(state, kind) {
  const level = (state.player.forge?.[kind] || 0) + 1, cost = forgeCost(kind, level);
  if (!cost || state.phase !== 'day') return false;
  return state.gold >= cost.gold && ['fang', 'pelt', 'essence'].every(id => (state.inventory[id] || 0) >= cost[id]);
}
export const weaponMultiplier = player => 1 + (player.forge?.weapon || 0) * WEAPON_BONUS_PER_LEVEL;
export const armorReduction = player => (player.forge?.armor || 0) * ARMOR_REDUCTION_PER_LEVEL;

// One deterministic order per day; it scales with the day so later orders pay more.
const ORDER_KINDS = [
  { id: 'hay', need: day => 2 + Math.floor(day / 6), pay: n => n * 2 + 2, text: n => `Giao ${n} bó cỏ khô cho trại ngựa làng bên` },
  { id: 'wool', need: day => 2 + Math.floor(day / 5), pay: n => n * 3 + 1, text: n => `Giao ${n} túi lông cừu cho xưởng dệt` },
  { id: 'fang', need: day => 1 + Math.floor(day / 8), pay: n => n * 5 + 3, text: n => `Giao ${n} nanh sói cho thầy lang làm bùa` },
  { id: 'pelt', need: day => 1 + Math.floor(day / 10), pay: n => n * 7 + 2, text: n => `Giao ${n} tấm da sói cho thợ thuộc da` },
];
export function dailyOrder(day) {
  const kind = ORDER_KINDS[(day * 7 + 3) % ORDER_KINDS.length], need = kind.need(day);
  return { id: `order-${day}`, item: kind.id, need, reward: kind.pay(need), text: kind.text(need) };
}

export const WOOL_REGROW_DAYS = 3;
