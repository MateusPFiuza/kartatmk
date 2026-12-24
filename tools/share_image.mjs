// Gera a imagem que aparece quando alguém compartilha o link (Open Graph, 1200x630): share.jpg na raiz do site.
// Usa o renderizador, as letras e os pilotos do próprio jogo. Uso: node tools/share_image.mjs [saida.jpg]
import { serve } from './serve.mjs';
import { playwright } from '../tests/e2e/pw.mjs';

const OUT = process.argv[2] || new URL('../share.jpg', import.meta.url).pathname;
// da frente para trás: piloto, quadro de frente, centro x e base y (px da imagem final), escala
const CAST = [
  ['emerson-almeida', 712, 470, 1.5], ['santa-faustina', 1080, 474, 1.5], ['sao-francisco-de-assis', 893, 482, 1.5],
  ['guilherme-martins', 780, 612, 2], ['thayna-azevedo', 1035, 616, 2],
];
const FRAME = process.env.FRAME || 'spin3';

const { chromium } = await playwright();
const server = await serve(8179);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { throw e; });
  await page.route('**/share-card', (r) => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><style>body{margin:0}canvas{display:block}</style><canvas id="c" width="1200" height="630"></canvas>' }));
  await page.goto('http://127.0.0.1:8179/share-card');
  await page.evaluate(async ({ CAST, FRAME, PAN }) => {
    const B = '/src/games/corrida-atomika/', mod = (p) => import(B + p);
    const [{ loadData, loadAssets }, { view }, { createRenderer }, F, { buildTrack }, { createRace }, { phasePhysics }, { createRng }] = await Promise.all(
      ['ui/assets.js', 'render/view.js', 'render/renderer.js', 'render/font.js', 'engine/track.js', 'engine/race.js', 'engine/championship.js', 'engine/rng.js'].map(mod));
    const data = await loadData(), ph = data.phases.phases[0], assets = await loadAssets([ph.id]), A = assets.atlas.frames;
    F.loadFont(assets.atlas);
    const out = document.querySelector('#c').getContext('2d'); out.imageSmoothingEnabled = false;
    const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

    // cenário: a pista de verdade, sem karts, em pixels de 2x2
    view.W = 600; view.H = 315;
    const bg = assets.backgrounds[ph.id], old = bg.pixels.slice();   // gira o panorama até a Basílica ficar no meio da parte livre
    for (let y = 0; y < bg.h; y++) for (let x = 0; x < bg.w; x++) bg.pixels[y * bg.w + (x + PAN) % bg.w] = old[y * bg.w + x];
    const scene = canvas(600, 315), renderer = createRenderer(scene, assets), track = buildTrack(ph);
    const race = createRace({ phase: ph, track, roster: data.characters.slice(0, 8), playerIndex: -1, physics: phasePhysics(data, ph), cpuSkill: data.phases.cpuSkills.easy, itemsCfg: data.items, rng: createRng(4) });
    race.karts.forEach((k) => { k.d = -9000; }); track.boxes.length = track.lights.length = 0;
    renderer.setPhase(ph, track); renderer.frame(0.06, 1);
    const eye = { ...race.karts[0], d: 1330, x: 0, z: 0, v: 0 };
    renderer.draw(race, eye, 1.2, 0, false);
    out.drawImage(scene, 0, 0, 600, 315, 300, 0, 1200, 630);

    // pilotos vindo de frente
    for (const [id, x, y, s] of CAST) {
      const f = A[`kart_${id}_${FRAME}`], w = f.w * s, h = f.h * s;
      out.fillStyle = 'rgba(16,18,17,.4)'; out.fillRect(x - w * 0.36, y - 14, w * 0.72, 12);
      out.drawImage(f.img, f.x, f.y, f.w, f.h, Math.round(x - w / 2), Math.round(y - h), w, h);
    }

    // cartaz com a borda inclinada e as três faixas
    const edge = (y) => 668 - y * 0.2;
    for (let y = 0; y < 630; y += 3) {
      const e = Math.round(edge(y) / 3) * 3;
      F.STRIPES.forEach((c, i) => { out.fillStyle = c; out.fillRect(e + (2 - i) * 15, y, 15, 3); });
      out.fillStyle = F.C.ink; out.fillRect(0, y, e, 3);
    }
    const S = 3, put = (f, x, y, s = S) => out.drawImage(f.img, f.x, f.y, f.w, f.h, x, y, f.w * s, f.h * s);
    const word = (t, size, x, y, s = S, style = 'white') => { const c = F.text(t, { size, style }); out.drawImage(c, x, y - c.top * s, c.width * s, c.height * s); };
    const num = A.logo_26, n = canvas(num.w, num.h), g = n.getContext('2d');   // o 26 em contorno, atrás das palavras
    g.drawImage(num.img, num.x, num.y, num.w, num.h, 0, 0, num.w, num.h); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#56645b'; g.fillRect(0, 0, num.w, num.h);
    out.drawImage(n, -30, 20, num.w * 2, num.h * 2);
    const a = F.layoutText('CORRIDA', 'W'), b = F.layoutText('ATOMIKA', 'W'), x0 = 48, y1 = 196, y2 = y1 + (a.cap + 10) * S;
    word('CORRIDA', 'W', x0, y1);
    const ax = x0 + (a.w - b.w) * S; [9, 10, 9].reduce((y, h, i) => { out.fillStyle = F.STRIPES[i]; out.fillRect(0, y, ax - 9, h * S); return y + (h + 2) * S; }, y2);
    word('ATOMIKA', 'W', ax, y2);
    word('Geração Atomika 2026', 'S', x0, y2 + b.cap * S + 42, 2, 'sun');
    word('Aparecida SP', 'S', x0, y2 + b.cap * S + 84, 2, 'soft');
    put(A.ring_back, 400, 40, 2); put(A.tag_3, 400, 40, 2); put(A.ring, 400, 40, 2);
  }, { CAST, FRAME, PAN: Number(process.env.PAN || 235) });
  await page.screenshot({ path: OUT, type: 'jpeg', quality: 88 });
} finally { await browser.close(); server.close(); }
console.log(OUT);
