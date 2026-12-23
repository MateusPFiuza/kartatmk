// Performance test: Pixel 5 emulation with the CPU throttled 4x (Chrome DevTools Protocol), 20 s of real-time racing in
// the hardest phase (most sprites). Reports average fps and the share of slow frames (> 25 ms).
// Usage: node tests/e2e/perf.mjs
import { serve } from '../../tools/serve.mjs';
import { playwright } from './pw.mjs';

const { chromium, devices } = await playwright();
const PORT = Number(process.env.E2E_PORT) || 8125;
const server = await serve(PORT);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 5'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const cdp = await ctx.newCDPSession(page);
const results = [];
try {
  await page.goto(`http://127.0.0.1:${PORT}/?autopilot=1&seed=3&tutorial=0`);
  await page.waitForSelector('#scr-title:not([hidden])');
  await page.click('[data-act=play]');
  await page.click('[data-act=confirm]');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  for (let phase = 1; phase <= 3; phase++) {
    await page.waitForSelector('#scr-intro:not([hidden])', { timeout: 120000 });
    await page.click('[data-act=start]');
    await page.waitForTimeout(4000);   // countdown + warm-up
    const measured = await page.evaluate(() => new Promise((resolve) => {
      const times = []; let prev = performance.now(); const end = prev + 12000;
      function tick(now) { times.push(now - prev); prev = now; if (now < end) requestAnimationFrame(tick); else resolve(times); }
      requestAnimationFrame(tick);
    }));
    const avg = measured.reduce((s, x) => s + x, 0) / measured.length;
    const slow = measured.filter((x) => x > 25).length / measured.length;
    const sorted = [...measured].sort((a, b) => a - b);
    results.push({ phase, fps: 1000 / avg, slowPct: slow * 100, p95ms: sorted[Math.floor(sorted.length * 0.95)] });
    console.log(`fase ${phase}: ${(1000 / avg).toFixed(1)} fps médios, ${(slow * 100).toFixed(1)}% quadros > 25 ms, p95 ${sorted[Math.floor(sorted.length * 0.95)].toFixed(1)} ms`);
    // finish the phase quickly to reach the next one
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.evaluate(() => { globalThis.__corridaFastForward = true; });
    await page.waitForSelector('#scr-results:not([hidden])', { timeout: 180000 });
    await page.click('[data-act=to-standings]');
    await page.click('[data-act=next]');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
} finally { await browser.close(); server.close(); }
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const worst = Math.min(...results.map((r) => r.fps));
console.log(`Pior fase: ${worst.toFixed(1)} fps com CPU 4x mais lenta.`);
process.exitCode = worst >= 50 ? 0 : 1;
