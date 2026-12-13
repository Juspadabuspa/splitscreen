// Two diaries side by side. The page and the share image both read from here, so they can't tell different stories.
import type { DiaryEntry } from "./letterboxd";
import { compatibility, type Compatibility } from "./score";

export type Film = Pick<DiaryEntry, "key" | "title" | "year" | "rating" | "liked">;
export interface Person { name: string; films: Film[] }

export interface Match {
  me: Person;
  friend: Person;
  c: Compatibility;
  score: number | null; // the one to show. null when it would rest on nothing: no film rated by both, or someone who gives everything the same stars
  seenMe: number;    // films logged, rated or not
  seenThem: number;
  seenBoth: number;
}

const seen = (p: Person) => new Set(p.films.map(f => f.key));
const ratings = (p: Person) => p.films.flatMap(f => f.rating ?? []);

export function compare(me: Person, friend: Person): Match {
  const mine = seen(me), theirs = seen(friend), c = compatibility(me.films, friend.films);
  return {
    me, friend, c, score: c.flat ? null : c.score,
    seenMe: mine.size, seenThem: theirs.size, seenBoth: [...theirs].filter(k => mine.has(k)).length,
  };
}

// "Perfect Days (2023)" for a film key, looked up in these people's diaries.
export function titlesOf(people: Person[]): (key: string) => string {
  const names = new Map(people.flatMap(p => p.films.map(f => [f.key, f.year ? `${f.title} (${f.year})` : f.title] as const)));
  return key => names.get(key) ?? key;
}

// ---------- words
export const stars = (r: number) => "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "");
export const films = (n: number) => `${n} film${n === 1 ? "" : "s"}`;
export const confidenceWords = (c: Compatibility) =>
  ({ none: "no shared ratings", low: "low confidence", medium: "medium confidence", high: "high confidence" })[c.confidence];

// The lines about named films, in order. One star apart isn't a fight, so a small gap says so.
export interface Row { label: string; keys: string[]; fight?: { me: number; them: number } }
export const FIGHT = 1.5;
export function rows(c: Compatibility): Row[] {
  const out: Row[] = [], f = c.biggestFight;
  if (c.lovedTogether.length) out.push({ label: "Both loved", keys: c.lovedTogether });
  if (c.hatedTogether.length) out.push({ label: "Both hated", keys: c.hatedTogether });
  if (f) out.push({ label: Math.abs(f.a - f.b) >= FIGHT ? "Biggest fight" : "Closest thing to a fight", keys: [f.key], fight: { me: f.a, them: f.b } });
  return out;
}

// What to say when the score is a shrug, or when there are no films to name.
export function remark(m: Match): string | null {
  const both = [m.me, m.friend], silent = both.find(p => !ratings(p).length), flat = both.find(p => new Set(ratings(p)).size === 1);
  if (silent) return `${silent.name} hasn't rated any films in this diary, so there is nothing to score.`;
  if (m.c.flat) return `${flat ? `${flat.name} gives every film the same stars` : "One of them rated these films exactly their own average"}, so we can't tell how alike they are.`;
  if (rows(m.c).length) return null;
  if (m.c.overlap) return "Same stars for every film both rated: none loved, none hated.";
  if (m.seenBoth) return "Some films in common, but none that both of them rated.";
  return "No films in common in their recent diaries yet.";
}

// ---------- the circles
// Sized by how many films each person logged; the more films they share, the closer they sit. The numbers sit in the
// middle of their own region, or just outside the circle when that region is too thin to hold them.
// x is measured from the centre of the drawing; R is the radius of the bigger circle.
export function venn(m: Pick<Match, "seenMe" | "seenThem" | "seenBoth">, R: number) {
  const size = (n: number) => Math.sqrt(Math.max(1, n));
  const k = R / Math.max(size(m.seenMe), size(m.seenThem));
  const rA = size(m.seenMe) * k, rB = size(m.seenThem) * k;
  const share = m.seenBoth / Math.max(1, Math.min(m.seenMe, m.seenThem));
  const d = Math.max(Math.abs(rA - rB) + R / 30, (rA + rB) * (1 - share * 0.85));
  const left = -(d + rA + rB) / 2, ax = left + rA, bx = ax + d, right = bx + rB;
  const room = R / 3; // what two digits need
  const lensL = bx - rB, lensR = ax + rA;
  return {
    a: { x: ax, r: rA }, b: { x: bx, r: rB },
    onlyMe: { n: m.seenMe - m.seenBoth, x: lensL - left >= room ? (left + lensL) / 2 : left - room / 2 },
    both: { n: m.seenBoth, x: (lensL + lensR) / 2 },
    onlyThem: { n: m.seenThem - m.seenBoth, x: right - lensR >= room ? (lensR + right) / 2 : right + room / 2 },
  };
}

// ---------- the group
export const scored = (matches: Match[]) => matches.filter(m => m.score != null);

// Everyone who is tied for first. Empty when nobody has a score.
export function leaders(matches: Match[]): Match[] {
  const best = Math.max(-1, ...scored(matches).map(m => m.score!));
  return scored(matches).filter(m => m.score === best);
}

// Best first, those without a score last. Two people with the same score have the same rank.
export const ranked = (matches: Match[]) => [...matches].sort((x, y) => (y.score ?? -1) - (x.score ?? -1));
export const rankOf = (m: Match, matches: Match[]) => 1 + scored(matches).filter(x => x.score! > m.score!).length;

// The friends who match each other best, leaving "me" out. Needs three shared ratings and a score above 50, or it isn't a match.
export function bestPair(friends: Person[]): Match | null {
  const pairs = friends.flatMap((a, i) => friends.slice(i + 1).map(b => compare(a, b)));
  return ranked(pairs.filter(p => p.c.overlap >= 3 && p.score! > 50))[0] ?? null;
}

export function mostShared(people: Person[]): { key: string; count: number }[] {
  const n = new Map<string, number>();
  for (const p of people) for (const k of seen(p)) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].filter(([, count]) => count >= 3).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([key, count]) => ({ key, count }));
}
