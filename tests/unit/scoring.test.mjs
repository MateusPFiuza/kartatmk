import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankKarts, pointsFor, addResults, sortStandings, ahead } from '../../src/games/corrida-atomika/engine/scoring.js';
import { loadData } from '../../tools/load-data.mjs';

const { points } = loadData();
const kart = (d, finished = false, finishTime = 0) => ({ d, finished, finishTime, pos: 0 });

test('position follows distance traveled', () => {
  const ks = [kart(100), kart(300), kart(200)];
  const order = new Int8Array(3);
  rankKarts(ks, order);
  assert.deepEqual([...order], [1, 2, 0]);
  assert.deepEqual(ks.map((k) => k.pos), [3, 1, 2]);
});

test('finished karts are ahead of running karts, ordered by finish time', () => {
  const ks = [kart(9000), kart(8000, true, 50.2), kart(8100, true, 49.9), kart(7000)];
  const order = new Int8Array(4);
  rankKarts(ks, order);
  assert.deepEqual([...order], [2, 1, 0, 3]);
  assert.equal(ahead(ks[1], ks[0]), true);
});

test('points table 10-8-6-4-3-2-1-0', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((p) => pointsFor(p, points)), [10, 8, 6, 4, 3, 2, 1, 0]);
  assert.equal(pointsFor(9, points), 0);
});

test('standings accumulate points and break ties by total time', () => {
  const st = new Map();
  addResults(st, [{ charId: 'a', position: 1, time: 50 }, { charId: 'b', position: 2, time: 51 }, { charId: 'c', position: 3, time: 52 }], points);
  addResults(st, [{ charId: 'b', position: 1, time: 60 }, { charId: 'a', position: 2, time: 61 }, { charId: 'c', position: 3, time: 62 }], points);
  const list = sortStandings(st);
  // a and b both have 18 points; a has 111 s, b has 111 s -> next tiebreak is id
  assert.equal(list[0].points, 18); assert.equal(list[1].points, 18);
  assert.deepEqual(list.map((s) => s.charId), ['a', 'b', 'c']);
  addResults(st, [{ charId: 'b', position: 4, time: 70 }, { charId: 'a', position: 4, time: 71 }], points);
  assert.deepEqual(sortStandings(st).map((s) => s.charId), ['b', 'a', 'c'], 'equal points: lower total time wins');
  assert.equal(st.get('a').races, 3);
});
