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
function makeRace(phaseIdx = 1, seed = 1) {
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

test('off track cuts top speed to offTrackFactor', () => {
  const r = makeRace(); run(r, 0.1);
  const me = r.karts[7];
  for (let i = 0; i < 360; i++) { me.x = r.phase.width / 2 + 12; stepRace(r, DT, { steer: 0, useItem: false }); }
  assert.ok(me.offTrack);
  assert.ok(Math.abs(me.v - me.st.maxSpeed * r.physics.offTrackFactor) < 1, `${me.v} vs ${me.st.maxSpeed}`);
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
  const r = makeRace(2); run(r, 6);   // nebulosa uses the spec resist formulas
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
  const phase = data.phases.phases[1];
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

test('rubber banding: CPUs behind the player speed up a little, CPUs ahead ease off a little more', () => {
  for (let ph = 0; ph < data.phases.phases.length; ph++) {
    const r = makeRace(ph); run(r, 3);
    const P = r.physics, up = P.rubberBehindMax ?? P.rubberBandMax, down = P.rubberAheadMax ?? P.rubberBandMax;
    assert.ok(up <= 0.08 + 1e-9 && down <= 0.15 + 1e-9, 'light touch only');
    r.karts[7].d = 100000; run(r, 0.1);
    for (const k of r.karts.slice(0, 7)) assert.ok(Math.abs(k.ai.rubber - (1 + up)) < 1e-9);
    r.karts[7].d = -100000; run(r, 0.1);
    for (const k of r.karts.slice(0, 7)) assert.ok(Math.abs(k.ai.rubber - (1 - down)) < 1e-9);
  }
});

test('start boost: a tap right after GO still counts, a late tap does not', () => {
  const r = makeRace(); run(r, 0.1);
  assert.equal(r.state, RUNNING);
  assert.ok(r.t <= r.physics.startLateSeconds);
  assert.equal(tapStart(r, 7), true);
  assert.ok(r.karts[7].boostT > 0 && r.karts[7].v >= r.karts[7].st.maxSpeed * 0.5);
  assert.equal(tapStart(r, 7), false, 'only the first tap counts');
  const late = makeRace(); run(late, 0.5);
  assert.equal(tapStart(late, 7), false);
  assert.equal(late.karts[7].boostT, 0);
});

// holds the player at a fixed lateral position on Órbita's 3rd curve (curve +6, a right turn: inside is x > 0)
function onCurve(x, setup) {
  const r = makeRace(); run(r, 0.1);
  const me = r.karts[7];
  for (const k of r.karts) if (k !== me) k.d = -5000;
  me.d = 3300; me.x = x; me.v = 150;
  if (setup) setup(r, me);
  const d0 = me.d;
  for (let i = 0; i < 60; i++) { me.x = x; stepRace(r, DT, { steer: 0, useItem: false }); r.eventCount = 0; }
  return { r, me, gained: me.d - d0 };
}

test('start boost: an early tap leaves one more chance, but tapping nonstop does not work', () => {
  assert.equal(data.phases.physics.startTries, 2);
  const r = makeRace(); r.countdown = 1.5;
  assert.equal(tapStart(r, 7), false, 'too early');
  r.countdown = 0.3;
  assert.equal(tapStart(r, 7), true, 'second tap in the window still wins');
  const spam = makeRace(); spam.countdown = 1.5;
  tapStart(spam, 7); spam.countdown = 1.0; tapStart(spam, 7);
  spam.countdown = 0.3;
  assert.equal(tapStart(spam, 7), false, 'two misses spend the chances');
});

test('events: boost end, position gained and lost', () => {
  const r = makeRace(); run(r, 3);
  const me = r.karts[7];
  const seen = (type) => { for (let e = 0; e < r.eventCount; e++) if (r.events[e].type === type && r.events[e].k === 7) return r.events[e]; return null; };
  me.item = 'turbo'; useItem(r, me);
  let end = null;
  for (let i = 0; i < 200 && !end; i++) { r.eventCount = 0; stepRace(r, DT, { steer: 0, useItem: false }); end = seen('boostend'); }
  assert.ok(end, 'boostend');
  for (const k of r.karts) if (k !== me) k.d = me.d - 500;
  r.eventCount = 0; stepRace(r, DT, { steer: 0, useItem: false });
  const gain = seen('posgain');
  assert.ok(gain && gain.d === 1);
  r.karts[0].d = me.d + 300;
  r.eventCount = 0; stepRace(r, DT, { steer: 0, useItem: false });
  const lost = seen('poslost');
  assert.ok(lost && lost.d === 2 && lost.x === 1);
});

test('turbo is felt even in a curve (raises the grip limit a little)', () => {
  const plain = onCurve(0), boosted = onCurve(0, (r, me) => { me.item = 'turbo'; useItem(r, me); });
  assert.ok(boosted.me.v > plain.me.v * 1.1, `${boosted.me.v} vs ${plain.me.v}`);
});

test('racing line: the inside of a curve is a shorter path', () => {
  const inside = onCurve(40), outside = onCurve(-40);
  assert.ok(inside.gained > outside.gained * 1.03, `${inside.gained} vs ${outside.gained}`);
  const straight = makeRace(); run(straight, 0.1);
  straight.karts[7].d = 1300; straight.karts[7].x = 40;   // straight: no effect
  const d0 = straight.karts[7].d, v = straight.karts[7].v;
  stepRace(straight, DT, { steer: 0, useItem: false });
  assert.ok(Math.abs(straight.karts[7].d - d0 - v * DT) < 0.2);
});

test('drift assist on the easy track softens the drift for the player only', () => {
  const drift = (assist) => {
    const r = makeRace(); run(r, 0.1);
    r.physics = { ...r.physics, playerDriftAssist: assist };
    const me = r.karts[7]; me.d = 3300; me.x = 0; me.v = 150;
    for (let i = 0; i < 30; i++) { stepRace(r, DT, { steer: 0, useItem: false }); r.eventCount = 0; }
    return -me.x;   // pushed to the outside (left)
  };
  assert.ok(data.phases.physics.playerDriftAssist > 0);
  const full = drift(0), helped = drift(0.35);
  assert.ok(full > 0 && helped < full * 0.75, `${helped} vs ${full}`);
});

test('Resistance makes a sturdy kart: smaller loss in bumps and off track', () => {
  const r = makeRace(); run(r, 3);
  const teresa = r.karts[1], francisco = r.karts[3];   // RES 5 and RES 2
  assert.ok(teresa.st.bumpTake < francisco.st.bumpTake);
  assert.ok(teresa.st.roughTake < francisco.st.roughTake);
  for (const k of r.karts) k.d = -5000;
  // Francisco runs into Teresa from behind: Francisco (the one behind) loses speed
  teresa.d = 2000; teresa.x = 0; francisco.d = 1995; francisco.x = 3; francisco.v = 170;
  stepRace(r, DT, { steer: 0, useItem: false });
  const lostF = 1 - francisco.v / 170;
  for (const k of r.karts) k.d = -5000;
  francisco.d = 2600; francisco.x = 0; teresa.d = 2595; teresa.x = 3; teresa.v = 170;
  stepRace(r, DT, { steer: 0, useItem: false });
  const lostT = 1 - teresa.v / 170;
  assert.ok(lostT < lostF, `${lostT} vs ${lostF}`);
  assert.ok(francisco.bumpV !== 0 && teresa.bumpV !== 0);
});

test('optional automatic item uses the player item at a sensible moment', () => {
  const r = makeRace(); run(r, 2);
  const me = r.karts[7];
  me.item = 'shield'; run(r, 2);
  assert.equal(me.item, 'shield', 'off by default');
  r.playerAutoItem = true; run(r, 5);
  assert.equal(me.item, null);
});

test('Black Hole is not wasted on a kart that is still recovering', () => {
  const r = makeRace(); run(r, 2);
  const me = r.karts[7], victim = r.karts[0];
  for (const k of r.karts) if (k !== me && k !== victim) k.d = -5000;
  me.item = 'blackhole'; useItem(r, me);
  const trap = r.traps.find((t) => t.active);
  victim.d = trap.d; victim.x = trap.x; victim.invulnT = 1; victim.v = 0;
  stepRace(r, DT, { steer: 0, useItem: false }); r.eventCount = 0;
  assert.equal(trap.active, true);
  assert.equal(victim.stunT, 0);
});

test('asteroid hitbox forgives a near miss of a few px', () => {
  const r = makeRace(3); run(r, 0.1);
  const me = r.karts[7];
  for (const k of r.karts) if (k !== me) k.d = -5000;
  const hf = r.physics.hazardForgive;
  assert.ok(hf >= 2);
  r.track.asteroids.push({ d: 3000, x0: 0, amp: 0, speed: 0, phase: 0, x: 0, r: 9 });
  me.d = 3000; me.x = 9 + 6 - hf + 0.5;   // would have been a hit with the old box
  stepRace(r, DT, { steer: 0, useItem: false });
  assert.equal(me.stunT, 0);
  me.x = 4; me.invulnT = 0;
  stepRace(r, DT, { steer: 0, useItem: false });
  assert.ok(me.stunT > 0, 'a real hit still counts');
});

test('championship: player + 7 distinct CPUs, 4 phases, points accumulate', () => {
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
  assert.equal(list.reduce((s, x) => s + x.points, 0), 34 * 4);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].points > list[i].points || (list[i - 1].points === list[i].points && list[i - 1].time <= list[i].time));
});
