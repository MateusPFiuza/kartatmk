// Race simulation: fixed-step, allocation-free in the hot loop (karts, projectiles, traps and events are preallocated pools).
// No DOM, no timers: the UI calls stepRace(race, dt, input) at 60 Hz; the balance test calls it headless.
import { deriveStats } from './stats.js';
import { curvAt, halfAt, zoneAt } from './track.js';
import { rankKarts } from './scoring.js';
import { rollItem, luckyPosition, ITEM_IDS, ITEM_TIER } from './items.js';
import { aiControl, aiUseItem, AUTO_ITEM_SKILL } from './ai.js';
import { steerByAim, driftByAim, SLIP_SPEED, updateDrift, lateralSpeed, updateAir, updateSlip, updateLights, nearMiss, doTrick, inAir, addLight, react, LIGHT_GAIN } from './moves.js';
import { usePower, updatePower, updateFields, updateMagnet, updateNova, addCombo, updateCombo, powerOf, makeFields } from './powers.js';

export const COUNTDOWN = 0, RUNNING = 1, DONE = 2;
export const MAX_PROJECTILES = 16, MAX_TRAPS = 16, MAX_EVENTS = 64;
const KART_LEN = 15, KART_WIDTH = 19;
const LAST_STRETCH = 0.8;   // fração da pista em que começa a reta final
// optional physics knobs (phases.json "physics"); these defaults keep older data files working
const num = (v, def) => (typeof v === 'number' ? v : def);

export function createRace({ phase, track, roster, playerIndex = -1, physics, cpuSkill, itemsCfg, rng, startDelay = 3 }) {
  const karts = roster.map((ch, i) => {
    const row = Math.floor(i / 2);
    return {
      i, charId: ch.id, char: ch, isPlayer: i === playerIndex,
      st: deriveStats(ch.stats, physics),
      d: -18 - row * 24, x: (i % 2 ? 0.32 : -0.32) * phase.width / 2,
      v: 0, steer: 0, latV: 0, bumpV: 0,
      item: null, boostT: 0, shieldT: 0, stunT: 0, pulseT: 0, invulnT: 0, spin: 0,
      z: 0, vz: 0, landT: 0, trickT: 0, trickMax: 0.5, tricked: false,          // salto e manobra
      driftDir: 0, driftT: 0, driftLevel: 0, lockT: 0,                          // derrapagem
      aiming: false, aimX: (i % 2 ? 0.32 : -0.32) * phase.width / 2, aimV: 0, pushX: 0, straightT: 0,   // direção no toque
      zone: null, water: false, fly: false, flyT: 0, itemTier: 0,               // trechos especiais e força do item
      slipT: 0, slipCd: 0, slip: 0, slipOn: -1, air: false, light: 0, emote: '', emoteT: 0,              // vácuo, medidor de luz (0..1), reação
      powerT: 0, powerMax: 1, powerN: 0, safeT: 0, magnetT: 0, magnetOn: -1, novaT: 0, combo: 0, comboT: 0,   // poder, itens especiais, combo
      offTrack: false, inDust: false, finished: false, finishTime: 0, pos: i + 1,
      startTapped: false, startTries: 0,
      ai: { lane: 0, laneT: 0, steer: 0, itemT: 0, rubber: 1, drift: 0, curve: 0, trick: false, powerT: 0 },
    };
  });
  const projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({ active: false, owner: -1, d: 0, x: 0, v: 0, t: 0, target: -1 }));
  const traps = Array.from({ length: MAX_TRAPS }, () => ({ active: false, owner: -1, d: 0, x: 0, t: 0 }));
  const events = Array.from({ length: MAX_EVENTS }, () => ({ type: '', k: -1, d: 0, x: 0 }));
  return {
    phase, track, physics, skill: cpuSkill, itemsCfg, rng, karts, playerIndex,
    projectiles, traps, fields: makeFields(), events, eventCount: 0,
    lastStretch: false,
    playerAutoItem: false,   // accessibility option: the game uses the player's item at a sensible moment
    order: new Int8Array(karts.length),
    state: COUNTDOWN, countdown: startDelay, t: 0, finishedCount: 0,
    playerPos: playerIndex >= 0 ? playerIndex + 1 : 0,   // last known player position (for 'posgain' / 'poslost')
    timeLimit: track.length / physics.baseSpeed * 3 + 30,
  };
}

