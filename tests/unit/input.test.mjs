// One-thumb control: response curve, quick tap to use the item, second finger, keyboard ramp. Runs without a DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInput, steerCurve, isQuickTap, rampToward, TOUCH } from '../../src/games/corrida-atomika/ui/input.js';

test('steer curve: dead zone, monotonic, soft near the center, full lock at RANGE', () => {
  assert.equal(steerCurve(0), 0);
  assert.equal(steerCurve(TOUCH.DEADZONE), 0);
  assert.equal(steerCurve(TOUCH.RANGE), 1);
  assert.equal(steerCurve(-TOUCH.RANGE * 2), -1);
  let prev = 0;
  for (let dx = 0; dx <= TOUCH.RANGE; dx += 0.5) { const s = steerCurve(dx); assert.ok(s >= prev); prev = s; }
  const half = steerCurve(TOUCH.DEADZONE + (TOUCH.RANGE - TOUCH.DEADZONE) / 2);
  assert.ok(half < 0.5 && half > 0.25, `half drag gives ${half}`);
  assert.equal(steerCurve(-10), -steerCurve(10));
});

test('quick tap and keyboard ramp helpers', () => {
  assert.ok(isQuickTap(120, 1));
  assert.ok(!isQuickTap(400, 1), 'long press is not a tap');
  assert.ok(!isQuickTap(120, 10), 'a drag is not a tap');
  assert.ok(Math.abs(rampToward(0, 1, 6, 0.1) - 0.6) < 1e-9);
  assert.equal(rampToward(0.9, 1, 6, 0.1), 1);
  assert.equal(rampToward(-0.05, 0, 12, 0.1), 0);
});

function harness(opts = {}) {
  const handlers = {}, win = {};
  const surface = { addEventListener: (t, f) => { handlers[t] = f; }, setPointerCapture() {} };
  const button = { addEventListener: (t, f) => { handlers['btn:' + t] = f; } };
  globalThis.addEventListener = (t, f) => { win[t] = f; };
  let clock = 0, taps = 0;
  const input = createInput({ surface, itemButton: button, unitPx: () => 2, onTap: () => taps++, now: () => clock, ...opts });
  const ev = (type, id, x) => handlers[type]({ type, pointerId: id, clientX: x, target: null });
  const evAt = (type, id, x, y) => handlers[type]({ type, pointerId: id, clientX: x, clientY: y, target: null });
  const key = (type, k) => win[type]({ key: k, repeat: false, preventDefault() {} });
  return { input, ev, evAt, key, tick: (ms) => { clock += ms; }, taps: () => taps, out: { steer: 0, useItem: false } };
}

test('drag steers relative to the landing point; lifting straightens', () => {
  const h = harness();
  h.ev('pointerdown', 1, 300);
  h.ev('pointermove', 1, 300 + TOUCH.RANGE * 2);   // full lock to the right (unitPx = 2)
  assert.equal(h.input.read(h.out).steer, 1);
  h.ev('pointermove', 1, 300 + TOUCH.RANGE * 2 + 40);   // keeps going: origin slides
  h.ev('pointermove', 1, 300 + TOUCH.RANGE * 2 + 40 - TOUCH.RANGE * 2);   // back by one RANGE -> centered
  assert.equal(h.input.read(h.out).steer, 0);
  h.tick(500);
  h.ev('pointerup', 1, 300);
  const r = h.input.read(h.out);
  assert.equal(r.steer, 0);
  assert.equal(r.useItem, false, 'a long drag never fires the item');
});

test('quick tap with the steering thumb uses the item; can be turned off', () => {
  const h = harness();
  h.ev('pointerdown', 1, 200); h.tick(90); h.ev('pointermove', 1, 202); h.ev('pointerup', 1, 202);
  assert.equal(h.input.read(h.out).useItem, true);
  assert.equal(h.input.read(h.out).useItem, false, 'consumed');
  const off = harness({ tapToUseItem: false });
  off.ev('pointerdown', 1, 200); off.tick(90); off.ev('pointerup', 1, 200);
  assert.equal(off.input.read(off.out).useItem, false);
});

test('second finger anywhere uses the item without disturbing the steering', () => {
  const h = harness();
  h.ev('pointerdown', 1, 200); h.ev('pointermove', 1, 200 - TOUCH.RANGE * 2);
  h.ev('pointerdown', 2, 340);
  const r = h.input.read(h.out);
  assert.equal(r.useItem, true);
  assert.equal(r.steer, -1);
  assert.equal(h.taps(), 2, 'every touch also reports a tap (start boost)');
});

test('keyboard ramps to full lock in a few frames and overrides touch while held', () => {
  const h = harness();
  h.key('keydown', 'ArrowLeft');
  const first = h.input.read(h.out).steer;
  assert.ok(first < 0 && first > -0.2, `first frame ${first}`);
  for (let i = 0; i < 12; i++) h.input.read(h.out);
  assert.equal(h.out.steer, -1);
  h.key('keyup', 'ArrowLeft');
  for (let i = 0; i < 6; i++) h.input.read(h.out);
  assert.equal(h.out.steer, 0);
  h.key('keydown', ' ');
  assert.equal(h.input.read(h.out).useItem, true);
});

test('an upward flick uses the power, also while steering, and never the item', () => {
  const h = harness();
  const mv = (x, y) => h.input && h.evAt('pointermove', 1, x, y);
  h.evAt('pointerdown', 1, 200, 500); h.tick(60); mv(210, 480); h.tick(60); mv(212, 455);
  let r = h.input.read(h.out); assert.equal(r.usePower, true); assert.equal(r.held, true);
  h.tick(20); h.evAt('pointerup', 1, 212, 455);
  r = h.input.read(h.out); assert.equal(r.usePower, false, 'consumed'); assert.equal(r.useItem, false); assert.equal(r.held, false);
});
