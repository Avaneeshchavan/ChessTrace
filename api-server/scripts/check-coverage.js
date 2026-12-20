// Repeatable retrieval check on a disposable local database. No production writes.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { storageProfile } = require('../config/storage');
const { acceptsBroadcast, sourceGames } = require('./lib/curated');
const { prepareGame } = require('./lib/pgn');
const { writeCompactBatch } = require('./lib/compact-ingest');
const { withCompactScratch } = require('./lib/compact-scratch');
const createSearchRouter = require('../src/routes/searchRoutes');

const profile = storageProfile('mvp');
const sampleSize = 20;
const samplePly = 16;

async function sample(file) {
  const examples = new Map();
  for await (const raw of sourceGames(file)) {
    if (!acceptsBroadcast(raw.headers, profile)) continue;
    const game = prepareGame(raw, { ...profile, minElo: profile.minRating, completedOnly: true, includeMovetext: true });
    const core = game?.positions[samplePly - 1]?.fenCore;
    // Ensure that removing castling rights actually changes every query.
    if (!core || core.endsWith(' -')) continue;
    const layout = core.split(' ')[0];
    if (!examples.has(layout)) examples.set(layout, { core, layout, game: { ...game, headers: raw.headers } });
    if (examples.size === sampleSize * 2) return [...examples.values()];
  }
  throw new Error('Not enough distinct eligible positions in this broadcast archive.');
}

async function run(db) {
  const examples = await sample(process.argv[2]);
  const indexed = examples.slice(0, sampleSize);
  const heldOut = examples.slice(sampleSize);
  const inserted = await writeCompactBatch(db, indexed.map(row => row.game), profile, { sourceId: 'lichess-broadcast' });
  assert.equal(inserted.games, sampleSize);
  const app = express();
  app.use('/search', createSearchRouter(db));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function query(path) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/search${path}`);
    assert.equal(response.status, 200);
    return response.json();
  }

  async function measure(rows, stripRights = false) {
    const counts = { exact: 0, placementOnly: 0, missing: 0 };
    for (const { core, layout } of rows) {
      const fen = stripRights ? core.replace(/\S+$/, '-') : core;
      const result = await query('?' + new URLSearchParams({ fen }));
      if (result.matchType === 'exact') {
        assert.ok(result.matches.some(match => match.fenCore === fen));
        counts.exact++;
      } else {
        const broader = await query('/placement?' + new URLSearchParams({ placement: layout }));
        if (broader.matches.some(match => match.fenCore.split(' ')[0] === layout)) counts.placementOnly++;
        else counts.missing++;
      }
    }
    return counts;
  }

  try {
    const known = await measure(indexed);
    const withoutRights = await measure(indexed, true);
    const unseen = await measure(heldOut);
    console.log(JSON.stringify({ samplePly, inserted, known, withoutRights, unseen }));
    assert.equal(known.exact, sampleSize);
    assert.equal(withoutRights.missing, 0);
  } finally {
    server.close();
  }
}

if (!process.argv[2]) throw new Error('Pass a local Lichess broadcast PGN or PGN.zst archive.');
process.env.USE_COMPACT_STORAGE = 'true';
withCompactScratch(run).catch(error => { console.error(error.message); process.exitCode = 1; });
