// App layer: screens, main loop, input, audio, first-race tips and ranking. The engine (../engine) knows nothing about the DOM.
import { loadData, loadAssets, paintFrame } from './assets.js';
import { createInput } from './input.js';
import { saveLocal, topLocal, remoteEnabled, saveRemote, topRemote } from './ranking.js';
import { createRenderer } from '../render/renderer.js';
import { createHud } from '../render/hud.js';
import { fitText, label, loadFont } from '../render/font.js';
import { createPlates, createSweep, paintIcon, paintPhases, paintStatic, createLogo, createHero, createPowerFace, paintItemFace, createHelp } from './widgets.js';
import { fitView, view } from '../render/view.js';
import { createRaceFx } from './race-fx.js';
import { createPodium } from '../render/podium.js';
import { createAudio } from '../audio/audio.js';
import { createRng } from '../engine/rng.js';
import { enabledCharacters, STAT_KEYS } from '../engine/stats.js';
import { createChampionship, startPhase, finishPhase, championshipOver, standingsList, pickRoster, phasePhysics } from '../engine/championship.js';
import { buildTrack, curvAt } from '../engine/track.js';
import { createRace, stepRace, tapStart, forceFinish, COUNTDOWN, RUNNING, DONE } from '../engine/race.js';
import { aiControl, aiUseItem } from '../engine/ai.js';
import { pointsFor } from '../engine/scoring.js';

const params = new URLSearchParams(location.search);
const AUTOPILOT = params.get('autopilot') === '1';                       // test hook: the player kart drives itself
const TIME_SCALE = Math.max(1, Math.min(10, Number(params.get('speed')) || 1));   // test hook: faster simulation
const SEED = Number(params.get('seed')) || (Date.now() & 0xffffff);
const TIPS_PARAM = params.get('tutorial');                                // '0' never shows the track tips, '1' always shows them
const DT = 1 / 60;
const STAT_LABELS = { speed: 'Velocidade', accel: 'Arrancada', control: 'Controle', resist: 'Resistência' };
const posStyle = (p) => (p === 1 ? 'sun' : 'white');
const ITEM_NAMES = { turbo: 'Turbo Foguete', shield: 'Escudo de Luz', comet: 'Cometa', blackhole: 'Mini Buraco Negro', pulse: 'Pulso Solar', triple: 'Trio de Cometas', magnet: 'Ímã de Plasma', nova: 'Núcleo Atômico' };
const K_TIPS = 'corrida-atomika:tutorial', K_NAME = 'corrida-atomika:name', K_CHAR = 'corrida-atomika:last-char', K_MUTED = 'corrida-atomika:muted';

const $ = (s) => document.querySelector(s);
const stage = $('#stage'), canvas = $('#game');
const stats = { fps: 0, frames: 0, slowFrames: 0, screen: 'loading', tip: '' };
stats.peek = () => ({ race, champ, hud, tut });
globalThis.__corrida = stats;   // read by the e2e and performance tests
const probe = document.createElement('div');   // lê a área segura do aparelho para o HUD do canvas
probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
document.body.append(probe);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let data, assets, hud, fx, renderer, podium, audio, input, rng, logo, hero, power, help, plates, sweep;
let mode = 'menu';            // menu | intro | race | menu-race | podium
let champ = null, race = null, demo = null, selected = null;
let paused = false, acc = 0, last = 0, afterFinish = 0, lastItem = undefined, powerMax = 1, tableT = 0;
let fpsT = 0, fpsN = 0;
const inp = { steer: 0, aim: false, move: 0, useItem: false, usePower: false, held: false };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

let corner = 43;   // largura dos botões redondos dos cantos, em px do jogo: os títulos não passam por baixo deles
// ---------- layout: the canvas fills the phone screen with whole device pixels ----------
function layout() {
  // the on-screen keyboard shrinks the viewport: keep the current scale while a field is being typed in
  if (document.body.classList.contains('typing')) return;
  const gp = fitView(innerWidth, innerHeight, globalThis.devicePixelRatio || 1);
  const st = document.documentElement.style;
  st.setProperty('--gp', `${gp}px`);                       // 1 pixel do jogo
  st.setProperty('--stage-w', `${view.W * gp}px`);
  st.setProperty('--stage-h', `${view.H * gp}px`);
  st.setProperty('--px', `${view.W * gp / 180}px`);
  if (!assets) return;
  const cs = getComputedStyle(probe);
  corner = Math.ceil(Math.max(56 / gp, 38)) + 5;
  const top = Math.round(parseFloat(cs.paddingTop) / gp) || 0;
  hud.setInsets(top, Math.round(parseFloat(cs.paddingBottom) / gp) || 0, corner);
  logo.fit(top); hero.fit();
}
const unitPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 2;

