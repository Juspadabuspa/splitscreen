// The page. Its form compares you with friends: one Venn per friend, ranked, plus the best-matched pair in the group.
//   /match/<person>/<friend>…  a result somebody shares: shows it, and how to join in
//   /with/<person>             somebody's own link: compares you with them. It asks who you are once, then this browser knows
// The form is always about you, never about the people in a link.
// This file does the browser work (form, network, clipboard, focus). view.ts decides what is shown.
import { cleanUsername, parseRSS, validUsername } from "./lib/letterboxd";
import { inviteFrom, isOneOf, linkTo, personalLink, readFriends, readLink, readPersonalLink, samePerson, type Skipped } from "./lib/link";
import { compare, leaders, ranked, scored, titlesOf, type Match, type Person } from "./lib/match";
import { forget, outdated, recall, remember, remembers } from "./lib/you";
import { guessHtml, nextHtml, resultsHtml, skippedText } from "./view";
import { shareCard, sheet } from "./card";

const API = (import.meta.env.VITE_API as string | undefined) ?? ""; // same address as the page
const TIMEOUT = 15_000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const meBox = $<HTMLInputElement>("me"), friendsBox = $<HTMLTextAreaElement>("friends");
const warn = (text: string) => { $("notice").textContent = text; }; // above the form: what's wrong with this address
const say = (text: string) => { // under the form: how it's going with what you asked for
  $("status").textContent = text;
  if (text) $("status").scrollIntoView({ block: "nearest" });
};
const clear = () => {
  for (const id of ["guess", "results", "next", "fine"]) $(id).hidden = true;
  warn("");
  say("");
};

// ?u=me&f=a,b on the front page is how links to a result looked before 12 Dec 2026; they keep working.
const old = (name: string) => encodeURIComponent(new URLSearchParams(location.search).get(name) ?? "");
const address = location.pathname === "/" && old("u") ? linkTo(old("u"), [old("f")]) : location.pathname;
const link = readLink(address);
let owner = readPersonalLink(address);

interface Loaded extends Person { error?: string; gone?: boolean } // gone: trying again won't help

async function load(name: string): Promise<Loaded> {
  const fail = (error: string, gone = false) => ({ name, films: [], error, gone });
  try {
    const res = await fetch(`${API}/api/rss/${name.toLowerCase()}`, { signal: AbortSignal.timeout(TIMEOUT) });
    const upstream = res.headers.get("X-Upstream-Status");
    // Our Worker says how every failure came about. One without that is Cloudflare's own, and a 429 then means that the
    // free plan's requests for today are used up.
    if (!res.ok && !upstream) return fail(res.status === 429 ? "Splitscreen is full for today, try again tomorrow" : `Splitscreen itself has a problem [${res.status}], try again later`);
    if (res.status === 404) return fail("no public diary under that name", true);
    if (res.status === 429) return fail("too many new diaries at once, try again in a minute");
    if (!res.ok) return fail(`Letterboxd didn't answer [${upstream}], try again in a minute`);
    const films = parseRSS(await res.text(), false);
    return films.length ? { name, films } : fail("no films in that diary yet", true);
  } catch (e) {
    return fail(e instanceof DOMException && e.name === "TimeoutError" ? "took too long to answer" : "couldn't read that diary");
  }
}

// Puts the reader, the keyboard and the screen reader at the start of what just appeared. Where there's no form the screen
// starts one line higher, at "You're demo_ben. Not you? Change": on somebody else's phone that name may not be yours.
function show(box: HTMLElement, html: string) {
  box.innerHTML = html;
  box.hidden = false;
  box.focus({ preventScroll: true });
  ($("form").hidden && !$("who").hidden ? $("who") : box).scrollIntoView({ block: "start" });
}

// Says on the button how it went. Its aria-label goes: a screen reader would keep reading that instead.
function tell(btn: HTMLButtonElement, text: string) {
  btn.textContent = text;
  btn.removeAttribute("aria-label");
}

