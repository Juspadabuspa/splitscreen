// Made-up film watchers with a known amount of shared taste, to see how often the score ranks people wrongly.
//
// A rating here is: the person's own average + how good the film is to everyone + their personal taste + a good or bad
// day, rounded to half stars. A close friend shares most of your personal taste (0.8), a stranger none of it (0).
// The average (3.4) and spread (0.95) come from one real feed. The rest are assumptions, so the table also shows what
// happens when they are off. A simulation can show that a score is broken; it can't prove that a score is right.
import type { Compatibility, Rated } from "../src/lib/score";

export interface Rater { mean: number; spread: number; noise: number }
export const ORDINARY: Rater = { mean: 3.4, spread: 0.95, noise: 0.4 };
export const HARSH: Rater = { mean: 2.2, spread: 0.85, noise: 0.4 };
export const GENEROUS: Rater = { mean: 4.3, spread: 0.7, noise: 0.4 };
export const NEARLY_FLAT: Rater = { mean: 3.5, spread: 0.3, noise: 0.15 };
export const FLAT: Rater = { mean: 3.5, spread: 0, noise: 0 };

export interface World {
  me?: Rater; friend?: Rater; stranger?: Rater;
  taste?: number;      // how much personal taste the friend shares with you
  consensus?: number;  // how much of the spread is the film itself, which everyone agrees on
  lift?: number;       // the shared films are better than average (big hits)
  narrow?: number;     // the shared films are all middling (1 = the usual mix)
}

const DIARY = 49; // rated films in one feed

// Seeded, so every run of the tests meets the same made-up people (mulberry32).
function even(seed: number) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
function bellCurve(seed: number) {
  const r = even(seed);
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

// One "me", and a way to make other people who share films and taste with me.
function makeMe(bell: () => number, { me = ORDINARY, consensus = 0.25, lift = 0, narrow = 1 }: World) {
  const rate = (p: Rater, liking: number) => Math.min(5, Math.max(0.5, Math.round((p.mean + p.spread * liking + p.noise * bell()) * 2) / 2));
  const films = Array.from({ length: DIARY }, () => ({ quality: bell(), taste: bell() }));
  const liking = (quality: number, taste: number) => lift + narrow * (Math.sqrt(consensus) * quality + Math.sqrt(1 - consensus) * taste);
  const mine = films.map(f => rate(me, liking(f.quality, f.taste)));
  return (other: Rater, sharedTaste: number, sharedFilms: number): [Rated[], Rated[]] => {
    const a: Rated[] = [], b: Rated[] = [];
    films.forEach((f, i) => {
      if (i < sharedFilms) {
        const theirs = sharedTaste * f.taste + Math.sqrt(1 - sharedTaste ** 2) * bell();
        a.push({ key: `both${i}`, rating: mine[i]! }); b.push({ key: `both${i}`, rating: rate(other, liking(f.quality, theirs)) });
      } else { a.push({ key: `mine${i}`, rating: rate(me, bell()) }); b.push({ key: `theirs${i}`, rating: rate(other, bell()) }); }
    });
    return [a, b];
  };
}

type Score = (a: Rated[], b: Rated[]) => Compatibility;
const average = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

// How often a stranger ends up above a close friend (level counts half). 50% is a coin toss.
export function wrongRate(score: Score, world: World, friendShares: number, strangerShares: number, trials: number) {
  const bell = bellCurve(friendShares * 1000 + strangerShares), friend: number[] = [], stranger: number[] = [];
  let wrong = 0;
  for (let t = 0; t < trials; t++) {
    const other = makeMe(bell, world);
    const f = score(...other(world.friend ?? ORDINARY, world.taste ?? 0.8, friendShares)).score!;
    const s = score(...other(world.stranger ?? ORDINARY, 0, strangerShares)).score!;
    wrong += s > f ? 1 : s === f ? 0.5 : 0;
    friend.push(f); stranger.push(s);
  }
  return { wrong: 100 * wrong / trials, friend: average(friend), stranger: average(stranger) };
}

// You type five names: one close friend, four strangers, each sharing `from` to `to` films with you. How often is the
// friend not alone at the top? Everyone is made before anyone is ranked, so two scores can be compared on the same people.
export function notOnTop(score: Score, world: World, [from, to]: readonly [number, number], trials: number) {
  const bell = bellCurve(5), dice = even(6);
  let missed = 0;
  for (let t = 0; t < trials; t++) {
    const other = makeMe(bell, world);
    const scores = [world.taste ?? 0.8, 0, 0, 0, 0].map(taste => score(...other(ORDINARY, taste, from + Math.floor(dice() * (to - from + 1)))).score!);
    if (scores.slice(1).some(s => s >= scores[0]!)) missed++;
  }
  return 100 * missed / trials;
}

export const WORLDS: Record<string, World> = {
  "ordinary people": {},
  "harsh friend": { friend: HARSH },
  "generous friend": { friend: GENEROUS },
  "friend gives nearly everything 3.5": { friend: NEARLY_FLAT },
  "you give nearly everything 3.5": { me: NEARLY_FLAT },
  "friend gives everything 3.5": { friend: FLAT },
  "stranger gives everything 3.5": { stranger: FLAT },
  "shared films all merely liked": { narrow: 0.3, lift: 0.15 },
  "shared films all big hits": { consensus: 0.6, lift: 0.9 },
  "people agree less than assumed": { consensus: 0.1 },
  "people agree more than assumed": { consensus: 0.45 },
  "friend shares less taste (0.6)": { taste: 0.6 },
};
