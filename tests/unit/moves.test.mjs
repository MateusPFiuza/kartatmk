// Manobras: derrapagem com turbo, salto e manobra, vácuo, luzes, quase batida e poder do piloto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../tools/load-data.mjs';
import { createRng } from '../../src/games/corrida-atomika/engine/rng.js';
import { buildTrack, curvAt } from '../../src/games/corrida-atomika/engine/track.js';
import { createRace, stepRace } from '../../src/games/corrida-atomika/engine/race.js';
import { phasePhysics } from '../../src/games/corrida-atomika/engine/championship.js';
import { usePower, addLight, DRIFT_LEVELS } from '../../src/games/corrida-atomika/engine/moves.js';

const data = loadData(), DT = 1 / 60;
function setup(phaseIdx = 0, keep = []) {
  const phase = data.phases.phases[phaseIdx], track = buildTrack(phase);
  for (const k of ['boxes', 'asteroids', 'dust', 'boosts', 'ramps', 'lights']) if (!keep.includes(k)) track[k].length = 0;
  const r = createRace({ phase, track, roster: data.characters.slice(0, 8), playerIndex: 7, physics: phasePhysics(data, phase),
    cpuSkill: data.phases.cpuSkills.easy, itemsCfg: data.items, rng: createRng(3), startDelay: 0.02 });
  const me = r.karts[7], seen = [];
  const go = (secs, input = {}) => { for (let i = 0; i < secs * 60; i++) { stepRace(r, DT, { steer: 0, useItem: false, ...input }); for (let e = 0; e < r.eventCount; e++) if (r.events[e].k === 7) seen.push(r.events[e].type + (r.events[e].type === 'driftboost' ? r.events[e].x : '')); r.eventCount = 0; } };
  go(0.05);
  for (const k of r.karts) if (k !== me) { k.d = -5000 - k.i * 300; k.boostT = 0; }
  me.v = 200; me.d = 100; me.x = 0; me.boostT = 0;
  return { r, me, go, seen, track };
}

test('segurar a curva derrapa, carrega e soltar dá turbo', () => {
  const { me, go, seen, track } = setup();
  me.d = 700; assert.ok(curvAt(track, 700) > 3e-4);
  go(0.25, { steer: 1, held: true });
  assert.equal(me.driftDir, 1);
  go(DRIFT_LEVELS[1], { steer: 0.2, held: true });
  assert.equal(me.driftDir, 1, 'continua derrapando com o dedo na tela');
  assert.equal(me.driftLevel, 2);
  assert.ok(!me.offTrack);
  go(0.05, { steer: 0, held: false });
  assert.equal(me.driftDir, 0);
  assert.ok(seen.includes('driftboost2'));
  assert.ok(me.boostT > 0.7);
});

test('soltar cedo não dá turbo, e uma batida perde a carga', () => {
  const a = setup(); a.me.d = 700;
  a.go(0.4, { steer: 1, held: true }); a.go(0.05, { held: false });
  assert.equal(a.me.driftDir, 0); assert.ok(a.me.boostT <= 0);
  const b = setup(); b.me.d = 700;
  b.go(1.2, { steer: 0.92, held: true }); b.me.stunT = 0.5; b.go(0.05, { steer: 0.92, held: true });
  assert.equal(b.me.driftDir, 0); assert.ok(b.me.boostT <= 0);
});

test('virar pouco não derrapa', () => { const { me, go } = setup(); go(1, { steer: 0.7, held: true }); assert.equal(me.driftDir, 0); });

test('rampa: salta; toque no ar faz a manobra (sem gastar o item) e dá turbo na aterrissagem', () => {
  const { me, go, seen, track } = setup(0, ['ramps']);
  const ramp = track.ramps[0];
  me.d = ramp.d - 10; me.x = ramp.x; me.item = 'shield';
  go(0.45); assert.ok(me.z > 9 && me.air);
  go(1 / 60, { useItem: true });
  assert.ok(me.tricked); assert.equal(me.item, 'shield');
  go(1.2);
  assert.equal(me.z, 0); assert.ok(seen.includes('trick') && seen.includes('land')); assert.ok(me.boostT > 0);
});

test('no ar o kart passa por cima do asteroide', () => {
  const { me, go, seen, track } = setup(2, ['ramps', 'asteroids']);
  const ramp = track.ramps[0], a = track.asteroids.find((q) => q.d > ramp.d);
  a.amp = 0; a.x0 = ramp.x; track.asteroids.length = 0; track.asteroids.push(a);
  me.d = ramp.d - 5; me.x = ramp.x;
  go(1); assert.ok(me.d > a.d, 'passou pelo asteroide'); assert.ok(!seen.includes('hit'));
});

test('vácuo: ficar atrás de um kart dá turbo', () => {
  const { r, me, go, seen } = setup();
  const o = r.karts[0]; o.x = 0; o.d = me.d + 60;
  for (let i = 0; i < 80; i++) { o.d = me.d + 60; o.x = me.x; o.v = 200; go(1 / 60); }
  assert.ok(seen.includes('slip'));
});

test('luzes enchem o medidor; cheio, o poder funciona uma vez', () => {
  const { r, me, go, seen, track } = setup(0, ['lights']);
  me.d = track.lights[0].d - 4; me.x = track.lights[0].x; go(0.1);
  assert.ok(seen.includes('light') && me.light > 0);
  assert.equal(usePower(r, me), false, 'medidor incompleto');
  addLight(r, me, 1); assert.equal(me.light, 1);
  go(1 / 60, { usePower: true });
  assert.ok(me.powerT > 2 && me.boostT > 2); assert.equal(me.light, 0);
  assert.ok(seen.includes('power'));
});

test('todo personagem tem um poder conhecido com nome e duas cores', () => {
  for (const c of data.characters) {
    assert.ok(['shield', 'item', 'force', 'wind', 'wave', 'rocket'].includes(c.power?.effect), c.id);
    assert.ok(c.power.name.length <= 22 && c.power.colors.length === 2, c.id);
  }
});
