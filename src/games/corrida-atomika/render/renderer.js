// Canvas 2D renderer, 180x320 internal resolution. The road is drawn row by row into a Uint32 pixel buffer (pseudo-3D:
// each row has its own lateral offset and scale), then sprites are drawn on top with drawImage. No per-frame allocation.
import { bendAhead, halfAt, slopeAt } from '../engine/track.js';
import { COUNTDOWN, RUNNING } from '../engine/race.js';
import { drawText, textWidth } from './font.js';

export const W = 180, H = 320;
const HORIZON = 60, PLAYER_Y = 268, K = 320, S0 = 0.42;
const ROWS = H - HORIZON;
const MAX_SPRITES = 96, MAX_PARTICLES = 128;

const rowScale = new Float32Array(H), rowDz = new Float32Array(H);
for (let y = HORIZON; y < H; y++) {
  const s = S0 + (1 - S0) * ((y - HORIZON) / ROWS);
  rowScale[y] = s; rowDz[y] = K * (1 / s - 1);
}
const DZ_PLAYER = rowDz[PLAYER_Y];
// neblina perto do horizonte (4 níveis por faixa de linhas): a pista "some" no espaço e ganha profundidade
const rowFog = new Uint8Array(H);
for (let y = 0; y < H; y++) rowFog[y] = y < HORIZON + 10 ? 3 : y < HORIZON + 24 ? 2 : y < HORIZON + 42 ? 1 : 0;
const FOG_MIX = [0, 0.16, 0.32, 0.5];
const DZ_FAR = rowDz[HORIZON], DZ_NEAR = rowDz[H - 1];

function hexToU32(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (255 << 24) | (b << 16) | (g << 8) | r;   // little-endian RGBA
}
function mix(u, v, f) {
  const r = (u & 255) + ((v & 255) - (u & 255)) * f, g = ((u >> 8) & 255) + (((v >> 8) & 255) - ((u >> 8) & 255)) * f;
  const b = ((u >> 16) & 255) + (((v >> 16) & 255) - ((u >> 16) & 255)) * f;
  return (255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);
}
function shade(u, f) {
  const r = Math.min(255, (u & 255) * f) | 0, g = Math.min(255, ((u >> 8) & 255) * f) | 0, b = Math.min(255, ((u >> 16) & 255) * f) | 0;
  return (255 << 24) | (b << 16) | (g << 8) | r;
}

