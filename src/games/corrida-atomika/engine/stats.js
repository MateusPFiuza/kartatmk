// Character stats (1..5) -> physical values. Formulas from the game spec; tuning bases live in phases.json "physics".
export const STAT_KEYS = Object.freeze(['speed', 'accel', 'control', 'resist']);

// Default coefficients [a, b] (value = a + b * stat) are the ones in the game spec; physics.formulas may override them.
export const SPEC_FORMULAS = Object.freeze({
  speed: [0.94, 0.02], accel: [0.8, 0.1], control: [0.85, 0.07], retain: [0.45, 0.07], stun: [1.2, -0.12],
});

// Extra effects of Resistance that are not in the spec (a sturdy kart):
// bump: share of a kart-to-kart bump a kart takes (speed loss and push);
// rough: share of the slowdown it takes off track and in dust.
export const EXTRA_FORMULAS = Object.freeze({ bump: [1.3, -0.1], rough: [1.15, -0.05] });

export function deriveStats(stats, physics) {
  const s = stats;
  const F = { ...SPEC_FORMULAS, ...EXTRA_FORMULAS, ...(physics.formulas || {}) };
  const lin = (key, v) => F[key][0] + F[key][1] * v;
  return {
    maxSpeed: physics.baseSpeed * lin('speed', s.speed),
    accel: physics.accelBase * lin('accel', s.accel),
    lateral: physics.lateralBase * lin('control', s.control),
    retain: lin('retain', s.resist),
    stunSeconds: lin('stun', s.resist),
    bumpTake: Math.max(0.2, lin('bump', s.resist)),
    roughTake: Math.max(0.2, lin('rough', s.resist)),
  };
}

/** Validates a character entry; returns a list of problems (empty = ok). */
export function validateCharacter(c) {
  const errors = [];
  if (!c || typeof c.id !== 'string' || !c.id) errors.push('id ausente');
  if (!c || typeof c.name !== 'string' || !c.name) errors.push('name ausente');
  const st = c && c.stats;
  if (!st) { errors.push('stats ausente'); return errors; }
  let sum = 0;
  for (const k of STAT_KEYS) {
    const v = st[k];
    if (!Number.isInteger(v) || v < 1 || v > 5) errors.push(`${k} fora de 1..5`);
    else sum += v;
  }
  if (sum !== 14) errors.push(`soma dos stats = ${sum} (esperado 14)`);
  return errors;
}

export const enabledCharacters = (list) => list.filter((c) => c && c.enabled !== false);
