// Letterboxd in. Ported from ReelRecall (web/js/letterboxd.js, formats checked against real data on 2026-12-06).
//  RSS  https://letterboxd.com/<user>/rss/ : the latest ~50 diary entries plus the user's lists. Diary items have a guid
//       "letterboxd-watch-N" or "letterboxd-review-N", with letterboxd:filmTitle / filmYear / watchedDate / rewatch /
//       memberRating (absent when unrated) / memberLike and tmdb:movieId (tmdb:tvId for TV, which we skip).
//  Export zip (Settings → Data → Export): watched.csv, ratings.csv, diary.csv, reviews.csv, watchlist.csv, profile.csv …

export interface DiaryEntry {
  key: string;          // normalised "title|year", the join key across users
  title: string;
  year: string;
  rating: number | null; // 0.5–5, null when unrated
  liked: boolean;
  rewatch: boolean;
  watched: string | null; // YYYY-MM-DD
  tmdb: string | null;
  link: string;
  review: string;
}

export interface LibraryFilm {
  key: string; title: string; year: string; rating: number | null; watched: string | null;
  logs: number; rewatch: boolean; review: string; tags: string[];
}

// Letters of every script are kept: films without a Latin title ("花樣年華") must not all collapse into one key. These ranges
// are punctuation and spaces. \p{L} would say it more neatly, but setting that up was the slowest part of a link preview
// (21 of 54 ms on a busy PC), and a Worker gets 10 ms per request.
const PUNCTUATION = /[\x00-\x2f\x3a-\x60\x7b-\xbf\u2000-\u206f\u3000-\u303f]+/g;
export function norm(title: string): string {
  const t = String(title).trim();
  return t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, "and").replace(PUNCTUATION, " ").trim().replace(/^(the|a|an) /, "") || t;
}
export const keyOf = (title: string, year: string | number | null | undefined): string =>
  `${norm(title)}|${String(year ?? "").trim()}`;

export const validUsername = (u: string): boolean => /^[A-Za-z0-9_]{2,40}$/.test(u);

// What people paste: "@name", "letterboxd.com/name/films/", a stray space. Returns the bare name (which may still be invalid).
export const cleanUsername = (text: string): string =>
  text.trim().replace(/^(https?:\/\/)?(www\.)?letterboxd\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");

const num = (s: string | null | undefined): number | null => (s === "" || s == null || isNaN(+s) ? null : +s);

// ---------- CSV
export function parseCSV(text: string): Record<string, string>[] {
  text = String(text).replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === "\\" && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [head = [], ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

// ---------- ZIP (store + deflate, which is all the Letterboxd export uses). Returns every CSV by path.
export async function readZip(buf: ArrayBuffer | Uint8Array): Promise<Record<string, string>> {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("That isn't a zip file.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: Record<string, string> = {}, dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("This zip looks damaged.");
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!/\.csv$/i.test(name)) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = u8.subarray(start, start + size);
    let bytes: Uint8Array;
    if (method === 0) bytes = data;
    else if (method === 8) bytes = new Uint8Array(await new Response(new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    else continue;
    out[name] = dec.decode(bytes);
  }
  return out;
}

// ---------- export zip → library
export function libraryFromExport(files: Record<string, string>) {
  const pick = (n: string) => { const k = Object.keys(files).find(f => f.replace(/\\/g, "/").toLowerCase() === n); return k ? parseCSV(files[k]!) : []; };
  const films: Record<string, LibraryFilm> = {};
  const watchlist: Record<string, { title: string; year: string }> = {};
  const get = (r: Record<string, string>): LibraryFilm | null => {
    const title = r.Name, year = r.Year ?? "";
    if (!title) return null;
    const k = keyOf(title, year);
    return (films[k] ??= { key: k, title, year, rating: null, watched: null, logs: 0, rewatch: false, review: "", tags: [] });
  };
  for (const r of pick("watched.csv")) get(r);
  for (const r of pick("ratings.csv")) { const f = get(r); if (f) f.rating = num(r.Rating); }
  for (const r of pick("diary.csv")) {
    const f = get(r); if (!f) continue;
    f.logs++;
    const d = r["Watched Date"] || r.Date;
    if (d && (!f.watched || d > f.watched)) { f.watched = d; if (num(r.Rating) != null) f.rating = num(r.Rating); }
    if (/yes/i.test(r.Rewatch ?? "")) f.rewatch = true;
    for (const t of (r.Tags || "").split(",").map(s => s.trim()).filter(Boolean)) if (!f.tags.includes(t)) f.tags.push(t);
  }
  for (const r of pick("reviews.csv")) { const f = get(r); if (f && r.Review) f.review = r.Review; }
  for (const r of pick("watchlist.csv")) if (r.Name) watchlist[keyOf(r.Name, r.Year)] = { title: r.Name, year: r.Year ?? "" };
  if (!Object.keys(films).length && !Object.keys(watchlist).length) throw new Error("No watched.csv or diary.csv in that zip. Is it the Letterboxd export?");
  return { films, watchlist };
}

// ---------- RSS → diary entries
// Plain searching where possible, not patterns: the Worker reads feeds too, and has 10 ms of computing time per request.
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const char = (code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""); // a review can hold any number
const decode = (s: string) => !s.includes("&") && !s.includes("<![CDATA[") ? s : s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => e[0] === "#"
    ? char(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1))
    : (ENT[e] ?? m));
const strip = (html: string) => decode(html).replace(/<p>\s*<img[^>]*>\s*<\/p>/g, "").replace(/<p>\s*Watched on [^<]*<\/p>/g, "")
  .replace(/<br\s*\/?>/g, "\n").replace(/<\/p>\s*<p>/g, "\n\n").replace(/<[^>]+>/g, "").trim();

// What's inside the first <name> or <name with="attributes">. "" when there is none.
function tag(xml: string, name: string): string {
  let i = xml.indexOf(`<${name}`);
  while (i >= 0 && !/[\s>]/.test(xml[i + name.length + 1] ?? "")) i = xml.indexOf(`<${name}`, i + 1); // <linked> isn't <link>
  if (i < 0) return "";
  const start = xml.indexOf(">", i) + 1, end = xml.indexOf(`</${name}>`, start);
  return start > 0 && end >= 0 ? decode(xml.slice(start, end)).trim() : "";
}

// reviews: false leaves the review text out, for callers that only compare ratings.
export function parseRSS(xml: string, reviews = true): DiaryEntry[] {
  if (!/<rss[\s>]/.test(xml)) throw new Error("That doesn't look like a Letterboxd feed. Is the username right?");
  const out: DiaryEntry[] = [];
  for (let at = xml.indexOf("<item>"), end = 0; at >= 0; at = xml.indexOf("<item>", end)) {
    end = xml.indexOf("</item>", at);
    if (end < 0) break;
    const it = xml.slice(at + 6, end);
    if (!/^letterboxd-(watch|review)-/.test(tag(it, "guid")) || it.includes("<tmdb:tvId>")) continue;
    const title = tag(it, "letterboxd:filmTitle"), year = tag(it, "letterboxd:filmYear");
    if (!title) continue;
    out.push({
      key: keyOf(title, year), title, year,
      rating: num(tag(it, "letterboxd:memberRating")),
      liked: /yes/i.test(tag(it, "letterboxd:memberLike")),
      rewatch: /yes/i.test(tag(it, "letterboxd:rewatch")),
      watched: tag(it, "letterboxd:watchedDate") || null,
      tmdb: tag(it, "tmdb:movieId") || null,
      link: tag(it, "link"),
      review: reviews ? strip(tag(it, "description")) : "",
    });
  }
  return out;
}
