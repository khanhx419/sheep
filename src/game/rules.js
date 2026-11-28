import { ITEMS, WOLVES, spawnWolves, evolveWolf, absorbDamage, calculateStrike } from './catalog.js';
import { inMeadowPatch } from './worldMath.js';
import { wolfDrops, forgeCost, canForge, weaponMultiplier, armorReduction, FORGE_MAX, dailyOrder, WOOL_REGROW_DAYS, MATERIALS } from './forge.js';
import { CHARMS, MIN_OFFERING, MAX_OFFERING, BOMB_DAMAGE, charmOffer, LUCK_DICE, DICE_COST, rollThreeDice, validSavedDice, drawRandomCharm, offeringChance } from './charms.js';
export const SAVE_KEY = 'under-the-wool-v3';
export const SHEEP_NAMES = ['Bông', 'Mây', 'Sữa', 'Bắp', 'Mochi', 'Mè', 'Kem', 'Đậu'];
export const TELLS = ['eyes', 'paws', 'teeth', 'body', 'tail'];
export const TARGET_GOLD = 200;
export const RAIN_CHANCE = .25;
export const LIGHTNING_CHANCE_IN_RAIN = .20;
export const MISSED_CHORES_DAMAGE_FACTOR = .80;
export const PEN_REPAIR_COST = 3;
export const REPAIR_CHORE_BELOW = 60;
export const DAWN_HEAL = 30;
// Investigation gets more careful each week as wolves get smarter.
export const energyForDay = day => Math.min(5, 3 + Math.floor(Math.max(0, day - 1) / 5));
export const HERD_FAST_SECONDS = 30;
const PASTURE_LOSS = { easy: 1, normal: 2, hard: 3 };
export const merchantVisits = day => Number.isInteger(day) && day > 0 && day % 2 === 1;
export const merchantAvailable = state => state.phase === 'day' && merchantVisits(state.day);
export const nextMerchantDay = day => merchantVisits(day) ? day + 2 : day + 1;
export function nextWeather(farm, random = Math.random) { return farm.nextSunny ? 'sunny' : random() < RAIN_CHANCE ? 'rainy' : 'sunny'; }

// Presentation must count disguises and never expose an internal species/name.
// Map before filtering so a defeated animal doesn't renumber the remaining herd.
export function farmAnimals(state) {
  const night = ['night', 'reveal', 'combat'].includes(state.phase);
  return (night ? state.residents : state.flock).map((animal, index) => ({ ...animal, name: `#${String(index + 1).padStart(2, '0')}`, checked: animal.checked || [] })).filter(animal => !animal.defeated);
}
export function visibleHerdCount(state) { return farmAnimals(state).length; }

export function constructionOptions(farm) {
  return {
    fence: { cost: 4 + farm.fenceLevel * 4, available: farm.fenceLevel < 3 },
    expand: { cost: 6 + farm.expansion * 6, available: farm.expansion < 2 },
    roof: { cost: 8, available: !farm.roof },
    repair: { cost: PEN_REPAIR_COST, available: farm.integrity < 100 },
  };
}

export function dailyFarmTasks(state) {
  if (state.phase !== 'day') return [];
  const { farm, flock, inventory } = state;
  const rainy = farm.weather === 'rainy';
  const fed = flock.every(sheep => (sheep.hunger ?? 100) >= 70);
  const damaged = farm.integrity < REPAIR_CHORE_BELOW;
  const tasks = [
    { id: 'feed', label: rainy ? 'Cho đàn ăn cỏ khô' : 'Mở cổng cho đàn gặm cỏ', done: fed && (rainy || farm.pastureOpen || farm.grazedDay === state.day) },
  ];
  if (damaged) tasks.push({ id: 'repair', label: `Sửa chuồng · độ bền dưới ${REPAIR_CHORE_BELOW}`, done: farm.upgradedDay === state.day || state.gold < PEN_REPAIR_COST,
    detail: state.gold < PEN_REPAIR_COST ? 'Miễn khi thiếu xu' : null });
  if (!rainy) tasks.push({
    id: 'hay', label: `Cắt cỏ ở bãi phía đông · ${farm.grassCut}/2 luống`,
    done: farm.grassCut >= 2 || inventory.hay >= 12,
    detail: inventory.hay >= 12 && farm.grassCut < 2 ? 'Kho cỏ đã đầy' : null,
  });
  return tasks;
}

