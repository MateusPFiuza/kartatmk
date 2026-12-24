// Manobras: derrapagem com turbo, salto e manobra, vácuo, luzes, quase batida e poder do piloto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../tools/load-data.mjs';
import { createRng } from '../../src/games/corrida-atomika/engine/rng.js';
import { buildTrack, curvAt, halfAt, FLY_H } from '../../src/games/corrida-atomika/engine/track.js';
import { createRace, stepRace } from '../../src/games/corrida-atomika/engine/race.js';
import { phasePhysics } from '../../src/games/corrida-atomika/engine/championship.js';
import { addLight, DRIFT_LEVELS, AIM } from '../../src/games/corrida-atomika/engine/moves.js';
import { usePower, addCombo, POWER_EFFECTS, kartScale } from '../../src/games/corrida-atomika/engine/powers.js';

const data = loadData(), DT = 1 / 60;
function setup(phaseIdx = 1, keep = []) {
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
  const { me, go, seen, track } = setup(1, ['ramps']);
  const ramp = track.ramps[0];
  me.d = ramp.d - 10; me.x = ramp.x; me.item = 'shield';
  go(0.45); assert.ok(me.z > 9 && me.air);
  go(1 / 60, { useItem: true });
  assert.ok(me.tricked); assert.equal(me.item, 'shield');
  go(1.2);
  assert.equal(me.z, 0); assert.ok(seen.includes('trick') && seen.includes('land')); assert.ok(me.boostT > 0);
});

test('no ar o kart passa por cima do asteroide', () => {
  const { me, go, seen, track } = setup(3, ['ramps', 'asteroids']);
  const ramp = track.ramps[0], a = track.asteroids.find((q) => q.d > ramp.d);
  a.amp = 0; a.x0 = ramp.x; track.asteroids.length = 0; track.asteroids.push(a);
  me.d = ramp.d - 5; me.x = ramp.x;
  go(1); assert.ok(me.d > a.d, 'passou pelo asteroide'); assert.ok(!seen.includes('hit'));
});

test('vácuo: atrás de um kart ganha velocidade na hora; sair para o lado dá o estilingue', () => {
  const { r, me, go, seen } = setup();
  r.t = 10;
  const o = r.karts[0], top = me.st.maxSpeed;
  const tail = (secs, dx = 0) => { for (let i = 0; i < secs * 60; i++) { o.d = me.d + 80; o.x = me.x + dx; o.v = 200; go(1 / 60); } };
  me.d = 1300; me.v = top; tail(0.6);
  assert.ok(seen.includes('slipin')); assert.ok(me.v > top * 1.08, `${me.v} vs ${top}`); assert.ok(!seen.includes('slip'));
  tail(0.6); assert.equal(me.slipT, 1);
  tail(0.05, 30); assert.ok(seen.includes('slip')); assert.ok(me.boostT > 0.5);
});
test('vácuo: longe demais, do lado ou logo na largada não vale', () => {
  const { r, me, go } = setup(); const o = r.karts[0];
  for (let i = 0; i < 30; i++) { o.d = me.d + 80; o.x = me.x; o.v = 200; go(1 / 60); } assert.equal(me.slip, 0); r.t = 10;
  for (let i = 0; i < 60; i++) { o.d = me.d + 80; o.x = me.x + 26; o.v = 200; go(1 / 60); } assert.equal(me.slip, 0);
  for (let i = 0; i < 60; i++) { o.d = me.d + 260; o.x = me.x; o.v = 200; go(1 / 60); } assert.equal(me.slip, 0);
});

