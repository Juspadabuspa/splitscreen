// What X, WhatsApp and Discord are told about a shared link: the page, with other words and another picture in its <head>.
//   /match/<person>/<friend>  that match: both names, the score and one film
//   /with/<person>            an invitation to be compared with that person
// Browsers skip this, Cloudflare hands them the page itself (see wrangler.toml). One too old to say it's a browser does
// get this, and works the same: only the <head> differs.
//
// A link can't make this site say something new: a name is only shown when a public diary exists under it, the films come
// from those diaries, the score is worked out here, and the picture is one of the ready-made ones. The only thing taken
// from the link itself is its own address, in og:url.
import { parseRSS } from "../src/lib/letterboxd";
import { inviteFrom, linkTo, personalLink, previewOf, readLink, readPersonalLink, type Preview } from "../src/lib/link";
import { compare, type Person } from "../src/lib/match";
import { esc } from "../src/view";
import { readFeed, type Env } from "./feed";

export async function preview(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { origin, pathname } = new URL(req.url), link = readLink(pathname), owner = readPersonalLink(pathname);
  const people = link ? [link.me, link.names[0]!] : owner ? [owner] : [];
  const [page, a, b] = await Promise.all([env.ASSETS.fetch(`${origin}/`), ...people.map(name => read(name, req, env, ctx))]);

  // Without every diary we need, the link shows the site's standard preview.
  const shown = link && a && b ? previewOf(compare(a, b)) : owner && a ? inviteFrom(owner) : null;
  const headers = new Headers(page.headers);
  headers.delete("ETag"); // it belongs to the page as it was
  headers.set("X-Robots-Tag", "noindex"); // people share these with friends, not with search engines
  headers.set("Cache-Control", shown ? "public, max-age=300" : "no-store");
  const html = await page.text();
  const url = origin + (link ? linkTo(link.me, link.names) : owner ? personalLink(owner) : "/");
  return new Response(req.method === "HEAD" ? null : shown ? fill(html, shown, url, origin) : html, { headers });
}

async function read(name: string, req: Request, env: Env, ctx: ExecutionContext): Promise<Person | null> {
  const feed = await readFeed(name, req, env, ctx);
  if (feed.status !== 200) return null;
  const films = parseRSS(await feed.text(), false);
  return films.length ? { name, films } : null;
}

function fill(html: string, p: Preview, url: string, origin: string): string {
  const tags: Record<string, string> = {
    "description": p.description, "og:title": p.title, "og:description": p.description, "og:url": url,
    "og:image": origin + p.picture, "og:image:width": "1200", "og:image:height": "630", "og:image:alt": p.alt, "twitter:title": p.headline,
  };
  return html.replace(/<title>[^<]*/, () => `<title>${esc(p.title)}`)
    .replace(/(<meta (?:name|property)="([^"]+)" content=")[^"]*/g, (as, start: string, name: string) => name in tags ? start + esc(tags[name]!) : as);
}

// A shared link is often read just once, by a Worker that has just started, when code runs slowest. So do the whole job on
// a made-up pair while the Worker loads: that doesn't count towards the 10 ms a request gets, and it halves the first one.
for (let i = 0; i < 5; i++) {
  const films = parseRSS(`<rss>${["Amélie", "Tom &amp; Jerry", "Don’t"].map((title, n) => `<item><guid isPermaLink="false">letterboxd-watch-${n}</guid><letterboxd:filmTitle>${title}</letterboxd:filmTitle><letterboxd:filmYear>2001</letterboxd:filmYear><letterboxd:memberRating>${n + 2}</letterboxd:memberRating></item>`).join("")}</rss>`, false);
  fill(`<title></title><meta property="og:title" content="" />`, previewOf(compare({ name: "a", films }, { name: "b", films })), "", "");
}
