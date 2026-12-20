# ChessTrace product plan

**Player goal** — “Could this puzzle really happen?” Start with a screenshot or a position, see a recorded game reach it, then practise a better move. One matching game shows a possible history. Several games can reach the same board. A miss only describes the indexed games.

## Starting point

GitHub main at [4f1d4fe](https://github.com/Avaneeshchavan/ChessTrace/pull/6) includes M1–M9 and [R1 replay](r1/README.md), [R2 resilience](r2/README.md) and [R3 scan recovery](r3/README.md). A merge alone does not establish what is live.

| Player task | Implemented | Gap or limit |
| --- | --- | --- |
| Identify a position | Lens locates, crops, recognises pieces, flags uncertain squares and supports manual correction. A guest sample includes three games. | Historical [Cases check](m8/vision-real.md) matched 15/15 layouts on the same batch used to improve recognition. Independent real-world accuracy is **not measured**. |
| Find its history | Exact search uses layout, turn and castling. Broader search uses layout. Similarity uses structure. Twin Game compares openings. | En passant and clocks are outside the exact key. The [recorded corpus](../README.md#corpus-and-hosting) contained 777 games and 34,822 distinct compact positions in the November snapshot. Current hosted coverage is **not measured**. |
| Construct and analyse | Sandbox accepts board setup and FEN, checks legality and runs Stockfish in the browser. | Arbitrary illegal positions are unsafe engine inputs. Keep the editor available for repairs. |
| Make personal puzzles | Turning Points imports PGN or supported links, ranks up to three losses and saves tagged puzzles. Vault supports hints, attempts, statistics and SM-2. | A player starting from a screenshot has no direct practice path from the board. A recorded move may be a blunder. |

Keep React, Chessground, chess.js, the browser worker, Express/Prisma, PostgreSQL with pgvector and FastAPI/OpenCV. Reuse the shared replay, board editor and Vault interfaces. No new services, model training, account rotation or paid infrastructure. Keep all dataset limits in the existing mvp and scale profiles.

## Order of work

One branch per task. Run checks, inspect failures, fix and record the result before advancing. Capture changed screens at 390 and 1280 px with synthetic or public fixtures.

| Step | Deliverable and completion test |
| --- | --- |
| Baseline | Compare prompts with GitHub and local files. Build locally, run client, API including scratch pgvector, vision and offline release checks. |
| R4 · Trace the game | Open at the indexed move, play from the recorded start, pause, jump back and explore continuations. Stop on the selected position. Reject inconsistent replays. Verify both widths and zero extra game requests when PGN is supplied. |
| R5 · Practise this position | Carry a reviewed Lens board into Sandbox and save a legal, tagged, browser-engine solution to Vault. Test a real local save, solve and due review. Block invalid, finished and stale positions. |
| R6 · Recognition and coverage | Evaluate an independent, consented set of at least 30 screenshots across three themes, both orientations and off-centre crops. Report whole-board matches, missed flags and corrections per board by group. Target ≥90% exact layout on supported themes before claiming general reliability. For 20 known game positions report exact, broader and miss counts separately. |
| R7 · Release | Run the complete loop on touch and keyboard, offline sample, interrupted upload and failed save. Verify current migration status, asset permissions, provider limits and rollback targets before any deployment. Require zero broken primary flows, horizontal overflow or uncaught errors at both widths. Record deployed commits and rerun read-only checks. |

Defer large corpus imports until measured coverage justifies them. Never present a generated sequence as history. A useful later experiment is local PGN search across a player's own games, with no upload required.

## Resume here

Current local branch `codex/r6-coverage-check` includes R4 (`69fbe7c`) and R5 (`3a97935`). No pushes or deployments. [GitHub CI](https://github.com/Avaneeshchavan/ChessTrace/actions/runs/44124495062) and both Vercel commit statuses succeeded for the earlier main commit. The active client, API, scanner and database migration state were not independently verified.

**Next — R6 real screenshots.** The [held-out set](../vision-engine/tests/eval/README.md) is empty. The 15 Cases examples were already used in development. Keep original images and labels private. Before release, also review the provenance of the pre-existing tracked `Test.png` and `vision-engine/tests/real_test.png`. Their origin is uncertain.

**R6 local results.** With a fresh loopback database and the existing archive, run `node api-server/scripts/check-coverage.js data/raw/lichess_db_broadcast_2026-07.pgn.zst` from the root. Set `COMPACT_SCRATCH_URL` per the [scratch guard](../api-server/scripts/lib/compact-scratch.js). The check uses the mvp profile and the first 40 distinct eligible layouts after Black's eighth move with castling rights remaining. It indexes only the first 20 games and counts similar-only results as missing.

| Local compact database, July broadcast | Exact | Layout only | Missing |
| --- | ---: | ---: | ---: |
| 20 indexed, correct state | 20 | 0 | 0 |
| Same 20, castling rights removed | 0 | 20 | 0 |
| 20 held out | 0 | 0 | 20 |

This checks retrieval and fallback on a controlled sample. It cannot estimate a player's chance of finding a random puzzle. API suite passed 41/41 again. In `vision-engine`, `venv/bin/python tests/eval/evaluate.py --cross-theme --per-size 2 --min-theme-square-accuracy 0.98` passed the synthetic threshold. With orientation supplied, 200/210 placements matched, 15/16 incorrect squares were flagged, and zero complete six-field FENs matched. Continue asking the player to confirm game state.

Baseline verified locally at the merge tree. Client 9/9, API 41/41 including disposable PostgreSQL 17 and pgvector, vision endpoint 6/6 and two synthetic pipeline boards passed. Vite build and offline deployment checks passed. The guest walkthrough and upload recovery passed in Chromium at both widths with fixture backends. Full lint reported existing warnings. Hosted state and performance are **not measured**.

**R4 verified locally** — shared replay now follows the recorded game to its indexed move, reuses embedded game data and checks the returned position key when available. Chromium at 390/1280 px passed play, pause, resume, stop, step, jump, ledger navigation, corrupted key rejection and fallback fetching. The local sample made zero backend requests. Twin Game passed five scenarios across both storage layouts. Run `npm run build --prefix client-ui` then `node scripts/verify-r2.mjs` with Playwright available. Use only a disposable migrated loopback database for `scripts/verify-twin-game.mjs` and `scripts/verify-puzzle-play.mjs`.

**R5 verified locally** — signed-in players can confirm the reviewed board, choose Create a practice puzzle and save the browser worker's final legal move with optional motifs. Sandbox also offers this while analysing a playable position. The answer is one engine move at the selected depth. It does not establish a unique tactic. No schema or scheduler change. Client tests 11/11, changed-file lint, build and offline release checks passed. Chromium at 390/1280 px passed the R3 local scanner checks and extended puzzle-play script with the prepared e4 board, local API, PostgreSQL and browser Stockfish. A simulated rejected save retained the tag. Retrying, playing Black's saved move and rating Good emptied the test queue.

**R6 recognition update** — on small squares a distinct sprite can have weak contrast. Retry the leading candidate at reduced contrast and flag every recovered piece. On the same 210 synthetic cross-theme boards above, exact placements rose from 200 to 208. The two remaining missed rooks were both flagged. Separate synthetic check with seed 74113, 288px only and three cases per theme improved from 94/105 to 105/105 placements. Both tests supplied orientation. Seven endpoint and matcher tests plus two pipeline boards passed. Real held-out performance remains **not measured**.
