// Som, partículas e reações da câmera para cada evento da corrida. Textos e avisos ficam no HUD (render/hud.js).
const ITEM_IDS = ['turbo', 'shield', 'comet', 'blackhole', 'pulse'];

const SPARK = ['#ffffff', '#4fd0ff', '#ffb02e', '#ff6bd6'];

export function createRaceFx({ audio, renderer }) {
  function handle(r) {
    const me = r.playerIndex;
    for (let i = 0; i < r.eventCount; i++) {
      const e = r.events[i], mine = e.k === me && me >= 0, k = e.k >= 0 ? r.karts[e.k] : null;
      switch (e.type) {
        case 'count': audio.sfx('count'); break;
        case 'go': audio.sfx('go'); break;
        case 'startboost': if (mine) audio.sfx('startboost'); break;
        case 'pickup': if (mine) audio.sfx('pickup'); renderer.burst(e.d, e.x, '#ffe28a', 10); break;
        case 'boxbreak': if (mine) audio.sfx('boxbreak'); renderer.burst(e.d, e.x, '#ffe28a', 6); break;
        case 'use': { const n = ITEM_IDS[e.x]; if (mine || n === 'pulse') audio.sfx(n); break; }
        case 'pad': if (mine) audio.sfx('pad'); break;
        case 'hit':
          renderer.burst(k.d, k.x, '#ffffff', 12, 80);
          if (mine) { audio.sfx('hit'); renderer.shake(0.35); renderer.flash('#ff5050'); }
          break;
        case 'shieldblock': if (mine) { audio.sfx('shieldblock'); renderer.flash('#7fe8ff'); } break;
        case 'pulsed': if (mine) { audio.sfx('pulsed'); renderer.flash('#ffd23f'); } break;
        case 'bump': if (mine) { audio.sfx('bump'); renderer.shake(0.08); } break;
        case 'driftlevel': if (mine) audio.sfx('spark' + e.x); break;
        case 'driftboost': renderer.burst(k.d - 6, k.x, SPARK[e.x], 8 + e.x * 4, 70); if (mine) audio.sfx('driftboost'); break;
        case 'jump': if (mine) audio.sfx('jump'); break;
        case 'trick': if (mine) audio.sfx('trick'); break;
        case 'land':
          renderer.burst(k.d, k.x, e.x ? '#ffd23f' : '#d8e0ff', e.x ? 14 : 7, 70);
          if (mine) { audio.sfx(e.x ? 'driftboost' : 'bump'); renderer.shake(0.1); }
          break;
        case 'slip': if (mine) audio.sfx('slip'); break;
        case 'light': audio.sfx('light', r.karts[me]?.light || 0); renderer.burst(e.d, e.x, '#fff2a0', 4, 40); break;
        case 'nearmiss': if (mine) audio.sfx('nearmiss'); break;
        case 'powerready': if (mine) audio.sfx('powerready'); break;
        case 'power': {
          const c = k.char.power?.colors || ['#ffffff'];
          for (const x of c) renderer.burst(k.d, k.x, x, 14, 120);
          if (mine) { audio.sfx('power'); renderer.flash(c[0], 0.35); renderer.shake(0.15); }
          break;
        }
        case 'lastlap': audio.setTempo(1.16); audio.sfx('lastlap'); break;
        case 'finish': if (mine) audio.sfx('finish'); break;
        default: break;
      }
    }
  }
  /** Uma vez por quadro: motor, pneus e música acompanham o kart do jogador. */
  function update(race, k, active) {
    const on = active && !k.finished;
    audio.engine(on ? k.v / 210 : 0, on && k.boostT > 0, on && k.driftDir !== 0 && k.z <= 0, on && k.offTrack);
  }
  return { handle, update, reset() { audio.setTempo(1); } };
}
