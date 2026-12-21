import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { startMobileFixture } from './mobile-fixture.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const fixture = process.argv[2] ? null : await startMobileFixture();
const site = process.argv[2] || fixture.origin;
const output = process.env.LAUNCH_EVIDENCE || '/tmp/chesstrace-launch';
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390, reducedMotion: 'reduce' });
    page.setDefaultTimeout(20000);
    const scanner = [], api = [], errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('request', r => {
      if (/onrender\.com|:8000\//.test(r.url())) scanner.push(r.url());
      if (/chesstrace-express\.vercel\.app|:5001\//.test(r.url())) api.push(r.url());
    });
    await page.route(/onrender\.com|:8000\//, route => route.abort());
    if (fixture) {
      await page.route('**/broadcast/**', route => route.fulfill({ status: 503 }));
      await page.route('http://localhost:5001/api/search?**', route => route.fulfill({ json: {
        matchType: 'exact', matchingGameCount: 1, replayCount: 1, matches: [{
          id: 'match', gameId: 'game', fenCore: fen.split(' ', 3).join(' '), halfMove: 1,
          game: { id: 'game', whiteName: 'Test White', blackName: 'Test Black', pgn: '1. e4 e5 1-0' },
          replayPgn: '1. e4 e5 1-0',
        }],
      }, headers: { 'Access-Control-Allow-Origin': '*' } }));
    }
    async function capture(name) {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.screenshot({ path: output + '/' + width + '-' + name + '.png' });
    }
    await page.goto(site);
    await page.getByRole('link', { name: 'Scan your board' }).click();
    assert.equal(new URL(page.url()).pathname, '/lens');
    await page.getByLabel('Board screenshot', { exact: true }).setInputFiles('client-ui/public/product/guided-e4.png');
    await page.getByAltText('Screenshot being cropped').evaluate(image => image.decode());
    await page.getByRole('button', { name: 'Looks right' }).click();
    await page.getByText('Scanned on this device').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
    assert.deepEqual(scanner, []);
    assert.deepEqual(api, []);
    const review = page.getByRole('region', { name: 'Review detected position' });
    assert.equal((await review.locator('details p').textContent()).split(' ')[0], fen.split(' ')[0]);
    await page.getByLabel('Side to move').selectOption('b');
    for (const label of ['White kingside', 'White queenside', 'Black kingside', 'Black queenside']) {
      await page.getByRole('checkbox', { name: label }).check();
    }
    await page.getByLabel('Confirm the game state').check();
    await capture('guest-scan');
    await page.getByRole('button', { name: 'Search this position' }).click();
    if (fixture) await page.getByText(/large game archive is temporarily unavailable/).waitFor();
    else await page.getByRole('region', { name: 'Broadcast games' }).getByText(/Exact position · 100 available/).waitFor();
    await page.getByRole('button', { name: 'Replay', exact: true }).first().click();
    await page.getByRole('region', { name: 'Game replay' }).getByText('1. e4', { exact: true }).waitFor();
    await capture('guest-replay');
    await page.getByRole('link', { name: 'Analyse in Sandbox' }).click();
    await page.getByText('Load a position (FEN)').click();
    assert.equal(await page.getByLabel(/Position code/).inputValue(), fen);
    await page.getByRole('button', { name: 'Find matching games' }).click();
    if (fixture) {
      const fallback = page.getByRole('region', { name: 'Server game results' });
      await fallback.getByText(/large archive is temporarily unavailable/).waitFor();
      await fallback.getByRole('button', { name: 'Replay' }).click();
      await fallback.getByRole('region', { name: 'Game replay' }).getByText('1. e4', { exact: true }).waitFor();
    } else await page.getByRole('region', { name: 'Broadcast games' }).waitFor();
    await capture('guest-sandbox');
    if (fixture) {
      await page.getByRole('link', { name: 'Sign in to save this puzzle' }).click();
      await page.getByLabel('Email', { exact: true }).fill('fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill('fixture-password');
      await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
      await page.waitForURL('**/sandbox');
      await page.getByText('Load a position (FEN)').click();
      assert.equal(await page.getByLabel(/Position code/).inputValue(), fen);
      await page.evaluate(() => localStorage.setItem('token', 'header.' + btoa(JSON.stringify({ exp: 1 })) + '.signature'));
      await page.goto(site + '/settings');
      await page.waitForURL('**/auth');
      assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
      await capture('expired-auth');
    }
    assert.deepEqual(scanner, []);
    assert.deepEqual(errors, []);
    console.log('PASS', width, fixture ? 'fixture fallback replay, guest sign-in handoff and expiry' : 'live guest scan, exact replay and Sandbox');
    await page.close();
  }
} finally {
  await browser.close();
  fixture?.close();
}
