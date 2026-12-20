// Publish the index outside /assets so the service worker never precaches it.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { archive, archivePath } from '../src/config/broadcast.js';

const path = new URL('../../data/Lichess-2026-Jan-Nov.ctdb', import.meta.url);

async function source() {
  if (existsSync(path)) return readFile(path);
  if (process.env.VERCEL !== '1' && !process.env.REQUIRE_BROADCAST) return null;
  const url = 'https://github.com/Avaneeshchavan/ChessTrace/releases/download/' + archive.release + '/lichess-2026.ctdb.gz';
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw new Error('Broadcast archive unavailable: HTTP ' + response.status);
  return gunzipSync(await response.arrayBuffer(), { maxOutputLength: 615126248 });
}

const file = await source();
if (!file) {
  console.log('No local broadcast export. Server search remains available.');
} else {
  if (createHash('sha256').update(file).digest('hex') !== archive.sha256 ||
      file.toString('ascii', 0, 8) !== 'CTDB0001' || file.readUInt32BE(8) !== archive.games) {
    throw new Error('Unexpected broadcast export. Refusing to publish.');
  }
  const dir = 'dist' + archivePath;
  await mkdir(dir, { recursive: true });
  const directory = 276, entries = directory + 65537 * 4, rowSize = 14;
  const records = entries + file.readUInt32BE(16) * rowSize;
  // Group 16 adjacent hash buckets. One request gets the local offsets and rows.
  for (let i = 0; i < 4096; i++) {
    const offsets = Buffer.alloc(17 * 4);
    const first = directory + i * 16 * 4;
    const base = file.readUInt32BE(first);
    for (let j = 0; j <= 16; j++) offsets.writeUInt32BE(file.readUInt32BE(first + j * 4) - base, j * 4);
    const start = entries + base * rowSize;
    const end = start + offsets.readUInt32BE(64) * rowSize;
    await writeFile(dir + '/i' + i + '.bin', Buffer.concat([offsets, file.subarray(start, end)]));
  }
  for (let start = records, i = 0; start < file.length; start += archive.blockBytes, i++) {
    await writeFile(dir + '/g' + i + '.bin', file.subarray(start, start + archive.blockBytes));
  }
  console.log('Published search blocks for ' + archive.games + ' games.');
}
