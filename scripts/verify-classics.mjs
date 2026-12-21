// Paired retrieval check. This measures catalog coverage, not random puzzle success.
import assert from 'node:assert/strict';
import { openAsBlob, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { archive } from '../client-ui/src/config/broadcast.js';
import { openLibrary, searchLibrary, searchBroadcasts } from '../client-ui/src/utils/gameLibrary.js';

const { Chess } = createRequire(new URL('../client-ui/package.json', import.meta.url))('chess.js');
const games = JSON.parse(readFileSync(new URL('../data/classic-games.json', import.meta.url)));
const old = await openLibrary(await openAsBlob('data/Lichess-2020-2026.ctdb'));
const current = await openLibrary(await openAsBlob('data/' + archive.file));
const http = globalThis.fetch;
const site = process.argv[2];
if (site) globalThis.fetch = (path, options) => http(new URL(path, site), options);
const samples = { middlegame: new Set(), endgame: new Set() };
for (const [, , , , , , pgn] of games) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const moves = chess.history({ verbose: true });
  for (const [group, find] of [
    ['middlegame', (pieces, ply) => ply === 30 && pieces > 10],
    ['endgame', (pieces, ply) => ply >= 40 && pieces <= 10],
  ]) {
    const step = moves.find(({ after }, i) => find(after.split(' ')[0].replace(/[^a-z]/gi, '').length, i + 1));
    if (step) samples[group].add(step.after.split(' ', 3).join(' '));
  }
}
for (const [group, fens] of Object.entries(samples)) {
  let before = 0, after = 0, replayed = 0;
  for (const fen of fens) {
    const prior = await searchLibrary(old, fen);
    const hit = await searchLibrary(current, fen);
    if (prior.exact) before++;
    if (!hit.exact) continue;
    after++;
    if (!prior.exact && !replayed) {
      const [game] = site ? (await searchBroadcasts(fen, new AbortController().signal)).first : await hit.load(0, 1);
      assert.equal(game.fenCore, fen);
      assert.ok(game.source.startsWith('https://github.com/brianerdelyi/ChessPGN/blob/'));
      replayed++;
    }
  }
  console.log(group, { sampled: fens.size, before, after, replayed });
  assert.ok(replayed && after === fens.size);
}
