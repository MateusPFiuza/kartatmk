// HUD da corrida, desenhado no canvas por cima da pista. Lê o estado da corrida; não muda nada nele.
import { RUNNING, COUNTDOWN } from '../engine/race.js';
import { view } from './view.js';
import { drawText, textWidth } from './font.js';

export function createHud(ctx) {
  function draw(race, me) {
    const { W } = view;
    drawText(ctx, `${me.pos}º`, 8, 8, 6, '#ffd23f');
    if (race.state === COUNTDOWN && race.countdown <= 3) { const n = String(Math.ceil(race.countdown)); drawText(ctx, n, (W - textWidth(n, 12)) / 2, 90, 12, '#ffd23f'); }
    else if (race.state === RUNNING && race.t < 0.9) drawText(ctx, 'VAI!', (W - textWidth('VAI!', 9)) / 2, 100, 9, '#7CFF6B');
  }
  return { draw, reset() {}, event() {} };
}