/**
 * Events for sound, effects and HUD (read race.events[0..eventCount), then set eventCount = 0). Besides the older ones:
 * 'boostend' (k) when a boost runs out; 'posgain' / 'poslost' (k = player, d = new position, x = old position).
 */
export function emit(race, type, k, d = 0, x = 0) {
  if (race.eventCount >= MAX_EVENTS) return;
  const e = race.events[race.eventCount++];
  e.type = type; e.k = k; e.d = d; e.x = x;
}

/**
 * Player tap around GO. A tap in the last startWindowSeconds of the countdown, or up to startLateSeconds after GO,
 * earns the start boost. A tap outside the window spends one of startTries chances (no other penalty), so a
 * beginner who taps too early still gets another go, but tapping nonstop does not work.
 */
export function tapStart(race, k) {
  const kart = race.karts[k];
  if (!kart || kart.startTapped || race.state === DONE) return false;
  const P = race.physics;
  const miss = () => { if (++kart.startTries >= num(P.startTries, 1)) kart.startTapped = true; return false; };
  if (race.state === RUNNING) {
    if (race.t > num(P.startLateSeconds, 0)) { kart.startTapped = true; return false; }
    kart.startTapped = true;
    giveStartBoost(race, kart);
    return true;
  }
  if (race.countdown <= P.startWindowSeconds) { kart.startTapped = true; kart.boostT = -1; return true; } // applied at GO
  return miss();
}

function giveStartBoost(race, k) {
  k.boostT = race.physics.startBoostSeconds;
  if (k.v < k.st.maxSpeed * 0.5) k.v = k.st.maxSpeed * 0.5;
  emit(race, 'startboost', k.i);
}

/**
 * input (player kart, ignored when playerIndex < 0): { steer: -1..1, useItem, usePower, held, drift, aim, move }.
 * aim = true: touch steering. The kart goes where the finger goes: move = finger travel since the last step, held = finger down.
 * held = the finger is still down (keeps a drift alive; without it, any steering counts as held).
 * drift = -1, 0 or 1 asks for a drift directly (autopilot and simulated players); leave it out for a person.
 */
export function stepRace(race, dt, input) {
  if (race.state === DONE) return;
  const { karts } = race;
  if (race.state === COUNTDOWN) {
    const before = race.countdown;
    race.countdown -= dt;
    if (Math.ceil(before) !== Math.ceil(race.countdown) && race.countdown > 0) emit(race, 'count', -1, Math.ceil(race.countdown));
    if (race.countdown <= 0) {
      race.state = RUNNING;
      emit(race, 'go', -1);
      for (const k of karts) {
        const cpuBoost = !k.isPlayer && race.rng.next() < race.skill.startBoostChance;
        if (k.boostT === -1 || cpuBoost) giveStartBoost(race, k);
        else k.boostT = 0;
      }
    }
    return;
  }
  race.t += dt;
  updateWorld(race, dt);
  for (let i = 0; i < karts.length; i++) {
    const k = karts[i];
    if (k.isPlayer && !k.finished) {
      k.aiming = !!input?.aim;
      if (k.aiming) steerByAim(race, k, input.move || 0, dt); else { k.steer = input ? input.steer : 0; k.aimX = k.x; }
      if (input && input.useItem && !doTrick(race, k)) { if (k.item) useItem(race, k); else usePower(race, k); }
      else if (race.playerAutoItem && k.item) aiUseItem(race, k, dt, AUTO_ITEM_SKILL);
      if (input && input.usePower) usePower(race, k);
      if (k.aiming) driftByAim(race, k, input.move || 0, !!input.held, dt);
      else updateDrift(race, k, dt, k.steer, input ? input.held ?? Math.abs(k.steer) > 0.1 : false, input?.drift ?? null);
    } else {
      aiControl(race, k, dt);
      if (!k.finished) {
        aiUseItem(race, k, dt);
        if (k.light >= 1 && (k.ai.powerT += dt) > 1.5) { k.ai.powerT = 0; usePower(race, k); }
      }
      updateDrift(race, k, dt, k.steer, true, k.finished ? 0 : k.ai.drift);
    }
    moveKart(race, k, dt);
    updatePower(race, k, dt); updateMagnet(race, k, dt); updateNova(race, k, dt); updateCombo(race, k, dt);
  }
  collideKarts(race);
  updateProjectiles(race, dt);
  updateTraps(race, dt);
  updateFields(race, dt);
  rankKarts(karts, race.order);
  if (race.playerIndex >= 0) {
    const pos = karts[race.playerIndex].pos;
    const me = karts[race.playerIndex];
    if (!race.lastStretch && me.d > race.track.length * LAST_STRETCH) { race.lastStretch = true; emit(race, 'lastlap', me.i); }
    if (pos !== race.playerPos) { emit(race, pos > race.playerPos ? 'poslost' : 'posgain', race.playerIndex, pos, race.playerPos);
      // o rival da ultrapassagem reage: suor se ficou para trás, música se passou
      const rival = karts[race.order[pos > race.playerPos ? pos - 2 : pos]];
      if (race.t > 3 && rival && Math.abs(rival.d - me.d) < 200) react(rival, pos > race.playerPos ? (rival.i & 1 ? 'musica' : 'feliz') : 'suor');
      race.playerPos = pos;
    }
  }
  updateRubberBand(race);
  if (race.finishedCount >= karts.length) { race.state = DONE; emit(race, 'done', -1); }
  else if (race.t > race.timeLimit) finishByEstimate(race);
}