// ---------- screens ----------
const SCREENS = ['loading', 'title', 'howto', 'select', 'intro', 'pause', 'results', 'podium', 'ranking'];
const SOLID = { select: 1, howto: 1, results: 1, ranking: 1 };   // telas opacas: nada é desenhado atrás delas
let rankingReturn = 'title';
const layer = (name) => (name === 'race' ? $('#hud') : $(`#scr-${name}`));
function show(name) {
  const from = stats.screen;
  for (const s of SCREENS) $(`#scr-${s}`).hidden = s !== name;
  $('#hud').hidden = name !== 'race';
  $('#btn-mute').hidden = name === 'race' || name === 'pause' || name === 'loading';   // in the race, sound lives in the pause menu
  stats.screen = name;
  if (name === 'title' && logo) logo.restart();
  if (name === 'select') hero.fit();
  if (sweep && from !== name && from !== 'loading' && from !== 'pause' && name !== 'pause' && !reducedMotion.matches) sweep.run(layer(from), layer(name));
  const focusable = name !== 'race' && $(`#scr-${name} .btn.main`);
  if (focusable && document.activeElement !== focusable && matchMedia('(hover: hover)').matches) focusable.focus({ preventScroll: true });
}

function face(char) {
  const div = document.createElement('div'), c = document.createElement('canvas');
  div.className = 'face'; div.style.background = char.kartColor;
  c.setAttribute('aria-hidden', 'true');
  if (paintFrame(c, assets.atlas, `portrait_${char.id}`)) div.append(c);
  return div;
}
const make = (tag, cls = '', str = null, opts) => { const el = document.createElement(tag); if (cls) el.className = cls; if (str !== null) label(el, str, opts); return el; };

function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

// ---------- escolha do piloto ----------
function buildSelect() {
  const grid = $('#sel-grid');
  grid.replaceChildren();
  const list = enabledCharacters(data.characters);
  const slot = (name) => { const b = document.createElement('button'); b.className = 'slot'; b.type = 'button'; b.setAttribute('aria-label', name); grid.append(b); return b; };
  for (const ch of list) {
    const b = slot(ch.name), c = document.createElement('canvas');
    b.setAttribute('role', 'radio'); b.dataset.id = ch.id;
    c.setAttribute('aria-hidden', 'true');
    if (paintFrame(c, assets.atlas, `portrait_${ch.id}`)) b.append(c); else b.append(make('span', 'lb', ch.initials, { size: 'M' }));
    b.addEventListener('click', () => { audio.sfx('click'); selectChar(ch); });
  }
  // piloto surpresa
  const dice = slot('Piloto surpresa');
  dice.id = 'sel-random';
  dice.append(make('span', 'lb', '?', { size: 'L', style: 'white' }));
  dice.addEventListener('click', () => { audio.sfx('pickup'); const o = list.filter((c) => c !== selected); selectChar(o[Math.floor(Math.random() * o.length)]); });
  selectChar(list.find((c) => c.id === lsGet(K_CHAR)) || list[0]);
}
function selectChar(ch) {
  selected = ch;
  for (const b of $('#sel-grid').querySelectorAll('[data-id]')) b.setAttribute('aria-checked', String(b.dataset.id === ch.id));
  hero.set(ch);
  $('#sel-grid').style.setProperty('--kart', ch.kartColor);
  label($('#sel-name'), ch.shortName || ch.name, { sizes: ['W', 'L', 'K'], maxW: view.W - 24, style: 'white', say: ch.name });
  const pw = $('#sel-power');
  pw.hidden = !ch.power?.name;
  if (ch.power?.name) label(pw, ch.power.name, { size: 'S', style: 'sun', say: `Poder: ${ch.power.name}` });
  $('[data-act=confirm]').setAttribute('aria-label', `Correr com ${ch.name}`);
  const dl = $('#sel-stats'); dl.replaceChildren();
  for (const k of STAT_KEYS) {
    const row = make('div'), dt = make('dt', '', STAT_LABELS[k], { size: 'S', style: 'soft' }), dd = make('dd', 'pips');
    dd.setAttribute('role', 'img'); dd.setAttribute('aria-label', `${ch.stats[k]} de 5`);
    for (let n = 1; n <= 5; n++) dd.append(make('i', n <= ch.stats[k] ? 'on' : ''));
    row.append(dt, dd); dl.append(row);
  }
}

