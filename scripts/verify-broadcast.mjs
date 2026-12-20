import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const origin = new URL(process.argv[2] || 'http://localhost:4173').origin;
const output = process.env.BROADCAST_EVIDENCE || '/tmp/chesstrace-broadcast';
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: width === 390, reducedMotion: 'reduce' });
    const errors = [], blocks = [], unexpected = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/broadcast/')) blocks.push(path);
      if (path.includes('.ctdb') || path.includes('/api/search')) unexpected.push(path);
    });
    async function capture(name) {
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(await page.locator('vite-error-overlay').count(), 0);
      await page.screenshot({ path: output + '/' + width + '-' + name + '.png', fullPage: true });
    }
    page.setDefaultTimeout(18000);
    await page.goto(origin + '/sample');
    await page.getByText('Three example replays').waitFor();
    assert.equal(blocks.length, 0);
    assert.equal(await page.locator('input[accept=".ctdb"]').count(), 0);
    const search = page.getByRole('button', { name: 'Search this position' });
    const results = page.getByRole('region', { name: 'Broadcast games' });
    const start = Date.now();
    await search.click();
    await results.getByText(/Exact position · 100 available replays/).waitFor();
    const ms = Date.now() - start;
    const bytes = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(r => r.name.includes('/broadcast/')).reduce((sum, r) => sum + r.decodedBodySize, 0));
    console.log({ width, ms, bytes, requests: blocks.length });
    assert.ok(blocks.length > 0 && bytes > 0 && bytes < 900000);
    await capture('matches');
    await results.getByRole('button', { name: 'Next', exact: true }).click();
    await results.getByText('2 / 20').waitFor();
    await results.getByRole('button', { name: 'Replay', exact: true }).first().click();
    await results.getByText('1. e4', { exact: true }).waitFor();
    await results.getByRole('button', { name: 'Next move' }).click();
    await results.locator('.replay-controls').getByText(/1…/).waitFor();
    await capture('replay');
    await page.getByLabel('Side to move').selectOption('w');
    await page.getByLabel('Confirm the game state').check();
    await search.click();
    await results.getByText(/Piece layout only/).waitFor();
    await capture('broader');
    assert.deepEqual(unexpected, []);
    await page.goto(origin + '/auth?mode=register');
    await page.getByRole('heading', { name: 'Create your account.' }).waitFor();
    if (origin === 'http://localhost:4173' && process.env.EXPECT_API_DOWN) {
      await page.getByText('The local API is unavailable.', { exact: false }).waitFor({ timeout: 4000 });
    }
    await capture('auth');
    assert.deepEqual(errors, []);
    console.log('PASS', origin, width);
    await page.close();
  }
} finally {
  await browser.close();
}
