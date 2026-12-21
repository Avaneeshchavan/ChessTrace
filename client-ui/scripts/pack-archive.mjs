// Run after the full local archive build. Generate a seekable release asset
// and compact offset table. The app deployment needs only the offset table.
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { gzipSync } from 'node:zlib';
import { archive, archivePath } from '../src/config/broadcast.js';

const output = process.argv[2];
if (!output) throw new Error('Pass a destination for the packed release file.');
const folder = new URL('../dist' + archivePath + '/', import.meta.url);
const index = await readdir(folder);
const manifest = { version: archivePath.split('/').at(-1), bytes: 0, sha256: '', i: [], g: [] };
const hash = createHash('sha256');
const stream = createWriteStream(output, { flags: 'wx' });
for (const kind of ['i', 'g']) {
  const count = index.filter(name => new RegExp('^' + kind + '[0-9]+\\.bin$').test(name)).length;
  if (!count || (kind === 'i' && count !== 65536 / archive.bucketsPerIndex)) throw new Error('Incomplete archive.');
  const offsets = [manifest.bytes];
  for (let i = 0; i < count; i++) {
    const block = await readFile(new URL(kind + i + '.bin', folder));
    const packed = gzipSync(block, { level: 3 });
    hash.update(packed);
    if (!stream.write(packed)) await once(stream, 'drain');
    manifest.bytes += packed.length;
    offsets.push(manifest.bytes);
  }
  manifest[kind] = offsets;
}
stream.end();
await finished(stream);
if (manifest.bytes >= 2 * 1024 ** 3) throw new Error('Packed archive exceeds GitHub release asset limit.');
manifest.sha256 = hash.digest('hex');
await writeFile(new URL('../src/config/archive-offsets.json', import.meta.url), JSON.stringify(manifest) + '\n');
console.log('Packed archive', manifest.bytes, 'bytes', 'SHA-256', manifest.sha256);
