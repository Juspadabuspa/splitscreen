// The page: your username + friends' usernames → one Venn per friend, ranked, plus the best-matched pair in the group.
import { parseRSS, validUsername, type DiaryEntry } from "./lib/letterboxd";
import { compatibility, type Compatibility, type Rated } from "./lib/score";
import { shareCard } from "./card";

const API = (import.meta.env.VITE_API as string | undefined) ?? "https://splitscreen-api.tvlab-posters.workers.dev";
const MAX_FRIENDS = 8;

interface Person { name: string; films: DiaryEntry[]; error?: string }
interface Match { friend: Person; c: Compatibility; seenBoth: number }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const titles = new Map<string, string>();

async function load(name: string): Promise<Person> {
  try {
    const res = await fetch(`${API}/api/rss/${name}`);
    if (res.status === 404) return { name, films: [], error: "no public diary under that name" };
    if (!res.ok) return { name, films: [], error: `Letterboxd didn't answer (${res.headers.get("X-Upstream-Status") ?? res.status})` };
    const films = parseRSS(await res.text());
    for (const f of films) titles.set(f.key, `${f.title} (${f.year})`);
    return { name, films };
  } catch {
    return { name, films: [], error: "couldn't reach the feed" };
  }
}

const rated = (p: Person): Rated[] => p.films.map(f => ({ key: f.key, rating: f.rating, liked: f.liked }));
const seen = (p: Person) => new Set(p.films.map(f => f.key));
const title = (k: string) => esc(titles.get(k) ?? k);
const stars = (r: number) => "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "");

function parseFriends(text: string, me: string): string[] {
  const names = text.split(/[\s,;]+/).map(s => s.replace(/^@|\/$/g, "").replace(/^.*letterboxd\.com\//, "")).filter(Boolean);
  return [...new Set(names.map(n => n.toLowerCase()))].filter(n => n !== me.toLowerCase()).slice(0, MAX_FRIENDS);
}

function compare(a: Person, b: Person): Match {
  const sa = seen(a);
  return { friend: b, c: compatibility(rated(a), rated(b)), seenBoth: [...seen(b)].filter(k => sa.has(k)).length };
}

// Two circles sized by how many films each logged; the closer they sit, the more films they share.
function venn(me: Person, m: Match): string {
  const nA = Math.max(1, seen(me).size), nB = Math.max(1, seen(m.friend).size);
  const rA = 22 * Math.sqrt(nA / 10), rB = 22 * Math.sqrt(nB / 10), R = Math.max(rA, rB);
  const k = 60 / R, a = rA * k, b = rB * k;
  const share = m.seenBoth / Math.min(nA, nB);
  const d = Math.max(Math.abs(a - b) + 2, (a + b) * (1 - share * 0.85));
  const cx = 130, cy = 70;
  const score = m.c.score == null ? "?" : `${m.c.score}`;
  return `<svg viewBox="0 0 260 140" class="venn" role="img" aria-label="${m.seenBoth} films in common">
    <circle cx="${cx - d / 2}" cy="${cy}" r="${a}" class="ca"/>
    <circle cx="${cx + d / 2}" cy="${cy}" r="${b}" class="cb"/>
    <text x="${cx}" y="${cy + 4}" class="mid">${m.seenBoth}</text>
    <text x="${cx - d / 2 - a * 0.55}" y="${cy + 4}" class="side">${nA - m.seenBoth}</text>
    <text x="${cx + d / 2 + b * 0.55}" y="${cy + 4}" class="side">${nB - m.seenBoth}</text>
  </svg><div class="score" data-conf="${m.c.confidence}">${score}<small>${score === "?" ? "" : "%"}</small></div>`;
}

function card(me: Person, m: Match, rank: number): string {
  const { c } = m, list = (ks: string[]) => ks.slice(0, 4).map(title).join(", ");
  const rows: string[] = [];
  if (c.lovedTogether.length) rows.push(`<li><b>Both loved</b> ${list(c.lovedTogether)}</li>`);
  if (c.hatedTogether.length) rows.push(`<li><b>Both hated</b> ${list(c.hatedTogether)}</li>`);
  if (c.biggestFight) rows.push(`<li><b>Biggest fight</b> ${title(c.biggestFight.key)}: you ${stars(c.biggestFight.a)}, them ${stars(c.biggestFight.b)}</li>`);
  if (!rows.length) rows.push(`<li>No rated films in common in your recent diaries yet.</li>`);
  const conf = { none: "no shared ratings", low: "low confidence", medium: "medium confidence", high: "high confidence" }[c.confidence];
  return `<article class="card">
    <h3><span class="rank">#${rank}</span> ${esc(me.name)} <span class="x">×</span> <a href="https://letterboxd.com/${esc(m.friend.name)}/" target="_blank" rel="noopener">${esc(m.friend.name)}</a></h3>
    ${venn(me, m)}
    <p class="meta">${m.seenBoth} films in both diaries · ${c.overlap} rated by both · ${conf}</p>
    <ul>${rows.join("")}</ul>
    ${c.score == null ? "" : `<button type="button" class="save" data-i="${rank - 1}">Save share image</button>`}
  </article>`;
}

function bestPair(people: Person[]): { a: Person; b: Person; c: Compatibility } | null {
  let best: { a: Person; b: Person; c: Compatibility } | null = null;
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const c = compatibility(rated(people[i]!), rated(people[j]!));
    if (c.score != null && c.overlap >= 3 && (!best || c.score > best.c.score!)) best = { a: people[i]!, b: people[j]!, c };
  }
  return best;
}

function sharedCanon(people: Person[]): { key: string; count: number }[] {
  const n = new Map<string, number>();
  for (const p of people) for (const k of seen(p)) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= 3).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([key, count]) => ({ key, count }));
}

