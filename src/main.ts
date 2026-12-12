// The page: your username + friends' usernames → one Venn per friend, ranked, plus the best-matched pair in the group.
// This file does the browser work (form, network, clipboard, focus). view.ts decides what is shown.
import { cleanUsername, parseRSS, validUsername } from "./lib/letterboxd";
import { linkTo, readFriends, readLink, type Skipped } from "./lib/link";
import { compare, leaders, ranked, scored, titlesOf, type Match, type Person } from "./lib/match";
import { guessHtml, resultsHtml, skippedText } from "./view";
import { shareCard } from "./card";

const API = (import.meta.env.VITE_API as string | undefined) ?? ""; // same address as the page
const TIMEOUT = 15_000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function load(name: string): Promise<Person & { error?: string }> {
  const fail = (error: string) => ({ name, films: [], error });
  try {
    const res = await fetch(`${API}/api/rss/${name.toLowerCase()}`, { signal: AbortSignal.timeout(TIMEOUT) });
    const upstream = res.headers.get("X-Upstream-Status");
    // Our Worker says how every failure came about. One without that is Cloudflare's own, and a 429 then means that the
    // free plan's requests for today are used up.
    if (!res.ok && !upstream) return fail(res.status === 429 ? "Splitscreen is full for today, try again tomorrow" : `Splitscreen itself has a problem [${res.status}], try again later`);
    if (res.status === 404) return fail("no public diary under that name");
    if (res.status === 429) return fail("too many new diaries at once, try again in a minute");
    if (!res.ok) return fail(`Letterboxd didn't answer [${upstream}], try again in a minute`);
    const films = parseRSS(await res.text(), false);
    return films.length ? { name, films } : fail("no films in that diary yet");
  } catch (e) {
    return fail(e instanceof DOMException && e.name === "TimeoutError" ? "took too long to answer" : "couldn't read that diary");
  }
}

// Puts the reader, the keyboard and the screen reader at the start of what just appeared.
function show(box: HTMLElement, html: string) {
  box.innerHTML = html;
  box.hidden = false;
  box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "start" });
}

// Says on the button how it went. Its aria-label goes: a screen reader would keep reading that instead.
function tell(btn: HTMLButtonElement, text: string) {
  btn.textContent = text;
  btn.removeAttribute("aria-label");
}

function render(me: Person, matches: Match[], skipped: Skipped[], guess: string | null) {
  const out = $("results");
  show(out, resultsHtml(me, matches, skipped, guess));
  const first = leaders(matches), title = titlesOf([me, ...matches.map(m => m.friend)]);
  const wrong = guess && !first.some(m => m.friend.name === guess) ? guess : null;

  // Each match has its own link, so X, WhatsApp and Discord can show that match. The last button copies all of them.
  out.querySelectorAll<HTMLButtonElement>("button.copy").forEach(btn => btn.addEventListener("click", async () => {
    const value = btn.dataset.friend ? new URL(linkTo(me.name, [btn.dataset.friend]), location.origin).href : location.href;
    try {
      await navigator.clipboard.writeText(value);
      tell(btn, "Copied");
    } catch { // refused, or an old browser: show the link so it can be copied by hand
      const box = Object.assign(document.createElement("input"), { value, readOnly: true, className: "link" });
      box.setAttribute("aria-label", "Link to this comparison");
      btn.replaceWith(box);
      box.select();
    }
  }));

  out.querySelectorAll<HTMLButtonElement>("button.save").forEach(btn => btn.addEventListener("click", async () => {
    const m = matches.find(x => x.friend.name === btn.dataset.friend)!;
    try {
      const did = await shareCard(m, title, first.includes(m) ? wrong : null);
      if (did !== "cancelled") tell(btn, did === "shared" ? "Shared" : "Saved. Post it with \"QT with yours\"");
    } catch {
      tell(btn, "Couldn't make the image");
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
  const me = cleanUsername(meText), { names, skipped } = readFriends(friendsText, me);
  if (!validUsername(me)) { say("Your username doesn't look right: letters, numbers and _ only."); $("me").focus(); return; }
  if (!names.length) { say(skipped.length ? `Nobody to compare yet. Skipped: ${skippedText(skipped)}.` : "Add at least one friend's username."); $("friends").focus(); return; }

  $<HTMLInputElement>("me").value = me;
  history.replaceState(null, "", linkTo(me, names));
  say(`Reading ${names.length + 1} diaries…`);
  const [mine, ...friends] = await Promise.all([me, ...names].map(load));
  if (turn !== latest) return;
  if (mine!.error) { say(`${me}: ${mine!.error}.`); return; }

  for (const f of friends) if (f.error) skipped.push({ name: f.name, why: f.error });
  const matches = friends.filter(f => !f.error).map(f => compare(mine!, f));
  say(matches.length ? "" : "None of those friends have a public diary we could read.");
  const options = scored(matches).map(m => m.friend.name).sort(); // by name: the link has the best match first
  const guess = options.length >= 2 ? await askGuess(me, options) : null;
  if (turn !== latest) return;
  const order = ranked(matches).map(m => m.friend.name);
  history.replaceState(null, "", linkTo(me, [...order, ...names.filter(n => !order.includes(n))]));
  render(mine!, matches, skipped, guess);
}

$("form").addEventListener("submit", e => {
  e.preventDefault();
  void run($<HTMLInputElement>("me").value, $<HTMLTextAreaElement>("friends").value);
});

// A shared link fills the form and runs it. ?u=me&f=a,b is how links looked before 12 Dec 2026; they keep working.
const q = new URLSearchParams(location.search);
const link = readLink(location.pathname) ?? (q.get("u") ? { me: q.get("u")!, friends: (q.get("f") ?? "").split(",") } : null);
if (link) {
  $<HTMLInputElement>("me").value = link.me;
  $<HTMLTextAreaElement>("friends").value = link.friends.join(" ");
  void run(link.me, link.friends.join(" "));
} else if (location.pathname !== "/") $("status").textContent = "There's nothing at that address. Type two names to compare them.";
