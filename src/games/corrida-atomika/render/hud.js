// HUD da corrida, desenhado no canvas por cima da pista: posição, barra de progresso, contagem, uma palavra por vez e os
// gestos do tutorial. Lê o estado da corrida; não muda nada nele. Tudo é letreiro pronto: por quadro só há cópias.
import { RUNNING, COUNTDOWN } from '../engine/race.js';
import { view } from './view.js';
import { text, fitText, stackText, styleFrom } from './font.js';

const POS_STYLE = ['sun', 'sky', 'bronze', 'white'];
const POP = 0.85;                       // duração de uma palavra, em segundos
const STRIPES = ['#eab851', '#e86030', '#c8202e'];   // faixas do Geração Atomika
const SPARK = ['#4fd0ff', '#ffb02e', '#ff6bd6'];

export function createHud(ctx, atlas) {
  const frames = atlas.frames;
  const inset = { top: 0, bottom: 0, corner: 43 };  // área segura do aparelho, em px do jogo
  const word = { img: null, t: 0, life: 0, rank: 0, cool: 0 };
  const tip = { img: null, kind: '', t: 0 };
  const cut = { t: 9, k: null };        // entrada em cena do poder do jogador
  const rival = { t: 9, k: null };      // rosto do rival que acabou de usar o poder
  const heads = new Map();
  const arrow = { x: 0, y: 0, on: 0 };  // seta do tutorial sobre a próxima caixa
  let ready = false, reduced = false, digits = [], go = null, places = [], pos = 0, posT = 0, head = null, powerImg = null, raceRef = null;

  function prepare() {
    if (ready) return;
    ready = true;
    digits = ['3', '2', '1'].map((n) => text(n, { size: 'G', style: 'sun' }));
    go = text('VAI!', { size: 'G', style: 'mint' });
    places = Array.from({ length: 8 }, (_, i) => text(`${i + 1}º`, { size: 'X', style: POS_STYLE[Math.min(i, 3)] }));
    for (const w of ['TURBO!', 'BOA!', 'RETA FINAL!', 'VITÓRIA!', 'CHEGOU!']) big(w);
  }
  const powerWord = (k) => (k && k.char.power?.name ? powerName(k.char.power.name, 'white') : null);
  const big = (str, style = 'sun') => fitText(str, ['X', 'W', 'L', 'K', 'M'], view.W - 14, { style, bounce: true });

  /** Nome do poder: se for comprido, quebra em duas linhas perto do meio. */
  function powerName(str, style) {
    const ws = str.split(' ');
    if (ws.length < 2 || str.length < 9) return big(str, style);
    let cut = 1; const len = (a) => a.join(' ').length;
    for (let i = 1; i < ws.length; i++) if (Math.max(len(ws.slice(0, i)), len(ws.slice(i))) < Math.max(len(ws.slice(0, cut)), len(ws.slice(cut)))) cut = i;
    return stackText([ws.slice(0, cut).join(' '), ws.slice(cut).join(' ')], ['W', 'L', 'K', 'M'], view.W - 14, { style, bounce: true });
  }

  /** Rosto do jogador para a barra de progresso. */
  function makeHead(k, n = 36) {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d'), r = n / 2;
    const ball = (q, col) => { g.fillStyle = col; for (let y = 0; y < n; y++) { const h = Math.sqrt(Math.max(0, q * q - (y + 0.5 - r) ** 2)); if (h > 0.4) g.fillRect(Math.round(r - h), y, Math.round(r + h) - Math.round(r - h), 1); } };
    ball(r, '#141a17');
    ball(r - 1, '#ffffff'); ball(r - 2.4, k.char.kartColor);
    const f = frames[`portrait_${k.charId}`];
    if (f) {
      g.save(); g.beginPath(); g.arc(r, r, r - 2.6, 0, 7); g.clip();
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(f.img, f.x + f.w * 0.16, f.y + f.h * 0.04, f.w * 0.68, f.h * 0.68, 2, 2, n - 4, n - 4);
      g.restore();
    }
    return c;
  }

  function reset(race) {
    prepare();
    cut.t = rival.t = 9; heads.clear();
    word.img = null; word.cool = 0; tip.img = null; tip.kind = ''; pos = 0; posT = 0;
    raceRef = race || null;
    head = race && race.karts[race.playerIndex] ? makeHead(race.karts[race.playerIndex], 20) : null;
    if (race) powerImg = powerWord(race.karts[race.playerIndex]);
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
      case 'driftboost': if (e.x >= 3) say(big('TURBO!', 'pink'), 1); break;
      case 'trick': say(big('BOA!', 'mint'), 1); break;
      case 'power': cut.t = 0; cut.k = me; word.img = null; break;
      case 'lastlap': if (!me.finished) say(big('RETA FINAL!'), 2, 0.95); break;
      case 'finish': say(me.pos === 1 ? big('VITÓRIA!') : big('CHEGOU!', 'sky'), 4, 1.6); break;
      default: break;
    }
  }

  function stamp(c, cx, cy, s = 1, a = 1) {
    if (a < 1) ctx.globalAlpha = a;
    const w = Math.round(c.width * s), h = Math.round(c.height * s);
    ctx.drawImage(c, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
    if (a < 1) ctx.globalAlpha = 1;
  }
  /** Entrada com pulo: cresce, passa do ponto e assenta. */
  const pop = (t, d = 0.2) => (reduced || t >= d ? 1 : t < d * 0.6 ? 0.35 + 0.85 * (t / (d * 0.6)) : 1.2 - 0.2 * ((t - d * 0.6) / (d * 0.4)));

  /** Entrada em cena: faixa inclinada com o retrato e o nome do poder, enquanto o tempo corre devagar. */
  const CUT = 1.05;
  function cutIn(dt) {
    if (cut.t >= CUT || !cut.k) return;
    const { W, H } = view, u = cut.t, k = cut.k, cs = k.char.power?.colors || ['#ffd23f', '#ffffff'], h = 96, y = Math.round(H * 0.17), slope = 0.16;
    const open = reduced ? 1 : Math.min(1, u / 0.12), close = Math.min(1, (CUT - u) / 0.14), hh = Math.round(h * Math.min(open, close)), mid = y + h / 2;
    for (let x = 0; x < W; x += 2) {   // colunas de 2 px: borda em degraus, como o resto do jogo
      const sk = Math.round((W / 2 - x) * slope), top = Math.round(mid - hh / 2 + sk);
      ctx.fillStyle = '#141a17'; ctx.fillRect(x, top - 14, 2, hh + 28);
      for (let i = 0; i < 3; i++) { ctx.fillStyle = STRIPES[i]; ctx.fillRect(x, top - 12 + i * 4, 2, 3); ctx.fillRect(x, top + hh + 1 + i * 4, 2, 3); }
      ctx.fillStyle = cs[0]; ctx.fillRect(x, top, 2, hh);
    }
    if (hh > 60) {
      ctx.save(); ctx.beginPath(); ctx.moveTo(0, mid - hh / 2 + W / 2 * slope - 34); ctx.lineTo(W, mid - hh / 2 - W / 2 * slope - 34); ctx.lineTo(W, mid + hh / 2 - W / 2 * slope); ctx.lineTo(0, mid + hh / 2 + W / 2 * slope); ctx.clip();
      ctx.fillStyle = 'rgba(20,26,23,0.28)';
      for (let i = 0; i < 9; i++) { const lx = W - ((u * 620 + i * 97) % (W + 120)), ly = Math.round(mid - h / 2 + 8 + i * 10); ctx.fillRect(Math.round(lx), ly + Math.round((W / 2 - lx) * slope), 70, 3); }
      const f = frames[`portrait_${k.charId}`], slide = reduced ? 0 : Math.max(0, 1 - u / 0.2) * -120 + u * 10;
      if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(4 + slide), Math.round(mid + h / 2 - f.h + (W / 2 - 60) * slope + 2), f.w, f.h);
      ctx.restore();
      if (powerImg && u > 0.1) { const s = Math.min(1, (W - 112) / powerImg.width) * pop(u - 0.1, 0.18); stamp(powerImg, W - (W - 108) / 2 - 2, mid - 12, s); }
    }
    cut.t += dt;
  }
  /** Rival usando o poder: o rosto dele entra pela esquerda, sem texto. */
  function rivalChip(t, dt) {
    if (rival.t >= 1.3 || !rival.k) return;
    const u = rival.t, c = heads.get(rival.k.i), cs = rival.k.char.power?.colors || ['#ffffff'], x = Math.round(-44 + 52 * Math.min(1, u / 0.15, (1.3 - u) / 0.15)), y = 62 + inset.top;
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + t * 3, r = 21 + ((t * 16 + i | 0) & 1) * 3; ctx.fillStyle = cs[i % cs.length]; ctx.fillRect(Math.round(x + 18 + Math.cos(a) * r) - 2, Math.round(y + 18 + Math.sin(a) * r) - 2, 4, 4); }
    if (c) ctx.drawImage(c, x, y, 36, 36);
    rival.t += dt;
  }
  /** Perigo: cometa vindo por trás na direção do jogador. */
  function danger(race, me, t) {
    for (const p of race.projectiles) {
      if (!p.active || p.owner === me.i || p.target !== me.i || p.d > me.d || me.d - p.d > 260) continue;
      if (((t * (me.d - p.d < 110 ? 14 : 7)) | 0) & 1) return;
      const f = frames.item_comet, y = view.H - 104 - inset.bottom, x = Math.max(24, Math.min(view.W - 24, view.W / 2 + (p.x - me.x) * 1.5));
      ctx.fillStyle = '#141a17'; ctx.fillRect(Math.round(x) - 19, y - 19, 38, 38); ctx.fillStyle = '#ff3b4e'; ctx.fillRect(Math.round(x) - 17, y - 17, 34, 34);
      if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(x) - 15, y - 15, 30, 30);
      return;
    }
  }
  /** Combo: "x3" acima do botão do poder, com a barra do tempo que falta para emendar. */
  let comboN = 0, comboPop = 0;
  function combo(me, dt) {
    if (!(me.comboT > 0) || me.combo < 2) { comboN = 0; return; }
    if (me.combo !== comboN) { comboN = me.combo; comboPop = 0; }
    comboPop += dt;
    const y = view.H - 92 - inset.bottom;
    stamp(text(`x${me.combo}`, { size: 'K', style: me.combo >= 5 ? 'pink' : 'sun', bounce: true }), 36, y, pop(comboPop, 0.22));
    ctx.fillStyle = '#141a17'; ctx.fillRect(14, y + 14, 44, 5); ctx.fillStyle = me.combo >= 5 ? '#ff6bd6' : '#ffd23f'; ctx.fillRect(15, y + 15, Math.round(42 * me.comboT / 4), 3);
  }

  function progress(race, me) {
    const x0 = 92, x1 = view.W - inset.corner - 20, y = 20 + inset.top, w = x1 - x0;
    if (w < 60) return;
    ctx.fillStyle = 'rgba(20,26,23,0.75)'; ctx.fillRect(x0 - 2, y - 2, w + 4, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(x0, y, w, 1);
    const f = frames.ic_flag;
    if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, x1 - 1, y - 17, f.w, f.h);
    if (head) ctx.drawImage(head, Math.round(x0 + Math.max(0, Math.min(1, me.d / race.track.length)) * w - 10), y - 10);
  }

  function draw(race, me, t, dt) {
    const { W, H } = view;
    if (raceRef !== race) reset(race);
    const sky = Math.round(H * 0.24);
    // posição, com um pulinho quando muda
    if (me.pos !== pos) { if (pos) posT = 0.32; pos = me.pos; }
    if (posT > 0) posT -= dt;
    const p = places[Math.min(8, Math.max(1, pos)) - 1], s = posT > 0 && !reduced ? 1 + Math.sin(posT / 0.32 * Math.PI) * 0.35 : 1;
    ctx.drawImage(p, 5, Math.round(6 + inset.top - p.height * (s - 1) * 0.5), Math.round(p.width * s), Math.round(p.height * s));
    progress(race, me);

    if (race.state === COUNTDOWN) {
      if (race.countdown <= 3 && race.countdown > 0) {
        const n = Math.ceil(race.countdown), u = n - race.countdown;
        stamp(digits[3 - n], W / 2, sky, pop(u, 0.24), u > 0.85 ? 0.4 : 1);
      }
    } else if (race.state === RUNNING && race.t < 0.7) stamp(go, W / 2, sky, pop(race.t, 0.24), race.t > 0.6 ? 0.5 : 1);
    else if (word.img) {
      const left = word.life - word.t, out = left < 0.14 && !reduced ? left / 0.14 : 1;
      stamp(word.img, W / 2, sky - (1 - out) * 16, pop(word.t) * (0.5 + 0.5 * out), out);
      word.t += dt;
      if (word.t >= word.life) { word.img = null; word.cool = 3; }
    }
    if (word.cool > 0) word.cool -= dt;

    if (race.state === RUNNING && !me.finished) { danger(race, me, t); combo(me, dt); }
    rivalChip(t, dt); cutIn(dt);

    if (arrow.on > 0) {
      arrow.on -= dt;
      const f = frames.ic_arrow, y = Math.round(arrow.y - 24 + Math.sin(t * 9) * 4);
      if (f) ctx.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(arrow.x) - 10, y, f.w, f.h);
      stamp(text('Pegue!', { size: 'M', style: 'white', bounce: true }), Math.max(44, Math.min(W - 44, arrow.x)), y - 10);
    }
    if (tip.kind) {
      tip.t += dt;
      const y = H - 58 - inset.bottom;
      if (tip.img) stamp(tip.img, W / 2, y - 66, pop(tip.t));
      drawGesture(ctx, frames, tip.kind, W / 2, y, reduced ? 0.5 : tip.t);
    }
  }

  return {
    draw, event, reset,
    /** Dica do tutorial: gesto animado e, no máximo, três palavras. */
    tip(kind, str = '', style = 'white') {
      const img = kind && str ? fitText(str, ['K', 'M'], view.W - 24, { style, bounce: true }) : null;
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

/** Mão animada mostrando um gesto. (x, y) é o ponto do toque. Também usada na tela "Como jogar". */
export function drawGesture(g, frames, kind, x, y, t) {
  const hand = frames.ic_hand;
  if (!hand) return;
  let hx = x, hy = y, down = true;
  const dots = (x0, x1, yy, c) => { g.fillStyle = c; for (let q = x0; q <= x1; q += 6) g.fillRect(Math.round(q), Math.round(yy), 3, 3); };
  const side = (cx, flip) => { const f = frames.ic_side; if (!f) return; if (flip) { g.save(); g.scale(-1, 1); g.drawImage(f.img, f.x, f.y, f.w, f.h, -Math.round(cx) - 7, Math.round(y) - 9, f.w, f.h); g.restore(); } else g.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(cx) - 7, Math.round(y) - 9, f.w, f.h); };
  if (kind === 'drag') {
    dots(x - 30, x + 28, y - 1, 'rgba(255,255,255,0.75)');
    side(x - 44, false); side(x + 44, true);
    hx = x + Math.sin(t * 2.8) * 28;
  } else if (kind === 'hold' || kind === 'holdl') {
    const u = t % 2.3, d = kind === 'hold' ? 1 : -1;
    hx = x + d * (-22 + 44 * Math.min(1, u / 0.45)); down = u < 1.6;
    dots(x - 22, x + 22, y - 1, 'rgba(255,255,255,0.75)');
    side(x + d * 40, d > 0);
    if (u > 0.45 && u < 1.6) sparks(g, hx, y, 9 + ((u - 0.45) / 0.39 | 0) * 4, SPARK[Math.min(2, (u - 0.45) / 0.39 | 0)], t);
    if (!down) { hy = y - 9; sparks(g, hx, y, 8 + (u - 1.6) * 46, SPARK[2], 0); }
  } else if (kind === 'tap') {
    const u = t % 0.9; down = u > 0.35 && u < 0.6;
    if (!down) hy = y - 7;
    else ringOf(g, x, y, 12, '#ffffff');
  } else if (kind === 'swipe') {
    const u = t % 1.2, q = Math.min(1, u / 0.5);
    hy = y + 20 - 52 * q * q;
    g.fillStyle = '#ffd62e';
    for (let i = 0; i < 6; i++) { const yy = y + 20 - i * 9; if (yy > hy) g.fillRect(Math.round(x) - 2 - (5 - i >> 1), Math.round(yy), 5 + (5 - i), 4); }
  } else if (kind === 'wait') { hy = y - 8 + Math.sin(t * 5) * 2; down = false; }
  if (down && kind !== 'swipe') ringOf(g, hx, hy, 7, 'rgba(255,255,255,0.8)');
  g.drawImage(hand.img, hand.x, hand.y, hand.w, hand.h, Math.round(hx) - 9, Math.round(hy) - 2, hand.w, hand.h);
}
function ringOf(g, x, y, r, c) {
  g.fillStyle = c;
  for (let i = 0; i < 16; i++) g.fillRect(Math.round(x + Math.cos(i * 0.3927) * r) - 1, Math.round(y + Math.sin(i * 0.3927) * r) - 1, 2, 2);
}
function sparks(g, x, y, r, c, t) {
  g.fillStyle = c;
  for (let i = 0; i < 10; i++) { const a = i * 0.628 + t * 5; g.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 1, 3, 3); }
}
