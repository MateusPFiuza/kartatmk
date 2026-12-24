// Final podium scene (canvas): steps in order 2nd, 1st, 3rd; sprites rise one after another (3rd, 2nd, 1st), then celebrate
// in a loop. Pixel confetti, a spotlight, twinkling stars and a crown for the champion. Allocation-free per frame.
// Fundo: assets/bg-podio.png (pintado, gerado pelo tools/generate_assets.py); sem ele, céu procedural.
import { proceduralBackground } from './renderer.js';
import { view } from './view.js';
const W = 180, H = 320;   // desenhado nesta grade e ampliado para a tela
import { drawText, textWidth } from './font.js';

const STEPS = [
  { place: 2, cx: 42, top: 176, color: '#fff0e1', delay: 1.2 },
  { place: 1, cx: 90, top: 160, color: '#eab851', delay: 2.2 },
  { place: 3, cx: 138, top: 188, color: '#e86030', delay: 0.2 },
];
const BOTTOM = 216, STEP_W = 44, RISE = 0.9;
const CONFETTI = ['#ffd23f', '#f05a3a', '#4fc3f7', '#7cff6b', '#ff7ac6', '#ffffff'];
// sequência da comemoração (quadros do atlas: 0 acena baixo, 1 braços para cima, 2 pulo, 3 acena com uma mão)
const CHEER = [1, 2, 2, 1, 3, 0, 3, 1];
const TWINKLE = [[62, 100], [118, 94], [58, 128], [123, 124], [16, 140], [164, 150], [90, 74]];
const STRIPES = ['#eab851', '#e86030', '#c8202e'];
const STEP_COL = { face: '#26332c', light: '#46584d', dark: '#1a211d', rim: '#0c100e' };

