// What a visitor reads: empty states, ties, hostile text. All diaries here are made up.
import { describe, expect, test } from "vitest";
import { cleanUsername, keyOf, parseRSS, validUsername } from "../src/lib/letterboxd";
import { compare, venn, type Film, type Person } from "../src/lib/match";
import { nextHtml, resultsHtml, skippedText } from "../src/view";

const film = (title: string, rating: number | null, liked = false, year = "2023"): Film => ({ key: keyOf(title, year), title, year, rating, liked });
const person = (name: string, ...films: Film[]): Person => ({ name, films });
const text = (html: string) => html.replace(/<\/?(b|span|small|a)\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");
const page = (me: Person, friends: Person[], guess: string | null = null) => resultsHtml(me, friends.map(f => compare(me, f)), [], guess);

describe("the results page", () => {
  test("strangers' text can't become part of the page", () => {
    const nasty = `<img src=x onerror="alert(1)">`, me = person("demo_ana", film(nasty, 5), film(`"><script>alert(1)</script>`, 5));
    const html = resultsHtml(me, [compare(me, person("demo_ben", film(nasty, 0.5), film(`"><script>alert(1)</script>`, 5)))], [{ name: nasty, why: "not a username" }], null);
    expect(html).not.toMatch(/<img|<script/);
    expect(html).toContain("&#60;img src=x onerror=&#34;alert(1)&#34;&#62;");
  });

  test("the same middling stars isn't reported as nothing in common", () => {
    const threes = ["A", "B", "C"].map(t => film(t, 3)), ana = person("demo_ana", ...threes, film("D", 5)), ben = person("demo_ben", ...threes, film("E", 1));
    const t = text(page(ana, [ben]));
    expect(t).toContain("3 films in both diaries · 3 rated by both");
    expect(t).toContain("Same stars for every film both rated: none loved, none hated.");
    expect(t).not.toContain("No films in common");
  });

  test("someone who gives everything the same stars is named, and never wins the guess", () => {
    const me = person("demo_ana", film("A", 5), film("B", 1), film("C", 3)), flat = person("demo_flat", film("A", 3.5), film("B", 3.5), film("C", 3.5));
    const opposite = person("demo_dee", film("A", 1), film("B", 5), film("C", 3));
    const html = page(me, [flat, opposite], "demo_dee"), t = text(html);
    expect(t).toContain("demo_flat gives every film the same stars, so we can't tell how alike they are.");
    expect(t).toContain("You guessed demo_dee. You were right.");
    expect(t.indexOf("#1 demo_ana × demo_dee")).toBeGreaterThan(0); // a real score comes first, however low
    expect(t.indexOf("demo_ana × demo_flat")).toBeGreaterThan(t.indexOf("#1 demo_ana × demo_dee"));
    expect(t).not.toMatch(/#\d demo_ana × demo_flat/);
    expect(html.match(/class="score"/g)).toHaveLength(1); // and no 50% that means nothing
  });

  test("says which of the reasons it is when there's no score", () => {
    const rated = person("demo_ana", film("A", 4)), unrated = person("demo_ben", film("A", null)), other = person("demo_cleo", film("B", 4));
    const half = person("demo_dee", film("A", null), film("B", 2));
    expect(text(page(rated, [unrated]))).toContain("demo_ben hasn't rated any films in this diary");
    expect(text(page(rated, [other]))).toContain("No films in common in their recent diaries yet.");
    expect(text(page(rated, [half]))).toContain("Some films in common, but none that both of them rated.");
    expect(page(rated, [other])).not.toContain("Save share image");
  });

  test("a small gap isn't called a fight", () => {
    const gap = (r: number) => text(page(person("demo_ana", film("A", 3.5), film("B", 3)), [person("demo_ben", film("A", r), film("B", 3))]));
    expect(gap(3)).toContain("Closest thing to a fight A (2023): demo_ana ★★★½, demo_ben ★★★");
    expect(gap(1)).toContain("Biggest fight A (2023)");
  });

  test("the guess: right, wrong, tied, or nothing to guess", () => {
    const me = person("demo_ana", film("A", 5), film("B", 1), film("C", 3));
    const twin = (name: string) => person(name, film("A", 5), film("B", 1), film("C", 3));
    const opposite = person("demo_dee", film("A", 1), film("B", 5), film("C", 3)), stranger = person("demo_eli", film("Z", 5));
    expect(text(page(me, [twin("demo_ben"), opposite], "demo_ben"))).toContain("You guessed demo_ben. You were right.");
    expect(text(page(me, [twin("demo_ben"), opposite], "demo_dee"))).toContain("You guessed demo_dee. It's demo_ben.");
    const tie = text(page(me, [twin("demo_ben"), opposite, twin("demo_cleo")], "demo_cleo"));
    expect(tie).toContain("You were right, tied with demo_ben.");
    expect([...tie.matchAll(/#(\d) demo_ana × (\w+)/g)].map(m => `${m[1]} ${m[2]}`)).toEqual(["1 demo_ben", "1 demo_cleo", "3 demo_dee"]);
    expect(text(page(me, [twin("demo_ben"), twin("demo_cleo"), opposite], "demo_dee"))).toContain("It's a tie: demo_ben and demo_cleo.");
    expect(page(me, [stranger], "demo_eli")).not.toContain("You guessed");
  });

  test("two friends who disagree aren't called a match", () => {
    const films = [film("A", 5), film("B", 1), film("C", 3)], me = person("demo_ana", ...films), ben = person("demo_ben", ...films), cleo = person("demo_cleo", ...films);
    expect(text(page(me, [ben, cleo]))).toContain("Best match without demo_ana: demo_ben × demo_cleo at");
    expect(text(page(me, [ben, person("demo_dee", film("A", 1), film("B", 5), film("C", 3))]))).not.toContain("Best match without");
  });

  test("every match can be shared on its own, and a group as a whole", () => {
    const me = person("demo_ana", film("A", 5)), ben = person("demo_ben", film("A", 4)), eli = person("demo_eli", film("Z", 5));
    const buttons = (html: string) => [...html.matchAll(/<button [^>]*class="copy"(?: data-link="([^"]+)")?[^>]*>([^<]+)/g)].map(m => `${m[2]}: ${m[1] ?? "this page's address"}`);
    expect(buttons(page(me, [ben]))).toEqual(["Copy link: /match/demo_ana/demo_ben"]);
    expect(buttons(page(me, [ben, eli]))).toEqual(["Copy link: /match/demo_ana/demo_ben", "Copy link: /match/demo_ana/demo_eli", "Copy link to all of this: this page's address"]);
    expect(buttons(page(me, []))).toEqual([]);
  });

  test("a link stuffed with junk names can't fill the page", () => {
    const t = skippedText(Array.from({ length: 50 }, (_, i) => ({ name: `junk${i}`, why: "not a username" })));
    expect(t).toContain("and 42 more");
    expect(t.length).toBeLessThan(300);
  });
});

describe("what to do next", () => {
  test("somebody who is in the result gets their own link, whatever the capitals", () => {
    const html = nextHtml(["demo_ana", "demo_ben"], "Demo_Ben", "example.test");
    expect(text(html)).toContain("Your own link Whoever opens it sees how alike the two of you are.");
    expect(html).toContain(`<a href="/with/Demo_Ben">example.test/with/Demo_Ben</a>`);
    expect(html).toContain(`data-link="/with/Demo_Ben"`);
  });

  test("anybody else is asked to join in, with one link per person", () => {
    for (const you of [null, "demo_cleo"]) {
      const html = nextHtml(["demo_ana", "demo_ben"], you, "example.test");
      expect([...html.matchAll(/href="([^"]+)"/g)].map(m => m[1])).toEqual(["/with/demo_ana", "/with/demo_ben", "/"]);
      expect(html).not.toContain("own link");
    }
  });
});

describe("the circles", () => {
  const all = [[50, 50, 0], [50, 50, 50], [50, 50, 12], [50, 1, 0], [50, 1, 1], [1, 50, 1], [50, 5, 4], [0, 50, 0], [0, 0, 0], [49, 50, 49], [30, 12, 12]] as const;
  test.each(all)("%i and %i films, %i shared: true numbers, apart from each other, inside the drawing", (seenMe, seenThem, seenBoth) => {
    const v = venn({ seenMe, seenThem, seenBoth }, 60);
    expect([v.onlyMe.n, v.both.n, v.onlyThem.n]).toEqual([seenMe - seenBoth, seenBoth, seenThem - seenBoth]);
    expect(v.both.x - v.onlyMe.x).toBeGreaterThan(17);   // two digits are about 16 wide
    expect(v.onlyThem.x - v.both.x).toBeGreaterThan(17);
    expect(v.onlyMe.x).toBeGreaterThan(-122);            // the drawing is 260 wide
    expect(v.onlyThem.x).toBeLessThan(122);
  });
});

describe("usernames and film names", () => {
  test("accepts what people paste", () => {
    for (const s of ["demo_ana", " demo_ana ", "@demo_ana", "letterboxd.com/demo_ana", "https://letterboxd.com/demo_ana/", "https://www.letterboxd.com/demo_ana/films/diary/?x=1"]) expect(cleanUsername(s)).toBe("demo_ana");
    for (const s of ["jo-hn", "https://boxd.it/abc1", "<b>", "a", ""]) expect(validUsername(cleanUsername(s))).toBe(false);
  });

  test("the feed's film number decides what is the same film; without one, title and year do", () => {
    const entry = (title: string, id = "") => `<item><guid isPermaLink="false">letterboxd-watch-1</guid><letterboxd:filmTitle>${title}</letterboxd:filmTitle><letterboxd:filmYear>2020</letterboxd:filmYear>${id && `<tmdb:movieId>${id}</tmdb:movieId>`}</item>`;
    const different = (...items: string[]) => new Set(parseRSS(`<rss>${items.join("")}</rss>`).map(f => f.key)).size;
    expect(different(entry("The Father", "1"), entry("Father", "2"))).toBe(2); // two real films from 2020
    expect(different(entry("The Father", "1"), entry("The Father", "1"))).toBe(1);
    expect(different(entry("The Father"), entry("The Father"), entry("Tenet"))).toBe(2);
  });

  test("films without a Latin title stay different films", () => {
    expect(keyOf("花樣年華", 2000)).not.toBe(keyOf("さよなら", 2000));
    expect(keyOf("?", 2011)).not.toBe(keyOf("!", 2011));
  });

  test("an impossible character code in a review doesn't lose the diary", () => {
    const xml = `<rss><channel><item><guid>letterboxd-review-1</guid><letterboxd:filmTitle>Perfect Days</letterboxd:filmTitle><letterboxd:filmYear>2023</letterboxd:filmYear><description><![CDATA[<p>&amp;#99999999; wow</p>]]></description></item></channel></rss>`;
    expect(parseRSS(xml)[0]!.review).toBe("wow");
  });
});
