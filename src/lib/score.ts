// The compatibility score. tests/score.test.ts says what "right" means.
//
// The research behind each step (full citations in the plan / README):
//  - centre each person on their own mean rating, so a harsh rater and a generous one can still match
//    (Koren, Bell & Volinsky 2009)
//  - shrink towards 50 when the overlap is small; 50 means "no information" (Herlocker et al. 1999, 2002:
//    significance weighting; SHRINK_AT below is our own constant, tested, not theirs)
//  - a shared rare film says more than a shared blockbuster (popularity bias: Abdollahpouri et al. 2019)
//  - shared dislikes count, and get named (Bosson et al. 2006)
//  - every number is explained by named films (Zhang & Chen 2018)

export interface Rated {
  key: string;             // keyOf(title, year)
  rating: number | null;   // 0.5–5; null = watched but unrated
  liked?: boolean;
  popularity?: number;     // TMDB popularity; higher = more mainstream. Missing = treat as average.
}

export type Confidence = "none" | "low" | "medium" | "high";

export interface Compatibility {
  score: number | null;     // 0–100; 50 = no signal; null only when nothing is shared at all
  confidence: Confidence;   // from the number of films you've both rated
  overlap: number;          // films both have rated
  lovedTogether: string[];  // keys both rated ≥ 4 (or liked)
  hatedTogether: string[];  // keys both rated ≤ 2
  biggestFight: { key: string; a: number; b: number } | null; // the largest rating gap on a shared film
}

const SHRINK_AT = 10;          // full trust from 10 shared rated films; fewer → pulled towards 50
const DEFAULT_POPULARITY = 50; // a film with no TMDB popularity counts as average

// One rated entry per film. A diary can log the same film twice (rewatches); the feed is newest first, so the
// first rated entry wins.
function ratedByKey(list: Rated[]): Map<string, Rated> {
  const m = new Map<string, Rated>();
  for (const f of list) if (f.rating != null && !m.has(f.key)) m.set(f.key, f);
  return m;
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

// Rare films weigh more. log keeps a 400-popularity blockbuster from counting as nothing; +2 keeps log above 0.
const weight = (popularity: number) => 1 / Math.log(2 + Math.max(0, popularity));

export function compatibility(a: Rated[], b: Rated[]): Compatibility {
  const A = ratedByKey(a), B = ratedByKey(b);
  const pairs = [...A.values()].filter(f => B.has(f.key)).map(f => {
    const g = B.get(f.key)!;
    return { key: f.key, x: f.rating!, y: g.rating!, likedA: !!f.liked, likedB: !!g.liked,
             popularity: f.popularity ?? g.popularity ?? DEFAULT_POPULARITY };
  });
  const overlap = pairs.length;
  if (overlap === 0) {
    return { score: null, confidence: "none", overlap, lovedTogether: [], hatedTogether: [], biggestFight: null };
  }

  // Centre on each person's mean over everything they rated, not just the shared films.
  const meanA = mean([...A.values()].map(f => f.rating!));
  const meanB = mean([...B.values()].map(f => f.rating!));

  // Popularity-weighted Pearson on the centred ratings.
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of pairs) {
    const w = weight(p.popularity), dx = p.x - meanA, dy = p.y - meanB;
    sxy += w * dx * dy; sxx += w * dx * dx; syy += w * dy * dy;
  }
  const denom = Math.sqrt(sxx * syy);
  const r = denom === 0 ? 0 : Math.max(-1, Math.min(1, sxy / denom)); // a flat rater gives no signal, not NaN

  const shrunk = r * Math.min(overlap, SHRINK_AT) / SHRINK_AT;
  const score = Math.round(50 + 50 * shrunk);
  const confidence: Confidence = overlap < 5 ? "low" : overlap < 15 ? "medium" : "high";

  const lovedTogether = pairs.filter(p => (p.x >= 4 || p.likedA) && (p.y >= 4 || p.likedB)).map(p => p.key);
  const hatedTogether = pairs.filter(p => p.x <= 2 && p.y <= 2).map(p => p.key);
  let biggestFight: Compatibility["biggestFight"] = null;
  for (const p of pairs) {
    const gap = Math.abs(p.x - p.y);
    if (gap > 0 && (!biggestFight || gap > Math.abs(biggestFight.a - biggestFight.b))) biggestFight = { key: p.key, a: p.x, b: p.y };
  }

  return { score, confidence, overlap, lovedTogether, hatedTogether, biggestFight };
}
