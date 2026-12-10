# Changelog

## Unreleased
- Scaffold: TypeScript + Vite + a Cloudflare Worker that relays public Letterboxd RSS feeds.
- Letterboxd RSS, CSV and export-zip parsers, ported from ReelRecall, with tests.
- The compatibility score: centred, popularity-weighted Pearson, shrunk towards 50 under 10 shared films; names loved-together, hated-together and the biggest fight.
- The page: your username plus up to 8 friends' gives a ranked Venn per friend, a guess-first reveal, the group's best-matched pair and most-shared films, and a shareable link.
- CI runs the full test suite.
- Share image: a "Save share image" button per match (1200×675, "QT with yours"), and a link preview image for X and other sites.
- The page is served from the Worker and live on workers.dev.