// ---------- tutorial da primeira corrida: um gesto por vez, na hora em que ele serve; nunca para o jogo ----------
// largada (toque no AGORA) -> arrastar -> caixa -> item -> derrapar -> poder. Depois da largada e do arrastar, a ordem
// é a das oportunidades. globalThis.__corrida.tip diz qual dica está na tela.
const tut = { on: false, cur: '', t: 0, rest: 0, steerT: 0, wantTips: false, seen: {} };
const tipsDone = () => TIPS_PARAM === '0' || (TIPS_PARAM !== '1' && lsGet(K_TIPS) === 'done');
const TIPS = {
  steer: ['drag', 'Arraste', 'O kart vai para onde o dedo vai'],
  item: ['tap', 'Toque!', 'Toque na tela para usar o item'],
  driftr: ['hold', 'Puxe e solte', 'Arraste para dentro da curva e solte para ganhar turbo'],
  driftl: ['holdl', 'Puxe e solte', 'Arraste para dentro da curva e solte para ganhar turbo'],
  slip: ['slip', 'Vácuo!', 'Fique atrás de alguém para ganhar velocidade e saia para o lado'],
  power: ['swipe', 'Poder!', 'Deslize o dedo para cima para usar o poder'],
};

function tutStart() {
  tut.on = tut.wantTips; tut.cur = ''; tut.t = 0; tut.rest = 0; tut.steerT = 0; tut.seen = {};
  showTip('');
}
function tutEnd(saved = true) {
  if (tut.on && saved) lsSet(K_TIPS, 'done');
  tut.on = false; tut.wantTips = false;
  showTip('');
}
function showTip(name, kind = '', str = '', say = '', style = 'white') {
  if (stats.tip !== name) $('#say').textContent = say;
  stats.tip = name;
  hud.tip(kind, str, style);
}
function tutPick(cur) {
  tut.cur = cur; tut.t = 0;
  const k = TIPS[cur];
  if (k) showTip(cur.startsWith('drift') ? 'drift' : cur, ...k);
}
function tutDone(step) {
  tut.seen[step] = true; tut.cur = ''; tut.rest = 0.7;
  showTip('');
  if (step === 'item') lsSet(K_TIPS, 'done');
  if (tut.seen.item && tut.seen.power && tut.seen.drift) tutEnd();
}
function nextBox(me) {
  let best = null;
  for (const b of race.track.boxes) {
    if (b.respawn > 0 || b.d < me.d + 20 || b.d > me.d + 420) continue;
    if (!best || b.d < best.d - 1 || (Math.abs(b.d - best.d) <= 1 && Math.abs(b.x - me.x) < Math.abs(best.x - me.x))) best = b;
  }
  return best;
}
function tutUpdate(dt) {
  if (!tut.on || !race) return;
  const me = race.karts[race.playerIndex];
  if (me.finished) { tutEnd(); return; }
  if (race.state === COUNTDOWN) {
    if (me.startTapped) showTip('start');
    else if (race.countdown <= race.physics.startWindowSeconds) showTip('start', 'tap', 'Agora!', 'Toque agora', 'mint');
    else showTip('start', 'wait', 'Espere', 'Espere e toque na hora do agora');
    return;
  }
  if (stats.tip === 'start') { showTip(''); tut.rest = 0.7; }
  if ((tut.rest -= dt) > 0) return;
  tut.t += dt;
  const { seen } = tut, bend = curvAt(race.track, me.d + 70);
  switch (tut.cur) {
    case '':
      if (!seen.steer) tutPick('steer');
      else if (me.item && !seen.item) { if (race.playerAutoItem) tutDone('item'); else tutPick('item'); }
      else if (me.light >= 1 && !seen.power) tutPick('power');
      else if (!seen.slip && me.slip > 0.5) tutPick('slip');
      else if (!seen.box && !me.item && nextBox(me)) tutPick('box');
      else if (!seen.drift && Math.abs(bend) > CURVE && me.z <= 0) tutPick(bend > 0 ? 'driftr' : 'driftl');
      break;
    case 'steer':
      if (Math.abs(inp.aim ? me.steer : inp.steer) > 0.3) tut.steerT += dt;
      if ((tut.steerT > 0.8 && tut.t > 1.6) || tut.t > 6) tutDone('steer');
      break;
    case 'box': {
      const b = nextBox(me);
      if (me.item || !b || tut.t > 6) { tutDone('box'); break; }
      const p = renderer.project(b.d, b.x, 20);
      if (p.ok) { stats.tip = 'box'; hud.point(p.x, p.y); }
      break;
    }
    case 'item': if (!me.item || tut.t > 7) tutDone('item'); break;
    case 'slip': if (tut.t > 2.4) tutDone('slip'); break;
    case 'power': if (me.light < 1 || tut.t > 6) tutDone('power'); break;
    default: if (tut.drifted || tut.t > 4.5 || (tut.t > 2 && Math.abs(bend) < CURVE / 2)) tutDone('drift');
  }
  tut.drifted = false;
}
const CURVE = 0.0004;   // curvatura a partir da qual vale a pena derrapar

