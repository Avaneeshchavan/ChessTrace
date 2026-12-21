# Private recognition evaluation

Use `dev/images/` for labeled examples you can inspect while developing. Reserve `held-out/images/` for independently captured examples. Freeze that set before any tuning and leave it out of development decisions. Include different sites, themes, viewport sizes and orientations.

Place a private `manifest.csv` in each split. The required fields are `image` (path relative to that split's images directory) and `expected_fen` (piece placement or six fields). Optional `orientation` is a confirmed `white_bottom` or `black_bottom`. Optional pixel coordinates `x,y,width,height` must all be supplied together and describe a confirmed square crop. Leave those fields blank to measure automatic localization and orientation. Record which inputs were supplied when reporting results.

From `vision-engine/`:

```sh
python tests/eval/recovery.py dev --output /tmp/chesstrace-dev.csv
python tests/eval/recovery.py held-out --output /tmp/chesstrace-held-out.csv
python tests/eval/recovery.py held-out --api http://127.0.0.1:5001 --output /tmp/chesstrace-held-out.csv
```

The report includes exact piece placement, square edits and missed review flags. It models a reviewer who compares all predicted squares with the known board and corrects every error, including unflagged squares. It marks square corrections and missed flags as unmeasured when the scan fails. With a disposable loopback API and a six-field label, it also checks whether the corrected known position yields an exact corpus result. Search success depends on that local corpus. The script refuses byte-identical overlap between splits and refuses redirects during corpus lookup. Keep all user images, labels, and per-image output private.

Run `python tests/eval/prepare_recovery_dev.py` to reproduce the four bundled-source synthetic dev inputs. It requires an empty dev split. Use the same `--root` option in both commands to generate and evaluate examples in a separate temporary directory.

## Browser orientation regression

Run `npm test --prefix client-ui` from the repository root. The browser checks the file letters on the confirmed crop and uses the existing orientation parameter only when the printed labels agree. The server-only CSV evaluator bypasses this step. Keep the normal orientation toggle available.

For a local end-to-end check, use the real scanner on loopback and upload a labeled board to Lens. Accept the proposed crop, compare the first FEN field with the known position, then flip the board and undo. Check a board without coordinates as well. Never send private evaluation images to a deployed service.

December 2026 local run, before and after label reading, with no human corrections:

| Scope | Exact placement before | After |
| --- | ---: | ---: |
| 15 existing Chess.com screenshots, development set | 15 | 15 |
| 4 public [FENshot fixtures](https://github.com/scoriiu/fenshot/tree/42f9a311297f850c8ba100181258a04efc6998a3/packages/fenshot/tests/fixtures) | 2 | 3 |
| 18 reserved 1280px browser captures | 12 | 18 |
| 18 reserved 390px browser captures | 12 | 18 |

The four public fixtures are Italian white, Italian black, Italian Horsey and queens-only marble. The Horsey board still has 11 incorrect squares. All were flagged locally. For each width the reserved set contains six ChessTrace Sandbox captures and twelve local Chessground captures with Cburnett or Classic pieces, six with Black at the bottom. All 36 positions came from different tournament games. Twelve additional development captures were excluded. Chromium and WebKit were tested on the same inputs. Full FEN, real phone hardware and accuracy on new user uploads are **not measured**.
