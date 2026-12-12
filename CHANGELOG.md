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
- Named films mean what they say: "Both loved" needs 4 stars or more from both people (a heart used to be enough, and people heart 3-star films), strongest first; "Both hated" leaves out films either of them hearted; a film is never both loved and fought over. Someone who gives everything the same stars is named as the reason for a 50%, with low confidence, and can't win the guess.
- `npm run trust` ranks made-up people with a known amount of shared taste and prints how often the score gets it wrong. A short version runs with the other tests.
- The middle of the score, 50%, is now roughly what two strangers get. It used to mean "don't know" while strangers averaged 60%, so a friend with few shared films dropped below strangers. With made-up people, a stranger who shares 10 films now beats a close friend who shares 3 in 36% of tries instead of 53%. The price: a stranger who shares 3 beats a friend who shares 10 in 3% instead of 1%. Scores come out up to 10 points lower than before; a perfect match is still 100%.
