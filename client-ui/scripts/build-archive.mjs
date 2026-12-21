// Publish the index outside /assets so the service worker never precaches it.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { Chess } from 'chess.js';
import { archive, archivePath } from '../src/config/broadcast.js';

const path = new URL('../../data/' + archive.file, import.meta.url);
const directory = 276, entries = directory + 65537 * 4, rowSize = 14;

// The per-position cap can hide short games entirely. Reserve a slot at
// their final position, taking only a slot whose game still has other hits.
function ensureCoverage(file, records) {
  const counts = new Map();
  for (let i = entries; i < records; i += rowSize) {
    const offset = file.readUInt32BE(i + 9);
    counts.set(offset, (counts.get(offset) || 0) + 1);
  }
  for (let start = records; start < file.length; start += file.readUInt16BE(start) + 2) {
    const offset = start - records;
    if (counts.has(offset)) continue;
    const end = start + 2 + file.readUInt16BE(start);
    const chess = new Chess();
    chess.loadPgn(JSON.parse(file.toString('utf8', start + 2, end))[6]);
    const [layout, turn, rights] = chess.fen().split(' ');
    const key = createHash('sha256').update(layout).digest();
    const state = [...'KQkq'].reduce((n, flag, bit) => rights.includes(flag) ? n | (2 << bit) : n, Number(turn === 'b'));
    const bucket = directory + key.readUInt16BE(0) * 4;
    const first = entries + file.readUInt32BE(bucket) * rowSize;
    const last = entries + file.readUInt32BE(bucket + 4) * rowSize;
    for (let i = last - rowSize; i >= first; i -= rowSize) {
      if (file[i + 8] !== state || file.readBigUInt64BE(i) !== key.readBigUInt64BE()) continue;
      const previous = file.readUInt32BE(i + 9);
      if (counts.get(previous) < 2) continue;
      file.writeUInt32BE(offset, i + 9);
      file.writeUInt8(chess.history().length, i + 13);
      counts.set(previous, counts.get(previous) - 1);
      counts.set(offset, 1);
      break;
    }
    if (!counts.has(offset)) throw new Error('No searchable position for broadcast game at ' + offset);
  }
  if (counts.size !== archive.games) throw new Error('Broadcast game count mismatch');
}

async function source() {
  if (existsSync(path)) return createReadStream(path);
  if (process.env.VERCEL !== '1' && !process.env.REQUIRE_BROADCAST) return null;
  const url = 'https://github.com/Avaneeshchavan/ChessTrace/releases/download/' + archive.release + '/' + archive.asset;
  const response = await fetch(url, { signal: AbortSignal.timeout(900_000) });
  if (!response.ok) throw new Error('Broadcast archive unavailable: HTTP ' + response.status);
  return Readable.fromWeb(response.body).compose(createGunzip());
}

const stream = await source();
if (!stream) {
  console.log('No local broadcast export. Server search remains available.');
} else {
  // Read large exports once, without holding the compressed file or a second copy in memory.
  const file = Buffer.allocUnsafe(archive.bytes);
  const hash = createHash('sha256');
  let written = 0;
  for await (const chunk of stream) {
    if (written + chunk.length > archive.bytes) throw new Error('Oversized broadcast export');
    hash.update(chunk);
    file.set(chunk, written);
    written += chunk.length;
  }
  if (written !== archive.bytes || hash.digest('hex') !== archive.sha256 ||
      file.toString('ascii', 0, 8) !== 'CTDB0001' || file.readUInt32BE(8) !== archive.games) {
    throw new Error('Unexpected broadcast export. Refusing to publish.');
  }
  const dir = 'dist' + archivePath;
  await mkdir(dir, { recursive: true });
  const records = entries + file.readUInt32BE(16) * rowSize;
  ensureCoverage(file, records);
  // Smaller groups keep individual lookups small as the archive grows.
  const group = archive.bucketsPerIndex;
  for (let i = 0; i < 65536 / group; i++) {
    const offsets = Buffer.alloc((group + 1) * 4);
    const first = directory + i * group * 4;
    const base = file.readUInt32BE(first);
    for (let j = 0; j <= group; j++) offsets.writeUInt32BE(file.readUInt32BE(first + j * 4) - base, j * 4);
    const start = entries + base * rowSize;
    const end = start + offsets.readUInt32BE(group * 4) * rowSize;
    await writeFile(dir + '/i' + i + '.bin', Buffer.concat([offsets, file.subarray(start, end)]));
  }
  for (let start = records, i = 0; start < file.length; start += archive.blockBytes, i++) {
    await writeFile(dir + '/g' + i + '.bin', file.subarray(start, start + archive.blockBytes));
  }
  console.log('Published search blocks for ' + archive.games + ' games.');
}
