// Read-only compatibility check for a generated broadcast library on Node 22.
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { openLibrary, searchLibrary } from '../client-ui/src/utils/gameLibrary.js';

const path = process.argv[2];
if (!path) throw new Error('Pass a .ctdb file built by scripts/build-library.py.');
const library = await openLibrary(await openAsBlob(path));
const layout = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
const exact = await searchLibrary(library, layout + ' b KQkq - 0 1');
assert.ok(exact.exact && exact.count > 0);
for (let i = 0; i < exact.count; i += 5) {
  for (const game of await exact.load(i, 5)) {
    assert.equal(game.fenCore, layout + ' b KQkq');
    assert.ok(game.source.startsWith('https://lichess.org/broadcast/') || game.source.startsWith('https://github.com/brianerdelyi/ChessPGN/blob/'));
  }
}
const broader = await searchLibrary(library, layout + ' w KQkq - 0 1');
assert.ok(!broader.exact && broader.count > 0);
const [first] = await broader.load(0, 1);
assert.equal(first.fenCore.split(' ')[0], layout);
const absent = await searchLibrary(library, '8/8/8/8/8/8/8/8 w - - 0 1');
assert.equal(absent.count, 0);
await assert.rejects(openLibrary(new Blob(['not a library'])), /Invalid/);
await assert.rejects(openLibrary(library.file.slice(0, 300)), /incomplete/);
console.log('PASS', library.games, 'games,', library.positions, 'positions,', exact.count, 'verified e4 replays');
