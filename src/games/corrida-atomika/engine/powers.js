// O poder de cada piloto. Cada um muda a corrida de um jeito próprio, e nenhum passa de giro ou perda de velocidade.
//   rays    Raios da Misericórdia: escudo e dois feixes de luz que abrem caminho à frente
//   serve   Mãos que Servem: puxa luzes e caixas, e cada coisa recolhida vira turbo
//   giant   Não Tenhais Medo: o kart cresce, quebra asteroides e afasta quem encostar
//   flight  Irmão Vento: voa com as pombas por cima de tudo
//   wave    Onda Rosa: anéis de energia que se abrem pela pista
//   rocket  Foguete Rubro: velocidade máxima, deixando um rastro de fogo
//   tornado Vento Laranja: solta três redemoinhos para a frente
//   orbit   Força Violeta: três átomos em órbita protegem e derrubam quem chegar perto
//   tide    Maré Verde: uma onda empurra todos para os lados
// Sem DOM e sem alocação: as coisas soltas na pista vivem em race.fields (lista fixa).
import { halfAt } from './track.js';
import { emit, hitKart } from './race.js';
import { addLight, giveBoost, react, inAir } from './moves.js';

export const MAX_FIELDS = 48;
export const POWER_EFFECTS = Object.freeze(['rays', 'serve', 'giant', 'flight', 'wave', 'rocket', 'tornado', 'orbit', 'tide']);
// duração (s): é o que o teste de equilíbrio calibra, já que cada poder vale um tanto
export const POWER_SECONDS = { rays: 3.4, serve: 3.2, giant: 2.3, flight: 2.2, wave: 3.9, rocket: 1.8, tornado: 1.5, orbit: 2.9, tide: 3.5 };
export const RAY_LEN = 330, RAY_HALF = 26, RING_SPEED = 300, RING_MAX = 250, ORBIT_R = 27, FLY_Z = 36;
const SAFE_SECONDS = 4;   // depois de sofrer um poder, o kart fica um tempo sem sofrer outro

export const makeFields = () => Array.from({ length: MAX_FIELDS }, () => ({ active: false, type: '', owner: -1, d: 0, x: 0, v: 0, vx: 0, t: 0, r: 0, hit: 0 }));
export const powerOf = (k) => (k.powerT > 0 ? k.char.power?.effect || 'rocket' : '');
/** Tamanho do kart na tela e no contato (o gigante cresce e volta aos poucos). */
export const kartScale = (k) => (powerOf(k) === 'giant' ? 1 + 0.55 * Math.min(1, k.powerT * 3, (k.powerMax - k.powerT) * 4) : 1);

function field(race, type, owner, d, x, t) {
  for (const f of race.fields) if (!f.active) { f.active = true; f.type = type; f.owner = owner; f.d = d; f.x = x; f.t = t; f.v = f.vx = f.r = f.hit = 0; return f; }
  return null;
}

/** Atinge `o` com um poder de `k`. `secs` = giro; sem `secs`, só perde velocidade por um tempo. */
function strike(race, k, o, secs, slow = 1.1) {
  if (o === k || o.finished || o.safeT > 0 || o.invulnT > 0 || powerOf(o) === 'giant') return false;
  o.safeT = SAFE_SECONDS;
  if (o.shieldT > 0) { hitKart(race, o, secs, 'power'); return false; }
  if (secs) hitKart(race, o, secs, 'power');
  else { o.pulseT = Math.max(o.pulseT, slow); emit(race, 'pulsed', o.i); }
  emit(race, 'powerhit', k.i, o.d, o.i);
  return true;
}
const aside = (k, o, push) => { o.bumpV = (o.x >= k.x ? 1 : -1) * push; };

export function usePower(race, k) {
  if (k.light < 1 || k.powerT > 0 || k.stunT > 0 || k.finished) return false;
  const effect = k.char.power?.effect || 'rocket';
  k.light = 0;
  k.powerT = k.powerMax = POWER_SECONDS[effect];
  k.powerN = 0;
  k.boostT = Math.max(k.boostT, k.powerT);
  k.v = Math.max(k.v, k.st.maxSpeed);
  if (effect === 'rays') k.shieldT = Math.max(k.shieldT, k.powerT + 1);
  else if (effect === 'giant' || effect === 'flight') k.invulnT = Math.max(k.invulnT, k.powerT);
  else if (effect === 'serve' && !k.item) { k.item = 'turbo'; k.ai.itemT = 0; }
  else if (effect === 'tornado') {
    for (let i = -1; i <= 1; i++) { const f = field(race, 'tornado', k.i, k.d + 24, k.x + i * 16, 3); if (f) { f.v = k.v + 95; f.vx = i * 15; f.r = 13; } }
  }
  react(k, 'estrela', 1.4);
  emit(race, 'power', k.i, k.d, k.x);
  return true;
}