// ---------- direção no toque ----------
const touch = (move = 0, held = true) => ({ aim: true, move, held });
test('toque: com o dedo parado o kart mantém a posição, na reta e na curva', () => {
  const { me, go, track } = setup();
  for (const d of [1300, 700, 3300]) {
    me.d = d; me.x = me.aimX = 10; me.v = 200;
    go(1.2, touch()); assert.ok(Math.abs(me.x - 10) < 0.5, `em ${d}: ${me.x}`); assert.equal(me.driftDir, 0);
    go(0.5, touch(0, false)); assert.ok(Math.abs(me.x - 10) < 0.5, 'e também sem o dedo');
  }
  assert.ok(Math.abs(curvAt(track, 700)) > 3e-4);
});
test('toque: o kart anda o que o dedo anda e para junto com ele', () => {
  const { me, go } = setup(); me.d = 1300;
  me.x = me.aimX = 0; go(1 / 60, touch(20)); go(0.6, touch());
  assert.ok(Math.abs(me.x - 20 * AIM.GAIN) < 1, String(me.x));
  const x = me.x; go(0.5, touch()); assert.ok(Math.abs(me.x - x) < 0.3);
  go(1 / 60, touch(-500)); go(1.5, touch()); assert.ok(me.x > -halfAt(setup().track, me.d) - 2, 'não passa da borda');
});
test('toque: arrastar para dentro da curva derrapa sem puxar o kart; soltar dá turbo', () => {
  const { me, go, seen } = setup(); me.d = 700; me.x = me.aimX = -30;
  for (let i = 0; i < 12; i++) go(1 / 60, touch(1.6));
  assert.equal(me.driftDir, 1); const alvo = me.aimX;
  go(1, touch()); assert.equal(me.driftDir, 1); assert.ok(Math.abs(me.x - alvo) < 1.5);
  go(0.05, touch(0, false)); assert.equal(me.driftDir, 0); assert.ok(seen.some((e) => e.startsWith('driftboost')));
});
test('toque: na reta não derrapa', () => { const { me, go } = setup(); me.d = 1250; for (let i = 0; i < 20; i++) go(1 / 60, touch(1.5)); assert.equal(me.driftDir, 0); });

// ---------- água e voo ----------
test('voo: abre as asas, não sai da pista, atravessa os aros e pousa no fim', () => {
  const { me, go, seen, track } = setup(0), z = track.zones.find((q) => q.type === 'air');
  me.d = z.d - 20; me.x = me.aimX = track.rings[0].x; go(1.5, touch());
  assert.ok(me.fly && me.z > FLY_H - 5); assert.ok(seen.includes('takeoff')); assert.ok(seen.includes('hoop')); assert.ok(!me.offTrack);
  for (let i = 0; i < 900 && me.d < z.end; i++) go(1 / 60, touch());
  go(1.5, touch()); assert.equal(me.z, 0); assert.ok(!me.fly && seen.includes('land'));
});
test('água: o kart boia, espirra ao entrar e volta ao normal ao sair', () => {
  const { me, go, seen, track } = setup(0), z = track.zones.find((q) => q.type === 'water');
  me.d = z.d - 10; go(0.3, touch()); assert.ok(me.water && seen.includes('splash'));
  me.d = z.end - 5; go(0.3, touch()); assert.ok(!me.water);
});
test('trechos: nada de asteroide, poeira ou rampa de chão dentro do voo', () => {
  for (const ph of data.phases.phases) { const t = buildTrack(ph); assert.ok(t.zones.length, ph.id);
    for (const z of t.zones) if (z.type === 'air') for (const l of [t.asteroids, t.dust, t.ramps, t.boosts]) assert.ok(!l.some((q) => q.d > z.d && q.d < z.end), ph.id); }
});

test('luzes enchem o medidor; cheio, o poder funciona uma vez', () => {
  const { r, me, go, seen, track } = setup(1, ['lights']);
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
    assert.ok(POWER_EFFECTS.includes(c.power?.effect), c.id);
    assert.ok(c.power.name.length <= 22 && c.power.colors.length === 2, c.id);
  }
});

