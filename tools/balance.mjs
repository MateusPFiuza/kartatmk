// Balance test: N CPU-only races per phase (8 karts drawn from the 9 characters). Each character's mean finishing
// position must stay within +/-0.6 of the overall mean. Usage: node tools/balance.mjs [racesPerPhase] [--json]
import { loadData } from './load-data.mjs';
import { createRng } from '../src/games/corrida-atomika/engine/rng.js';
import { pickRoster, phasePhysics } from '../src/games/corrida-atomika/engine/championship.js';
import { buildTrack } from '../src/games/corrida-atomika/engine/track.js';
import { createRace, stepRace, raceResults, DONE } from '../src/games/corrida-atomika/engine/race.js';

export function runBalance(data, racesPerPhase = 300, seed = 2026, only = null) {
  const rng = createRng(seed);
  const report = [];
  for (const phase of data.phases.phases) {
    if (only && phase.id !== only) continue;
    const sum = new Map(), cnt = new Map();
    let timeSum = 0, winTime = 0;
    for (let r = 0; r < racesPerPhase; r++) {
      const roster = pickRoster(data.characters, null, rng);
      const race = createRace({ phase, track: buildTrack(phase), roster, playerIndex: -1, physics: phasePhysics(data, phase),
        cpuSkill: data.phases.cpuSkills[phase.cpuSkill], itemsCfg: data.items, rng });
      while (race.state !== DONE) { stepRace(race, 1 / 60, null); race.eventCount = 0; }
      const res = raceResults(race);
      winTime += res[0].time;
      for (const x of res) { sum.set(x.charId, (sum.get(x.charId) || 0) + x.position); cnt.set(x.charId, (cnt.get(x.charId) || 0) + 1); timeSum += x.time; }
    }
    const means = [...sum.keys()].map((id) => ({ id, mean: sum.get(id) / cnt.get(id), races: cnt.get(id) }));
    const overall = means.reduce((s, m) => s + m.mean * m.races, 0) / means.reduce((s, m) => s + m.races, 0);
    for (const m of means) m.delta = m.mean - overall;
    means.sort((a, b) => a.mean - b.mean);
    report.push({ phase: phase.id, overall, winnerTime: winTime / racesPerPhase, avgTime: timeSum / (racesPerPhase * 8), means,
      ok: means.every((m) => Math.abs(m.delta) <= 0.6) });
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = Number(process.argv[2]) || 300;
  const report = runBalance(loadData(), n);
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
  else for (const p of report) {
    console.log(`\n${p.phase}: média geral ${p.overall.toFixed(2)}, tempo do vencedor ${p.winnerTime.toFixed(1)} s, tempo médio ${p.avgTime.toFixed(1)} s ${p.ok ? 'OK' : 'FORA'}`);
    for (const m of p.means) console.log(`  ${m.id.padEnd(26)} ${m.mean.toFixed(2)} (${m.delta >= 0 ? '+' : ''}${m.delta.toFixed(2)})  ${m.races} corridas`);
  }
  process.exitCode = report.every((p) => p.ok) ? 0 : 1;
}
