// Peças visuais dos menus: placas inclinadas, ícones, letreiro animado da abertura, faixas de transição, piloto em destaque,
// painéis das fases, botões da corrida e os gestos da "Ajuda". Só desenho; o fluxo das telas fica em main.js.
import { view } from '../render/view.js';
import { label, text, layoutText, C, STRIPES } from '../render/font.js';
import { drawGesture } from '../render/hud.js';
import { paintFrame } from './assets.js';

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const put = (g, f, x, y) => { if (f) g.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(x), Math.round(y), f.w, f.h); };
/** Barra com as pontas inclinadas como as faixas do evento: 1 px para o lado a cada 2 de altura. */
function slab(g, x0, x1, y, h, color, skew = 0.5) {
  g.fillStyle = color;
  for (let i = 0; i < h; i++) { const d = Math.floor((h - 1 - i) * skew); g.fillRect(x0 + d, y + i, Math.max(0, x1 - x0 - Math.floor((h - 1) * skew)), 1); }
}
/** Forma do atlas numa cor só. */
function tint(f, color) {
  const c = canvasOf(f.w, f.h), g = c.getContext('2d');
  put(g, f, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, f.w, f.h);
  return c;
}

// ---------- placas: fundo de cada elemento com data-plate, desenhado no tamanho exato dele ----------
const PLATES = {
  primary(g, w, h) { slab(g, 0, 6 + (h >> 1), 0, h, C.red); slab(g, 8, 14 + (h >> 1), 0, h, C.orange); slab(g, 16, w, 0, h, C.yellow); },
  dark(g, w, h) { slab(g, 0, w, 0, h, C.panel); },
  me(g, w, h) { slab(g, 0, w, 0, h, C.orange); },
  input(g, w, h) { slab(g, 0, w, 0, h, C.cream); },
  // cartaz: a borda de cima sobe para a direita
  poster(g, w, h) { g.fillStyle = C.ink; for (let x = 0; x < w; x++) g.fillRect(x, Math.round((w - x) / 7), 1, h); },
};
const painted = new Map();
export function createPlates(root) {
  const gp = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gp')) || 1.5;
  const paint = (el) => {
    const kind = el.dataset.plate, k = gp(), w = Math.round(el.offsetWidth / k), h = Math.round(el.offsetHeight / k), key = `${kind}|${w}|${h}`;
    if (!PLATES[kind]) { el.style.backgroundImage = ''; return; }
    if (w < 4 || h < 4 || el.dataset.p === key) return;
    if (!painted.has(key)) { const c = canvasOf(w, h); PLATES[kind](c.getContext('2d'), w, h); if (painted.size > 80) painted.clear(); painted.set(key, `url(${c.toDataURL()})`); }
    el.dataset.p = key; el.style.backgroundImage = painted.get(key);
  };
  const ro = new ResizeObserver((list) => { for (const e of list) paint(e.target); });
  const watch = (el) => { ro.observe(el); return el; };
  for (const el of root.querySelectorAll('[data-plate]')) watch(el);
  return { watch };
}

/** Ícone do atlas dentro de um <i class="ic" data-ic="nome">. */
export function paintIcon(el, atlas, name = el.dataset.ic, scale = 1) {
  let c = el.firstChild;
  if (!c || c.nodeName !== 'CANVAS') { c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); el.replaceChildren(c); }
  if (!paintFrame(c, atlas, name)) return;
  c.style.width = `calc(${c.width * scale} * var(--gp))`; c.style.height = `calc(${c.height * scale} * var(--gp))`;
}

/** Preenche os letreiros (data-t, data-f="tamanho estilo"), os ícones e o desenho técnico do capacete escritos no HTML. */
export function paintStatic(root, atlas) {
  for (const el of root.querySelectorAll('.lb')) { const [size, style] = el.dataset.f.split(' '), main = el.closest('.btn.main'); label(el, el.dataset.t, main ? { sizes: [size, 'K', 'M'], maxW: view.W - 102, style } : { size, style }); }
  for (const el of root.querySelectorAll('.ic')) paintIcon(el, atlas);
  const f = atlas.frames.helmet, st = document.documentElement.style;
  if (f) { const c = tint(f, '#364139'); st.setProperty('--helmet', `url(${c.toDataURL()})`); st.setProperty('--helmet-w', c.width); st.setProperty('--helmet-h', c.height); }
}

