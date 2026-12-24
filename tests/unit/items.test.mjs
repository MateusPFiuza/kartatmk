import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemProbabilities, luckyPosition, rollItem, ITEM_IDS, ITEM_TIER } from '../../src/games/corrida-atomika/engine/items.js';
import { createRng } from '../../src/games/corrida-atomika/engine/rng.js';
import { loadData } from '../../tools/load-data.mjs';

const { items } = loadData();

test('probabilities sum to 1 for every position', () => {
  for (let pos = 1; pos <= 8; pos++) {
    const p = itemProbabilities(pos, items);
    assert.ok(Math.abs(ITEM_IDS.reduce((s, id) => s + p[id], 0) - 1) < 1e-9);
  }
});

test('Solar Pulse never rolls ahead of 6th place, and is rare behind', () => {
  for (let pos = 1; pos <= 5; pos++) assert.equal(itemProbabilities(pos, items).pulse, 0);
  for (let pos = 6; pos <= 8; pos++) { const p = itemProbabilities(pos, items).pulse; assert.ok(p > 0 && p <= 0.2, `pos ${pos}: ${p}`); }
  const rng = createRng(3);
  for (let i = 0; i < 5000; i++) assert.notEqual(rollItem(1 + (i % 5), items, rng), 'pulse');
});

test('leaders lean to Shield and Black Hole; the back of the pack to Turbo, Comet and Pulse', () => {
  const lead = itemProbabilities(1, items), back = itemProbabilities(8, items);
  assert.ok(lead.shield + lead.blackhole > 0.6);
  assert.ok(back.turbo + back.comet + back.pulse + back.triple + back.magnet + back.nova > 0.8);
  assert.equal(lead.nova, 0); assert.ok(back.nova > 0);
  assert.ok(back.turbo > lead.turbo && back.comet > lead.comet);
});

test('rolled distribution matches the configured probabilities', () => {
  const rng = createRng(42), N = 40000;
  for (const pos of [1, 4, 7]) {
    const count = Object.fromEntries(ITEM_IDS.map((id) => [id, 0]));
    for (let i = 0; i < N; i++) count[rollItem(pos, items, rng)]++;
    const p = itemProbabilities(pos, items);
    for (const id of ITEM_IDS) assert.ok(Math.abs(count[id] / N - p[id]) < 0.012, `pos ${pos} ${id}: ${count[id] / N} vs ${p[id]}`);
  }
});

test('the further back, the stronger the item: average tier climbs with every bracket', () => {
  const tier = (pos) => { const p = itemProbabilities(pos, items); return ITEM_IDS.reduce((s, id) => s + p[id] * ITEM_TIER[id], 0); };
  const t = [1, 2, 4, 6, 8].map(tier);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1] + 0.12, t.map((x) => x.toFixed(2)).join(' '));
});

test('a big gap to the leader counts as extra places, never for the leader', () => {
  const [near, far] = items.gapSteps;
  assert.equal(luckyPosition(1, 5000, items), 1);
  assert.equal(luckyPosition(3, near - 1, items), 3);
  assert.equal(luckyPosition(3, near + 1, items), 4);
  assert.equal(luckyPosition(3, far + 1, items), 5);
  assert.equal(luckyPosition(8, far + 1, items), 8);
});
