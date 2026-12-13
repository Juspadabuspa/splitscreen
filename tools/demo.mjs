// The whole site on your own PC, with made-up people instead of Letterboxd: npm run demo, then open
//   http://127.0.0.1:8823/match/demo_ana/demo_ben/demo_cleo/demo_dee   or somebody's own link:
//   http://127.0.0.1:8823/with/demo_ana
// Nothing here asks Letterboxd for anything. Every person, rating and review below is invented.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const FILMS = [["Perfect Days", 2023], ["Past Lives", 2023], ["Anora", 2024], ["Dune: Part Two", 2024], ["Challengers", 2024], ["Conclave", 2024], ["The Substance", 2024], ["Nosferatu", 2024], ["A Complete Unknown", 2024], ["Flow", 2024], ["Sinners", 2025], ["One Battle After Another", 2025], ["Weapons", 2025], ["Bugonia", 2025], ["Hamnet", 2025], ["Marty Supreme", 2025], ["Frankenstein", 2025], ["Superman", 2025], ["The Phoenician Scheme", 2025], ["28 Years Later", 2025], ["Mickey 17", 2025], ["Black Bag", 2025], ["Eddington", 2025], ["Sentimental Value", 2025], ["Train Dreams", 2025], ["No Other Choice", 2025], ["Amélie", 2001], ["Parasite", 2019], ["Whiplash", 2014], ["La La Land", 2016], ["In the Mood for Love", 2000], ["Stalker", 1979], ["Tenet", 2020], ["Cats", 2019], ["Barbie", 2023], ["Oppenheimer", 2023], ["Poor Things", 2023], ["The Zone of Interest", 2023], ["Anatomy of a Fall", 2023], ["Aftersun", 2022]];
const LONG = "Night of the Day of the Dawn of the Son of the Bride of the Return of the Revenge of the Terror of the Attack of the Evil, Mutant, Alien, Flesh Eating, Hellbound, Zombified Living Dead Part 2";
const NASTY = [`<img src=x onerror="document.title='OWNED'">`, `"><script>document.title='OWNED'</script>`];

const taste = [5, 4, 3.5, 2, 4.5, 3, 1.5, 4, 2.5, 5, 3.5, 1, 4.5, 3, 2], ana = i => taste[i % taste.length];
const some = (from, to, rate, liked = i => rate(i) >= 4.5) => FILMS.slice(from, to).map(([title, year], i) => [title, year, rate(i + from), liked(i + from)]);
const clamp = r => Math.min(5, Math.max(0.5, r));
const PEOPLE = {
  demo_ana: some(0, 40, ana),
  demo_ben: some(0, 30, i => clamp(ana(i) + [0.5, -0.5, 0][i % 3])),         // close to ana
  demo_cleo: some(4, 24, i => clamp(6 - ana(i))),                           // the opposite of ana
  demo_dee: [["Seven Samurai", 1954, 5, true], ["Playtime", 1967, 4.5, true]], // nothing in common with anyone
  demo_few: some(0, 3, i => [5, 3, 1][i]),                                  // three shared films
  demo_flat: some(0, 25, () => 3.5),                                        // the same stars for everything
  demo_unrated: some(0, 12, () => null),
  demo_empty: [],
  demo_nasty: [[NASTY[0], 2024, 5, true], [NASTY[1], 2024, 1, false], ["Perfect Days", 2023, 5, true]],
  demo_nasty2: [[NASTY[0], 2024, 5, true], [NASTY[1], 2024, 5, false], ["Perfect Days", 2023, 4.5, true]],
  demo_a_very_long_username_of_forty_chars: [[LONG, 1991, 5, true], ["花樣年華", 2000, 5, true], ["Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb", 1964, 0.5, false], ["Birdman or (The Unexpected Virtue of Ignorance)", 2014, 1, false]],
  demo_another_long_username_of_forty_char: [[LONG, 1991, 4.5, true], ["花樣年華", 2000, 4.5, true], ["Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb", 1964, 1, false], ["Birdman or (The Unexpected Virtue of Ignorance)", 2014, 5, true]],
};
// What Letterboxd might answer on a bad day.
const TROUBLE = {
  demo_refused: s => s.writeHead(403).end("<html>Just a moment...</html>"),
  demo_down: s => s.writeHead(503).end(),
  demo_webpage: s => s.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><p>We'll be right back"),
  demo_moved: s => s.writeHead(302, { location: "/some/web/page/" }).end(),
  demo_renamed: s => s.writeHead(301, { location: "/demo_ben/rss/" }).end(),
  demo_slow: s => setTimeout(() => s.writeHead(200).end(feed("demo_slow", PEOPLE.demo_ben)), 20_000),
};

const TITLES = [...new Set(Object.values(PEOPLE).flat().map(([title]) => title))]; // a film has the same number in every diary
const xml = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const feed = (user, films) => `<?xml version='1.0' encoding='utf-8'?> <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:letterboxd="https://letterboxd.com" xmlns:tmdb="https://themoviedb.org"> <channel> <title>Letterboxd - ${user}</title> <link>https://letterboxd.com/${user}/</link> <description>Letterboxd - ${user}</description>
${films.map(([title, year, rating, liked], i) => `<item> <title>${xml(title)}, ${year}</title> <link>https://letterboxd.com/${user}/film/made-up-${i}/</link> <guid isPermaLink="false">letterboxd-watch-${9000 + i}</guid> <letterboxd:watchedDate>2026-12-01</letterboxd:watchedDate> <letterboxd:rewatch>No</letterboxd:rewatch> <letterboxd:filmTitle>${xml(title)}</letterboxd:filmTitle> <letterboxd:filmYear>${year}</letterboxd:filmYear> ${rating == null ? "" : `<letterboxd:memberRating>${rating.toFixed(1)}</letterboxd:memberRating> `}<letterboxd:memberLike>${liked ? "Yes" : "No"}</letterboxd:memberLike> <tmdb:movieId>${1000 + TITLES.indexOf(title)}</tmdb:movieId> <description><![CDATA[ <p>Watched on Tuesday December 1, 2026.</p> ]]></description> <dc:creator>${user}</dc:creator> </item>`).join("\n")}
</channel></rss>`;

createServer((req, res) => {
  const user = req.url.match(/^\/(\w+)\/rss\/$/)?.[1];
  console.log(`pretend Letterboxd was asked for ${req.url}`);
  if (TROUBLE[user]) TROUBLE[user](res);
  else if (PEOPLE[user]) res.writeHead(200, { "content-type": "application/rss+xml; charset=utf-8" }).end(feed(user, PEOPLE[user]));
  else res.writeHead(404).end("<html>Not found</html>");
}).listen(8831, "127.0.0.1", () => {
  const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
  spawn(process.execPath, [wrangler, "dev", "--port", "8823", "--ip", "127.0.0.1", "--var", "FEED_ORIGIN:http://127.0.0.1:8831"], { stdio: "inherit" })
    .on("exit", code => process.exit(code ?? 0));
});