// opts.title = false: não desenha "PÓDIO FINAL" no canvas (útil quando outra tela fica por cima). Também dá para mudar
// depois com podium.showTitle(false).
export function createPodium(canvas, atlas, bgPhase, opts = {}) {
  let title = opts.title !== false;
  const ctx = canvas.getContext('2d', { alpha: false });
  const img = ctx.createImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);
  const P = { space: '#061033', space2: '#1b2a6b' };
  const bg = proceduralBackground(P, 'podium' + (bgPhase || ''), W, H);
  buf.set(bg.pixels);
  let bgImg = null;
  if (typeof Image !== 'undefined') {
    const im = new Image();
    im.onload = () => { bgImg = im; };
    im.src = new URL('../assets/bg-podio.png', import.meta.url).href;
  }
  const conf = Array.from({ length: 90 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, c: '#fff', on: false }));
  let top = [], t = 0, cheered = false;

  function start(entries) {   // entries: [{char, points}] for places 1..3 (may be fewer)
    top = entries; t = 0; cheered = false;
    for (const c of conf) c.on = false;
  }

  // A cena é desenhada na grade W x H esticada para a tela, mas os pilotos usam pixels da tela (1 px do atlas = 1 px do
  // jogo, ou múltiplo inteiro), sem esticar nem perder detalhe. Devolve a altura ocupada, em unidades da grade.
  function sprite(entry, cx, by, frame) {
    const f = atlas && atlas.frames[`podium_${entry.char.id}_${frame}`];
    if (f) {
      const sx = view.W / W, sy = view.H / H, k = Math.max(1, Math.round(48 * sx / f.w)), w = f.w * k, h = f.h * k;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(cx * sx - w / 2), Math.round((by + 1) * sy) - h, w, h);
      ctx.restore();
      return h / sy;
    }
    ctx.fillStyle = entry.char.kartColor || '#888';
    ctx.fillRect(cx - 14, by - 40, 28, 40);
    drawText(ctx, entry.char.initials || '?', cx - 7, by - 28, 2, '#fff');
    return 40;
  }

  function step(s) {
    const x = s.cx - STEP_W / 2, h = BOTTOM - s.top;
    ctx.fillStyle = STEP_COL.rim; ctx.fillRect(x - 1, s.top - 1, STEP_W + 2, h + 2);
    ctx.fillStyle = STEP_COL.face; ctx.fillRect(x, s.top + 6, STEP_W, h - 6);
    ctx.fillStyle = STEP_COL.light; ctx.fillRect(x, s.top + 6, 3, h - 6);
    ctx.fillStyle = STEP_COL.dark; ctx.fillRect(x + STEP_W - 4, s.top + 6, 4, h - 6); ctx.fillRect(x, BOTTOM - 4, STEP_W, 4);
    ctx.fillStyle = s.color; ctx.fillRect(x, s.top, STEP_W, 6);
    STRIPES.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(x, BOTTOM - 11 + i * 3, STEP_W, 2); });   // faixas do evento
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 1, s.top, STEP_W - 2, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, s.top + 5, STEP_W, 1);
    drawText(ctx, String(s.place), s.cx - 4, Math.min(s.top + 16, BOTTOM - 17), 3, s.color, STEP_COL.rim);
  }

  function spotlight(cx, topY) {
    // cone de luz em linhas de 2 px (sem antisserrilhado)
    ctx.fillStyle = 'rgba(255,226,140,0.10)';
    for (let y = 0; y < topY; y += 2) {
      const hw = 5 + (y / topY) * 22 | 0;
      ctx.fillRect(cx - hw, y, hw * 2, 2);
    }
  }

  function draw(dt) {
    t += dt;
    if (canvas.width !== view.W || canvas.height !== view.H) { canvas.width = view.W; canvas.height = view.H; }
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(view.W / W, 0, 0, view.H / H, 0, 0);
    if (bgImg) ctx.drawImage(bgImg, 0, 0, W, H); else ctx.putImageData(img, 0, 0);
    spotlight(STEPS[1].cx, STEPS[1].top);
    if (title) drawText(ctx, 'PÓDIO FINAL', (W - textWidth('PÓDIO FINAL', 2)) / 2, 18, 2, '#ffd23f', '#3a1400');
    const celebrating = t > STEPS[1].delay + RISE + 0.2;
    for (const s of STEPS) {
      const e = top[s.place - 1];
      step(s);
      if (!e) continue;
      const k = Math.max(0, Math.min(1, (t - s.delay) / RISE));
      if (k <= 0) continue;
      const ease = 1 - (1 - k) * (1 - k);
      const by = H + 70 - (H + 70 - s.top) * ease;
      const frame = celebrating ? CHEER[(Math.floor(t * 6) + s.place * 3) & 7] : 0;
      if (k >= 1) { ctx.fillStyle = 'rgba(6,4,16,0.35)'; ctx.fillRect(s.cx - 12, s.top - 2, 24, 2); }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, s.top + 1); ctx.clip();   // rises from behind the step
      const sh = sprite(e, s.cx, by, frame);
      ctx.restore();
      if (k >= 1) {
        const nm = (e.char.shortName || e.char.name).toUpperCase();
        drawText(ctx, nm, Math.round(s.cx - textWidth(nm, 1) / 2), BOTTOM + 5, 1, '#ffffff');
        const pts = `${e.points} PTS`;
        drawText(ctx, pts, Math.round(s.cx - textWidth(pts, 1) / 2), BOTTOM + 13, 1, s.color);
        if (s.place === 1) {
          const cy = s.top - Math.round(sh) - 13 + Math.round(Math.sin(t * 3) * 2);
          const f = atlas && atlas.frames.crown;
          if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, s.cx - (f.w >> 1), cy, f.w, f.h);
          else { ctx.fillStyle = '#ffd23f'; ctx.fillRect(s.cx - 7, cy + 4, 14, 6); ctx.fillRect(s.cx - 7, cy, 2, 4); ctx.fillRect(s.cx - 1, cy, 2, 4); ctx.fillRect(s.cx + 5, cy, 2, 4); }
        }
      }
    }
    // estrelinhas piscando em volta do campeão
    if (celebrating) {
      for (let i = 0; i < TWINKLE.length; i++) {
        const ph = (t * 3 + i * 0.37) % 1.4;
        if (ph > 0.7) continue;
        const [x, y] = TWINKLE[i], r = ph < 0.35 ? 1 : 2;
        ctx.fillStyle = i & 1 ? '#fff6c0' : '#ffffff';
        ctx.fillRect(x - r, y, r * 2 + 1, 1); ctx.fillRect(x, y - r, 1, r * 2 + 1);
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

  return { start, draw, showTitle: (v) => { title = !!v; }, done: () => t > STEPS[1].delay + RISE + 0.3, justCheered: () => cheered };
}
