// Balance test: N CPU-only races per phase (8 karts drawn from the 9 characters). Each character's mean finishing
// position must stay within +/-0.6 of the overall mean. Usage: node tools/balance.mjs [racesPerPhase] [--json]
import { loadData } from './load-data.mjs';
import { createRng } from '../src/games/corrida-atomika/engine/rng.js';
import { pickRoster, phasePhysics } from '../src/games/corrida-atomika/engine/championship.js';
import { buildTrack } from '../src/games/corrida-atomika/engine/track.js';
import { createRace, stepRace, raceResults, DONE, RUNNING } from '../src/games/corrida-atomika/engine/race.js';
import { AIM } from '../src/games/corrida-atomika/engine/moves.js';
import { aiControl, aiUseItem } from '../src/games/corrida-atomika/engine/ai.js';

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

// Simulated human players: the player kart is driven by the CPU logic with a weaker or stronger skill profile plus
// a slow and shaky thumb, through the same touch steering a person uses. Tunes the difficulty: each phase harder than the last.
export const PLAYER_PROFILES = {
  iniciante: { thumb: 55, steerGain: 1.6, reaction: 3.5, laneSpread: 0.3, lineSkill: 0, hazardSkill: 0.3, boxSeek: 0.15, itemUse: 0.5, startBoostChance: 0, noise: 0.45, driftSkill: 0.15, trick: 0.1 },
  medio: { thumb: 95, steerGain: 2.5, reaction: 6, laneSpread: 0.3, lineSkill: 0.4, hazardSkill: 0.6, boxSeek: 0.4, itemUse: 0.8, startBoostChance: 0.3, noise: 0.2, driftSkill: 0.5, trick: 0.5 },
  bom: { thumb: 170, steerGain: 3.6, reaction: 11, laneSpread: 0.2, lineSkill: 0.85, hazardSkill: 0.9, boxSeek: 0.8, itemUse: 1, startBoostChance: 0.9, noise: 0.06, driftSkill: 0.9, trick: 0.95 },
};

export function runPlayerSim(data, profileName, racesPerPhase = 100, seed = 7, only = null) {
  const prof = PLAYER_PROFILES[profileName];
  const rng = createRng(seed), noiseRng = createRng(seed * 31 + 5);
  const enabled = data.characters.filter((c) => c.enabled !== false);
  const report = [];
  const inp = { steer: 0, useItem: false, usePower: false, held: true, aim: true, move: 0 };
  for (const phase of data.phases.phases) {
    if (only && phase.id !== only) continue;
    let wins = 0, podium = 0, posSum = 0, winTime = 0, playerTime = 0, hits = 0, offTrack = 0, steps = 0;
    for (let r = 0; r < racesPerPhase; r++) {
      const me = enabled[r % enabled.length];
      const roster = pickRoster(data.characters, me.id, rng);
      const race = createRace({ phase, track: buildTrack(phase), roster, playerIndex: roster.length - 1, physics: phasePhysics(data, phase),
        cpuSkill: data.phases.cpuSkills[phase.cpuSkill], itemsCfg: data.items, rng });
      const k = race.karts[race.playerIndex];
      if (noiseRng.next() < prof.startBoostChance) race.countdown = Math.min(race.countdown, 3);
      let tapped = false, noise = 0;
      while (race.state !== DONE) {
        inp.move = 0; inp.held = true; inp.useItem = inp.usePower = false;
        if (race.state !== RUNNING) {
          if (!tapped && race.countdown < 0.2 && noiseRng.next() < prof.startBoostChance) { race.karts[race.playerIndex].startTapped = false; tapStartSafe(race); tapped = true; }
          else if (!tapped && race.countdown < 0.2) tapped = true;
        } else if (!k.finished) {
          aiControl(race, k, 1 / 60, prof);
          noise += (-noise * 1.5 + (noiseRng.next() - 0.5) * 6) / 60;   // Ornstein-Uhlenbeck wobble
          const pull = k.ai.drift && !k.driftDir ? k.ai.drift * 30 : 0;   // quer derrapar: puxa para dentro da curva
          const want = ((k.ai.tx ?? 0) + pull + noise * prof.noise * 40 - k.aimX) / AIM.GAIN;
          inp.move = Math.max(-prof.thumb, Math.min(prof.thumb, want * prof.reaction)) / 60;
          inp.held = !(k.driftDir && !k.ai.drift);
          if (k.item) { k.isPlayer = false; aiUseItem(race, k, 1 / 60, prof); k.isPlayer = true; }
          inp.usePower = k.light >= 1 && noiseRng.next() < 0.02;
          if (k.air && !k.tricked && k.vz < 40 && k.vz > 34) inp.useItem = noiseRng.next() < prof.trick;
          steps++; if (k.offTrack) offTrack++;
        }
        stepRace(race, 1 / 60, inp);
        for (let e = 0; e < race.eventCount; e++) if (race.events[e].type === 'hit' && race.events[e].k === k.i) hits++;
        race.eventCount = 0;
        if (k.finished && race.finishedCount < race.karts.length && race.t > k.finishTime + 12) break;
      }
      const res = raceResults(race);
      const mine = res.find((x) => x.isPlayer);
      posSum += mine.position; if (mine.position === 1) wins++; if (mine.position <= 3) podium++;
      winTime += res[0].time; playerTime += mine.time;
    }
    report.push({ phase: phase.id, profile: profileName, winPct: 100 * wins / racesPerPhase, podiumPct: 100 * podium / racesPerPhase,
      meanPos: posSum / racesPerPhase, winnerTime: winTime / racesPerPhase, playerTime: playerTime / racesPerPhase,
      hitsPerRace: hits / racesPerPhase, offTrackPct: 100 * offTrack / Math.max(1, steps) });
  }
  return report;
}

