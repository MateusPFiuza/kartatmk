// Mandatory balance test: 300 CPU-only races per phase; each character's mean position within +/-0.6 of the overall mean.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../tools/load-data.mjs';
import { runBalance } from '../../tools/balance.mjs';

test('balance: 300 CPU races per phase, every character within +/-0.6 of the mean', () => {
  for (const p of runBalance(loadData(), 300, 2026)) {
    for (const m of p.means) assert.ok(Math.abs(m.delta) <= 0.6, `${p.phase} ${m.id}: ${m.delta.toFixed(2)}`);
  }
});
