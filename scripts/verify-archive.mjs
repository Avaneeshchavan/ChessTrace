// Check deployed-format files against all CTDB game offsets. Optionally verify
// a replay for each year using real HTTP requests against a preview or production.
import assert from 'node:assert/strict';
import { openAsBlob, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { archive, archivePath } from '../client-ui/src/config/broadcast.js';
import { openLibrary, searchBroadcasts, searchLibrary } from '../client-ui/src/utils/gameLibrary.js';

const { Chess } = createRequire(new URL('../client-ui/package.json', import.meta.url))('chess.js');
const dir = new URL('../client-ui/dist' + archivePath + '/', import.meta.url);
const file = await openAsBlob(new URL('../data/' + archive.file, import.meta.url));
const library = await openLibrary(file);
const original = process.argv[3] && await openLibrary(await openAsBlob(process.argv[3]));
const indexed = new Set();
const group = archive.bucketsPerIndex;
let links = 0;
for (let i = 0; i < 65536 / group; i++) {
  const block = readFileSync(new URL('i' + i + '.bin', dir));
  const start = (group + 1) * 4;
  const count = block.readUInt32BE(group * 4);
  assert.equal(block.length, start + count * 14);
  for (let row = start; row < block.length; row += 14) indexed.add(block.readUInt32BE(row + 9));
  links += count;
}
assert.equal(links, library.entries);
assert.equal(indexed.size, library.games);

const examples = new Map();
let tail = Buffer.alloc(0), offset = 0, records = 0;
for (let n = 0; offset + tail.length < file.size - library.gamesStart; n++) {
  const bytes = Buffer.concat([tail, readFileSync(new URL('g' + n + '.bin', dir))]);
  let start = 0;
  while (start + 2 <= bytes.length) {
    const end = start + 2 + bytes.readUInt16BE(start);
    if (end > bytes.length) break;
    assert.ok(indexed.delete(offset), 'Unreachable replay ' + offset);
    const [, , , date, , , pgn] = JSON.parse(bytes.toString('utf8', start + 2, end));
    const year = date.slice(0, 4);
    if (/^202[0-6]\.0[2-9]\./.test(date) && !examples.has(year) && pgn.length > 250) {
      const chess = new Chess();
      chess.loadPgn(pgn);
      const fen = chess.history({ verbose: true })[29]?.after;
      if (fen) examples.set(year, { fen, id: offset, pgn });
    }
    offset += end - start;
    start = end;
    records++;
  }
  tail = bytes.subarray(start);
}
assert.equal(offset, file.size - library.gamesStart);
assert.equal(indexed.size, 0);
assert.equal(records, archive.games);
console.log('All records reachable', { records, links, positions: library.positions });
assert.deepEqual([...examples.keys()].sort(), ['2020', '2021', '2022', '2023', '2024', '2025', '2026']);
const http = globalThis.fetch;
globalThis.fetch = async (path, options) => process.argv[2]
  ? http(new URL(path, process.argv[2]), options)
  : new Response(readFileSync(new URL('../client-ui/dist' + path, import.meta.url)));
for (const [year, { fen, id, pgn }] of examples) {
  const matches = await searchBroadcasts(fen, new AbortController().signal);
  assert.ok(matches?.exact && matches.first.some(game => game.id === id && game.pgn === pgn));
  const prior = original ? (await searchLibrary(original, fen)).count : 'not measured';
  console.log('PASS', year, 'ply 30, prior matches', prior, 'current matches', matches.count);
}
