// O visual de cada poder e dos itens especiais, desenhado pelo renderer: o que fica atrás do kart (`behind`), na frente dele
// (`front`) e solto na pista (`field`). Tudo em pixels inteiros e sem alocação por quadro.
import { RAY_LEN, RAY_HALF, powerOf } from '../engine/powers.js';
import { halfAt } from '../engine/track.js';

const DOVES = [[-0.95, 0.75, 0], [0.95, 0.85, 1.7], [-0.5, 1.3, 3.1], [0.55, 1.38, 4.4], [0, 1.62, 5.5]];

export function createPowerFx({ ctx, project, blit, atlas }) {
  const colorsOf = (k) => k.char.power?.colors || ['#ffffff', '#ffffff'];

  /** Faixa no chão entre dois raios (em unidades da pista), linha a linha, sem serrilhado suavizado. */
  function beam(d0, x0, d1, a0, b0, a1, b1, h, color, alpha) {
    ctx.fillStyle = color; ctx.globalAlpha = alpha;
    let py = 0, pa = 0, pb = 0, has = false;
    for (let i = 0; i <= 18; i++) {
      const f = i / 18, d = d0 + (d1 - d0) * f * f, u = (d - d0) / (d1 - d0), p = project(d, x0, h);
      if (!p.ok) { has = false; continue; }
      const xa = p.x + (a0 + (a1 - a0) * u) * p.s, xb = p.x + (b0 + (b1 - b0) * u) * p.s, y = p.y;
      if (has && py > y && y < p.clip + 6) for (let r = Math.floor(py); r > y; r -= 1) {
        const q = (py - r) / (py - y), l = Math.round(pa + (xa - pa) * q), w = Math.round(pb + (xb - pb) * q) - l;
        if (w > 0) ctx.fillRect(l, r, w, 1);
      }
      py = y; pa = xa; pb = xb; has = true;
    }
    ctx.globalAlpha = 1;
  }

  function behind(k, x, y, w, t, cl) {
    const fx = powerOf(k), fade = Math.min(1, k.powerT * 3), age = k.powerMax - k.powerT;
    if (k.novaT > 0) nova(k, x, y, w, t, cl, false);
    if (!fx) return;
    if (fx === 'rays') {
      const L = RAY_LEN * Math.min(1, age * 4), wob = Math.sin(t * 18) * 1.5, W = RAY_HALF;
      ctx.globalCompositeOperation = 'lighter';
      beam(k.d + 8, k.x, k.d + L, -5, 0, -W - wob, -2, 9, '#c81e36', 0.62 * fade); beam(k.d + 8, k.x, k.d + L, 0, 5, 2, W + wob, 9, '#8fc4f0', 0.62 * fade);
      for (let i = 0; i < 4; i++) {   // fios mais claros correndo dentro de cada feixe
        const u = ((t * 1.6 + i * 0.25) % 1) * W * 0.8 + 3;
        beam(k.d + 8, k.x, k.d + L, -2, -1, -u - 2, -u, 10, '#ff8a96', 0.6 * fade); beam(k.d + 8, k.x, k.d + L, 1, 2, u, u + 2, 10, '#ffffff', 0.6 * fade);
      }
      fan(x, y - w * 0.42, w, t, -1, ['#d8203c', '#ff5a6e', '#ffb0b8'], 0.6 * fade * Math.min(1, age * 5));
      fan(x, y - w * 0.42, w, t, 1, ['#6fb0ee', '#bfe0ff', '#ffffff'], 0.6 * fade * Math.min(1, age * 5));
      ctx.globalCompositeOperation = 'source-over';
    } else if (fx === 'giant') {
      ctx.globalAlpha = 0.85 * fade;
      burst(x, y - w * 0.5, w * (1.75 + 0.18 * Math.sin(t * 16)), cl);
      ctx.globalAlpha = 1;
    } else if (fx === 'orbit') atoms(k, x, y, w, t, cl, false);
    else if (fx === 'tide') tide(k, x, y, w, t, cl);
    else if (fx === 'rocket') {
      ctx.globalAlpha = 0.5 * fade; burst(x, y - w * 0.3, w * (1.5 + 0.25 * ((t * 24 | 0) & 1)), cl); ctx.globalAlpha = 1;
    } else if (fx === 'wave') halo(x, y - w * 0.4, w, t, colorsOf(k), fade);
  }
  /** Leque de luz que sobe do kart, em fios de 2 px que correm para fora. */
  function fan(x, cy, w, t, side, cs, alpha) {
    const n = 11, L = w * 2.1;
    for (let i = 0; i < n; i++) {
      const a = 0.16 + i / (n - 1) * 0.86, dx = Math.sin(a) * side, dy = -Math.cos(a), len = L * (0.82 + 0.18 * Math.sin(t * 15 + i * 2.3));
      ctx.fillStyle = cs[i % 3]; 
      for (let r = w * 0.16; r < len; r += 3) {
        ctx.globalAlpha = alpha * (1 - r / len) * (0.65 + 0.35 * Math.sin(r * 0.13 - t * 30 + i));
        if (ctx.globalAlpha <= 0.02) continue;
        const q = Math.max(2, Math.round(r * 0.085)); ctx.fillRect(Math.round(x + dx * r - q / 2), Math.round(cy + dy * r), q, 4);
      }
    }
    ctx.globalAlpha = 1;
  }
  const burst = (x, cy, w, cl) => blit('fx_burst', x, cy + w * 0.48, w, cl);

  function front(k, x, y, w, t, cl) {
    const fx = powerOf(k);
    if (k.magnetOn >= 0 && k.magnetT > 0) k.magnetX = x, k.magnetY = y - w * 0.45;
    if (k.novaT > 0) nova(k, x, y, w, t, cl, true);
    if (!fx) return;
    if (fx === 'rocket') {
      const f = 0.6 + 0.12 * ((t * 26 | 0) & 1);
      jet(x, y - w * 0.36, w * f, t);
    } else if (fx === 'orbit') atoms(k, x, y, w, t, cl, true);
    else if (fx === 'flight') {
      for (let i = 0; i < DOVES.length; i++) {
        const [dx, dy, ph] = DOVES[i], u = Math.min(1, (k.powerMax - k.powerT) * 3), far = (1 - u) * w * 1.6 + (k.powerT < 0.4 ? (0.4 - k.powerT) * w * 3 : 0);
        blit(`fx_dove_${Math.sin(t * 13 + ph) > 0 ? 0 : 1}`, x + dx * w + Math.sin(t * 2.6 + ph) * w * 0.1 + Math.sign(dx) * far, y - dy * w + w * 0.35 + Math.cos(t * 3.1 + ph) * w * 0.07, w * (i === 4 ? 0.62 : 0.46), cl);
      }
    } else if (fx === 'serve') {
      for (let i = 0; i < 4; i++) { const a = t * 3.2 + i * 1.571; blit('fx_bread', x + Math.cos(a) * w * 0.78, y - w * 0.42 + Math.sin(a) * w * 0.2, w * (0.38 + 0.06 * Math.sin(a)), cl); }
    } else if (fx === 'tornado') wind(x, y, w, t, colorsOf(k));
  }

  /** Jato: a chama aponta para a câmera e treme. */
  function jet(x, y, w, t, cl = 1e9) { const f = atlas.frames.fx_jet_0; if (f) blit(`fx_jet_${(t * 22 | 0) & 1}`, x, y + w * f.h / f.w, w, cl); }

  function atoms(k, x, y, w, t, cl, inFront) {
    for (let i = 0; i < 3; i++) {
      const a = t * 6.5 + i * 2.094, s = Math.sin(a);
      if ((s > 0) !== inFront) continue;
      const px = x + Math.cos(a) * w * 0.92, py = y - w * 0.2 + s * w * 0.22, z = w * (0.44 + 0.1 * s);
      ctx.fillStyle = '#a86bff'; ctx.globalAlpha = 0.6;
      for (let j = 1; j < 5; j++) { const b = a - j * 0.13, q = Math.max(1, Math.round(w * 0.05 * (5 - j) / 3)); ctx.fillRect(Math.round(x + Math.cos(b) * w * 0.92), Math.round(y - w * 0.32 + Math.sin(b) * w * 0.22), q, q); }
      ctx.globalAlpha = 1;
      blit('fx_atom', px, py, z, cl);
    }
  }

  /** Maré: duas cristas abrem caminho dos dois lados do kart e a pista fica coberta de água. */
  function tide(k, x, y, w, t, cl) {
    const up = Math.min(1, (k.powerMax - k.powerT) * 3, k.powerT * 3), s = w / 26, roll = Math.sin(t * 10) * 3 * s;
    ctx.globalAlpha = 0.45 * up; ctx.fillStyle = '#1fa583';
    ctx.fillRect(Math.round(x - w * 1.75), Math.round(y - w * 0.08), Math.round(w * 3.5), Math.round(w * 0.16));
    ctx.globalAlpha = 0.95;
    blit('fx_wave', x - w * 1.18, y + w * 0.1 + roll * 0.4, w * 1.6, cl, false, 1, up * (1 + 0.08 * Math.sin(t * 12)));
    blit('fx_wave', x + w * 1.18, y + w * 0.1 - roll * 0.4, w * 1.6, cl, true, 1, up * (1 + 0.08 * Math.cos(t * 12)));
    ctx.globalAlpha = 1;
  }
  function halo(x, cy, w, t, cs, fade) {
    ctx.globalAlpha = 0.8 * fade;
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * 6.283 + t * 2, r = w * (0.72 + 0.1 * Math.sin(t * 12 + i * 1.7)), q = Math.max(2, Math.round(w * 0.05));
      ctx.fillStyle = cs[i & 1]; ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 0.85), q, q);
    }
    ctx.globalAlpha = 1;
  }
  function wind(x, y, w, t, cs) {
    for (let i = 0; i < 16; i++) {
      const u = (t * 1.9 + i / 16) % 1, a = t * 9 + i * 1.3, r = w * (0.35 + 0.4 * u), len = Math.max(3, Math.round(w * 0.16));
      ctx.fillStyle = cs[i & 1]; ctx.globalAlpha = 0.85 * (1 - u);
      ctx.fillRect(Math.round(x + Math.cos(a) * r - len / 2), Math.round(y - u * w * 1.25 + Math.sin(a) * w * 0.08), len, Math.max(1, Math.round(w * 0.03)));
    }
    ctx.globalAlpha = 1;
  }
  const NOVA = ['#fff6c0', '#ffd23f', '#7fe8ff', '#ff9ad8'];
  /** Núcleo Atômico: o kart vira o núcleo, com clarão e três órbitas; metade de cada órbita passa por trás dele. */
  function nova(k, x, y, w, t, cl, inFront) {
    if (k.novaT < 1 && ((t * 12) | 0) & 1) return;   // pisca quando está acabando
    const cy = y - w * 0.42;
    if (!inFront) { ctx.globalAlpha = 0.95; burst(x, cy, w * (2 + 0.2 * Math.sin(t * 18)), cl); ctx.globalAlpha = 1; }
    for (let o = 0; o < 3; o++) {
      const rot = o * 1.047 + 0.3, cr = Math.cos(rot), sr = Math.sin(rot), R = w * 0.98, r = w * 0.36, q = Math.max(2, Math.round(w * 0.045)), run = t * 9 + o * 2;
      for (let i = 0; i < 44; i++) {
        const a = i / 44 * 6.283, s = Math.sin(a);
        if ((s > 0) !== inFront) continue;
        const near = ((a - run) % 6.283 + 6.283) % 6.283, ex = Math.cos(a) * R, ey = s * r;
        ctx.fillStyle = near < 0.9 ? '#ffffff' : NOVA[(o + (t * 10 | 0)) & 3]; ctx.globalAlpha = near < 0.9 ? 1 : 0.7;
        ctx.fillRect(Math.round(x + ex * cr - ey * sr), Math.round(cy + ex * sr + ey * cr), q, q);
        if (near < 0.15) { ctx.fillStyle = '#fff6c0'; ctx.fillRect(Math.round(x + ex * cr - ey * sr) - q, Math.round(cy + ex * sr + ey * cr) - q, q * 3, q * 3); }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Coisas soltas na pista. `p` é a projeção do ponto do chão (some depois de outra chamada a project). */
  function field(f, p, race, t) {
    const s = p.s;
    if (f.type === 'tornado') blit(`fx_tornado_${(t * 14 + f.d * 0.01 | 0) & 1}`, p.x + Math.sin(t * 9 + f.x) * 2 * s, p.y + 2 * s, 36 * s, p.clip);
    else if (f.type === 'fire') blit(`fx_fire_${(t * 12 + f.d * 0.1 | 0) & 1}`, p.x, p.y + 1.5 * s, 25 * s * Math.min(1, f.t * 2.5), p.clip);
  }
  /** Anel da onda: uma parede baixa de energia que cresce pela pista. */
  function ring(f, race, t) {
    const cs = colorsOf(race.karts[f.owner]), half = halfAt(race.track, f.d) + 14, fade = Math.min(1, f.t * 4);
    for (let i = 0; i < 72; i++) {
      const a = i / 72 * 6.283, dx = Math.sin(a) * f.r / 1.4;
      if (Math.abs(f.x + dx) > half) continue;
      const p = project(f.d + Math.cos(a) * f.r, f.x + dx);
      if (!p.ok || p.y > p.clip + 2) continue;
      const h = Math.max(2, Math.round((9 + 4 * Math.sin(t * 20 + i)) * p.s)), w = Math.max(2, Math.round(f.r * 0.075 * p.s) + 1), x = Math.round(p.x - w / 2), y = Math.round(p.y);
      ctx.globalAlpha = 0.8 * fade; ctx.fillStyle = cs[0]; ctx.fillRect(x, y - h, w, h);
      ctx.fillStyle = cs[1]; ctx.fillRect(x, y - h, w, Math.max(1, h >> 2));
      ctx.globalAlpha = 0.35 * fade; ctx.fillStyle = cs[0]; ctx.fillRect(x, y - h * 2, w, h);
    }
    ctx.globalAlpha = 1;
  }
  /** Ímã: raio elétrico entre o kart e quem ele está puxando. */
  function magnet(k, o, t) {
    const b = project(o.d, o.x, 12 + o.z);
    if (!b.ok || !k.magnetX) return;
    const x1 = b.x, y1 = b.y, x0 = k.magnetX, y0 = k.magnetY, n = 12;
    for (let line = 0; line < 2; line++) {
      ctx.fillStyle = line ? '#ffffff' : '#35d6ff';
      let px = x0, py = y0;
      for (let i = 1; i <= n; i++) {
        const u = i / n, j = i === n ? 0 : (Math.sin(i * 12.9 + (t * 24 | 0) * 7.7 + line) * 9) * (1 - u * 0.6), x = x0 + (x1 - x0) * u + j, y = y0 + (y1 - y0) * u + j * 0.4;
        const m = Math.max(2, Math.ceil(Math.hypot(x - px, y - py) / 2)), q = line ? 1 : 3;
        for (let s = 0; s < m; s++) ctx.fillRect(Math.round(px + (x - px) * s / m), Math.round(py + (y - py) * s / m), q, q);
        px = x; py = y;
      }
    }
  }
  return { behind, front, field, ring, magnet, jet };
}