// ---------- abertura: o foguete passa e deixa as três faixas, que viram ATOMIKA; o 26 se desenha atrás ----------
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 - (1 - u) ** 3);
export function createLogo(canvas, atlas, bg = null) {
  const g = canvas.getContext('2d'), F = atlas.frames, ready = !!F.logo_26;
  let W = 0, H = 0, t = 0, drawn = -1, L = null, still = false;

  /** Medidas e camadas fixas, refeitas quando a tela muda de tamanho. */
  function fit(top = 0) {
    if (!ready) return;
    W = canvas.width = view.W; H = canvas.height = view.H; drawn = -1; still = false;
    const a = layoutText('CORRIDA', 'W'), b = layoutText('ATOMIKA', 'W'), num = F.logo_26, badge = F.ring, cap = a.cap;
    const row = a.w + 5 + badge.w - 9, x0 = Math.round((W - row) / 2), y26 = Math.round(H * 0.07) + top, y1 = y26 + 70, y2 = y1 + cap + 11;
    const right = Math.min(W - 6, x0 + row), ax = right - b.w;
    L = { a, b, cap, x0, y1, y2, ax, x26: Math.round((W - num.w) / 2), y26, bx: x0 + a.w + 5, by: y1 - 12, edge: y26 + num.h + 16,
      la: text('CORRIDA', { size: 'W' }), lb: text('ATOMIKA', { size: 'W' }), tag: text('Aparecida SP', { size: 'T' }) };
    // pixels do 26 em ordem de traço, sem os que passam por trás das palavras
    const c = canvasOf(num.w, num.h), q = c.getContext('2d', { willReadFrequently: true }); put(q, num, 0, 0);
    const d = q.getImageData(0, 0, num.w, num.h).data, list = [];
    for (let y = 0; y < num.h; y++) for (let x = 0; x < num.w; x++) {
      const i = (y * num.w + x) * 4; if (!d[i + 3]) continue;
      const X = x + L.x26, Y = y + L.y26;
      if (Y > y1 - 6 && Y < y1 + cap + 6 && X > x0 - 6 && X < right + 4) continue;
      if (Y > y2 - 6 && Y < y2 + cap + 6 && X < right + 5) continue;
      if (X > L.bx - 1 && X < L.bx + badge.w - 6 && Y > L.by - 1 && Y < L.by + badge.h) continue;
      list.push([(d[i] * 256 + d[i + 1]) / 65000, X, Y]);
    }
    L.line = list.sort((u, v) => u[0] - v[0]);
    // cartaz escuro com a borda inclinada: embaixo dela aparece a corrida
    L.base = canvasOf(W, H); const p = L.base.getContext('2d'); p.fillStyle = C.ink;
    for (let x = 0; x < W; x++) p.fillRect(x, 0, 1, L.edge + Math.round((W - x) / 7));
    if (bg) skyline(p);
  }

  /** Aparecida ao fundo do cartaz: o panorama da primeira pista em poucos tons escuros, sem o céu. */
  function skyline(p) {
    const tones = 7, ink = [26, 33, 29], hot = [196, 84, 44], im = p.getImageData(0, 0, W, H), d = im.data;
    const bottom = L.edge + Math.round(W * 0.075), h = Math.min(bg.h >> 1, 74), x0 = Math.round(bg.w * 0.56 - W * 1.36);   // metade do tamanho, Basílica à direita
    const lum = (x, y) => { const c = bg.pixels[y * bg.w + (x % bg.w + bg.w) % bg.w]; return (c & 255) * 0.5 + (c >> 8 & 255) * 0.4 + (c >> 16 & 255) * 0.1; };
    for (let x = 0; x < W; x++) {
      let land = false;   // de cima para baixo: o céu claro fica de fora, só a silhueta da cidade entra
      for (let y = h - 1; y >= 0; y--) {
        const sx = x * 2 + x0, sy = bg.h - 2 - y * 2, l = (lum(sx, sy) + lum(sx + 1, sy) + lum(sx, sy + 1) + lum(sx + 1, sy + 1)) / 1020;
        if (!land && l > 0.45) continue;
        land = true;
        const Y = bottom - y, i = (Y * W + x) * 4; if (Y < 0 || Y >= H || !d[i + 3]) continue;
        const v = Math.floor((0.12 + l * 1.15) * tones) / tones;
        for (let k = 0; k < 3; k++) d[i + k] = ink[k] + (hot[k] - ink[k]) * v;
      }
    }
    p.putImageData(im, 0, 0);
  }

  function paint(u) {   // u: segundos desde o começo
    const { a, b, cap, x0, y1, y2, ax } = L;
    const pen = ease((u - 0.25) / 1.3), done = pen >= 1;
    const line = (to) => { to.fillStyle = C.cream; for (let i = 0; i < L.line.length && L.line[i][0] <= pen; i++) to.fillRect(L.line[i][1], L.line[i][2], 1, 1); };
    if (done && !L.full) { L.full = canvasOf(W, H); const f = L.full.getContext('2d'); f.drawImage(L.base, 0, 0); line(f); }   // traço completo: guarda pronto
    g.clearRect(0, 0, W, H); g.drawImage(done ? L.full : L.base, 0, 0);
    if (!done) line(g);
    const glow = u > 4 ? ((u - 4) % 7) / 1.8 : 2;   // de tempos em tempos um brilho percorre o contorno
    if (glow < 1.1) for (const [o, x, y] of L.line) if (o < glow && o > glow - 0.09) { g.fillStyle = C.yellow; g.fillRect(x, y, 1, 1); g.fillRect(x + 1, y, 1, 1); }
    // foguete e faixas
    const r = F.rocket, nose = -20 + (W + r.w + 60) * Math.min(1.2, u / 0.7), tail = nose - r.w + 8;
    const hh = [9, 10, 9]; let y = y2;
    for (let i = 0; i < 3; i++) {
      const h = hh[i], end = Math.min(tail, ax + 5 + (y2 + cap - y - h) * 0.2), start = Math.min(0, tail - 10) + (2 - i) * 11 + ((ax - 84) * ease((u - 0.7) / 0.35)) | 0;
      if (end > start + 8) { g.fillStyle = STRIPES[i]; for (let k = 0; k < h; k++) g.fillRect(start + (h - k), y + k, Math.round(end - start - (h - k) - k * 0.2), 1); }
      y += h + 2;
    }
    if (nose < W + r.w) put(g, r, nose - r.w, y2 + (cap - r.h) / 2);
    // ATOMIKA aparece por trás do foguete; CORRIDA sobe letra por letra
    const seen = Math.max(0, Math.min(b.w, Math.round(tail - ax + 6)));
    if (seen) g.drawImage(L.lb, 0, 0, seen, L.lb.height, ax, y2 - L.lb.top, seen, L.lb.height);
    for (let i = 0; i < a.list.length; i++) {
      const e = ease((u - 0.55 - i * 0.05) / 0.35), { g: gl, x } = a.list[i];
      if (e <= 0) continue;
      const up = Math.round((1 - e) * cap);
      g.drawImage(L.la, x, L.la.top, gl.w, cap - up, x0 + x, y1 + up, gl.w, cap - up);
    }
    // anel do peixe e plaqueta, que balança pendurada
    const v = u - 1.05;
    if (v > 0) {
      const idle = v > 4 ? Math.exp(-((v - 4) % 7) * 1.1) * 0.6 : 0, sw = (Math.exp(-v * 1.6) + idle) * Math.sin(v * 7), k = 3 + Math.round(sw * 3), fall = Math.round((1 - ease(v / 0.25)) * -30);
      put(g, F.ring_back, L.bx, L.by); put(g, F[`tag_${Math.max(0, Math.min(6, k))}`], L.bx, L.by + fall); if (!fall) put(g, F.ring, L.bx, L.by);
    }
    if (u > 1.3) g.drawImage(L.tag, x0, L.y26 + F.logo_26.h + 13 - L.tag.top);
  }

  return {
    fit, restart() { t = 0; drawn = -1; still = false; },
    draw(dt, reduced) {
      if (!ready || !L) return;
      if (reduced) { if (!still) { paint(3.9); still = true; } return; }
      t += dt;
      const step = Math.floor(t * (t < 2.2 ? 60 : 20));   // depois da entrada, 20 quadros por segundo bastam
      if (step === drawn) return;
      drawn = step; paint(t);
    },
  };
}

