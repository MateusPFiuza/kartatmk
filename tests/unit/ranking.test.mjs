import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveLocal, topLocal, readLocal } from '../../src/games/corrida-atomika/ui/ranking.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('local ranking keeps the top entries sorted by points then time', () => {
  const s = mem();
  saveLocal({ name: 'A', charId: 'x', points: 20, time: 200 }, s);
  saveLocal({ name: 'B', charId: 'x', points: 26, time: 210 }, s);
  saveLocal({ name: 'C', charId: 'x', points: 20, time: 190 }, s);
  assert.deepEqual(topLocal(10, s).map((e) => e.name), ['B', 'C', 'A']);
});

test('broken or blocked storage never throws', () => {
  const bad = { getItem: () => '{not json', setItem: () => { throw new Error('quota'); } };
  assert.deepEqual(readLocal(bad), []);
  assert.equal(saveLocal({ name: 'A', points: 1, time: 1 }, bad), false);
});
