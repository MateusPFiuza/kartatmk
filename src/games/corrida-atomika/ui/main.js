// App layer: screens, main loop, input, audio, first-race tips and ranking. The engine (../engine) knows nothing about the DOM.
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
const TIPS_PARAM = params.get('tutorial');                                // '0' never shows the track tips, '1' always shows them
const DT = 1 / 60;
const STAT_LABELS = { speed: 'Velocidade', accel: 'Aceleração', control: 'Controle', resist: 'Resistência' };
const ITEM_NAMES = { turbo: 'Turbo Foguete', shield: 'Escudo de Luz', comet: 'Cometa', blackhole: 'Mini Buraco Negro', pulse: 'Pulso Solar' };
const ITEM_SHORT = { turbo: 'Turbo', shield: 'Escudo', comet: 'Cometa', blackhole: 'Buraco', pulse: 'Pulso' };
const ITEM_HELP = { turbo: 'Acelera muito', shield: 'Protege de um ataque', comet: 'Acerta quem está na frente',
  blackhole: 'Armadilha para quem vem atrás', pulse: 'Freia quem está na frente' };
const ITEM_IDS = ['turbo', 'shield', 'comet', 'blackhole', 'pulse'];
const K_TIPS = 'corrida-atomika:tutorial', K_NAME = 'corrida-atomika:name', K_CHAR = 'corrida-atomika:last-char', K_MUTED = 'corrida-atomika:muted';

const $ = (s) => document.querySelector(s);
const stage = $('#stage'), canvas = $('#game');
const stats = { fps: 0, frames: 0, slowFrames: 0, screen: 'loading', tip: '' };
globalThis.__corrida = stats;   // read by the e2e and performance tests
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let data, assets, renderer, podium, audio, input, rng;
let mode = 'menu';            // menu | intro | race | menu-race | podium
let champ = null, race = null, demo = null, selected = null;
let paused = false, acc = 0, last = 0, afterFinish = 0, lastItem = undefined, toastT = 0, padToastT = 0, posToastT = 0, prevPos = 99;
let fpsT = 0, fpsN = 0;
const inp = { steer: 0, useItem: false };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// ---------- layout: integer scale of the 180x320 canvas (device pixels), DPR capped at 2 ----------
function layout() {
  // the on-screen keyboard shrinks the viewport: keep the current scale while a field is being typed in
  if (document.body.classList.contains('typing')) return;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const dev = Math.max(1, Math.floor(Math.min(innerWidth * dpr / W, innerHeight * dpr / H)));
  document.documentElement.style.setProperty('--px', `${dev / dpr}px`);
}
const unitPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 2;

// ---------- screens ----------
const SCREENS = ['loading', 'title', 'howto', 'select', 'intro', 'pause', 'results', 'standings', 'podium', 'ranking'];
let rankingReturn = 'title';
function show(name) {
  for (const s of SCREENS) $(`#scr-${s}`).hidden = s !== name;
  $('#hud').hidden = !(name === 'race' || name === 'pause');
  $('#btn-mute').hidden = name === 'race' || name === 'pause' || name === 'loading';   // in the race, sound lives in the pause menu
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
  selectChar(list.find((c) => c.id === lsGet(K_CHAR)) || list[0]);
}
function selectChar(ch) {
  selected = ch;
  for (const b of $('#sel-grid').children) b.setAttribute('aria-checked', String(b.dataset.id === ch.id));
  $('#sel-portrait').replaceWith(Object.assign(portrait(ch, 'big'), { id: 'sel-portrait' }));
  $('#sel-name').textContent = ch.name;
  $('[data-act=confirm]').setAttribute('aria-label', `Correr com ${ch.name}`);
  const dl = $('#sel-stats'); dl.replaceChildren();
  for (const k of STAT_KEYS) {
    const dt = document.createElement('dt'); dt.textContent = STAT_LABELS[k];
    const dd = document.createElement('dd'); dd.setAttribute('aria-label', `${STAT_LABELS[k]} ${ch.stats[k]} de 5`);
    for (let i = 1; i <= 5; i++) { const b = document.createElement('i'); if (i <= ch.stats[k]) b.className = 'on'; dd.append(b); }
    dl.append(dt, dd);
  }
}

