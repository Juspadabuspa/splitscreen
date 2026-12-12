// The page: your username + friends' usernames → one Venn per friend, ranked, plus the best-matched pair in the group.
// This file does the browser work (form, network, clipboard, focus). view.ts decides what is shown.
import { cleanUsername, parseRSS, validUsername } from "./lib/letterboxd";
import { compare, leaders, titlesOf, type Match, type Person } from "./lib/match";
import { guessHtml, resultsHtml, skippedText, type Skipped } from "./view";
import { shareCard } from "./card";

const API = (import.meta.env.VITE_API as string | undefined) ?? ""; // same address as the page
const MAX_FRIENDS = 8;
const TIMEOUT = 15_000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function load(name: string): Promise<Person & { error?: string }> {
  const fail = (error: string) => ({ name, films: [], error });
  try {
    const res = await fetch(`${API}/api/rss/${name.toLowerCase()}`, { signal: AbortSignal.timeout(TIMEOUT) });
    if (res.status === 404) return fail("no public diary under that name");
    if (!res.ok) return fail(`Letterboxd didn't answer [${res.headers.get("X-Upstream-Status") ?? res.status}], try again in a minute`);
    const films = parseRSS(await res.text());
    return films.length ? { name, films } : fail("no films in that diary yet");
  } catch (e) {
    return fail(e instanceof DOMException && e.name === "TimeoutError" ? "took too long to answer" : "couldn't read that diary");
  }
}

// Splits what was typed into names we can ask for and names we can't, with the reason. Nothing is dropped silently.
function parseFriends(text: string, me: string): { names: string[]; skipped: Skipped[] } {
  const names: string[] = [], skipped: Skipped[] = [];
  for (const word of text.split(/[\s,;]+/).filter(Boolean)) {
    const name = cleanUsername(word);
    if (!validUsername(name)) skipped.push({ name: word.length > 40 ? `${word.slice(0, 40)}…` : word, why: "not a username: letters, numbers and _ only" });
    else if (same(name, me)) skipped.push({ name, why: "that's the person being compared" });
    else if (names.some(n => same(n, name))) continue;
    else if (names.length >= MAX_FRIENDS) skipped.push({ name, why: `only ${MAX_FRIENDS} friends at a time` });
    else names.push(name);
  }
  return { names, skipped };
}

// Puts the reader, the keyboard and the screen reader at the start of what just appeared.
function show(box: HTMLElement, html: string) {
  box.innerHTML = html;
  box.hidden = false;
  box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "start" });
}

function render(me: Person, matches: Match[], skipped: Skipped[], guess: string | null) {
  const out = $("results");
  show(out, resultsHtml(me, matches, skipped, guess));
  const first = leaders(matches), title = titlesOf([me, ...matches.map(m => m.friend)]);
  const wrong = guess && !first.some(m => m.friend.name === guess) ? guess : null;

  out.querySelector<HTMLButtonElement>("#share")?.addEventListener("click", async e => {
    const btn = e.currentTarget as HTMLButtonElement;
    try {
      await navigator.clipboard.writeText(location.href);
      btn.textContent = "Copied";
    } catch { // refused, or an old browser: show the link so it can be copied by hand
      const box = Object.assign(document.createElement("input"), { value: location.href, readOnly: true, className: "link" });
      box.setAttribute("aria-label", "Link to this comparison");
      btn.replaceWith(box);
      box.select();
    }
  });

  out.querySelectorAll<HTMLButtonElement>("button.save").forEach(btn => btn.addEventListener("click", async () => {
    const m = matches.find(x => x.friend.name === btn.dataset.friend)!;
    try {
      const did = await shareCard(m, title, first.includes(m) ? wrong : null);
      if (did !== "cancelled") btn.textContent = did === "shared" ? "Shared" : "Saved. Post it with \"QT with yours\"";
    } catch {
      btn.textContent = "Couldn't make the image";
    }
  }));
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

let latest = 0; // only the newest run may draw: a slow earlier one must not overwrite it

async function run(meText: string, friendsText: string) {
  const turn = ++latest, status = $("status"), say = (text: string) => { status.textContent = text; };
  $("results").hidden = true;
  $("guess").hidden = true;
  const me = cleanUsername(meText), { names, skipped } = parseFriends(friendsText, me);
  if (!validUsername(me)) { say("Your username doesn't look right: letters, numbers and _ only."); $("me").focus(); return; }
  if (!names.length) { say(skipped.length ? `Nobody to compare yet. Skipped: ${skippedText(skipped)}.` : "Add at least one friend's username."); $("friends").focus(); return; }

  $<HTMLInputElement>("me").value = me;
  history.replaceState(null, "", `?u=${me}&f=${names.join(",")}`);
  say(`Reading ${names.length + 1} diaries…`);
  const [mine, ...friends] = await Promise.all([me, ...names].map(load));
  if (turn !== latest) return;
  if (mine!.error) { say(`${me}: ${mine!.error}.`); return; }

  for (const f of friends) if (f.error) skipped.push({ name: f.name, why: f.error });
  const matches = friends.filter(f => !f.error).map(f => compare(mine!, f));
  say(matches.length ? "" : "None of those friends have a public diary we could read.");
  const scored = matches.filter(m => m.c.score != null);
  const guess = scored.length >= 2 ? await askGuess(me, scored.map(m => m.friend.name)) : null;
  if (turn !== latest) return;
  render(mine!, matches, skipped, guess);
}

$("form").addEventListener("submit", e => {
  e.preventDefault();
  void run($<HTMLInputElement>("me").value, $<HTMLTextAreaElement>("friends").value);
});

// Shared links: ?u=me&f=a,b,c fills the form and runs it.
const q = new URLSearchParams(location.search);
if (q.get("u")) {
  $<HTMLInputElement>("me").value = q.get("u")!;
  $<HTMLTextAreaElement>("friends").value = (q.get("f") ?? "").split(",").join(" ");
  void run(q.get("u")!, q.get("f") ?? "");
}
