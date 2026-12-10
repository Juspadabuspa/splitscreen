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
| 2026-12-10 | Score + Venn page, run locally (Vite) against 5 real public feeds plus one made-up name | **14/14 tests pass** (10 score, 4 parser); the page ranked 4 friends, named loved-together films and fights, showed the group's best pair and shared films, and skipped the made-up name with a clear message | `npm test`; the in-app browser on 127.0.0.1:5199 | No TMDB popularity yet, so rarity weighting is flat (every film counts as average). Recent diaries only (~50 films), so overlaps are small and mostly new releases. |
| 2026-12-10 | Page deployed as static assets on the `splitscreen-api` Worker (version c8303f97) | **Live**: https://splitscreen-api.tvlab-posters.workers.dev ran a 5-person comparison end to end on real feeds | the in-app browser on the live URL | Deployed from the PR branch before merge; redeploy from main after merging. |
| 2026-12-10 | Share image + link preview deployed (version 60cb0f61) | Each match has a "Save share image" button (1200×675 PNG drawn in the browser; the share sheet on phones). The live site serves `/og.png` (200, image/png) and `twitter:card` = summary_large_image | card rendered in the local preview and with headless Edge; curl on the live URL | The download and phone share sheet weren't clicked through. The X unfurl itself wasn't checked (X caches and needs a real post). The link preview is the same generic image for every link, not per result. |

## Still open (Phase 0)
- `profile.csv` in a real export: does it hold the top four? Needs Jasper's own export.
- Official API: not applying (see the 2026-12-10 row).
