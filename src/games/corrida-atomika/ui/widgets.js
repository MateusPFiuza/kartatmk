// Peças visuais dos menus: molduras em pixel art, ícones, logotipo animado, piloto em destaque, botões da corrida e
// os quadros de "Ajuda". Só desenho; o fluxo das telas fica em main.js.
import { view } from '../render/view.js';
import { label } from '../render/font.js';
import { drawGesture } from '../render/hud.js';
import { paintFrame } from './assets.js';

const SKINS = ['ns_sun', 'ns_sea', 'ns_dark', 'ns_panel', 'ns_me', 'ns_input', 'bg_tile'];

/** Molduras viram imagens já no tamanho exato dos pixels da tela (nítidas em qualquer aparelho). */
let skinScale = 0;
export function paintSkins(atlas) {
  if (skinScale === view.scale) return;
  skinScale = view.scale;
  const st = document.documentElement.style, k = view.scale;
  for (const n of SKINS) {
    const f = atlas.frames[n]; if (!f) continue;
    const c = document.createElement('canvas'); c.width = f.w * k; c.height = f.h * k;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(f.img, f.x, f.y, f.w, f.h, 0, 0, c.width, c.height);
    st.setProperty('--' + n.replace('_', '-'), `url(${c.toDataURL()})`);
  }
  st.setProperty('--sl', String(9 * k)); st.setProperty('--slb', String(11 * k));
}

/** Ícone do atlas dentro de um <i class="ic" data-ic="nome">. */
export function paintIcon(el, atlas, name = el.dataset.ic, scale = 1) {
  let c = el.firstChild;
  if (!c || c.nodeName !== 'CANVAS') { c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); el.replaceChildren(c); }
  if (!paintFrame(c, atlas, name)) return;
  c.style.width = `calc(${c.width * scale} * var(--gp))`; c.style.height = `calc(${c.height * scale} * var(--gp))`;
}

/** Preenche os letreiros (data-t, data-f="tamanho estilo [b]") e ícones escritos no HTML. */
export function paintStatic(root, atlas) {
  for (const el of root.querySelectorAll('.lb')) {
    const [size, style, b] = el.dataset.f.split(' ');
    label(el, el.dataset.t, { size, style, bounce: b === 'b' });
  }
  for (const el of root.querySelectorAll('.ic')) paintIcon(el, atlas);
}

// ---------- logotipo: entra com um pulo e os elétrons giram em volta do Ô ----------
export function createLogo(canvas, atlas) {
  const g = canvas.getContext('2d'), F = atlas.frames, f = F.logo;
  let t = 0;
  return {
    restart() { t = 0; },
    draw(dt, reduced) {
      if (!f) return;
      t += dt;
      g.imageSmoothingEnabled = false;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
      const u = reduced ? 1 : Math.min(1, t / 0.5), k = u < 1 ? 1 + Math.pow(1 - u, 2) * 0.6 * Math.cos(u * 9) : 1, bob = reduced ? 0 : Math.round(Math.sin(t * 2) * 2);
      const w = Math.round(f.w * k), h = Math.round(f.h * (2 - k)), ox = Math.round((canvas.width - w) / 2), oy = Math.round((canvas.height - h) / 2) + bob;
      const one = (n, a, r) => {
        const e = F[n]; if (!e) return;
        const px = 35 * Math.cos(a), py = 11 * Math.sin(a), x = 98 + px * Math.cos(r) - py * Math.sin(r), y = 86 + px * Math.sin(r) + py * Math.cos(r);
        if (Math.sin(a) < 0 && Math.abs(x - 98) < 19) return;                     // passando por trás da letra
        g.drawImage(e.img, e.x, e.y, e.w, e.h, Math.round(ox + x * k - 4), Math.round(oy + y - 4), e.w, e.h);
      };
      g.drawImage(f.img, f.x, f.y, f.w, f.h, ox, oy, w, h);
      if (u === 1) { const q = reduced ? 0.6 : t * 3.2; one('logo_e0', q, -0.5); one('logo_e1', q * 0.8 + 2.4, 0.5); }
    },
  };
}

