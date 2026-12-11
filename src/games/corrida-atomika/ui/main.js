// App layer: screens, main loop, input, audio and ranking. The engine (../engine) knows nothing about the DOM.
import { loadData, loadAssets, paintFrame } from './assets.js';
import { createInput } from './input.js';
import { saveLocal, topLocal, remoteEnabled, saveRemote, topRemote } from './ranking.js';
import { createRenderer, W, H } from '../render/renderer.js';
import { createPodium } from '../render/podium.js';
import { createAudio } from '../audio/audio.js';
import { createRng } from '../engine/rng.js';
import { enabledCharacters, STAT_KEYS } from '../engine/stats.js';
import { createChampionship, startPhase, finishPhase, championshipOver, standingsList, pickRoster, phasePhysics } from '../engine/championship.js';
import { buildTrack } from '../engine/track.js';
import { createRace, stepRace, tapStart, forceFinish, COUNTDOWN, RUNNING, DONE } from '../engine/race.js';
import { aiControl, aiUseItem } from '../engine/ai.js';
import { pointsFor } from '../engine/scoring.js';

const params = new URLSearchParams(location.search);
const AUTOPILOT = params.get('autopilot') === '1';                       // test hook: the player kart drives itself
const TIME_SCALE = Math.max(1, Math.min(10, Number(params.get('speed')) || 1));   // test hook: faster simulation
const SEED = Number(params.get('seed')) || (Date.now() & 0xffffff);
const DT = 1 / 60;
const STAT_LABELS = { speed: 'Velocidade', accel: 'Aceleração', control: 'Controle', resist: 'Resistência' };
const ITEM_NAMES = { turbo: 'Turbo Foguete', shield: 'Escudo de Luz', comet: 'Cometa', blackhole: 'Mini Buraco Negro', pulse: 'Pulso Solar' };

const $ = (s) => document.querySelector(s);
const stage = $('#stage'), canvas = $('#game');
const stats = { fps: 0, frames: 0, slowFrames: 0, screen: 'loading' };
globalThis.__corrida = stats;   // read by the e2e and performance tests

let data, assets, renderer, podium, audio, input, rng;
let mode = 'menu';            // menu | race | podium
let champ = null, race = null, demo = null, selected = null;
let paused = false, acc = 0, last = 0, afterFinish = 0, lastItem = undefined, toastT = 0;
let fpsT = 0, fpsN = 0;
const inp = { steer: 0, useItem: false };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// ---------- layout: integer scale of the 180x320 canvas (device pixels), DPR capped at 2 ----------
function layout() {
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const dev = Math.max(1, Math.floor(Math.min(innerWidth * dpr / W, innerHeight * dpr / H)));
  document.documentElement.style.setProperty('--px', `${dev / dpr}px`);
}
const unitPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 2;

// ---------- screens ----------
const SCREENS = ['loading', 'title', 'select', 'intro', 'pause', 'results', 'standings', 'podium', 'ranking'];
let rankingReturn = 'title';
function show(name) {
  for (const s of SCREENS) $(`#scr-${s}`).hidden = s !== name;
  $('#hud').hidden = !(name === 'race' || name === 'pause');
  stats.screen = name;
  const focusable = name !== 'race' && $(`#scr-${name} .btn.primary`);
  if (focusable && document.activeElement !== focusable && matchMedia('(hover: hover)').matches) focusable.focus({ preventScroll: true });
}

function portrait(char, size = 'small') {
  const div = document.createElement('div');
  div.className = 'portrait' + (size === 'big' ? ' big' : '');
  const c = document.createElement('canvas');
  if (paintFrame(c, assets.atlas, `portrait_${char.id}`)) div.append(c);
  else { div.textContent = char.initials || char.name.slice(0, 2).toUpperCase(); div.style.background = char.kartColor; }
  return div;
}

function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

