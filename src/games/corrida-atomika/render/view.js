// Tamanho interno do jogo. Largura e altura variam com o celular: cada pixel do jogo ocupa um número inteiro de pixels
// da tela e a pista preenche a tela inteira (sem faixas pretas em aparelhos altos).
export const view = { W: 264, H: 528, scale: 1 };

const TARGET_W = 264, MAX_ASPECT = 0.62, MAX_TALL = 2.25;

/** Recebe a janela em px de CSS e o devicePixelRatio; atualiza `view` e devolve o tamanho de 1 px do jogo em px de CSS. */
export function fitView(cssW, cssH, dpr = 1) {
  const devW = cssW * dpr, devH = cssH * dpr;
  const useW = Math.min(devW, devH * MAX_ASPECT);
  const scale = Math.max(1, Math.round(useW / TARGET_W));
  view.W = Math.max(160, Math.floor(useW / scale) & ~1);
  view.H = Math.max(256, Math.min(Math.floor(devH / scale), Math.round(view.W * MAX_TALL)) & ~1);
  view.scale = scale;
  return scale / dpr;
}
