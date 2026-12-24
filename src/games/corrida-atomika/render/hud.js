// HUD da corrida, desenhado no canvas por cima da pista: posição, linha de progresso, contagem, uma palavra por vez e os
// gestos do tutorial. Lê o estado da corrida; não muda nada nele. Tudo é letreiro pronto: por quadro só há cópias.
import { RUNNING, COUNTDOWN } from '../engine/race.js';
import { view } from './view.js';
import { text, fitText, stackText, C, STRIPES } from './font.js';

const POP = 0.85;                       // duração de uma palavra, em segundos
const SPARK = ['#4fd0ff', '#ffb02e', '#ff6bd6'];   // as três cargas da derrapagem, nas cores que a pista mostra

export function createHud(ctx, atlas) {
  const frames = atlas.frames;
  const inset = { top: 0, bottom: 0, corner: 43 };  // área segura do aparelho, em px do jogo
  const word = { img: null, t: 0, life: 0, rank: 0, cool: 0 };
  const tip = { img: null, kind: '', t: 0 };
  const cut = { t: 9, k: null };        // entrada em cena do poder do jogador
  const rival = { t: 9, k: null };      // rosto do rival que acabou de usar o poder
  const heads = new Map();
  const arrow = { x: 0, y: 0, on: 0 };  // seta do tutorial sobre a próxima caixa
  let ready = false, reduced = false, digits = [], go = null, places = [], combos = [], catchIt = null, pos = 0, posT = 0, powerImg = null, raceRef = null;

  function prepare() {
    if (ready) return;
    ready = true;
    digits = ['3', '2', '1'].map((n) => text(n, { size: 'G', key: true }));
    go = text('VAI!', { size: 'G', style: 'sun', key: true });
    places = Array.from({ length: 8 }, (_, i) => text(`${i + 1}º`, { size: 'X', style: i ? 'white' : 'sun', key: true }));
    combos = Array.from({ length: 30 }, (_, i) => text(`×${i}`, { size: 'L', style: i >= 5 ? 'orange' : 'sun', key: true }));
    catchIt = text('Pegue!', { size: 'M', key: true });
    for (const w of ['TURBO!', 'RETA FINAL!', 'VITÓRIA!']) big(w);
  }
  // as palavras deixam espaço à esquerda para as faixas que as empurram
  const big = (str, style = 'white') => fitText(str, ['X', 'W', 'L', 'K', 'M'], view.W * 0.76, { style, key: true });

  /** Nome do poder: se for comprido, quebra em duas linhas perto do meio. */
  function powerName(str) {
    const ws = str.split(' ');
    let at = 1; const len = (a) => a.join(' ').length;
    for (let i = 1; i < ws.length; i++) if (Math.max(len(ws.slice(0, i)), len(ws.slice(i))) < Math.max(len(ws.slice(0, at)), len(ws.slice(at)))) at = i;
    return stackText(ws.length < 2 ? ws : [ws.slice(0, at).join(' '), ws.slice(at).join(' ')], ['W', 'L', 'K', 'M'], view.W - 122, { key: true });
  }

  /** Rosto do rival num painel inclinado, na cor dele. */
  function makeHead(k) {
    const n = 40, c = document.createElement('canvas'); c.width = n + 12; c.height = n;
    const g = c.getContext('2d'), f = frames[`portrait_${k.charId}`];
    const plate = (x0, x1, y0, y1, col) => { g.fillStyle = col; for (let y = y0; y < y1; y++) g.fillRect(x0 + Math.round((n - y) * 0.3), y, x1 - x0, 1); };
    plate(0, n, 0, n, C.ink); plate(1, n - 1, 1, n - 1, k.char.kartColor);
    g.globalCompositeOperation = 'source-atop'; g.imageSmoothingQuality = 'high';
    if (f) g.drawImage(f.img, f.x + f.w * 0.14, f.y, f.w * 0.72, f.h * 0.72, 6, 1, n, n);
    return c;
  }

  function reset(race) {
    prepare();
    cut.t = rival.t = 9; heads.clear();
    word.img = null; word.cool = 0; tip.img = null; tip.kind = ''; pos = 0; posT = 0;
    raceRef = race || null;
    const me = race && race.karts[race.playerIndex];
    powerImg = me?.char.power?.name ? powerName(me.char.power.name) : null;
  }

  /** Uma palavra de cada vez; a mais importante (rank) fura a fila, as outras esperam sua chance e somem. */
  function say(img, rank, life = POP) {
    if (word.img && rank <= word.rank) return;
    if (!word.img && word.cool > 0 && rank < 2) return;
    word.img = img; word.rank = rank; word.t = 0; word.life = life;
  }

  function event(e, race) {
    if (e.type === 'power' && e.k >= 0 && e.k !== race.playerIndex && race.playerIndex >= 0) {
      const o = race.karts[e.k], me = race.karts[race.playerIndex];
      if (Math.abs(o.d - me.d) < 420 && (rival.t > 1.1 || !rival.k)) { rival.k = o; rival.t = 0; if (!heads.has(o.i)) heads.set(o.i, makeHead(o)); }
    }
    if (e.k !== race.playerIndex || e.k < 0) return;
    const me = race.karts[e.k];
    switch (e.type) {
      case 'startboost': say(big('TURBO!'), 2); break;
      case 'driftboost': if (e.x >= 3) say(big('TURBO!'), 1); break;
      case 'trick': say(big('BOA!'), 1); break;
      case 'power': cut.t = 0; cut.k = me; word.img = null; break;
      case 'lastlap': if (!me.finished) say(big('RETA FINAL!'), 2, 0.95); break;
      case 'finish': say(me.pos === 1 ? big('VITÓRIA!', 'sun') : big('CHEGOU!'), 4, 1.6); break;
      default: break;
    }
  }

  function stamp(c, cx, cy, s = 1) {
    const w = Math.round(c.width * s), h = Math.round(c.height * s);
    ctx.drawImage(c, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
  }
  /** Entrada curta: um pouco maior e assenta. */
  const pop = (t, d = 0.16) => (reduced || t >= d ? 1 : 1.35 - 0.35 * (t / d));

  /** Palavra empurrada pelas três faixas, que vêm da borda esquerda; na saída ela segue em frente. */
  function pushed(img, y, u, life) {
    const x1 = Math.round((view.W - img.width) / 2) + 14, inn = reduced ? 1 : Math.min(1, u / 0.16), out = reduced ? 0 : Math.max(0, 1 - (life - u) / 0.16);
    const x = Math.round(x1 - (1 - inn) * (1 - inn) * (x1 + img.width) + out * out * (view.W + 40)), bar = Math.round(img.cap / 3) - 2, from = Math.round(out * (x1 + 60)) - 20;
    for (let i = 0; i < 3; i++) {
      const top = y + i * (bar + 3), end = x - 5 - i * 2;
      if (end - from < 6) continue;
      ctx.fillStyle = C.ink; ctx.fillRect(from, top - 1, end - from + 1, bar + 2);
      ctx.fillStyle = STRIPES[i]; ctx.fillRect(from, top, end - from, bar);
    }
    ctx.drawImage(img, x, y - img.top);
  }

  /** Entrada em cena: faixa inclinada na cor do poder, com o retrato e o nome, enquanto o tempo corre devagar. */
  const CUT = 1.05, SLOPE = 1 / 7;
  function cutIn(dt) {
    if (cut.t >= CUT || !cut.k) return;
    const { W, H } = view, u = cut.t, k = cut.k, h = 92, y = Math.round(H * 0.17);
    const sweep = reduced ? W : Math.round(W * Math.min(1, u / 0.13)), from = reduced ? 0 : Math.round(W * Math.max(0, 1 - (CUT - u) / 0.13));
    for (let x = from; x < sweep; x += 2) {
      const top = y + Math.round((W - x) * SLOPE);
      ctx.fillStyle = C.ink; ctx.fillRect(x, top, 2, h + 22);
      ctx.fillStyle = k.char.kartColor; ctx.fillRect(x, top + 1, 2, h);
      for (let i = 0; i < 3; i++) { ctx.fillStyle = STRIPES[i]; ctx.fillRect(x, top + h + 2 + i * 6, 2, 5); }
    }
    if (from === 0 && sweep === W) {
      const f = frames[`portrait_${k.charId}`], slide = reduced ? 0 : Math.round(Math.max(0, 1 - (u - 0.13) / 0.14) * -60), base = y + h + Math.round((W - 60) * SLOPE) - 7;
      if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, 2 + slide, base - f.h, f.w, f.h);
      if (powerImg) ctx.drawImage(powerImg, 116 - slide, y + Math.round((W - 190) * SLOPE + (h - powerImg.height) / 2));
    }
    cut.t += dt;
  }
  /** Rival usando o poder: o rosto dele entra pela esquerda, sem texto. */
  function rivalChip(dt) {
    if (rival.t >= 1.3 || !rival.k) return;
    const u = rival.t, c = heads.get(rival.k.i);
    if (c) ctx.drawImage(c, Math.round(-56 + 60 * Math.min(1, u / 0.12, (1.3 - u) / 0.12)), 64 + inset.top);
    rival.t += dt;
  }
  /** Perigo: cometa vindo por trás na direção do jogador. */
  function danger(race, me, t) {
    for (const p of race.projectiles) {
      if (!p.active || p.owner === me.i || p.target !== me.i || p.d > me.d || me.d - p.d > 260) continue;
      if (((t * (me.d - p.d < 110 ? 14 : 7)) | 0) & 1) return;
      const f = frames.it_comet, y = view.H - 104 - inset.bottom, x = Math.round(Math.max(26, Math.min(view.W - 26, view.W / 2 + (p.x - me.x) * 1.5)));
      for (let i = 0; i < 44; i++) { const w = i < 12 ? i * 2 : 24; ctx.fillStyle = C.ink; ctx.fillRect(x - w - 1, y - 24 + i, w * 2 + 2, 1); }   // placa que aponta para a frente
      if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, x - (f.w >> 1), y - 18, f.w, f.h);
      return;
    }
  }
  /** Combo: "×3" acima do botão do poder, só no instante em que aumenta. */
  let comboN = 0, comboT = 9;
  function combo(me, dt) {
    const n = me.comboT > 0 && me.combo >= 2 ? me.combo : 0;
    if (n > comboN) comboT = 0;
    comboN = n; comboT += dt;
    if (n && comboT < 1.1) stamp(combos[Math.min(29, n)], 34, view.H - 86 - inset.bottom, pop(comboT));
  }

  /** Progresso: um foguetinho puxa as três faixas até o fim da linha. */
  function progress(race, me) {
    const x0 = 88, x1 = view.W - inset.corner - 6, y = 20 + inset.top, w = x1 - x0;
    if (w < 60) return;
    const x = x0 + Math.round(Math.max(0, Math.min(1, me.d / race.track.length)) * (w - 12));
    ctx.fillStyle = C.ink; ctx.fillRect(x0 - 1, y - 1, w + 2, 8);
    ctx.fillStyle = C.slate; ctx.fillRect(x0, y + 2, w, 2);
    for (let i = 0; i < 3; i++) { ctx.fillStyle = STRIPES[i]; ctx.fillRect(x0, y + i * 2, x - x0 + 3, 2); }
    const f = frames.ic_dash;
    if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, x - 2, y - 2, f.w, f.h);
  }

  function draw(race, me, t, dt) {
    const { W, H } = view;
    if (raceRef !== race) reset(race);
    const sky = Math.round(H * 0.2);
    // posição, com um pulinho quando muda
    if (me.pos !== pos) { if (pos) posT = 0.16; pos = me.pos; }
    if (posT > 0) posT -= dt;
    const p = places[Math.min(8, Math.max(1, pos)) - 1], s = posT > 0 && !reduced ? 1.25 : 1;
    ctx.drawImage(p, 7, 8 + inset.top - p.top, Math.round(p.width * s), Math.round(p.height * s));
    progress(race, me);

    if (race.state === COUNTDOWN) {
      if (race.countdown <= 3 && race.countdown > 0) {
        const n = Math.ceil(race.countdown), u = n - race.countdown;
        if (u < 0.86) stamp(digits[3 - n], W / 2, sky + 20, pop(u));
      }
    } else if (race.state === RUNNING && race.t < 0.7) stamp(go, W / 2, sky + 20, pop(race.t));
    else if (word.img && cut.t >= CUT) {
      pushed(word.img, sky, word.t, word.life);
      word.t += dt;
      if (word.t >= word.life) { word.img = null; word.cool = 3; }
    }
    if (word.cool > 0) word.cool -= dt;

    if (race.state === RUNNING && !me.finished) { danger(race, me, t); combo(me, dt); }
    rivalChip(dt); cutIn(dt);

    if (arrow.on > 0) {
      arrow.on -= dt;
      const f = frames.ic_arrow, y = Math.round(arrow.y - 26 + (reduced ? 0 : ((t * 4 | 0) & 1) * 3));
      if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(arrow.x) - (f.w >> 1), y, f.w, f.h);
      stamp(catchIt, Math.max(40, Math.min(W - 40, arrow.x)), y - 11);
    }
    if (tip.kind) {
      tip.t += dt;
      const y = H - 58 - inset.bottom;
      if (tip.img) stamp(tip.img, W / 2, y - 56, pop(tip.t));
      drawGesture(ctx, frames, tip.kind, W / 2, y, reduced ? 0.5 : tip.t);
    }
  }

  return {
    draw, event, reset,
    /** Dica do tutorial: gesto animado e, no máximo, três palavras. */
    tip(kind, str = '', style = 'white') {
      const img = kind && str ? fitText(str, ['L', 'K', 'M'], view.W - 24, { style, key: true }) : null;
      if (tip.kind === kind && tip.img === img) return;
      if (tip.kind !== kind) tip.t = 0;
      tip.kind = kind || ''; tip.img = img;
    },
    /** Seta e "Pegue!" sobre um ponto da tela; some sozinha se não for renovada. */
    point(x, y) { arrow.x = x; arrow.y = y; arrow.on = 0.12; },
    setInsets(top, bottom, corner) { inset.top = top; inset.bottom = bottom; inset.corner = corner; },
    setReducedMotion(v) { reduced = !!v; },
  };
}

