import { Chess } from 'chess.js';
import { archive, archivePath } from '../config/broadcast.js';

// CTDB0001 is produced by scripts/build-library.py. Only read the matching
// bucket and its game records, even when the library is hundreds of MB.
const header = 20 + 256;
const indexStart = header + 65537 * 4;
const entrySize = 14;
const decoder = new TextDecoder('utf-8', { fatal: true });

function check(valid) {
  if (!valid) throw new Error('Invalid or incomplete ChessTrace archive.');
}

async function read(file, offset, bytes) {
  check(offset >= 0 && offset + bytes <= file.size);
  return new DataView(await file.slice(offset, offset + bytes).arrayBuffer());
}

export async function openLibrary(file) {
  const info = await read(file, 0, 20);
  check(decoder.decode(new Uint8Array(info.buffer, 0, 8)) === 'CTDB0001');
  const games = info.getUint32(8);
  const positions = info.getUint32(12);
  const entries = info.getUint32(16);
  const gamesStart = indexStart + entries * entrySize;
  check(games && positions && entries >= positions && gamesStart < file.size);
  return { file, games, positions, entries, gamesStart };
}

async function loadGame(readRecord, reference, layout) {
  const { offset, halfMove, state } = reference;
  const record = JSON.parse(decoder.decode(await readRecord(offset)));
  check(Array.isArray(record) && record.length === 7 && record.every(field => typeof field === 'string'));
  const [whiteName, blackName, event, date, result, source, pgn] = record;
  const credited = source.startsWith('https://lichess.org/broadcast/') ||
    source.startsWith('https://github.com/brianerdelyi/ChessPGN/blob/');
  check(credited && halfMove > 0 && pgn.length <= 12000);
  const rights = [...'KQkq'].filter((_, i) => state & (2 << i)).join('') || '-';
  const fenCore = [layout, state & 1 ? 'b' : 'w', rights].join(' ');
  // Never present a hash hit as evidence without verifying the recorded moves.
  const chess = new Chess();
  chess.loadPgn(pgn);
  const move = chess.history({ verbose: true })[halfMove - 1];
  check(move?.after.split(' ', 3).join(' ') === fenCore);
  return { id: offset, whiteName, blackName, event, date, result, source, pgn, halfMove, fenCore };
}

async function search(fen, readBucket, readRecord) {
  const [layout, turn, rights] = fen.split(' ');
  if (!globalThis.crypto?.subtle) throw new Error('Open ChessTrace on localhost or HTTPS to search a library.');
  const hash = new DataView(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(layout)));
  const bucket = await readBucket(hash.getUint16(0));
  const wanted = [...'KQkq'].reduce((state, flag, i) => rights.includes(flag) ? state | (2 << i) : state, Number(turn === 'b'));
  const exact = [], broader = [];
  for (let i = 0; i < bucket.byteLength; i += entrySize) {
    if (bucket.getBigUint64(i) !== hash.getBigUint64(0)) continue;
    const state = bucket.getUint8(i + 8);
    check(state < 32);
    const reference = { state, offset: bucket.getUint32(i + 9), halfMove: bucket.getUint8(i + 13) };
    (state === wanted ? exact : broader).push(reference);
  }
  const references = new Map();
  for (const row of exact.length ? exact : broader) references.set(row.offset, row);
  return {
    exact: exact.length > 0,
    count: references.size,
    load: async (from, limit, signal) => Promise.all(Array.from(references.values()).slice(from, from + limit)
      .map(row => loadGame(offset => readRecord(offset, signal), row, layout))),
  };
}

export function searchLibrary({ file, entries, gamesStart }, fen) {
  return search(fen, async prefix => {
    const directory = await read(file, header + prefix * 4, 8);
    const start = directory.getUint32(0), end = directory.getUint32(4);
    check(start <= end && end <= entries && end - start <= 65536);
    return read(file, indexStart + start * entrySize, (end - start) * entrySize);
  }, async offset => {
    const start = gamesStart + offset;
    const length = (await read(file, start, 2)).getUint16(0);
    return read(file, start + 2, length);
  });
}

async function block(name, signal) {
  const response = await fetch(archivePath + '/' + name + '.bin', { signal });
  check(response.ok && !response.headers.get('content-type')?.includes('text/html'));
  return response.arrayBuffer();
}

export async function searchBroadcasts(fen, signal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
  // A page of games often shares one block. Keep requests scoped to a
  // single page so retrying a failed page starts with a fresh signal.
  const pages = new WeakMap();
  function gameBlock(index, pageSignal) {
    if (!pages.has(pageSignal)) pages.set(pageSignal, new Map());
    const pending = pages.get(pageSignal);
    if (!pending.has(index)) pending.set(index, block('g' + index, pageSignal));
    return pending.get(index);
  }
  const matches = await search(fen, async prefix => {
    const group = archive.bucketsPerIndex;
    const bytes = await block('i' + Math.floor(prefix / group), deadline);
    const directory = new DataView(bytes, (prefix % group) * 4, 8);
    const start = directory.getUint32(0), end = directory.getUint32(4);
    return new DataView(bytes, (group + 1) * 4 + start * entrySize, (end - start) * entrySize);
  }, async (offset, pageSignal) => {
    const index = Math.floor(offset / archive.blockBytes);
    const within = offset % archive.blockBytes;
    let bytes = new Uint8Array(await gameBlock(index, pageSignal));
    if (within + 2 > bytes.length || within + 2 + new DataView(bytes.buffer).getUint16(within) > bytes.length) {
      const next = new Uint8Array(await gameBlock(index + 1, pageSignal));
      const joined = new Uint8Array(bytes.length + next.length);
      joined.set(bytes);
      joined.set(next, bytes.length);
      bytes = joined;
    }
    const length = new DataView(bytes.buffer).getUint16(within);
    return new DataView(bytes.buffer, within + 2, length);
  });
  if (!matches.count) return null;
  const first = await matches.load(0, 5, deadline);
  return { ...matches, first, corpusGames: archive.games, matchType: 'broadcast' };
}


export async function searchArchive(fen, signal, fallback, lookup = searchBroadcasts) {
  let archiveUnavailable = false;
  try {
    const matches = await lookup(fen, signal);
    if (matches) return matches;
  } catch {
    if (signal.aborted) throw signal.reason;
    archiveUnavailable = true;
  }
  signal.throwIfAborted();
  try {
    return { ...await fallback(), archiveUnavailable, archiveSearched: !archiveUnavailable };
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (archiveUnavailable) throw new Error('The game archive is unavailable right now. Try again shortly.');
    throw new Error('No replay was found in the large archive. The smaller server collection could not be checked. Try again shortly.', { cause: error });
  }
}
