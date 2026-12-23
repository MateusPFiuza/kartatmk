// Letreiro do jogo. O atlas "ui" guarda só a forma das letras (tools/generate_ui.py); aqui elas ganham degradê, brilho,
// contorno e sombra e viram um canvas pronto, guardado em cache. Durante a corrida o HUD só copia esses canvases.
//   text('TURBO!', { size: 'X', style: 'sun', bounce: true })  -> canvas (com .cap, .top: linha da maiúscula, em px)
//   label(elemento, 'Correr', { size: 'M', style: 'white' })   -> letreiro num elemento HTML, com o texto acessível
//   drawText(ctx, str, x, y, scale, cor, sombra)               -> compatível com a versão antiga (grade de 3x5 por letra)

// cap: altura da maiúscula; head/foot: folga para acento e cedilha; pad: sobra lateral da letra inclinada; out: contorno; drop: sombra
const slant = (sh, cap, head, foot) => Math.ceil(sh * foot) + Math.ceil(sh * (cap + head));
const SIZES = {
  G: { cap: 74, head: 4, foot: 2, pad: slant(0.13, 74, 4, 2), gap: 5, out: 4, drop: 6, amp: 0 },
  X: { cap: 42, head: 15, foot: 8, pad: slant(0.13, 42, 15, 8), gap: 3, out: 3, drop: 4, amp: 2 },
  W: { cap: 34, head: 13, foot: 7, pad: slant(0.13, 34, 13, 7), gap: 3, out: 2.4, drop: 4, amp: 2 },
  L: { cap: 27, head: 11, foot: 6, pad: slant(0.13, 27, 11, 6), gap: 2, out: 2.2, drop: 3, amp: 2 },
  K: { cap: 20, head: 8, foot: 5, pad: slant(0.1, 20, 8, 5), gap: 2, out: 2, drop: 2, amp: 1 },
  M: { cap: 15, head: 6, foot: 4, pad: 0, gap: 2, out: 1.4, drop: 2, amp: 1 },
  S: { cap: 9, head: 3, foot: 2, pad: 0, gap: 1, out: 1, drop: 1, amp: 0 },
  T: { cap: 7, head: 3, foot: 2, pad: 0, gap: 1, out: 1, drop: 0, amp: 0 },
};
const INK = '#1c0b33';
export const STYLES = {
  sun: { ramp: ['#fff9b0', '#ffe03a', '#ffa21f', '#f2501f'], hi: '#ffffff', lo: '#a81c2a', out: INK, drop: '#5a1238' },
  sky: { ramp: ['#eaffff', '#7af0ff', '#2fa8ff', '#2b56e6'], hi: '#ffffff', lo: '#1c2f9a', out: INK, drop: '#141a5c' },
  mint: { ramp: ['#f3ffe0', '#a8ff7a', '#29d67c', '#0a8f7c'], hi: '#ffffff', lo: '#07535c', out: INK, drop: '#06393f' },
  pink: { ramp: ['#fff0fa', '#ff9ade', '#ff4fae', '#c81f8a'], hi: '#ffffff', lo: '#7a0f5c', out: INK, drop: '#4a0a3c' },
  bronze: { ramp: ['#fff0d8', '#ffc48a', '#f08a3c', '#b84c1c'], hi: '#ffffff', lo: '#7a2a14', out: INK, drop: '#4a1410' },
  white: { ramp: ['#ffffff', '#ffffff', '#d5e2ff', '#a9bdf5'], hi: '#ffffff', lo: '#7d8fd6', out: INK, drop: INK },
  soft: { ramp: ['#dfe7ff', '#c3cff8'], hi: '#dfe7ff', lo: '#c3cff8', out: '#10163a', drop: '#10163a' },
  ink: { ramp: ['#2a1150', '#1c0b33'], hi: '#2a1150', lo: '#1c0b33', out: null, drop: null },
};

const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const u32 = (c, a = 255) => ((a << 24) | ((c[2] & 255) << 16) | ((c[1] & 255) << 8) | (c[0] & 255)) >>> 0;
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Estilo de letreiro a partir de uma cor (nome do piloto, por exemplo). */
const tinted = new Map();
export function styleFrom(hex) {
  let s = tinted.get(hex);
  if (!s) {
    const c = rgb(hex), w = [255, 255, 255], k = [28, 11, 51];
    s = { ramp: [toHex(mix(c, w, 0.86)), toHex(mix(c, w, 0.42)), hex, toHex(mix(c, k, 0.28))], hi: '#ffffff', lo: toHex(mix(c, k, 0.6)), out: INK, drop: toHex(mix(c, k, 0.78)) };
    tinted.set(hex, s);
  }
  return s;
}

let glyphs = null;   // tamanho -> caractere -> { w, h, bits }