function render(me: Person, matches: Match[], failed: Person[], guess: string | null) {
  const out = $("results");
  const ranked = [...matches].sort((x, y) => (y.c.score ?? -1) - (x.c.score ?? -1));
  const top = ranked[0];
  let html = "";
  if (guess && top) {
    html += top.friend.name === guess
      ? `<p class="reveal">You guessed <b>${esc(guess)}</b>. You were right.</p>`
      : `<p class="reveal">You guessed <b>${esc(guess)}</b>. It's <b>${esc(top.friend.name)}</b>.</p>`;
  }
  html += ranked.map((m, i) => card(me, m, i + 1)).join("");
  const group = [me, ...matches.map(m => m.friend)];
  const pair = group.length >= 3 ? bestPair(group.slice(1)) : null;
  const canon = group.length >= 3 ? sharedCanon(group) : [];
  if (pair || canon.length) {
    html += `<article class="card group"><h3>The group</h3>`;
    if (pair) html += `<p>Best-matched pair (not you): <b>${esc(pair.a.name)}</b> × <b>${esc(pair.b.name)}</b> at ${pair.c.score}%.</p>`;
    if (canon.length) html += `<p>Most-shared recent films: ${canon.map(f => `${title(f.key)} <span class="n">${f.count}/${group.length}</span>`).join(", ")}</p>`;
    html += `</article>`;
  }
  if (failed.length) html += `<p class="warn">Skipped: ${failed.map(p => `${esc(p.name)} (${p.error})`).join("; ")}</p>`;
  html += `<p class="fine">Scores use each person's last ~50 diary entries, centred on how harshly each of you rates, and pulled towards 50% when you share few films. <button id="share" type="button">Copy link to this</button></p>`;
  out.innerHTML = html;
  out.hidden = false;
  $("share").onclick = async () => {
    await navigator.clipboard.writeText(location.href);
    $("share").textContent = "Copied";
  };
  out.querySelectorAll<HTMLButtonElement>("button.save").forEach(btn => {
    btn.onclick = async () => {
      const m = ranked[Number(btn.dataset.i)]!;
      const res = await shareCard({
        me: me.name, them: m.friend.name, c: m.c, seenBoth: m.seenBoth,
        seenMe: seen(me).size, seenThem: seen(m.friend).size,
        title: k => titles.get(k) ?? k,
        guess: m === top && guess && guess !== top.friend.name ? guess : null,
      });
      btn.textContent = res === "shared" ? "Shared" : "Saved. Post it with \"QT with yours\"";
    };
  });
}

function askGuess(names: string[]): Promise<string | null> {
  const box = $("guess");
  box.innerHTML = `<h2>Before you look: who's your closest match?</h2><div class="choices">${names.map(n => `<button type="button" data-n="${esc(n)}">${esc(n)}</button>`).join("")}<button type="button" class="skip" data-n="">Skip</button></div>`;
  box.hidden = false;
  return new Promise(resolve => {
    box.onclick = e => {
      const n = (e.target as HTMLElement).dataset.n;
      if (n === undefined) return;
      box.hidden = true;
      resolve(n || null);
    };
  });
}

async function run(meName: string, friendNames: string[]) {
  const status = $("status");
  $("results").hidden = true;
  $("guess").hidden = true;
  if (!validUsername(meName)) { status.textContent = "That username doesn't look right: letters, numbers and _ only."; return; }
  if (!friendNames.length) { status.textContent = "Add at least one friend's username."; return; }
  history.replaceState(null, "", `?u=${encodeURIComponent(meName)}&f=${encodeURIComponent(friendNames.join(","))}`);
  status.textContent = `Reading ${friendNames.length + 1} diaries…`;
  const [me, ...friends] = await Promise.all([meName, ...friendNames.filter(validUsername)].map(load));
  if (me!.error) { status.textContent = `${meName}: ${me!.error}.`; return; }
  const ok = friends.filter(f => !f.error), failed = friends.filter(f => f.error);
  if (!ok.length) { status.textContent = "None of those friends have a public diary we could read."; render(me!, [], failed, null); return; }
  status.textContent = "";
  const matches = ok.map(f => compare(me!, f));
  const guess = ok.length >= 2 ? await askGuess(ok.map(f => f.name)) : null;
  render(me!, matches, failed, guess);
}

$("form").addEventListener("submit", e => {
  e.preventDefault();
  const me = $<HTMLInputElement>("me").value.trim();
  run(me, parseFriends($<HTMLTextAreaElement>("friends").value, me));
});

// Shared links: ?u=me&f=a,b,c fills the form and runs it.
const q = new URLSearchParams(location.search);
if (q.get("u")) {
  $<HTMLInputElement>("me").value = q.get("u")!;
  $<HTMLTextAreaElement>("friends").value = (q.get("f") ?? "").split(",").join(" ");
  $("form").dispatchEvent(new Event("submit", { cancelable: true }));
}
