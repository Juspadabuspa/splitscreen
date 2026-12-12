// The two kinds of link people share: to a result, and to yourself. Their addresses, who is in them, and the words and
// picture X, WhatsApp and Discord show for them.
import { cleanUsername, validUsername } from "./letterboxd";
import { films, remark, titlesOf, type Match, FIGHT } from "./match";

// /match/<person>/<friend>/<friend>… The first friend is the one in the preview.
export const linkTo = (me: string, friends: string[]): string => ["/match", me, ...friends].join("/");

// null when it isn't such a link, or has no two names in it that could be usernames.
export function readLink(path: string): { me: string; names: string[]; skipped: Skipped[] } | null {
  const [kind, who = "", ...friends] = parts(path), me = cleanUsername(who), found = readFriends(friends.join(" "), me);
  return kind?.toLowerCase() === "match" && validUsername(me) && found.names.length ? { me, ...found } : null;
}

// /with/<person>: that person's own link. Whoever opens it is compared with them.
export const personalLink = (name: string): string => `/with/${name}`;

export function readPersonalLink(path: string): string | null {
  const [kind, who = "", ...rest] = parts(path), name = cleanUsername(who);
  return kind?.toLowerCase() === "with" && validUsername(name) && !rest.some(Boolean) ? name : null;
}

function parts(path: string): string[] {
  try {
    return path.split("/").slice(1).map(decodeURIComponent);
  } catch { // a stray %
    return [];
  }
}

export const samePerson = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const isOneOf = (you: string | null, people: string[]): you is string => you !== null && people.some(p => samePerson(p, you));

export const MAX_FRIENDS = 8;
export interface Skipped { name: string; why: string }

// Splits what was typed, or what a link holds, into names we can ask for and names we can't, with the reason. Nothing is
// dropped silently. The page and the preview both use this, so they always mean the same people.
export function readFriends(text: string, me: string): { names: string[]; skipped: Skipped[] } {
  const names: string[] = [], skipped: Skipped[] = [];
  for (const word of text.split(/[\s,;]+/).filter(Boolean)) {
    const name = cleanUsername(word);
    if (!validUsername(name)) skipped.push({ name: word.length > 40 ? `${word.slice(0, 40)}…` : word, why: "not a username: letters, numbers and _ only" });
    else if (samePerson(name, me)) skipped.push({ name, why: "that's the person being compared" });
    else if (isOneOf(name, names)) continue;
    else if (names.length >= MAX_FRIENDS) skipped.push({ name, why: `only ${MAX_FRIENDS} friends at a time` });
    else names.push(name);
  }
  return { names, skipped };
}

export interface Preview {
  title: string;       // names and score
  headline: string;    // names and one film. X shows only a line of text over the picture, and the picture has the score
  description: string; // the film again, and how much the score rests on
  picture: string;     // one of the ready-made ones in public/score, so a link can never put words on a picture
  alt: string;
}

// A personal link doesn't know who will open it, so it asks.
export function inviteFrom(name: string): Preview {
  const title = `How alike is your film taste to ${name}'s?`;
  return {
    title, headline: title,
    description: "Type your Letterboxd username and see: the films you both loved, the ones you both hated, and your biggest fight.",
    picture: "/score/invite.png",
    alt: "Two overlapping circles with a question mark: what is your film taste match?",
  };
}

const short = (text: string, max = 60) => { const c = [...text]; return c.length > max ? `${c.slice(0, max - 1).join("").trimEnd()}…` : text; };

export function previewOf(m: Match): Preview {
  const { c, score } = m, both = `${m.me.name} × ${m.friend.name}`;
  if (score == null) {
    const title = `${both}: no score yet`;
    return { title, headline: title, description: remark(m) ?? "", picture: "/score/none.png", alt: "Film taste match: not known yet." };
  }

  // One film. A good match leads with what they share, a poor one with what they disagree on.
  const name = titlesOf([m.me, m.friend]), f = c.biggestFight, [loved] = c.lovedTogether, [hated] = c.hatedTogether;
  const share = loved ? `both loved ${short(name(loved))}` : hated ? `both hated ${short(name(hated))}` : "";
  const fight = f && Math.abs(f.a - f.b) >= FIGHT ? `fought over ${short(name(f.key))}` : "";
  const film = (score >= 50 && share) || fight || share;
  const stars = film && film === fight ? `: ${m.me.name} gave it ${f!.a}, ${m.friend.name} gave it ${f!.b}` : "";

  const title = `${both}: ${score}% film taste match`;
  return {
    title,
    headline: film ? `${both} ${film}` : title,
    description: `${film ? `${film[0]!.toUpperCase()}${film.slice(1)}${stars}. ` : ""}${c.confidence === "low" ? `Only ${films(c.overlap)} rated by both, so it's a hint.` : `${films(c.overlap)} rated by both.`}`,
    picture: `/score/${score}.png`,
    alt: `Film taste match: ${score}%.`,
  };
}