export function createRenderer(canvas, assets) {
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingEnabled = false;
  const img = ctx.createImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);
  const atlas = assets.atlas;   // { image, frames } or null
  const sprites = Array.from({ length: MAX_SPRITES }, () => ({ dz: 0, kind: 0, ref: null, i: 0 }));
  const order = new Int16Array(MAX_SPRITES);
  const particles = Array.from({ length: MAX_PARTICLES }, () => ({ life: 0, d: 0, x: 0, vd: 0, vx: 0, h: 0, vh: 0, color: '#fff' }));
  const proj = { x: 0, y: 0, s: 0, ok: false };
  let P = null, track = null, phase = null, bg = null, roadTile = null, dustTile = null, FP = null;
  let shake = 0;

  function setPhase(ph, tr) {
    phase = ph; track = tr;
    const c = ph.palette;
    P = {
      road: hexToU32(c.road), roadAlt: hexToU32(c.roadAlt), line: hexToU32(c.line), shoulder: hexToU32(c.shoulder),
      shoulderAlt: shade(hexToU32(c.shoulder), 1.25), curbA: hexToU32(c.curbA), curbB: hexToU32(c.curbB),
      boost: hexToU32(c.boost), boostAlt: shade(hexToU32(c.boost), 0.7), dust: hexToU32(c.dust), dustAlt: shade(hexToU32(c.dust), 0.65),
      white: hexToU32('#ffffff'), black: hexToU32('#101018'), space: hexToU32(c.space), space2: hexToU32(c.space2),
      accent: c.accent,
    };
    bg = assets.backgrounds?.[ph.id] || proceduralBackground(P, ph.id);
    roadTile = assets.tiles?.[`road_${ph.id}`] || null;
    dustTile = assets.tiles?.dust || null;
    // paletas da pista por nível de neblina: faixas claras/escuras alternadas, linha branca de borda e aro escuro
    FP = FOG_MIX.map((f) => {
      const m = (u) => mix(u, P.space2, f);
      const tile = new Uint32Array(256), tileAlt = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        const base = roadTile ? roadTile.pixels[i] : ((i >> 4) & 1 ? P.roadAlt : P.road);
        tile[i] = m(base); tileAlt[i] = m(shade(base, 0.9));
      }
      return {
        tile, tileAlt, shoulder: m(P.shoulder), shoulderAlt: m(P.shoulderAlt), curbA: m(P.curbA), curbB: m(P.curbB),
        edge: m(hexToU32('#f4f4f4')), rim: m(hexToU32('#0a0a14')), line: m(P.line),
      };
    });
    for (const p of particles) p.life = 0;
  }

  function project(d, x, camD, camX) {
    const dzRel = d - camD;
    const dz = dzRel + DZ_PLAYER;
    if (dz < DZ_NEAR - 30 || dz > DZ_FAR) { proj.ok = false; return proj; }
    const s = 1 / (dz / K + 1);
    proj.s = s;
    proj.y = HORIZON + (s - S0) / (1 - S0) * ROWS;
    proj.x = W / 2 + (bendAhead(track, camD, dzRel) + x - camX) * s;
    proj.ok = true;
    return proj;
  }

  function drawBackground(camD) {
    const ox = ((slopeAt(track, camD) * 260 + camD * 0.004) % W + W) % W | 0;
    const src = bg.pixels, bw = bg.w;
    for (let y = 0; y < H; y++) {
      const row = y * W, srow = y * bw;
      for (let x = 0; x < W; x++) buf[row + x] = src[srow + ((x + ox) % bw)];
    }
  }

  function drawRoad(race, camD, camX) {
    const tr = track, len = tr.length;
    for (let y = HORIZON; y < H; y++) {
      const s = rowScale[y];
      const d = camD + rowDz[y] - DZ_PLAYER;
      if (d < -400) continue;
      const cx = W / 2 + (bendAhead(tr, camD, d - camD) - camX) * s;
      const hw = halfAt(tr, d) * s;
      const curb = Math.max(1.5, 5 * s), sh = race.physics.shoulder * s;
      const rowBase = y * W;
      const alt = (Math.floor(d / 18) & 1) === 1;
      const curbOn = (Math.floor(d / 10) & 1) === 1;
      const x0 = Math.max(0, Math.round(cx - hw - curb - sh)), x1 = Math.min(W, Math.round(cx + hw + curb + sh));
      const rl = cx - hw, rr = cx + hw;
      const ty = ((d | 0) & 15) * 16;
      const F = FP[rowFog[y]], tile = alt ? F.tileAlt : F.tile;
      const ew = s > 0.62 ? 2 : 1;
      for (let x = x0; x < x1; x++) {
        let c;
        if (x < rl - curb || x >= rr + curb) c = alt ? F.shoulderAlt : F.shoulder;
        else if (x < rl || x >= rr) c = curbOn ? F.curbA : F.curbB;
        else if (x < rl + ew || x >= rr - ew) c = F.edge;
        else c = tile[ty + ((x - (rl | 0)) & 15)];
        buf[rowBase + x] = c;
      }
      if (x0 > 0) buf[rowBase + x0] = F.rim;
      if (x1 < W) buf[rowBase + x1 - 1] = F.rim;
      // center dashes
      if ((Math.floor(d / 28) & 1) === 0) { const lx = Math.round(cx); if (lx >= 0 && lx < W) buf[rowBase + lx] = F.line; }
      // start and finish lines (checkered)
      if ((d >= len && d < len + 10) || (d >= 0 && d < 4)) {
        const ck = Math.floor(d / 3.5) & 1;
        for (let x = Math.max(0, rl | 0); x < Math.min(W, rr); x++) buf[rowBase + x] = ((Math.floor((x - rl) / (3 * s + 1)) & 1) ^ ck) ? P.white : P.black;
      }
      // boost pads (chevrons)
      for (let i = 0; i < tr.boosts.length; i++) {
        const b = tr.boosts[i];
        if (d < b.d || d > b.d + b.len) continue;
        const a = Math.max(0, Math.round(cx + (b.x - b.w / 2) * s)), e = Math.min(W, Math.round(cx + (b.x + b.w / 2) * s));
        const mid = cx + b.x * s;
        const ph = (d - b.d) / 7 + race.t * 4;
        for (let x = a; x < e; x++) buf[rowBase + x] = ((Math.floor(ph + Math.abs(x - mid) / (3 * s + 0.5)) & 1) ? P.boost : P.boostAlt);
      }
      // cosmic dust (dithered)
      for (let i = 0; i < tr.dust.length; i++) {
        const z = tr.dust[i];
        if (d < z.d || d > z.d + z.len) continue;
        const edge = Math.min(d - z.d, z.d + z.len - d);
        const a = Math.max(0, Math.round(cx + (z.x - z.w / 2) * s)), e = Math.min(W, Math.round(cx + (z.x + z.w / 2) * s));
        for (let x = a; x < e; x++) {
          const h = ((x * 73856093) ^ ((d | 0) * 19349663) ^ ((race.t * 6) | 0) * 83492791) >>> 0;
          if (edge < 14 && (h & 3) === 0) continue;
          buf[rowBase + x] = dustTile ? dustTile.pixels[(((d | 0) & 15) * 16) + (x & 15)] : ((h & 7) < 3 ? P.dustAlt : P.dust);
        }
      }
    }
  }

  function frame(name) { return atlas ? atlas.frames[name] : null; }
  function blit(name, cx, by, s, flip = false) {
    const f = frame(name);
    if (!f) return false;
    const w = Math.max(1, Math.round(f.w * s)), h = Math.max(1, Math.round(f.h * s));
    const x = Math.round(cx - w / 2), y = Math.round(by - h);
    if (flip) { ctx.save(); ctx.scale(-1, 1); ctx.drawImage(atlas.image, f.x, f.y, f.w, f.h, -x - w, y, w, h); ctx.restore(); }
    else ctx.drawImage(atlas.image, f.x, f.y, f.w, f.h, x, y, w, h);
    return true;
  }

  function drawKart(k, x, y, s, t) {
    const id = k.charId;
    let fname;
    if (k.stunT > 0) fname = `kart_${id}_spin${(Math.floor(k.spin) & 3)}`;
    else fname = k.steer < -0.35 ? `kart_${id}_l` : k.steer > 0.35 ? `kart_${id}_r` : `kart_${id}_c`;
    // sombra no chão (dois retângulos = elipse em pixel art)
    const sw = Math.round(24 * s), sh = Math.max(1, Math.round(3 * s));
    ctx.fillStyle = 'rgba(6,4,16,0.42)';
    ctx.fillRect(Math.round(x - sw / 2), Math.round(y - sh - 1 * s), sw, sh);
    ctx.fillRect(Math.round(x - sw / 2 + 2 * s), Math.round(y - 1 * s), Math.round(sw - 4 * s), Math.max(1, Math.round(1.5 * s)));
    const drawn = blit(fname, x, y, s);
    // turbo: chamas saem dos escapamentos (8 px acima da base do sprite) e descem por cima do para-choque
    if (k.boostT > 0 && k.stunT <= 0) blit(`flame_${(t * 20 | 0) & 1}`, x, y + 2 * s, s);
    if (!drawn) {
      // fallback: colored block + initials
      const w = Math.round(22 * s), h = Math.round(16 * s);
      ctx.fillStyle = k.char.kartColor || '#888';
      ctx.fillRect(Math.round(x - w / 2), Math.round(y - h), w, h);
      ctx.fillStyle = '#111';
      ctx.fillRect(Math.round(x - w / 2), Math.round(y - 3 * s), w, Math.max(1, Math.round(3 * s)));
      if (s > 0.7) drawText(ctx, k.char.initials || '?', Math.round(x - 3), Math.round(y - h + 3), 1, '#fff');
    }
    if (k.shieldT > 0) {
      if (!blit('shield', x, y + 3 * s, s)) {
        ctx.strokeStyle = '#9ff'; ctx.strokeRect(Math.round(x - 14 * s), Math.round(y - 28 * s), Math.round(28 * s), Math.round(30 * s));
      }
    }
    if (k.stunT > 0 && s > 0.5) {
      // estrelinhas girando sobre a cabeça durante o giro (só brilho, nada de dano)
      for (let i = 0; i < 3; i++) {
        const a = t * 9 + i * 2.094;
        const sx = Math.round(x + Math.cos(a) * 9 * s), sy = Math.round(y - 33 * s + Math.sin(a) * 2.5 * s);
        ctx.fillStyle = i === 1 ? '#7fe8ff' : '#ffd23f';
        ctx.fillRect(sx - 1, sy, 3, 1); ctx.fillRect(sx, sy - 1, 1, 3);
      }
    }
    if (k.pulseT > 0 && ((t * 12) | 0) & 1) { ctx.fillStyle = '#ffd23f'; ctx.fillRect(Math.round(x - 1), Math.round(y - 36 * s), 3, 3); }
  }

  function collectSprites(race, camD) {
    let n = 0;
    const add = (dz, kind, ref, i) => { if (n >= MAX_SPRITES) return; const sp = sprites[n++]; sp.dz = dz; sp.kind = kind; sp.ref = ref; sp.i = i; };
    const near = camD - DZ_PLAYER - 30, far = camD + DZ_FAR - DZ_PLAYER;
    for (const b of track.boxes) if (b.respawn <= 0 && b.d > near && b.d < far) add(b.d, 1, b, 0);
    for (const a of track.asteroids) if (a.d > near && a.d < far) add(a.d, 2, a, 0);
    for (const tp of race.traps) if (tp.active && tp.d > near && tp.d < far) add(tp.d, 3, tp, 0);
    for (const p of race.projectiles) if (p.active && p.d > near && p.d < far) add(p.d, 4, p, 0);
    for (const k of race.karts) if (k.d > near && k.d < far) add(k.d - (k.isPlayer ? 0.01 : 0), 5, k, 0);
    // far first
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = 1; i < n; i++) {
      const v = order[i]; let j = i - 1;
      while (j >= 0 && sprites[order[j]].dz < sprites[v].dz) { order[j + 1] = order[j]; j--; }
      order[j + 1] = v;
    }
    return n;
  }

  function drawSprites(race, camD, camX, t) {
    const n = collectSprites(race, camD);
    for (let o = 0; o < n; o++) {
      const sp = sprites[order[o]], r = sp.ref;
      const p = project(r.d, r.x, camD, camX);
      if (!p.ok) continue;
      const s = p.s;
      if (sp.kind === 1) {
        const bob = Math.sin(t * 4 + r.x) * 1.5 * s;
        if (!blit(`box_${(t * 8 + r.x * 0.1 | 0) & 3}`, p.x, p.y - 2 * s + bob, s)) { ctx.fillStyle = '#ffe28a'; const w = Math.round(12 * s); ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y - w - 2 * s + bob), w, w); }
        else if (s > 0.55 && (((t * 5 + r.x * 0.37 + r.d * 0.01) | 0) % 4) === 0) {
          // brilho: estrela de 4 pontas que pisca num canto da caixa
          const gx = Math.round(p.x + 6 * s), gy = Math.round(p.y - 15 * s + bob);
          ctx.fillStyle = '#ffffff'; ctx.fillRect(gx - 2, gy, 5, 1); ctx.fillRect(gx, gy - 2, 1, 5);
        }
      } else if (sp.kind === 2) {
        if (!blit(`asteroid_${(t * 5 + r.d * 0.01 | 0) & 3}`, p.x, p.y + 2 * s, s * 1.1)) { ctx.fillStyle = '#8a5a44'; const w = Math.round(18 * s); ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y - w), w, w); }
      } else if (sp.kind === 3) {
        if (!blit(`hole_${(t * 10 | 0) & 3}`, p.x, p.y + 2 * s, s)) { ctx.fillStyle = '#2a0a3a'; ctx.fillRect(Math.round(p.x - 8 * s), Math.round(p.y - 5 * s), Math.round(16 * s), Math.round(6 * s)); }
      } else if (sp.kind === 4) {
        if (!blit(`comet_${(t * 12 | 0) & 1}`, p.x, p.y - 4 * s, s)) { ctx.fillStyle = '#7fe8ff'; ctx.fillRect(Math.round(p.x - 3), Math.round(p.y - 10 * s), 6, 6); }
      } else if (sp.kind === 5) drawKart(r, p.x, p.y, s, t);
    }
  }

  function drawParticles(camD, camX, dt) {
    for (const q of particles) {
      if (q.life <= 0) continue;
      q.life -= dt; q.d += q.vd * dt; q.x += q.vx * dt; q.h += q.vh * dt; q.vh -= 120 * dt;
      const p = project(q.d, q.x, camD, camX);
      if (!p.ok) continue;
      ctx.fillStyle = q.color;
      const sz = q.life > 0.25 ? 2 : 1;
      ctx.fillRect(Math.round(p.x), Math.round(p.y - q.h * p.s), sz, sz);
    }
  }

  function burst(d, x, color, count, speed = 60) {
    let made = 0;
    for (const q of particles) {
      if (q.life > 0) continue;
      const a = (made / count) * Math.PI * 2 + Math.random();
      q.life = 0.5 + Math.random() * 0.4; q.d = d; q.x = x;
      q.vd = Math.cos(a) * speed; q.vx = Math.sin(a) * speed; q.h = 6; q.vh = 40 + Math.random() * 50; q.color = color;
      if (++made >= count) break;
    }
  }

  // ---------- HUD ----------
  // Top band (0..HUD_H): big position on the left, time and a progress bar to the finish flag in the middle; the right end
  // is left free for the HTML pause button. Everything else stays off the lower half, where the thumb and the kart are.
  const HUD_H = 32;
  const hudState = { lastPos: 0, posDir: 0, posT: 0, flashT: 0, flashColor: '#ff4040', marker: null, reduced: false };

  function tri(x, y, up, color) {   // 5x3 arrow, drawn with rects (shape is the cue, not only the color)
    ctx.fillStyle = color;
    for (let r = 0; r < 3; r++) { const w = up ? 1 + r * 2 : 5 - r * 2; ctx.fillRect(x + (5 - w) / 2, y + r, w, 1); }
  }

  function drawHud(race, me, t, dt) {
    const pk = me;
    ctx.fillStyle = 'rgba(5,7,26,0.78)'; ctx.fillRect(0, 0, W, HUD_H);
    ctx.fillStyle = '#000'; ctx.fillRect(0, HUD_H, W, 1);
    // position (with an up/down arrow for 1.5 s after it changes)
    if (pk) {
      if (hudState.lastPos && pk.pos !== hudState.lastPos && race.state === RUNNING && race.t > 2) { hudState.posDir = pk.pos < hudState.lastPos ? 1 : -1; hudState.posT = 1.5; }
      hudState.lastPos = pk.pos;
      if (hudState.posT > 0) hudState.posT -= dt;
      const up = hudState.posT > 0 && hudState.posDir > 0, down = hudState.posT > 0 && hudState.posDir < 0;
      const col = up ? '#7cff6b' : down ? '#ff8a8a' : pk.pos === 1 ? '#ffd23f' : '#ffffff';
      const posStr = String(pk.pos);
      drawText(ctx, posStr, 4, 4, 4, col);
      const ox = 4 + textWidth(posStr, 4) + 2;
      ctx.fillStyle = '#000'; ctx.fillRect(ox + 1, 5, 4, 4); ctx.fillRect(ox + 1, 10, 4, 1);   // "º" drawn as pixels
      ctx.fillStyle = col; ctx.fillRect(ox, 4, 4, 4); ctx.fillRect(ox, 9, 4, 1);
      ctx.fillStyle = '#000'; ctx.fillRect(ox + 1, 5, 2, 2);
      drawText(ctx, `/${race.karts.length}`, ox, 15, 2, '#c9d6ff');
      if (up) tri(ox + 6, 5, true, col); else if (down) tri(ox + 6, 5, false, col);
    }
    // time
    const tt = Math.max(0, race.t);
    const mm = (tt / 60) | 0, ss = (tt % 60) | 0, cs = ((tt * 10) % 10) | 0;
    const time = `${mm}:${ss < 10 ? '0' : ''}${ss}.${cs}`;
    const bx = 42, bw = W - bx - 36;
    drawText(ctx, time, bx, 4, 2, '#ffffff');
    // progress to the finish: track line, the other karts as small dots, the player as a big marker, flag at the end
    const by = 22;
    ctx.fillStyle = '#000'; ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
    ctx.fillStyle = '#3a4478'; ctx.fillRect(bx, by, bw, 3);
    const pf = pk ? Math.max(0, Math.min(1, pk.d / track.length)) : 0;
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(bx, by, Math.round(pf * bw), 3);
    for (const k of race.karts) {
      if (k.isPlayer) continue;
      const f = Math.max(0, Math.min(1, k.d / track.length));
      ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(bx + f * (bw - 1)), by + 1, 1, 1);
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { ctx.fillStyle = (i + j) & 1 ? '#000' : '#fff'; ctx.fillRect(bx + bw + 1 + i * 1, by - 3 + j * 2, 1, 2); }
    if (pk) {
      const px = Math.round(bx + pf * (bw - 1));
      ctx.fillStyle = '#000'; ctx.fillRect(px - 2, by - 4, 5, 11);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(px - 1, by - 3, 3, 9);
    }
    // countdown / GO
    if (race.state === COUNTDOWN && race.countdown <= 3) {
      const n = String(Math.ceil(race.countdown));
      drawText(ctx, n, (W - textWidth(n, 8)) / 2, 110, 8, '#ffd23f', '#3a1400');
    } else if (race.state === RUNNING && race.t < 0.9) {
      drawText(ctx, 'VAI!', (W - textWidth('VAI!', 6)) / 2, 112, 6, '#7CFF6B', '#0a3a10');
    }
    if (pk && pk.finished) {
      const msg = pk.pos === 1 ? 'VITÓRIA!' : 'CHEGADA!';
      drawText(ctx, msg, (W - textWidth(msg, 3)) / 2, 120, 3, '#ffd23f', '#3a1400');
    }
    // turbo: speed streaks on both edges
    if (pk && pk.boostT > 0 && race.state === RUNNING && !hudState.reduced) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 6; i++) {
        const y = ((i * 53 + t * 420) % 260) + 50;
        ctx.fillRect(3 + (i % 3) * 4, y, 1, 18); ctx.fillRect(W - 4 - (i % 3) * 4, (y + 90) % 260 + 50, 1, 18);
      }
    }
    // off track: readable warning under the top band
    if (pk && pk.offTrack && race.state === RUNNING && !pk.finished && (hudState.reduced || ((t * 3) | 0) & 1)) {
      const msg = 'VOLTE PARA A PISTA';
      const w = textWidth(msg, 1) * 2;
      ctx.fillStyle = 'rgba(5,7,26,0.85)'; ctx.fillRect((W - w) / 2 - 3, HUD_H + 70, w + 6, 14);
      drawText(ctx, msg, (W - w) / 2, HUD_H + 72, 2, '#ff9a9a');
    }
    // hit: red frame around the screen
    if (hudState.flashT > 0) {
      hudState.flashT -= dt;
      ctx.fillStyle = hudState.flashColor;
      ctx.fillRect(0, HUD_H + 1, 3, H); ctx.fillRect(W - 3, HUD_H + 1, 3, H); ctx.fillRect(0, H - 3, W, 3); ctx.fillRect(0, HUD_H + 1, W, 3);
    }
    // tutorial marker: bouncing arrow over a world point (item boxes)
    const m = hudState.marker;
    if (m) {
      const p = project(m.d, m.x, pk.d, pk.x * 0.7);
      if (p.ok && p.y > HORIZON + 4) {
        const bob = hudState.reduced ? 0 : Math.round(Math.sin(t * 8) * 2);
        const y = Math.round(p.y - 22 * p.s - 9 + bob), x = Math.round(p.x);
        ctx.fillStyle = '#000'; ctx.fillRect(x - 4, y - 1, 9, 8);
        tri(x - 2, y + 1, false, '#ffd23f'); ctx.fillStyle = '#ffd23f'; ctx.fillRect(x - 1, y - 5, 3, 6);
      }
    }
  }

  function draw(race, focus, t, dt, hud = true) {
    const camD = focus.d;
    const camX = focus.x * 0.7;
    drawBackground(camD);
    drawRoad(race, camD, camX);
    ctx.putImageData(img, 0, 0);
    if (shake > 0 && hudState.reduced) shake = 0;
    if (shake > 0) { shake -= dt; ctx.save(); ctx.translate(Math.round((Math.random() - 0.5) * 4), Math.round((Math.random() - 0.5) * 3)); }
    drawDeco(camD, t);
    drawSprites(race, camD, camX, t);
    drawParticles(camD, camX, dt);
    if (shake > 0) ctx.restore();
    if (hud) drawHud(race, race.playerIndex >= 0 ? race.karts[race.playerIndex] : focus, t, dt);
  }

  function drawDeco(camD, t) {
    // mid parallax layer: one large body and a small drifting object per phase
    const sl = slopeAt(track, camD);
    const px = ((sl * 520) % 260 + 260) % 260 - 40;
    blit(`deco_${phase.id}_0`, px + 30, 58, 1);
    const qx = ((sl * 900 + t * 6) % 300 + 300) % 300 - 60;
    blit(`deco_${phase.id}_1`, qx, 30, 1);
  }

  return {
    setPhase, draw, burst,
    shake: (s) => { shake = Math.max(shake, s); },
    project,
    /** Red (or other) frame around the screen for a moment: feedback when the player is hit. */
    flash: (color = '#ff4040', seconds = 0.35) => { hudState.flashColor = color; hudState.flashT = seconds; },
    /** Tutorial arrow over a world point {d, x}; null hides it. */
    setMarker: (m) => { hudState.marker = m; },
    setReducedMotion: (on) => { hudState.reduced = !!on; },
    resetHud: () => { hudState.lastPos = 0; hudState.posT = 0; hudState.flashT = 0; hudState.marker = null; },
  };
}

