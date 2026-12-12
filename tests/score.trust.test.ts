// How far can the score be trusted? Made-up people with a known amount of shared taste (made-up-raters.ts) are ranked
// by the real compatibility(), and we count how often a stranger ends up above a close friend.
//   npm test         a quick version, so a change that makes ranking worse fails
//   npm run trust    the full table (a few minutes)
import { describe, expect, test } from "vitest";
import { compatibility } from "../src/lib/score";
import { notOnTop, WORLDS, wrongRate } from "./made-up-raters";

const FULL = import.meta.env.MODE === "trust";
const wrong = (world: string, friendShares: number, strangerShares: number) => wrongRate(compatibility, WORLDS[world]!, friendShares, strangerShares, 400);

describe("a stranger above a close friend (50% = coin toss; limits leave room for luck)", { timeout: 60_000 }, () => {
  test("3 shared films is a weak hint, 10 is decent, 30 is solid", () => {
    expect(wrong("ordinary people", 3, 3).wrong).toBeLessThan(33);     // about 24%
    expect(wrong("ordinary people", 10, 10).wrong).toBeLessThan(14);   // about 8%
    expect(wrong("ordinary people", 30, 30).wrong).toBeLessThan(3);    // under 1%
  });

  test("harsh and generous raters aren't ranked much worse", () => {
    expect(wrong("harsh friend", 10, 10).wrong).toBeLessThan(16);      // about 9%
    expect(wrong("generous friend", 10, 10).wrong).toBeLessThan(19);   // about 12%
  });

  test("sharing fewer films doesn't put a close friend below strangers (it used to: 53% and 50%)", () => {
    expect(wrong("ordinary people", 3, 10).wrong).toBeLessThan(45);    // about 36%
    expect(wrong("ordinary people", 3, 30).wrong).toBeLessThan(35);    // about 25%
    expect(wrong("ordinary people", 10, 3).wrong).toBeLessThan(9);     // about 3%: the price, it was 1%
  });

  test("one close friend among five names, 2 to 15 shared films each: first place is a hint, not a verdict", () => {
    expect(notOnTop(compatibility, {}, [2, 15], 400)).toBeLessThan(42); // about 33%, it was 36%
    expect(notOnTop(compatibility, {}, [30, 30], 400)).toBeLessThan(5); // about 1%
  });

  test("50 is what strangers get", () => {
    for (const n of [3, 10, 30]) expect(Math.abs(wrong("ordinary people", n, n).stranger - 50)).toBeLessThan(5);
  });

  // Known weak spots, written down so nobody forgets them. If one of these fails because the score got better, good:
  // tighten the limit.
  test("still weak: shared films you both merely liked, and big hits everyone liked", () => {
    expect(wrong("shared films all merely liked", 10, 10).wrong).toBeGreaterThan(25); // about 36%
    expect(wrong("shared films all big hits", 10, 10).stranger).toBeGreaterThan(70);  // strangers look like a 78% match
  });
});

test.runIf(FULL)("the full table", () => {
  const pairs = [[3, 3], [10, 10], [30, 30], [49, 49], [3, 10], [10, 3], [3, 30], [30, 3], [10, 30], [30, 10]] as const; // 49 = the whole diary
  const lines = [`How often a stranger ranks above a close friend, in %. Columns: films shared with friend/stranger`, "".padEnd(37) + pairs.map(p => p.join("/").padStart(7)).join("") + "   strangers score, at 10 and 30"];
  for (const [name, world] of Object.entries(WORLDS)) {
    const r = pairs.map(([f, s]) => wrongRate(compatibility, world, f, s, 1500));
    lines.push(name.padEnd(37) + r.map(x => x.wrong.toFixed(0).padStart(7)).join("") + `   ${r[1]!.stranger.toFixed(0)} ${r[2]!.stranger.toFixed(0)}`);
  }
  const shares = [[3, 3], [10, 10], [30, 30], [49, 49], [2, 8], [2, 15], [5, 25], [2, 40]] as const;
  lines.push("", "One close friend among five names: how often they are not alone at the top, in %. Columns: films shared with each", "".padEnd(37) + shares.map(s => s.join("-").padStart(7)).join(""));
  for (const name of ["ordinary people", "shared films all big hits", "people agree less than assumed", "people agree more than assumed", "friend shares less taste (0.6)"]) {
    lines.push(name.padEnd(37) + shares.map(s => notOnTop(compatibility, WORLDS[name]!, s, 1500).toFixed(0).padStart(7)).join(""));
  }
  console.log(lines.join("\n"));
}, 600_000);
