# Changelog

## Unreleased
- Scaffold: TypeScript + Vite + a Cloudflare Worker that relays public Letterboxd RSS feeds.
- Letterboxd RSS, CSV and export-zip parsers, ported from ReelRecall, with tests.
- The compatibility score: centred, popularity-weighted Pearson, shrunk towards 50 under 10 shared films; names loved-together, hated-together and the biggest fight.
- The page: your username plus up to 8 friends' gives a ranked Venn per friend, a guess-first reveal, the group's best-matched pair and most-shared films, and a shareable link.
- CI runs the full test suite.
- Share image: a "Save share image" button per match (1200×675, "QT with yours"), and a link preview image for X and other sites.
- The page is served from the Worker and live on workers.dev.
- Fixed before launch, the page: different films with non-Latin titles from the same year no longer count as one film; an odd character code in a review no longer loses that person's diary; a slow search can't overwrite a newer one; empty diaries, identical ratings, ties and skipped names are explained; pasted profile links and @names work; long names fit on phones and on the share image; closing the share sheet no longer downloads the file; results are reachable by keyboard and announced to screen readers; one star of difference isn't called a fight.
- Fixed before launch, the Worker: it never follows a redirect to a web page or passes one on as a feed, gives up after 8 seconds, remembers failures for a short time, and can't be called by other websites.
- `npm run demo` runs the whole site on your own PC with made-up people. CI also builds the page.