// ---------- first-race tips (shown on the track, at the moment they matter) ----------
// Steps: start (countdown: tap on "AGORA") -> steer (drag) -> box (arrow over the next item box) -> item (tap the button).
const tut = { on: false, step: '', t: 0, steerT: 0, wantTips: false };
const tipsDone = () => TIPS_PARAM === '0' || (TIPS_PARAM !== '1' && lsGet(K_TIPS) === 'done');

function tutStart() {
  tut.on = tut.wantTips; tut.step = 'start'; tut.t = 0; tut.steerT = 0;
  $('#tut').hidden = !tut.on;
  renderer.setMarker(null);
  if (!tut.on) return;
  setTip('');
}
function tutEnd(saved = true) {
  if (tut.on && saved) lsSet(K_TIPS, 'done');
  tut.on = false; tut.wantTips = false; tut.step = '';
  $('#tut').hidden = true;
  renderer.setMarker(null);
  stats.tip = '';
}
function setTip(html, opts = {}) {
  const el = $('#tut-text');
  if (el.innerHTML !== html) el.innerHTML = html;
  el.classList.toggle('now', !!opts.now);
  $('.tut-card').hidden = !html;
  $('#tut-finger').hidden = !opts.finger;
  $('#tut-arrow').hidden = !opts.arrow;
  stats.tip = html ? tut.step : '';
}
function tutNext(step) { tut.step = step; tut.t = 0; }

function tutUpdate(dt) {
  if (!tut.on || !race) return;
  const me = race.karts[race.playerIndex];
  if (!me) return;
  tut.t += dt;
  const win = race.physics.startWindowSeconds;
  switch (tut.step) {
    case 'start':
      if (race.state === COUNTDOWN) {
        if (me.startTapped && race.countdown > win) setTip('Cedo demais! Na próxima, espere aparecer <b>AGORA</b>.');
        else if (!me.startTapped && me.startTries > 0 && race.countdown > win) setTip('Cedo! Você tem mais uma chance: espere o <b>AGORA</b>.');
        else if (me.startTapped) setTip('Boa! Agora espere o <b>VAI</b>.');
        else if (race.countdown <= win) setTip('TOQUE AGORA!', { now: true });
        else setTip('<b>Largada turbo:</b> espere e toque na tela quando aparecer <b>AGORA</b>.');
      } else tutNext('steer');
      break;
    case 'steer':
      setTip('<b>Arraste o dedo</b> para os lados para virar. O kart acelera sozinho.', { finger: true });
      if (Math.abs(inp.steer) > 0.3) tut.steerT += dt;
      if ((tut.steerT > 0.8 && tut.t > 2) || tut.t > 8) { if (tut.steerT > 0.8) toast('Isso!', 'good'); tutNext('box'); }
      break;
    case 'box': {
      if (me.item) { tutNext('item'); break; }
      let best = null;
      for (const b of race.track.boxes) {
        if (b.respawn > 0 || b.d < me.d + 12 || b.d > me.d + 300) continue;
        if (!best || b.d < best.d - 1 || (Math.abs(b.d - best.d) <= 1 && Math.abs(b.x - me.x) < Math.abs(best.x - me.x))) best = b;
      }
      renderer.setMarker(best);
      setTip(best ? 'Passe por cima de uma <b>caixa</b> para ganhar um item.' : 'Logo vêm as <b>caixas</b>: passe por cima delas.');
      if (tut.t > 30) tutEnd();
      break;
    }
    case 'item':
      renderer.setMarker(null);
      if (!me.item) { toast('Muito bem! Agora é com você.', 'good', 2); tutEnd(); break; }
      setTip('Toque no <b>botão amarelo</b> ou dê um toque rápido na tela para usar o item.', { arrow: true });
      if (tut.t > 10) tutEnd();
      break;
    default: break;
  }
}

// ---------- championship flow ----------
function newChampionship() {
  rng = createRng(SEED + Math.floor(Math.random() * 1e6));
  champ = createChampionship({ data, playerId: selected.id, rng });
  lsSet(K_CHAR, selected.id);
  showIntro();
}

