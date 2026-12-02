import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = 'https://provides-apparently-enterprises-sitting.trycloudflare.com/';
fs.rmSync('/tmp/poc_video', { recursive: true, force: true });
fs.mkdirSync('/tmp/poc_video', { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1600, height: 900 },
  colorScheme: 'dark',
  recordVideo: { dir: '/tmp/poc_video', size: { width: 1600, height: 900 } },
});
const page = await ctx.newPage();
const wait = (ms) => page.waitForTimeout(ms);
const done = async () => {
  await page.waitForFunction(() => document.body.innerText.includes('✓ done'), { timeout: 60000 });
};

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await wait(1000);
await done();            // tunnel buffers ~10s, then bursts
await wait(3200);        // let the graph settle on screen

await page.locator('tbody tr', { hasText: '07:05:00' }).first().click();
await wait(4000);

await page.locator('tbody tr', { hasText: '07:02:11' }).first().click();
await wait(4000);

await page.mouse.move(1330, 500);
await page.mouse.wheel(0, 360); await wait(2600);
await page.mouse.wheel(0, 360); await wait(2800);

await page.locator('button', { hasText: 'Re-run' }).click();
await wait(2000);
await done();
await wait(2800);

await ctx.close();
await browser.close();
console.log('video:', fs.readdirSync('/tmp/poc_video').join(','));
