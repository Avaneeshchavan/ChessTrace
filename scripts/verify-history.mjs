import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const output = process.env.HISTORY_EVIDENCE || '/tmp/chesstrace-history';
const origin = new URL(process.argv[2] || 'http://localhost:4173').origin;
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  for (const width of [1280, 390]) {
    const mobile = width === 390;
    const page = await browser.newPage({ viewport: { width, height: 840 }, hasTouch: mobile, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = name => page.getByRole('button', { name, exact: true });
    const tap = locator => mobile ? locator.tap() : locator.click();
    const capture = async name => {
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.screenshot({ path: output + '/' + width + '-' + name + '.png', fullPage: true });
    };
    await page.goto(origin + '/sandbox?setup=1');
    await tap(button('Starting position'));
    await tap(page.locator('.review-board button[aria-label^="d2:"]'));
    await page.getByLabel('Piece on d2').selectOption('');
    await tap(button('Undo'));
    assert.equal(await page.getByLabel('Piece on d2').inputValue(), 'wP');
    await tap(button('Redo'));
    assert.equal(await page.getByLabel('Piece on d2').inputValue(), '');
    await tap(button('Undo'));
    await capture('editor');
    await tap(button('Use this position'));
    const board = page.locator('.sandbox-play-area cg-board');
    const play = async (from, to, san) => {
      await board.scrollIntoViewIfNeeded();
      const { width: size } = await board.boundingBox();
      for (const square of [from, to]) {
        const position = { x: (square.charCodeAt(0) - 96.5) * size / 8, y: (8.5 - Number(square[1])) * size / 8 };
        if (mobile) await board.tap({ position });
        else await board.click({ position });
      }
      await page.locator('.move-ledger [aria-current="step"]').filter({ hasText: san }).waitFor();
    };
    await play('d2', 'd4', 'd4');
    await tap(button('Find matching games'));
    await page.getByText(/Exact position ·/).waitFor();
    await tap(button('Undo'));
    assert.equal(await page.getByRole('region', { name: 'Broadcast games' }).count(), 0);
    assert.ok(await button('Undo').isDisabled());
    await tap(button('Redo'));
    await play('d7', 'd5', 'd5');
    await tap(button('d4'));
    await tap(button('Undo'));
    await capture('rewind');
    await play('c2', 'c4', 'c4');
    assert.ok(await button('Redo').isDisabled());
    assert.equal(await page.locator('.move-ledger button').count(), 1);
    await capture('c4');
    await tap(page.getByText('Load a position (FEN)'));
    const fen = page.getByLabel(/Position code/);
    assert.match(await fen.inputValue(), /2P5.* b KQkq/);
    const castle = '4k3/8/8/8/8/8/8/4K2R w K - 0 12';
    await fen.fill(castle);
    assert.ok(await button('Undo').isDisabled());
    await play('e1', 'g1', 'O-O');
    await tap(button('Undo'));
    assert.equal(await fen.inputValue(), castle);
    assert.deepEqual(errors, []);
    console.log('PASS', width, 'editor, d4 d5, undo/redo, c4 branch, search reset, castling');
    await page.close();
  }
} finally {
  await browser.close();
}
