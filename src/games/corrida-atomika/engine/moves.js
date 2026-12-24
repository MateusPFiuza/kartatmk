// As manobras que dão graça à corrida, todas com um dedo: derrapagem com turbo, salto com manobra, vácuo,
// passar raspando e medidor de luz. O poder de cada piloto fica em powers.js. Sem DOM e sem alocação: roda dentro de stepRace.
import { curvAt, halfAt, FLY_H } from './track.js';
import { emit } from './race.js';
import { addCombo } from './powers.js';

export const DRIFT_LEVELS = Object.freeze([0.55, 1.25, 2.2]);         // carga (s) para as faíscas azul, laranja e rosa
export const DRIFT_BOOST = Object.freeze([0, 0.55, 0.95, 1.5]);       // turbo (s) ao soltar em cada nível
const LOCK_SECONDS = 0.16;   // arraste no fim por este tempo começa a derrapar
const GRAVITY = 270, AIR_Z = 9;
// vácuo: atrás de alguém o kart ganha velocidade na hora; com o vácuo cheio, sair para o lado (ou encostar) solta um estilingue
const SLIP_NEAR = 14, SLIP_FAR = 200, SLIP_SIDE = 17, SLIP_SECONDS = 0.9;
export const SLIP_SPEED = 0.13;
const SLIP_AFTER = 5;   // na largada, todos juntos, o vácuo não conta
// direção no toque: o kart vai para onde o dedo vai e para quando ele para
export const AIM = Object.freeze({ GAIN: 1.35, STIFF: 11, SPEED: 1.6, DRIFT_PUSH: 12, DRIFT_CURVE: 2.6e-4 });
export const LIGHT_GAIN = Object.freeze({ light: 0.05, drift: 0.035, trick: 0.07, slip: 0.05, nearmiss: 0.08, hit: -0.1 });

export const inAir = (k) => k.z > AIR_Z && !k.fly;   // no voo com asas todos estão na mesma altura: batidas e itens valem

export function addLight(race, k, v) {
  if (k.powerT > 0 && v > 0) return;
  const before = k.light;
  k.light = Math.max(0, Math.min(1, before + v));
  if (before < 1 && k.light >= 1) emit(race, 'powerready', k.i);
}

export function giveBoost(k, seconds) {
  if (k.boostT < seconds) k.boostT = seconds;
  if (k.v < k.st.maxSpeed * 0.95) k.v = Math.min(k.st.maxSpeed * 0.95, k.v + 35);
}

export function react(k, emote, seconds = 1.1) { if (k.emoteT <= 0.2) { k.emote = emote; k.emoteT = seconds; } }

// ---------- direção no toque ----------
/** `move`: quanto o dedo andou neste passo (px de 1/180 da tela). Guarda em k.aimV a velocidade lateral pedida. */
export function steerByAim(race, k, move, dt) {
  const lim = halfAt(race.track, k.d) + 1;
  if (k.stunT > 0) k.aimX = k.x;
  k.aimX = Math.max(-lim, Math.min(lim, k.aimX + move * AIM.GAIN));
  const L = k.st.lateral * AIM.SPEED * (inAir(k) ? 0.8 : k.water ? 0.85 : 1);
  k.aimV = Math.max(-L, Math.min(L, (k.aimX - k.x) * AIM.STIFF));
  const look = Math.max(-1, Math.min(1, k.aimV / (k.st.lateral * 0.7)));
  k.steer += (look - k.steer) * Math.min(1, dt * 14);
}
/** Derrapagem no toque: começa ao arrastar para dentro de uma curva e nunca puxa o kart. Solta ao tirar o dedo ou no fim da curva. */
export function driftByAim(race, k, move, touching, dt) {
  const c1 = curvAt(race.track, k.d + 20), c2 = curvAt(race.track, k.d + 110), c = k.driftDir || Math.abs(c1) > AIM.DRIFT_CURVE ? c1 : c2;   // puxar um pouco antes da curva também vale
  const sign = Math.abs(c) > AIM.DRIFT_CURVE ? (c > 0 ? 1 : -1) : 0;
  k.pushX = Math.max(-40, Math.min(40, k.pushX * Math.max(0, 1 - 1.3 * dt) + move));
  if (k.driftDir) {
    k.straightT = sign === k.driftDir ? 0 : k.straightT + dt;
    const out = !touching || k.pushX * k.driftDir < -16 || k.straightT > 0.55;
    updateDrift(race, k, dt, k.steer, !out, out ? 0 : k.driftDir);
    if (!k.driftDir) k.pushX = 0;
    return;
  }
  k.straightT = 0;
  updateDrift(race, k, dt, k.steer, touching, touching && sign && k.pushX * sign > AIM.DRIFT_PUSH ? sign : 0);
}

