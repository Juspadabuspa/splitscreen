# Receipts

Only checks that were actually run, with their limits. A row with no receipt counts as 0%.

| Date | Check | Result | Evidence | What it can't tell you |
|---|---|---|---|---|
| 2026-12-09 | Plain request to a public letterboxd.com profile page | **403** (bot protection) | curl from Jasper's PC; the in-app browser also got 403s on page assets | Nothing. We don't fetch pages anyway. |
| 2026-12-09 | Ported parsers (from ReelRecall) | 4/4 pass on fixtures | `npm test`, tests/letterboxd.test.ts | Fixtures are synthetic. |
| 2026-12-09 | RSS relay, **run locally** (`wrangler dev`, home IP) on one public feed | **200**, 61 items: 50 diary entries, 48 rated, 50 with a TMDB id, 11 list items; the real-feed parser test passes | `REAL_RSS=<saved feed> npm test` | **Not the kill test.** A home IP is not a Cloudflare datacenter IP. The real test needs a deployed Worker (Phase 0, needs Jasper's `wrangler login`). |
| 2026-12-09 | Score spec satisfiable | A private reference implementation passed 10/10 score tests; it was deleted afterwards | (run in a scratch folder, not kept) | Says the tests are consistent, not that they're the right tests. |
| 2026-12-10 | **Kill test: deployed Worker** (taste-venn-api on workers.dev) fetching 3 public feeds | **PASS: 3/3 returned 200** (61, 100 and 51 items) | curl through the deployed `/api/rss/<user>` route | One moment in time; Letterboxd could start blocking later. Re-run before launch, and watch for `X-Upstream-Status` 403s in the logs. |
| 2026-12-10 | Letterboxd API eligibility | Their API page says they are **not** currently granting access for data-analysis, visualisation, recommendation, LLM or personal projects, or for anything that recreates paid-tier features. It points developers to RSS and the export instead. | letterboxd.com/api-beta, read 10 Dec 2026 | The policy can change. Don't apply now. |
| 2026-12-10 | Renamed Worker `splitscreen-api` deployed; the old `taste-venn-api` deleted | **200** on one public feed through the new Worker | curl `/api/rss/<user>` | Same limits as the kill-test row. |

## Still open (Phase 0)
- `profile.csv` in a real export: does it hold the top four? Needs Jasper's own export.
- Official API: not applying (see the 2026-12-10 row).
