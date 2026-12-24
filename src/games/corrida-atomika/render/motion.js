// Animação: molas da suspensão, asas e boias, marcas de pneu, fumaça, rastro do vácuo, bandeiras e torcida que se mexem,
// confete e o que cai do céu em cada pista. Só desenho, sem regra de jogo. Listas fixas, sem alocar por quadro.
const MAX_SKIDS = 140, MAX_FLAKES = 90;
const STRIPES = ['#eab857', '#e66131', '#c92131', '#fff0e1'];
const rnd = (a, b) => a + Math.random() * (b - a);

export function createMotion({ ctx, project, blit, atlas, view, cam, isReduced }) {
  const springs = new Map();
  const skids = Array.from({ length: MAX_SKIDS }, () => ({ life: 0, d: 0, x: 0 }));
  const flakes = Array.from({ length: MAX_FLAKES }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, w: 2, h: 2, color: '#fff', ph: 0, confetti: false }));
  let skidN = 0, ambient = null, ambientT = 0;

  /** Mola vertical de cada kart: estica no turbo, afunda na batida e na aterrissagem, treme na largada. */
  function spring(k, dt) {
    let q = springs.get(k);
    if (!q) { q = { s: 0, v: 0, boost: false, stun: false, z: 0, item: null }; springs.set(k, q); }
    if (dt <= 0) return q.s;
    const boost = k.boostT > 0, stun = k.stunT > 0;
    if (boost && !q.boost) q.v += 1.7;
    if (stun && !q.stun) q.v -= 3;
    if (q.z > 4 && !(k.z > 0)) q.v -= 2.4;
    if (k.item && !q.item) q.v += 1.2;
    q.boost = boost; q.stun = stun; q.z = k.z || 0; q.item = k.item;
    q.v += (-q.s * 260 - q.v * 13) * dt; q.s += q.v * dt;
    if (q.s > 0.16) q.s = 0.16; else if (q.s < -0.16) q.s = -0.16;
    return isReduced() ? 0 : q.s;
  }

  /** Asas (voo) e flutuadores (água) atrás do kart. */
  function gearBehind(k, x, y, w, t, cl) {
    if (k.fly) {
      const open = Math.min(1, k.flyT / 0.22), beat = 1 + Math.sin(t * 7 + k.i) * 0.04 * open;
      if (open < 0.5) blit('asa_0', x, y - w * 0.12, w * 1.0, cl);
      else blit('asa_1', x - k.steer * w * 0.05, y - w * 0.2, w * (1.5 + 0.35 * open), cl, false, 1, beat);
    }
    if (k.water) blit('boia_kart', x, y + w * 0.05, w * 1.36, cl);
  }
  function gearFront(k, x, y0, w, t, cl) {
    if (!k.water || k.v < 50) return;
    const f = ((t * 11 + k.i) | 0) & 1, big = k.boostT > 0 || k.driftT > 0 ? 1.25 : 1;
    blit(f || big > 1 ? 'agua_1' : 'agua_0', x, y0 + w * 0.1, w * 1.5 * big, cl, !!f);
  }

  // ---------- marcas de pneu ----------
  function skid(k) { const q = skids[skidN++ % MAX_SKIDS]; q.life = 3.2; q.d = k.d - 5; q.x = k.x; }
  function drawSkids(dt) {
    ctx.fillStyle = 'rgba(18,20,18,0.26)';
    for (const q of skids) {
      if (q.life <= 0) continue;
      q.life -= dt;
      for (let i = -1; i <= 1; i += 2) {
        const p = project(q.d, q.x + i * 9); if (!p.ok) { if (i < 0) break; continue; }
        if (p.y > p.clip + 1) continue;
        const w = Math.max(1, Math.round(2.6 * p.s)), h = Math.max(1, Math.round(1.2 * p.s * p.s));
        ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y - h / 2), w, h);
      }
    }
  }
  /** Bolinha de fumaça em pixels: linhas de um círculo, sem borda suave, com o lado de baixo mais escuro. */
  function puff(x, y, r, color, age) {
    r = Math.max(1, Math.min(9, Math.round(r)));
    ctx.globalAlpha = Math.min(0.6, age * 0.8); ctx.fillStyle = color;
    x = Math.round(x); y = Math.round(y - r);
    for (let j = -r; j <= r; j++) { const w = Math.round(Math.sqrt(r * r - j * j + r * 0.6)); if (w > 0) ctx.fillRect(x - w, y + j, w * 2, 1); }
    ctx.globalAlpha = 1;
  }

  // ---------- vácuo ----------
  /** Rastro de ar de quem está à frente: mostra onde entrar e acende quando o jogador está dentro. */
  function wake(race, me, t) {
    if (!me.isPlayer || me.finished || me.stunT > 0) return;
    let o = me.slipOn >= 0 ? race.karts[me.slipOn] : null, on = !!o;
    if (!o) { let near = 210; for (const k of race.karts) { const dd = k.d - me.d; if (k !== me && dd > 30 && dd < near && k.v > 80 && Math.abs(k.x - me.x) < 60) { near = dd; o = k; } } }
    if (!o) return;
    const from = o.d - 12, to = on ? me.d + 6 : Math.max(me.d + 20, o.d - 150), n = 11, full = me.slipT >= 1;
    ctx.fillStyle = on ? (full ? '#eab857' : '#fff0e1') : '#fff0e1';
    ctx.globalAlpha = on ? 0.45 + 0.45 * me.slip : 0.22;
    for (let i = 0; i < n; i++) {
      const f = (i + (t * 5) % 1) / n, d = from + (to - from) * f, x = o.x + (on ? (me.x - o.x) * f : 0);
      for (let sd = -1; sd <= 1; sd += 2) {
        const p = project(d, x + sd * (8 + f * 7 + Math.sin(f * 9 - t * 9) * 1.5), 7 + f * 3 + (o.fly ? o.z : 0));
        if (!p.ok || p.y > p.clip) continue;
        const w = Math.max(1, Math.round((on ? 1.5 : 1.1) * p.s)), h = Math.max(1, Math.round((on ? 4.4 : 2.6) * p.s));
        ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y - h), w, h);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- cenário vivo ----------
  /** 'wave': bandeira que ondula em fatias. 'hop': torcida que pula. */
  function animated(k, p, t, seed, flip) {
    const f = atlas.frames[k.frame]; if (!f) return;
    const w = k.w * p.s;
    if (k.anim === 'hop') { blit(k.frame, p.x, p.y, w, p.clip, flip || (((t * 3 + seed) | 0) & 1) === 1 && !k.noflip, 1, 1 + Math.max(0, Math.sin(t * 9 + seed)) * 0.05); return; }
    const h = w * f.h / f.w, n = 8, y0 = Math.round(p.y - h);
    if (p.x + w < 0 || p.x - w > view.W || y0 > p.clip) return;
    const vis = Math.min(1, (p.clip - y0) / h);
    for (let i = 0; i < n; i++) {   // a ponta de cima balança mais que o pé do mastro
      const a = i / n, b = (i + 1) / n; if (a >= vis) break;
      const sway = Math.sin(t * 6 + seed + a * 3) * (1 - a) * (1 - a) * w * 0.13;
      ctx.drawImage(f.img, f.x, f.y + f.h * a, f.w, f.h / n, Math.round(p.x - w / 2 + sway), Math.round(y0 + h * a), Math.round(w), Math.ceil(h * (b - a)) + 1);
    }
  }

  // ---------- tela: pétalas, brasas, poeira de estrelas e confete ----------
  function spawn(c, confetti) {
    for (const q of flakes) if (!q.on) {
      q.on = true; q.confetti = confetti; q.color = c; q.ph = Math.random() * 6; q.w = confetti ? 3 : 2; q.h = confetti ? 5 : 2;
      q.x = rnd(0, view.W); q.y = confetti ? rnd(-60, -4) : rnd(0, view.H * 0.5); q.vx = rnd(-14, 14); q.vy = confetti ? rnd(80, 150) : rnd(18, 50);
      return;
    }
  }
  function screen(dt, t, focus) {
    if (isReduced()) return;
    const speed = focus ? focus.v / 210 : 0;
    if (ambient && dt > 0 && (ambientT += dt) > 0.22) { ambientT = 0; spawn(ambient[(Math.random() * ambient.length) | 0], false); }
    const cx = view.W / 2, cy = cam.hy;
    for (const q of flakes) {
      if (!q.on) continue;
      if (q.confetti) { q.y += q.vy * dt; q.x += (q.vx + Math.sin(t * 5 + q.ph) * 26) * dt; }
      else { const g = 1 + speed * 1.5; q.x += ((q.x - cx) * 0.9 * speed + q.vx) * dt; q.y += ((q.y - cy) * 0.9 * speed + q.vy * 0.4) * dt * g; }
      if (q.x < -6 || q.x > view.W + 6 || q.y > view.H + 6 || q.y < -70) { q.on = false; continue; }
      const turn = Math.abs(Math.sin(t * 6 + q.ph));
      ctx.fillStyle = q.color; ctx.fillRect(q.x | 0, q.y | 0, q.confetti ? Math.max(1, Math.round(q.w * turn)) : q.w, q.h);
    }
  }

  return {
    spring, gearBehind, gearFront, skid, drawSkids, puff, wake, animated, screen,
    confetti(n = 60) { if (!isReduced()) for (let i = 0; i < n; i++) spawn(STRIPES[i % 4], true); },
    reset(ph) { springs.clear(); for (const q of skids) q.life = 0; for (const q of flakes) q.on = false; ambient = ph.palette.ambient || null; },
  };
}