function updateWorld(race, dt) {
  const t = race.t;
  for (const a of race.track.asteroids) { if (a.goneT > 0) a.goneT -= dt; a.x = a.x0 + a.amp * Math.sin(t * a.speed + a.phase); }
  for (const b of race.track.boxes) if (b.respawn > 0) b.respawn -= dt;
}

function moveKart(race, k, dt) {
  const P = race.physics, tr = race.track, st = k.st;
  let maxV = st.maxSpeed;
  if (k.finished) maxV *= 0.55;
  if (k.boostT > 0) {
    maxV *= 1 + race.itemsCfg.items.turbo.speedBonus * (powerOf(k) === 'rocket' ? 1.2 : 1);
    k.boostT -= dt;
    if (k.boostT <= 0) emit(race, 'boostend', k.i);   // turbo, pad or start boost ran out
  }
  if (k.pulseT > 0) { maxV *= 1 - race.itemsCfg.items.pulse.speedPenalty; k.pulseT -= dt; }
  if (k.shieldT > 0) { k.shieldT -= dt; if (k.shieldT <= 0) emit(race, 'shieldoff', k.i); }
  if (k.invulnT > 0) k.invulnT -= dt;
  if (k.powerT > 0) k.powerT -= dt;
  if (k.emoteT > 0) k.emoteT -= dt;
  const zn = k.zone = zoneAt(tr, k.d), wet = !!zn && zn.type === 'water' && k.z <= 0 && !k.finished;
  if (wet !== k.water) { k.water = wet; if (wet) emit(race, 'splash', k.i, k.d, k.x); }
  const air = inAir(k), wind = powerOf(k) === 'tornado', free = air || wind || k.fly || wet;   // no ar ou com o poder do vento, curva e terreno não seguram

  // grip limit: on a curve no kart can go faster than its lateral grip allows (depends on Control, not on Speed).
  // A turbo raises the limit a little, so using it in a curve is still felt (and the stronger drift is the price).
  const cAbs = Math.abs(curvAt(tr, k.d + k.v * 0.25));
  if (cAbs > 1e-6 && !free) {
    let vGrip = Math.sqrt(P.gripFactor * st.lateral / cAbs);
    if (k.driftDir) vGrip *= num(P.driftGrip, 1.05);
    if (k.boostT > 0) vGrip *= 1 + race.itemsCfg.items.turbo.speedBonus * num(P.turboGripShare, 0);
    if (vGrip < maxV) maxV = vGrip;
  }
  // CPU difficulty and rubber banding apply after the grip limit, so they also count on curves
  if (!k.isPlayer) maxV *= race.skill.speedFactor * k.ai.rubber;
  if (k.slip > 0) maxV *= 1 + SLIP_SPEED * k.slip;   // vácuo: vale também na curva
  const half = halfAt(tr, k.d);
  k.offTrack = !air && !k.fly && Math.abs(k.x) > half + 3;
  if (k.offTrack && !wind) maxV *= 1 - (1 - P.offTrackFactor) * st.roughTake;
  k.inDust = false;
  if (!free) for (const z of tr.dust) {
    if (k.d >= z.d && k.d <= z.d + z.len && Math.abs(k.x - z.x) < z.w / 2 + 4) { k.inDust = true; maxV *= 1 - (1 - num(P.dustFactor, 0.65)) * st.roughTake; break; }
  }
  if (!air) for (const b of tr.boosts) {
    if (k.d >= b.d && k.d <= b.d + b.len && Math.abs(k.x - b.x) < b.w / 2 + 3) {
      if (k.boostT < P.boostPadSeconds * 0.5) emit(race, 'pad', k.i);
      if (k.boostT < P.boostPadSeconds) k.boostT = P.boostPadSeconds;
    }
  }

  if (k.stunT > 0) {
    k.stunT -= dt;
    k.spin += dt * 14;
    k.v = Math.max(0, k.v - 120 * dt);
  } else {
    k.spin = 0;
    // acceleration fades near top speed, so Acceleration matters on every curve exit, not only at the start
    // turbo pushes hard (no falloff) so the +35% arrives right away
    const a = k.boostT > 0 ? st.accel * 4 : k.slip > 0.2 ? st.accel * 1.6 : st.accel * (1 - P.accelFalloff * (k.v / st.maxSpeed));
    if (k.v < maxV) k.v = Math.min(maxV, k.v + a * dt);
    else k.v = Math.max(maxV, k.v - Math.max(90, (k.v - maxV) * 3) * dt);
  }

  // lateral: steering against centrifugal drift on curves (scales with v^2, so fast karts need more control).
  // playerDriftAssist (0..1) softens the drift for the human only, as a learning aid on the easy track.
  const steer = k.stunT > 0 ? 0 : k.steer;
  const cHere = curvAt(tr, k.d);
  let drift = cHere * k.v * k.v * P.centrifugal;
  if (k.isPlayer) drift *= 1 - num(P.playerDriftAssist, 0);
  if (air || k.fly) drift = 0;
  k.x += ((k.aiming ? (k.stunT > 0 ? 0 : k.aimV) : lateralSpeed(race, k, steer) - drift) + k.bumpV) * dt;
  k.bumpV *= Math.max(0, 1 - 8 * dt);
  const lim = half + P.shoulder;
  if (k.x > lim) k.x = lim; else if (k.x < -lim) k.x = -lim;

  // racing line: progress is measured on the centerline, and the inside of a curve is a shorter path
  // (path length per unit of centerline = 1 - curvature * x). Cutting the inside really pays off.
  let pathRatio = 1 - cHere * k.x * num(P.insideLine, 0);
  if (pathRatio < 0.9) pathRatio = 0.9; else if (pathRatio > 1.1) pathRatio = 1.1;
  const step = k.v * dt / pathRatio;
  k.d += step;
  updateAir(race, k, dt);
  updateSlip(race, k, dt);
  updateLights(race, k, dt);
  if (!k.finished && k.d >= tr.length) {
    k.finished = true;
    k.finishTime = race.t - (k.d - tr.length) / Math.max(1, k.v);
    race.finishedCount++;
    emit(race, 'finish', k.i);
  }

  // item boxes
  if (air) return;
  for (const b of tr.boxes) {
    if (b.respawn > 0) continue;
    if (Math.abs(k.d - b.d) < 8 && Math.abs(k.x - b.x) < 11) {
      b.respawn = race.itemsCfg.boxRespawnSeconds;
      if (!k.item && !k.finished) {
        const lead = race.karts[race.order[0]];
        k.item = rollItem(luckyPosition(k.pos, lead ? lead.d - k.d : 0, race.itemsCfg, race.karts.length), race.itemsCfg, race.rng);
        k.itemTier = ITEM_TIER[k.item];
        k.ai.itemT = 0;
        emit(race, 'pickup', k.i, b.d, b.x);
      } else emit(race, 'boxbreak', k.i, b.d, b.x);
    }
  }
  // asteroids: the hitbox is a bit smaller than the drawing (hazardForgive px), so near misses feel fair
  const hf = num(P.hazardForgive, 0);
  for (const a of tr.asteroids) {
    if (a.goneT > 0) continue;
    if (Math.abs(k.d - a.d) < a.r + 5 - hf && Math.abs(k.x - a.x) < a.r + 6 - hf) hitKart(race, k, null, 'asteroid');
    else nearMiss(race, k, a, step);
  }
}