function syncTipsButton() {
  const b = $('#btn-tips');
  b.setAttribute('aria-pressed', String(tut.wantTips));
  b.textContent = tut.wantTips ? 'Dicas na pista: ligadas' : 'Dicas na pista: desligadas';
}

function showIntro() {
  const ph = data.phases.phases[champ.phaseIndex];
  const n = data.phases.phases.length;
  $('#intro-tag').textContent = `Fase ${champ.phaseIndex + 1} de ${n}`;
  $('#intro-name').textContent = ph.name;
  $('#intro-diff').textContent = `Dificuldade: ${ph.difficulty}`;
  $('#intro-tip').textContent = ph.tip;
  // tips on the track: offered in the first phase until the player finishes or skips them once
  if (champ.phaseIndex === 0 && (tut.wantTips || !tipsDone())) tut.wantTips = TIPS_PARAM !== '0';
  $('#btn-tips').hidden = champ.phaseIndex !== 0 || TIPS_PARAM === '0';
  syncTipsButton();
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
  renderer.resetHud();
  acc = 0; afterFinish = 0; lastItem = undefined; paused = false; prevPos = 99; posToastT = 0;
  setItemButton(null);
  toast('');
  tutStart();
  mode = 'race';
  show('race');
}

function endRace() {
  if (tut.on) tutEnd();
  const results = finishPhase(champ, race);
  const meIdx = results.findIndex((r) => r.charId === champ.playerId);
  const pos = meIdx + 1;
  $('#res-title').textContent = pos === 1 ? 'Vitória! 1º lugar' : `Você chegou em ${pos}º`;
  $('#res-sub').textContent = `${race.phase.name} · +${pointsFor(pos, data.points)} pontos`;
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
  if (me) { const y = document.createElement('span'); y.className = 'you'; y.textContent = 'você'; n.append(y); }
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
  $('#std-sub').textContent = done ? 'Resultado final das 3 fases' : `Depois da fase ${champ.phaseIndex} de ${data.phases.phases.length}`;
  const ol = $('#std-table'); ol.replaceChildren();
  list.forEach((s, i) => ol.append(row(`${i + 1}º`, charById(s.charId), `tempo ${fmtTime(s.time)}`, `${s.points} pts`, s.last ? `+${s.last}` : '+0', s.charId === champ.playerId)));
  $('#btn-next').textContent = done ? 'Ver pódio' : 'Próxima fase';
  show('standings');
}

function showPodium() {
  const list = standingsList(champ);
  podium.showTitle(true);
  podium.start(list.slice(0, 3).map((s) => ({ char: charById(s.charId), points: s.points })));
  const myPos = list.findIndex((s) => s.charId === champ.playerId) + 1;
  const me = list[myPos - 1];
  const band = $('#pod-band');
  band.hidden = false;
  band.textContent = myPos === 1 ? `Parabéns! 1º lugar com ${me.points} pontos!`
    : myPos <= 3 ? `Muito bem! Você ficou em ${myPos}º com ${me.points} pontos.`
      : `Você ficou em ${myPos}º lugar com ${me.points} pontos.`;
  $('#pod-actions').hidden = true;
  $('#btn-pod-ranking').textContent = 'Salvar no ranking';
  mode = 'podium';
  audio.stopMusic();
  audio.sfx('victory');
  show('podium');
  pendingEntry = { name: lsGet(K_NAME) || '', charId: champ.playerId, points: me.points, time: me.time, date: new Date().toISOString() };
}
let pendingEntry = null, savedEntry = null;

// ---------- ranking ----------
function setNote(text, kind = '') { const n = $('#rank-note'); n.textContent = text; n.className = 'status' + (kind ? ' ' + kind : ''); }

