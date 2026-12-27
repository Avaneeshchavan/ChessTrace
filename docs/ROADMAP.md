# ChessTrace product plan

**Player goal** — “Could this puzzle really happen?” Start with a screenshot or a position, see a recorded game reach it, then practise a better move. One matching game shows a possible history. Several games can reach the same board. A miss only describes the indexed games.

## R11 account security

[Security checks and deployment order](ACCOUNT_SECURITY.md) · [Player walkthrough](USER_GUIDE.md). Local account checks passed. Next, verify physical devices and edge abuse controls. Email deferred by request.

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

**R10 launch readiness.** [Launch gates and verification](LAUNCH_READINESS.md) identify the remaining user, security, licensing, physical-device and quota checks. Guest Lens/Sandbox, explicit archive fallback, password validation, session expiry, account deletion and the on-device privacy description are updated. Keep the larger archive outside app deployments.


**Browser recognition and deployment storage.** Lens proposes and confirms a crop on the device, then uses a worker with 36 sprite sets and visible coordinate labels. The optional server scanner preserves the previous workflow. Local Chromium scored 15/15 existing screenshots, 4/4 public fixtures and 36/36 reserved browser captures. WebKit also scored 4/4 public fixtures and 36/36 reserved captures. These are measured exact piece placements at 1280px and 390px. Physical phones were unavailable.

The shared Vercel Hobby team reached its 10 GB deployment storage allowance. Normal builds now exclude the 2.1 GB search archive. The complete licensed index is served from a pinned GitHub Release via cached byte ranges. The packed-file audit verified all 29,422 blocks byte-for-byte. See [delivery](LOCAL_LIBRARY.md).


**Recognition and historical search.** The browser reads visible lowercase file labels at crop confirmation, leaving uncertain boards to the server and manual orientation toggle. See [evaluation results and limits](../vision-engine/tests/eval/README.md). First and second production scanner trials with generated boards took 20.0 and 2.2 seconds from file selection to review. They do not isolate provider startup. Begin the existing rate-limited health check on opening the file picker. No background polling added.

The [combined archive](LOCAL_LIBRARY.md) contains 1,183,712 searchable games, 80,774,430 positions and 89,997,783 links. Local `node scripts/verify-classics.mjs` compared the previous broadcast file with the combined index. Exact positions from the imported scores rose from 5/157 to 157/157 at ply 30 with more than ten pieces, and from 0/45 to 45/45 at the first ply from 40 with ten or fewer pieces. This checks retrieval of known scores. General puzzle coverage and physical-device performance remain **not measured**. Next, evaluate consented phone captures and independently labeled stylized sets, especially Horsey.

**Previous release**

**Sandbox and archive expansion.** The player can undo and redo board edits and moves, jump through the ledger, then branch by playing a different move. A new FEN starts a new line. Local Chromium at 1280px and 390px passed d4, d5, rewind, c4, castling restoration and search reset. Use `node scripts/verify-history.mjs` with an optional site URL.

**Local archive audit.** All 83 monthly checksums match the January 2020 to November 2026 Lichess export. The scale build contains 1,183,554 reachable games, 80,764,963 indexed positions and 89,987,219 links. Local Chromium found 100 retained e4 results in two requests (145,118 decoded bytes) at each width with zero archive requests before search. For an independent record count and a replay per year, run `node scripts/verify-archive.mjs` after [building the index](LOCAL_LIBRARY.md). Optionally pass a deployment URL and the prior .ctdb path. This samples known games. Coverage of arbitrary user screenshots is **not measured**. The PostgreSQL similarity corpus is separate.

**Earlier baseline**

**Automatic search release** — [PR 7](https://github.com/Avaneeshchavan/ChessTrace/pull/7) supersedes file selection. Start with [delivery and verification](LOCAL_LIBRARY.md). The first e4 lookup in local Chromium read 158,578 decoded bytes in two requests, with zero archive requests on page load. The missing local API now fails after a single probe. The current Vercel client and API deployment status is recorded on the PR. Vision still deploys separately.

The prior local branch `codex/r6-local-broadcast-library` includes R4, R5, the R6 baseline, small-board recognition (`73dbcb4`), local archive builder (`0ec948e`) and search (`5ca2c70`). See the release record above for deployment progress. [GitHub CI](https://github.com/Avaneeshchavan/ChessTrace/actions/runs/44124495062) and both Vercel commit statuses succeeded for the earlier main commit. The active hosted client, API, scanner and database migration state were not independently verified.

**R6 library verified locally** — see [instructions and scope](LOCAL_LIBRARY.md). Both files are ignored under `data/`. The smaller file overlaps the larger one. Do not add their counts. The hosted corpus is unchanged.

| File | Profile | Unique move sequences | Distinct indexed positions | Bytes |
| --- | --- | ---: | ---: | ---: |
| Lichess-2026-Jan-Nov.ctdb | scale | 336,935 | 23,745,229 | 615,126,248 |
| Lichess-2026-Jul-Sep.ctdb | mvp | 110,260 | 7,810,306 | 198,561,518 |

All 11 official SHA-256 checks passed. Of 368,968 PGN records, the builder skipped 28,240 and deduplicated 3,793. The larger file retained 26,328,315 replay links. All 40 July positions below are now in scope and returned exact verified replays. All 100 evenly sampled links and 100 e4 replays passed on the large file. The Cases regression remained 15/15 on the existing private set.

Local Chromium at 1280×800 and 390×844 passed file selection, pagination, replay, corrected metadata, layout-only fallback, corrupt file rejection, Sandbox FEN and empty results. The sample used zero API or scanner requests. Client 13/13, production build, offline release gate, R2 walkthrough, changed-file lint and API 40/40 available tests passed. Scratch pgvector was skipped on this run. Physical devices and other browsers are **not measured**.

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