export function hitKart(race, k, stunSeconds, cause) {
  if (k.invulnT > 0 || k.finished) return false;
  if (k.shieldT > 0) { k.shieldT = 0; k.invulnT = 0.4; emit(race, 'shieldblock', k.i); return false; }
  addLight(race, k, LIGHT_GAIN.hit);
  react(k, 'susto');
  k.v *= k.st.retain;
  k.stunT = stunSeconds ?? k.st.stunSeconds;
  k.boostT = 0;
  k.invulnT = k.stunT + race.physics.hitInvulnSeconds;
  emit(race, 'hit', k.i, 0, cause === 'power' ? 4 : cause === 'comet' ? 1 : cause === 'blackhole' ? 2 : cause === 'asteroid' ? 3 : 0);
  return true;
}

export function useItem(race, k) {
  const id = k.item;
  if (!id || k.stunT > 0 || k.finished) return false;
  const I = race.itemsCfg.items;
  k.item = null;
  if (id === 'turbo') { k.boostT = Math.max(k.boostT, I.turbo.durationSeconds); k.v = Math.max(k.v, k.st.maxSpeed * 1.15); }
  else if (id === 'shield') k.shieldT = I.shield.durationSeconds;
  else if (id === 'comet') {
    const p = freeSlot(race.projectiles);
    if (p) { p.active = true; p.owner = k.i; p.d = k.d + 14; p.x = k.x; p.v = k.v + I.comet.speed; p.t = I.comet.lifetimeSeconds; p.target = -1; }
  } else if (id === 'triple') {
    for (let i = -1; i <= 1; i++) {
      const p = freeSlot(race.projectiles);
      if (p) { p.active = true; p.owner = k.i; p.d = k.d + 14 + (i ? 0 : 8); p.x = k.x + i * 15; p.v = k.v + I.comet.speed; p.t = I.comet.lifetimeSeconds; p.target = -1; }
    }
  } else if (id === 'magnet') { k.magnetT = I.magnet.durationSeconds; k.boostT = Math.max(k.boostT, 0.7); }
  else if (id === 'nova') { k.novaT = I.nova.durationSeconds; k.v = Math.max(k.v, k.st.maxSpeed); }
  else if (id === 'blackhole') {
    const tp = freeSlot(race.traps);
    if (tp) { tp.active = true; tp.owner = k.i; tp.d = k.d - I.blackhole.dropDistance; tp.x = k.x; tp.t = I.blackhole.lifetimeSeconds; }
  } else if (id === 'pulse') {
    for (const o of race.karts) {
      if (o === k || o.d <= k.d || o.finished) continue;
      if (o.shieldT > 0) { o.shieldT = 0; emit(race, 'shieldblock', o.i); continue; }
      o.pulseT = I.pulse.durationSeconds;
      emit(race, 'pulsed', o.i);
    }
  }
  emit(race, 'use', k.i, 0, ITEM_IDS.indexOf(id));
  return true;
}

