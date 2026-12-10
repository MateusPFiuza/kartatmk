// Final podium scene (canvas): steps in order 2nd, 1st, 3rd; sprites rise one after another (3rd, 2nd, 1st), then celebrate
// in a loop. Pixel confetti and a crown for the champion. Allocation-free per frame.
import { W, H, proceduralBackground } from './renderer.js';
import { drawText, textWidth } from './font.js';

const STEPS = [
  { place: 2, cx: 42, top: 176, color: '#c9d6ff', delay: 1.2 },
  { place: 1, cx: 90, top: 160, color: '#ffd23f', delay: 2.2 },
  { place: 3, cx: 138, top: 188, color: '#f0a060', delay: 0.2 },
];
const BOTTOM = 210, STEP_W = 44, RISE = 0.9;
const CONFETTI = ['#ffd23f', '#f05a3a', '#4fc3f7', '#7cff6b', '#ff7ac6', '#ffffff'];

export function createPodium(canvas, atlas, bgPhase) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const img = ctx.createImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);
  const P = { space: 0xff331006, space2: 0xff6b2a1b };
  const bg = proceduralBackground(P, 'podium' + (bgPhase || ''));
  buf.set(bg.pixels);
  const conf = Array.from({ length: 90 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, c: '#fff', on: false }));
  let top = [], t = 0, cheered = false;

  function start(entries) {   // entries: [{char, points}] for places 1..3 (may be fewer)
    top = entries; t = 0; cheered = false;
    for (const c of conf) c.on = false;
  }

  function sprite(entry, cx, by, frame) {
    const f = atlas && atlas.frames[`podium_${entry.char.id}_${frame}`];
    if (f) { ctx.drawImage(atlas.image, f.x, f.y, f.w, f.h, Math.round(cx - f.w / 2), Math.round(by - f.h), f.w, f.h); return; }
    ctx.fillStyle = entry.char.kartColor || '#888';
    ctx.fillRect(cx - 14, by - 40, 28, 40);
    drawText(ctx, entry.char.initials || '?', cx - 7, by - 28, 2, '#fff');
  }

  function draw(dt) {
    t += dt;
    ctx.putImageData(img, 0, 0);
    // light beams
    ctx.fillStyle = 'rgba(255,210,63,0.08)';
    ctx.fillRect(68, 0, 44, BOTTOM);
    drawText(ctx, 'PÓDIO FINAL', (W - textWidth('PÓDIO FINAL', 2)) / 2, 18, 2, '#ffd23f', '#3a1400');
    for (const s of STEPS) {
      const e = top[s.place - 1];
      const x = s.cx - STEP_W / 2;
      ctx.fillStyle = '#000'; ctx.fillRect(x - 1, s.top - 1, STEP_W + 2, BOTTOM - s.top + 2);
      ctx.fillStyle = s.color; ctx.fillRect(x, s.top, STEP_W, 5);
      ctx.fillStyle = '#3a4570'; ctx.fillRect(x, s.top + 5, STEP_W, BOTTOM - s.top - 5);
      ctx.fillStyle = '#2a3358'; ctx.fillRect(x, BOTTOM - 4, STEP_W, 4);
      drawText(ctx, String(s.place), s.cx - 4, s.top + 12, 3, s.color);
      if (!e) continue;
      const k = Math.max(0, Math.min(1, (t - s.delay) / RISE));
      if (k <= 0) continue;
      const ease = 1 - (1 - k) * (1 - k);
      const by = H + 70 - (H + 70 - s.top) * ease;
      const celebrating = t > STEPS[1].delay + RISE + 0.2;
      const frame = celebrating ? (Math.floor(t * 6 + s.place) & 3) : 0;
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, s.top + 1); ctx.clip();   // rises from behind the step
      sprite(e, s.cx, by, frame);
      ctx.restore();
      if (k >= 1) {
        const nm = (e.char.shortName || e.char.name).toUpperCase();
        drawText(ctx, nm, Math.round(s.cx - textWidth(nm, 1) / 2), BOTTOM + 5, 1, '#ffffff');
        const pts = `${e.points} PTS`;
        drawText(ctx, pts, Math.round(s.cx - textWidth(pts, 1) / 2), BOTTOM + 13, 1, s.color);
        if (s.place === 1) {
          const cy = s.top - 70 + Math.round(Math.sin(t * 3) * 2);
          const f = atlas && atlas.frames.crown;
          if (f) ctx.drawImage(atlas.image, f.x, f.y, f.w, f.h, s.cx - (f.w >> 1), cy, f.w, f.h);
          else { ctx.fillStyle = '#ffd23f'; ctx.fillRect(s.cx - 7, cy + 4, 14, 6); ctx.fillRect(s.cx - 7, cy, 2, 4); ctx.fillRect(s.cx - 1, cy, 2, 4); ctx.fillRect(s.cx + 5, cy, 2, 4); }
        }
      }
    }
    // confetti after the champion arrives
    if (t > STEPS[1].delay + RISE) {
      if (!cheered) cheered = true;
      for (const c of conf) {
        if (!c.on) {
          if (Math.random() < 0.08) { c.on = true; c.x = Math.random() * W; c.y = -4; c.vx = (Math.random() - 0.5) * 20; c.vy = 25 + Math.random() * 30; c.c = CONFETTI[(Math.random() * CONFETTI.length) | 0]; }
          continue;
        }
        c.x += c.vx * dt; c.y += c.vy * dt; c.vx += Math.sin(t * 5 + c.y) * 2 * dt * 10;
        if (c.y > H) c.on = false;
        ctx.fillStyle = c.c;
        ctx.fillRect(Math.round(c.x), Math.round(c.y), ((c.y | 0) & 4) ? 2 : 1, 2);
      }
    }
    return t;
  }

  return { start, draw, done: () => t > STEPS[1].delay + RISE + 0.3, justCheered: () => cheered };
}