// Every link has a button: one per result, one for a whole group (the address of this page), and your own. Your own opens
// the share sheet on a phone, the others go to the clipboard.
async function copy(e: Event) {
  const btn = (e.target as Element).closest<HTMLButtonElement>("button.copy");
  if (!btn) return;
  const url = new URL(btn.dataset.link ?? location.href, location.origin).href, { text } = btn.dataset;
  if (text && (await sheet({ text, url }))) return;
  try {
    await navigator.clipboard.writeText(url);
    tell(btn, "Copied");
  } catch { // refused, or an old browser: show the link so it can be copied by hand
    const box = Object.assign(document.createElement("input"), { value: url, readOnly: true, className: "link" });
    box.setAttribute("aria-label", "The link");
    btn.replaceWith(box);
    box.select();
  }
}
$("results").addEventListener("click", copy);
$("next").addEventListener("click", copy);

function next(people: string[]) {
  $("next").innerHTML = nextHtml(people, recall(), location.host);
  $("next").hidden = false;
}

function render(me: Person, matches: Match[], skipped: Skipped[], guess: string | null) {
  const out = $("results"), everyone = [me, ...matches.map(m => m.friend)], you = recall();
  show(out, resultsHtml(me, matches, skipped, guess));
  next(everyone.map(p => p.name));
  $("fine").hidden = !matches.length;
  const first = leaders(matches), title = titlesOf(everyone);
  const wrong = guess && !first.some(m => m.friend.name === guess) ? guess : null;

  out.onclick = async e => {
    const btn = (e.target as Element).closest<HTMLButtonElement>("button.save"), m = matches.find(x => x.friend.name === btn?.dataset.friend);
    if (!btn || !m) return;
    // The image already shows this match. If it's yours, the link that goes with it is your own: it gives the reader theirs.
    const to = isOneOf(you, [me.name, m.friend.name]) ? personalLink(you) : linkTo(me.name, [m.friend.name]);
    try {
      const did = await shareCard(m, title, first.includes(m) ? wrong : null, to);
      if (did !== "cancelled") tell(btn, did === "shared" ? "Shared" : "Saved. Post it with \"QT with yours\"");
    } catch {
      tell(btn, "Couldn't make the image");
    }
  };
}

function askGuess(me: string, names: string[]): Promise<string | null> {
  const box = $("guess");
  show(box, guessHtml(me, names));
  return new Promise(resolve => {
    box.onclick = e => {
      const n = (e.target as HTMLElement).dataset.n;
      if (n === undefined) return;
      box.hidden = true;
      resolve(n || null);
    };
  });
}

// "You're demo_ben. Not you? Change", and no button for a link of your own when that link is already on the page.
function greet() {
  const you = recall();
  $("you").textContent = you ?? "";
  $("who").hidden = !you;
  $("alone").hidden = !!you || !!owner;
}

// The form. On somebody's own link it only asks who you are.
function ask() {
  $("ask").textContent = owner ? inviteFrom(owner).title : "";
  $("ask").hidden = !owner;
  $("others").hidden = !!owner;
  $("form").hidden = false;
  greet();
}

// The ordinary page: the whole form and, when this browser knows you, your own link.
function front() {
  owner = null;
  ask();
  const you = recall();
  if (you) next([you]);
}

let latest = 0; // only the newest run may draw: a slow earlier one must not overwrite it

// Tells a new visitor right away when somebody's own link can't work, not after they've typed their name. The browser
// keeps what it read, so the comparison itself doesn't ask for this diary again.
async function check() {
  const turn = ++latest, theirs = await load(owner!);
  if (turn === latest && theirs.error) refuse(theirs);
}

function refuse(theirs: Loaded) {
  clear();
  if (theirs.gone) {
    front();
    warn(`This link can't compare you with ${theirs.name}: ${theirs.error}. You can still compare with somebody else.`);
  } else {
    ask();
    say(`${theirs.name}: ${theirs.error}.`);
  }
}

