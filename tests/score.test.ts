// The spec for compatibility(). Written before the code (TDD). If you think a test is wrong, argue it in
// PREDICTIONS.md first, then change it in its own commit. Never quietly edit a test to make it pass.
import { describe, expect, test } from "vitest";
import { compatibility, type Rated } from "../src/lib/score";

// n films called f0..f(n-1) with the given ratings
const user = (ratings: number[], popularity = 50): Rated[] =>
  ratings.map((rating, i) => ({ key: `f${i}`, rating, popularity }));
const spread = [5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 4, 3, 2, 5, 1, 3.5, 4.5, 2.5, 1.5, 4, 3]; // 20 varied ratings

describe("compatibility()", () => {
  test("identical taste, plenty of overlap → very high", () => {
    const r = compatibility(user(spread), user(spread));
    expect(r.score!).toBeGreaterThanOrEqual(90);
    expect(r.overlap).toBe(20);
    expect(r.confidence).toBe("high");
  });

  test("opposite taste → very low", () => {
    const r = compatibility(user(spread), user(spread.map(x => 6 - x)));
    expect(r.score!).toBeLessThanOrEqual(15);
  });

  test("a harsh rater and a generous one with the same ordering still match (centring)", () => {
    const generous = spread.map(x => Math.min(5, 3 + x / 2.5));   // squeezed into 3.4–5
    const harsh = spread.map(x => Math.max(0.5, x / 2.5));        // squeezed into 0.5–2
    expect(compatibility(user(generous), user(harsh)).score!).toBeGreaterThanOrEqual(85);
  });

  test("small overlap is shrunk towards 50 and flagged", () => {
    const tiny = compatibility(user([5, 1, 3]), user([5, 1, 3]));
    const big = compatibility(user(spread), user(spread));
    expect(tiny.score!).toBeLessThan(big.score!);
    expect(tiny.score!).toBeGreaterThan(50);
    expect(tiny.confidence).toBe("low");
  });

  test("agreeing on rare films counts more than agreeing on blockbusters", () => {
    const a = user(spread), b = user(spread);
    // same ratings, but in one world the films are obscure, in the other they are huge
    const rare = compatibility(a.map(f => ({ ...f, popularity: 2 })), b.map(f => ({ ...f, popularity: 2 })));
    const mainstream = compatibility(a.map(f => ({ ...f, popularity: 400 })), b.map(f => ({ ...f, popularity: 400 })));
    // mix: half the agreements on rare films, half on blockbusters, with disagreement on the other half
    const mixA = a.map((f, i) => ({ ...f, popularity: i < 10 ? 2 : 400 }));
    const agreeOnRare = mixA.map((f, i) => (i < 10 ? f : { ...f, rating: 6 - f.rating! }));
    const agreeOnBig = mixA.map((f, i) => (i >= 10 ? f : { ...f, rating: 6 - f.rating! }));
    expect(compatibility(mixA, agreeOnRare).score!).toBeGreaterThan(compatibility(mixA, agreeOnBig).score!);
    expect(rare.score!).toBeGreaterThanOrEqual(mainstream.score! - 1); // perfect agreement stays near-perfect either way
  });

  test("names the films: loved together, hated together, biggest fight", () => {
    const a: Rated[] = [
      { key: "parasite|2019", rating: 5 }, { key: "cats|2019", rating: 0.5 },
      { key: "tenet|2020", rating: 4.5 }, { key: "her|2013", rating: 3 },
    ];
    const b: Rated[] = [
      { key: "parasite|2019", rating: 4.5 }, { key: "cats|2019", rating: 1 },
      { key: "tenet|2020", rating: 1 }, { key: "her|2013", rating: 3.5 },
    ];
    const r = compatibility(a, b);
    expect(r.lovedTogether).toEqual(["parasite|2019"]);
    expect(r.hatedTogether).toEqual(["cats|2019"]);
    expect(r.biggestFight).toEqual({ key: "tenet|2020", a: 4.5, b: 1 });
  });

  test("unrated films and films only one of you saw don't count towards the score", () => {
    const a: Rated[] = [...user(spread), { key: "only-a", rating: 5 }, { key: "x", rating: null }];
    const b: Rated[] = [...user(spread), { key: "only-b", rating: 1 }, { key: "x", rating: 4 }];
    expect(compatibility(a, b).overlap).toBe(20);
  });

  test("nothing shared → null score, confidence none", () => {
    const r = compatibility([{ key: "a", rating: 4 }], [{ key: "b", rating: 4 }]);
    expect(r.score).toBeNull();
    expect(r.confidence).toBe("none");
    expect(r.biggestFight).toBeNull();
  });

  test("the score always stays within 0–100 (random users)", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let t = 0; t < 200; t++) {
      const n = 1 + Math.floor(rnd() * 40);
      const rate = () => Math.round((0.5 + rnd() * 4.5) * 2) / 2;
      const a = Array.from({ length: n }, (_, i) => ({ key: `f${i}`, rating: rate(), popularity: rnd() * 300 }));
      const b = a.map(f => ({ ...f, rating: rate() }));
      const s = compatibility(a, b).score!;
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(100);
    }
  });

  test("a flat rater (every film 3.5) doesn't crash or divide by zero", () => {
    const r = compatibility(user(Array(20).fill(3.5)), user(spread));
    expect(Number.isFinite(r.score!)).toBe(true);
  });
});

// Added 12 Dec 2026, after ranking made-up people (score.trust.test.ts) showed what was wrong. The spec above is unchanged.
describe("compatibility(), after the trust test", () => {
  test("50 means no more alike than strangers: unrelated ratings land below it, not on it", () => {
    const a = [5, 1, 5, 1, 5, 1, 5, 1, 5, 1, 5, 1], b = [5, 5, 1, 1, 5, 5, 1, 1, 5, 5, 1, 1]; // correlation exactly 0
    expect(compatibility(user(a), user(b)).score).toBe(42);
    expect(compatibility(user(spread), user(spread)).score).toBe(100);
    expect(compatibility(user(spread), user(spread.map(x => 6 - x))).score).toBe(0);
  });

  test("someone who gives every film the same stars tells us nothing: 50, low confidence, and it says so", () => {
    const r = compatibility(user(Array(20).fill(3.5)), user(spread));
    expect(r).toMatchObject({ score: 50, confidence: "low", flat: true });
    expect(compatibility(user(spread), user(spread)).flat).toBe(false);
  });

  test("a heart on a middling film isn't love, and a heart on a bad one isn't hate", () => {
    const film = (key: string, rating: number, liked: boolean): Rated => ({ key, rating, liked });
    const a = [film("fine", 3, true), film("guilty-pleasure", 1.5, true), film("great", 4, false), film("awful", 1, false)];
    const b = [film("fine", 3.5, true), film("guilty-pleasure", 2, true), film("great", 4.5, false), film("awful", 1.5, false)];
    const r = compatibility(a, b);
    expect(r.lovedTogether).toEqual(["great"]);
    expect(r.hatedTogether).toEqual(["awful"]);
  });

  test("the most loved film comes first, and a film is never both loved and fought over", () => {
    const list = (...r: number[]): Rated[] => r.map((rating, i) => ({ key: `f${i}`, rating }));
    const r = compatibility(list(4, 5, 4, 3, 2), list(4.5, 5, 5, 2, 2));
    expect(r.lovedTogether).toEqual(["f1", "f2", "f0"]);
    expect(r.biggestFight).toEqual({ key: "f3", a: 3, b: 2 });
    expect(compatibility(list(4, 5), list(5, 4)).biggestFight).toBeNull();
  });
});
