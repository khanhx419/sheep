import { useEffect, useRef, useState } from 'react';
import { tr } from './i18n.js';
import { sound } from './audio.js';
import { createHerd, stepHerd, herded, whistle, whistleReady, FIELD, PEN, HERD_TIME } from './herding.js';
import { HERD_FAST_SECONDS } from './rules.js';

const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

function draw(ctx, game, w, h) {
  const s = Math.min(w / FIELD.w, h / FIELD.h), ox = (w - FIELD.w * s) / 2, oy = (h - FIELD.h * s) / 2;
  const X = x => ox + x * s, Y = y => oy + y * s;
  ctx.fillStyle = '#6f8f55'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) { ctx.fillStyle = i % 2 ? '#789a5c' : '#6c8b52'; ctx.fillRect(X(0), Y(i * 5), FIELD.w * s, 5 * s); }
  // Pen: wooden fence with a gate opening on the pasture side.
  ctx.fillStyle = '#a08a62'; ctx.fillRect(X(PEN.x0), Y(PEN.y0), (PEN.x1 - PEN.x0) * s, (PEN.y1 - PEN.y0) * s);
  ctx.strokeStyle = '#5b4330'; ctx.lineWidth = Math.max(2, s * .9); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(X(PEN.gate0), Y(PEN.y1)); ctx.lineTo(X(PEN.x0), Y(PEN.y1)); ctx.lineTo(X(PEN.x0), Y(PEN.y0));
  ctx.lineTo(X(PEN.x1), Y(PEN.y0)); ctx.lineTo(X(PEN.x1), Y(PEN.y1)); ctx.lineTo(X(PEN.gate1), Y(PEN.y1)); ctx.stroke();
  ctx.fillStyle = '#e8d39a'; for (const x of [PEN.gate0, PEN.gate1]) { ctx.beginPath(); ctx.arc(X(x), Y(PEN.y1), s * 1.1, 0, 7); ctx.fill(); }
  const t = game.time;
  for (const sh of game.sheep) {
    const angle = Math.atan2(sh.vy, sh.vx), bob = Math.sin(t * 9 + sh.id) * Math.min(1, Math.hypot(sh.vx, sh.vy) / 4) * .25;
    ctx.save(); ctx.translate(X(sh.x), Y(sh.y + bob)); ctx.rotate(angle);
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(.3 * s, .5 * s, 1.5 * s, 1.1 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = sh.fear > .4 ? '#fff6e6' : '#f4ead6';
    for (const [px, py, r] of [[-.6, 0, 1], [.3, -.5, .9], [.3, .5, .9], [-.1, 0, 1.05]]) { ctx.beginPath(); ctx.arc(px * s, py * s, r * s, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#4a3c35'; ctx.beginPath(); ctx.ellipse(1.35 * s, 0, .65 * s, .5 * s, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  const d = game.dog, da = Math.atan2(d.vy, d.vx);
  ctx.save(); ctx.translate(X(d.x), Y(d.y)); ctx.rotate(da);
  ctx.fillStyle = '#1f1f22'; ctx.beginPath(); ctx.ellipse(0, 0, 1.6 * s, .7 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#f3efe6'; ctx.beginPath(); ctx.ellipse(.6 * s, 0, .55 * s, .5 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#1f1f22'; ctx.beginPath(); ctx.ellipse(1.5 * s, 0, .6 * s, .5 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#f3efe6'; ctx.beginPath(); ctx.arc(1.95 * s, 0, .22 * s, 0, 7); ctx.fill();
  ctx.strokeStyle = '#1f1f22'; ctx.lineWidth = s * .35; ctx.beginPath(); ctx.moveTo(-1.5 * s, 0); ctx.lineTo(-2.3 * s, Math.sin(t * 14) * .5 * s); ctx.stroke();
  ctx.restore();
  const f = game.farmer;
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(X(f.x) + s * .3, Y(f.y) + s * .4, 1.4 * s, 1 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#c9a25c'; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), 1.5 * s, 0, 7); ctx.fill();
  ctx.fillStyle = '#7d5a35'; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), .8 * s, 0, 7); ctx.fill();
  if (t - game.whistleAt < .6) { ctx.strokeStyle = `rgba(255,248,220,${.8 - (t - game.whistleAt)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), (2 + (t - game.whistleAt) * 14) * s, 0, 7); ctx.stroke(); }
}

export default function HerdingGame({ count, onFinish, onCancel }) {
  const canvas = useRef(null), game = useRef(null);
  const [view, setView] = useState({ herded: 0, time: 0, done: false, ready: true });
  useEffect(() => {
    const g = game.current = createHerd(count), c = canvas.current, ctx = c.getContext('2d');
    let frame, last = performance.now();
    const down = e => {
      if (KEYS.includes(e.code)) { e.preventDefault(); g.keys.add(e.code); }
      if (e.code === 'Space') { e.preventDefault(); if (whistle(g)) sound('bark'); }
    };
    const up = e => g.keys.delete(e.code);
    const blur = () => g.keys.clear();
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    const loop = now => {
      const dt = (now - last) / 1000; last = now;
      if (!document.hidden) stepHerd(g, dt);
      const rect = c.getBoundingClientRect(), ratio = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(rect.width * ratio)) { c.width = Math.round(rect.width * ratio); c.height = Math.round(rect.height * ratio); }
      draw(ctx, g, c.width, c.height);
      setView(v => { const next = { herded: herded(g), time: Math.floor(g.time), done: g.done, ready: whistleReady(g) }; return v.herded === next.herded && v.time === next.time && v.done === next.done && v.ready === next.ready ? v : next; });
      if (!g.done) frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, [count]);
  const g = game.current, seconds = g ? Math.ceil(g.time) : 0;
  const fast = view.done && view.herded === count && seconds <= HERD_FAST_SECONDS;
  return <div className="herding-game">
    <div className="herding-hud">{tr(`Đã về chuồng ${view.herded}/${count}`)}<span>{tr(`${Math.max(0, HERD_TIME - view.time)} giây`)}</span><span>{tr(view.ready ? 'Space · Huýt sáo cho chó' : 'Chó đang chạy…')}</span></div>
    <canvas ref={canvas} className="herding-canvas" aria-label={tr('Bãi cỏ: lùa cừu vào chuồng')} />
    <p className="modal-copy">{tr(`WASD di chuyển người chăn. Chó chăn cừu tự vòng ra sau con cừu xa nhất và đẩy nó về cổng. Về hết trong ${HERD_FAST_SECONDS} giây được thưởng thêm xu.`)}</p>
    {view.done ? <button className="button primary full" onClick={() => onFinish(view.herded, g.time)}>{tr(view.herded === count ? fast ? 'Cả đàn đã về · Nhận thưởng' : 'Cả đàn đã về chuồng' : `Đóng cổng · ${count - view.herded} con còn ngoài bãi`)}</button>
      : <button className="button secondary full" onClick={() => onFinish(herded(g), g.time)}>{tr('Dừng lại · Đóng cổng với số đã về')}</button>}
    {onCancel && !view.done && <button className="button secondary full" onClick={onCancel}>{tr('Để sau')}</button>}
  </div>;
}
