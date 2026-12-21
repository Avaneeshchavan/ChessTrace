import { gunzipSync } from 'node:zlib';
import manifest from '../src/config/archive-offsets.json' with { type: 'json' };

const asset = 'https://github.com/Avaneeshchavan/ChessTrace/releases/download/archive-blocks-2026-11-v1/blocks.bin';
const maxBlock = 1024 * 1024;

export function archiveRange(version, file) {
  if (version !== manifest.version || typeof file !== 'string') return null;
  const match = /^([ig])(0|[1-9][0-9]{0,5})\.bin$/.exec(file);
  if (!match) return null;
  const offsets = manifest[match[1]];
  const i = Number(match[2]);
  if (i + 1 >= offsets.length) return null;
  const start = offsets[i], end = offsets[i + 1] - 1;
  if (start < 0 || end < start || end >= manifest.bytes || end - start >= maxBlock) return null;
  return { start, end };
}

export default async function handler(req, res) {
  const range = archiveRange(req.query?.version, req.query?.file);
  if (req.method !== 'GET' || !range) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).end();
  }
  try {
    const { start, end } = range;
    const response = await fetch(asset, {
      headers: { Range: `bytes=${start}-${end}`, 'Accept-Encoding': 'identity' },
      signal: AbortSignal.timeout(8000),
    });
    // Refuse a full-file response. The archive is larger than function memory.
    if (response.status !== 206 ||
        response.headers.get('content-range') !== `bytes ${start}-${end}/${manifest.bytes}` ||
        Number(response.headers.get('content-length')) !== end - start + 1) {
      await response.body?.cancel();
      throw new Error('Invalid release range');
    }
    const compressed = Buffer.from(await response.arrayBuffer());
    if (compressed.length !== end - start + 1) throw new Error('Truncated range');
    const block = gunzipSync(compressed, { maxOutputLength: maxBlock });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=31536000');
    return res.status(200).end(block);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).end('Game archive is temporarily unavailable.');
  }
}