async function showRanking(from) {
  rankingReturn = from;
  const form = $('#rank-form');
  form.hidden = !pendingEntry;
  if (pendingEntry) {
    $('#rank-name').value = pendingEntry.name;
    $('#rank-mine').textContent = `Seu resultado: ${pendingEntry.points} pontos · ${fmtTime(pendingEntry.time)}`;
  }
  $('#rank-table').replaceChildren();
  setNote('Carregando o ranking…');
  podium.showTitle(false);   // o título do pódio não aparece atrás do ranking
  show('ranking');
  await fillRanking();
}
async function fillRanking(saveNote) {
  let list = null, note = 'Ranking deste aparelho.', kind = '';
  if (remoteEnabled()) {
    try { list = await topRemote(10); } catch { list = null; }
    if (list) note = 'Ranking geral do evento.';
    else { note = 'Sem conexão agora. Mostrando o ranking deste aparelho.'; kind = 'warn'; }
  }
  if (!list) list = topLocal(10);
  const ol = $('#rank-table'); ol.replaceChildren();
  if (!list.length) {
    const li = document.createElement('li'); li.className = 'empty';
    li.textContent = pendingEntry ? 'Ninguém no ranking ainda. Salve seu resultado e seja o primeiro!' : 'Ninguém no ranking ainda. Termine as 3 fases e seja o primeiro!';
    ol.append(li);
  }
  list.forEach((e, i) => {
    const ch = charById(e.charId) || { id: e.charId, name: e.charId, initials: '?', kartColor: '#555' };
    const mine = savedEntry && e.date === savedEntry.date && e.points === savedEntry.points;
    ol.append(row(`${i + 1}º`, { ...ch, shortName: e.name || 'Piloto' }, `${ch.shortName || ch.name} · ${fmtTime(e.time)}`, `${e.points} pts`, '', mine));
  });
  if (saveNote) { note = saveNote[0]; kind = saveNote[1]; }
  setNote(note, kind);
}

// ---------- HUD helpers ----------
function setItemButton(id) {
  const btn = $('#btn-item');
  btn.classList.toggle('empty', !id);
  btn.setAttribute('aria-label', id ? `Usar ${ITEM_NAMES[id]}` : 'Sem item');
  $('#item-name').textContent = id ? ITEM_SHORT[id] : 'sem item';
  const c = $('#item-icon');
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (id && !paintFrame(c, assets.atlas, `item_${id}`)) { c.width = 16; c.height = 16; g.fillStyle = '#0b1033'; g.fillRect(3, 3, 10, 10); }
}
/** Short message over the track. kind: good (green border), bad (red), info (yellow). */
function toast(msg, kind = 'info', seconds = 1.3, small = '') {
  const el = $('#toast');
  el.className = msg ? kind : '';
  el.textContent = msg;
  if (small) { const s = document.createElement('small'); s.textContent = small; el.append(s); }
  toastT = msg ? seconds : 0;
}

function handleEvents(r) {
  const me = r.playerIndex;
  for (let i = 0; i < r.eventCount; i++) {
    const e = r.events[i];
    const mine = e.k === me && me >= 0;
    switch (e.type) {
      case 'count': audio.sfx('count'); break;
      case 'go': audio.sfx('go'); break;
      case 'startboost': if (mine) { audio.sfx('startboost'); toast('Largada turbo!', 'good'); } break;
      case 'pickup': {
        if (mine) { const id = r.karts[me].item; audio.sfx('pickup'); toast(ITEM_NAMES[id] || 'Item!', 'info', 2, ITEM_HELP[id] || ''); }
        renderer.burst(e.d, e.x, '#ffe28a', 8);
        break;
      }
      case 'boxbreak': if (mine) audio.sfx('boxbreak'); renderer.burst(e.d, e.x, '#ffe28a', 5); break;
      case 'use': {
        const name = ITEM_IDS[e.x];
        if (mine || name === 'pulse') audio.sfx(name);
        if (mine && name === 'turbo') toast('Turbo!', 'good', 1);
        else if (mine && name === 'shield') toast('Escudo ligado!', 'good', 1);
        if (name === 'pulse' && !mine) toast('Pulso Solar!', 'bad');
        break;
      }
      case 'pad': if (mine) { audio.sfx('pad'); if (padToastT <= 0 && toastT <= 0) { toast('Turbo!', 'good', 0.8); padToastT = 4; } } break;
      case 'hit': {
        const k = r.karts[e.k];
        renderer.burst(k.d, k.x, '#ffffff', 10, 80);
        if (mine) {
          audio.sfx('hit'); renderer.shake(0.3); renderer.flash('#ff4040');
          toast(['Batida!', 'Um cometa te acertou!', 'Caiu no buraco negro!', 'Bateu no asteroide!'][e.x], 'bad');
        }
        break;
      }
      case 'shieldblock': if (mine) { audio.sfx('shieldblock'); renderer.flash('#7fe8ff', 0.25); toast('O escudo te protegeu!', 'good'); } break;
      case 'pulsed': if (mine) { audio.sfx('pulsed'); renderer.flash('#ffd23f', 0.3); toast('Pulso Solar: mais devagar!', 'bad'); } break;
      case 'bump': if (mine) audio.sfx('bump'); break;
      case 'finish': if (mine) audio.sfx('finish'); break;
      default: break;
    }
  }
  r.eventCount = 0;
}

