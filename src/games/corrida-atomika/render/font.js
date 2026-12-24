// Letreiro do jogo: uma cor só, sem degradê, sem relevo. O atlas "ui" guarda a forma das letras já na grade de pixels
// (tools/generate_ui.py); aqui elas são espaçadas pelo contorno, pintadas e viram um canvas pronto, guardado em cache.
// Durante a corrida o HUD só copia esses canvases.
//   text('TURBO!', { size: 'X', style: 'sun', key: true })  -> canvas (com .cap, .top: linha da maiúscula, em px)
//   label(elemento, 'Correr', { size: 'M', style: 'ink' })  -> letreiro num elemento HTML, com o texto acessível
// key: fio escuro de 1 px em volta, só para o texto que fica por cima da pista.

export const C = { ink: '#1a211d', panel: '#2b352f', slate: '#46564c', soft: '#a8a496', cream: '#fff0e1', yellow: '#eab857', orange: '#e66131', red: '#c92131' };
export const STRIPES = [C.yellow, C.orange, C.red];   // as três faixas do Geração Atomika, de cima para baixo

// cap: altura da maiúscula; head/foot: espaço para acento e cedilha; gap: distância entre letras; kern: quanto uma letra pode entrar na outra
const SIZES = {
  G: { cap: 84, head: 4, foot: 2, gap: 3, kern: 12 },
  X: { cap: 44, head: 15, foot: 11, gap: 3, kern: 5 },
  W: { cap: 32, head: 11, foot: 8, gap: 2, kern: 4 },
  L: { cap: 26, head: 9, foot: 7, gap: 2, kern: 4 },
  K: { cap: 20, head: 7, foot: 5, gap: 2, kern: 3 },
  M: { cap: 15, head: 5, foot: 4, gap: 2, kern: 2 },
  S: { cap: 11, head: 4, foot: 3, gap: 1, kern: 1 },
  T: { cap: 9, head: 3, foot: 2, pitch: 7 },   // letra técnica, de largura fixa: só para etiquetas curtas
};
export const STYLES = {
  white: C.cream, sun: C.yellow, ink: C.ink, soft: C.soft, slate: C.slate, orange: C.orange, red: C.red,
  sky: C.cream, mint: C.yellow, pink: C.orange, bronze: C.orange,
};
const colorOf = (style) => STYLES[style] || style;
const u32 = (h) => { const n = parseInt(h.slice(1), 16); return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; };

let glyphs = null;   // tamanho -> caractere -> { w, h, bits, l, r }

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
    const f = atlas.frames[name], bits = new Uint8Array(f.w * f.h), l = new Int16Array(f.h).fill(999), r = new Int16Array(f.h).fill(-999);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      if (px[(f.y + y) * W + f.x + x] >>> 24 < 128) continue;
      bits[y * f.w + x] = 1; if (x < l[y]) l[y] = x; r[y] = x;
    }
    (out[m[1]] ||= {})[String.fromCodePoint(parseInt(m[2], 16))] = { w: f.w, h: f.h, bits, l, r };
  }
  glyphs = out;
  return true;
}

function glyph(size, ch) {
  const t = glyphs[size];
  return t[ch] || t[ch.normalize('NFD')[0]] || (ch === '–' || ch === '_' ? t['-'] : ch === 'ª' ? t['º'] : ch === '’' ? t["'"] : null) || t['.'] || t['!'];
}

/** Distância entre o começo de duas letras vizinhas: as formas chegam perto (A e T se encaixam), até o limite de `kern`. */
function advance(a, b, Z) {
  let room = 999;
  for (let y = 0; y < a.h; y++) for (let k = -1; k <= 1; k++) if (y + k >= 0 && y + k < b.h) room = Math.min(room, a.w - 1 - a.r[y] + b.l[y + k]);
  return a.w + Z.gap - Math.min(Z.kern, Math.max(0, room));
}