// ---------- championship flow ----------
function newChampionship() {
  rng = createRng(SEED + Math.floor(Math.random() * 1e6));
  champ = createChampionship({ data, playerId: selected.id, rng });
  champ.phaseIndex = Math.max(0, Math.min(data.phases.phases.length - 1, Number(params.get('phase')) || 0));   // test hook
  lsSet(K_CHAR, selected.id);
  showIntro();
}

function showIntro() {
  const ph = data.phases.phases[champ.phaseIndex];
  const n = data.phases.phases.length;
  $('#intro-tag').textContent = `Fase ${champ.phaseIndex + 1} de ${n}`;
  paintPhases($('#intro-panels'), n, champ.phaseIndex);
  // nome grande, uma palavra por linha; "de", "do" e parecidas ficam pequenas
  $('#intro-name').replaceChildren(...ph.name.split(' ').map((w) => make('span', 'lb', w, w.length < 3
    ? { size: 'S', style: 'white' } : { sizes: ['X', 'W', 'L', 'K'], maxW: view.W - 24, style: 'white' })));
  label($('#intro-diff'), ph.difficulty, { size: 'S', style: 'soft', say: `Dificuldade: ${ph.difficulty}` });
  // tutorial: só na primeira fase, até a pessoa terminar as dicas uma vez
  tut.wantTips = champ.phaseIndex === 0 && TIPS_PARAM !== '0' && (tut.wantTips || !tipsDone());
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
  hud.reset(race); fx.reset();
  power.reset(race.karts[race.playerIndex].char);
  renderer.frame(); renderer.intro(2.3);
  acc = 0; afterFinish = 0; slowT = stopT = 0; lastItem = null; powerMax = 1; paused = false;
  setItemButton(null);
  tutStart();
  mode = 'race';
  show('race');
}

function endRace() {
  if (tut.on) tutEnd();
  const results = finishPhase(champ, race);
  const pos = results.findIndex((r) => r.charId === champ.playerId) + 1;
  mode = 'menu-race';
  audio.sfx(pos === 1 ? 'victory' : 'finish');
  showResults(results, pos);
}

function row(pos, ch, name, me) {
  const li = plates.watch(make('li', me ? 'me' : '')), who = make('div', 'who'), pts = make('div', 'pts');
  if (me) { li.setAttribute('aria-current', 'true'); li.dataset.plate = 'me'; }
  who.append(make('span', 'lb', name, { size: 'S', style: me ? 'ink' : 'white' }));
  li.append(make('span', 'pos', String(pos), { size: 'M', style: me ? 'ink' : posStyle(pos), say: `${pos}º` }), face(ch), who, pts);
  return li;
}
const setPoints = (el, n, style = 'white') => label(el, String(n), { size: 'M', style, say: `${n} pontos` });