// ---------- piloto em destaque: raios na cor dele, retrato grande e o kart girando ----------
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), c = (s) => Math.round(Math.max(0, Math.min(255, f < 1 ? ((n >> s) & 255) * f : 255 - (255 - ((n >> s) & 255)) * (2 - f)))); return `rgb(${c(16)},${c(8)},${c(0)})`; };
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
      const W = w * 2, H = h * 2, cx = W / 2, cy = H * 0.62, R = W + H, cols = ch.power?.colors || [];
      g.imageSmoothingEnabled = false;
      g.fillStyle = shade(ch.kartColor, 0.62); g.fillRect(0, 0, W, H);
      g.fillStyle = shade(ch.kartColor, 0.86);
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832 + t * 0.12; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.lineTo(cx + Math.cos(a + 0.26) * R, cy + Math.sin(a + 0.26) * R); g.fill(); }
      // chão quadriculado
      const gy = H - 44;
      for (let y = 0; y < 44; y += 4) {
        const z = 1 + (44 - y) / 26, s = 40 / z;
        for (let x = -1, q = Math.floor((-cx) / s) - 1; x < W; q++) { const x0 = cx + q * s; if (x0 > W) break; g.fillStyle = ((q + (y / (8 / z * 1.4 + 6) | 0)) & 1) ? '#fff6e0' : '#2b1a52'; g.fillRect(Math.round(x0), gy + y, Math.ceil(s), 4); x = x0 + s; }
      }
      g.fillStyle = 'rgba(28,11,51,0.35)'; g.fillRect(0, gy, W, 4);
      const jump = reduced || since > 0.35 ? 0 : Math.sin(since / 0.35 * Math.PI) * 14;
      const p = F[`portrait_${ch.id}`];
      if (p) {
        // moldura do retrato, na maior ampliação que couber (de meio em meio)
        const room = Math.min(H - 40, W - 200), k = Math.max(1, Math.floor(room / p.h)), s = p.w * k;
        const x = Math.round(cx - s / 2 - W * 0.03), y = Math.round((H - s) / 2 - 4 - jump);
        g.fillStyle = '#1c0b33'; g.fillRect(x - 12, y - 8, s + 24, s + 24); g.fillRect(x - 8, y - 12, s + 16, s + 32);
        g.fillStyle = '#ffffff'; g.fillRect(x - 8, y - 8, s + 16, s + 16);
        g.fillStyle = cols[0] || shade(ch.kartColor, 1.35); g.fillRect(x - 4, y - 4, s + 8, s + 8);
        g.drawImage(p.img, p.x, p.y, p.w, p.h, x, y, s, s);
      }
      const n = F[`kart_${ch.id}_spin7`] ? 8 : 4, a = Math.floor(t * (n === 8 ? 7 : 4)) % n, kf = F[`kart_${ch.id}_spin${reduced ? 0 : a}`] || F[`kart_${ch.id}_c`];
      if (kf) {
        const k = Math.max(2, Math.round(Math.min(W * 0.36, H * 0.55) / (atlas.kartPx || 28) )), s = kf.w * k, x = Math.round(W * 0.80 - s / 2), y = Math.round(H - 12 - kf.h * k + jump * 0.6);
        g.fillStyle = 'rgba(28,11,51,0.4)'; const sw = (atlas.kartPx || 28) * k; g.fillRect(Math.round(W * 0.80 - sw / 2), H - 18, sw, 8); g.fillRect(Math.round(W * 0.80 - sw / 2 + 8), H - 22, sw - 16, 16);
        g.drawImage(kf.img, kf.x, kf.y, kf.w, kf.h, x, y, s, kf.h * k);
      }
    },
  };
}