// ---------- troca de tela: as três faixas atravessam, a tela velha some na frente delas e a nova aparece atrás ----------
export function createSweep(canvas) {
  const g = canvas.getContext('2d'), T = 450, SK = 0.5;
  let raf = 0, end = null;
  const stop = () => { cancelAnimationFrame(raf); if (end) end(); end = null; };
  return {
    run(from, to) {
      stop();
      const W = canvas.width = view.W, H = canvas.height = view.H, lean = H / 3 * SK, len = W * 0.72, span = W + len + lean * 2 + 70, t0 = performance.now();
      const cut = (x) => `${x * 100 / W}%`;
      const clip = (x) => {   // x: linha da troca, no meio das faixas
        const a = cut(x + lean), b = cut(x - lean);
        to.style.clipPath = `polygon(-10% 0, ${a} 0, ${b} 100%, -10% 100%)`;
        if (from) from.style.clipPath = `polygon(${a} 0, 110% 0, 110% 100%, ${b} 100%)`;
      };
      canvas.hidden = false; if (from) from.classList.add('leaving');
      end = () => { canvas.hidden = true; to.style.clipPath = ''; if (from) { from.classList.remove('leaving'); from.style.clipPath = ''; } };
      const step = (now) => {
        const u = Math.min(1, (now - t0) / T), head = -lean + span * (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u));
        if (u >= 1) { stop(); return; }
        g.clearRect(0, 0, W, H);
        const h = Math.ceil(H / 3);
        for (let i = 0; i < 3; i++) {
          const x = Math.round(head - i * 22 - (i - 1) * lean * 0.66);
          g.fillStyle = STRIPES[i];
          for (let y = 0; y < h; y += 2) { const d = Math.round((h / 2 - y) * SK); g.fillRect(x - len + d, i * h + y, len, 2); }
        }
        clip(head - len / 2 - 20);
        raf = requestAnimationFrame(step);
      };
      clip(-lean * 2); raf = requestAnimationFrame(step);
    },
  };
}

