import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import handler, { archiveRange } from '../api/archive.js';
import manifest from '../src/config/archive-offsets.json' with { type: 'json' };

test('archive only serves versioned, catalogued blocks', () => {
  assert.ok(archiveRange(manifest.version, 'i0.bin'));
  for (const file of ['i999999.bin', 'i01.bin', 'g-1.bin', '../games', 'https://example.org', ['i0.bin']]) {
    assert.equal(archiveRange(manifest.version, file), null);
  }
  assert.equal(archiveRange('old', 'i0.bin'), null);
});

function responseRecorder() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    end(body) { this.body = body; return this; },
  };
}

test('rejects an upstream full-file response and never caches a failure', async () => {
  const oldFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(gzipSync('unexpected'), { status: 200 });
    const res = responseRecorder();
    await handler({ method: 'GET', query: { version: manifest.version, file: 'i0.bin' } }, res);
    assert.equal(res.code, 503);
    assert.equal(res.headers['Cache-Control'], 'no-store');
  } finally { globalThis.fetch = oldFetch; }
});