/** "Subiu para 3º!" when the player gains a position (after the start, at most every 2.5 s). */
function positionFeedback(me, realDt) {
  posToastT -= realDt;
  if (race.state === RUNNING && !me.finished && race.t > 4 && me.pos < prevPos && posToastT <= 0 && toastT <= 0.3) {
    toast(me.pos === 1 ? 'Você está em 1º!' : `Subiu para ${me.pos}º!`, 'good', 1.1);
    posToastT = 2.5;
  }
  prevPos = me.pos;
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
  if (toastT > 0 && (toastT -= realDt) <= 0) toast('');
  if (padToastT > 0) padToastT -= realDt;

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
          if (me.item && tut.step !== 'item') { me.isPlayer = false; aiUseItem(race, me, DT); me.isPlayer = true; }
          else if (me.item && tut.t > 1.5) inp.useItem = true;   // autopilot "reads" the tip, then taps the button
        }
        stepRace(race, DT, inp);
        acc -= DT; steps++;
        if (race.state === DONE) break;
      }
      if (afterFinish > 12 && race.state !== DONE) forceFinish(race);
      handleEvents(race);
      if (me.item !== lastItem) { lastItem = me.item; setItemButton(me.item); }
      positionFeedback(me, realDt);
      tutUpdate(realDt * TIME_SCALE);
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
    stepRace(demo, DT, null); demo.eventCount = 0;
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

function toMenu(screen = 'title') {
  paused = false; champ = null; race = null; mode = 'menu';
  if (tut.on) tutEnd(false);
  startDemo(); audio.playMusic('titulo');
  if (screen === 'select') buildSelect();
  show(screen);
}

// ---------- wiring ----------
function on(act, fn) { for (const b of document.querySelectorAll(`[data-act="${act}"]`)) b.addEventListener('click', () => { audio.sfx('click'); fn(); }); }

function paintHowto() {
  for (const el of document.querySelectorAll('#scr-howto [data-frame]')) {
    if (el.firstChild) continue;
    const c = document.createElement('canvas');
    if (paintFrame(c, assets.atlas, el.dataset.frame)) el.append(c); else el.textContent = '?';
  }
}

