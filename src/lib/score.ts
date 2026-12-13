// The compatibility score. tests/score.test.ts says what "right" means; tests/score.trust.test.ts measures how often it
// ranks made-up people wrongly (npm run trust prints the table).
//
// The research behind each step (full citations in the plan / README):
//  - centre each person on their own mean rating, so a harsh rater and a generous one can still match
//    (Koren, Bell & Volinsky 2009)
//  - 50 is what two strangers get. They agree a bit too, because good films please most people (STRANGERS below)
//  - shrink towards 50 when the overlap is small, because a few films can mislead (Herlocker et al. 1999, 2002:
//    significance weighting; SHRINK_AT below is our own constant, tested, not theirs)
//  - a shared rare film says more than a shared blockbuster (popularity bias: Abdollahpouri et al. 2019)
//  - shared dislikes count, and get named (Bosson et al. 2006)
//  - every number is explained by named films (Zhang & Chen 2018)

export interface Rated {
  key: string;             // the same for both people when it's the same film
  rating: number | null;   // 0.5–5; null = watched but unrated
  liked?: boolean;
  popularity?: number;     // TMDB popularity; higher = more mainstream. Missing = treat as average.
}

export type Confidence = "none" | "low" | "medium" | "high";

export interface Compatibility {
  score: number | null;     // 0–100; 50 = like two strangers, or no signal; null only when nothing is shared at all
  confidence: Confidence;   // from the number of films you've both rated; low when one of you gives them all the same stars
  overlap: number;          // films both have rated
  flat: boolean;            // one of you gave every shared film your usual stars, so there is no signal and the score is 50
  lovedTogether: string[];  // keys both rated ≥ 4, the most loved first. A heart isn't enough: people heart 3-star films
  hatedTogether: string[];  // keys both rated ≤ 2 without a heart, the most hated first
  biggestFight: { key: string; a: number; b: number } | null; // the largest rating gap on a film you didn't both love or hate
}

const SHRINK_AT = 10;          // full trust from 10 shared rated films; fewer → pulled towards 50
// How alike two strangers' ratings are (a correlation; 1 = identical). Our estimate from made-up raters, not a measured
// number: replace it when there are enough real pairs. With 0 here, as it used to be, strangers average 60 and a close
// friend with 3 shared films loses to a stranger with 10 more often than not.
const STRANGERS = 0.2;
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
    return { score: null, confidence: "none", overlap, flat: false, lovedTogether: [], hatedTogether: [], biggestFight: null };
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
  const flat = denom < 1e-9; // a flat rater gives no signal, not NaN
  const r = flat ? STRANGERS : Math.max(-1, Math.min(1, sxy / denom));

  const trust = Math.min(overlap, SHRINK_AT) / SHRINK_AT;
  const beyond = r >= STRANGERS ? (r - STRANGERS) / (1 - STRANGERS) : (r - STRANGERS) / (1 + STRANGERS); // -1 to 1
  const score = Math.round(50 + 50 * trust * beyond);
  const confidence: Confidence = flat || overlap < 5 ? "low" : overlap < 15 ? "medium" : "high";

  const hearts = (p: typeof pairs[number]) => Number(p.likedA) + Number(p.likedB);
  const loved = pairs.filter(p => p.x >= 4 && p.y >= 4).sort((p, q) => q.x + q.y - p.x - p.y || hearts(q) - hearts(p));
  const hated = pairs.filter(p => p.x <= 2 && p.y <= 2 && !hearts(p)).sort((p, q) => p.x + p.y - q.x - q.y);
  const gap = (p: typeof pairs[number]) => Math.abs(p.x - p.y);
  const fight = pairs.filter(p => gap(p) > 0 && !loved.includes(p) && !hated.includes(p)).sort((p, q) => gap(q) - gap(p))[0];

  return {
    score, confidence, overlap, flat,
    lovedTogether: loved.map(p => p.key), hatedTogether: hated.map(p => p.key),
    biggestFight: fight ? { key: fight.key, a: fight.x, b: fight.y } : null,
  };
}
