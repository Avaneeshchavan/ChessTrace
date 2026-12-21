# ChessTrace launch readiness

## R10 release scope

The core app now supports guest screenshot recognition, archive search, replays and Sandbox analysis. Personal Vault, settings and account pages require sign-in. Guests can carry an analysed position into sign-in and resume it afterward. Local recognition and exact archive hits need no API or Render request before the user opens a private feature.

Archive failure and a completed lookup without a match have separate messages. The smaller server collection can offer a replay, including in Sandbox. The indexed key compares the layout, turn and castling rights. Clocks and en passant are excluded. A failed lookup cannot establish that a chess position was impossible.

New passwords require 15 characters and at most 72 UTF-8 bytes. Existing login passwords remain usable. The server rejects malformed registration data and handles duplicate-email races. Expired sessions return to sign-in. Successful empty API responses and an already-deleted account can complete account deletion without another mutation. Privacy explains the on-device scanner and optional server upload.

## Release gates

| Priority | Area | Completion criteria | Status |
| --- | --- | --- | --- |
| P0 | Core user flow | A guest can upload, correct orientation/state, search, replay, branch a move and analyse. Verify at both widths and handle archive outage honestly. | Implemented. Guest fixture tests passed. |
| P0 | Account integrity | Prove signup, login, password validation, save/review, expiry and deletion on disposable PostgreSQL. Secure recovery, verified email, session revocation and durable abuse limits on login/registration/import. | Local integrity verified. Recovery, verification, revocation and abuse protection are pending. Vercel documents one rate-limiting rule within Hobby’s three custom firewall rules. Check the existing API project allowance and configure per-IP protection for login, signup and game imports without upgrading. [Vercel WAF](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) |
| P0 | Assets and privacy | Confirm redistribution permission for every deployed image/template, board texture, logo, font and engine binary. Review older tracked test images and their provenance. | Data licenses and Horsey reference attribution recorded. Chess.com-derived sprites/textures need permission review or licensed replacements. The source asset package lists Chess.com as origin without an explicit redistribution license. |
| P0 | Genuine mobile tests | Complete upload, crop, review, search, engine, and saved practice on physical iOS Safari and Android Chrome. Check share-to-app, keyboard, pinch/drag, interruption and memory. | Physical devices not available. Browser emulation passed at 390px; hardware performance not measured. |
| P0 | Recognition reliability | Independent, consented screenshots from common themes, both orientations and dimensions; measure exact placement, missed flags, correction burden and failures. | Prior 15 development, 4 external, 36 reserved browser and 24 generated stylized cases verified. General screenshot accuracy is not measured. |
| P1 | Corpus and feature parity | Compare 20 independent middlegame/endgame positions and report exact/layout-only/miss separately. Extend Twin Game and similar-position coverage, currently constrained to the smaller PostgreSQL corpus, only with bounded request budgets. | Main archive has 1,183,712 games; arbitrary puzzle hit rate not measured. |
| P1 | Reliability and operations | Record deployment and DB usage, verify restore with a synthetic account, validate quota exhaustion behavior, and add privacy-preserving error monitoring. | Storage removed from app deployments. Current team quota use and concurrent-user capacity not measured. |
| P1 | Real game import and practice | Test completed public Lichess and Chess.com links, unavailable games, pasted PGN, long PGNs and cancellation. Verify the full Turning Points to Vault workflow without exceeding browser memory. | Local puzzle-play tested; live provider import and physical-device limits need verification. |

The goal is a small, invitation-only beta after the P0 gates. A broader public launch needs the remaining P0 results. Avoid adding unrelated features until they pass.

## Free-tier operating limits

Vercel Hobby includes “First 100 GB” of Fast Data Transfer, “First 10 GB” of Fast Origin Transfer and “First 1,000,000” CDN requests. Deployment Storage includes 10 GB. Use versioned cached archive blocks and small app builds; there is no new service in R10. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Deployment storage](https://vercel.com/docs/deployment-storage)

Neon Free includes “100 CU-hours of compute per project per month” and “1 GB of Postgres storage per project”. Keep the cloud corpus small. Use a disposable local database for destructive tests. [Neon plans](https://neon.com/docs/introduction/plans)

GitHub Actions includes standard hosted runners in public repositories at no cost. The CI workflow guards on repository visibility. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

The registration validation follows the bcrypt byte limit documented in the [OWASP password storage guide](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). The asset review should use the original applicable terms, including the [Chess.com user agreement](https://www.chess.com/legal/user-agreement). Do not assume that availability of a downloadable asset establishes redistribution permission.

## Reproduce local checks

- `npm test --prefix client-ui`
- `npm test --prefix api-server` with the local scratch variables described in the release history.
- `npm run build --prefix client-ui` and `node scripts/verify-deploy.mjs --offline`.
- `node scripts/verify-launch-readiness.mjs` for fixture fallback, the guest-to-account handoff and session expiry. Pass the live origin for a read-only guest check.
- `node scripts/verify-product-polish.mjs` and `node scripts/verify-puzzle-play.mjs` using a migrated disposable loopback database.