/** Luva de astronauta mostrando um gesto; o dedo deixa as três faixas por onde passa. (x, y) é o ponto do toque.
 *  Também usada na tela de ajuda. */
export function drawGesture(g, frames, kind, x, y, t, reach = 34) {
  const hand = frames.ic_glove;
  if (!hand) return;
  let hx = x, hy = y;
  if (kind === 'drag') {
    const a = t * 2.6, dir = Math.cos(a) > 0 ? 1 : -1;
    hx = x + Math.sin(a) * reach;
    trail(g, hx, y, dir, Math.abs(Math.cos(a)) * (reach + 12));
  } else if (kind === 'hold' || kind === 'holdl') {
    const u = t % 2.4, d = kind === 'hold' ? 1 : -1, go = Math.min(1, u / 0.4), lv = Math.min(2, (u - 0.4) / 0.4 | 0);
    hx = x + d * (-20 + 40 * go);
    if (u < 1.7) {
      trail(g, hx, y, d, 40 * go);
      if (u > 0.4) for (let i = 0; i <= lv; i++) { g.fillStyle = C.ink; g.fillRect(Math.round(hx) - 15 + i * 11, Math.round(y) - 15, 10, 8); g.fillStyle = SPARK[i]; g.fillRect(Math.round(hx) - 14 + i * 11, Math.round(y) - 14, 8, 6); }
    } else { hy = y + 8; burst(g, hx, y, 6 + (u - 1.7) * 50, SPARK[2]); }
  } else if (kind === 'tap') {
    const u = t % 0.9;
    if (u > 0.3 && u < 0.62) burst(g, x, y, 9 + (u - 0.3) * 30, C.cream); else hy = y + 7;
  } else if (kind === 'swipe') {
    const u = t % 1.3, q = Math.min(1, u / 0.4), top = Math.round(y + 26 - 46 * q * (2 - q)), h = Math.round(46 * q * (1 - Math.max(0, (u - 0.6) / 0.5)));
    hy = top;
    if (h > 3) for (let i = 0; i < 3; i++) { g.fillStyle = C.ink; g.fillRect(Math.round(x) - 9 + i * 6, top + 6, 7, h + 2); g.fillStyle = STRIPES[i]; g.fillRect(Math.round(x) - 8 + i * 6, top + 6, 5, h); }
  } else if (kind === 'slip') { slipstream(g, frames, x, y, t % 2.6); return; } else if (kind === 'wait') hy = y + 9;
  g.drawImage(hand.img, hand.x, hand.y, hand.w, hand.h, Math.round(hx) - 14, Math.round(hy) - 2, hand.w, hand.h);
}
/** Vácuo, visto de cima: o kart de trás entra nas faixas de ar do da frente, encosta e sai para o lado mais rápido. */
function slipstream(g, frames, x, y, t) {
  const a = frames.ic_kart, b = frames.ic_kart_me;
  if (!a || !b) return;
  x = Math.round(x); y = Math.round(y) - 26;
  const near = Math.min(1, t / 1.1), out = Math.max(0, Math.min(1, (t - 1.5) / 0.5)), my = Math.round(y + 56 - near * 14 - out * out * 60), mx = Math.round(x + Math.sin(Math.min(1, out * 1.6) * Math.PI / 2) * 28);
  const len = Math.round((out > 0 ? 1 - out : 1) * (my - y - 16));
  for (let i = 0; i < 3 && len > 2; i++) { g.fillStyle = C.ink; g.fillRect(x - 9 + i * 6, y + 13, 7, len + 1); g.fillStyle = STRIPES[i]; g.fillRect(x - 8 + i * 6, y + 13, 5, len); g.fillStyle = C.cream; g.fillRect(x - 8 + i * 6, y + 13 + ((t * 60 + i * 7 | 0) % Math.max(3, len - 3)), 5, 3); }
  for (const [f, fx, fy] of [[a, x, y], [b, mx, my]]) g.drawImage(f.img, f.x, f.y, f.w, f.h, fx - (f.w >> 1), fy - (f.h >> 1), f.w, f.h);
}
/** Três faixas atrás do dedo, na direção contrária ao movimento. */
function trail(g, x, y, dir, len) {
  if (len < 5) return;
  for (let i = 0; i < 3; i++) {
    const n = Math.round(len - (2 - i) * 5), top = Math.round(y) + 1 + i * 6;
    if (n < 3) continue;
    const a = Math.round(dir > 0 ? x - n : x);
    g.fillStyle = C.ink; g.fillRect(a - 1, top - 1, n + 2, 7); g.fillStyle = STRIPES[i]; g.fillRect(a, top, n, 5);
  }
}
/** Quatro traços curtos em volta do toque. */
function burst(g, x, y, r, color) {
  x = Math.round(x); y = Math.round(y); r = Math.round(r);
  for (const [dx, dy, w, h] of [[-r - 7, -1, 7, 3], [r, -1, 7, 3], [-1, -r - 7, 3, 7]]) { g.fillStyle = C.ink; g.fillRect(x + dx - 1, y + dy - 1, w + 2, h + 2); g.fillStyle = color; g.fillRect(x + dx, y + dy, w, h); }
}
