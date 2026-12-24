// Câmera de perseguição em pseudo-3D: a câmera fica baixa, atrás do kart, e a pista tem perspectiva real, relevo e
// cenário nas laterais. O chão é desenhado linha a linha num buffer de pixels; karts e objetos são sprites por cima.
// O HUD fica em hud.js. Sem alocação de memória por quadro.
import { centerAt, slopeAt, halfAt, elevAt, curvAt, dropAt, FLY_H } from '../engine/track.js';
import { kartScale, powerOf } from '../engine/powers.js';
import { createPowerFx } from './power-fx.js';
import { createMotion } from './motion.js';
import { view } from './view.js';

// ---------- câmera (unidades da pista) ----------
const PLAYER_SCALE = 3.0;     // px do jogo por unidade da pista na altura do jogador (com largura 264)
const CAM_H = 50;              // altura da câmera
const HORIZON = 0.40;          // linha do horizonte (fração da altura da tela)
const Z_NEAR = 26, Z_FAR = 1900, N = 170;
const BEND = 1.55;             // exagero visual das curvas
const FOGS = 10;
const MAX_SPRITES = 220, MAX_PARTICLES = 220;
// largura de cada objeto em unidades da pista
const WORLD_W = { box: 18, asteroid: 29, hole: 30, comet: 15, light: 10, shield: 36, flame: 9 };
const KART_W = 26;   // largura do kart na pista; o quadro pode ter margem em volta (atlas.kartPx)

const zs = new Float32Array(N);
for (let i = 0; i < N; i++) zs[i] = Z_NEAR * Math.pow(Z_FAR / Z_NEAR, i / (N - 1));

