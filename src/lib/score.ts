// The compatibility score. JASPER WRITES THIS ONE (the plan's stretch): about 40 lines.
// tests/score.test.ts says what "right" means. Run `npm test` until it's green; don't edit the tests to pass.
//
// The research behind each test (full citations in the plan / README):
//  - centre each person on their own mean rating, so a harsh rater and a generous one can still match
//    (Koren, Bell & Volinsky 2009)
//  - shrink towards 50 when the overlap is small; 50 means "no information" (Herlocker et al. 1999, 2002:
//    significance weighting; pick and test your own constant)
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

export function compatibility(_a: Rated[], _b: Rated[]): Compatibility {
  throw new Error("Jasper: write me. See the comment at the top and tests/score.test.ts.");
}