function freeSlot(pool) {
  for (let i = 0; i < pool.length; i++) if (!pool[i].active) return pool[i];
  return null;
}

/** Quem está com um poder ativo empurra os outros com mais força; o gigante quase não é empurrado. */
const push = (by, on) => (by.powerT > 0 ? 1.6 : 1) * (on.powerT > 0 && on.char.power?.effect === 'giant' ? 0.25 : 1);

function collideKarts(race) {
  const ks = race.karts, P = race.physics;
  for (let a = 0; a < ks.length; a++) {
    for (let b = a + 1; b < ks.length; b++) {
      const A = ks[a], B = ks[b];
      if (inAir(A) || inAir(B)) continue;
      const dd = A.d - B.d, dx = A.x - B.x;
      if (dd > -KART_LEN && dd < KART_LEN && dx > -KART_WIDTH && dx < KART_WIDTH) {
        const s = dx >= 0 ? 1 : -1;
        const overlap = (KART_WIDTH - Math.abs(dx)) / 2;
        // the sturdier kart (higher Resistance -> lower bumpTake) moves less and keeps more speed
        const ta = A.st.bumpTake * push(B, A), tb = B.st.bumpTake * push(A, B), sum = ta + tb;
        A.x += s * overlap * 2 * ta / sum; B.x -= s * overlap * 2 * tb / sum;
        A.bumpV = s * P.bumpPush * ta; B.bumpV = -s * P.bumpPush * tb;
        const back = dd >= 0 ? B : A;
        if (!(back.powerT > 0)) back.v *= 1 - P.bumpSpeedLoss * back.st.bumpTake;
        if (A.isPlayer || B.isPlayer) emit(race, 'bump', A.isPlayer ? A.i : B.i);
      }
    }
  }
}