function hexToU32(hex) {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | ((n >> 16) & 255)) >>> 0;
}
function mix(u, v, f) {
  const r = (u & 255) + ((v & 255) - (u & 255)) * f, g = ((u >> 8) & 255) + (((v >> 8) & 255) - ((u >> 8) & 255)) * f;
  const b = ((u >> 16) & 255) + (((v >> 16) & 255) - ((u >> 16) & 255)) * f;
  return ((255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
}
function shade(u, f) {
  const c = (s) => Math.min(255, ((u >> s) & 255) * f) | 0;
  return ((255 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)) >>> 0;
}
const lerp = (a, b, f) => a + (b - a) * f;
const hash = (n) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// O que se vê lá embaixo no voo: manchas orgânicas que se repetem a cada 64 células (plantações, nuvens ou lava, conforme a fase)
const lowTex = new Uint8Array(4096);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
  const T = Math.PI / 32, a = Math.sin(x * T * 2 + Math.sin(y * T * 3) * 1.4) + Math.sin(y * T * 2 + Math.sin(x * T * 2) * 1.8), b = Math.sin(x * T * 3 + y * T * 2 + 1) + Math.sin(y * T * 5 - x * T * 2);
  lowTex[y << 6 | x] = a + b * 0.45 > 1.15 ? 32 : b > 0.35 ? 20 : 16;
}

export function createRenderer(canvas, assets) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const atlas = assets.atlas;
  let W = 0, H = 0, img = null, buf = null;
  const sy = new Float32Array(N), sx = new Float32Array(N), clip = new Float32Array(N);
  const sprites = Array.from({ length: MAX_SPRITES }, () => ({ d: 0, kind: 0, ref: null }));
  const order = new Int16Array(MAX_SPRITES);
  const particles = Array.from({ length: MAX_PARTICLES }, () => ({ life: 0, max: 1, d: 0, x: 0, h: 0, vd: 0, vx: 0, vh: 0, g: 0, size: 1, color: '#fff', puff: false }));
  const proj = { x: 0, y: 0, s: 0, clip: 0, ok: false };
  const cam = { x: 0, back: 0, f: 0, e: 0, pitch: 0, camD: 0, refD: 0, slope: 0, hy: 0, side: 0, boost: 0, slip: 0, h: CAM_H, init: false };
  let introT = 0, introMax = 1, frameY = 0, frameZ = 1;
  let track = null, phase = null, bg = null, FP = null, props = [], hud = null, reduced = false;
  let shake = 0, flashT = 0, flashMax = 1, flashColor = '#fff', sparkT = 0;
  const groundTex = new Uint8Array(1024), roadTex = new Uint8Array(1024);
  for (let i = 0; i < 1024; i++) { const r = hash(i * 7 + 3); groundTex[i] = r < 0.07 ? 2 : r < 0.16 ? 1 : 0; const q = hash(i * 13 + 5); roadTex[i] = q < 0.06 ? 2 : q < 0.15 ? 1 : 0; }

  function resize() {
    W = view.W; H = view.H;
    canvas.width = W; canvas.height = H;
    ctx.imageSmoothingEnabled = false;
    img = ctx.createImageData(W, H);
    buf = new Uint32Array(img.data.buffer);
    cam.init = false;
  }

  function setPhase(ph, tr) {
    phase = ph; track = tr;
    if (!buf || W !== view.W || H !== view.H) resize();
    const c = ph.palette, u = (k, def) => hexToU32(c[k] || def);
    const fog = u('fog', c.space2);
    bg = assets.backgrounds?.[ph.id] || proceduralBackground(c, ph.id);
    // cores já misturadas com a neblina, por distância
    FP = Array.from({ length: FOGS }, (_, i) => {
      const f = Math.pow(i / (FOGS - 1), 1.35) * 0.9, m = (v) => mix(v, fog, f);
      const g = [u('groundA', c.shoulder), u('groundB', c.space)], r = [u('road'), u('roadAlt')];
      const pal = new Uint32Array(36);
      // 16 e 20: chão lá embaixo no voo; 24 e 28: água; 32: manchas do chão
      for (const [at, ka, kb] of [[16, 'airA', 'airB'], [24, 'waterA', 'waterB']]) for (let a = 0; a < 2; a++) {
        const v = u(a ? kb : ka, c.space2), q = at + a * 4; pal[q] = m(v); pal[q + 1] = m(shade(v, 1.16)); pal[q + 2] = m(shade(v, 0.84));
      }
      for (let a = 0; a < 2; a++) {
        pal[a * 4] = m(g[a]); pal[a * 4 + 1] = m(shade(g[a], 1.14)); pal[a * 4 + 2] = m(shade(g[a], 0.82));
        pal[8 + a * 4] = m(r[a]); pal[8 + a * 4 + 1] = m(shade(r[a], 1.1)); pal[8 + a * 4 + 2] = m(shade(r[a], 0.88));
      }
      { const v = u('airC', c.space2); pal[32] = m(v); pal[33] = m(shade(v, 1.1)); pal[34] = m(shade(v, 0.88)); }
      return { pal, foam: m(u('waterFoam', '#e8fbff')), cliff: m(shade(g[0], 0.62)), cliffB: m(shade(g[1], 0.5)), curbA: m(u('curbA')), curbB: m(u('curbB')), edge: m(hexToU32('#f4f6ff')), line: m(u('line')), rough: m(u('shoulder')), roughB: m(shade(u('shoulder'), 1.3)),
        boost: m(u('boost')), boostB: m(shade(u('boost'), 0.62)), dust: m(u('dust')), dustB: m(shade(u('dust'), 0.7)), rampA: m(u('rampA', '#ff8a3a')), rampB: m(u('rampB', '#fff2c0')), white: m(0xffffffff), black: m(0xff181010) };
    });
    // cenário lateral: sorteado uma vez por pista, sempre igual para a mesma fase
    props = [];
    const kinds = ph.scenery || [];
    let id = 0; for (const ch of ph.id) id = (id * 31 + ch.charCodeAt(0)) | 0;
    for (const k of kinds) {
      if (k.at) { for (const d of k.at) props.push({ d, side: 0, x: k.x || 0, k, flip: false, zone: null }); continue; }
      if (k.zone) {   // só dentro dos trechos de água ou de voo
        for (const z of tr.zones) if (z.type === k.zone) for (let d = z.d + 30, n = 0; d < z.end - 20; d += k.every, n++) {
          const side = k.side || (n & 1 ? 1 : -1);
          props.push({ d: d + hash(id + n * 23 + k.every) * k.every * 0.4, side, x: (k.min || 14) + hash(id + n * 29 + k.every) * (k.spread || 60), k, flip: side > 0, zone: z });
        }
        continue;
      }
      let d = 60 + hash(id + props.length) * k.every, n = 0;
      while (d < tr.total - 100) {
        const r = hash(id * 3 + n * 17 + k.every), side = k.side || (r < 0.5 ? -1 : 1);
        if (!tr.zones.some((z) => d > z.d - 20 && d < z.end + 20)) props.push({ d, side, x: (k.min || 14) + hash(id + n * 29) * (k.spread || 60), k, flip: side > 0, zone: null });
        d += k.every * (0.6 + hash(id + n * 41 + 7) * 0.8); n++;
      }
    }
    props.sort((a, b) => a.d - b.d);
    for (const p of particles) p.life = 0;
    motion.reset(ph);
    cam.init = false;
  }

  // ---------- câmera ----------
  function moveCamera(k, dt) {
    const boost = k.boostT > 0 && !(k.stunT > 0) ? (powerOf(k) === 'rocket' ? 1.7 : 1) : 0;
    const f0 = W * 1.0, back0 = f0 / PLAYER_SCALE * (264 / W);
    const a = cam.init ? Math.min(1, dt * 7) : 1, slow = cam.init ? Math.min(1, dt * 3.2) : 1;
    cam.boost = lerp(cam.boost, boost, boost ? Math.min(1, dt * 9) : slow);
    cam.slip = lerp(cam.slip, k.slip || 0, slow);
    cam.f = f0 * (1 - 0.13 * cam.boost - 0.05 * cam.slip);
    // abertura: a câmera desce do alto até ficar atrás do kart
    if (introT > 0) introT = Math.max(0, introT - dt);
    const q = introT / introMax, e = reduced ? 0 : q * q * (3 - 2 * q);
    cam.h = CAM_H + 95 * e;
    cam.back = back0 * (1 + 0.05 * cam.boost) * frameZ + 330 * e;
    const drift = (k.driftDir || 0) * (k.driftT > 0 ? 1 : 0);
    cam.side = lerp(cam.side, drift, slow);
    cam.x = lerp(cam.x, k.x * 0.86 - cam.side * 9, a);
    cam.camD = k.d - cam.back; cam.refD = k.d;
    cam.slope = slopeAt(track, k.d + 24);
    const eHere = elevAt(track, k.d);
    cam.e = cam.init ? lerp(cam.e, eHere, Math.min(1, dt * 12)) : eHere;
    // olha para onde a pista vai: sobe o horizonte nas descidas e abaixa nas subidas
    const rise = (elevAt(track, k.d + 260) - eHere) / 260;
    cam.pitch = lerp(cam.pitch, rise, cam.init ? Math.min(1, dt * 4) : 1);
    cam.hy = H * (HORIZON + frameY) + cam.pitch * cam.f * 0.55 + (k.z || 0) * 0.35;
    cam.init = true;
  }
  const worldX = (d) => (centerAt(track, d) - centerAt(track, cam.refD) - cam.slope * (d - cam.refD)) * BEND;

  function project(d, x, h = 0) {
    const z = d - cam.camD;
    if (z < Z_NEAR || z >= Z_FAR) { proj.ok = false; return proj; }
    const s = cam.f / z;
    proj.s = s;
    proj.x = W / 2 + (worldX(d) + x - cam.x) * s;
    proj.y = cam.hy + (cam.h + cam.e - elevAt(track, d) - h) * s;
    // linha da crista mais próxima: o que estiver abaixo dela está escondido atrás do morro
    const i = Math.min(N - 1, Math.max(0, (Math.log(z / Z_NEAR) / Math.log(Z_FAR / Z_NEAR) * (N - 1)) | 0));
    proj.clip = clip[i];
    proj.ok = true;
    return proj;
  }

  // ---------- chão ----------
  function drawGround(race) {
    let top = H;
    let pz = 0, py = 0, px = 0;
    for (let i = 0; i < N; i++) {
      const z = zs[i], d = cam.camD + z, s = cam.f / z;
      const y = cam.hy + (cam.h + cam.e - elevAt(track, d) + dropAt(track, d)) * s;
      const x = W / 2 + (worldX(d) - cam.x) * s;
      sy[i] = y; sx[i] = x; clip[i] = top;
      if (i === 0) {
        // linhas abaixo da primeira amostra (embaixo da câmera) repetem a escala dela
        if (y < H) { for (let r = Math.max(0, Math.ceil(y)); r < H; r++) row(race, r, z, s, x); top = Math.min(top, Math.ceil(y)); }
      } else if (y < top) {
        const y0 = Math.max(0, Math.ceil(y)), span = py - y || 1, iz0 = 1 / pz, iz1 = 1 / z;
        for (let r = top - 1; r >= y0; r--) {
          let f = (py - r) / span; if (f < 0) f = 0; else if (f > 1) f = 1;
          const zz = 1 / (iz0 + (iz1 - iz0) * f);
          row(race, r, zz, cam.f / zz, px + (x - px) * f);
        }
        if (y0 < top) top = y0;
      }
      pz = z; py = y; px = x;
      if (top <= 0) { for (let j = i + 1; j < N; j++) clip[j] = 0; break; }
    }
    return top;
  }

  function row(race, y, z, s, cx) {
    const tr = track, d = cam.camD + z, base = y * W, inv = 1 / s;
    const fl = Math.min(FOGS - 1, (z / Z_FAR * 1.25 * FOGS) | 0), F = FP[fl], pal = F.pal;
    const hw = halfAt(tr, d) * s, cw = Math.max(1, 6 * s), sh = race.physics.shoulder * s;
    const di = Math.floor(d), band = Math.floor(d / 46) & 1;
    const rl = cx - hw, rr = cx + hw;
    const xl = Math.max(0, Math.min(W, Math.round(rl))), xr = Math.max(0, Math.min(W, Math.round(rr)));
    const cl = Math.max(0, Math.min(W, Math.round(rl - cw))), cr = Math.max(0, Math.min(W, Math.round(rr + cw)));
    const gl = Math.max(0, Math.min(W, Math.round(rl - cw - sh))), gr = Math.max(0, Math.min(W, Math.round(rr + cw + sh)));
    const near = s > 0.5;
    const dr = dropAt(tr, d);
    if (dr > 0) { lowRow(base, d, di, s, inv, cx, F, dr, near, race.t); return; }
    for (let i = 0; i < tr.zones.length; i++) { const q = tr.zones[i]; if (q.type === 'water' && d >= q.d && d < q.end) { waterRow(base, d, di, s, inv, cx, F, near, race.t, xl, xr, q); return; } }
    // terreno: xadrez grande + textura (perto) ou faixas (longe)
    if (near) {
      const tv = (di & 31) << 5;
      for (let x = 0, u = (0 - cx) * inv + 40000; x < gl; x++, u += inv) buf[base + x] = pal[(((Math.floor(u / 46) & 1) ^ band) << 2) + groundTex[tv | (u & 31)]];
      for (let x = gr, u = (gr - cx) * inv + 40000; x < W; x++, u += inv) buf[base + x] = pal[(((Math.floor(u / 46) & 1) ^ band) << 2) + groundTex[tv | (u & 31)]];
    } else {
      if (gl > 0) buf.fill(pal[band << 2], base, base + gl);
      if (gr < W) buf.fill(pal[band << 2], base + gr, base + W);
    }
    // acostamento e zebra
    const zb = Math.floor(d / 15) & 1;
    if (cl > gl) buf.fill(zb ? F.rough : F.roughB, base + gl, base + cl);
    if (gr > cr) buf.fill(zb ? F.rough : F.roughB, base + cr, base + gr);
    const cc = Math.floor(d / 22) & 1 ? F.curbA : F.curbB;
    if (xl > cl) buf.fill(cc, base + cl, base + xl);
    if (cr > xr) buf.fill(cc, base + xr, base + cr);
    // asfalto
    if (xr > xl) {
      const rb = 8 + ((Math.floor(d / 46) & 1) << 2);
      if (near) { const tv = (di & 31) << 5; for (let x = xl, u = (xl - cx) * inv + 40000; x < xr; x++, u += inv) buf[base + x] = pal[rb + roadTex[tv | (u & 31)]]; }
      else buf.fill(pal[rb], base + xl, base + xr);
      const ew = Math.max(1, Math.round(1.6 * s));
      buf.fill(F.edge, base + xl, base + Math.min(xr, xl + ew)); buf.fill(F.edge, base + Math.max(xl, xr - ew), base + xr);
      if ((Math.floor(d / 40) & 1) === 0) band1(base, cx - 0.9 * s, cx + 0.9 * s, xl, xr, F.line);
      if ((d >= tr.length && d < tr.length + 22) || (d >= 0 && d < 12)) {
        const ck = Math.floor(d / 5.5) & 1, cs = 1 / (6 * s);
        for (let x = xl; x < xr; x++) buf[base + x] = ((((x - rl) * cs) | 0) & 1) ^ ck ? F.white : F.black;
      }
      for (let i = 0; i < tr.dust.length; i++) {
        const q = tr.dust[i]; if (d < q.d || d > q.d + q.len) continue;
        const e = Math.min(1, Math.min(d - q.d, q.d + q.len - d) / 24), wv = Math.sin(d * 0.11 + race.t * 2) * 3;
        const a = clampX(cx + (q.x - q.w / 2 * e + wv) * s), b = clampX(cx + (q.x + q.w / 2 * e + wv) * s);
        for (let x = a; x < b; x++) buf[base + x] = groundTex[((di & 31) << 5) | (((x - cx) * inv + 40000 + race.t * 9) & 31)] ? F.dust : F.dustB;
      }
      for (let i = 0; i < tr.boosts.length; i++) {
        const q = tr.boosts[i]; if (d < q.d || d > q.d + q.len) continue;
        const a = clampX(cx + (q.x - q.w / 2) * s), b = clampX(cx + (q.x + q.w / 2) * s), mid = cx + q.x * s, ph = (d - q.d) / 13 - race.t * 5, st = inv / 13;
        for (let x = a; x < b; x++) buf[base + x] = Math.floor(ph + Math.abs(x - mid) * st) & 1 ? F.boost : F.boostB;
        const bw = Math.max(1, 1.5 * s) | 0; buf.fill(F.white, base + a, base + Math.min(b, a + bw)); buf.fill(F.white, base + Math.max(a, b - bw), base + b);
      }
      for (let i = 0; i < tr.ramps.length; i++) {
        const q = tr.ramps[i]; if (d < q.d - 30 || d > q.d + q.len) continue;
        const a = Math.max(xl, clampX(cx + (q.x - q.w / 2) * s)), b = Math.min(xr, clampX(cx + (q.x + q.w / 2) * s)), mid = cx + q.x * s, st = inv / 12;
        for (let x = a; x < b; x++) buf[base + x] = Math.floor((d - q.d) / 12 + Math.abs(x - mid) * st) & 1 ? F.rampA : F.rampB;
      }
    }
  }
  /** Chão visto do alto durante o voo: quadros largos de campo, ou a parede do barranco nas pontas. */
  function lowRow(base, d, di, s, inv, cx, F, dr, near, t) {
    if (dr < 228) {   // barranco com os pilares da ponte
      for (let x = 0, u = (0 - cx) * inv + 48000; x < W; x++, u += inv) buf[base + x] = u % 46 < 15 ? F.cliff : F.cliffB;
      return;
    }
    const pal = F.pal, v = (Math.floor(d / 11) & 63) << 6, tv = ((di >> 1) & 31) << 5, k = near ? 1 : 0;
    for (let x = 0, u = (0 - cx) * inv + 48000; x < W; x++, u += inv) buf[base + x] = pal[lowTex[v | (Math.floor(u / 13) & 63)] + k * groundTex[tv | ((u >> 1) & 31)]];
  }
  /** Rio: ondas que correm, faixas de reflexo e espuma marcando a raia. */
  function waterRow(base, d, di, s, inv, cx, F, near, t, xl, xr, z) {
    const pal = F.pal, sh = Math.sin(d * 0.09 + t * 2.6) * 7, band = Math.floor((d + Math.sin(d * 0.021) * 18 - t * 26) / 30) & 1;
    if (near) {
      const tv = ((di + (t * 20 | 0)) & 31) << 5;
      for (let x = 0, u = (0 - cx) * inv + 40000 + sh; x < W; x++, u += inv) buf[base + x] = pal[24 + (((Math.floor(u / 58) & 1) ^ band) << 2) + groundTex[tv | ((u >> 1) & 31)]];
    } else buf.fill(pal[24 + (band << 2)], base, base + W);
    const e = Math.min(1, (d - z.d) / 18, (z.end - d) / 18);
    if (e < 1 && Math.floor(d / 4) & 1) { buf.fill(F.foam, base, base + W); return; }
    const fw = Math.max(1, Math.round(2.6 * s)), wob = Math.round(Math.sin(d * 0.16 + t * 4) * 2.2 * s);
    if ((Math.floor(d / 13) + Math.floor(t * 3)) % 3) { const a = clampX(xl + wob), b = clampX(xr + wob); buf.fill(F.foam, base + a, base + Math.min(W, a + fw)); buf.fill(F.foam, base + Math.max(0, b - fw), base + b); }
    const tr = track;
    for (let i = 0; i < tr.boosts.length; i++) {   // corredeira: setas claras na água
      const q = tr.boosts[i]; if (d < q.d || d > q.d + q.len) continue;
      const a = clampX(cx + (q.x - q.w / 2) * s), b = clampX(cx + (q.x + q.w / 2) * s), mid = cx + q.x * s, ph = (d - q.d) / 13 - t * 5, st = inv / 13;
      for (let x = a; x < b; x++) if (Math.floor(ph + Math.abs(x - mid) * st) & 1) buf[base + x] = F.foam; else buf[base + x] = F.boost;
    }
  }
  const clampX = (x) => (x < 0 ? 0 : x > W ? W : Math.round(x));
  function band1(base, a, b, lo, hi, c) { const p = Math.max(lo, Math.round(a)), q = Math.min(hi, Math.max(p + 1, Math.round(b))); if (q > p) buf.fill(c, base + p, base + q); }

  function drawSky(rows) {
    // panorama que gira com a pista; a base dele fica presa no horizonte
    const bw = bg.w, bh = bg.h, src = bg.pixels;
    const turn = cam.slope * W * 0.9 + cam.side * 10 + cam.x * 0.06;
    const ox = ((Math.round(turn) % bw) + bw) % bw, oy = bh - Math.round(cam.hy) - 6;
    const n = Math.min(H, rows);
    for (let y = 0; y < n; y++) {
      let r = y + oy; if (r < 0) r = Math.min(bh - 1, -r); else if (r >= bh) r = Math.max(0, 2 * bh - 2 - r);
      const base = y * W, sb = r * bw;
      let x = 0, u = ox;
      while (x < W) { const len = Math.min(W - x, bw - u); buf.set(src.subarray(sb + u, sb + u + len), base + x); x += len; u = 0; }
    }
  }

  // ---------- sprites ----------
  /** Desenha o quadro com `w` px de largura, base em (cx, by), escondendo o que passa da linha `cl`. */
  function blit(name, cx, by, w, cl = 1e9, flip = false, sqx = 1, sqy = 1) {
    const f = atlas.frames[name];
    if (!f) return false;
    const h = w * f.h / f.w * sqy; w *= sqx;
    const dw = Math.max(1, Math.round(w)), dh = Math.max(1, Math.round(h));
    const x = Math.round(cx - dw / 2), y = Math.round(by) - dh;
    if (x > W || x + dw < 0 || y > H || y >= cl) return true;
    let vis = dh, sh = f.h;
    if (y + dh > cl) { vis = Math.max(1, Math.round(cl - y)); sh = f.h * vis / dh; }
    if (flip) { ctx.save(); ctx.translate(x + dw, 0); ctx.scale(-1, 1); ctx.drawImage(f.img, f.x, f.y, f.w, sh, 0, y, dw, vis); ctx.restore(); }
    else ctx.drawImage(f.img, f.x, f.y, f.w, sh, x, y, dw, vis);
    return true;
  }
  const has = (n) => !!atlas.frames[n];
  const pfx = createPowerFx({ ctx, project, blit, atlas });
  const motion = createMotion({ ctx, project, blit, atlas, view, cam, isReduced: () => reduced });

  function kartFrame(k) {
    const p = `kart_${k.charId}_`;
    if (k.stunT > 0 || k.trickT > 0) {
      const a = Math.floor(k.stunT > 0 ? k.spin * 1.6 : (1 - k.trickT / (k.trickMax || 0.5)) * 8) & 7;
      return has(p + 'spin7') ? `${p}spin${a}` : `${p}spin${a >> 1}`;
    }
    if ((k.z || 0) > 6 && !k.fly && has(p + 'air')) return p + 'air';
    const look = k.aiming ? k.steer + curvAt(track, k.d + 24) * 720 : k.steer;   // no toque o kart acompanha a curva sozinho: o desenho inclina junto
    if (k.boostT > 0 && !(k.driftT > 0) && Math.abs(look) < 0.3 && has(p + 'b')) return p + 'b';
    const st = k.driftT > 0 ? k.driftDir * 2 : look > 0.75 ? 1.5 : look < -0.75 ? -1.5 : look;
    if (st >= 2) return has(p + 'r2') ? p + 'r2' : p + 'r';
    if (st <= -2) return has(p + 'l2') ? p + 'l2' : p + 'l';
    if (Math.abs(st) >= 1.5 && has(p + 'lm')) return p + (st > 0 ? 'rm' : 'lm');
    if (st > 0.3) return has(p + 'r1') ? p + 'r1' : p + 'r';
    if (st < -0.3) return has(p + 'l1') ? p + 'l1' : p + 'l';
    return p + 'c';
  }

  function drawKart(k, p, t, dt) {
    const s = p.s, x = p.x, y0 = p.y, cl = p.clip, w = KART_W * s * kartScale(k), z = k.z || 0;
    // sombra: fica no chão mesmo quando o kart pula
    if (y0 < cl + 2 && !k.fly && !k.water) {
      const sw = w * 0.74 / (1 + z * 0.012), sh = Math.max(1, w * 0.13);
      ctx.fillStyle = 'rgba(8,4,24,0.45)';
      for (let i = 0; i < 4; i++) { const f = Math.sqrt(1 - Math.pow((i - 1.5) / 2.2, 2)); ctx.fillRect(Math.round(x - sw * f / 2), Math.round(y0 - sh * 0.8 + i * sh / 4), Math.round(sw * f), Math.max(1, Math.ceil(sh / 4))); }
    }
    if (k.landT > 0) k.landT -= dt;
    const q = k.landT > 0 ? Math.sin(k.landT / 0.22 * Math.PI) * 0.2 : 0;
    const bob = k.v > 40 && z <= 0 && s > 1 ? ((t * 14 + k.i) | 0) & 1 : 0;
    const sq = motion.spring(k, dt), float = k.water ? (Math.sin(t * 5.2 + k.i * 1.7) * 1.4 - 2.5) * s : 0;
    const y = y0 - z * s - bob - float;
    motion.gearBehind(k, x, y, w, t, cl);
    if (y < cl + 4) pfx.behind(k, x, y, w, t, cl);
    if (k.boostT > 0 && !(k.stunT > 0)) {
      const fw = WORLD_W.flame * s * (0.9 + (((t * 24) | 0) & 1) * 0.35);
      const off = k.driftT > 0 ? -k.driftDir * w * 0.1 : 0;
      if (k.char.exhaust === 1) blit(`flame_${(t * 20 | 0) & 1}`, x + off, y + w * 0.12, fw * 1.4, cl);
      else { blit(`flame_${(t * 20 | 0) & 1}`, x - w * 0.17 + off, y + w * 0.1, fw, cl); blit(`flame_${(t * 20 + 1 | 0) & 1}`, x + w * 0.17 + off, y + w * 0.1, fw, cl); }
    }
    const fr = kartFrame(k), f = atlas.frames[fr], nat = f?.w || 28;
    let fw = w * nat / (f?.kartPx || atlas.kartPx);
    if (Math.abs(fw / nat - 1) < 0.07) fw = nat;   // perto do tamanho original: pixels 1 para 1, sem falhas
    blit(fr, x, y, fw, cl, false, 1 + q - sq, 1 - q + sq);
    motion.gearFront(k, x, y0, w, t, cl);
    if (y < cl + 4) pfx.front(k, x, y, w, t, cl);
    if (k.shieldT > 0) {
      ctx.globalAlpha = k.shieldT < 1.2 && ((t * 10) | 0) & 1 ? 0.35 : 0.85;
      blit('shield', x, y + w * 0.06, WORLD_W.shield * s, cl);
      ctx.globalAlpha = 1;
    }
    if (k.emoteT > 0 && k.z <= 0 && s > 0.5 && !k.isPlayer) blit('emote_' + k.emote, x + w * 0.3, y - w * 0.95 - Math.abs(Math.sin(k.emoteT * 7)) * w * 0.08, w * 0.34, cl);
    if (k.slip > 0.1 && k.isPlayer) windLines(x, y, w, t, k.slip);
    if (k.stunT > 0 && s > 0.6) {
      for (let i = 0; i < 4; i++) {
        const a = t * 8 + i * 1.571, r = Math.max(1, Math.round(s * 0.9));
        const px = Math.round(x + Math.cos(a) * w * 0.34), py = Math.round(y - w * 0.98 + Math.sin(a) * w * 0.08);
        ctx.fillStyle = i & 1 ? '#7fe8ff' : '#ffd23f';
        ctx.fillRect(px - r, py, r * 2 + 1, 1 + (r >> 1)); ctx.fillRect(px, py - r, 1 + (r >> 1), r * 2 + 1);
      }
    }
  }

  /** Vácuo: fios de vento passando pelos lados do kart, mais fortes quanto mais perto do turbo. */
  function windLines(x, y, w, t, f) {
    ctx.fillStyle = `rgba(220,245,255,${(0.25 + 0.6 * f).toFixed(2)})`;
    for (let i = 0; i < 6; i++) {
      const sd = i & 1 ? 1 : -1, ph = (t * 3 + i * 0.29) % 1, len = Math.round(w * (0.12 + 0.2 * f));
      ctx.fillRect(Math.round(x + sd * w * (0.42 + 0.1 * (i >> 1) + ph * 0.1)), Math.round(y - w * 0.9 + ph * w * 0.9), 2, len);
    }
  }

  function drawSprites(race, focus, t, dt) {
    let n = 0;
    const near = cam.camD + Z_NEAR + 2, me = focus, far = cam.camD + Z_FAR - 10;
    const add = (d, kind, ref) => { if (n < MAX_SPRITES && d > near && d < far) { const q = sprites[n++]; q.d = d; q.kind = kind; q.ref = ref; } };
    // quem vem colado atrás do jogador some aos poucos, para não tampar a tela
    for (const k of race.karts) if (!me || k === me || k.d > me.d - 34) add(k.d - (k.isPlayer ? 0.05 : 0), 5, k);
    for (const p of race.projectiles) if (p.active) add(p.d, 4, p);
    for (const p of race.traps) if (p.active) add(p.d, 3, p);
    for (const f of race.fields) if (f.active) { if (f.type === 'ring') add(Math.max(near + 1, f.d), 10, f); else add(f.d, 9, f); }
    for (const a of track.asteroids) if (!(a.goneT > 0)) add(a.d, 2, a);
    for (const b of track.boxes) if (b.respawn <= 0) add(b.d, 1, b);
    for (const l of track.lights) if (!(l.taken > 0)) add(l.d, 6, l);
    for (const r of track.ramps) add(r.d + r.len, 8, r);
    for (const r of track.rings) add(r.d, 11, r);
    for (const p of props) {
      if (p.k.move) { const z = p.zone; p.now = z.d + ((p.d - z.d + t * p.k.move) % z.len + z.len) % z.len; } else p.now = p.d;
      add(p.now, 7, p);
    }
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = 1; i < n; i++) {
      const v = order[i], dv = sprites[v].d; let j = i - 1;
      while (j >= 0 && sprites[order[j]].d < dv) { order[j + 1] = order[j]; j--; }
      order[j + 1] = v;
    }
    for (let o = 0; o < n; o++) {
      const sp = sprites[order[o]], r = sp.ref;
      if (sp.kind === 9) { const p = project(r.d, r.x); if (p.ok) pfx.field(r, p, race, t); continue; }
      if (sp.kind === 10) { pfx.ring(r, race, t); continue; }
      if (sp.kind === 8) {   // rampa: a borda da frente fica no chão e a de trás levanta
        const p = project(r.d, r.x);
        if (p.ok) { if (focus && focus.d > r.d + 4) continue;   // já passou por ela: não tapa a tela
          if (r.wave) blit('onda', p.x, p.y + (4 + Math.sin(t * 4) * 1.5) * p.s, (r.w + 10) * p.s, p.clip, ((t * 5) | 0) & 1, 1, 0.62);
          else blit('ramp', p.x, p.y + 3 * p.s, (r.w + 4) * p.s, p.clip, false, 1, r.w > 90 ? 0.5 : 1); }
        continue;
      }
      if (sp.kind === 11) {
        const p = project(r.d, r.x, FLY_H - r.r + 6);
        if (p.ok) { const hit = race.t - (r.hitT ?? -9) < 0.35 ? 1.25 : 1; blit('aro', p.x, p.y, r.r * 2.3 * p.s * hit * (1 + Math.sin(t * 4 + r.d) * 0.02), p.clip); }
        continue;
      }
      if (sp.kind === 7) {
        if (r.k.at && r.k.w > 180 && focus && focus.d > r.now + 14) continue;   // portal já atravessado: não tapa a corrida
        const bobZ = (r.k.z || 0) + (r.k.bob ? Math.sin(t * 0.9 + r.d) * r.k.bob : 0);
        const p = project(r.now, r.side ? r.side * (halfAt(track, r.now) + race.physics.shoulder + r.x) : r.x, bobZ);
        if (p.ok && r.k.anim && p.s > 0.45 && !reduced) motion.animated(r.k, p, t, r.d, r.flip && !r.k.noflip);
        else if (p.ok) blit(r.k.frames ? r.k.frames[(t * (r.k.fps || 6) | 0) % r.k.frames.length] : r.k.frame, p.x, p.y + (r.k.sink || 0) * p.s, r.k.w * p.s, p.clip, r.flip && !r.k.noflip);
        continue;
      }
      const p = project(r.d, r.x, sp.kind === 1 ? r.z : sp.kind === 3 || sp.kind === 4 ? flyZ(r.d) : 0);
      if (!p.ok) continue;
      const s = p.s;
      if (sp.kind === 5) {
        const back = me && r !== me ? (me.d - r.d - 8) / 26 : 0;
        if (back > 0) ctx.globalAlpha = Math.max(0, 1 - back);
        drawKart(r, p, t, dt);
        ctx.globalAlpha = 1;
      }
      else if (sp.kind === 1) blit(`box_${(t * 8 + r.x * 0.1 | 0) & 3}`, p.x, p.y - (5 + Math.sin(t * 3 + r.x) * 2.5) * s, WORLD_W.box * s, p.clip);
      else if (sp.kind === 6) { if (!blit(`light_${(t * 9 + r.d * 0.02 | 0) & 3}`, p.x, p.y - (4 + r.z + Math.sin(t * 5 + r.d * 0.03) * 1.5) * s, WORLD_W.light * s, p.clip)) { const q = Math.max(1, 5 * s); ctx.fillStyle = '#fff2a0'; if (p.y < p.clip) ctx.fillRect(Math.round(p.x - q / 2), Math.round(p.y - q - (5 + r.z) * s), Math.round(q), Math.round(q)); } }
      else if (sp.kind === 2) blit(`asteroid_${(t * 5 + r.d * 0.01 | 0) & 3}`, p.x, p.y + 3 * s, WORLD_W.asteroid * s, p.clip);
      else if (sp.kind === 3) blit(`hole_${(t * 10 | 0) & 3}`, p.x, p.y + 5 * s, WORLD_W.hole * s, p.clip);
      else if (sp.kind === 4) blit(`comet_${(t * 12 | 0) & 1}`, p.x, p.y - 5 * s, WORLD_W.comet * s, p.clip);
    }
  }

  const flyZ = (d) => { for (const z of track.zones) if (z.type === 'air' && d >= z.d && d < z.end) return FLY_H - 6; return 0; };

  // ---------- partículas ----------
  function emitP(d, x, h, vd, vx, vh, g, life, size, color, puff = false) {
    for (const q of particles) if (q.life <= 0) { q.puff = puff; q.life = q.max = life; q.d = d; q.x = x; q.h = h; q.vd = vd; q.vx = vx; q.vh = vh; q.g = g; q.size = size; q.color = color; return; }
  }
  function burst(d, x, color, count, speed = 60) {
    if (reduced) count >>= 1;
    for (let i = 0; i < count; i++) { const a = i / count * 6.283 + Math.random(); emitP(d, x, 8, Math.cos(a) * speed, Math.sin(a) * speed * 0.7, 40 + Math.random() * 60, 170, 0.45 + Math.random() * 0.4, 2.2, color); }
  }
  const SPARKS = ['#cfe6ff', '#4fd0ff', '#ffb02e', '#ff6bd6'];   // sem carga, nível 1, 2 e 3 da derrapagem
  function kartTrails(race, dt) {
    sparkT += dt; if (sparkT < 1 / 40) return; sparkT = 0;
    for (const k of race.karts) {
      const z = k.d - cam.camD; if (z < Z_NEAR || z > 700) continue;
      if (k.fly) { if (k.flyT > 0.2 && z < 420) for (const sd of [-1, 1]) emitP(k.d - 6, k.x + sd * 22, k.z + 14, k.v * 0.2, 0, 0, 0, 0.5, 1.5, sd < 0 ? '#eab857' : '#e66131'); continue; }
      if (k.water) { if (z < 420) for (const sd of [-1, 1]) emitP(k.d - 8, k.x + sd * 11, 1, k.v * 0.5, sd * (26 + Math.random() * 30), 18 + Math.random() * 34, 150, 0.42, 2.3, Math.random() < 0.6 ? phase.palette.waterFoam || '#e8fbff' : phase.palette.waterA || '#5fc8e0'); }
      if (k.z > 0) continue;
      if (k.v < 40) { if (race.state === 0 && race.countdown < 2 && Math.random() < 0.3) emitP(k.d - 14, k.x + (Math.random() - 0.5) * 12, 3, -30, (Math.random() - 0.5) * 20, 14, 0, 0.55, 5, '#cfd3cc', true); continue; }
      if (k.driftT > 0 && !k.water && z < 420) { motion.skid(k); if (Math.random() < 0.6) emitP(k.d - 9, k.x - k.driftDir * 6, 2, k.v * 0.45, -k.driftDir * 18, 14, 0, 0.5, 6, '#e6dfd2', true); }
      if (k.driftT > 0) {
        const c = SPARKS[k.driftLevel || 0];
        for (let i = 0; i < 2; i++) emitP(k.d - 6, k.x + (i ? 9 : -9), 1, k.v * 0.72, -k.driftDir * (20 + Math.random() * 40), 25 + Math.random() * 45, 190, 0.28, k.driftLevel ? 2.4 : 1.6, c);
      } else if (k.offTrack || k.inDust) emitP(k.d - 6, k.x + (Math.random() - 0.5) * 18, 1, k.v * 0.6, (Math.random() - 0.5) * 30, 20 + Math.random() * 25, 60, 0.4, 3.4, k.inDust ? phase.palette.dust : phase.palette.groundA || phase.palette.shoulder);
      else if (k.boostT > 0) emitP(k.d - 8, k.x + (Math.random() - 0.5) * 12, 4, k.v * 0.55, (Math.random() - 0.5) * 24, 10 + Math.random() * 20, 20, 0.3, 2.4, Math.random() < 0.5 ? '#ffd23f' : '#ff7a2e');
      if (k.powerT > 0) { const cs = k.char.power?.colors || ['#ffffff']; emitP(k.d - 4, k.x + (Math.random() - 0.5) * 26, 6 + Math.random() * 20, k.v * 0.7, 0, 30, 0, 0.5, 2.6, cs[(Math.random() * cs.length) | 0]); }
    }
  }
  function drawParticles(dt) {
    for (const q of particles) {
      if (q.life <= 0) continue;
      q.life -= dt; q.d += q.vd * dt; q.x += q.vx * dt; q.h += q.vh * dt; q.vh -= q.g * dt;
      if (q.h < 0) q.h = 0;
      const p = project(q.d, q.x, q.h);
      if (!p.ok || p.y > p.clip) continue;
      const age = q.life / q.max;
      if (q.puff) { motion.puff(p.x, p.y, q.size * p.s * (1.5 - age), q.color, age); continue; }
      const sz = Math.max(1, Math.round(q.size * p.s * (0.4 + 0.6 * age)));
      ctx.fillStyle = q.color;
      ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
    }
  }

  /** Riscos de velocidade saindo do ponto de fuga. */
  function speedLines(t) {
    const f = Math.max(cam.boost, cam.slip * 0.6);
    if (reduced || f < 0.15) return;
    ctx.fillStyle = `rgba(255,240,225,${Math.min(0.8, 0.55 * f).toFixed(2)})`;
    const cx = W / 2, cy = cam.hy + 10;
    for (let i = 0; i < 22; i++) {
      const a = hash(i * 91) * 6.283, ph = (t * 2.6 + hash(i * 37)) % 1, r = W * (0.42 + ph * 0.75), len = 6 + ph * 22;
      const ca = Math.cos(a), sa = Math.sin(a) * 1.35;
      for (let j = 0; j < len; j += 2) { const px = cx + ca * (r + j), py = cy + sa * (r + j); if (px > 0 && px < W && py > 0 && py < H) ctx.fillRect(px | 0, py | 0, 2, 2); }
    }
  }

  function draw(race, focus, t, dt, showHud = true) {
    if (W !== view.W || H !== view.H) resize();
    moveCamera(focus, dt);
    const top = drawGround(race);
    drawSky(top);
    let ox = 0, oy = 0;
    if (shake > 0) { shake -= dt; if (!reduced) { ox = Math.round((Math.random() - 0.5) * 6); oy = Math.round((Math.random() - 0.5) * 5); } }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(img, ox, oy);
    if (ox || oy) ctx.translate(ox, oy);
    if (dt > 0) kartTrails(race, dt);
    motion.drawSkids(dt);
    if (focus) motion.wake(race, focus, t);
    drawSprites(race, focus, t, dt);
    if (focus && focus.magnetT > 0 && focus.magnetOn >= 0) pfx.magnet(focus, race.karts[focus.magnetOn], t);
    drawParticles(dt);
    speedLines(t);
    motion.screen(dt, t, focus);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (flashT > 0) {
      flashT -= dt;
      ctx.globalAlpha = Math.max(0, flashT / flashMax) * (reduced ? 0.15 : 0.4); ctx.fillStyle = flashColor; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    }
    if (hud && showHud) hud.draw(race, race.playerIndex >= 0 ? race.karts[race.playerIndex] : focus, t, dt);
  }

  resize();
  return {
    /** Enquadramento: desce a cena (fração da altura) e afasta a câmera. O título usa para caber embaixo do cartaz. */
    frame: (y = 0, z = 1) => { frameY = y; frameZ = z; },
    /** Abertura da corrida: a câmera desce do alto em `s` segundos. */
    intro: (s) => { introT = introMax = s; },
    puffs(d, x, color, count, speed = 50) { if (reduced) count >>= 1; for (let i = 0; i < count; i++) { const a = i / count * 6.283; emitP(d, x, 3, Math.cos(a) * speed + 60, Math.sin(a) * speed, 10 + Math.random() * 16, 0, 0.5 + Math.random() * 0.2, 6, color, true); } },
    motion,
    setPhase, draw, burst, resize, project, blit, ctx, cam,
    setHud: (h) => { hud = h; },
    shake: (s) => { shake = Math.max(shake, s); },
    /** Clarão rápido na tela inteira. */
    flash: (color = '#ff4040', seconds = 0.25) => { flashColor = color; flashT = flashMax = seconds; },
    setReducedMotion: (on) => { reduced = !!on; },
  };
}

/** Céu estrelado usado quando falta o PNG do fundo. `c` é a paleta da fase. */
export function proceduralBackground(c, seedStr, w = 512, h = 260) {
  const a = hexToU32(c.space), b = hexToU32(c.space2), pixels = new Uint32Array(w * h);
  let seed = 7; for (const ch of seedStr) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  for (let y = 0; y < h; y++) pixels.fill(mix(a, b, Math.round(y / h * 14) / 14), y * w, y * w + w);
  for (let i = 0; i < 260; i++) pixels[((hash(seed + i * 3) * h * 0.85) | 0) * w + ((hash(seed + i * 5 + 1) * w) | 0)] = hash(seed + i * 7) < 0.25 ? 0xffa0e0ff : 0xffffffff;
  return { w, h, pixels };
}
