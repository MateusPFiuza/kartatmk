// Positions, points and standings. Pure functions; no allocation in rankKarts (called every frame).

/** Sorts kart indices into `order` by race position: finished first (earlier time wins), then by distance. Sets kart.pos (1-based). */
export function rankKarts(karts, order) {
  const n = karts.length;
  for (let i = 0; i < n; i++) order[i] = i;
  for (let i = 1; i < n; i++) {
    const v = order[i];
    let j = i - 1;
    while (j >= 0 && ahead(karts[v], karts[order[j]])) { order[j + 1] = order[j]; j--; }
    order[j + 1] = v;
  }
  for (let i = 0; i < n; i++) karts[order[i]].pos = i + 1;
  return order;
}

/** true when kart a is ahead of kart b. */
export function ahead(a, b) {
  if (a.finished && b.finished) return a.finishTime < b.finishTime;
  if (a.finished !== b.finished) return a.finished;
  return a.d > b.d;
}

export const pointsFor = (position, table) => table.byPosition[position - 1] ?? 0;

/** Adds a race result list [{charId, position, time}] into standings (Map charId -> {charId, points, time, races}). */
export function addResults(standings, results, table) {
  for (const r of results) {
    const s = standings.get(r.charId) || { charId: r.charId, points: 0, time: 0, races: 0, last: 0 };
    s.last = pointsFor(r.position, table);
    s.points += s.last;
    s.time += r.time;
    s.races += 1;
    standings.set(r.charId, s);
  }
  return standings;
}

/** Overall ranking: more points first; tie -> lower total time; then id for stability. */
export function sortStandings(standings) {
  return [...standings.values()].sort((a, b) => (b.points - a.points) || (a.time - b.time) || (a.charId < b.charId ? -1 : 1));
}