// ---------- character select ----------
function buildSelect() {
  const grid = $('#sel-grid');
  grid.replaceChildren();
  const list = enabledCharacters(data.characters);
  for (const ch of list) {
    const b = document.createElement('button');
    b.className = 'slot'; b.type = 'button';
    b.setAttribute('role', 'radio'); b.setAttribute('aria-label', ch.name);
    b.dataset.id = ch.id;
    const c = document.createElement('canvas');
    if (paintFrame(c, assets.atlas, `portrait_${ch.id}`)) b.append(c);
    else { b.textContent = ch.initials; b.style.background = ch.kartColor; }
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = ch.shortName || ch.name;
    b.append(nm);
    b.addEventListener('click', () => { audio.sfx('click'); selectChar(ch); });
    grid.append(b);
  }
  selectChar(list.find((c) => c.id === lsGet('corrida-atomika:last-char')) || list[0]);
}
function selectChar(ch) {
  selected = ch;
  for (const b of $('#sel-grid').children) b.setAttribute('aria-checked', String(b.dataset.id === ch.id));
  $('#sel-portrait').replaceWith(Object.assign(portrait(ch, 'big'), { id: 'sel-portrait' }));
  $('#sel-name').textContent = ch.name;
  const dl = $('#sel-stats'); dl.replaceChildren();
  for (const k of STAT_KEYS) {
    const dt = document.createElement('dt'); dt.textContent = STAT_LABELS[k];
    const dd = document.createElement('dd'); dd.setAttribute('aria-label', `${STAT_LABELS[k]} ${ch.stats[k]} de 5`);
    for (let i = 1; i <= 5; i++) { const b = document.createElement('i'); if (i <= ch.stats[k]) b.className = 'on'; dd.append(b); }
    dl.append(dt, dd);
  }
}

// ---------- championship flow ----------
function newChampionship() {
  rng = createRng(SEED + Math.floor(Math.random() * 1e6));
  champ = createChampionship({ data, playerId: selected.id, rng });
  lsSet('corrida-atomika:last-char', selected.id);
  showIntro();
}

function showIntro() {
  const ph = data.phases.phases[champ.phaseIndex];
  $('#intro-tag').textContent = `Fase ${champ.phaseIndex + 1} de ${data.phases.phases.length}`;
  $('#intro-name').textContent = ph.name;
  $('#intro-diff').textContent = `Dificuldade: ${ph.difficulty}`;
  $('#intro-tip').textContent = ph.tip;
  // preview: the new track behind the card
  race = startPhase(champ);
  renderer.setPhase(ph, race.track);
  mode = 'intro';
  audio.playMusic(ph.music);
  show('intro');
}

function beginRace() {
  input.reset();
  globalThis.__corridaFastForward = false;
  race = startPhase(champ);
  race.playerAutoItem = params.get('autoitem') === '1' || lsGet('corrida-atomika:auto-item') === '1';   // optional aid
  renderer.setPhase(race.phase, race.track);
  acc = 0; afterFinish = 0; lastItem = undefined; paused = false;
  setItemButton(null);
  mode = 'race';
  show('race');
}

function endRace() {
  const results = finishPhase(champ, race);
  const meIdx = results.findIndex((r) => r.charId === champ.playerId);
  $('#res-title').textContent = `${race.phase.name}: ${meIdx + 1}º lugar`;
  const ol = $('#res-table'); ol.replaceChildren();
  for (const r of results) ol.append(row(r.position + 'º', charById(r.charId), fmtTime(r.time), `+${pointsFor(r.position, data.points)}`, '', r.charId === champ.playerId));
  mode = 'menu-race';
  audio.sfx(meIdx === 0 ? 'victory' : 'finish');
  show('results');
}

function row(pos, ch, sub, pts, ptsSub, me) {
  const li = document.createElement('li');
  if (me) li.className = 'me';
  const p = document.createElement('span'); p.className = 'pos'; p.textContent = pos;
  const n = document.createElement('span'); n.className = 'nm'; n.textContent = ch.shortName || ch.name;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; n.append(s); }
  const t = document.createElement('span'); t.className = 'pts'; t.textContent = pts;
  if (ptsSub) { const s = document.createElement('small'); s.textContent = ptsSub; t.append(s); }
  li.append(p, portrait(ch), n, t);
  return li;
}
const charById = (id) => data.characters.find((c) => c.id === id);