// ---------- piloto em destaque: painel na cor dele, retrato recortado e o kart girando ----------
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), c = (s) => Math.round(Math.max(0, Math.min(255, ((n >> s) & 255) * f))); return `rgb(${c(16)},${c(8)},${c(0)})`; };
export function createHero(canvas, atlas) {
  const g = canvas.getContext('2d'), F = atlas.frames;
  let ch = null, t = 0, since = 9, w = 0, h = 0;
  function fit() {
    const gp = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gp')) || 1.5;
    w = Math.max(60, Math.round(canvas.clientWidth / gp)); h = Math.max(60, Math.round(canvas.clientHeight / gp));
    canvas.width = w * 2; canvas.height = h * 2;                                   // 2 px por pixel do jogo: permite ampliar em meios
  }
  return {
    fit, set(c) { if (c !== ch) since = 0; ch = c; },
    draw(dt, reduced) {
      if (!ch) return;
      if (!w) fit();
      t += reduced ? 0 : dt; since += dt;
      const W = w * 2, H = h * 2, drop = Math.round(W / 7), e = reduced ? 1 : ease(since / 0.32);
      g.imageSmoothingEnabled = false; g.clearRect(0, 0, W, H);
      const floor = (x) => H - drop + Math.round((W - x) / 7 / 2) * 2;             // borda de baixo inclinada, em degraus de 1 px do jogo
      g.fillStyle = shade(ch.kartColor, 0.74); for (let x = 0; x < W; x += 2) g.fillRect(x, 0, 2, floor(x));
      // três faixas largas, em dois tons da cor do piloto, entram junto com ele
      for (let i = 0; i < 3; i++) {
        const y0 = Math.round(H * (0.2 + i * 0.2) / 2) * 2, hh = Math.round(H * 0.17 / 2) * 2, x1 = W * (0.86 - i * 0.1) * e; g.fillStyle = shade(ch.kartColor, 0.92 + i * 0.05);
        for (let y = 0; y < hh; y += 2) g.fillRect(0, y0 + y, Math.round((x1 + (hh - y) / 2) / 2) * 2, 2);
      }
      const p = F[`portrait_${ch.id}`];
      if (p) {
        const k = Math.max(1, Math.min(4, Math.floor((H - drop * 0.4) / p.h))), s = p.w * k, x = Math.round(W * 0.60 - s / 2 + (1 - e) * 60);
        g.save(); g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, floor(W)); g.lineTo(0, floor(0)); g.clip();
        g.drawImage(p.img, p.x, p.y, p.w, p.h, x, Math.round((floor(x + s / 2) - s) / 2) * 2 + 8, s, s); g.restore();
      }
      const n = F[`kart_${ch.id}_spin7`] ? 8 : 4, a = Math.floor(t * (n === 8 ? 7 : 4)) % n, kf = F[`kart_${ch.id}_spin${reduced ? 0 : a}`] || F[`kart_${ch.id}_c`];
      if (kf) { const x = Math.round(W * 0.2 - kf.w - (1 - e) * 120), y = floor(W * 0.2) - kf.h * 2 - 10; g.drawImage(kf.img, kf.x, kf.y, kf.w, kf.h, x, y, kf.w * 2, kf.h * 2); }
    },
  };
}