/** Starfield + gradient used when the background PNG is missing. */
export function proceduralBackground(P, seedStr) {
  const pixels = new Uint32Array(W * H);
  let seed = 0; for (const c of seedStr) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let y = 0; y < H; y++) {
    const f = y / H;
    const r1 = P.space & 255, g1 = (P.space >> 8) & 255, b1 = (P.space >> 16) & 255;
    const r2 = P.space2 & 255, g2 = (P.space2 >> 8) & 255, b2 = (P.space2 >> 16) & 255;
    const band = Math.min(1, Math.max(0, 1 - Math.abs(f - 0.2) * 3));
    const r = r1 + (r2 - r1) * band, g = g1 + (g2 - g1) * band, b = b1 + (b2 - b1) * band;
    const step = ((y >> 2) & 1) ? 0.97 : 1;
    const c = (255 << 24) | ((b * step) << 16) | ((g * step) << 8) | (r * step);
    for (let x = 0; x < W; x++) pixels[y * W + x] = c;
  }
  for (let i = 0; i < 140; i++) {
    const x = (rnd() * W) | 0, y = (rnd() * H) | 0;
    pixels[y * W + x] = rnd() < 0.2 ? 0xffffe0a0 : 0xffffffff;
  }
  return { w: W, h: H, pixels };
}