// ---------- botão de poder: o aro é o medidor de luz ----------
export function createPowerFace(canvas, atlas) {
  const g = canvas.getContext('2d'), F = atlas.frames, D = 56, c = D / 2 - 0.5, STEPS = 40;
  const ring = [];                                            // pixels do aro em ordem, começando embaixo
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) { const r = Math.hypot(x - c, y - c); if (r <= 26.4 && r > 23.0) ring.push([x, y, ((Math.atan2(x - c, -(y - c)) / 6.2832) + 1.5) % 1]); }
  ring.sort((a, b) => a[2] - b[2]);
  let step = -1, on = null, col = '#ffd62e';
  return {
    reset(char) { step = -1; on = null; col = char?.power?.colors?.[0] || '#ffd62e'; },
    /** level 0..1 (luz ou tempo de poder); lit: pronto ou em uso. Só redesenha quando muda. */
    set(level, lit) {
      const s = Math.max(0, Math.min(STEPS, Math.round(level * STEPS)));
      if (s === step && lit === on) return;
      step = s; on = lit;
      g.clearRect(0, 0, D, D);
      const f = F[lit ? 'bt_power_on' : 'bt_power'];
      if (f) g.drawImage(f.img, f.x, f.y, f.w, f.h, 0, 0, D, D);
      const n = Math.round(ring.length * s / STEPS);
      if (s < STEPS || !lit) {
        g.fillStyle = '#4a4488'; for (let i = n; i < ring.length; i++) g.fillRect(ring[i][0], ring[i][1], 1, 1);
        g.fillStyle = col; for (let i = 0; i < n; i++) g.fillRect(ring[i][0], ring[i][1], 1, 1);
      }
      const e = F.ic_light;
      if (e) { g.imageSmoothingEnabled = false; g.globalAlpha = lit ? 1 : 0.35 + 0.4 * level; const z = lit ? 36 : 27; g.drawImage(e.img, e.x, e.y, e.w, e.h, Math.round((D - z) / 2), Math.round((D - z) / 2), z, z); g.globalAlpha = 1; }
    },
  };
}

export function paintItemFace(canvas, atlas, id) {
  const g = canvas.getContext('2d'), F = atlas.frames, f = F[id ? 'bt_item' : 'bt_item_off'], it = id && F[`item_${id}`];
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, 56, 56);
  if (f) g.drawImage(f.img, f.x, f.y, f.w, f.h, 0, 0, 56, 56);
  if (!it) return;
  const k = Math.max(1, Math.round(34 / it.w)), w = it.w * k, h = it.h * k;
  g.drawImage(it.img, it.x, it.y, it.w, it.h, Math.round((56 - w) / 2), Math.round((56 - h) / 2), w, h);
}

// ---------- "Ajuda": seis quadros animados, duas palavras cada ----------
const HELP = [
  ['drag', 'Arraste', 'Arraste o dedo para os lados para virar'],
  ['hold', 'Segure e solte', 'Segure na curva e solte para ganhar turbo'],
  ['box', 'Pegue caixas', 'Passe nas caixas para ganhar um item'],
  ['tap', 'Toque: item', 'Toque rápido usa o item'],
  ['light', 'Junte luz', 'As luzes da pista enchem o medidor do poder'],
  ['swipe', 'Suba: poder', 'Deslize o dedo para cima para usar o poder'],
];
export function createHelp(list, atlas) {
  const F = atlas.frames, W = 112, H = 76, cells = [];
  let t = 0;
  for (const [kind, short, say] of HELP) {
    const li = document.createElement('li'), c = document.createElement('canvas'), p = document.createElement('p');
    c.width = W; c.height = H; c.setAttribute('aria-hidden', 'true');
    label(p, short, { size: 'S', style: 'white', say });
    li.append(c, p); list.append(li); cells.push([kind, c.getContext('2d')]);
  }
  return {
    draw(dt, reduced) {
      t += dt;
      const u = reduced ? 0.5 : t;
      for (const [kind, g] of cells) {
        g.imageSmoothingEnabled = false; g.clearRect(0, 0, W, H);
        if (kind === 'box' || kind === 'light') {
          for (let i = 0; i < 3; i++) {
            const f = kind === 'box' ? F[`box_${(u * 8 + i | 0) & 3}`] : F[`light_${(u * 9 + i | 0) & 3}`] || F.ic_light;
            if (f) { const k = kind === 'box' && f.w < 28 ? 2 : 1, y = 34 + Math.sin(u * 4 + i * 1.3) * 5; if (kind === 'light' || i === 1) g.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(W / 2 + (i - 1) * 30 - f.w * k / 2), Math.round(y - f.h * k / 2), f.w * k, f.h * k); }
          }
        } else drawGesture(g, F, kind, W / 2 - 2, kind === 'swipe' ? 34 : 26, u);
      }
    },
  };
}

