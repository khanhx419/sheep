import test from 'node:test';
import assert from 'node:assert/strict';
import { createHerd, stepHerd, herded, whistle, HERD_TIME, PEN } from './herding.js';
const seeded = seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
function run(count, seed, keys = []) {
  const random = seeded(seed), game = createHerd(count, random); keys.forEach(k => game.keys.add(k));
  while (!game.done) { if (game.time % 3 < .02) whistle(game); stepHerd(game, 1 / 60, random); }
  return game;
}
test('the sheepdog alone brings most of the flock home before the timer runs out', () => {
  for (const seed of [1, 7, 42]) { const game = run(8, seed); assert.ok(herded(game) >= 5, `seed ${seed}: ${herded(game)}`); }
});
test('herding is deterministic, finite and penned sheep stay inside the pen', () => {
  const a = run(10, 9), b = run(10, 9);
  assert.equal(herded(a), herded(b)); assert.ok(a.time <= HERD_TIME + .05);
  for (const s of a.sheep) { assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y)); if (s.penned) assert.ok(s.x > PEN.x0 && s.x < PEN.x1 && s.y < PEN.y1); }
});
