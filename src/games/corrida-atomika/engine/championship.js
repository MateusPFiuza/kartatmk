// Championship: the player + 7 CPUs drawn from the other enabled characters, kept for all three phases.
import { shuffleInPlace } from './rng.js';
import { buildTrack } from './track.js';
import { createRace, raceResults } from './race.js';
import { addResults, sortStandings } from './scoring.js';
import { enabledCharacters } from './stats.js';

export const FIELD_SIZE = 8;

/** Global physics merged with the phase's optional overrides. */
export function phasePhysics(data, phase) {
  const g = data.phases.physics, o = phase.physics || {};
  return { ...g, ...o, formulas: { ...(g.formulas || {}), ...(o.formulas || {}) } };
}

export function pickRoster(characters, playerId, rng, size = FIELD_SIZE) {
  const pool = enabledCharacters(characters);
  const player = pool.find((c) => c.id === playerId) || null;
  const others = shuffleInPlace(pool.filter((c) => c !== player), rng);
  const roster = others.slice(0, player ? size - 1 : size);
  if (player) roster.push(player);   // player starts at the back of the grid
  return roster;
}

export function createChampionship({ data, playerId, rng }) {
  const roster = pickRoster(data.characters, playerId, rng);
  return { data, rng, roster, playerId, phaseIndex: 0, standings: new Map(), history: [] };
}

export function startPhase(champ, { autopilot = false } = {}) {
  const { data, rng, roster } = champ;
  const phase = data.phases.phases[champ.phaseIndex];
  const track = buildTrack(phase);
  // CPUs start in random grid order; the player always starts last
  const grid = shuffleInPlace(roster.filter((c) => c.id !== champ.playerId), rng);
  const player = roster.find((c) => c.id === champ.playerId);
  if (player) grid.push(player);
  const playerIndex = player && !autopilot ? grid.length - 1 : -1;
  return createRace({
    phase, track, roster: grid, playerIndex, physics: phasePhysics(data, phase),
    cpuSkill: data.phases.cpuSkills[phase.cpuSkill], itemsCfg: data.items, rng,
  });
}

export function finishPhase(champ, race) {
  const results = raceResults(race);
  addResults(champ.standings, results, champ.data.points);
  champ.history.push(results);
  champ.phaseIndex++;
  return results;
}

export const championshipOver = (champ) => champ.phaseIndex >= champ.data.phases.phases.length;
export const standingsList = (champ) => sortStandings(champ.standings);
