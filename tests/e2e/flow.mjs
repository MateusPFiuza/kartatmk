// End-to-end flow on an emulated Pixel 5: title -> help -> select -> every phase (intro, race, results that turn into the
// overall table) -> podium -> ranking. Phase 1 shows the first-race gestures on the track (__corrida.tip) without stopping
// the game; using the first item saves them as done, and phase 2 must not show any (?tutorial=0 never shows them).
// On every screenshot it also checks that visible text is always lettering (never a system font) and that touch targets
// have at least 56 CSS px.
// The player kart runs on autopilot (?autopilot=1) at 8x simulation speed. Fails on any console error.
// Usage: node tests/e2e/flow.mjs   (screenshots in tests/e2e/output/)
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../../tools/serve.mjs';
import { playwright } from './pw.mjs';

const OUT = fileURLToPath(new URL('./output/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const { chromium, devices } = await playwright();
const PORT = Number(process.env.E2E_PORT) || 8124;
const server = await serve(PORT);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 5'] });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('requestfailed', (r) => errors.push('request failed: ' + r.url()));
page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });

const PHASES = JSON.parse(readFileSync(new URL('../../src/games/corrida-atomika/data/phases.json', import.meta.url), 'utf8')).phases.length;
let n = 0;
const lint = async (name) => {
  const bad = await page.evaluate(() => {
    const out = [], seen = (el) => el.checkVisibility() && el.getBoundingClientRect().width > 1;
    const w = document.createTreeWalker(document.querySelector('#stage'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const el = w.currentNode.parentElement; if (w.currentNode.data.trim() && !el.closest('.sr') && seen(el)) out.push('texto sem letreiro: ' + w.currentNode.data.trim()); }
    const st = document.querySelector('#stage').getBoundingClientRect();
    for (const b of document.querySelectorAll('#stage button, #stage input')) {
      if (!seen(b) || b.closest('#hud') && !document.querySelector('#scr-pause').hidden) continue;
      const r = b.getBoundingClientRect(), what = b.id || b.dataset.act || b.dataset.id;
      if (r.width < 55.5 || r.height < 55.5) out.push(`alvo pequeno: ${what} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
      if (r.left < st.left - 1 || r.right > st.right + 1 || r.top < st.top - 1 || r.bottom > st.bottom + 1) out.push('alvo cortado: ' + what);
    }
    return out;
  });
  if (bad.length) throw new Error(`${name}: ${bad.join('; ')}`);
};
const shot = async (name) => { await page.waitForSelector('.leaving', { state: 'detached', timeout: 2000 }); await lint(name); await page.waitForTimeout(250); await page.screenshot({ path: `${OUT}${String(++n).padStart(2, '0')}-${name}.png` }); console.log('  ok', name); };
const visible = (id, timeout = 15000) => page.waitForSelector(`#scr-${id}:not([hidden])`, { timeout });

// at 8x a tip can last less than a screenshot: remember every tip that was shown
await page.addInitScript(() => { globalThis.__tips = new Set(); const f = () => { const t = globalThis.__corrida?.tip; if (t) globalThis.__tips.add(t); requestAnimationFrame(f); }; f(); });
try {
  await page.goto(`http://127.0.0.1:${PORT}/?autopilot=1&speed=8&seed=11`);
  await visible('title'); await page.waitForTimeout(2600); await shot('titulo');
  await page.click('[data-act=howto]'); await visible('howto'); await shot('como-jogar');
  await page.click('#scr-howto [data-act=back]'); await visible('title');
  await page.click('[data-act=play]'); await visible('select');
  await page.click('.slot[data-id="thayna-azevedo"]'); await shot('selecao');
  await page.click('[data-act=confirm]');
  for (let phase = 1; phase <= PHASES; phase++) {
    await visible('intro'); await shot(`fase${phase}-apresentacao`);
    await page.click('[data-act=start]');
    if (phase === 1) {
      await page.waitForFunction(() => globalThis.__corrida.tip === 'start', null, { timeout: 3000 }); await shot('dica-largada');
      await page.waitForFunction(() => globalThis.__tips.has('steer'), null, { timeout: 20000 });
      // quem pega uma caixa ainda na primeira dica não precisa da dica da caixa: o tutorial vai direto para a do item
      const tip = await (await page.waitForFunction(() => ['box', 'item'].find((t) => globalThis.__corrida.tip === t), null, { timeout: 20000 })).jsonValue();
      await shot(tip === 'box' ? 'dica-caixa' : 'dica-item');
      await page.waitForFunction(() => localStorage.getItem('corrida-atomika:tutorial') === 'done', null, { timeout: 20000 });
    }
    await page.waitForTimeout(phase === 1 ? 300 : 1800); await shot(`fase${phase}-corrida`);
    if (phase === 1) {
      await page.click('#btn-pause'); await visible('pause');
      await page.click('#btn-sound'); await page.click('#btn-sound'); await shot('pausa');
      await page.click('[data-act=resume]');
    }
    if (phase === 2 && await page.evaluate(() => globalThis.__corrida.tip !== '' || globalThis.__corrida.peek().tut.on)) throw new Error('as dicas só aparecem na primeira fase');
    await visible('results', 90000); await shot(`fase${phase}-resultado`);
    // the same screen adds the points and reorders into the overall table
    await page.waitForFunction(() => document.querySelector('#res-sub .sr').textContent === 'Classificação geral', null, { timeout: 8000 });
    await page.waitForTimeout(500); await shot(`fase${phase}-classificacao`);
    const pts = await page.$$eval('#res-table li .pts .sr', (l) => l.map((e) => parseInt(e.textContent, 10)));
    if (pts.length !== 8 || pts.some((p, i) => i && p > pts[i - 1])) throw new Error('classificação fora de ordem: ' + pts);
    await page.click('[data-act=next]');
  }
  await visible('podium'); await page.waitForTimeout(1500); await shot('podio-subindo');
  await page.waitForSelector('#pod-actions:not([hidden])', { timeout: 10000 }); await page.waitForTimeout(800); await shot('podio-final');
  await page.click('#pod-actions [data-act=ranking]'); await visible('ranking'); await shot('ranking-salvar');
  await page.fill('#rank-name', 'Teste'); await page.click('#rank-form button[type=submit]');
  await page.waitForTimeout(300); await shot('ranking-top10');
  const stats = await page.evaluate(() => globalThis.__corrida);
  console.log('fps', stats.fps.toFixed(1), 'quadros lentos', stats.slowFrames, 'de', stats.frames);
  await page.setViewportSize({ width: 851, height: 393 }); await page.waitForTimeout(200); await shot('aviso-girar');
} finally {
  await browser.close(); server.close();
}
if (errors.length) { console.error('Erros no console:\n' + errors.join('\n')); process.exit(1); }
console.log(`Fluxo completo sem erros no console (${n} capturas em tests/e2e/output/).`);