// ---------- derrapagem ----------
/** `held`: o dedo continua na tela; `want`: pedido direto da CPU ou do piloto automático (-1, 0, 1). */
export function updateDrift(race, k, dt, steer, held, want) {
  if (k.driftDir) {
    const lost = k.stunT > 0 || k.offTrack;
    if (lost) { stopDrift(k); return; }
    const release = want === null ? !held || steer * k.driftDir < -0.6 : want !== k.driftDir;
    if (release) {
      const lv = k.driftLevel;
      stopDrift(k);
      if (lv > 0) { giveBoost(k, DRIFT_BOOST[lv]); addLight(race, k, LIGHT_GAIN.drift * lv); emit(race, 'driftboost', k.i, k.d, lv); addCombo(race, k); }
      return;
    }
    const c = curvAt(race.track, k.d) * k.driftDir;
    k.driftT += dt * (c > 2.2e-4 ? 1 : 0.45);   // na curva certa carrega rápido; na reta, devagar
    let lv = 0;
    for (const s of DRIFT_LEVELS) if (k.driftT >= s) lv++;
    if (lv > k.driftLevel) { k.driftLevel = lv; emit(race, 'driftlevel', k.i, k.d, lv); }
    return;
  }
  const ok = k.stunT <= 0 && !k.offTrack && k.z <= 0 && k.v > k.st.maxSpeed * 0.5 && !k.finished;
  let dir = 0;
  if (want !== null) dir = want;
  else if (held && Math.abs(steer) >= 0.92) { k.lockT += dt; if (k.lockT >= LOCK_SECONDS) dir = steer > 0 ? 1 : -1; } else k.lockT = 0;
  if (ok && dir) { k.driftDir = dir; k.driftT = 0.001; k.driftLevel = 0; k.lockT = 0; k.vz = 46; k.z = 0.1; emit(race, 'drift', k.i, k.d, dir); }
}
function stopDrift(k) { k.driftDir = 0; k.driftT = 0; k.driftLevel = 0; k.lockT = 0; }

/** Velocidade lateral pedida pela direção. Derrapando, o kart puxa para dentro e o dedo abre ou fecha a curva. */
export function lateralSpeed(race, k, steer) {
  const L = k.st.lateral;
  if (!k.driftDir) return steer * L * (inAir(k) ? 0.6 : 1);
  let f = 0.14 + 0.4 * Math.max(-1, Math.min(1, steer * k.driftDir));
  // ajuda opcional da fase: perto da borda de dentro a derrapagem abre sozinha
  const help = race.physics.driftEdgeHelp || 0;
  if (help && k.isPlayer) {
    const near = k.x * k.driftDir / halfAt(race.track, k.d);
    if (near > 0.62) f *= 1 - help * Math.min(1, (near - 0.62) / 0.25);
  }
  return k.driftDir * L * f;
}
/** Direção que produz a velocidade lateral `v` durante a derrapagem (usada pela CPU). */
export const steerForDrift = (k, v) => Math.max(-1, Math.min(1, (v * k.driftDir / k.st.lateral - 0.14) / 0.4)) * k.driftDir;