export function loadFont(atlas) {
  const src = atlas.frames.fM_41;
  if (!src) return false;
  const c = document.createElement('canvas');
  c.width = src.img.width; c.height = src.img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src.img, 0, 0);
  const px = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer), W = c.width;
  const out = {};
  for (const name in atlas.frames) {
    const m = /^f([GXWLKMST])_([0-9a-f]+)$/.exec(name);
    if (!m) continue;
    const f = atlas.frames[name], bits = new Uint8Array(f.w * f.h);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) bits[y * f.w + x] = px[(f.y + y) * W + f.x + x] >>> 24 > 127 ? 1 : 0;
    (out[m[1]] ||= {})[String.fromCodePoint(parseInt(m[2], 16))] = { w: f.w, h: f.h, bits };
  }
  glyphs = out;
  return true;
}

function glyph(size, ch) {
  const t = glyphs[size];
  return t[ch] || t[ch.normalize('NFD')[0]] || (ch === '–' || ch === '_' ? t['-'] : ch === 'ª' ? t['º'] : ch === '’' ? t["'"] : null) || t['.'] || t['!'];
}

const discs = new Map();
function disc(r) {
  let d = discs.get(r);
  if (!d) { d = []; const n = Math.ceil(r); for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) if (x * x + y * y <= r * r + 0.3) d.push([x, y]); discs.set(r, d); }
  return d;
}

const cache = new Map();
/** Canvas com o texto pronto (fica em cache). Só maiúsculas: o texto é convertido. */
export function text(str, { size = 'M', style = 'white', bounce = false } = {}) {
  str = String(str).toUpperCase();
  const st = typeof style === 'string' ? (STYLES[style] || styleFrom(style)) : style;
  const key = `${size}|${bounce ? 1 : 0}|${st.ramp.join()}${st.out}|${str}`;
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 700) cache.clear();   // nomes digitados no ranking: não deixa crescer para sempre
    c = (glyphs ? paint : plain)(str, size, st, bounce); cache.set(key, c);
  }
  return c;
}

/** Sem o atlas "ui" (falha de rede): letra comum, para o jogo continuar utilizável. */
function plain(str, size, st) {
  const cap = SIZES[size].cap, c = document.createElement('canvas'), g = c.getContext('2d'), font = `900 ${Math.round(cap * 1.35)}px system-ui, sans-serif`;
  g.font = font;
  c.width = Math.ceil(g.measureText(str).width) + 6; c.height = cap + 8;
  g.font = font; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = st.out || 'transparent'; g.fillStyle = st.ramp[st.ramp.length >> 1];
  g.strokeText(str, 3, cap + 4); g.fillText(str, 3, cap + 4);
  c.cap = cap; c.top = 4;
  return c;
}

function paint(str, size, st, bounce) {
  const Z = SIZES[size], o = st.out ? Math.ceil(Z.out) : 0, drop = st.drop ? Z.drop : 0, amp = bounce ? Z.amp : 0;
  const canvas = document.createElement('canvas');
  let w = 0;
  const list = [];
  for (const ch of str) {
    if (ch === ' ') { w += Math.round(Z.cap * 0.42); continue; }
    const g = glyph(size, ch);
    if (!g) continue;
    list.push([g, w, amp ? [0, -amp, 0, amp][list.length & 3] : 0]);
    w += g.w - Z.pad + Z.gap;
  }
  w += Z.pad - Z.gap;
  const W = Math.max(1, w + o * 2), y0 = o + amp + Z.head, H = Z.head + Z.cap + Z.foot + o * 2 + amp * 2 + drop;
  const face = new Uint8Array(W * H), ty = new Int16Array(W * H);
  for (const [g, x, dy] of list) {
    for (let y = 0; y < g.h; y++) for (let i = 0; i < g.w; i++) {
      if (!g.bits[y * g.w + i]) continue;
      const q = (y + o + amp + dy) * W + x + o + i;
      face[q] = 1; ty[q] = y - Z.head;
    }
  }
  const img = new ImageData(W, H), buf = new Uint32Array(img.data.buffer);
  if (o) {
    const out = u32(rgb(st.out)), dc = drop ? u32(rgb(st.drop)) : 0, d = disc(Z.out), ring = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const q = y * W + x;
      if (!face[q]) continue;
      if (face[q - 1] && face[q + 1] && face[q - W] && face[q + W]) { ring[q] = 1; continue; }
      for (const [dx, dy] of d) { const X = x + dx, Y = y + dy; if (X >= 0 && X < W && Y >= 0 && Y < H) ring[Y * W + X] = 1; }
    }
    for (let q = 0; q < ring.length; q++) if (ring[q]) for (let k = 1; k <= drop; k++) if (q + k * W < buf.length) buf[q + k * W] = dc;
    for (let q = 0; q < ring.length; q++) if (ring[q]) buf[q] = out;
  }
  // degradê em degraus, com fio de luz em cima e de sombra embaixo
  const steps = Z.cap > 12 ? 9 : 3, ramp = st.ramp.map(rgb), hi = rgb(st.hi), lo = rgb(st.lo), fine = Z.cap > 12, two = Z.cap > 18;
  const cols = Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps * (ramp.length - 1), a = Math.min(ramp.length - 2, t | 0); return mix(ramp[a], ramp[a + 1], t - a); });
  const lut = cols.map((c) => [u32(c), u32(mix(c, hi, 1)), u32(mix(c, hi, 0.6)), u32(mix(c, lo, 0.65)), u32(mix(c, lo, 0.35))]);
  for (let q = 0; q < face.length; q++) {
    if (!face[q]) continue;
    const i = Math.max(0, Math.min(steps, Math.round((ty[q] + 0.5) / Z.cap * steps)));
    let k = 0;
    if (fine) {
      if (!face[q - W]) k = 1; else if (!face[q + W]) k = 3; else if (two && !face[q - 2 * W]) k = 2; else if (two && !face[q + 2 * W]) k = 4;
    }
    buf[q] = lut[i][k];
  }
  // corta as linhas vazias de cima e de baixo
  let a = 0, b = H - 1;
  const blank = (y) => { for (let x = 0; x < W; x++) if (buf[y * W + x]) return false; return true; };
  while (a < b && blank(a)) a++;
  while (b > a && blank(b)) b--;
  canvas.width = W; canvas.height = b - a + 1;
  canvas.getContext('2d').putImageData(img, 0, -a);
  canvas.cap = Z.cap; canvas.top = y0 - a;                      // onde começa a maiúscula dentro do canvas
  return canvas;
}