/** Uma tela só: chegada da corrida com os pontos ganhos; em seguida os pontos somam e as linhas trocam para a geral. */
function showResults(results, pos) {
  label($('#res-title'), pos === 1 ? 'Vitória!' : `${pos}º lugar`, { sizes: ['X', 'W', 'L'], maxW: view.W - corner - 14, style: posStyle(pos) });
  const sub = $('#res-sub'), ol = $('#res-table'), over = championshipOver(champ), general = standingsList(champ);
  label(sub, 'Nesta corrida', { size: 'S', style: 'soft' });
  label($('#btn-next'), over ? 'Pódio' : 'Próxima', { size: 'L', style: 'ink', say: over ? 'Ver o pódio' : 'Próxima fase' });
  const rows = results.map((r) => {
    const s = general.find((g) => g.charId === r.charId), ch = charById(r.charId), li = row(r.position, ch, ch.shortName || ch.name, r.charId === champ.playerId);
    const gain = pointsFor(r.position, data.points), tint = r.charId === champ.playerId ? 'ink' : 'white', tot = make('span', 'lb'), plus = make('span', 'lb', gain ? `+${gain}` : '', { size: 'S', style: tint === 'ink' ? 'ink' : 'soft', say: `mais ${gain}` });
    setPoints(tot, s.points - gain, tint); li.lastChild.append(plus, tot);
    return { li, s, gain, tot, plus, tint };
  });
  ol.replaceChildren(...rows.map((r) => r.li));
  show('results');
  clearTimeout(tableT);
  const settle = (k) => {                                              // k 0..1: quanto dos pontos já somou
    for (const r of rows) setPoints(r.tot, Math.round(r.s.points - r.gain * (1 - k)), r.tint);
    if (k < 1) { tableT = setTimeout(settle, 60, Math.min(1, k + 0.12)); return; }
    tableT = setTimeout(reorder, 350);
  };
  const reorder = () => {
    label(sub, 'Classificação geral', { size: 'S', style: 'soft' });
    const from = new Map(rows.map((r) => [r, r.li.offsetTop]));
    rows.sort((a, b) => general.indexOf(a.s) - general.indexOf(b.s));
    ol.replaceChildren(...rows.map((r) => r.li));
    rows.forEach((r, i) => {
      label(r.li.firstChild, String(i + 1), { size: 'M', style: r.s.charId === champ.playerId ? 'ink' : posStyle(i + 1), say: `${i + 1}º` });
      r.plus.remove();
      const dy = from.get(r) - r.li.offsetTop;
      if (dy && !reducedMotion.matches) r.li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.3,1)' });
    });
    if (rows.some((r) => from.get(r) !== r.li.offsetTop)) audio.sfx('click');
  };
  tableT = setTimeout(settle, 1100, 0);
}
const charById = (id) => data.characters.find((c) => c.id === id);

function showPodium() {
  const list = standingsList(champ);
  podium.start(list.slice(0, 3).map((s) => ({ char: charById(s.charId), points: s.points })));
  const myPos = list.findIndex((s) => s.charId === champ.playerId) + 1;
  const me = list[myPos - 1];
  label($('#pod-title'), myPos === 1 ? 'Vitória!' : `${myPos}º lugar`, { sizes: ['X', 'W', 'L'], maxW: view.W - corner - 14, style: posStyle(myPos),
    say: `Você terminou em ${myPos}º lugar com ${me.points} pontos` });
  $('#pod-actions').hidden = true;
  mode = 'podium';
  audio.stopMusic();
  audio.sfx('victory');
  show('podium');
  pendingEntry = { name: lsGet(K_NAME) || '', charId: champ.playerId, points: me.points, time: me.time, date: new Date().toISOString() };
}
let pendingEntry = null, savedEntry = null;

