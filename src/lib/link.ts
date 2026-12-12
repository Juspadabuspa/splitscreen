// A link to a result: its address, and the words and picture X, WhatsApp and Discord show for it.
import { films, remark, titlesOf, type Match, FIGHT } from "./match";

// /match/<person>/<friend>/<friend>… The first friend is the one in the preview.
export const linkTo = (me: string, friends: string[]): string => ["/match", me, ...friends].join("/");

export function readLink(path: string): { me: string; friends: string[] } | null {
  try {
    const [, kind, me, ...friends] = path.split("/").map(decodeURIComponent);
    return kind === "match" && me && friends[0] ? { me, friends: friends.filter(Boolean) } : null;
  } catch { // a stray %
    return null;
  }
}

export interface Preview {
  title: string;       // names and score
  headline: string;    // names and one film. X shows only a line of text over the picture, and the picture has the score
  description: string; // the film again, and how much the score rests on
  picture: string;     // one of the ready-made ones in public/score, so a link can never put words on a picture
  alt: string;
}

const short = (text: string, max = 60) => { const c = [...text]; return c.length > max ? `${c.slice(0, max - 1).join("").trimEnd()}…` : text; };

export function previewOf(m: Match): Preview {
  const { c } = m, both = `${m.me.name} × ${m.friend.name}`;
  if (c.score == null || c.flat) {
    const title = `${both}: no score yet`;
    return { title, headline: title, description: remark(m) ?? "", picture: "/score/none.png", alt: "Film taste match: not known yet." };
  }

  // One film. A good match leads with what they share, a poor one with what they disagree on.
  const name = titlesOf([m.me, m.friend]), f = c.biggestFight, [loved] = c.lovedTogether, [hated] = c.hatedTogether;
  const share = loved ? `both loved ${short(name(loved))}` : hated ? `both hated ${short(name(hated))}` : "";
  const fight = f && Math.abs(f.a - f.b) >= FIGHT ? `fought over ${short(name(f.key))}` : "";
  const film = (c.score >= 50 && share) || fight || share;
  const stars = film && film === fight ? `: ${m.me.name} gave it ${f!.a}, ${m.friend.name} gave it ${f!.b}` : "";

  const title = `${both}: ${c.score}% film taste match`;
  return {
    title,
    headline: film ? `${both} ${film}` : title,
    description: `${film ? `${film[0]!.toUpperCase()}${film.slice(1)}${stars}. ` : ""}${c.confidence === "low" ? `Only ${films(c.overlap)} rated by both, so it's a hint.` : `${films(c.overlap)} rated by both.`}`,
    picture: `/score/${c.score}.png`,
    alt: `Film taste match: ${c.score}%.`,
  };
}