function tapStartSafe(race) {
  const k = race.karts[race.playerIndex];
  if (race.countdown <= race.physics.startWindowSeconds) k.boostT = -1;
  k.startTapped = true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = Number(process.argv[2]) || 300;
  const pIdx = process.argv.indexOf('--player');
  if (pIdx > 0) {
    const names = process.argv[pIdx + 1] ? process.argv[pIdx + 1].split(',') : Object.keys(PLAYER_PROFILES);
    for (const name of names) {
      const sIdx = process.argv.indexOf('--seed');
      for (const p of runPlayerSim(loadData(), name, Number(process.argv[2]) || 90, sIdx > 0 ? Number(process.argv[sIdx + 1]) : 7)) {
        console.log(`${name.padEnd(9)} ${p.phase.padEnd(10)} vitória ${p.winPct.toFixed(0).padStart(3)}%  pódio ${p.podiumPct.toFixed(0).padStart(3)}%  posição ${p.meanPos.toFixed(2)}  vencedor ${p.winnerTime.toFixed(1)} s  jogador ${p.playerTime.toFixed(1)} s  batidas ${p.hitsPerRace.toFixed(1)}  fora ${p.offTrackPct.toFixed(1)}%`);
      }
    }
    process.exit(0);
  }
  const sIdx = process.argv.indexOf('--seed');
  const seed = sIdx > 0 ? Number(process.argv[sIdx + 1]) : 2026;
  const report = runBalance(loadData(), n, seed);
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
  else for (const p of report) {
    console.log(`\n${p.phase}: média geral ${p.overall.toFixed(2)}, tempo do vencedor ${p.winnerTime.toFixed(1)} s, tempo médio ${p.avgTime.toFixed(1)} s ${p.ok ? 'OK' : 'FORA'}`);
    for (const m of p.means) console.log(`  ${m.id.padEnd(26)} ${m.mean.toFixed(2)} (${m.delta >= 0 ? '+' : ''}${m.delta.toFixed(2)})  ${m.races} corridas`);
  }
  process.exitCode = report.every((p) => p.ok) ? 0 : 1;
}
