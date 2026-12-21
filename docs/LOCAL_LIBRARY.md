# Automatic broadcast search

In Origin Lens, confirm the game state and select **Search this position**. In Sandbox, use **Find matching games**. These controls also work on a laptop. No account or file is required to try the [sample](https://chesstrace.vercel.app/sample).

The browser checks the combined broadcast and historical archive on demand. A search uses the position fingerprint to request one of 16,384 small indexes. Only the replay blocks for the current page are requested. Each block is shared across results and can be cached by the browser. A failed or missing lookup falls back to the existing API. No archive blocks are in the initial service-worker cache. The offline walkthrough still uses the prepared games.

## Deployment and free limits

The app deployment contains only the compact offset table. The database is stored as an immutable [packed release](https://github.com/Avaneeshchavan/ChessTrace/releases/tag/archive-blocks-2026-11-v1). Each index and game block is independently compressed. A same-origin Vercel function reads the exact byte range from GitHub, verifies the range and size, decompresses the block and caches successful responses. Failed requests are never cached. The browser still reads the same versioned URLs.

The previous 2.1 GB deployment output exhausted the shared Hobby allowance. Ordinary builds now produce only app assets. The local archive is still available via `npm run build:archive --prefix client-ui`.

- [Vercel Deployment Retention](https://vercel.com/docs/deployments/deployment-retention) describes the 10 GB deployment storage allowance and automatic deletion of older eligible deployments. Retain the current production deployment while the small deployment is verified.
- [Vercel Hobby](https://vercel.com/docs/plans/hobby) lists “First 100 GB” fast transfer, “First 10 GB” origin transfer and “First 1,000,000” CDN requests per month. Function invocations also have a free allowance. Cached blocks reduce repeated origin requests and compute.
- [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) says “Each file included in a release must be under 2 GiB.” The packed release is 1,406,637,438 bytes.
- [GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) lists “Standard GitHub-hosted runners in public repositories” as free.

## Where the games come from

The [official Lichess exports](https://database.lichess.org/#broadcasts) state “Broadcast games are released under the Creative Commons Attribution-ShareAlike 4.0 license.” The adapted indexes and main lines carry [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Preserve credits, source URLs, changes and license if sharing. The files retain player and event metadata, result and main line. Comments, variations and duplicate move sequences are removed. The [Lichess changelog](https://lichess.org/page/changelog) says “Opening explorer endpoints have changed and require authentication”. This approach needs no API key, account, database hosting or dedicated lookup API.

The December 2026 combined export contains 1,183,554 Lichess broadcasts (January 2020 through November 2026) and 158 distinct Fischer and Tal scores from [Brian Erdelyi’s ChessPGN](https://github.com/brianerdelyi/ChessPGN/tree/d5931a52bb673bcf2f0bd22f1933f6a1fa773dc9). The collection carries a [CC0 dedication](https://github.com/brianerdelyi/ChessPGN/blob/d5931a52bb673bcf2f0bd22f1933f6a1fa773dc9/LICENSE). The [classic records](../data/classic-games.json) contain player names, event, date, result, source and legal main-line SAN only. Duplicate games, incomplete headers, analysis and variations are excluded. Preserve the distinction between the CC0 inputs and the CC BY-SA combined index.

Local files include completed standard broadcast games from the regular starting position across ratings and time controls. They are separate from the narrower curated master corpus in PostgreSQL. Only derived search blocks are published in the web build. No production data is modified.

## Rebuild

Use Node 22, zstd and the existing vision virtual environment. Save the official monthly archives in `data/raw/` and compare each input with the [official checksums](https://database.lichess.org/broadcast/sha256sums.txt). Use a clean workspace and a new output filename. A rebuild with different input order, library versions or parameters can change the digest. For example, from the repository root on macOS:

```sh
(cd data/raw && shasum -a 256 -c ../broadcast-*.sha256)
vision-engine/venv/bin/python scripts/build-library.py data/Lichess-2020-23.ctdb data/raw/lichess_db_broadcast_202[0123]-*.pgn.zst --profile scale
vision-engine/venv/bin/python scripts/build-library.py data/Lichess-2024-25.ctdb data/raw/lichess_db_broadcast_202[45]-*.pgn.zst --profile scale
vision-engine/venv/bin/python scripts/build-library.py data/Lichess-2026-Jan-Nov.ctdb data/raw/lichess_db_broadcast_2026-*.pgn.zst --profile scale
vision-engine/venv/bin/python scripts/build-library.py data/Lichess-2020-2026.ctdb data/Lichess-2026-Jan-Nov.ctdb data/Lichess-2024-25.ctdb data/Lichess-2020-23.ctdb --profile scale
vision-engine/venv/bin/python scripts/build-library.py data/ChessTrace-2026-11.ctdb data/Lichess-2020-2026.ctdb --profile scale --classics data/classic-games.json
node scripts/verify-library.mjs data/ChessTrace-2026-11.ctdb
node scripts/verify-classics.mjs
npm run build:archive --prefix client-ui
node scripts/verify-archive.mjs
node client-ui/scripts/pack-archive.mjs /tmp/new-archive-blocks.bin
npm run preview --prefix client-ui -- --host localhost
# In another terminal with Playwright available
node scripts/verify-broadcast.mjs
node scripts/verify-history.mjs
```

Merging retains the first copy of each move sequence, ignores the result for deduplication and recalculates reference offsets before capping repeated positions. The localLibrary settings in [storage.js](../api-server/config/storage.js) control ratings, maximum indexed ply, replay caps and file budgets. Full games remain replayable beyond the indexed portion. Use separate seasonal files for larger archives. The local build needs extra temporary disk space and memory to sort the index. Publish a new release and update the version, URL and generated offset table together when replacing the index.

## What a result means

The published index keeps at least one searchable position per game. A common opening can reach the 100-replay cap before some short games have any references. During the build, each takes a slot at its final position from a game that still has other searchable positions. The build fails if any game remains unreachable. The underlying release file and the number of results per position stay unchanged.

The file begins with counts and attribution, followed by a directory for 65,536 buckets, sorted 14-byte entries and length-prefixed game records. Each entry stores a layout fingerprint, turn and castling flags, record offset and half-move. The browser checks the actual PGN against the indexed position before displaying a result. When no exact match exists it can show the same layout with different rights or turn. Like the server, this ignores move counters and en passant. Results count retained replays, not every occurrence. A match demonstrates a possible history. A miss does not establish that a position never happened.