// ---------- fases: um painel torto para cada uma, como no letreiro ATMK; o da vez fica aceso ----------
const PANELS = [[0, 9, 14, 0], [10, 10, 0, 9], [18, 0, 5, 5], [15, 4, 12, 3]];   // folga de cada canto: em cima (esq., dir.) e embaixo (dir., esq.)
const LIT = [[C.yellow, 'ink'], [C.orange, 'ink'], [C.red, 'white']];
export function paintPhases(canvas, total, now) {
  const W = view.W - 24, H = 78, gap = 5, g = canvas.getContext('2d'), w = Math.floor((W - gap * (total - 1)) / total);
  canvas.width = W; canvas.height = H;
  canvas.style.width = `calc(${W} * var(--gp))`; canvas.style.height = `calc(${H} * var(--gp))`;
  for (let i = 0; i < total; i++) {
    const on = i === now, [color, style] = on ? LIT[i % LIT.length] : [C.panel, i < now ? 'soft' : 'slate'], [tl, tr, br, bl] = PANELS[i % PANELS.length], x0 = i * (w + gap), low = on ? 0 : 6;
    g.fillStyle = color;
    for (let x = 0; x < w; x++) { const u = x / w, a = Math.round(tl + (tr - tl) * u) + low, b = Math.round(bl + (br - bl) * u) + low; g.fillRect(x0 + x, a, 1, H - a - b); }
    const c = text(String(i + 1), { size: on ? 'X' : 'L', style });
    g.drawImage(c, x0 + ((w - c.width) >> 1), Math.round((H - c.cap) / 2) - c.top + 2);
  }
}

