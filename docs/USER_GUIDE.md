# ChessTrace walkthrough

For a quick first run, open the [sample](https://chesstrace.vercel.app/sample), replay a match, then try the Sandbox example below. Guests can scan, search, replay and analyse. Sign in for personal game tools, saved puzzles and review history.

## Find a game from a screenshot

1. The [home page](https://chesstrace.vercel.app/) previews the Opera Game. Use the sample for a prepared position or choose **Scan it live** to try recognition.
2. In [Origin Lens](https://chesstrace.vercel.app/lens), choose or drop a PNG, JPEG or WebP up to 8 MiB. On a phone you can use the camera. A straight digital screenshot with all four corners visible works best. Crop out chat, names and other boards. Include all 64 squares.
3. Confirm the crop with **Looks right**. The browser tries recognition locally. Choosing the server scanner sends the image for processing. If recognition struggles, try a tighter crop or set the board manually.
4. Check the orientation and every piece, especially flagged squares. Tap a wrong square to correct or clear it. Choose whose turn it is, actual castling rights and the en passant target if known. A king or rook might have moved and returned. Leave uncertain details unconfirmed.
5. Select **Confirm the game state for exact search** when confident, then search. An exact match checks pieces, turn and castling rights. The index ignores en passant and clocks. A layout match only establishes that the pieces occupied those squares.
6. Choose **Replay**. Use **Play from start**, **Go to matched position** and **Next move** to see how the position arose and what followed. Up to 100 replays per state may be available. A match is one possible history. A miss only describes the indexed games.

The archive is queried automatically. You do not need a database file. The indexed release contains 1,183,712 games including 158 classics. If archive access fails, the smaller server collection has less coverage.

## Build and analyse a position

- Open [Sandbox](https://chesstrace.vercel.app/sandbox). Play d2 to d4, press **Undo**, then play c2 to c4. The new move replaces the discarded continuation. **Redo** restores an undone move before you play a replacement. Use the move list to revisit earlier positions.
- In [custom setup](https://chesstrace.vercel.app/sandbox?setup=1), tap a square and choose its piece or clear it. **Starting position** restores the initial layout. Set turn and legal rights. Correct any validation warnings, including missing kings.
- For a known position open **Load a position (FEN)** and paste this entire line.

```text
rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1
```

Expect White's pawn on e4 and Black to move. The six fields specify ranks 8 to 1, side to move, castling rights, en passant target or dash, halfmove clock and fullmove number.

- **Find matching games** searches for the board. **Similar positions** explores related structures. Narrow results by opening name or ECO code such as B90 and decade. A similar position may have different pieces or moves.
- Start Stockfish at depth 4–18. Lower depth is faster. Positive evaluations favour White. Inspect the suggested move before playing it. The engine runs in this browser.
- From a confirmed Lens position, use **Analyse in Sandbox** or sign in to **Create a practice puzzle**. Review the best move, choose motif tags and save. A saved puzzle trains one move for the selected side.

## Import a game

Both game tools accept one standard game with 1–600 half-moves. Use one of these inputs.

| Input | What to supply |
|---|---|
| PGN | Paste one game, up to 100,000 characters. Try `1. f3 e5 2. g4 Qh4# 0-1`. |
| Lichess | Paste a completed public game URL in the form `https://lichess.org/<game-id>`. |
| Chess.com | Paste `https://www.chess.com/game/live/<id>` or `https://www.chess.com/game/daily/<id>`, either player's username and the UTC month of the game in YYYY-MM format. |

For a failed lookup, check the month and player or paste the exported PGN directly. Only submit game details you want processed. Public link lookup uses the server.

**[Turning Points](https://chesstrace.vercel.app/turning-points)** — Choose analysis depth (default 12), start analysis and keep the tab open. Cancel to stop. The browser compares played moves with engine alternatives. Expect up to three losses above 150 centipawns with usable alternatives. A short or accurate game may yield none. Pick a turning point, add motifs and choose **Save to Vault**.

**[Twin Game](https://chesstrace.vercel.app/twin-game)** — Choose **Find my twin game**. Step through the opening timeline to see the last shared position and where the game leaves common play. Different move orders can reach the same position. The default threshold is three games. **What the corpus played** counts the replay sample. Open the closest replay to compare continuations. This tool uses the smaller curated collection.

## Practise and track progress

1. In [Pattern Vault](https://chesstrace.vercel.app/vault), select a motif to filter puzzles. Use **Edit motifs** to change a puzzle's tags.
2. Open [Review](https://chesstrace.vercel.app/vault/review) when puzzles are due. Play the best move for the displayed side. Use hints progressively or reveal the solution. The app distinguishes recorded moves from self-assessment.
3. Choose **Again** for a miss, **Hard** for difficult recall, **Good** for normal recall or **Easy** for immediate recall. The scheduler updates the next due date. An empty queue can mean every puzzle is scheduled for later.
4. Open the [dashboard](https://chesstrace.vercel.app/dashboard) to check the study summary, streak and activity.

## Protect your account

1. [Sign up or sign in](https://chesstrace.vercel.app/auth) with your email and password. Use the same email spelling and case each time. A display name can be up to 50 characters. New passwords need at least 15 characters and at most 72 UTF-8 bytes. Emoji and accented characters may take several bytes each. Email is an account identifier. ChessTrace sends no verification or reset emails.
2. **Save a code before you forget your password.** In [Settings](https://chesstrace.vercel.app/settings) → **Account security**, enter your current password and select **Generate recovery code**. Copy it into a password manager, verify the saved copy, then choose **Done**. You cannot view it again. Anyone with the code and email can reset your password.
3. **Replace recovery code** invalidates the old one. **Revoke recovery code** disables recovery until you generate another. Both require your current password.
4. If locked out, choose **Recover with a saved code** on the sign-in screen or [open recovery](https://chesstrace.vercel.app/recover). Enter the account email, the 32 hexadecimal digits (four groups of eight, optional hyphens, either case), and the new password twice. Submit, sign in again and generate a fresh code. The previous code is consumed and all existing sessions lose access. Without a valid code or your current password there is no self-service reset.
5. Settings also lets you update your name or change your password. Enter the current password and new password twice. This browser stays signed in. Other sessions and the old recovery code are revoked. Save a new code.
6. Regular sign-out clears this browser's session. **Sign out all devices** requires your password and ends access everywhere, including here. Sessions expire after seven days.
7. **Delete account** opens a confirmation dialog. Enter the current password and choose **Permanently delete account** only if you intend to erase the account, saved puzzles, reviews and activity. This cannot be undone in the app.

## Connection and retry messages

If requests are limited, wait until the retry window ends. Repeated retries will not help. Account features, game lookup and fresh searches need a connection. For offline study, open the sample and Sandbox online first and complete an engine analysis so the browser can cache the assets. Offline availability depends on retained browser data. See [Privacy](https://chesstrace.vercel.app/privacy).
