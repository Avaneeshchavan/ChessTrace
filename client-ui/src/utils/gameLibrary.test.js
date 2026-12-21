import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openLibrary, searchLibrary } from './gameLibrary.js';

const layout = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
const fen = layout + ' b KQkq - 0 1';

// Single entry with every castling right and Black to play.
async function fixture(pgn = '1. e4 e5 1-0', source = 'https://lichess.org/broadcast/test') {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(layout)));
  const data = new Uint8Array(276 + 65537 * 4 + 14);
  const view = new DataView(data.buffer);
  data.set(new TextEncoder().encode('CTDB0001'));
  for (const offset of [8, 12, 16]) view.setUint32(offset, 1);
  const prefix = digest[0] * 256 + digest[1];
  for (let i = prefix + 1; i <= 65536; i++) view.setUint32(276 + i * 4, 1);
  data.set(digest.slice(0, 8), data.length - 14);
  data[data.length - 6] = 31;
  data[data.length - 1] = 1;
  const game = JSON.stringify(['A', 'B', 'Test', '2026', '1-0', source, pgn]);
  return openLibrary(new Blob([data, new Uint8Array([0, game.length]), game]));
}

test('library distinguishes exact, layout-only and absent positions', async () => {
  const library = await fixture();
  const result = await searchLibrary(library, fen);
  assert.equal(result.exact, true);
  assert.equal((await result.load(0, 5))[0].halfMove, 1);
  const broader = await searchLibrary(library, layout + ' w - - 0 1');
  assert.equal(broader.exact, false);
  assert.equal((await broader.load(0, 5))[0].fenCore, layout + ' b KQkq');
  assert.equal((await searchLibrary(library, '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).count, 0);
});

test('library rejects a short file and a mismatched replay', async () => {
  await assert.rejects(openLibrary(new Blob(['bad'])), /incomplete/);
  const result = await searchLibrary(await fixture('1. d4 d5 1-0'), fen);
  await assert.rejects(result.load(0, 5), /Invalid/);
});

test('verified historical games keep their source and reject unrelated links', async () => {
  const source = 'https://github.com/brianerdelyi/ChessPGN/blob/main/test.pgn';
  const result = await searchLibrary(await fixture(undefined, source), fen);
  assert.equal((await result.load(0, 1))[0].source, source);
  const other = await searchLibrary(await fixture(undefined, 'https://example.com/game'), fen);
  await assert.rejects(other.load(0, 1), /Invalid/);
});

test('archive outage and confirmed miss have different fallback results', async () => {
  const { searchArchive } = await import('./gameLibrary.js');
  const signal = new AbortController().signal;
  const fallback = async () => ({ matches: [], matchType: 'similar' });
  const miss = await searchArchive(fen, signal, fallback, async () => null);
  assert.equal(miss.archiveSearched, true);
  const failed = await searchArchive(fen, signal, fallback, async () => { throw Error('offline'); });
  assert.equal(failed.archiveUnavailable, true);
  assert.equal(failed.archiveSearched, false);
  const hit = { matchType: 'broadcast' };
  assert.equal(await searchArchive(fen, signal, () => assert.fail('unexpected fallback'), async () => hit), hit);
  const cancel = new AbortController();
  cancel.abort();
  await assert.rejects(searchArchive(fen, cancel.signal, () => assert.fail('canceled fallback'), async () => null), { name: 'AbortError' });
});
