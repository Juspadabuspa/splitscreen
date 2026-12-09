# Splitscreen

Two film lovers, side by side. Type a Letterboxd username, get a read of your film taste. Compare with a friend to see how alike you really are: films you both loved, films you both hated, your biggest fight. *Not affiliated with Letterboxd.*

Status: Phase 0 (scaffold). See RECEIPTS.md for what's been checked.

## How it gets data (and what it never does)
- A user's **public RSS feed** (about 50 recent diary entries), relayed by a small Cloudflare Worker with a 30-minute cache. That's the feed Letterboxd publishes for readers.
- Optional later: the user's own **export zip**, read in the browser.
- It **never** fetches Letterboxd web pages. Their terms forbid scraping.

## Run
```
npm install
npm test          # parsers + the compatibility spec
npm run worker    # API on http://127.0.0.1:8823  (GET /api/rss/<username>)
npm run typecheck
```

## Layout
- `src/lib/letterboxd.ts`: RSS, CSV and zip parsing (ported from ReelRecall)
- `src/lib/score.ts`: the compatibility score (spec in `tests/score.test.ts`)
- `worker/index.ts`: the API Worker
- `PREDICTIONS.md`: written before results; `RECEIPTS.md`: only checks that were actually run
