# Search a broadcast library

In Origin Lens, choose **Matching games → Local library → Open game library**. Select a .ctdb file. On a laptop or phone, the browser reads small sections from the chosen file. It holds the file only while the page is open. Use the Local library section in Sandbox for a FEN or a position you play yourself.

For a local demo with no account, build the client and open the [Vite preview](http://localhost:4173/sample?library=1) at `/sample?library=1`. Start with the prepared board after 1. e4, then try a different turn or edit a square. Confirm game state after edits. Use localhost or HTTPS so the browser can compute the lookup key. Opening a source link visits Lichess. Scanning a new screenshot still uses the configured vision service.

## Where the games come from

The [official Lichess exports](https://database.lichess.org/#broadcasts) state “Broadcast games are released under the Creative Commons Attribution-ShareAlike 4.0 license.” The adapted indexes and main lines carry [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Preserve credits, source URLs, changes and license if sharing. The files retain player and event metadata, result and main line. Comments, variations and duplicate move sequences are removed. The [Lichess changelog](https://lichess.org/page/changelog) says “Opening explorer endpoints have changed and require authentication”. This approach needs no API key, account, database hosting or hosted lookup quota.

Local files include completed standard broadcast games from the regular starting position across ratings and time controls. They are separate from the narrower curated master corpus in PostgreSQL. The original files and generated libraries stay out of Git and the web build. No production data is modified.

## Rebuild

Use Node 22, zstd and the existing vision virtual environment. Save the official monthly archives in `data/raw/` and compare each input with the [official checksums](https://database.lichess.org/broadcast/sha256sums.txt). Use a new output filename. For example, from the repository root on macOS:

```sh
(cd data/raw && shasum -a 256 -c ../broadcast-2026.sha256)
vision-engine/venv/bin/python scripts/build-library.py data/season.ctdb data/raw/lichess_db_broadcast_2026-*.pgn.zst --profile scale
node scripts/verify-library.mjs data/season.ctdb
npm run build --prefix client-ui
npm run preview --prefix client-ui -- --host localhost
```

The localLibrary settings in [storage.js](../api-server/config/storage.js) control ratings, maximum indexed ply, replay caps and file budgets. Full games remain replayable beyond the indexed portion. Use separate seasonal files for larger archives. The build needs extra temporary disk space and memory to sort the index.

## What a result means

The file begins with counts and attribution, followed by a directory for 65,536 buckets, sorted 14-byte entries and length-prefixed game records. Each entry stores a layout fingerprint, turn and castling flags, record offset and half-move. The browser checks the actual PGN against the indexed position before displaying a result. When no exact match exists it can show the same layout with different rights or turn. Like the server, this ignores move counters and en passant. Results count retained replays, not every occurrence. A match demonstrates a possible history. A miss does not establish that a position never happened.