// ---------- botão de poder: a plaqueta do evento enche de baixo para cima com a luz ----------
export function createPowerFace(canvas, atlas) {
  const g = canvas.getContext('2d'), F = atlas.frames, D = 56, f = F.tag_big;
  const dim = f && tint(f, C.slate), full = f && tint(f, C.orange), lit = f && tint(f, C.ink);
  let step = -1, on = null;
  return {
    reset() { step = -1; on = null; },
    /** level 0..1 (luz ou tempo de poder); ready: pronto ou em uso. Só redesenha quando muda. */
    set(level, ready) {
      const s = f ? Math.round(Math.max(0, Math.min(1, level)) * f.h) : 0;
      if (s === step && ready === on) return;
      step = s; on = ready;
      g.clearRect(0, 0, D, D); put(g, F[ready ? 'bt_power_on' : 'bt_power'], 0, 0);
      if (!f) return;
      const x = 30 - (f.w >> 1), y = 28 - (f.h >> 1);
      const part = (c, a, b) => { if (b > a) g.drawImage(c, 0, a, f.w, b - a, x, y + a, f.w, b - a); };
      part(ready ? lit : dim, 0, f.h - s); part(ready ? lit : full, f.h - s, f.h);
    },
  };
}

/** Item na mão; a moldura mostra o nível dele (0 creme, 1 laranja, 2 vermelha) e as estrelinhas, quantos níveis ele tem. */
export function paintItemFace(canvas, atlas, id, tier = 0) {
  const g = canvas.getContext('2d'), F = atlas.frames, it = id && F[`it_${id}`];
  const lv = Math.max(0, Math.min(2, tier | 0));
  g.clearRect(0, 0, 56, 56);
  put(g, F[id ? `bt_item${lv}` : 'bt_item_off'], 0, 0);
  if (it) put(g, it, 28 - it.w / 2, 28 - it.h / 2);
  if (id) for (let i = 0; i < lv; i++) put(g, F.star_s, 1 + i * 11, 1);
}

// ---------- "Ajuda": um gesto por linha, o que a mão faz e o que acontece ----------
const HELP = [
  ['drag', 'Arraste', ['o kart segue', 'o seu dedo'], 'Arraste o dedo para os lados: o kart vai para onde o dedo vai'],
  ['hold', 'Puxe', ['na curva e solte:', 'ganha turbo'], 'Arraste para dentro da curva e solte para ganhar turbo'],
  ['slip', 'Vácuo', ['cole em alguém', 'e saia de lado'], 'Fique atrás de alguém para ganhar velocidade e saia para o lado'],
  ['tap', 'Toque', ['usa o item. Atrás,', 'vem item melhor'], 'Toque rápido usa o item. Quanto mais atrás você está, melhor o item'],
  ['swipe', 'Deslize', ['para cima e use', 'o poder'], 'Deslize o dedo para cima para usar o poder, quando a plaqueta encher'],
];
export function createHelp(list, atlas) {
  const F = atlas.frames, W = 84, cells = [];
  let t = 0, H = 0;
  for (const [kind, verb, lines, say] of HELP) {
    const li = document.createElement('li'), c = canvasOf(W, 80), d = document.createElement('div'), p = document.createElement('p');
    c.setAttribute('aria-hidden', 'true'); d.className = 'say';
    d.append(label(p, verb, { size: 'K', style: 'white', say }));
    for (const line of lines) d.append(label(document.createElement('p'), line, { size: 'S', style: 'soft', say: '' }));
    li.append(c, d); list.append(li); cells.push([kind, c, c.getContext('2d')]);
  }
  const row = list.firstChild;
  return {
    draw(dt, reduced) {
      t += dt;
      const h = Math.min(88, Math.floor(row.clientHeight * view.H / Math.max(1, document.querySelector('#stage').clientHeight)) - 2);   // linhas baixas cortam o punho da luva
      if (h !== H && h > 20) { H = h; for (const [, c] of cells) { c.height = H; c.style.height = `calc(${H} * var(--gp))`; } }
      const u = reduced ? 0.5 : t, mid = H >> 1;
      for (const [kind, , g] of cells) { g.imageSmoothingEnabled = false; g.clearRect(0, 0, W, H); drawGesture(g, F, kind, W / 2, kind === 'slip' ? mid + 8 : kind === 'swipe' ? mid - 10 : mid - 12, u, 22); }
    },
  };
}
