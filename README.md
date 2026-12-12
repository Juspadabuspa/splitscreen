# Splitscreen

Two film lovers, side by side. Type your Letterboxd username and your friends' to see how alike you really are: films you both loved, films you both hated, your biggest fight. *Not affiliated with Letterboxd.*

Live at https://splitscreen-api.tvlab-posters.workers.dev. See RECEIPTS.md for what's been checked.

## How it gets data (and what it never does)
- A user's **public RSS feed** (about 50 recent diary entries), relayed by a small Cloudflare Worker with a 30-minute cache. That's the feed Letterboxd publishes for readers.
- Optional later: the user's own **export zip**, read in the browser.
- It **never** fetches Letterboxd web pages. Their terms forbid scraping.

## How far to trust the score
50% is roughly what we'd expect from two strangers. Below that, you disagree more than strangers do. Tested on made-up people whose shared taste we know, because real pairs with a known answer don't exist yet:

| Films both people rated | A stranger scores above a close friend | Five names, one close friend: the friend isn't alone on top |
|---|---|---|
| 3 with each | 24% | 55% |
| 10 with each | 8% | 22% |
| 30 with each | under 1% | 2% |
| 2 to 15, different for each | | 34% |

A coin toss would be 50% and 80%. So with a handful of shared films the ranking is a hint, and a feed only holds about 50 entries, so a handful is normal. It is weakest when the shared films are ones you both merely liked (36% wrong at 10 films) or big releases nearly everyone liked (strangers then score about 78%). `npm run trust` prints the full table. It shows where the score breaks, not how well it knows your real friends.

## Run
```
npm install
npm run demo      # the whole site on http://127.0.0.1:8823 with made-up people; Letterboxd is never asked
npm test          # parsers, score, page text, relay
npm run trust     # how often the score ranks made-up people wrongly (takes a few minutes)
npm run build     # typecheck, then the page into dist/
npm run worker    # the site with real feeds on http://127.0.0.1:8823 (run the build first)
npm run dev       # the page with live reload, using the Worker from the line above
```
`demo` and `worker` don't notice a new build: stop and start them again.

## Layout
- `src/lib/letterboxd.ts`: RSS, CSV and zip parsing (ported from ReelRecall)
- `src/lib/score.ts`: the compatibility score (spec in `tests/score.test.ts`, how often it's wrong in `tests/score.trust.test.ts`)
- `src/lib/match.ts`: two diaries side by side, for the page and the share image
- `src/view.ts`: the page's text and circles; `src/main.ts`: the form, the network and the clipboard; `src/card.ts`: the share image
- `worker/index.ts`, `worker/feed.ts`: the Worker that reads the feeds
- `tools/demo.mjs`: made-up people for trying the site locally
- `PREDICTIONS.md`: written before results; `RECEIPTS.md`: only checks that were actually run