function sheepEntity(id, age, day) { return { id, age, bornDay: day, penId: 0, isSheared: false, hunger: 100, hp: 100 }; }
function projection(state) {
  state = { ...state, magic: { lastWeighedDay: 0, sequence: 0, ritual: null, ...state.magic } };
  state = { ...state, merchant: { ...state.merchant, present: merchantVisits(state.day) } };
  state = { ...state, farm: { pastureOpen: false, grassCut: 0, nextRain: false, ...state.farm, storedHay: state.inventory.hay }, inventory: { clipper: 1, rainDoll: 0, ...state.inventory } };
  state.farm = { fenceLevel: state.farm.divided ? 1 : 0, expansion: Math.max(0, Math.ceil((state.flock.length - 8) / 4)), upgradedDay: 0, ...state.farm, divided: false };
  state.farm.integrity = Number.isFinite(state.farm.integrity) ? Math.max(0, Math.min(100, Math.round(state.farm.integrity))) : 100;
  state.farm.capacity = Math.min(16, Math.max(state.flock.length, 8 + state.farm.expansion * 4));
  state.player = { toolBonus: 0, charmDamageBuff: 1, speedBuff: 1, wardCharges: 0, ownsGun: state.player.weapon === 'gun', ...state.player, forge: { weapon: 0, armor: 0, ...state.player.forge }, maxEnergy: energyForDay(state.day) };
  state.farm = { outside: state.farm.pastureOpen ? state.flock.length : 0, ...state.farm };
  state.order = { ...dailyOrder(state.day), done: state.order?.id === `order-${state.day}` && !!state.order.done };
  for (const key of ['flock', 'wolves', 'residents']) state[key] = state[key].map(a => a.penId ? { ...a, penId: 0 } : a);
  state.difficulty = ['easy', 'normal', 'hard'].includes(state.difficulty) ? state.difficulty : 'normal';
  state.player = { clipperUses: 0, ...state.player };
  state.farm.cutPatches = [...new Set((state.farm.cutPatches || Array.from({ length: Math.min(2, state.farm.grassCut || 0) }, (_, i) => i)).filter(i => i === 0 || i === 1))];
  state.farm.grassCut = state.farm.cutPatches.length;
  for (const key of ['watered', 'cropGrowth', 'cropHarvested']) delete state.farm[key];
  state.flock = state.flock.map(a => ({ hunger: 100, hp: 100, ...a }));
  delete state.inventory.rainDoll; state.farm.nextRain = false;
  return { ...state, hp: state.player.hp, sheep: state.flock.length, combatHp: state.combat?.wolfHp ?? null,
    combatDog: state.combat?.dogUsed || false, energy: state.player.energy, fullMoon: state.day % 7 === 0, deityStage: Math.min(1, Math.max(0, (state.day - 1) / 14)) };
}
export function newGame() {
  return projection({ version: 3, phase: 'day', day: 1, gold: 25, targetGold: TARGET_GOLD, nextId: 9,
    player: { id: 'player', hp: 100, maxHp: 100, energy: 3, maxEnergy: 3, weapon: 'tool', ammo: 0, armor: null, damageBuff: 1 },
    flock: Array.from({ length: 8 }, (_, i) => sheepEntity(`sheep-${i + 1}`, i < 6 ? 'adult' : 'baby', 1)),
    wolves: [], residents: [], activeId: null, combat: null, defeated: 0,
    farm: { roof: false, fed: true, weather: 'sunny', nextSunny: false },
    inventory: { hay: 0, battery: 2, sunDoll: 0, repairKit: 0, beer: 0, strengthPotion: 0, medicine: 0 },
    merchant: { present: true }, dog: { exhaustedThroughNight: 0, lastScan: null },
    report: 'Bạn mua Trại Sương để kiếm 200 xu cưới vợ. Chủ cũ để lại cuốn sổ về bầy sói được một vị thần trong rừng ban nhận thức.', log: [] });
}
export function makeResidents(day, sheep, random = Math.random, options = {}) {
  const flock = Array.isArray(sheep) ? sheep : Array.from({ length: sheep }, (_, i) => sheepEntity(`s-${day}-${i}`, 'adult', day));
  const survivors = (options.wolves || []).map(w => ({ ...w, ...evolveWolf(w.type, day), id: w.id, wolf: true, penId: w.penId, eatenProgress: w.eatenProgress || 0, checked: [], defeated: false }));
  const wolves = [...survivors, ...spawnWolves(day, flock.length, random)];
  const animals = [...flock.map(s => ({ ...s, wolf: false, checked: [] })), ...wolves.map(w => ({ ...w, age: w.disguise === 'baby' ? 'baby' : 'adult', isSheared: w.disguise === 'sheared' }))];
  for (let i = animals.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [animals[i], animals[j]] = [animals[j], animals[i]]; }
  return animals.map((a, i) => ({ ...a, name: `Cừu ${String(i + 1).padStart(2, '0')}` }));
}
export function dogAvailable(state) { return state.day > state.dog.exhaustedThroughNight; }
export function overrun(sheepCount, wolfCount) { return sheepCount === 0 || wolfCount > sheepCount * 0.5; }

export function advanceDawn(state, random = Math.random) {
  state = settleRitual(state);
  const surviving = state.residents.filter(a => a.wolf && !a.defeated);
  let flock = [...state.flock], eaten = 0;
  const wolves = surviving.map(w => {
    const total = (w.eatenProgress || 0) + w.eatRate, kills = Math.floor(total);
    let available = kills;
    while (available-- > 0) {
      if (flock.length) { flock.shift(); eaten++; }
    }
    return { ...w, eatenProgress: total - kills, checked: [], defeated: false };
  });
  const breachLoss = Number(state.farm.integrity === 0 && surviving.length > 0 && flock.length > 0);
  if (breachLoss) flock.shift();
  const baseIncome = state.farm.fed ? flock.filter(s => s.age === 'adult').length : 0;
  const income = Math.floor(baseIncome * (state.farm.incomeMultiplier || 1));
  const day = state.day + 1;
  flock = flock.map(s => ({ ...s, age: s.age === 'baby' && day - s.bornDay >= 2 ? 'adult' : s.age, isSheared: false }));
  const weather = nextWeather(state.farm, random);
  const lightning = weather === 'rainy' && random() < LIGHTNING_CHANCE_IN_RAIN;
  const lightningDamage = lightning ? Math.min(state.farm.integrity, Math.max(4, 24 - state.farm.fenceLevel * 4 - Number(state.farm.roof) * 8)) : 0;
  flock = flock.map(s => ({ ...s, hunger: Math.max(0, (s.hunger ?? 100) - 65 - (state.farm.hungerCurse || 0)) }));
  const healed = Math.min(state.player.maxHp - state.player.hp, DAWN_HEAL);
  const report = [
    state.farm.pastureLoss > 0 && `Để cừu ngoài bãi qua đêm, mất ${state.farm.pastureLoss} con.`,
    eaten > 0 && `Sói ăn mất ${eaten} cừu.`,
    breachLoss > 0 && 'Chuồng bị phá, sói bắt thêm 1 cừu.',
    !state.farm.pastureLoss && !eaten && !breachLoss && 'Đàn cừu qua đêm an toàn.',
    `Thu ${income} xu (${state.farm.fed ? '1 xu/cừu lớn' : 'đàn chưa đủ no'}).`,
    lightning && `Sét đánh chuồng, mất ${lightningDamage} điểm độ bền.`,
    healed > 0 && `Ngủ dậy hồi ${healed} HP.`,
    day % 7 === 0 && 'Đêm tới trăng tròn: chỉ còn tiếng hú, phải cạo lông.',
  ].filter(Boolean).join(' ');
  const lost = overrun(flock.length, wolves.length);
  return projection({ ...state, day, phase: lost ? 'lose' : 'day', gold: state.gold + income, flock, wolves, residents: [], activeId: null, combat: null,
    farm: { ...state.farm, incomeMultiplier: 1, hungerCurse: 0, weather, lightning, lightningDay: lightning ? day : null, lightningDamage, breachLoss, choresMissed: false,
      integrity: state.farm.integrity - lightningDamage, fed: false, nextSunny: false, nextRain: false, pastureOpen: false, outside: 0, grassCut: 0, cutPatches: [] }, merchant: { present: merchantVisits(day) },
    player: { ...state.player, hp: state.player.hp + healed, wardCharges: 0, energy: energyForDay(day) }, report: lost ? `Sói còn lại (${wolves.length}) vượt quá 50% đàn cừu (${flock.length}). Trang trại bị chiếm.` : report + (state.farm.incomeMultiplier > 1 ? ' Bùa Lợi Tức: đã nhận 150% thu nhập.' : ''),
    log: [...state.log, `Đêm ${state.day}: ${report}`].slice(-30) });
}

