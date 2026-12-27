# R11 account security

[Player instructions](USER_GUIDE.md#protect-your-account) · [Launch checks](LAUNCH_READINESS.md)

Apply Prisma migration 0006_account_security before the API rollout. It adds three User columns and a counter table. Existing tokens without a version work at version zero. Keep the schema during rollback. Rolling back to an API that ignores session versions can restore revoked tokens until expiry. Prefer a forward fix or invalidate all existing tokens before such a rollback.

Only the digest of a random 128-bit recovery code persists. Password changes and successful recovery invalidate the code and increment the session version. Recovery consumes the code in a conditional update. Global sign-out increments the version. Protected requests check the database. No email delivery or ownership verification is configured. Registration can disclose an existing address. Browser tokens remain in local storage, so script injection remains a risk.

## Application limits

These are app settings in api-server/src/middleware/rateLimit.js. Windows are fixed and shared across instances. Identity means normalized email or account ID. Dashes mean no separate identity cap.

| Operation | Minutes | IP | Identity | Global |
|---|---:|---:|---:|---:|
| Register | 60 | 8 | 3 | 60 |
| Login | 15 | 25 | 12 | 240 |
| Recover | 15 | 10 | 5 | 120 |
| Security changes | 15 | 30 | 8 | 200 |
| Game imports | 10 | 15 | — | 120 |
| Server search | 5 | 40 | — | 250 |
| Vault and dashboard writes | 10 | 200 | 120 | 500 |

Counters use keyed hashes and expire with the window. A rejected reservation rolls back. HTTP 429 includes Retry-After in seconds. Storage failures return 503. Shared networks can reach an IP cap together. Quotas run after function invocation and cannot prevent an edge traffic flood. Edge firewall configuration and production capacity are unverified. See [Vercel request headers](https://vercel.com/docs/headers/request-headers) and [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Verification and cost

Run npm test --prefix api-server with SECURITY_SCRATCH_URL pointing to a freshly migrated, empty loopback chesstrace_r11_security database. The integration test creates disposable users. For node scripts/verify-account-security.mjs set DATABASE_URL and DIRECT_URL to a separate migrated loopback chesstrace_r11_ui database and PLAYWRIGHT_PACKAGE to local Playwright. Run npm test --prefix client-ui, npm run build --prefix client-ui and node scripts/verify-deploy.mjs --offline. Local Chromium covers 390px and 1280px. Physical phones and sustained production load are not measured.

No new provider. [Neon Free](https://neon.com/docs/introduction/plans) lists “100 CU-hours/project” for compute. [Vercel Hobby](https://vercel.com/docs/plans/hobby) includes “First 1,000,000” function invocations. [Deployment storage](https://vercel.com/docs/deployment-storage) states “Hobby teams include 10 GB of Deployment Storage.” Remaining balances are not measured. Keep standard public CI as described in the [release process](RELEASE_PROCESS.md).