// ---------- salto ----------
export function updateAir(race, k, dt) {
  if (k.trickT > 0) k.trickT -= dt;
  const zn = k.zone;
  if (zn && zn.type === 'air' && !k.finished) {   // trecho aéreo: asas abertas, altura constante, aros de luz
    if (!k.fly) { k.fly = true; k.flyT = 0; k.vz = 0; if (k.driftDir) stopDrift(k); emit(race, 'takeoff', k.i, k.d, k.x); }
    k.flyT += dt; k.air = true; k.tricked = true; k.vz = 0;
    k.z += (FLY_H + Math.sin(race.t * 2.3 + k.i) * 2 - k.z) * Math.min(1, dt * 4);
    for (const r of race.track.rings) if (k.d >= r.d && k.d - k.v * dt < r.d && Math.abs(k.x - r.x) < r.r - 3) {
      giveBoost(k, 0.75); addLight(race, k, LIGHT_GAIN.trick); emit(race, 'hoop', k.i, r.d, r.x); addCombo(race, k);
    }
    return;
  }
  if (k.fly) { k.fly = false; k.flyT = 0; k.tricked = false; k.vz = 26; }   // fim do voo: cai e ainda dá tempo de uma manobra
  if (k.z <= 0) {
    if (k.finished || k.stunT > 0 || k.v < 90) return;
    for (const r of race.track.ramps) {
      const end = r.d + r.len;
      if (k.d >= end && k.d - k.v * dt < end + 1 && Math.abs(k.x - r.x) < r.w / 2 + 4) {
        k.vz = (r.wave ? 84 : 112) + 34 * Math.min(1.4, k.v / k.st.maxSpeed); k.z = 0.1; k.air = true; k.tricked = false;
        if (k.driftDir) stopDrift(k);
        emit(race, 'jump', k.i, k.d, k.x);
        k.ai.trick = !k.isPlayer && race.rng.next() < (race.skill.trickSkill ?? 0.5);
        break;
      }
    }
    return;
  }
  k.z += k.vz * dt; k.vz -= GRAVITY * dt;
  if (k.ai.trick && k.vz < 40) { k.ai.trick = false; doTrick(race, k); }
  if (k.z > 0) return;
  k.z = 0; k.vz = 0;
  if (!k.air) return;
  k.air = false; k.landT = 0.22;
  const good = k.tricked && k.stunT <= 0;
  if (good) { giveBoost(k, 0.85); addLight(race, k, LIGHT_GAIN.trick); }
  k.trickT = 0; k.tricked = false;
  emit(race, 'land', k.i, k.d, good ? 1 : 0);
}
export function doTrick(race, k) {
  if (!k.air || k.tricked || k.stunT > 0) return false;
  k.tricked = true; k.trickT = k.trickMax = 0.5;
  emit(race, 'trick', k.i, k.d, k.x); addCombo(race, k);
  return true;
}

// ---------- vácuo ----------
export function updateSlip(race, k, dt) {
  if (k.slipCd > 0) k.slipCd -= dt;
  let lead = -1, near = SLIP_FAR, side = false;
  if (k.stunT <= 0 && !k.finished && !inAir(k) && !(k.slipCd > 0) && race.t > SLIP_AFTER) {
    for (const o of race.karts) {
      const dd = o.d - k.d; if (o === k || dd < 0 || dd > near || o.v < 60 || o.finished) continue;
      const dx = Math.abs(o.x - k.x);
      if (dd > SLIP_NEAR && dx < SLIP_SIDE) { near = dd; lead = o.i; } else if (dd < 90 && dx < 40) side = true;
    }
  }
  k.slipOn = lead;
  if (lead >= 0) {
    const was = k.slipT;
    k.slipT = Math.min(1, k.slipT + dt / SLIP_SECONDS);
    k.slip = Math.min(1, k.slip + dt * 2.4);
    if (was < 0.3 && k.slipT >= 0.3) emit(race, 'slipin', k.i, k.d, lead);
    return;
  }
  if (k.slipT >= 1 && side) { k.slipCd = 1.6; giveBoost(k, 0.8); addLight(race, k, LIGHT_GAIN.slip); emit(race, 'slip', k.i, k.d, k.x); addCombo(race, k); k.slipT = 0; }
  k.slipT = Math.max(0, k.slipT - dt * 1.4);
  k.slip = Math.max(0, k.slip - dt * 2);
}

// ---------- luzes e quase batidas ----------
export function updateLights(race, k, dt) {
  if (k.finished) return;
  if (!k.isPlayer) { addLight(race, k, dt * (race.skill.lightRate ?? 0.03)); return; }   // as luzes da pista são do jogador
  const reach = k.powerT > 0 ? 22 : 13;
  for (const l of race.track.lights) {
    if (l.taken > 0 || Math.abs(l.d - k.d) > 9 || Math.abs(l.x - k.x) > reach) continue;
    if (l.z ? Math.abs(l.z - k.z) > 26 : k.z > 22) continue;
    l.taken = 1; addLight(race, k, LIGHT_GAIN.light);
    emit(race, 'light', k.i, l.d, l.x);
  }
}
export function nearMiss(race, k, a, step) {
  if (k.d < a.d || k.d - step >= a.d || k.stunT > 0 || k.invulnT > 0 || inAir(k)) return;
  if (Math.abs(k.x - a.x) < a.r + 17) { addLight(race, k, LIGHT_GAIN.nearmiss); emit(race, 'nearmiss', k.i, a.d, a.x); addCombo(race, k); }
}