/** Posição de cada letra: [{ ch, g, x }], e a largura total. */
export function layoutText(str, size) {
  const Z = SIZES[size], list = [];
  let x = 0, prev = null, w = 0;
  for (const ch of String(str).toUpperCase()) {
    if (ch === ' ') { x += Z.pitch || (prev?.w || 0) + Math.round(Z.cap * 0.52); prev = null; continue; }
    const g = glyph(size, ch);
    if (!g) continue;
    if (Z.pitch) { list.push({ ch, g, x: x + Math.max(0, (Z.pitch - g.w) >> 1) }); w = x + Z.pitch; x = w; continue; }
    if (prev) x += advance(prev, g, Z);
    list.push({ ch, g, x }); prev = g; w = x + g.w;
  }
  return { list, w, ...Z };
}

const cache = new Map();
/** Canvas com o texto pronto (fica em cache). Só maiúsculas: o texto é convertido. */
export function text(str, { size = 'M', style = 'white', key = false } = {}) {
  str = String(str).toUpperCase();
  const color = colorOf(style), id = `${size}|${key ? 1 : 0}|${color}|${str}`;
  let c = cache.get(id);
  if (!c) {
    if (cache.size > 700) cache.clear();   // nomes digitados no ranking: não deixa crescer para sempre
    c = (glyphs ? paint : plain)(str, size, color, key); cache.set(id, c);
  }
  return c;
}

/** Sem o atlas "ui" (falha de rede): letra comum, para o jogo continuar utilizável. */
function plain(str, size, color) {
  const cap = SIZES[size].cap, c = document.createElement('canvas'), g = c.getContext('2d'), font = `700 ${Math.round(cap * 1.35)}px system-ui, sans-serif`;
  g.font = font;
  c.width = Math.ceil(g.measureText(str).width) + 2; c.height = cap + 8;
  g.font = font; g.fillStyle = color; g.fillText(str, 1, cap + 4);
  c.cap = cap; c.top = 4;
  return c;
}

function paint(str, size, color, key) {
  const { list, w, cap, head, foot } = layoutText(str, size), o = key ? 1 : 0;
  const W = Math.max(1, w + o * 2), H = head + cap + foot + o * 2, canvas = document.createElement('canvas');
  const img = new ImageData(W, H), buf = new Uint32Array(img.data.buffer), face = u32(color), ink = u32(C.ink);
  let a = H, b = 0;
  for (const { g, x } of list) for (let y = 0; y < g.h; y++) for (let i = 0; i < g.w; i++) {
    if (!g.bits[y * g.w + i]) continue;
    buf[(y + o) * W + x + o + i] = face;
    if (y < a) a = y; if (y + o * 2 > b) b = y + o * 2;
  }
  if (key) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (buf[y * W + x] !== face) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = (y + j) * W + x + i; if (buf[q] === 0) buf[q] = ink; }
    }
  }
  if (a > b) { a = 0; b = H - 1; }
  canvas.width = W; canvas.height = b - a + 1;              // sem as linhas vazias de cima e de baixo
  canvas.getContext('2d').putImageData(img, 0, -a);
  canvas.cap = cap; canvas.top = head + o - a;              // onde começa a maiúscula dentro do canvas
  return canvas;
}

/** Primeiro tamanho da lista em que o texto cabe em maxW px do jogo. */
export function fitText(str, sizes, maxW, opts = {}) {
  let c = null;
  for (const size of sizes) { c = text(str, { ...opts, size }); if (c.width <= maxW) break; }
  return c;
}

/** Várias linhas num canvas só, à esquerda ou centradas (opts.center). */
export function stackText(lines, sizes, maxW, opts = {}) {
  const parts = lines.map((l) => fitText(l, sizes, maxW, opts)), c = document.createElement('canvas'), gap = 4;
  c.width = Math.max(...parts.map((p) => p.width));
  c.height = parts.reduce((h, p) => h + p.height + gap, -gap);
  let y = 0;
  for (const p of parts) { c.getContext('2d').drawImage(p, opts.center ? (c.width - p.width) >> 1 : 0, y); y += p.height + gap; }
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
  c.style.width = `calc(${src.width} * var(--gp))`;
  c.style.height = `calc(${src.height} * var(--gp))`;
  c.style.margin = `calc(${-src.top} * var(--gp)) 0 calc(${src.top + src.cap - src.height} * var(--gp))`;   // a caixa é só a altura da maiúscula
  return el;
}
