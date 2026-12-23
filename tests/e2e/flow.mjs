// End-to-end flow on an emulated Pixel 5: title -> how to play -> select -> 3 phases (intro, race, results, standings) -> podium
// -> ranking. Phase 1 shows the first-race tips on the track; the test checks them and then skips them with the "Pular" button
// (other tests use ?tutorial=0 to never show them).
// The player kart runs on autopilot (?autopilot=1) at 8x simulation speed. Fails on any console error.
// Usage: node tests/e2e/flow.mjs   (screenshots in tests/e2e/output/)
import { mkdirSync } from 'node:fs';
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

let n = 0;
const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: `${OUT}${String(++n).padStart(2, '0')}-${name}.png` }); console.log('  ok', name); };
const visible = (id, timeout = 15000) => page.waitForSelector(`#scr-${id}:not([hidden])`, { timeout });

try {
  await page.goto(`http://127.0.0.1:${PORT}/?autopilot=1&speed=8&seed=11`);
  await visible('title'); await page.waitForTimeout(600); await shot('titulo');
  await page.click('[data-act=howto]'); await visible('howto'); await shot('como-jogar');
  await page.click('#scr-howto [data-act=back]'); await visible('title');
  await page.click('[data-act=play]'); await visible('select');
  await page.click('.slot[data-id="thayna-azevedo"]'); await shot('selecao');
  await page.click('[data-act=confirm]');
  for (let phase = 1; phase <= 3; phase++) {
    await visible('intro'); await shot(`fase${phase}-apresentacao`);
    if (phase === 1 && await page.isHidden('#btn-tips')) throw new Error('o botão de dicas devia aparecer na primeira fase');
    await page.click('[data-act=start]');
    if (phase === 1) {
      await page.waitForSelector('.tut-card:not([hidden])', { timeout: 3000 }); await shot('dica-largada');
      await page.waitForFunction(() => globalThis.__corrida.tip === 'box', null, { timeout: 20000 }); await shot('dica-caixa');
      await page.click('#btn-tut-skip');
      await page.waitForSelector('.tut-card', { state: 'hidden', timeout: 2000 });
      if (await page.evaluate(() => localStorage.getItem('corrida-atomika:tutorial')) !== 'done') throw new Error('pular as dicas devia ficar salvo');
    }
    await page.waitForTimeout(phase === 1 ? 300 : 1800); await shot(`fase${phase}-corrida`);
    if (phase === 1) {
      await page.click('#btn-pause'); await visible('pause');
      await page.click('#btn-sound'); await page.click('#btn-sound'); await shot('pausa');
      await page.click('[data-act=resume]');
    }
    if (phase === 2 && !(await page.isHidden('#btn-tips'))) throw new Error('as dicas só aparecem na primeira fase');
    await visible('results', 90000); await shot(`fase${phase}-resultado`);
    await page.click('[data-act=to-standings]'); await visible('standings'); await shot(`fase${phase}-classificacao`);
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
