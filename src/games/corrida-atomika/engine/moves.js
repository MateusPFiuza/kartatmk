// As manobras que dão graça à corrida, todas com um dedo: derrapagem com turbo, salto com manobra, vácuo,
// passar raspando, medidor de luz e o poder de cada piloto. Sem DOM e sem alocação: roda dentro de stepRace.
import { curvAt, halfAt } from './track.js';
import { emit } from './race.js';

export const DRIFT_LEVELS = Object.freeze([0.55, 1.25, 2.2]);         // carga (s) para as faíscas azul, laranja e rosa
export const DRIFT_BOOST = Object.freeze([0, 0.55, 0.95, 1.5]);       // turbo (s) ao soltar em cada nível
const LOCK_SECONDS = 0.16;   // arraste no fim por este tempo começa a derrapar
const GRAVITY = 270, AIR_Z = 9;
const SLIP_NEAR = 16, SLIP_FAR = 125, SLIP_SIDE = 13, SLIP_SECONDS = 1;
export const LIGHT_GAIN = Object.freeze({ light: 0.05, drift: 0.035, trick: 0.07, slip: 0.05, nearmiss: 0.08, hit: -0.1 });

export const inAir = (k) => k.z > AIR_Z;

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
      if (lv > 0) { giveBoost(k, DRIFT_BOOST[lv]); addLight(race, k, LIGHT_GAIN.drift * lv); emit(race, 'driftboost', k.i, k.d, lv); }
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
  if (k.z <= 0) {
    if (k.finished || k.stunT > 0 || k.v < 90) return;
    for (const r of race.track.ramps) {
      const end = r.d + r.len;
      if (k.d >= end && k.d - k.v * dt < end + 1 && Math.abs(k.x - r.x) < r.w / 2 + 4) {
        k.vz = 112 + 34 * Math.min(1.4, k.v / k.st.maxSpeed); k.z = 0.1; k.air = true; k.tricked = false;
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
  emit(race, 'trick', k.i, k.d, k.x);
  return true;
}

// ---------- vácuo ----------
export function updateSlip(race, k, dt) {
  if (k.slipCd > 0) k.slipCd -= dt;
  let on = false;
  if (k.stunT <= 0 && !k.finished && k.z <= 0 && k.boostT <= 0 && !(k.slipCd > 0)) {
    for (const o of race.karts) {
      const dd = o.d - k.d;
      if (dd > SLIP_NEAR && dd < SLIP_FAR && Math.abs(o.x - k.x) < SLIP_SIDE && o.v > 60) { on = true; break; }
    }
  }
  if (!on) { k.slipT = Math.max(0, k.slipT - dt * 2); return; }
  k.slipT += dt;
  if (k.slipT >= SLIP_SECONDS) { k.slipT = 0; k.slipCd = 2.5; giveBoost(k, 0.8); addLight(race, k, LIGHT_GAIN.slip); emit(race, 'slip', k.i, k.d, k.x); }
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
  if (Math.abs(k.x - a.x) < a.r + 17) { addLight(race, k, LIGHT_GAIN.nearmiss); emit(race, 'nearmiss', k.i, a.d, a.x); }
}

// ---------- poder do piloto ----------
// duração por efeito (s): calibrada no teste de equilíbrio, já que cada efeito extra vale um tanto
export const POWER_SECONDS = { rocket: 2.7, shield: 2.6, item: 2.8, force: 2.8, wind: 2.2, wave: 2.8 };
export function usePower(race, k) {
  if (k.light < 1 || k.powerT > 0 || k.stunT > 0 || k.finished) return false;
  const effect = k.char.power?.effect || 'rocket';
  k.light = 0;
  k.powerT = POWER_SECONDS[effect];
  k.boostT = Math.max(k.boostT, k.powerT);
  k.v = Math.max(k.v, k.st.maxSpeed);
  if (effect === 'shield') k.shieldT = Math.max(k.shieldT, 4.5);
  else if (effect === 'item') { if (!k.item) { k.item = 'comet'; k.ai.itemT = 0; } else k.powerT = k.boostT = POWER_SECONDS.item + 0.4; }
  else if (effect === 'force') k.invulnT = Math.max(k.invulnT, k.powerT);
  else if (effect === 'wave') {
    for (const o of race.karts) {
      if (o === k || o.finished || Math.abs(o.d - k.d) > 170 || o.shieldT > 0) continue;
      o.pulseT = Math.max(o.pulseT, 1.1); emit(race, 'pulsed', o.i);
    }
  }
  react(k, 'estrela', 1.4);
  emit(race, 'power', k.i, k.d, k.x);
  return true;
}
/** Durante o poder "vento", curva e terreno não seguram o kart. */
export const hasWind = (k) => k.powerT > 0 && k.char.power?.effect === 'wind';