// Reads the diaries and shows the result. Without friends you get your own link instead.
// yours: "me" is the visitor, and not somebody whose result was shared. Only then is the name remembered.
async function run(me: string, names: string[], skipped: Skipped[], yours: boolean) {
  const turn = ++latest;
  clear();
  if (yours) meBox.value = me;
  if (!owner && names.length) history.replaceState(null, "", linkTo(me, names));
  say(names.length ? `Reading ${names.length + 1} diaries…` : "Reading your diary…");
  const [mine, ...friends] = await Promise.all([me, ...names].map(load));
  if (turn !== latest) return;
  if (yours && !mine!.error) remember(me); // now that we know it isn't a typo
  if (mine!.gone && isOneOf(recall(), [me])) forget(); // and for as long as there's a diary under it
  greet();

  const theirs = owner ? friends[0] : undefined; // the person whose link you opened, unless that's you
  if (theirs?.gone) return refuse(theirs); // before anything about your own diary: nobody can use this link
  if (mine!.error) {
    const why = `${me}: ${mine!.error}.`;
    clear();
    if (theirs) ask(); else front();
    if (yours) say(why); else warn(`This result can't be shown. ${why}`);
    return;
  }
  if (theirs?.error) return refuse(theirs);

  if (owner) $("form").hidden = true; // its address stays as it is, so your name doesn't end up in there
  if (!names.length) {
    if (!owner) history.replaceState(null, "", personalLink(me));
    say("");
    return show($("next"), nextHtml([me], me, location.host));
  }

  const left = [...skipped, ...friends.flatMap(f => (f.error ? { name: f.name, why: f.error } : []))];
  const matches = friends.filter(f => !f.error).map(f => compare(mine!, f));
  say(matches.length ? "" : "None of those friends have a public diary we could read.");
  const options = scored(matches).map(m => m.friend.name).sort(); // by name: the link has the best match first
  const guess = options.length >= 2 ? await askGuess(me, options) : null;
  if (turn !== latest) return;
  const order = ranked(matches).map(m => m.friend.name);
  if (!owner) history.replaceState(null, "", linkTo(me, [...order, ...names.filter(n => !order.includes(n))]));
  render(mine!, matches, left, guess);
}

$("form").addEventListener("submit", e => {
  e.preventDefault();
  const me = cleanUsername(meBox.value), own = (e as SubmitEvent).submitter?.id === "own";
  const { names, skipped } = readFriends(own ? "" : owner ?? friendsBox.value, me);
  if (!validUsername(me)) {
    say("Your username doesn't look right: letters, numbers and _ only.");
    meBox.focus();
  } else if (!names.length && !own && !owner) {
    say(skipped.length ? `Nobody to compare yet. Skipped: ${skippedText(skipped)}.` : "Add at least one friend's username, or get your own link instead.");
    friendsBox.focus();
  } else void run(me, names, skipped, true);
});

$("change").addEventListener("click", () => {
  latest++; // whatever is still being read was for the old name
  forget();
  clear();
  meBox.value = "";
  if (owner) { ask(); void check(); } else {
    history.replaceState(null, "", "/"); // the old name could be in there
    front();
  }
  meBox.focus();
});

// With the Back button a browser can show a page just as you left it, also when the name on it has been forgotten since.
addEventListener("pageshow", e => { if (e.persisted && outdated()) location.reload(); });

const you = recall();
if (!remembers) $("kept").textContent = "This browser doesn't remember things for sites, so you'll type your name each time.";
meBox.value = you ?? "";
greet();
if (link) {
  const yours = isOneOf(you, [link.me]);
  if (yours) { friendsBox.value = link.names.join(" "); ask(); } // your own comparison: here's the form, to change it
  void run(link.me, link.names, link.skipped, yours);
} else if (owner && you) {
  void run(you, samePerson(you, owner) ? [] : [owner], [], true);
} else if (owner) {
  ask();
  meBox.focus({ preventScroll: true });
  void check();
} else {
  front();
  if (address !== "/") warn("There's nothing at that address. Type two names to compare them.");
}
