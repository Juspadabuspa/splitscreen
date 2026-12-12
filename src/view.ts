// Everything the page shows, as HTML text. Nothing here touches the browser, so the tests can read what a visitor sees.
// Names and film titles come from strangers' feeds and from the address bar: every one of them goes through esc().
import { isOneOf, linkTo, personalLink, type Skipped } from "./lib/link";
import { bestPair, confidenceWords, films, leaders, mostShared, ranked, rankOf, remark, rows, stars, titlesOf, venn, type Match, type Person } from "./lib/match";

export const esc = (s: string) => s.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

// "★★★★½" is read out as "black star black star…", so the number goes in a label.
const starsHtml = (r: number) => `<span role="img" aria-label="${r} star${r === 1 ? "" : "s"}">${stars(r)}</span>`;

function vennHtml(m: Match): string {
  const v = venn(m, 60), cx = 130, cy = 70;
  const label = `${m.me.name} logged ${films(m.seenMe)}, ${m.friend.name} logged ${films(m.seenThem)}, ${m.seenBoth} of them the same`;
  return `<svg viewBox="0 0 260 140" class="venn" role="img" aria-label="${esc(label)}">
    <circle cx="${cx + v.a.x}" cy="${cy}" r="${v.a.r}" class="ca"/>
    <circle cx="${cx + v.b.x}" cy="${cy}" r="${v.b.r}" class="cb"/>
    <text x="${cx + v.both.x}" y="${cy + 5}" class="mid">${v.both.n}</text>
    <text x="${cx + v.onlyMe.x}" y="${cy + 4}" class="side">${v.onlyMe.n}</text>
    <text x="${cx + v.onlyThem.x}" y="${cy + 4}" class="side">${v.onlyThem.n}</text>
  </svg>`;
}

function cardHtml(m: Match, rank: number, alone: boolean, title: (key: string) => string): string {
  const { c, score } = m, me = esc(m.me.name), them = esc(m.friend.name);
  const lines = rows(c).map(r => {
    const what = r.keys.slice(0, 4).map(k => esc(title(k))).join(", ");
    return `<li><b>${r.label}</b> ${what}${r.fight ? `: ${me} ${starsHtml(r.fight.me)}, ${them} ${starsHtml(r.fight.them)}` : ""}</li>`;
  });
  const note = remark(m);
  if (note) lines.push(`<li>${esc(note)}</li>`);
  return `<article class="card">
    <h2>${alone || score == null ? "" : `<span class="rank">#${rank}</span> `}${me} <span class="x">×</span> <a href="https://letterboxd.com/${them}/" target="_blank" rel="noopener">${them}</a></h2>
    <div class="duel">${vennHtml(m)}${score == null ? "" : `<p class="score" data-conf="${c.confidence}">${score}<small>%</small></p>`}</div>
    <p class="meta">${films(m.seenBoth)} in both diaries · ${c.overlap} rated by both${score == null ? "" : ` · ${confidenceWords(c)}`}</p>
    <ul>${lines.join("")}</ul>
    <p class="acts">${score == null ? "" : `<button type="button" class="save" data-friend="${them}" aria-label="Save share image, ${me} × ${them}">Save share image</button>`}<button type="button" class="copy" data-link="${esc(linkTo(m.me.name, [m.friend.name]))}" aria-label="Copy link, ${me} × ${them}">Copy link</button></p>
  </article>`;
}

const and = (names: string[]) => names.map(n => `<b>${esc(n)}</b>`).join(" and ");

function revealHtml(guess: string, first: string[]): string {
  if (!first.includes(guess)) return `You guessed ${and([guess])}. ${first.length > 1 ? `It's a tie: ${and(first)}` : `It's ${and(first)}`}.`;
  return `You guessed ${and([guess])}. You were right${first.length > 1 ? `, tied with ${and(first.filter(n => n !== guess))}` : ""}.`;
}

function groupHtml(me: Person, friends: Person[], title: (key: string) => string): string {
  if (friends.length < 2) return "";
  const everyone = [me, ...friends], pair = bestPair(friends), same = mostShared(everyone);
  if (!pair && !same.length) return "";
  return `<article class="card group"><h2>The group</h2>
    ${pair ? `<p>Best match without ${esc(me.name)}: <b>${esc(pair.me.name)}</b> × <b>${esc(pair.friend.name)}</b> at ${pair.score}%.</p>` : ""}
    ${same.length ? `<p>Most-shared recent films: ${same.map(f => `${esc(title(f.key))} <span class="n">${f.count}/${everyone.length}</span>`).join(", ")}</p>` : ""}
  </article>`;
}

// What to do next: share your own link or, when you aren't in this result, find out where you fit in.
export function nextHtml(people: string[], you: string | null, host: string): string {
  const more = `<a class="more" href="/">Compare with other friends</a>`;
  if (!isOneOf(you, people)) return `<h2>How alike are you and…</h2>
    <p class="choices">${people.map(p => `<a href="${esc(personalLink(p))}">${esc(p)}</a>`).join("")}</p>
    <p>${more}</p>`;
  const link = esc(personalLink(you));
  return `<h2>Your own link</h2>
    <p>Whoever opens it sees how alike the two of you are. They only type their own name.</p>
    <p><a href="${link}">${esc(host)}${link}</a></p>
    <p class="acts"><button type="button" class="copy" data-link="${link}" data-text="How alike is your film taste to mine?">Share my link</button>${more}</p>`;
}

export const guessHtml = (me: string, names: string[]) =>
  `<h2>Before you look: who's the closest match for ${esc(me)}?</h2>
  <div class="choices">${names.map(n => `<button type="button" data-n="${esc(n)}">${esc(n)}</button>`).join("")}<button type="button" class="skip" data-n="">Skip</button></div>`;

// At most eight, so a link stuffed with junk names can't fill the page with its own words.
export const skippedText = (skipped: Skipped[]) =>
  skipped.slice(0, 8).map(s => `${s.name} (${s.why})`).join("; ") + (skipped.length > 8 ? `; and ${skipped.length - 8} more` : "");

export function resultsHtml(me: Person, matches: Match[], skipped: Skipped[], guess: string | null): string {
  const friends = matches.map(m => m.friend), title = titlesOf([me, ...friends]);
  const first = leaders(matches).map(m => m.friend.name);
  return [
    guess && first.length ? `<p class="reveal">${revealHtml(guess, first)}</p>` : "",
    ...ranked(matches).map(m => cardHtml(m, rankOf(m, matches), matches.length === 1, title)),
    groupHtml(me, friends, title),
    matches.length > 1 ? `<p class="acts"><button type="button" class="copy">Copy link to all of this</button></p>` : "",
    skipped.length ? `<p class="warn">Skipped: ${esc(skippedText(skipped))}.</p>` : "",
  ].join("");
}
