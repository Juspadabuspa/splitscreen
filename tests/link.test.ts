// What a shared link says about a match. All diaries here are made up.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { keyOf } from "../src/lib/letterboxd";
import { inviteFrom, linkTo, personalLink, previewOf, readFriends, readLink, readPersonalLink } from "../src/lib/link";
import { compare, type Film } from "../src/lib/match";

type Rated = [title: string, mine: number, theirs: number];
const person = (name: string, films: [string, number][]) => ({ name, films: films.map(([title, rating]): Film => ({ key: keyOf(title, "2020"), title, year: "2020", rating, liked: false })) });
const about = (...films: Rated[]) => previewOf(compare(person("demo_ana", films.map(f => [f[0], f[1]])), person("demo_ben", films.map(f => [f[0], f[2]]))));
const agree: Rated[] = [["Tenet", 1, 1], ["Her", 2.5, 3], ["Anora", 3, 3], ["Flow", 4.5, 4], ["Dune", 2, 2.5], ["Weapons", 3.5, 3]];

describe("the words of a shared link", () => {
  test("a good match: names, score, the film both loved most", () => {
    const p = about(...agree, ["Perfect Days", 5, 5]);
    expect(p.title).toMatch(/^demo_ana × demo_ben: 8\d% film taste match$/);
    expect(p.headline).toBe("demo_ana × demo_ben both loved Perfect Days (2020)");
    expect(p.description).toBe("Both loved Perfect Days (2020). 7 films rated by both.");
    expect(p.picture).toBe(`/score/${p.title.match(/\d+/)![0]}.png`);
  });

  test("a poor match: the film they fought over, with both ratings", () => {
    const p = about(["Tenet", 5, 0.5], ["Her", 1, 4], ["Anora", 4.5, 1.5], ["Cats", 1, 5], ["Flow", 4, 4], ["Dune", 2, 4.5]);
    expect(p.headline).toBe("demo_ana × demo_ben fought over Tenet (2020)");
    expect(p.description).toBe("Fought over Tenet (2020): demo_ana gave it 5, demo_ben gave it 0.5. 6 films rated by both.");
  });

  test("few shared films: says the score is only a hint", () => {
    expect(about(["Tenet", 5, 4.5], ["Her", 1, 1], ["Cats", 3, 3]).description).toBe("Both loved Tenet (2020). Only 3 films rated by both, so it's a hint.");
  });

  test("no film worth naming: the score alone", () => {
    const p = about(["Tenet", 3, 3], ["Her", 3.5, 3], ["Cats", 2.5, 3], ["Dune", 3, 3.5], ["Flow", 3.5, 3.5]);
    expect(p.headline).toBe(p.title);
    expect(p.description).toBe("5 films rated by both.");
  });

  test("no score, or one that means nothing: says why, and shows no number", () => {
    const nothing = previewOf(compare(person("demo_ana", [["Tenet", 4]]), person("demo_dee", [["Her", 4]])));
    expect(nothing).toMatchObject({ title: "demo_ana × demo_dee: no score yet", picture: "/score/none.png", description: "No films in common in their recent diaries yet." });
    const flat = about(["Tenet", 5, 3.5], ["Her", 1, 3.5]);
    expect(flat).toMatchObject({ picture: "/score/none.png", description: "demo_ben gives every film the same stars, so we can't tell how alike they are." });
  });

  test("a very long film title gives way", () => {
    const long = "Night of the Day of the Dawn of the Son of the Bride of the Return of the Revenge of the Terror";
    const p = about(...agree, [long, 5, 5]);
    expect(p.headline).toBe("demo_ana × demo_ben both loved Night of the Day of the Dawn of the Son of the Bride of the…");
  });
});

test("the address: friends in order, read back the same, nonsense refused", () => {
  expect(linkTo("demo_ana", ["demo_ben", "demo_cleo"])).toBe("/match/demo_ana/demo_ben/demo_cleo");
  expect(readLink("/match/demo_ana/demo_ben/demo_cleo")).toEqual({ me: "demo_ana", names: ["demo_ben", "demo_cleo"], skipped: [] });
  expect(readLink("/Match/@demo_ana/demo%5Fben/")).toEqual({ me: "demo_ana", names: ["demo_ben"], skipped: [] });
  expect(readLink("/match/demo_ana/jo-hn/demo_ben")).toEqual({ me: "demo_ana", names: ["demo_ben"], skipped: [{ name: "jo-hn", why: "not a username: letters, numbers and _ only" }] });
  for (const path of ["/", "/match", "/match/", "/match/demo_ana", "/match/demo_ana/", "/match//demo_ben", "/match/%zz/b", "/nope/a/b", "/match/jo-hn/demo_ben", "/match/demo_ana/jo-hn", "/match/demo_ana/DEMO_ana"]) expect(readLink(path), path).toBeNull();
});

test("a personal link: one name, read back the same, nonsense refused", () => {
  expect(personalLink("demo_ana")).toBe("/with/demo_ana");
  for (const path of ["/with/demo_ana", "/with/demo_ana/", "/With/@demo_ana", "/with/%20demo%5Fana", "/with/https%3A%2F%2Fletterboxd.com%2Fdemo_ana%2F"]) expect(readPersonalLink(path), path).toBe("demo_ana");
  for (const path of ["/", "/with", "/with/", "/with/a", "/with/jo-hn", "/with/%3Cb%3E", "/with/%zz", "/with/demo_ana/demo_ben", "/without/demo_ana", "/match/demo_ana/demo_ben"]) expect(readPersonalLink(path), path).toBeNull();
  expect(readLink("/with/demo_ana/demo_ben")).toBeNull();
});

test("the words of a personal link invite whoever sees it", () => {
  const p = inviteFrom("demo_ana");
  expect(p.title).toBe("How alike is your film taste to demo_ana's?");
  expect(p.headline).toBe(p.title);
  expect(p.description).toBe("Type your Letterboxd username and see: the films you both loved, the ones you both hated, and your biggest fight.");
  expect(p.picture).toBe("/score/invite.png");
});

test("names: what people paste, each once, at most eight, and a reason for everyone left out", () => {
  const { names, skipped } = readFriends("@demo_ben, demo_cleo;DEMO_BEN\nhttps://letterboxd.com/demo_dee/ Demo_Ana jo-hn f1 f2 f3 f4 f5 f6", "demo_ana");
  expect(names).toEqual(["demo_ben", "demo_cleo", "demo_dee", "f1", "f2", "f3", "f4", "f5"]);
  expect(skipped).toEqual([
    { name: "Demo_Ana", why: "that's the person being compared" },
    { name: "jo-hn", why: "not a username: letters, numbers and _ only" },
    { name: "f6", why: "only 8 friends at a time" },
  ]);
});

test("there is a 1200×630 picture for every score and for an invitation, small enough for WhatsApp", () => {
  for (const name of ["none", "invite", ...Array(101).keys()]) {
    const file = new URL(`../public/score/${name}.png`, import.meta.url);
    expect(existsSync(file), `${name}.png`).toBe(true);
    const png = readFileSync(file);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(100_000);
  }
});