function showStandings() {
  const list = standingsList(champ);
  const done = championshipOver(champ);
  $('#std-sub').textContent = done ? 'Resultado final após as 3 fases' : `Após a fase ${champ.phaseIndex} de ${data.phases.phases.length}`;
  const ol = $('#std-table'); ol.replaceChildren();
  list.forEach((s, i) => ol.append(row(`${i + 1}º`, charById(s.charId), `tempo ${fmtTime(s.time)}`, `${s.points} pts`, s.last ? `+${s.last}` : '+0', s.charId === champ.playerId)));
  $('#btn-next').textContent = done ? 'Ver pódio' : 'Próxima fase';
  show('standings');
}

function showPodium() {
  const list = standingsList(champ);
  podium.start(list.slice(0, 3).map((s) => ({ char: charById(s.charId), points: s.points })));
  const myPos = list.findIndex((s) => s.charId === champ.playerId) + 1;
  const me = list[myPos - 1];
  const band = $('#pod-band');
  band.hidden = myPos <= 3;
  band.textContent = `Você ficou em ${myPos}º lugar com ${me.points} pontos`;
  $('#pod-actions').hidden = true;
  mode = 'podium';
  audio.stopMusic();
  audio.sfx('victory');
  show('podium');
  pendingEntry = { name: lsGet('corrida-atomika:name') || '', charId: champ.playerId, points: me.points, time: me.time, date: new Date().toISOString() };
}
let pendingEntry = null;

async function showRanking(from) {
  rankingReturn = from;
  const form = $('#rank-form');
  form.hidden = !pendingEntry;
  if (pendingEntry) $('#rank-name').value = pendingEntry.name;
  await fillRanking();
  show('ranking');
}
async function fillRanking() {
  let list = null, note = 'Ranking salvo neste aparelho.';
  if (remoteEnabled()) {
    try { list = await topRemote(10); note = 'Ranking geral do evento.'; } catch { list = null; }
  }
  if (!list) list = topLocal(10);
  const ol = $('#rank-table'); ol.replaceChildren();
  if (!list.length) { const li = document.createElement('li'); li.textContent = 'Ninguém no ranking ainda. Seja o primeiro!'; li.style.display = 'block'; ol.append(li); }
  list.forEach((e, i) => {
    const ch = charById(e.charId) || { id: e.charId, name: e.charId, initials: '?', kartColor: '#555' };
    ol.append(row(`${i + 1}º`, { ...ch, shortName: e.name || 'Piloto' }, `${ch.shortName || ch.name} · ${fmtTime(e.time)}`, `${e.points} pts`, '', false));
  });
  $('#rank-note').textContent = note;
}

// ---------- HUD helpers ----------
function setItemButton(id) {
  const btn = $('#btn-item');
  btn.classList.toggle('empty', !id);
  btn.setAttribute('aria-label', id ? `Usar ${ITEM_NAMES[id]}` : 'Sem item');
  const c = $('#item-icon');
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (id && !paintFrame(c, assets.atlas, `item_${id}`)) { c.width = 16; c.height = 16; g.fillStyle = '#ffd23f'; g.fillRect(3, 3, 10, 10); }
}
function toast(msg) { $('#toast').textContent = msg; toastT = 1.2; }

