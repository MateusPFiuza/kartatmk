// Pódio final (canvas), na grade de pixels da tela: três painéis nas cores do evento, os pilotos sobem um de cada vez
// (3º, 2º, 1º) e, quando o campeão chega, as três faixas disparam atrás dele. Fundo chapado. Sem alocação por quadro.
import { view } from './view.js';
import { text, stackText, C, STRIPES } from './font.js';

// lugar, coluna, altura do painel, cor, cor do número, atraso e folga de baixo (esquerda, direita), como no letreiro ATMK
const STEPS = [
  { place: 3, col: 2, h: 46, color: C.red, ink: 'white', delay: 0.2, l: 0, r: 9 },
  { place: 2, col: 0, h: 64, color: C.orange, ink: 'ink', delay: 1.2, l: 9, r: 0 },
  { place: 1, col: 1, h: 92, color: C.yellow, ink: 'ink', delay: 2.2, l: 0, r: 0 },
];
const RISE = 0.7, GAP = 5, FEET = 116;
// sequência da comemoração (quadros do atlas: 0 acena baixo, 1 braços para cima, 2 pulo, 3 acena com uma mão)
const CHEER = [1, 2, 2, 1, 3, 0, 3, 1];
const PAPER = [...STRIPES, C.cream];

export function createPodium(canvas, atlas) {
  const ctx = canvas.getContext('2d', { alpha: false }), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const conf = Array.from({ length: 44 }, (_, i) => ({ x: 0, y: 999, v: 0, c: PAPER[i & 3] }));
  let top = [], t = 0;

  function start(entries) {   // entries: [{char, points}] para o 1º, 2º e 3º (pode ter menos)
    top = entries.map((e) => {
      const nm = e.char.shortName || e.char.name, wide = (view.W - 24) / 3, one = text(nm, { size: 'S' }), ws = nm.split(' ');
      const name = one.width <= wide || ws.length < 2 ? one : stackText([ws[0], ws.slice(1).join(' ')], ['S'], wide, { center: true });
      return { ...e, name, pts: text(String(e.points), { size: 'K', style: 'sun' }) };
    });
    t = 0;
    for (const c of conf) c.y = 9999;
  }

  function sprite(e, cx, y, frame) {
    const f = atlas.frames[`podium_${e.char.id}_${frame}`];
    if (f) { ctx.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(cx - f.w / 2), Math.round(y - f.h), f.w, f.h); return; }
    ctx.fillStyle = e.char.kartColor || C.slate; ctx.fillRect(Math.round(cx) - 24, Math.round(y) - 70, 48, 70);
  }

  function draw(dt) {
    t += dt;
    const { W, H } = view, w = Math.floor((W - 24 - GAP * 2) / 3), base = H - 184, tall = Math.max(0.6, Math.min(1.4, (base - 200) / 92)), end = STEPS[2].delay + RISE, party = t > end;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
    // faixas subindo atrás do campeão
    if (party) {
      const x0 = 12 + w + GAP, bar = Math.floor((w - 8) / 3), y1 = base - Math.round(STEPS[2].h * tall) - 4, up = Math.min(1, (t - end) / 0.35);
      for (let i = 0; i < 3; i++) {
        const y0 = Math.round(y1 + (96 + (2 - i) * 14 - y1) * up);
        ctx.fillStyle = STRIPES[i];
        for (let x = 0; x < bar; x++) ctx.fillRect(x0 + i * (bar + 4) + x, y0 + (bar - x), 1, y1 - y0 - (bar - x));
      }
    }
    for (const s of STEPS) {
      const e = top[s.place - 1], x = 12 + s.col * (w + GAP), cx = x + w / 2, sh = Math.round(s.h * tall), y = base - sh, k = Math.max(0, Math.min(1, (t - s.delay) / RISE));
      ctx.fillStyle = C.slate;                                                // fundo claro atrás de cada piloto: roupa escura não some
      for (let i = 0; i < w && s.place > 1; i++) { const lean = Math.round(i / 7); ctx.fillRect(x + i, y - 126 + (s.col ? 12 - lean : lean), 1, 122 - (s.col ? 12 - lean : lean)); }
      if (e && k > 0) {
        const rise = 1 - (1 - k) ** 3, frame = party ? (calm.matches ? 1 : CHEER[(Math.floor(t * 6) + s.place * 3) & 7]) : 0;
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, y + 1); ctx.clip();   // sobe por trás do painel
        sprite(e, cx, y + 2 + (1 - rise) * FEET, frame);
        ctx.restore();
      }
      ctx.fillStyle = s.color;
      for (let i = 0; i < w; i++) ctx.fillRect(x + i, y, 1, sh + Math.round(s.l + (s.r - s.l) * i / w));
      const n = text(String(s.place), { size: sh < 44 ? 'K' : s.place === 1 && sh > 70 ? 'X' : 'W', style: s.ink });
      ctx.drawImage(n, Math.round(cx - n.width / 2), y + Math.round((sh - n.cap) / 2) - n.top);
      if (e && k >= 1) { ctx.drawImage(e.name, Math.round(cx - e.name.width / 2), base + 18 - (e.name.top || 0)); ctx.drawImage(e.pts, Math.round(cx - e.pts.width / 2), base + 22 + e.name.height - e.pts.top); }
    }
    // papel picado: pedaços das faixas
    if (party && !calm.matches) {
      for (const c of conf) {
        if (c.y > H) { if (Math.random() < 0.05) { c.x = Math.random() * W; c.y = -8; c.v = 60 + Math.random() * 60; } continue; }
        c.y += c.v * dt; c.x -= c.v * 0.35 * dt;
        ctx.fillStyle = c.c;
        const x = Math.round(c.x), y = Math.round(c.y);
        ctx.fillRect(x + 2, y, 2, 2); ctx.fillRect(x + 1, y + 2, 2, 2); ctx.fillRect(x, y + 4, 2, 2);
      }
    }
    return t;
  }

  return { start, draw, showTitle() {}, done: () => t > STEPS[2].delay + RISE + 0.3, justCheered: () => t > STEPS[2].delay + RISE };
}