/** Uma vez por passo para cada kart, depois de andar. */
export function updatePower(race, k, dt) {
  if (k.safeT > 0) k.safeT -= dt;
  const fx = powerOf(k);
  if (!fx) return;
  const age = k.powerMax - k.powerT, tr = race.track;
  switch (fx) {
    case 'rays':   // limpa os perigos à frente e abre espaço, sem machucar ninguém
      for (const a of tr.asteroids) if (!(a.goneT > 0) && inBeam(k, a.d, a.x)) { a.goneT = 6; emit(race, 'dissolve', k.i, a.d, a.x); }
      for (const p of race.traps) if (p.active && inBeam(k, p.d, p.x)) { p.active = false; emit(race, 'dissolve', k.i, p.d, p.x); }
      for (const p of race.projectiles) if (p.active && p.owner !== k.i && inBeam(k, p.d, p.x)) { p.active = false; emit(race, 'dissolve', k.i, p.d, p.x); }
      for (const o of race.karts) if (o !== k && !o.finished && inBeam(k, o.d, o.x) && Math.abs(o.bumpV) < 60) aside(k, o, 110);
      break;
    case 'serve':
      for (const l of tr.lights) if (!(l.taken > 0) && k.isPlayer && l.d > k.d - 10 && l.d < k.d + 70) { l.taken = 1; emit(race, 'light', k.i, l.d, l.x); giveBoost(k, 0.6); }
      for (const b of tr.boxes) if (b.respawn <= 0 && b.d > k.d - 8 && b.d < k.d + 60) {
        b.respawn = race.itemsCfg.boxRespawnSeconds; emit(race, 'boxbreak', k.i, b.d, b.x); k.powerN++;
        if (!k.item) { k.item = 'turbo'; k.ai.itemT = 0; } else k.powerT = Math.min(k.powerMax, k.powerT + 0.25);
        k.boostT = Math.max(k.boostT, k.powerT);
      }
      break;
    case 'giant':
      for (const a of tr.asteroids) if (!(a.goneT > 0) && Math.abs(a.d - k.d) < 24 && Math.abs(a.x - k.x) < 30) { a.goneT = 6; emit(race, 'smash', k.i, a.d, a.x); }
      for (const o of race.karts) if (o !== k && Math.abs(o.d - k.d) < 24 && Math.abs(o.x - k.x) < 30 && !inAir(o)) { aside(k, o, 190); strike(race, k, o, 0.6); }
      break;
    case 'flight': {   // sobe, plana e desce antes de acabar
      const want = k.powerT < 0.3 ? 0 : FLY_Z;
      if (want) { k.z += (want - k.z) * Math.min(1, dt * 7); k.vz = 0; k.air = true; k.tricked = true; k.driftDir = 0; }
      break;
    }
    case 'wave': {
      const n = Math.min(3, Math.floor(age / 0.7) + 1);
      if (n > k.powerN) { k.powerN = n; const f = field(race, 'ring', k.i, k.d, k.x, RING_MAX / RING_SPEED); if (f) f.v = k.v; emit(race, 'ring', k.i, k.d, k.x); }
      break;
    }
    case 'rocket': {
      const n = Math.floor(age / 0.14);
      if (n > k.powerN && !inAir(k)) { k.powerN = n; const f = field(race, 'fire', k.i, k.d - 16, k.x, 2.4); if (f) f.r = 11; }
      break;
    }
    case 'orbit':
      for (const o of race.karts) if (o !== k && Math.abs(o.d - k.d) < ORBIT_R + 6 && Math.abs(o.x - k.x) < ORBIT_R + 6 && !inAir(o)) strike(race, k, o, 0.8);
      for (const p of race.projectiles) if (p.active && p.owner !== k.i && Math.abs(p.d - k.d) < 40 && Math.abs(p.x - k.x) < 34) { p.active = false; emit(race, 'dissolve', k.i, p.d, p.x); }
      break;
    case 'tide': {
      const half = halfAt(tr, k.d);
      for (const o of race.karts) {
        const dd = o.d - k.d;
        if (o === k || dd < -8 || dd > 58 || inAir(o) || o.finished) continue;
        if (Math.abs(o.x) < half * 0.9) aside(k, o, 130);
        strike(race, k, o, 0, 1.3);
      }
      for (const p of race.traps) if (p.active && p.d > k.d && p.d < k.d + 58) { p.active = false; emit(race, 'dissolve', k.i, p.d, p.x); }
      break;
    }
    default: break;
  }
}
const inBeam = (k, d, x) => { const dd = d - k.d; return dd > 0 && dd < RAY_LEN && Math.abs(x - k.x) < RAY_HALF; };