function handleEvents(r) {
  const me = r.playerIndex;
  for (let i = 0; i < r.eventCount; i++) {
    const e = r.events[i];
    const mine = e.k === me && me >= 0;
    switch (e.type) {
      case 'count': audio.sfx('count'); break;
      case 'go': audio.sfx('go'); break;
      case 'startboost': if (mine) { audio.sfx('startboost'); toast('Largada perfeita!'); } break;
      case 'pickup': if (mine) { audio.sfx('pickup'); toast(ITEM_NAMES[r.karts[me].item] || 'Item!'); } renderer.burst(e.d, e.x, '#ffe28a', 8); break;
      case 'boxbreak': if (mine) audio.sfx('boxbreak'); renderer.burst(e.d, e.x, '#ffe28a', 5); break;
      case 'use': {
        const name = ['turbo', 'shield', 'comet', 'blackhole', 'pulse'][e.x];
        if (mine || name === 'pulse') audio.sfx(name);
        if (name === 'pulse' && !mine) toast('Pulso Solar!');
        break;
      }
      case 'pad': if (mine) audio.sfx('pad'); break;
      case 'hit': {
        const k = r.karts[e.k];
        renderer.burst(k.d, k.x, '#ffffff', 10, 80);
        if (mine) { audio.sfx('hit'); renderer.shake(0.3); toast(['Batida!', 'Atingido pelo Cometa!', 'Buraco Negro!', 'Asteroide!'][e.x]); }
        break;
      }
      case 'shieldblock': if (mine) { audio.sfx('shieldblock'); toast('Escudo protegeu!'); } break;
      case 'pulsed': if (mine) { audio.sfx('pulsed'); toast('Pulso Solar: mais devagar!'); } break;
      case 'bump': if (mine) audio.sfx('bump'); break;
      case 'finish': if (mine) audio.sfx('finish'); break;
      default: break;
    }
  }
  r.eventCount = 0;
}

// ---------- main loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.1, (now - (last || now)) / 1000);
  last = now;
  fpsT += realDt; fpsN++;
  if (fpsT >= 1) { stats.fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  stats.frames++;
  if (realDt > 1 / 40) stats.slowFrames++;
  if (toastT > 0 && (toastT -= realDt) <= 0) $('#toast').textContent = '';

  if (mode === 'race' && race) {
    if (!paused) {
      acc += realDt * (globalThis.__corridaFastForward ? 10 : TIME_SCALE);   // fast-forward hook: tests only
      const me = race.karts[race.playerIndex];
      if (me.finished && race.state !== DONE) { afterFinish += realDt; if (afterFinish > 2.5) acc += realDt * 6; }
      let steps = 0;
      while (acc >= DT && steps < 60) {
        input.read(inp);
        if (AUTOPILOT && race.state === RUNNING && !me.finished) {
          aiControl(race, me, DT); inp.steer = me.steer;
          if (me.item) { me.isPlayer = false; aiUseItem(race, me, DT); me.isPlayer = true; }
        }
        stepRace(race, DT, inp);
        acc -= DT; steps++;
        if (race.state === DONE) break;
      }
      if (afterFinish > 12 && race.state !== DONE) forceFinish(race);
      handleEvents(race);
      if (me.item !== lastItem) { lastItem = me.item; setItemButton(me.item); }
    }
    renderer.draw(race, race.karts[race.playerIndex], race.t, paused ? 0 : realDt);
    if (race.state === DONE && !paused && afterFinish > 0.5) endRace();
    else if (race.state === DONE) afterFinish += realDt;
  } else if (mode === 'podium') {
    podium.draw(realDt);
    if (podium.done() && $('#pod-actions').hidden) $('#pod-actions').hidden = false;
  } else if ((mode === 'intro' || mode === 'menu-race') && race) {
    renderer.draw(race, race.karts[race.playerIndex], race.t, realDt, false);
  } else if (demo) {
    // attract mode: a CPU-only race behind the menus
    for (let i = 0; i < 1; i++) { stepRace(demo, DT, null); demo.eventCount = 0; }
    if (demo.state === DONE || demo.t > 40) startDemo();
    renderer.draw(demo, demo.karts[demo.order[0]], demo.t, realDt, false);
  }
}

