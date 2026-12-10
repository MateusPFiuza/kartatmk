import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../tools/load-data.mjs';
import { createRng } from '../../src/games/corrida-atomika/engine/rng.js';
import { buildTrack } from '../../src/games/corrida-atomika/engine/track.js';
import { createRace, stepRace, useItem, hitKart, tapStart, raceResults, RUNNING, DONE } from '../../src/games/corrida-atomika/engine/race.js';
import { phasePhysics, createChampionship, startPhase, finishPhase, championshipOver, standingsList } from '../../src/games/corrida-atomika/engine/championship.js';
import { deriveStats, validateCharacter, enabledCharacters } from '../../src/games/corrida-atomika/engine/stats.js';

const data = loadData();
const DT = 1 / 60;
function makeRace(phaseIdx = 0, seed = 1) {
  const phase = data.phases.phases[phaseIdx];
  const track = buildTrack(phase);
  const race = createRace({ phase, track, roster: data.characters.slice(0, 8), playerIndex: 7, physics: phasePhysics(data, phase),
    cpuSkill: data.phases.cpuSkills[phase.cpuSkill], itemsCfg: data.items, rng: createRng(seed), startDelay: 0.05 });
  // remove boxes/hazards so tests are isolated
  track.boxes.length = 0; track.asteroids.length = 0; track.dust.length = 0; track.boosts.length = 0;
  return race;
}
const run = (race, secs, input = { steer: 0, useItem: false }) => { for (let i = 0; i < secs * 60; i++) { stepRace(race, DT, input); race.eventCount = 0; } };

test('all characters are valid: stats 1..5 summing to 14, 9 enabled', () => {
  for (const c of data.characters) assert.deepEqual(validateCharacter(c), [], c.id);
  assert.equal(enabledCharacters(data.characters).length, 9);
  assert.equal(enabledCharacters([...data.characters, { id: 'x', enabled: false }]).length, 9);
});

test('spec formulas are the defaults', () => {
  const s = deriveStats({ speed: 3, accel: 3, control: 3, resist: 3 }, { baseSpeed: 100, accelBase: 10, lateralBase: 10 });
  assert.ok(Math.abs(s.maxSpeed - 100) < 1e-9);
  assert.ok(Math.abs(s.accel - 11) < 1e-9);
  assert.ok(Math.abs(s.lateral - 10.6) < 1e-9);
  assert.ok(Math.abs(s.retain - 0.66) < 1e-9);
  assert.ok(Math.abs(s.stunSeconds - 0.84) < 1e-9);
});

test('countdown then automatic acceleration', () => {
  const r = makeRace();
  run(r, 0.1);
  assert.equal(r.state, RUNNING);
  run(r, 2);
  assert.ok(r.karts[7].v > 50);
});

test('perfect start tap gives a start boost; early tap does not', () => {
  const r = makeRace(); r.countdown = 1;
  assert.equal(tapStart(r, 7), false, 'too early');
  const r2 = makeRace(); r2.countdown = 0.2;
  assert.equal(tapStart(r2, 7), true);
  run(r2, 0.3);
  assert.ok(r2.karts[7].boostT > 0);
});

test('off track halves top speed', () => {
  const r = makeRace(); run(r, 0.1);
  const me = r.karts[7];
  for (let i = 0; i < 360; i++) { me.x = r.phase.width / 2 + 12; stepRace(r, DT, { steer: 0, useItem: false }); }
  assert.ok(me.offTrack);
  assert.ok(Math.abs(me.v - me.st.maxSpeed * 0.5) < 1, `${me.v} vs ${me.st.maxSpeed}`);
});

test('Turbo: +35% speed while active', () => {
  const r = makeRace(); run(r, 8);
  const me = r.karts[7];
  me.d = 1300; me.x = 0;   // straight section of Órbita (curves cap speed by grip)
  me.item = 'turbo'; run(r, 0.6, { steer: 0, useItem: true });
  assert.ok(me.v > me.st.maxSpeed * 1.3, `${me.v} vs ${me.st.maxSpeed}`);
  run(r, 2); assert.ok(me.boostT <= 0, 'lasts 1.6 s');
});

test('Shield absorbs the next hit', () => {
  const r = makeRace(); run(r, 3);
  const me = r.karts[7]; me.item = 'shield'; useItem(r, me);
  const v = me.v;
  assert.equal(hitKart(r, me, null, 'test'), false);
  assert.equal(me.shieldT, 0); assert.equal(me.v, v);
  me.invulnT = 0;
  assert.equal(hitKart(r, me, null, 'test'), true);
  assert.ok(me.stunT > 0 && me.v < v);
});

test('damage keeps 0.45+0.07*RES of the speed (spec default) and stuns', () => {
  const r = makeRace(1); run(r, 6);   // nebulosa uses the spec resist formulas
  const k = r.karts[1]; const v = k.v;   // Teresa, RES 5
  hitKart(r, k, null, 'test');
  assert.ok(Math.abs(k.v - v * 0.8) < 1e-6);
  assert.ok(Math.abs(k.stunT - 0.6) < 1e-6);
});