async function boot() {
  layout();
  addEventListener('resize', layout);
  reducedMotion.addEventListener?.('change', () => renderer && renderer.setReducedMotion(reducedMotion.matches));
  audio = createAudio({ muted: lsGet(K_MUTED) === '1' });
  const mute = $('#btn-mute'), sound = $('#btn-sound');
  const syncMute = () => {
    const m = audio.isMuted();
    mute.classList.toggle('muted', m);
    mute.setAttribute('aria-label', m ? 'Ligar som' : 'Desligar som');
    sound.textContent = m ? 'Som: desligado' : 'Som: ligado';
    sound.setAttribute('aria-pressed', String(!m));
  };
  const toggleMute = () => { audio.unlock(); audio.setMuted(!audio.isMuted()); lsSet(K_MUTED, audio.isMuted() ? '1' : '0'); syncMute(); };
  syncMute();
  mute.addEventListener('click', toggleMute);
  sound.addEventListener('click', toggleMute);
  // audio starts only after the first touch / key
  const unlock = () => { audio.unlock(); if (mode !== 'race' && mode !== 'podium' && !champ) audio.playMusic('titulo'); };
  addEventListener('pointerdown', unlock, { once: true, capture: true });
  addEventListener('keydown', unlock, { once: true, capture: true });

  data = await loadData();
  assets = await loadAssets(data.phases.phases.map((p) => p.id));
  renderer = createRenderer(canvas, assets);
  renderer.setReducedMotion(reducedMotion.matches);
  podium = createPodium(canvas, assets.atlas);
  input = createInput({ surface: stage, itemButton: $('#btn-item'), unitPx,
    onTap: () => { if (mode === 'race' && race && race.state !== DONE) tapStart(race, race.playerIndex); } });

  on('play', () => { buildSelect(); show('select'); });
  on('howto', () => { paintHowto(); show('howto'); });
  on('play-tips', () => { lsSet(K_TIPS, ''); tut.wantTips = true; buildSelect(); show('select'); });
  on('ranking', () => showRanking(mode === 'podium' ? 'podium' : 'title'));
  on('back', () => show('title'));
  on('confirm', () => newChampionship());
  $('#btn-tips').addEventListener('click', () => {
    audio.sfx('click');
    tut.wantTips = !tut.wantTips;
    if (!tut.wantTips) lsSet(K_TIPS, 'done');
    syncTipsButton();
  });
  on('start', () => beginRace());
  $('#btn-pause').addEventListener('click', () => { if (mode !== 'race') return; paused = true; audio.sfx('click'); show('pause'); });
  $('#btn-tut-skip').addEventListener('click', () => { audio.sfx('click'); tutEnd(); toast('Dicas desligadas', 'info', 1); });
  on('resume', () => { paused = false; last = 0; show('race'); });
  on('restart', () => beginRace());
  on('quit', () => toMenu('title'));
  on('to-standings', () => showStandings());
  on('next', () => { if (championshipOver(champ)) showPodium(); else showIntro(); });
  on('restart-all', () => toMenu('select'));
  on('to-final-standings', () => { mode = 'menu-race'; showStandings(); });
  on('again', () => { pendingEntry = null; toMenu('select'); });
  on('close-ranking', () => {
    if (rankingReturn === 'podium') { mode = 'podium'; show('podium'); } else show('title');
  });
  const name = $('#rank-name');
  name.addEventListener('focus', () => document.body.classList.add('typing'));
  name.addEventListener('blur', () => { document.body.classList.remove('typing'); setTimeout(layout, 300); });
  $('#rank-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pendingEntry) return;
    name.blur();
    const nm = name.value.trim().replace(/\s+/g, ' ').slice(0, 16) || 'Piloto';
    lsSet(K_NAME, nm);
    const entry = { ...pendingEntry, name: nm };
    saveLocal(entry);
    savedEntry = entry;
    pendingEntry = null;
    $('#rank-form').hidden = true;
    $('#btn-pod-ranking').textContent = 'Ranking';
    let note = ['Salvo! Você está no ranking deste aparelho.', 'ok'];
    if (remoteEnabled()) {
      setNote('Enviando…');
      let ok = false;
      try { ok = await saveRemote(entry); } catch { ok = false; }
      note = ok ? ['Salvo no ranking do evento!', 'ok'] : ['Sem conexão agora. Seu resultado ficou salvo neste aparelho.', 'warn'];
    }
    await fillRanking(note);
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode === 'race' && !paused) $('#btn-pause').click(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'race' && !paused) $('#btn-pause').click(); });

  startDemo();
  show('title');
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  const box = $('#scr-loading');
  box.replaceChildren();
  const p = document.createElement('p'); p.className = 'sub mid';
  p.textContent = 'Não deu para carregar o jogo. Confira a internet e tente de novo.';
  const b = document.createElement('button'); b.className = 'btn primary big'; b.textContent = 'Tentar de novo';
  b.addEventListener('click', () => location.reload());
  box.append(p, b);
});