function startDemo(phaseIdx = 0) {
  const ph = data.phases.phases[phaseIdx];
  const r = createRng(SEED);
  demo = createRace({ phase: ph, track: buildTrack(ph), roster: pickRoster(data.characters, null, r), physics: phasePhysics(data, ph),
    cpuSkill: data.phases.cpuSkills.medium, itemsCfg: data.items, rng: r, startDelay: 0.01 });
  renderer.setPhase(ph, demo.track);
}

// ---------- wiring ----------
function on(act, fn) { for (const b of document.querySelectorAll(`[data-act="${act}"]`)) b.addEventListener('click', () => { audio.sfx('click'); fn(); }); }

async function boot() {
  layout();
  addEventListener('resize', layout);
  audio = createAudio({ muted: lsGet('corrida-atomika:muted') === '1' });
  const mute = $('#btn-mute');
  const syncMute = () => { mute.setAttribute('aria-pressed', String(audio.isMuted())); mute.setAttribute('aria-label', audio.isMuted() ? 'Ligar som' : 'Desligar som'); };
  syncMute();
  mute.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.isMuted()); lsSet('corrida-atomika:muted', audio.isMuted() ? '1' : '0'); syncMute(); });
  // audio starts only after the first touch / key
  const unlock = () => { audio.unlock(); if (mode !== 'race' && mode !== 'podium' && !champ) audio.playMusic('titulo'); };
  addEventListener('pointerdown', unlock, { once: true, capture: true });
  addEventListener('keydown', unlock, { once: true, capture: true });

  data = await loadData();
  assets = await loadAssets(data.phases.phases.map((p) => p.id));
  renderer = createRenderer(canvas, assets);
  podium = createPodium(canvas, assets.atlas);
  input = createInput({ surface: stage, itemButton: $('#btn-item'), unitPx,
    onTap: () => { if (mode === 'race' && race && race.state !== DONE) tapStart(race, race.playerIndex); } });

  on('play', () => { buildSelect(); show('select'); });
  on('ranking', () => showRanking(mode === 'podium' ? 'podium' : 'title'));
  on('back', () => show('title'));
  on('confirm', () => newChampionship());
  on('start', () => beginRace());
  $('#btn-pause').addEventListener('click', () => { if (mode !== 'race') return; paused = true; audio.sfx('click'); show('pause'); });
  on('resume', () => { paused = false; last = 0; show('race'); });
  on('restart', () => { champ.phaseIndex = champ.phaseIndex; beginRace(); });
  on('quit', () => { paused = false; champ = null; race = null; mode = 'menu'; startDemo(); audio.playMusic('titulo'); show('title'); });
  on('to-standings', () => showStandings());
  on('next', () => { if (championshipOver(champ)) showPodium(); else showIntro(); });
  on('restart-all', () => { buildSelect(); champ = null; mode = 'menu'; startDemo(); show('select'); });
  on('to-final-standings', () => { mode = 'menu-race'; showStandings(); });
  on('again', () => { pendingEntry = null; champ = null; mode = 'menu'; startDemo(); audio.playMusic('titulo'); buildSelect(); show('select'); });
  on('close-ranking', () => {
    if (rankingReturn === 'podium') { mode = 'podium'; show('podium'); } else show('title');
  });
  $('#rank-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pendingEntry) return;
    const name = $('#rank-name').value.trim().slice(0, 20) || 'Piloto';
    lsSet('corrida-atomika:name', name);
    const entry = { ...pendingEntry, name };
    saveLocal(entry);
    if (remoteEnabled()) { try { await saveRemote(entry); } catch { /* keeps the local copy */ } }
    pendingEntry = null;
    $('#rank-form').hidden = true;
    await fillRanking();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode === 'race' && !paused) $('#btn-pause').click(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'race' && !paused) $('#btn-pause').click(); });

  startDemo();
  show('title');
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  $('#scr-loading').innerHTML = '';
  const p = document.createElement('p'); p.textContent = 'Não foi possível carregar o jogo. Verifique a conexão e tente de novo.';
  $('#scr-loading').append(p);
});
