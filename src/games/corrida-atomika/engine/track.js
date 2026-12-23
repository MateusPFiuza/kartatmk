// Track geometry: curvature segments integrated into slope and centerline, sampled every STEP px.
// Rendering uses a camera aligned with the road tangent at the player (classic pseudo-3D), so straights look straight.
export const STEP = 4;
const CURVE_UNIT = 1e-4;
const EASE_PX = 140;   // curvature blends between segments over this distance
const RUNOUT = 1600;   // extra straight after the finish line (coasting + look-ahead)

export function buildTrack(phase) {
  const segs = phase.segments;
  const length = segs.reduce((s, x) => s + x.len, 0);
  const total = length + RUNOUT;
  const n = Math.ceil(total / STEP) + 2;
  const curv = new Float32Array(n);
  const slope = new Float32Array(n);
  const center = new Float32Array(n);
  const half = new Float32Array(n);
  const elev = new Float32Array(n);
  const baseHalf = phase.width / 2;

  // raw targets per sample
  const targetC = new Float32Array(n);
  const targetW = new Float32Array(n);
  let d0 = 0;
  for (const s of segs) {
    const a = Math.floor(d0 / STEP), b = Math.floor((d0 + s.len) / STEP);
    for (let i = a; i < b && i < n; i++) { targetC[i] = s.curve * CURVE_UNIT; targetW[i] = (s.width ?? phase.width) / 2; }
    d0 += s.len;
  }
  for (let i = Math.floor(length / STEP); i < n; i++) { targetC[i] = 0; targetW[i] = baseHalf; }

  // relevo: cada trecho sobe ou desce `h` px, em curva suave (só visual; a física usa as rampas)
  let hd = 0, base = 0;
  for (const g of segs) {
    const h = g.h || 0, a = Math.floor(hd / STEP), b = Math.floor((hd + g.len) / STEP);
    for (let i = a; i < b && i < n; i++) { const f = (i - a) / Math.max(1, b - a); elev[i] = base + h * f * f * (3 - 2 * f); }
    base += h; hd += g.len;
  }
  for (let i = Math.floor(length / STEP); i < n; i++) elev[i] = base;

  const k = STEP / EASE_PX;
  let c = 0, w = baseHalf, sl = 0, x = 0;
  for (let i = 0; i < n; i++) {
    c += (targetC[i] - c) * Math.min(1, k * 2.2);
    w += (targetW[i] - w) * Math.min(1, k * 1.5);
    curv[i] = c; half[i] = w;
    sl += c * STEP; slope[i] = sl;
    x += sl * STEP; center[i] = x;
  }

  const P = phase;
  const hw = (frac, d) => frac * halfAtArr(half, d);
  const boosts = (P.boosts || []).map((b) => ({ d: b.d, len: b.len, x: hw(b.x, b.d), w: b.w }));
  const dust = (P.dust || []).map((b) => ({ d: b.d, len: b.len, x: hw(b.x, b.d), w: b.w }));
  const asteroids = (P.asteroids || []).map((a) => ({ d: a.d, x0: hw(a.x, a.d), amp: hw(a.amp, a.d), speed: a.speed, phase: a.phase, x: 0, r: 9 }));
  // rampas (salto) e luzes (enchem o poder do piloto). Luzes vêm em fileiras: { d, x, to, n, gap }
  const ramps = (P.ramps || []).map((r) => ({ d: r.d, len: r.len || 34, x: hw(r.x || 0, r.d), w: r.w || phase.width }));
  const lights = [];
  for (const l of P.lights || []) {
    const cnt = l.n || 6, gap = l.gap || 34;
    for (let i = 0; i < cnt; i++) {
      const f = cnt > 1 ? i / (cnt - 1) : 0, d = l.d + i * gap;
      lights.push({ d, x: hw(l.x + ((l.to ?? l.x) - l.x) * f, d), z: l.z || 0, taken: 0 });
    }
  }
  const boxes = [];
  for (const d of P.itemRows || []) {
    for (const f of [-0.6, -0.2, 0.2, 0.6]) boxes.push({ d, x: hw(f, d), respawn: 0 });
  }
  return { length, total, n, curv, slope, center, half, elev, boosts, dust, asteroids, boxes, ramps, lights };
}

function halfAtArr(half, d) {
  const i = Math.max(0, Math.min(half.length - 1, Math.round(d / STEP)));
  return half[i];
}

function sample(arr, d) {
  let f = d / STEP;
  if (f <= 0) return arr[0];
  const last = arr.length - 1;
  if (f >= last) return arr[last];
  const i = f | 0; f -= i;
  return arr[i] + (arr[i + 1] - arr[i]) * f;
}

export const curvAt = (t, d) => sample(t.curv, d);
export const slopeAt = (t, d) => sample(t.slope, d);
export const centerAt = (t, d) => sample(t.center, d);
export const elevAt = (t, d) => sample(t.elev, d);
export const halfAt = (t, d) => sample(t.half, d);

/** Lateral screen offset of the centerline `dz` px ahead of `d`, in a camera aligned with the road at `d`. */
export function bendAhead(t, d, dz) {
  return centerAt(t, d + dz) - centerAt(t, d) - slopeAt(t, d) * dz;
}