function settleRitual(state) {
  const ritual = state.magic?.ritual;
  if (!ritual || ritual.claimed) return state;
  const curse = ritual.balanced && ritual.item === 'hungerCurse';
  const money = ritual.balanced && ['goldCharm', 'debtCharm'].includes(ritual.item);
  const inventory = ritual.balanced && !curse && !money ? { ...state.inventory, [ritual.item]: (state.inventory[ritual.item] || 0) + 1 } : state.inventory;
  return { ...state, gold: money ? Math.max(0, state.gold + (ritual.item === 'goldCharm' ? 12 : -8)) : state.gold, inventory, farm: curse ? { ...state.farm, hungerCurse: (state.farm.hungerCurse || 0) + 10 } : state.farm,
    magic: { ...state.magic, ritual: { ...ritual, claimed: true } },
    report: ritual.balanced ? `${CHARMS[ritual.item].name}: ${curse || money ? CHARMS[ritual.item].description : 'Ấn phép đã vào túi đồ sau khi lá bùa bốc cháy.'}` : `Cán cân nghiêng. ${ritual.coins} Xu đã thuộc về màn sương.` };
}

function reduce(state, action) {
  switch (action.type) {
    case 'NEW': return newGame();
    case 'PREPARE_CHARM': return merchantAvailable(state) && state.magic.ritual?.claimed ? { ...state, magic: { ...state.magic, ritual: null } } : state;
    case 'ROLL_LUCK': {
      if (!merchantAvailable(state) || state.gold < DICE_COST || state.magic.ritual && !state.magic.ritual.claimed || state.magic.luck?.day === state.day && state.magic.luck.revealed === false || !['low','middle','high'].includes(action.choice) || !Array.isArray(action.rolls) || action.rolls.length !== 3 || action.rolls.some(r => !Number.isFinite(r) || r < 0 || r >= 1)) return state;
      const result = rollThreeDice(action.rolls, action.choice);
      return { ...state, gold: state.gold - DICE_COST, magic: { ...state.magic, ritual: null, diceSequence: (state.magic.diceSequence || 0) + 1, luck: { day: state.day, id: `dice-${state.day}-${(state.magic.diceSequence || 0) + 1}`, model: 'choice-v4', ...result, revealed: false, consumed: false } }, report: 'Đã trả 5 Xu. Ba xúc xắc nằm dưới bát; kéo bát để xem kết quả.' };
    }
    case 'REVEAL_LUCK': {
      const luck = state.magic.luck;
      if (!luck || luck.id !== action.id || luck.day !== state.day || luck.revealed !== false || luck.consumed) return state;
      return { ...state, magic: { ...state.magic, luck: { ...luck, revealed: true } }, report: `Ba xúc xắc: ${luck.dice.join(' + ')} = ${luck.total}. ${luck.won ? 'Đoán đúng' : 'Đoán trượt'} · May mắn ×${luck.multiplier}.` };
    }
    case 'WEIGH_CHARM': {
      const coins = action.coins;
      if (state.magic.luck?.day === state.day && state.magic.luck.revealed === false || !merchantAvailable(state) || !Number.isInteger(coins) || coins < MIN_OFFERING || coins > MAX_OFFERING || state.gold < coins || state.magic.ritual && !state.magic.ritual.claimed || [action.balanceRoll, action.prizeRoll].some(r => !Number.isFinite(r) || r < 0 || r >= 1)) return state;
      const luck = state.magic.luck?.day === state.day && !state.magic.luck.consumed ? state.magic.luck.multiplier : 1;
      const item = drawRandomCharm(state.day, luck, action.prizeRoll), chance = offeringChance(coins, luck, item);
      const sequence = state.magic.sequence + 1, delta = (action.balanceRoll - chance) * 2, balanced = delta <= 0;
      return { ...state, gold: state.gold - coins, magic: { ...state.magic, sequence, luck: state.magic.luck ? { ...state.magic.luck, consumed: true } : null, lastWeighedDay: state.day, ritual: { id: `scale-${state.day}-${sequence}`, model: 'luck-v2', day: state.day, coins, luck, chance, delta, balanced, item, claimed: false } }, report: `Đã đặt ${coins} Xu lên cân. Lá bùa ngẫu nhiên đã được niêm phong.` };
    }
    case 'RESOLVE_CHARM': return action.id === state.magic.ritual?.id ? settleRitual(state) : state;
    case 'DIFFICULTY': return ['easy', 'normal', 'hard'].includes(action.value) && state.phase !== 'combat' ? { ...state, difficulty: action.value } : state;
    case 'GRAZE': {
      if (state.phase !== 'day' || !state.farm.pastureOpen || state.farm.weather === 'rainy') return state;
      const flock = state.flock.map(s => ({ ...s, hunger: Math.min(100, (s.hunger ?? 100) + 4) }));
      const fed = flock.every(s => s.hunger >= 70);
      return { ...state, flock, farm: { ...state.farm, fed, grazedDay: fed ? state.day : state.farm.grazedDay } };
    }
    case 'UPGRADE_FARM': {
      if (state.phase !== 'day' || state.farm.upgradedDay === state.day) return state;
      const kind = action.item, option = constructionOptions(state.farm)[kind];
      if (!option?.available || state.gold < option.cost) return state;
      const farm = { ...state.farm, upgradedDay: state.day, integrity: Math.min(100, state.farm.integrity + (kind === 'repair' ? 40 : 25)) };
      if (kind === 'fence') farm.fenceLevel++; else if (kind === 'expand') farm.expansion++; else if (kind === 'roof') farm.roof = true;
      const name = { fence: 'gia cố hàng rào', expand: 'mở rộng chuồng chung', roof: 'lắp mái che', repair: 'sửa chuồng' }[kind];
      return { ...state, farm, gold: state.gold - option.cost, report: `Đã hoàn thành công việc xây dựng hôm nay: ${name}. Mai có thể nâng cấp tiếp.` };
    }
    case 'PASTURE':
      if (state.phase !== 'day' || state.farm.pastureOpen) return state;
      return {
        ...state,
        farm: {
          ...state.farm, pastureOpen: true, outside: state.flock.length,
          grazedDay: state.farm.weather !== 'rainy' && state.flock.every(s => (s.hunger ?? 100) >= 70) ? state.day : state.farm.grazedDay,
        },
        report: 'Đã mở cổng. Cùng chó chăn cừu lùa đàn về chuồng trước khi trời tối.',
      };
    case 'HERD_RESULT': {
      const outside = state.farm.outside ?? state.flock.length;
      if (state.phase !== 'day' || !state.farm.pastureOpen || !Number.isInteger(action.herded) || action.herded < 0 || action.herded > outside || !Number.isFinite(action.seconds)) return state;
      const left = outside - action.herded, clean = left === 0 && outside === state.flock.length;
      const bonus = clean ? action.seconds <= HERD_FAST_SECONDS ? 3 : 1 : 0;
      return { ...state, gold: state.gold + bonus, farm: { ...state.farm, pastureOpen: left > 0, outside: left },
        report: left ? `Đã lùa ${action.herded} con về. Còn ${left} con ngoài bãi, hãy lùa tiếp trước khi trời tối.` : `Cả đàn đã về chuồng${bonus ? ` · thưởng chăn khéo +${bonus} xu` : ''}.` };
    }
    case 'CUT_GRASS':
      if (state.phase !== 'day' || state.farm.weather === 'rainy' || state.farm.grassCut >= 2 || state.inventory.hay >= 12 || state.farm.cutPatches.includes(action.patch) || !inMeadowPatch(action.position, action.patch)) return state;
      return { ...state, farm: { ...state.farm, cutPatches: [...state.farm.cutPatches, action.patch] }, inventory: { ...state.inventory, hay: Math.min(12, state.inventory.hay + 2) }, report: 'Đã cắt và phơi một luống cỏ: +2 bó vào kho. Cỏ mọc lại vào sáng mai.' };
    case 'SLEEP': {
      if (!['day', 'night'].includes(state.phase)) return state;
      const atNight = state.phase === 'day' ? reduce(state, { type: 'NIGHT', random: action.random }) : state;
      return atNight.phase === 'lose' ? atNight : advanceDawn(atNight, action.random || Math.random);
    }
    case 'BUY': {
      const item = ITEMS[action.item];
      if (!merchantAvailable(state) || !item || ['construction', 'charm', 'material'].includes(item.shop) || state.gold < item.price) return state;
      if ((item.id === 'clipper' && state.inventory.clipper) || (item.id === 'hay' && state.inventory.hay >= 12) || (['sheep', 'lamb'].includes(item.id) && state.flock.length >= state.farm.capacity)) return state;
      let next = { ...state, gold: state.gold - item.price, report: `Đã mua ${item.name}. ${item.description}` };
      if (item.id === 'axe') { if (state.player.toolBonus >= .35) return state; next.player = { ...state.player, toolBonus: .35 }; }
      else if (item.id === 'gun') { if (state.player.ownsGun) return state; next.player = { ...state.player, ownsGun: true, ammo: state.player.ammo + 3 }; }
      else if (['sheep', 'lamb'].includes(item.id)) { next.flock = [...state.flock, sheepEntity(`sheep-${state.nextId}`, item.id === 'lamb' ? 'baby' : 'adult', state.day)]; next.nextId++; }
      else if (item.id === 'ammo') next.player = { ...state.player, ammo: state.player.ammo + 1 };
      else if (item.id === 'clipper') { next.inventory = { ...state.inventory, clipper: 1 }; next.player = { ...state.player, clipperUses: 0 }; }
      else if (item.durability) next.player = { ...state.player, armor: { itemId: item.id, durability: item.durability, maxDurability: item.durability } };
      else next.inventory = { ...state.inventory, [item.id]: (state.inventory[item.id] || 0) + 1 };
      return next;
    }
    case 'FEED':
      if (state.phase !== 'day' || state.flock.every(s => (s.hunger ?? 100) === 100) || state.inventory.hay < 1) return state;
      return { ...state, flock: state.flock.map(s => ({ ...s, hunger: 100 })), inventory: { ...state.inventory, hay: state.inventory.hay - 1 }, farm: { ...state.farm, fed: true }, report: 'Đã cho cả đàn ăn cỏ khô. Độ no đạt 100%.' };
    case 'USE': {
      const id = action.item;
      if (!['day', 'night', 'combat'].includes(state.phase) || !state.inventory[id]) return state;
      let next = { ...state, player: { ...state.player }, report: `Đã dùng ${ITEMS[id]?.name || id}.` };
      if (id === 'forageCharm' && state.phase !== 'combat' && state.inventory.hay < 12) next.inventory = { ...state.inventory, hay: Math.min(12, state.inventory.hay + 2) };
      else if (id === 'insightCharm' && state.phase === 'night' && state.player.energy < state.player.maxEnergy) next.player.energy++;
      else if (id === 'wardCharm' && !state.player.wardCharges) next.player.wardCharges = 1;
      else if (id === 'moonCharm' && !(state.player.charmDamageBuff > 1) && state.player.damageBuff === 1) next.player.charmDamageBuff = 1.3;
      else if (id === 'speedCharm' && !(state.player.speedBuff > 1)) next.player.speedBuff = 1.35;
      else if (id === 'yieldCharm' && state.phase !== 'combat' && !(state.farm.incomeMultiplier > 1)) next.farm = { ...state.farm, incomeMultiplier: 1.5 };
      else if (id === 'beer' && state.phase !== 'combat' && state.player.energy < state.player.maxEnergy) next.player.energy = Math.min(state.player.maxEnergy, state.player.energy + 2);
      else if (id === 'medicine' && state.player.hp < 100) next.player.hp = Math.min(100, state.player.hp + 25);
      else if (id === 'strengthPotion' && state.player.damageBuff === 1 && !(state.player.charmDamageBuff > 1)) next.player.damageBuff = 1.5;
      else if (id === 'repairKit' && state.player.armor && state.player.armor.durability < state.player.armor.maxDurability) next.player.armor = { ...state.player.armor, durability: Math.min(state.player.armor.maxDurability, state.player.armor.durability + 15) };
      else if (id === 'sunDoll' && state.phase === 'day' && !state.farm.nextSunny) next.farm = { ...state.farm, nextSunny: true, nextRain: false };
      else if (id === 'rainDoll' && state.phase === 'day' && !state.farm.nextRain) next.farm = { ...state.farm, nextRain: true, nextSunny: false };
      else return state;
      return { ...next, inventory: { ...(next.inventory || state.inventory), [id]: state.inventory[id] - 1 } };
    }
    case 'NIGHT': {
      if (state.phase !== 'day') return state;
      state = settleRitual(state);
      const random = action.random || Math.random;
      const choresMissed = dailyFarmTasks(state).some(task => !task.done);
      const pastureLoss = state.farm.pastureOpen ? Math.min(state.farm.outside ?? state.flock.length, PASTURE_LOSS[state.difficulty]) : 0;
      const flock = [...state.flock];
      for (let i = 0; i < pastureLoss; i++) flock.splice(Math.floor(random() * flock.length), 1);
      const ids = new Set(flock.map(sheep => sheep.id));
      const residents = action.residents?.filter(animal => animal.wolf || !pastureLoss || ids.has(animal.id))
        ?? (flock.length ? makeResidents(state.day, flock, random, { wolves: state.wolves }) : []);
      const wolves = residents.filter(a => a.wolf && !a.defeated);
      const lose = overrun(flock.length, wolves.length);
      const notice = pastureLoss > 0 ? `Để cừu ngoài bãi qua đêm, mất ${pastureLoss} con.` : '';
      const report = lose ? flock.length ? `Số sói (${wolves.length}) đã vượt quá 50% đàn cừu (${flock.length}).` : 'Bạn đã mất hết đàn cừu.' : state.day % 7 === 0 ? 'Trăng tròn. Không còn dấu hiệu trên cơ thể; tiếng hú vọng từ chuồng. Dùng pin tông đơ để cạo lông.' : `Đi đến gần cừu và nhấn E. Đêm nay có ${energyForDay(state.day)} năng lượng. Móng chân, mắt, miệng và thân có thể lộ dấu hiệu.`;
      return { ...state, flock, farm: { ...state.farm, pastureOpen: false, outside: 0, pastureLoss, choresMissed, fed: flock.every(s => (s.hunger ?? 100) >= 70) },
        phase: lose ? 'lose' : 'night', residents, wolves, player: { ...state.player, energy: energyForDay(state.day) }, dog: { ...state.dog, lastScan: null },
        report: [notice, report].filter(Boolean).join(' ') };
    }
    case 'DOG_SCAN': {
      if (state.phase !== 'night') return state;
      if (!dogAvailable(state)) return { ...state, report: 'Chó đang kiệt sức sau trận chiến, đêm nay không giúp tìm sói.' };
      const count = state.residents.filter(a => a.wolf && !a.defeated && a.dogDetect).length, danger = count > 0;
      return { ...state, dog: { ...state.dog, exhaustedThroughNight: state.day, lastScan: { day: state.day, count, danger } }, report: danger ? `Chó chăn cừu đánh hơi được ${count} mùi sói trong chuồng. Đã đi kiểm tra nên không hỗ trợ chiến đấu, sáng mai hồi phục.` : 'Chó chăn cừu không tìm thấy mùi sói. Chó nghỉ đến sáng mai; sói con không có mùi.' };
    }
    case 'CHECK': {
      if (state.phase !== 'night' || state.player.energy < 1 || ![...TELLS, 'wool'].includes(action.part)) return state;
      const animal = state.residents.find(a => a.id === action.id && !a.defeated);
      if (!animal || animal.checked.includes(action.part)) return state;
      const shear = action.part === 'wool';
      if (shear && !state.inventory.clipper) return { ...state, report: 'Tông đơ đã hỏng. Mua chiếc mới tại quầy hàng.' };
      if (shear && !state.inventory.battery) return { ...state, report: 'Hết pin tông đơ. Mua pin ban ngày: 2 xu cho một lần cạo.' };
      const found = animal.wolf && (shear || animal.tells.includes(action.part));
      const uses = (state.player.clipperUses || 0) + Number(shear);
      const broken = shear && uses >= 3 && (action.breakRoll ?? Math.random()) < Math.min(.9, (uses - 2) * .2);
      const inventory = shear ? { ...state.inventory, battery: state.inventory.battery - 1, clipper: broken ? 0 : state.inventory.clipper } : state.inventory;
      const flock = shear ? state.flock.map(s => s.id === animal.id ? { ...s, isSheared: true } : s) : state.flock;
      return { ...state, inventory, flock, player: { ...state.player, clipperUses: uses, energy: state.player.energy - 1 }, activeId: found ? animal.id : null, phase: found ? 'reveal' : 'night',
        combat: found ? { wolfHp: animal.hp, wolfMaxHp: animal.hp, dogUsed: false, shieldAvailable: false, bleedTurns: 0 } : null,
        report: (found ? `${animal.name} xé lớp lông và hú lên!` : shear ? 'Dưới lớp lông là một con cừu thật.' : 'Bộ phận này chưa có dấu hiệu lạ.') + (broken ? ' Tông đơ vừa hỏng, cần mua mới.' : ''),
        residents: state.residents.map(a => a.id === animal.id ? { ...a, isSheared: shear || a.isSheared, checked: [...a.checked, action.part] } : a) };
    }
    case 'COMBAT': return state.phase === 'reveal' ? { ...state, phase: 'combat' } : state;
    case 'CAST_CHARM': {
      if (state.phase !== 'combat' || state.combat.wolfHp <= 0 || !['bombCharm', 'blinkCharm'].includes(action.item) || !state.inventory[action.item] || action.id !== (state.combat.charmSequence || 0) + 1 || state.combat.pendingBomb && action.item === 'bombCharm') return state;
      return { ...state, inventory: { ...state.inventory, [action.item]: state.inventory[action.item] - 1 }, combat: { ...state.combat, charmSequence: action.id, pendingBomb: action.item === 'bombCharm' ? action.id : state.combat.pendingBomb }, report: action.item === 'bombCharm' ? 'Đã ném Bùa Hỏa Bộc!' : 'Bùa Dịch Chuyển đã cháy.' };
    }
    case 'RESOLVE_BOMB': {
      if (state.phase !== 'combat' || !state.combat.pendingBomb || action.id !== state.combat.pendingBomb) return state;
      return { ...state, combat: { ...state.combat, pendingBomb: null, wolfHp: Math.max(0, state.combat.wolfHp - BOMB_DAMAGE) }, report: `Bùa nổ trúng sói · ${BOMB_DAMAGE} sát thương.` };
    }
    case 'PVE_BEGIN': {
      if (state.phase !== 'combat' || state.combat.pveReady || state.combat.wolfHp <= 0) return state;
      const factor = state.difficulty === 'easy' ? 1.7 : state.difficulty === 'hard' ? 3.1 : 2.6;
      return { ...state, combat: { ...state.combat, pveReady: true, wolfHp: Math.round(state.combat.wolfHp * factor), wolfMaxHp: Math.round(state.combat.wolfMaxHp * factor) } };
    }
    case 'SWITCH_WEAPON': return ['day', 'combat'].includes(state.phase) && (state.player.ownsGun || state.player.weapon === 'gun') ? { ...state, player: { ...state.player, weapon: state.player.weapon === 'tool' ? 'gun' : 'tool' } } : state;
    case 'STRIKE': {
      if (state.phase !== 'combat' || state.combat.wolfHp <= 0) return state;
      const wolf = state.residents.find(a => a.id === state.activeId);
      const strike = calculateStrike(action.position, state.player, wolf, state.combat.dogUsed, action.roll == null ? action.random || Math.random : () => action.roll);
      const forged = strike.damage > 0 ? { ...strike, damage: Math.round(strike.damage * weaponMultiplier(state.player)) } : strike;
      const result = state.farm.choresMissed && forged.damage > 0 ? { ...forged, damage: Math.max(1, Math.floor(forged.damage * MISSED_CHORES_DAMAGE_FACTOR)) } : forged;
      return { ...state, player: { ...state.player, ammo: state.player.ammo - Number(result.fired) }, combat: { ...state.combat, wolfHp: Math.max(0, state.combat.wolfHp - result.damage), lastStrike: result } };
    }
    case 'DOG':
      return state.phase === 'combat' && dogAvailable(state) && !state.combat.dogUsed ? { ...state, combat: { ...state.combat, dogUsed: true, shieldAvailable: true } } : state;
    case 'PVE_DOG_HIT':
      return state.phase === 'combat' && dogAvailable(state) && state.combat.dogUsed && state.combat.wolfHp > 1 ? { ...state, combat: { ...state.combat, wolfHp: Math.max(1, state.combat.wolfHp - 2) } } : state;
    case 'PEN_HIT': {
      if (state.phase !== 'combat' || state.combat.wolfHp <= 0 || state.farm.integrity <= 0 || !Number.isInteger(action.amount) || action.amount <= 0) return state;
      const damage = Math.min(state.farm.integrity, Math.max(1, action.amount - state.farm.fenceLevel * 2));
      const integrity = state.farm.integrity - damage;
      return { ...state, farm: { ...state.farm, integrity }, report: integrity ? `Sói đánh trúng chuồng, mất ${damage} điểm độ bền.` : 'Chuồng bị phá. Sói còn sống có thể bắt thêm cừu.' };
    }
    case 'SHEEP_HIT': {
      if (state.phase !== 'combat' || state.difficulty === 'easy') return state;
      const amount = state.difficulty === 'hard' ? 22 : 8;
      const flock = state.flock.map(s => s.id === action.id ? { ...s, hp: Math.max(0, (s.hp ?? 100) - amount) } : s).filter(s => s.hp > 0);
      const ids = new Set(flock.map(s => s.id));
      return { ...state, flock, residents: state.residents.filter(s => s.wolf || ids.has(s.id)), phase: flock.length ? state.phase : 'lose' };
    }
    case 'DAMAGE': {
      if (state.phase !== 'combat') return state;
      if (state.player.wardCharges && action.amount > 0) return { ...state, player: { ...state.player, wardCharges: 0 }, report: 'Bùa Da Đá vỡ ra, chặn hoàn toàn một đòn!' };
      if (state.combat.shieldAvailable) return { ...state, combat: { ...state.combat, shieldAvailable: false }, report: 'Chó đỡ đòn thay bạn!' };
      const result = absorbDamage(state.player, Math.round((Number(action.amount) || 0) * (1 - armorReduction(state.player))));
      return { ...state, player: result.player, phase: result.player.hp <= 0 ? 'lose' : state.phase, combat: { ...state.combat, bleedTurns: action.bleed && result.hpDamage > 0 ? 3 : state.combat.bleedTurns }, report: result.player.hp <= 0 ? 'Bạn đã gục xuống khi bảo vệ đàn cừu.' : `Giáp chặn ${result.absorbed} sát thương, mất ${result.hpDamage} HP.` };
    }
    case 'END_DODGE': {
      if (state.phase !== 'combat' || !state.combat.bleedTurns) return state;
      const hp = Math.max(0, state.player.hp - 2);
      return { ...state, phase: hp <= 0 ? 'lose' : state.phase, player: { ...state.player, hp }, combat: { ...state.combat, bleedTurns: state.combat.bleedTurns - 1 }, report: hp <= 0 ? 'Bạn đã gục vì chảy máu.' : 'Chảy máu: mất 2 HP.' };
    }
    case 'WON_FIGHT': {
      if (state.phase !== 'combat' || state.combat.wolfHp > 0) return state;
      const beaten = state.residents.find(a => a.id === state.activeId), drops = wolfDrops(beaten, action.random || Math.random);
      const inventory = { ...state.inventory };
      for (const [id, count] of Object.entries(drops)) inventory[id] = (inventory[id] || 0) + count;
      const loot = Object.entries(drops).map(([id, count]) => `${count} ${MATERIALS[id].name}`).join(', ');
      return { ...state, inventory, phase: 'night', defeated: state.defeated + 1, activeId: null, combat: null, player: { ...state.player, damageBuff: 1, charmDamageBuff: 1, speedBuff: 1 },
        wolves: state.wolves.filter(w => w.id !== state.activeId), residents: state.residents.map(a => a.id === state.activeId ? { ...a, defeated: true } : a), report: `Đã hạ sói. Nhặt được: ${loot}. Mang cho thợ rèn vào ban ngày.` };
    }
    case 'FORGE': {
      if (!canForge(state, action.kind)) return state;
      const level = state.player.forge[action.kind] + 1, cost = forgeCost(action.kind, level);
      const inventory = { ...state.inventory };
      for (const id of ['fang', 'pelt', 'essence']) inventory[id] = (inventory[id] || 0) - cost[id];
      return { ...state, gold: state.gold - cost.gold, inventory, player: { ...state.player, forge: { ...state.player.forge, [action.kind]: level } },
        report: `Thợ rèn đã nâng ${action.kind === 'weapon' ? 'vũ khí' : 'giáp'} lên cấp ${level}/${FORGE_MAX}.` };
    }
    case 'SHEAR_DAY': {
      const sheep = state.flock.find(s => s.id === action.id);
      if (state.phase !== 'day' || !sheep || sheep.age !== 'adult' || sheep.isSheared || !state.inventory.clipper || state.day - (sheep.woolDay ?? -WOOL_REGROW_DAYS) < WOOL_REGROW_DAYS) return state;
      return { ...state, flock: state.flock.map(s => s.id === sheep.id ? { ...s, isSheared: true, woolDay: state.day } : s), inventory: { ...state.inventory, wool: (state.inventory.wool || 0) + 1 },
        report: `Đã cạo lông lấy len: +1 túi. Lông mọc lại sau ${WOOL_REGROW_DAYS} ngày; đêm nay con này trông như cừu đã cạo.` };
    }
    case 'DELIVER_ORDER': {
      const order = state.order;
      if (state.phase !== 'day' || order.done || (state.inventory[order.item] || 0) < order.need) return state;
      return { ...state, gold: state.gold + order.reward, inventory: { ...state.inventory, [order.item]: state.inventory[order.item] - order.need }, order: { ...order, done: true },
        report: `Đã giao hàng cho làng: +${order.reward} xu.` };
    }
    case 'DAWN': return state.phase === 'night' ? advanceDawn(state, action.random || Math.random) : state;
    case 'SELL': return state.phase === 'day' && state.gold >= state.targetGold ? { ...state, phase: 'win', report: 'Bạn bán lại trang trại, mang tiền trở về cưới người mình yêu. Ngoài rừng, sương mù vẫn chưa tan.' } : state;
    default: return state;
  }
}
export function gameReducer(state, action) {
  // The same phase action can be replayed by React before it commits the result.
  if (Number.isInteger(action.seed)) {
    let seed = action.seed >>> 0;
    action = { ...action, random: () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    } };
  }
  return projection(reduce(state, action));
}

