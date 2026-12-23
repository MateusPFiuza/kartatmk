// Som, partículas e reações da câmera para cada evento da corrida. Textos e avisos ficam no HUD (render/hud.js).
const ITEM_IDS = ['turbo', 'shield', 'comet', 'blackhole', 'pulse'];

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
        case 'finish': if (mine) audio.sfx('finish'); break;
        default: break;
      }
    }
  }
  return { handle };
}
