// One-finger steering (horizontal drag relative to where the finger landed) + multitouch item button + keyboard.
export function createInput({ surface, itemButton, unitPx, onTap }) {
  const state = { steer: 0, useItem: false };
  let steerId = null, originX = 0, keyL = false, keyR = false;
  const RANGE = 26;   // game px of drag for full lock

  const range = () => RANGE * unitPx();
  function down(e) {
    if (e.target.closest && e.target.closest('button, input, a')) return;
    onTap && onTap();
    if (steerId !== null) return;
    steerId = e.pointerId; originX = e.clientX;
    try { surface.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
  }
  function move(e) {
    if (e.pointerId !== steerId) return;
    const r = range();
    let dx = e.clientX - originX;
    // slide the origin so reversing direction responds right away after full lock
    if (dx > r) { originX = e.clientX - r; dx = r; } else if (dx < -r) { originX = e.clientX + r; dx = -r; }
    state.steer = dx / r;
  }
  function up(e) {
    if (e.pointerId !== steerId) return;
    steerId = null; state.steer = 0;
  }
  function item(e) { e.preventDefault(); e.stopPropagation(); state.useItem = true; onTap && onTap(); }
  function key(e, isDown) {
    if (e.key === 'ArrowLeft' || e.key === 'a') keyL = isDown;
    else if (e.key === 'ArrowRight' || e.key === 'd') keyR = isDown;
    else if (e.key === ' ' || e.key === 'ArrowUp') { if (isDown && !e.repeat) { state.useItem = true; onTap && onTap(); } }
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
  addEventListener('keydown', kd);
  addEventListener('keyup', ku);

  return {
    /** Reads the current input; useItem is consumed. Keyboard overrides touch when pressed. */
    read(out) {
      out.steer = keyL !== keyR ? (keyL ? -1 : 1) : state.steer;
      out.useItem = state.useItem; state.useItem = false;
      return out;
    },
    reset() { state.steer = 0; state.useItem = false; steerId = null; keyL = keyR = false; },
  };
}
