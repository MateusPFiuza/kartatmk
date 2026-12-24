// Item roll by race position. Weights come from items.json; Solar Pulse never rolls ahead of minPosition.
export const ITEM_IDS = Object.freeze(['turbo', 'shield', 'comet', 'blackhole', 'pulse', 'triple', 'magnet', 'nova']);

export function bracketFor(position, cfg) {
  for (const b of cfg.brackets) if (position >= b.from && position <= b.to) return b;
  return cfg.brackets[cfg.brackets.length - 1];
}

/** Effective probabilities for a position (sums to 1). */
export function itemProbabilities(position, cfg) {
  const w = bracketFor(position, cfg).weights;
  const minPulse = cfg.items.pulse.minPosition;
  let sum = 0;
  const out = {};
  for (const id of ITEM_IDS) {
    let v = Math.max(0, Number(w[id]) || 0);
    if (id === 'pulse' && position < minPulse) v = 0;
    out[id] = v; sum += v;
  }
  for (const id of ITEM_IDS) out[id] = sum > 0 ? out[id] / sum : (id === 'turbo' ? 1 : 0);
  return out;
}

/** Força do item: 0 defesa, 1 ataque e velocidade, 2 virada. A moldura do botão mostra. */
export const ITEM_TIER = Object.freeze({ shield: 0, blackhole: 0, turbo: 1, comet: 1, magnet: 1, triple: 2, pulse: 2, nova: 2 });

/** Quanto mais atrás, melhor o item: além da colocação, conta a distância até o líder. */
export function luckyPosition(position, gap, cfg, last = 8) {
  if (position <= 1) return position;
  const g = cfg.gapSteps || [];
  let p = position;
  for (const s of g) if (gap > s) p++;
  return Math.min(last, p);
}

export function rollItem(position, cfg, rng) {
  const w = bracketFor(position, cfg).weights;
  const minPulse = cfg.items.pulse.minPosition;
  let sum = 0;
  for (const id of ITEM_IDS) sum += (id === 'pulse' && position < minPulse) ? 0 : Math.max(0, Number(w[id]) || 0);
  if (sum <= 0) return 'turbo';
  let r = rng.next() * sum;
  for (const id of ITEM_IDS) {
    const v = (id === 'pulse' && position < minPulse) ? 0 : Math.max(0, Number(w[id]) || 0);
    if (r < v) return id;
    r -= v;
  }
  return 'turbo';
}