/** Redemoinhos, anéis e fogo soltos na pista. */
export function updateFields(race, dt) {
  for (const f of race.fields) {
    if (!f.active) continue;
    f.t -= dt;
    if (f.t <= 0) { f.active = false; continue; }
    const k = race.karts[f.owner];
    if (f.type === 'ring') {
      f.r += RING_SPEED * dt; f.d += f.v * dt;
      for (const o of race.karts) {
        if (o === k || (f.hit & (1 << o.i)) || inAir(o)) continue;
        const dd = o.d - f.d, dx = (o.x - f.x) * 1.4;
        if (dd * dd + dx * dx > f.r * f.r) continue;
        f.hit |= 1 << o.i;
        if (Math.abs(dd) < RING_MAX && strike(race, k, o, 0, 1.8) && o.z <= 0) { o.vz = 70; o.z = 0.1; }
      }
    } else if (f.type === 'tornado') {
      f.d += f.v * dt; f.x += f.vx * dt;
      const half = halfAt(race.track, f.d) - 6;
      if (Math.abs(f.x) > half) { f.x = Math.sign(f.x) * half; f.vx = -f.vx; }
      for (const o of race.karts) if (o !== k && Math.abs(o.d - f.d) < f.r && Math.abs(o.x - f.x) < f.r + 3 && !inAir(o) && strike(race, k, o, 0.9)) { o.vz = 110; o.z = 0.1; f.active = false; break; }
    } else if (f.type === 'fire') {
      for (const o of race.karts) if (o !== k && Math.abs(o.d - f.d) < 8 && Math.abs(o.x - f.x) < f.r + 2 && !inAir(o)) strike(race, k, o, 0.5);
    }
  }
}

// ---------- itens novos ----------
/** Ímã: puxa o kart até quem está logo à frente e segura um pouco o alvo. */
export function updateMagnet(race, k, dt) {
  if (!(k.magnetT > 0)) return;
  k.magnetT -= dt;
  let best = null, bd = 520;
  for (const o of race.karts) { const dd = o.d - k.d; if (o !== k && !o.finished && dd > 0 && dd < bd) { bd = dd; best = o; } }
  k.magnetOn = best ? best.i : -1;
  if (k.magnetT <= 0) k.magnetOn = -1;
  if (!best) return;
  k.boostT = Math.max(k.boostT, 0.1);
  if (Math.abs(best.x - k.x) > 14) k.x += Math.sign(best.x - k.x) * 26 * dt;
  if (!(best.invulnT > 0) && !(best.shieldT > 0)) best.v *= 1 - 0.16 * dt;
  if (bd < 26) { k.magnetT = 0; k.magnetOn = -1; giveBoost(k, 0.7); emit(race, 'slip', k.i, k.d, k.x); }
}
/** Núcleo Atômico: invencível e veloz; quem encosta gira. */
export function updateNova(race, k, dt) {
  if (!(k.novaT > 0)) return;
  k.novaT -= dt;
  k.boostT = Math.max(k.boostT, 0.1); k.invulnT = Math.max(k.invulnT, 0.1);
  for (const o of race.karts) if (o !== k && Math.abs(o.d - k.d) < 19 && Math.abs(o.x - k.x) < 22 && !inAir(o)) { aside(k, o, 120); strike(race, k, o, 0.7); }
}

// ---------- combo do jogador ----------
export const COMBO_SECONDS = 4, COMBO_MAX = 9;
const COMBO_BOOST = { 3: 0.5, 5: 0.8, 7: 1.1, 9: 1.5 };
/** Manobras em sequência multiplicam a luz e, a cada duas, dão um turbo de presente. */
export function addCombo(race, k) {
  if (!k.isPlayer || k.finished) return;
  k.combo = k.comboT > 0 ? Math.min(COMBO_MAX, k.combo + 1) : 1;
  k.comboT = COMBO_SECONDS;
  if (k.combo < 2) return;
  addLight(race, k, 0.012 * k.combo);
  if (COMBO_BOOST[k.combo]) giveBoost(k, COMBO_BOOST[k.combo]);
  emit(race, 'combo', k.i, k.d, k.combo);
}
export function updateCombo(race, k, dt) {
  if (!(k.comboT > 0)) return;
  k.comboT -= dt;
  if (k.comboT <= 0 || k.stunT > 0) { k.comboT = 0; k.combo = 0; }
}
