// Top-down herding mini game. Units are metres; y grows toward the pasture.
// The farmer pushes sheep a little, the sheepdog flanks the farthest stray and
// drives it toward the gate. A whistle (Space) sends the dog sprinting.
export const FIELD = { w: 100, h: 70 };
export const PEN = { x0: 38, x1: 62, y0: 2, y1: 14, gate0: 45, gate1: 55 };
export const GATE = { x: 50, y: PEN.y1 + 3 };
export const HERD_TIME = 60;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const len = (x, y) => Math.hypot(x, y) || 1;
const inPen = p => p.x > PEN.x0 && p.x < PEN.x1 && p.y > PEN.y0 && p.y < PEN.y1;

export function createHerd(count, random = Math.random) {
  const sheep = Array.from({ length: count }, (_, i) => ({
    id: i, x: 14 + random() * 72, y: 34 + random() * 30, vx: 0, vy: 0, penned: false, phase: random() * 6.28, fear: 0,
  }));
  return { time: 0, sheep, farmer: { x: 50, y: 26 }, dog: { x: 30, y: 30, vx: 0, vy: 0, target: null },
    whistleAt: -10, done: false, keys: new Set() };
}
export const herded = game => game.sheep.filter(s => s.penned).length;
export const whistleReady = game => game.time - game.whistleAt >= 3;

export function whistle(game) {
  if (!whistleReady(game) || game.done) return false;
  game.whistleAt = game.time; return true;
}

// Keep a body out of the pen except through the gate opening.
function fence(body, prevX, prevY) {
  if (body.penned) {
    body.x = clamp(body.x, PEN.x0 + 1, PEN.x1 - 1); body.y = clamp(body.y, PEN.y0 + 1, PEN.y1 - 1); return;
  }
  if (!inPen(body)) return;
  const viaGate = prevY >= PEN.y1 && body.x > PEN.gate0 && body.x < PEN.gate1;
  if (viaGate && body.penned === false) { body.penned = true; return; }
  body.x = prevX; body.y = prevY; body.vx *= -.3; body.vy *= -.3;
}

export function stepHerd(game, dt, random = Math.random) {
  if (game.done) return game;
  dt = Math.min(.05, Math.max(0, dt)); game.time += dt;
  const k = game.keys;
  const mx = Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft'));
  const my = Number(k.has('KeyS') || k.has('ArrowDown')) - Number(k.has('KeyW') || k.has('ArrowUp'));
  const f = game.farmer, fl = Math.hypot(mx, my) || 1, fx = f.x, fy = f.y;
  f.x = clamp(f.x + mx / fl * 15 * dt, 1, FIELD.w - 1); f.y = clamp(f.y + my / fl * 15 * dt, 1, FIELD.h - 1);
  if (inPen(f)) { f.x = fx; f.y = fy; }

  const loose = game.sheep.filter(s => !s.penned);
  // Dog: pick the stray farthest from the gate and get behind it.
  const dog = game.dog, sprint = game.time - game.whistleAt < 1.6;
  let target = loose.reduce((best, s) => !best || Math.hypot(s.x - GATE.x, s.y - GATE.y) > Math.hypot(best.x - GATE.x, best.y - GATE.y) ? s : best, null);
  dog.target = target?.id ?? null;
  if (target) {
    const ax = target.x - GATE.x, ay = target.y - GATE.y, l = len(ax, ay);
    const tx = clamp(target.x + ax / l * 7, 1, FIELD.w - 1), ty = clamp(target.y + ay / l * 7, PEN.y1 + 2, FIELD.h - 1);
    const dx = tx - dog.x, dy = ty - dog.y, d = len(dx, dy), speed = (sprint ? 26 : 10) * Math.min(1, d / 4);
    dog.vx += (dx / d * speed - dog.vx) * Math.min(1, dt * 6); dog.vy += (dy / d * speed - dog.vy) * Math.min(1, dt * 6);
  } else { dog.vx *= .9; dog.vy *= .9; }
  const dx0 = dog.x, dy0 = dog.y; dog.x = clamp(dog.x + dog.vx * dt, 1, FIELD.w - 1); dog.y = clamp(dog.y + dog.vy * dt, 1, FIELD.h - 1);
  if (inPen(dog)) { dog.x = dx0; dog.y = dy0; }

  const cx = loose.reduce((a, s) => a + s.x, 0) / Math.max(1, loose.length), cy = loose.reduce((a, s) => a + s.y, 0) / Math.max(1, loose.length);
  for (const s of game.sheep) {
    let ax = 0, ay = 0;
    if (s.penned) { ax += (50 - s.x) * .3; ay += (8 - s.y) * .3; }
    else {
      for (const [p, radius, power] of [[f, 11, 26], [dog, 12, sprint ? 40 : 24]]) {
        const ex = s.x - p.x, ey = s.y - p.y, d = Math.hypot(ex, ey);
        if (d < radius) { const push = (1 - d / radius) * power; ax += ex / len(ex, ey) * push; ay += ey / len(ex, ey) * push; s.fear = Math.max(s.fear, 1 - d / radius); }
      }
      ax += (cx - s.x) * .35; ay += (cy - s.y) * .35;
      // Near the gate, frightened sheep funnel through the opening.
      if (s.y < PEN.y1 + 9 && Math.abs(s.x - GATE.x) < 14 && s.fear > .1) { ax += (GATE.x - s.x) * 2.2; ay -= 6; }
      s.phase += dt * (.6 + random() * .4);
      ax += Math.cos(s.phase * 1.7) * 2.2; ay += Math.sin(s.phase) * 2.2;
    }
    for (const o of game.sheep) if (o !== s) {
      const ex = s.x - o.x, ey = s.y - o.y, d = Math.hypot(ex, ey);
      if (d < 2.4 && d > 0) { ax += ex / d * (2.4 - d) * 14; ay += ey / d * (2.4 - d) * 14; }
    }
    s.fear = Math.max(0, s.fear - dt * .8);
    s.vx = (s.vx + ax * dt) * Math.pow(.18, dt); s.vy = (s.vy + ay * dt) * Math.pow(.18, dt);
    const sp = Math.hypot(s.vx, s.vy), max = 4 + s.fear * 9;
    if (sp > max) { s.vx *= max / sp; s.vy *= max / sp; }
    const px = s.x, py = s.y;
    s.x = clamp(s.x + s.vx * dt, 1, FIELD.w - 1); s.y = clamp(s.y + s.vy * dt, 1, FIELD.h - 1);
    fence(s, px, py);
  }
  if (game.time >= HERD_TIME || game.sheep.every(s => s.penned)) game.done = true;
  return game;
}
