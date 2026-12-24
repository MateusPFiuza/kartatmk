// CPU driver: follows a racing line with lateral variation, avoids hazards, seeks boxes/pads and uses items.
// Skill parameters come from phases.json "cpuSkills". Also used as the autopilot for the player in tests.
import { curvAt, halfAt } from './track.js';
import { useItem } from './race.js';
import { steerForDrift } from './moves.js';

/** Item timing used by the optional "item automático" for the human player. */
export const AUTO_ITEM_SKILL = Object.freeze({ itemUse: 1 });

export function aiControl(race, k, dt, S = race.skill) {
  const tr = race.track, rng = race.rng, ai = k.ai;
  if (k.stunT > 0) { ai.steer = 0; k.steer = 0; ai.drift = 0; return; }
  const half = halfAt(tr, k.d);

  ai.laneT -= dt;
  if (ai.laneT <= 0) { ai.lane = rng.range(-S.laneSpread, S.laneSpread); ai.laneT = rng.range(1.5, 3.5); }
  let target = ai.lane * half;

  // derrapagem: decide uma vez no começo de cada curva fechada e solta quando ela acaba
  const cd = curvAt(tr, k.d + 25 + k.v * 0.12), sign = Math.abs(cd) > 3.2e-4 ? (cd > 0 ? 1 : -1) : 0;
  if (sign !== ai.curve) { ai.curve = sign; ai.drift = sign && rng.next() < (S.driftSkill ?? 0) ? sign : 0; }
  if (ai.drift && k.x * ai.drift > half - 9) ai.drift = 0;

  // racing line: drift toward the inside of the upcoming curve
  const look = k.d + 40 + k.v * 0.4;
  const c = curvAt(tr, look);
  const cin = Math.max(-1, Math.min(1, c / 0.0008));
  target += cin * 0.45 * half * S.lineSkill;

  // seek: item box (when empty-handed) or boost pad
  if (!k.item && S.boxSeek > 0) {
    let bestDd = 140, bx = 0, found = false;
    for (const b of tr.boxes) {
      const dd = b.d - k.d;
      if (dd > 10 && dd < bestDd && b.respawn <= 0) { bestDd = dd; bx = b.x; found = true; }
    }
    if (found) target += (bx - target) * S.boxSeek;
  }
  for (const b of tr.boosts) {
    const dd = b.d - k.d;
    if (dd > 0 && dd < 160) { target += (b.x - target) * S.lineSkill * 0.8; break; }
  }

  // avoid hazards ahead
  const horizon = 60 + k.v * 0.6;
  for (const z of tr.dust) {
    const dd = z.d - k.d;
    if (dd > -z.len && dd < horizon && Math.abs(target - z.x) < z.w / 2 + 10) target = avoid(target, z.x, z.w / 2 + 12, half, S.hazardSkill);
  }
  // rampa à frente: vai para ela
  for (const r of tr.ramps) {
    const dd = r.d - k.d;
    if (dd > 0 && dd < 200 && r.w < half * 1.8) { target += (r.x - target) * (S.rampSeek ?? 0.5); break; }
  }
  for (const a of tr.asteroids) {
    if (a.goneT > 0) continue;
    const dd = a.d - k.d;
    if (dd > 0 && dd < horizon) {
      const tArrive = dd / Math.max(60, k.v);
      const ax = a.x0 + a.amp * Math.sin((race.t + tArrive) * a.speed + a.phase);
      if (Math.abs(target - ax) < a.r + 10) target = avoid(target, ax, a.r + 14, half, S.hazardSkill);
    }
  }
  for (const tp of race.traps) {
    if (!tp.active) continue;
    const dd = tp.d - k.d;
    if (dd > 0 && dd < horizon && Math.abs(target - tp.x) < 16) target = avoid(target, tp.x, 18, half, S.hazardSkill);
  }

  if (k.zone && k.zone.type === 'air') for (const r of tr.rings) {
    const dd = r.d - k.d;
    if (dd > 0 && dd < 300) { target += (r.x - target) * (0.35 + 0.6 * (S.rampSeek ?? 0.5)); break; }
  }
  if (target > half - 6) target = half - 6; else if (target < -half + 6) target = -half + 6;
  ai.tx = target;
  // anticipate centrifugal drift, then steer toward the target
  const drift = curvAt(tr, k.d + k.v * 0.15) * k.v * k.v * race.physics.centrifugal * (k.fly ? 0 : 1);
  const want = ((target - k.x) * S.steerGain + drift) / k.st.lateral;
  let s = want > 1 ? 1 : want < -1 ? -1 : want;
  if (k.driftDir) s = steerForDrift(k, want * k.st.lateral);
  ai.steer += (s - ai.steer) * Math.min(1, dt * S.reaction);
  k.steer = ai.steer;
}

function avoid(target, hx, clear, half, skill) {
  const right = hx + clear, left = hx - clear;
  const goRight = Math.abs(right - target) < Math.abs(left - target) ? right < half - 4 : left < -half + 4;
  const dest = goRight ? right : left;
  return target + (dest - target) * skill;
}

export function aiUseItem(race, k, dt, S = race.skill) {
  if (!k.item || k.stunT > 0) return;
  const ai = k.ai;
  ai.itemT += dt;
  if (ai.itemT < 0.6 / Math.max(0.2, S.itemUse)) return;
  let use = false;
  const id = k.item;
  if (id === 'turbo') use = !k.inDust && Math.abs(curvAt(race.track, k.d + 60)) < 0.0006;
  else if (id === 'pulse' || id === 'nova') use = true;
  else if (id === 'magnet') use = k.pos > 1 && k.stunT <= 0;
  else if (id === 'shield') use = ai.itemT > 4 || nearestBehind(race, k) < 50;
  else if (id === 'comet' || id === 'triple') {
    for (const o of race.karts) { const dd = o.d - k.d; if (o !== k && dd > 0 && dd < 180 && Math.abs(o.x - k.x) < 40) { use = true; break; } }
    if (ai.itemT > 6) use = true;
  } else if (id === 'blackhole') use = nearestBehind(race, k) < 70 || ai.itemT > 5;
  if (use && race.rng.next() < S.itemUse) useItem(race, k);
  else if (use) ai.itemT = 0;
}

function nearestBehind(race, k) {
  let best = 1e9;
  for (const o of race.karts) { const dd = k.d - o.d; if (o !== k && dd > 0 && dd < best) best = dd; }
  return best;
}
