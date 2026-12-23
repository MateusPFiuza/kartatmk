// One-thumb control, made for a phone held upright in one hand:
// - steering: drag sideways, relative to where the thumb landed (the thumb never has to reach a fixed spot);
//   small dead zone against shaky thumbs, soft response curve (fine near the center, full lock at the end);
//   lifting the thumb straightens the kart right away; the origin slides at full lock so reversing is instant.
// - power: a quick flick upward, or the power button. In the air, a tap is a trick (the engine decides).
// - item: a quick tap with the same thumb (touch and release without dragging), or a second finger anywhere,
//   or the "Item" button. Keyboard: arrows / A D to steer (with a short ramp), space or up arrow for the item.
// The pure helpers (steerCurve, isQuickTap, rampToward) are exported for unit tests.
export const TOUCH = Object.freeze({
  RANGE: 24,       // game px of drag for full lock (about 1 cm on a typical phone)
  DEADZONE: 1.5,   // game px ignored around the origin
  EXPO: 0.45,      // 0 = linear, 1 = quadratic: softer near the center, still reaches full lock
  TAP_MS: 220,     // a touch shorter than this...
  TAP_PX: 4,       // ...that moved less than this (game px) is a tap: use the item
  FLICK_PX: 16,    // an upward move this long (game px), mostly vertical and fast, uses the power
  FLICK_MS: 260,
  KEY_RAMP: 6,     // keyboard steering: units per second toward full lock (0 -> 1 in about 0.17 s)
  KEY_RETURN: 12,  // keyboard steering: units per second back to center
});

/** Drag offset in game px -> steering -1..1 (dead zone + response curve). */
export function steerCurve(dx, cfg = TOUCH) {
  const a = Math.abs(dx);
  if (a <= cfg.DEADZONE) return 0;
  let x = (a - cfg.DEADZONE) / (cfg.RANGE - cfg.DEADZONE);
  if (x > 1) x = 1;
  const y = x * (1 - cfg.EXPO + cfg.EXPO * x);
  return dx < 0 ? -y : y;
}

/** true when a touch was short and still enough to count as a tap. */
export const isQuickTap = (ms, maxMovePx, cfg = TOUCH) => ms < cfg.TAP_MS && maxMovePx < cfg.TAP_PX;

/** Moves `v` toward `target` by at most `rate * dt` (keyboard steering ramp). */
export function rampToward(v, target, rate, dt) {
  const step = rate * dt;
  if (v < target) return Math.min(target, v + step);
  if (v > target) return Math.max(target, v - step);
  return v;
}

export function createInput({ surface, itemButton, powerButton = null, unitPx, onTap, tapToUseItem = true, now = () => performance.now() }) {
  const state = { steer: 0, useItem: false, usePower: false };
  let flicked = false, refY = 0, refT = 0;
  let steerId = null, originX = 0, downX = 0, downT = 0, maxMove = 0, keyL = false, keyR = false, keySteer = 0;
  const STEP = 1 / 60;   // read() is called once per fixed simulation step

  function down(e) {
    if (e.target && e.target.closest && e.target.closest('button, input, a')) return;
    onTap && onTap();
    if (steerId !== null) { state.useItem = true; return; }   // second finger anywhere: use the item
    steerId = e.pointerId; originX = downX = e.clientX; downT = now(); maxMove = 0;
    flicked = false; refY = e.clientY || 0; refT = downT;
    try { surface.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
  }
  function move(e) {
    if (e.pointerId !== steerId) return;
    const u = unitPx();
    const r = TOUCH.RANGE * u;
    const moved = Math.abs(e.clientX - downX) / u, y = e.clientY || 0;
    // upward flick, also in the middle of a drag: measured from the lowest recent point
    if (y > refY || now() - refT > TOUCH.FLICK_MS) { refY = y; refT = now(); }
    else if (!flicked && (refY - y) / u > TOUCH.FLICK_PX) { flicked = true; state.usePower = true; maxMove = 99; }
    if (moved > maxMove) maxMove = moved;
    // slide the origin so reversing direction responds right away after full lock
    if (e.clientX - originX > r) originX = e.clientX - r; else if (e.clientX - originX < -r) originX = e.clientX + r;
    state.steer = steerCurve((e.clientX - originX) / u);
  }
  function up(e) {
    if (e.pointerId !== steerId) return;
    steerId = null; state.steer = 0;
    if (tapToUseItem && e.type === 'pointerup' && isQuickTap(now() - downT, maxMove)) state.useItem = true;
  }
  function item(e) { e.preventDefault(); e.stopPropagation(); state.useItem = true; onTap && onTap(); }
  function power(e) { e.preventDefault(); e.stopPropagation(); state.usePower = true; }
  function key(e, isDown) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyL = isDown;
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyR = isDown;
    else if (e.key === ' ') { if (isDown && !e.repeat) { state.useItem = true; onTap && onTap(); } }
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { if (isDown && !e.repeat) state.usePower = true; }
    else return;
    if (isDown && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) onTap && onTap();
    e.preventDefault();
  }
  const kd = (e) => key(e, true), ku = (e) => key(e, false);

  surface.addEventListener('pointerdown', down);
  surface.addEventListener('pointermove', move);
  surface.addEventListener('pointerup', up);
  surface.addEventListener('pointercancel', up);
  itemButton.addEventListener('pointerdown', item);
  if (powerButton) powerButton.addEventListener('pointerdown', power);
  addEventListener('keydown', kd);
  addEventListener('keyup', ku);

  return {
    /** Reads the current input (call once per fixed step); useItem is consumed. The keyboard wins while in use. */
    read(out) {
      const target = keyL !== keyR ? (keyL ? -1 : 1) : 0;
      const rate = target === 0 || keySteer * target < 0 ? TOUCH.KEY_RETURN : TOUCH.KEY_RAMP;   // quick back to center
      keySteer = rampToward(keySteer, target, rate, STEP);
      out.steer = target !== 0 || keySteer !== 0 ? keySteer : state.steer;
      out.useItem = state.useItem; state.useItem = false;
      out.usePower = state.usePower; state.usePower = false;
      out.held = target !== 0 || steerId !== null;   // the finger (or key) is still down: keeps a drift alive
      return out;
    },
    reset() { state.steer = 0; state.useItem = state.usePower = false; steerId = null; keyL = keyR = false; keySteer = 0; },
  };
}