function updateProjectiles(race, dt) {
  const C = race.itemsCfg.items.comet;
  for (const p of race.projectiles) {
    if (!p.active) continue;
    p.t -= dt;
    if (p.t <= 0 || p.d > race.track.total - 10) { p.active = false; continue; }
    // light homing toward the nearest kart ahead within range
    let best = -1, bestDd = C.range;
    for (const o of race.karts) {
      if (o.i === p.owner || o.finished) continue;
      const dd = o.d - p.d;
      if (dd > -4 && dd < bestDd) { bestDd = dd; best = o.i; }
    }
    p.target = best;
    if (best >= 0) {
      const tx = race.karts[best].x;
      const m = C.homing * dt;
      p.x += Math.max(-m, Math.min(m, tx - p.x));
    }
    p.d += p.v * dt;
    for (const o of race.karts) {
      if (o.i === p.owner) continue;
      if (!inAir(o) && Math.abs(o.d - p.d) < 10 && Math.abs(o.x - p.x) < 10) {
        if (hitKart(race, o, C.stunSeconds, 'comet')) addCombo(race, race.karts[p.owner]);
        p.active = false;
        emit(race, 'cometHit', o.i, p.d, p.x);
        break;
      }
    }
  }
}

function updateTraps(race, dt) {
  const B = race.itemsCfg.items.blackhole;
  const life = B.lifetimeSeconds;
  for (const tp of race.traps) {
    if (!tp.active) continue;
    tp.t -= dt;
    if (tp.t <= 0) { tp.active = false; continue; }
    for (const o of race.karts) {
      if (o.i === tp.owner && life - tp.t < 1) continue;   // grace time for the one who dropped it
      if (inAir(o) || o.finished || (o.invulnT > 0 && o.shieldT <= 0)) continue;   // a kart still recovering drives over it harmlessly
      if (Math.abs(o.d - tp.d) < B.radius && Math.abs(o.x - tp.x) < B.radius + 5) {
        if (hitKart(race, o, null, 'blackhole') || o.shieldT === 0) { tp.active = false; emit(race, 'trapHit', o.i, tp.d, tp.x); break; }
      }
    }
  }
}

// Light rubber banding: CPUs speed up (up to rubberBehindMax) when far behind the reference and ease off (up to
// rubberAheadMax) when far ahead. Both default to rubberBandMax. Reference = player; in CPU-only races, the field average.
function updateRubberBand(race) {
  const P = race.physics;
  const behindMax = num(P.rubberBehindMax, P.rubberBandMax), aheadMax = num(P.rubberAheadMax, P.rubberBandMax);
  let ref;
  if (race.playerIndex >= 0) ref = race.karts[race.playerIndex].d;
  else { ref = 0; for (const k of race.karts) ref += k.d; ref /= race.karts.length; }
  for (const k of race.karts) {
    if (k.isPlayer) continue;
    const f = Math.max(-1, Math.min(1, (ref - k.d) / P.rubberBandRange));
    k.ai.rubber = 1 + f * (f > 0 ? behindMax : aheadMax);
  }
}

function finishByEstimate(race) {
  for (const k of race.karts) {
    if (k.finished) continue;
    k.finished = true;
    k.finishTime = race.t + (race.track.length - k.d) / Math.max(40, k.v || k.st.maxSpeed * 0.8);
    race.finishedCount++;
  }
  rankKarts(race.karts, race.order);
  race.state = DONE;
  emit(race, 'done', -1);
}

/** Ends the race now, estimating times for karts still running (used after the player finishes). */
export const forceFinish = finishByEstimate;

/** Final results in position order: [{charId, position, time, isPlayer}] */
export function raceResults(race) {
  rankKarts(race.karts, race.order);
  return Array.from(race.order, (i, n) => {
    const k = race.karts[i];
    return { charId: k.charId, position: n + 1, time: k.finishTime, isPlayer: k.isPlayer };
  });
}
