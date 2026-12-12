# Splitscreen

Two film lovers, side by side. Type your Letterboxd username and your friends', or share your own link, and see how alike you really are: films you both loved, films you both hated, your biggest fight. *Not affiliated with Letterboxd.*

Live at https://splitscreen-api.tvlab-posters.workers.dev. See RECEIPTS.md for what's been checked.

## Your own link
`/with/<you>` is yours to share: whoever opens it sees how alike the two of you are, and then gets their own link to pass on. There are no accounts and there's no database.

- **The first time**, a visitor types one thing: their own username. Their browser remembers it once their diary has been read, so a typo doesn't stick. **After that**, opening anybody's link goes straight to the result. "Not you? Change" forgets the name.
- **Its preview** in X, WhatsApp and Discord asks "How alike is your film taste to <you>'s?".
- **Where a visitor's name goes:** into that browser, and into the request for their public diary, of which a copy is kept for at most 30 minutes, like everybody's. It doesn't end up in the address of your link, and you don't see who opened it or what came out. Cloudflare's log of requests is switched off in `wrangler.toml`, because it would keep those names for days.
- **When it can't remember:** every browser remembers for itself, and so does the browser inside an app. Safari can forget after a week without a visit. A browser that keeps nothing for sites asks every time, and the page says so.
- **When a link can't work** (no public diary under that name, or no films in it yet), the page says why and shows the ordinary form. When Letterboxd refuses for a moment, you can press the button again. Anybody can make a link like this for any public diary.

## Sharing a match
Every match has its own link, `/match/<you>/<friend>`. Its preview in X, WhatsApp and Discord has both names, the score and one film you both loved or fought over. `/match/<you>/<friend>/<friend>…` opens a whole group, and its preview is about the first friend. Apps keep what they read (X for about a week), so an old post keeps its old score.

- **The picture** is one of 103 ready-made ones in `public/score/`: one per score, one for no score yet, and one that asks, for your own link. So it costs nothing to serve, and nobody can put their own words on it. Names and films are only in the text, and come from public diaries, never from the link alone.
- **If a diary can't be read** (no such person, private, empty, Letterboxd down) the link shows the site's standard preview.
- **Limit:** each visitor can ask for 60 new diaries a minute, link previews included. A diary read in the last 30 minutes doesn't count. Each Cloudflare location counts, and keeps diaries, for itself.
- **Cloudflare's free plan** allows 100,000 Worker requests a day. Opening a page or a picture doesn't use one; each diary read and each preview does. So that's about 20,000 comparisons of five people a day. A crowd can use that up, and so can one busy script. The page then still opens, but says it's full for today; the count starts again at midnight UTC. Code in the Worker can't prevent that, Cloudflare's paid plan can.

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
- `src/lib/match.ts`: two diaries side by side, for the page, the share image and the link preview
- `src/lib/link.ts`: the addresses of a match and of your own link, who is in them, and the words their previews show
- `src/lib/you.ts`: who is looking, remembered in this browser
- `src/view.ts`: the page's text and circles; `src/main.ts`: the form, the network and the clipboard (what a visitor goes through is in `tests/page.test.ts`); `src/card.ts`: the share image
- `worker/index.ts`, `worker/feed.ts`, `worker/preview.ts`: the Worker that reads the feeds and fills in link previews
- `tools/score-pictures.py`: draws `public/score/` (needs Python with Pillow, and the Inter font)
- `tools/demo.mjs`: made-up people for trying the site locally
- `PREDICTIONS.md`: written before results; `RECEIPTS.md`: only checks that were actually run