test('Comet hits the kart ahead and stuns for 1 s', () => {
  const r = makeRace(); run(r, 2);
  const me = r.karts[7], target = r.karts[0];
  for (const k of r.karts) if (k !== me && k !== target) k.d = -5000;
  target.d = me.d + 120; target.x = me.x + 10; target.v = me.v * 0.8;
  me.item = 'comet'; useItem(r, me);
  let hit = false;
  for (let i = 0; i < 180 && !hit; i++) { stepRace(r, DT, { steer: 0, useItem: false }); for (let e = 0; e < r.eventCount; e++) if (r.events[e].type === 'cometHit') hit = true; r.eventCount = 0; }
  assert.ok(hit, 'comet should hit');
  assert.ok(target.stunT > 0.9);
});

test('Black Hole spins whoever drives over it', () => {
  const r = makeRace(); run(r, 2);
  const me = r.karts[7], victim = r.karts[0];
  for (const k of r.karts) if (k !== me && k !== victim) k.d = -5000;
  me.item = 'blackhole'; useItem(r, me);
  const trap = r.traps.find((t) => t.active);
  victim.d = trap.d - 40; victim.x = trap.x; victim.ai.lane = 0;
  victim.steer = 0; r.skill = { ...r.skill, hazardSkill: 0, laneSpread: 0, lineSkill: 0, boxSeek: 0 };
  let spun = false;
  for (let i = 0; i < 120 && !spun; i++) { victim.x = trap.x; stepRace(r, DT, { steer: 0, useItem: false }); r.eventCount = 0; if (victim.stunT > 0) spun = true; }
  assert.ok(spun);
  assert.equal(trap.active, false);
});

test('Solar Pulse slows every kart ahead by 25% for 2 s', () => {
  const r = makeRace(); run(r, 6);
  const me = r.karts[7];
  me.d = -1000;   // last place
  me.item = 'pulse'; useItem(r, me);
  for (const k of r.karts) if (k !== me) assert.ok(k.pulseT > 1.9);
  run(r, 2.1);
  for (const k of r.karts) assert.ok(k.pulseT <= 0.05);
});

test('item box gives one item, holds one at a time, respawns after 5 s', () => {
  const phase = data.phases.phases[0];
  const track = buildTrack(phase);
  const r = createRace({ phase, track, roster: data.characters.slice(0, 8), playerIndex: 7, physics: phasePhysics(data, phase),
    cpuSkill: data.phases.cpuSkills.easy, itemsCfg: data.items, rng: createRng(9), startDelay: 0.01 });
  run(r, 0.05);
  const box = track.boxes[0], me = r.karts[7];
  for (const k of r.karts) if (k !== me) k.d = -5000;
  me.d = box.d - 2; me.x = box.x;
  stepRace(r, DT, { steer: 0, useItem: false });
  assert.ok(me.item); const first = me.item;
  assert.ok(box.respawn > 4.9);
  const other = track.boxes[1]; me.d = other.d - 2; me.x = other.x;
  stepRace(r, DT, { steer: 0, useItem: false });
  assert.equal(me.item, first, 'holds one item at a time');
  for (let i = 0; i < 5.1 * 60; i++) { me.d = -2000; stepRace(r, DT, { steer: 0, useItem: false }); }
  assert.ok(box.respawn <= 0);
});

test('rubber banding stays within +/-8%', () => {
  const r = makeRace(); run(r, 3);
  r.karts[7].d = 100000; run(r, 0.1);
  for (const k of r.karts.slice(0, 7)) assert.ok(k.ai.rubber <= 1.08 + 1e-9 && k.ai.rubber >= 0.92 - 1e-9);
});

test('championship: player + 7 distinct CPUs, 3 phases, points accumulate', () => {
  const champ = createChampionship({ data, playerId: 'emerson-almeida', rng: createRng(5) });
  assert.equal(champ.roster.length, 8);
  assert.equal(new Set(champ.roster.map((c) => c.id)).size, 8);
  assert.ok(champ.roster.some((c) => c.id === 'emerson-almeida'));
  while (!championshipOver(champ)) {
    const race = startPhase(champ);
    assert.equal(race.karts[race.playerIndex].charId, 'emerson-almeida');
    while (race.state !== DONE) { stepRace(race, DT, { steer: 0, useItem: false }); race.eventCount = 0; }
    const res = finishPhase(champ, race);
    assert.equal(res.length, 8);
    assert.deepEqual(res.map((x) => x.position), [1, 2, 3, 4, 5, 6, 7, 8]);
  }
  const list = standingsList(champ);
  assert.equal(list.reduce((s, x) => s + x.points, 0), 34 * 3);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].points > list[i].points || (list[i - 1].points === list[i].points && list[i - 1].time <= list[i].time));
});
