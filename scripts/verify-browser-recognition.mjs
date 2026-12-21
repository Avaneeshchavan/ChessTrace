// Pass a private JSON manifest: [{ "image": "relative.png", "fen": "...", "width": 390 }].
// Omit width to test both viewport sizes. Keep user screenshots and manifests private.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const playwright = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const engine = process.env.BROWSER_ENGINE || 'chromium';
const site = new URL(process.argv[2] || 'http://localhost:4173').origin;
const manifest = process.argv[3];
const cases = manifest ? JSON.parse(await readFile(manifest, 'utf8')) : [];
const output = process.env.RECOGNITION_EVIDENCE || '/tmp/chesstrace-recognition';
await mkdir(output, { recursive: true });
const browser = await playwright[engine].launch();
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390, reducedMotion: 'reduce' });
    const scannerRequests = [];
    page.on('request', request => {
      if (/onrender\.com|:8000\//.test(request.url())) scannerRequests.push(request.url());
    });
    await page.route(/onrender\.com|:8000\//, route => route.abort());
    await page.addInitScript(() => {
      localStorage.setItem('token', 'fixture-token');
      localStorage.setItem('user', JSON.stringify({ id: 'fixture', displayName: 'QA' }));
    });
    await page.goto(site + (cases.length ? '/lens' : '/sample'));
    const trials = cases.length ? cases.filter(row => !row.width || row.width === width) : [
      { fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR' },
    ];
    let correct = 0;
    const times = [];
    for (const [index, row] of trials.entries()) {
      if (manifest) await page.getByLabel('Board screenshot', { exact: true }).setInputFiles(resolve(dirname(manifest), row.image));
      else await page.getByRole('button', { name: 'Scan it live' }).click();
      const confirm = page.getByRole('button', { name: 'Looks right' });
      await confirm.waitFor();
      await page.getByAltText('Screenshot being cropped').evaluate(img => img.decode());
      const start = performance.now();
      await confirm.click();
      await page.getByText('Scanned on this device').waitFor({ timeout: 25000 });
      const review = page.getByRole('region', { name: 'Review detected position' });
      await review.waitFor();
      times.push(Math.round(performance.now() - start));
      if ((await review.locator('details p').textContent()).split(' ')[0] === row.fen.split(' ')[0]) correct++;
      if (!index) {
        await review.locator('.review-board').scrollIntoViewIfNeeded();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        await page.screenshot({ path: output + '/' + engine + '-' + width + '.png' });
      }
    }
    assert.deepEqual(scannerRequests, []);
    console.log(engine, width, { exact: correct, total: trials.length, scanMs: times.sort((a,b) => a-b)[Math.floor(times.length/2)], scannerRequests: scannerRequests.length });
    assert.equal(correct, trials.length);
    await page.close();
  }
} finally {
  await browser.close();
}