// ---------- ranking ----------
function setNote(text, style = 'soft', say = text) { label($('#rank-note'), text, { size: 'S', style, say }); }
const syncName = () => { const v = $('#rank-name').value; label($('#rank-show'), v || 'Seu nome', { size: 'M', style: v ? 'ink' : 'slate' }); };

async function showRanking(from) {
  rankingReturn = from;
  const form = $('#rank-form');
  form.hidden = !pendingEntry;
  if (pendingEntry) {
    $('#rank-name').value = pendingEntry.name;
    syncName();
    label($('#rank-mine'), `${pendingEntry.points} pontos`, { size: 'K', style: 'sun', say: `Seu resultado: ${pendingEntry.points} pontos em ${fmtTime(pendingEntry.time)}` });
  }
  $('#rank-table').replaceChildren();
  $('#rank-empty').hidden = true;
  setNote('...', 'soft', 'Carregando o ranking');
  show('ranking');
  await fillRanking();
}
async function fillRanking(saveNote) {
  let list = null, note = ['Neste celular', 'soft', 'Ranking deste aparelho'];
  if (remoteEnabled()) {
    try { list = await topRemote(10); } catch { list = null; }
    note = list ? ['Geral do evento', 'soft'] : ['Sem internet', 'sun', 'Sem conexão. Mostrando o ranking deste aparelho'];
  }
  if (!list) list = topLocal(10);
  const ol = $('#rank-table'); ol.replaceChildren();
  $('#rank-empty').hidden = list.length > 0;
  list.forEach((e, i) => {
    const ch = charById(e.charId) || { id: e.charId, name: e.charId, initials: '?', kartColor: '#555' };
    const mine = savedEntry && e.date === savedEntry.date && e.points === savedEntry.points;
    const li = row(i + 1, ch, e.name || 'Piloto', mine);
    li.children[2].append(make('span', 'lb', fmtTime(e.time), { size: 'T', style: mine ? 'ink' : 'soft' }));
    const p = make('span', 'lb'); setPoints(p, e.points, mine ? 'ink' : 'white'); li.lastChild.append(p);
    ol.append(li);
  });
  setNote(...(saveNote || note));
}

// ---------- HUD helpers ----------
function setItemButton(id) {
  const btn = $('#btn-item'), tier = race?.karts[race.playerIndex]?.itemTier;   // quanto mais atrás, melhor o item: a moldura mostra
  btn.classList.toggle('empty', !id);
  btn.setAttribute('aria-label', id ? `Usar ${ITEM_NAMES[id]}` : 'Sem item');
  paintItemFace($('#item-face'), assets.atlas, id, tier);
}
/** Medidor do poder: enche com a luz; pronto, o botão acende e pula; em uso, esvazia. */
function syncPower(me) {
  const on = me.powerT > 0, ready = !on && me.light >= 1, btn = $('#btn-power');
  if (on) powerMax = Math.max(powerMax, me.powerT); else powerMax = 0.01;
  power.set(on ? me.powerT / powerMax : me.light || 0, on || ready);
  if (btn.classList.contains('ready') !== ready) {
    btn.classList.toggle('ready', ready);
    btn.setAttribute('aria-label', ready ? 'Usar o poder' : 'Poder carregando');
  }
}