/** Primeiro tamanho da lista em que o texto cabe em maxW px do jogo. */
export function fitText(str, sizes, maxW, opts = {}) {
  let c = null;
  for (const size of sizes) { c = text(str, { ...opts, size }); if (c.width <= maxW) break; }
  return c;
}

/** Várias linhas centralizadas num canvas só. */
export function stackText(lines, sizes, maxW, opts = {}) {
  const parts = lines.map((l) => fitText(l, sizes, maxW, opts)), c = document.createElement('canvas'), gap = 5;
  c.width = Math.max(...parts.map((p) => p.width));
  c.height = parts.reduce((h, p) => h + p.height + gap, -gap);
  let y = 0;
  for (const p of parts) { c.getContext('2d').drawImage(p, (c.width - p.width) >> 1, y); y += p.height + gap; }
  return c;
}

/** Copia um letreiro para dentro de um elemento HTML; o texto continua lá para o leitor de tela. */
export function label(el, str, opts = {}) {
  const say = opts.say ?? str;
  let sr = el.querySelector(':scope > .sr'), c = el.querySelector(':scope > canvas.t');
  if (!sr) { el.textContent = ''; sr = document.createElement('span'); sr.className = 'sr'; el.append(sr); }
  if (sr.textContent !== say) sr.textContent = say;
  if (!str) { if (c) c.remove(); return el; }
  const src = opts.sizes ? fitText(str, opts.sizes, opts.maxW || 240, opts) : text(str, opts);
  if (!c) { c = document.createElement('canvas'); c.className = 't'; c.setAttribute('aria-hidden', 'true'); el.append(c); }
  c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  const o = 2, up = Math.max(0, src.top - o), down = Math.max(0, src.height - src.top - src.cap - o - 1);
  c.style.width = `calc(${src.width} * var(--gp))`;
  c.style.height = `calc(${src.height} * var(--gp))`;
  c.style.margin = `calc(${-up} * var(--gp)) 0 calc(${-down} * var(--gp))`;   // acento e sombra não empurram o resto
  return el;
}

// ---------- compatibilidade: posição e largura da grade antiga (4 px por letra x escala) ----------
export function textWidth(str, scale = 1) { return str.length * 4 * scale - scale; }

export function drawText(ctx, str, x, y, scale = 1, color = '#fff', shadow = '#000') {
  const m = ctx.getTransform(), h = 5 * scale * m.d;
  const size = h < 9 ? 'T' : h < 13 ? 'S' : h < 19 ? 'M' : h < 24 ? 'K' : h < 31 ? 'L' : h < 40 ? 'W' : 'X';
  const full = color.length === 4 ? '#' + color[1] + color[1] + color[2] + color[2] + color[3] + color[3] : color;
  const c = text(str, { size, style: styleFrom(full) });
  const cx = m.a * (x + textWidth(str, scale) / 2) + m.e, cy = m.d * (y + 2.5 * scale) + m.f;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(c, Math.round(cx - c.width / 2), Math.round(cy - c.cap / 2 - c.top));
  ctx.setTransform(m);
}
