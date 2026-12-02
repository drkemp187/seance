import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = '/tmp/poc_frames';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 1.5,
  colorScheme: 'dark',
});
const page = await ctx.newPage();

const FPS = 10, STEP = 1000 / FPS;
let n = 0, t0 = Date.now();
const shot = async () => { await page.screenshot({ path: `${OUT}/f${String(n++).padStart(5,'0')}.png`, animations: 'allow' }); };
// Hold for `ms` of wall clock, capturing at FPS so the video duration matches real time.
const hold = async (ms) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { await shot(); await page.waitForTimeout(STEP); }
};
// Smooth scroll of an element over `ms` — reads as camera movement, not a jump cut.
const glide = async (sel, to, ms) => {
  const el = page.locator(sel).first();
  if (!(await el.count())) { await hold(ms); return; }
  const from = await el.evaluate(e => e.scrollTop);
  const steps = Math.max(6, Math.round(ms / STEP));
  for (let i = 1; i <= steps; i++) {
    const v = from + (to - from) * (i / steps);
    await el.evaluate((e, y) => { e.scrollTop = y; }, v);
    await shot(); await page.waitForTimeout(STEP);
  }
};

await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
await hold(2600);                                  // stream building from empty

await page.waitForFunction(() => document.body.innerText.includes('✓ done'), { timeout: 30000 });
await hold(2000);

// Evidence: the failing postgres, blast radius + contributing factors
await page.locator('tbody tr', { hasText: '07:05:00' }).first().click();
await hold(2600);
await glide('.narrative, [class*="narr"]', 260, 1400);

// Root cause: the payments deploy that started it
await page.locator('tbody tr', { hasText: '07:02:11' }).first().click();
await hold(2600);
await glide('.narrative, [class*="narr"]', 520, 1600);

// Live reconstruction
await page.locator('button', { hasText: 'Re-run' }).click();
await hold(2400);
await page.waitForFunction(() => document.body.innerText.includes('✓ done'), { timeout: 30000 });
await hold(1600);

// Land on the narrative summary
await glide('.narrative, [class*="narr"]', 0, 1800);
await hold(2600);

await browser.close();
console.log('frames:', n, 'seconds:', ((Date.now()-t0)/1000).toFixed(1));