let slowT = 0, stopT = 0;
function handleEvents(r) {
  fx.handle(r);                                                                  // sound, particles, camera (race-fx.js)
  for (let i = 0; i < r.eventCount; i++) {
    const e = r.events[i];
    if (e.type === 'power' && e.k === r.playerIndex && !reducedMotion.matches) slowT = 0.5;   // o tempo segura para a entrada em cena
    if (e.type === 'hit' && e.k === r.playerIndex && !reducedMotion.matches) stopT = 0.09;       // a batida trava a imagem por um instante
    if (e.type === 'finish' && e.k === r.playerIndex && !reducedMotion.matches) slowT = 0.9;
    if (e.type === 'driftboost' && e.k === r.playerIndex) tut.drifted = true;
    hud.event(e, r);                                                             // letreiros do HUD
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

  if (mode === 'race' && race) {
    if (!paused) {
      if (slowT > 0) slowT -= realDt;
      if (stopT > 0) stopT -= realDt;
      acc += realDt * (TIME_SCALE > 1 ? 1 : stopT > 0 ? 0.04 : slowT > 0 ? 0.3 : 1) * (globalThis.__corridaFastForward ? 10 : TIME_SCALE);   // fast-forward hook: tests only
      const me = race.karts[race.playerIndex];
      if (me.finished && race.state !== DONE) { afterFinish += realDt; if (afterFinish > 2.5) acc += realDt * 6; }
      let steps = 0;
      while (acc >= DT && steps < 60) {
        input.read(inp); inp.drift = null;
        if (AUTOPILOT && race.state === RUNNING && !me.finished) {
          aiControl(race, me, DT); inp.aim = false; inp.steer = me.steer; inp.drift = me.ai.drift;
          if (me.air && !me.tricked && me.vz < 40) inp.useItem = true;
          if (me.light >= 1 && race.rng.next() < 0.01) inp.usePower = true;
          if (me.item && tut.cur !== 'item') { me.isPlayer = false; aiUseItem(race, me, DT); me.isPlayer = true; }
          else if (me.item && tut.t > 1.5) inp.useItem = true;   // autopilot "reads" the tip, then taps the button
        }
        stepRace(race, DT, inp);
        acc -= DT; steps++;
        if (race.state === DONE) break;
      }
      if (afterFinish > 12 && race.state !== DONE) forceFinish(race);
      handleEvents(race);
      fx.update(race, me, true);
      if (me.item !== lastItem) { lastItem = me.item; setItemButton(me.item); }
      syncPower(me);
      tutUpdate(realDt * TIME_SCALE);
    }
    if (paused) fx.update(race, race.karts[race.playerIndex], false);
    renderer.draw(race, race.karts[race.playerIndex], race.t, paused ? 0 : realDt, !paused);
    if (race.state === DONE && !paused && afterFinish > 0.5) endRace();
    else if (race.state === DONE) afterFinish += realDt;
  } else if (SOLID[stats.screen]) {
    if (stats.screen === 'select') hero.draw(realDt, reducedMotion.matches);
    else if (stats.screen === 'howto') help.draw(realDt, reducedMotion.matches);
  } else if (mode === 'podium') {
    podium.draw(realDt);
    if (podium.done() && $('#pod-actions').hidden) $('#pod-actions').hidden = false;
  } else if ((mode === 'intro' || mode === 'menu-race') && race) {
    renderer.draw(race, race.karts[race.playerIndex], race.t, realDt, false);
  } else if (demo) {
    // attract mode: a CPU-only race behind the menus
    stepRace(demo, DT, null); demo.eventCount = 0;
    if (demo.state === DONE || demo.t > 40) startDemo();
    const low = Math.max(0, Math.min(1, (420 - view.H) / 100));   // telas baixas: o cartaz ocupa mais, a cena desce mais
    renderer.frame(0.1 + low * 0.05, 1.35 + low * 0.35);
    renderer.draw(demo, demo.karts[demo.order[0]], demo.t, realDt, false);
    logo.draw(realDt, reducedMotion.matches);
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
  clearTimeout(tableT);
  paused = false; champ = null; race = null; mode = 'menu';
  if (tut.on) tutEnd(false);
  startDemo(); audio.playMusic('titulo');
  if (screen === 'select') buildSelect();
  show(screen);
}

// ---------- wiring ----------
function on(act, fn) { for (const b of document.querySelectorAll(`[data-act="${act}"]`)) b.addEventListener('click', () => { audio.sfx('click'); fn(); }); }

async function boot() {
  layout();
  addEventListener('resize', layout);
  reducedMotion.addEventListener?.('change', () => { if (renderer) { renderer.setReducedMotion(reducedMotion.matches); hud.setReducedMotion(reducedMotion.matches); } });
  audio = createAudio({ muted: lsGet(K_MUTED) === '1' });
  const mute = $('#btn-mute'), sound = $('#btn-sound');
  const syncMute = () => {
    const m = audio.isMuted();
    mute.setAttribute('aria-pressed', String(m));
    if (assets) for (const el of [$('#mute-ic'), $('#sound-ic')]) paintIcon(el, assets.atlas, m ? 'ic_mute' : 'ic_sound');
    mute.setAttribute('aria-label', m ? 'Ligar som' : 'Desligar som');
    sound.setAttribute('aria-pressed', String(!m));
    label($('#sound-lb'), m ? 'Som desligado' : 'Som ligado', { size: 'M', style: 'white' });
  };
  const toggleMute = () => { audio.unlock(); audio.setMuted(!audio.isMuted()); lsSet(K_MUTED, audio.isMuted() ? '1' : '0'); syncMute(); };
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
  if (!loadFont(assets.atlas)) document.body.classList.add('noart');
  hud = createHud(renderer.ctx, assets.atlas);
  hud.setReducedMotion(reducedMotion.matches);
  renderer.setHud(hud);
  fx = createRaceFx({ audio, renderer });
  podium = createPodium(canvas, assets.atlas);
  logo = createLogo($('#logo'), assets.atlas, assets.backgrounds[data.phases.phases[0].id]); hero = createHero($('#hero'), assets.atlas);
  power = createPowerFace($('#power-face'), assets.atlas); help = createHelp($('#howto'), assets.atlas);
  paintStatic(document, assets.atlas);
  plates = createPlates(document); sweep = createSweep($('#sweep'));
  paintIcon($('#rank-cup'), assets.atlas, 'ic_helmet', 2);
  syncMute();
  layout();
  input = createInput({ surface: stage, itemButton: $('#btn-item'), powerButton: $('#btn-power'), unitPx,
    onTap: () => { if (mode === 'race' && race && race.state !== DONE) tapStart(race, race.playerIndex); } });

  on('play', () => { buildSelect(); show('select'); });
  $('#scr-title').addEventListener('click', (e) => { if (!e.target.closest('button')) $('[data-act=play]').click(); });   // tocar em qualquer lugar
  on('howto', () => show('howto'));
  on('play-tips', () => { lsSet(K_TIPS, ''); tut.wantTips = true; buildSelect(); show('select'); });
  on('ranking', () => showRanking(mode === 'podium' ? 'podium' : 'title'));
  on('back', () => show('title'));
  on('confirm', () => newChampionship());
  on('start', () => beginRace());
  $('#btn-pause').addEventListener('click', () => { if (mode !== 'race') return; paused = true; audio.sfx('click'); show('pause'); });
  on('resume', () => { paused = false; last = 0; show('race'); });
  on('restart', () => beginRace());
  on('quit', () => toMenu('title'));
  on('next', () => { clearTimeout(tableT); if (championshipOver(champ)) showPodium(); else showIntro(); });
  on('again', () => { pendingEntry = null; toMenu('select'); });
  on('close-ranking', () => {
    if (rankingReturn === 'podium') { mode = 'podium'; show('podium'); } else show('title');
  });
  const name = $('#rank-name');
  name.addEventListener('input', syncName);
  name.addEventListener('focus', () => document.body.classList.add('typing'));
  name.addEventListener('blur', () => { document.body.classList.remove('typing'); setTimeout(layout, 300); });
  $('#rank-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pendingEntry) return;
    name.blur();
    const nm = name.value.trim().replace(/\s+/g, ' ').slice(0, 12) || 'Piloto';
    lsSet(K_NAME, nm);
    const entry = { ...pendingEntry, name: nm };
    saveLocal(entry);
    savedEntry = entry;
    pendingEntry = null;
    $('#rank-form').hidden = true;
    let note = ['Salvo!', 'mint', 'Salvo no ranking deste aparelho'];
    if (remoteEnabled()) {
      setNote('...', 'soft', 'Enviando');
      let ok = false;
      try { ok = await saveRemote(entry); } catch { ok = false; }
      note = ok ? ['Salvo!', 'mint', 'Salvo no ranking do evento'] : ['Salvo no celular', 'sun', 'Sem conexão. Seu resultado ficou salvo neste aparelho'];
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
  document.body.classList.add('noart');
  box.replaceChildren(); box.removeAttribute('aria-label');
  const p = make('p', 'lb', 'Sem internet', { size: 'L', style: 'white', say: 'Não deu para carregar o jogo. Confira a internet.' });
  const b = make('button', 'btn main', 'Tentar de novo', { size: 'M', style: 'ink' });
  b.addEventListener('click', () => location.reload());
  box.append(p, b);
});