/** Corrida com um rival perto e o poder pedido na mão do jogador. */
function withPower(effect, { dd = 40, dx = 0, phase = 1, keep = [] } = {}) {
  const c = setup(phase, keep), o = c.r.karts[0];
  c.me.char = { ...c.me.char, power: { ...c.me.char.power, effect } };
  o.d = c.me.d + dd; o.x = c.me.x + dx; o.v = 200;
  c.me.light = 1;
  assert.ok(usePower(c.r, c.me));
  return { ...c, o };
}
test('cada piloto tem um poder diferente', () => {
  assert.equal(new Set(data.characters.map((c) => c.power.effect)).size, data.characters.length);
});
test('raios: tira o asteroide do caminho e afasta o rival sem girar ninguém', () => {
  const c = withPower('rays', { dd: 120, dx: 5 }), a = { d: c.me.d + 200, x: 0, x0: 0, amp: 0, speed: 0, phase: 0, r: 9 };
  c.track.asteroids.push(a);
  c.go(0.3);
  assert.ok(a.goneT > 0); assert.ok(Math.abs(c.o.x - 5) > 5); assert.equal(c.o.stunT, 0); assert.ok(c.me.shieldT > 0);
});
test('gigante: cresce, não gira e derruba quem encosta', () => {
  const c = withPower('giant', { dd: 15, dx: 10 });
  c.go(0.4); assert.ok(kartScale(c.me) > 1.3); assert.ok(c.o.stunT > 0); assert.equal(c.me.stunT, 0);
});
test('voo: sobe, passa por cima do asteroide e pousa', () => {
  const c = withPower('flight', { dd: -900 });
  c.track.asteroids.push({ d: c.me.d + 250, x: 0, x0: 0, amp: 0, speed: 0, phase: 0, r: 9 });
  c.go(1.2); assert.ok(c.me.z > 20);
  c.go(3); assert.equal(c.me.z, 0); assert.ok(!c.seen.includes('hit'));
});
test('onda, maré, redemoinho, átomos e fogo atingem o rival; o escudo dele protege', () => {
  const hitBy = { wave: { dd: 60 }, tide: { dd: 30 }, tornado: { dd: 110 }, orbit: { dd: 20 }, rocket: { dd: -45 } };
  for (const [fx, at] of Object.entries(hitBy)) {
    const a = withPower(fx, at); a.go(1.4); assert.ok(a.o.safeT > 0, fx + ' atinge');
    const b = withPower(fx, at); b.o.shieldT = 5; b.go(1.4); assert.ok(b.o.stunT <= 0 && b.o.shieldT <= 0, fx + ' gasta o escudo');
  }
});
test('quem sofre um poder fica protegido por um tempo', () => {
  const c = withPower('orbit', { dd: 20 }); c.go(0.1); assert.ok(c.o.safeT > 3);
});
test('mãos que servem: recolhe a fileira inteira de luzes', () => {
  const c = withPower('serve', { dd: -900, keep: ['lights'] }); c.me.x = -40; c.me.d = c.track.lights[0].d - 60;
  c.go(1.5); assert.ok(c.seen.filter((e) => e === 'light').length >= 6);
});
test('itens novos: trio solta três cometas, ímã aproxima, núcleo não gira', () => {
  const a = setup(); a.me.item = 'triple'; a.go(1 / 60, { useItem: true });
  assert.equal(a.r.projectiles.filter((p) => p.active).length, 3);
  const b = setup(), o = b.r.karts[0]; o.d = b.me.d + 300; o.v = 180; b.me.item = 'magnet'; b.go(1 / 60, { useItem: true });
  const g0 = o.d - b.me.d; b.go(1); assert.ok(o.d - b.me.d < g0 - 30);
  const c = setup(3, ['asteroids']); c.track.asteroids.length = 1; const q = c.track.asteroids[0]; q.amp = 0; q.x0 = 0; c.me.d = q.d - 60; c.me.item = 'nova';
  c.go(1 / 60, { useItem: true }); c.go(1); assert.ok(!c.seen.includes('hit')); assert.ok(c.me.novaT > 0);
});
test('combo: manobras seguidas contam, dão turbo e acabam com o tempo', () => {
  const { r, me, go } = setup();
  addCombo(r, me); addCombo(r, me); addCombo(r, me);
  assert.equal(me.combo, 3); assert.ok(me.boostT > 0.4);
  go(5); assert.equal(me.combo, 0);
});