export function migrateSave(saved) {
  if (saved?.version === 3) { const inventory = { ...saved.inventory }; delete inventory.rainDoll; return { ...saved, inventory }; }
  if (saved?.version !== 2 || !Number.isFinite(saved.gold) || !Number.isInteger(saved.sheep) || saved.sheep < 0 || saved.sheep > 16 || !Number.isFinite(saved.hp)) return null;
  const base = newGame();
  return projection({ ...base, day: Math.max(1, saved.day || 1), gold: saved.gold, player: { ...base.player, hp: Math.max(0, Math.min(100, saved.hp)) },
    flock: Array.from({ length: saved.sheep }, (_, i) => sheepEntity(`sheep-${i + 1}`, 'adult', 1)), nextId: saved.sheep + 1, defeated: saved.defeated || 0, phase: saved.hp <= 0 ? 'lose' : 'day',
    log: saved.log || [], report: 'Đã chuyển bản lưu sang Core GDD. Tiền và đàn cừu được giữ; bắt đầu lại buổi sáng để áp dụng kinh tế, sói và trang bị mới.' });
}
export function readSave(storage = localStorage) {
  try {
    const raw = storage.getItem(SAVE_KEY) || storage.getItem('under-the-wool-v2');
    const s = migrateSave(JSON.parse(raw));
    if (!s || !['day', 'night', 'reveal', 'combat', 'win', 'lose'].includes(s.phase) || !Number.isInteger(s.day) || s.day < 1 || !Number.isFinite(s.gold) || s.gold < 0 || !s.player || !Number.isFinite(s.player.hp) || s.player.hp < 0 || s.player.hp > 100 || !Number.isInteger(s.player.energy) || s.player.energy < 0 || s.player.energy > 5 || !Array.isArray(s.flock) || s.flock.length > 16 || !Array.isArray(s.wolves) || !Array.isArray(s.residents) || !Array.isArray(s.log) || !s.inventory || !s.farm || !s.dog) return null;
    if (s.flock.some(a => !a || typeof a.id !== 'string' || !['adult', 'baby'].includes(a.age) || ![0, 1].includes(a.penId)) || s.wolves.some(w => !WOLVES[w.type] || ![0, 1].includes(w.penId))) return null;
    if (!Number.isInteger(s.player.ammo) || s.player.ammo < 0 || !['gun', 'tool'].includes(s.player.weapon) || !Number.isFinite(s.targetGold) || s.targetGold <= 0 || !Number.isInteger(s.dog.exhaustedThroughNight) || !['sunny', 'rainy'].includes(s.farm.weather)) return null;
    if (Object.entries(s.inventory).some(([id, count]) => !ITEMS[id] || !Number.isInteger(count) || count < 0)) return null;
    if (s.player.armor && (!Number.isFinite(s.player.armor.maxDurability) || s.player.armor.maxDurability <= 0 || !Number.isFinite(s.player.armor.durability) || s.player.armor.durability < 0 || s.player.armor.durability > s.player.armor.maxDurability)) return null;
    if (s.magic && (!Number.isInteger(s.magic.sequence) || s.magic.sequence < 0 || !Number.isInteger(s.magic.lastWeighedDay) || s.magic.lastWeighedDay < 0 || s.magic.lastWeighedDay > s.day)) return null;
    const ritual = s.magic?.ritual;
    if (ritual && (typeof ritual.id !== 'string' || !Number.isInteger(ritual.day) || ritual.day < 1 || ritual.day > s.day || !Number.isInteger(ritual.coins) || ritual.coins < MIN_OFFERING || ritual.coins > MAX_OFFERING || !Number.isFinite(ritual.delta) || !CHARMS[ritual.item] || typeof ritual.balanced !== 'boolean' || typeof ritual.claimed !== 'boolean' || ritual.balanced !== (ritual.model === 'luck-v2' ? ritual.delta <= 0 : Math.abs(ritual.delta) <= 1))) return null;
    if (s.magic?.luck) {
      const luck = s.magic.luck;
      if (!Number.isInteger(luck.day) || luck.day < 1 || luck.day > s.day || luck.consumed != null && typeof luck.consumed !== 'boolean') return null;
      if (luck.dice) {
        if (!validSavedDice(luck)) return null;
      } else if (!LUCK_DICE.some(row => row.face === luck.face && row.multiplier === luck.multiplier)) return null;
    }
    if (ritual?.model === 'luck-v2' && (!LUCK_DICE.some(row => row.multiplier === ritual.luck) || !Number.isFinite(ritual.chance) || ritual.chance <= 0 || ritual.chance > .98 || ritual.item === 'hungerCurse')) return null;
    if (ritual?.model === 'target-v1' && (!charmOffer(ritual.day, ritual.item) || !Number.isFinite(ritual.chance) || ritual.chance <= 0 || ritual.chance >= 1)) return null;
    if (s.player.speedBuff != null && ![1, 1.35].includes(s.player.speedBuff) || s.player.charmDamageBuff != null && ![1, 1.3].includes(s.player.charmDamageBuff) || s.player.wardCharges != null && ![0, 1].includes(s.player.wardCharges) || s.farm.incomeMultiplier != null && ![1, 1.5].includes(s.farm.incomeMultiplier)) return null;
    if (s.combat?.pendingBomb != null && (!Number.isInteger(s.combat.pendingBomb) || s.combat.pendingBomb < 1 || s.combat.pendingBomb > s.combat.charmSequence)) return null;
    if (s.residents.some(a => !a || typeof a.id !== 'string' || !Array.isArray(a.checked) || (a.wolf && (!WOLVES[a.type] || !Array.isArray(a.tells))))) return null;
    if (['combat', 'reveal'].includes(s.phase) && (!s.combat || !Number.isFinite(s.combat.wolfHp) || !s.residents.some(a => a.id === s.activeId && a.wolf && !a.defeated))) return null;
    return projection(s);
  } catch { return null; }
}
