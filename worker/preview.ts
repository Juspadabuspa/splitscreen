// What X, WhatsApp and Discord are told about /match/<person>/<friend>: the page, with that match's names, score and one
// film written into its <head>. Browsers skip this, Cloudflare hands them the page itself (see wrangler.toml). One too old
// to say it's a browser does get this, and works the same: only the <head> differs.
//
// A link can't make this site say something new: a name is only repeated when a public diary exists under it, the films
// come from those diaries, the score is worked out here, and the picture is one of the ready-made ones.
import { parseRSS, validUsername } from "../src/lib/letterboxd";
import { linkTo, previewOf, readLink } from "../src/lib/link";
import { compare, type Match, type Person } from "../src/lib/match";
import { esc } from "../src/view";
import { readFeed, type Env } from "./feed";

export async function preview(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { origin, pathname } = new URL(req.url), link = readLink(pathname);
  const [page, match] = await Promise.all([env.ASSETS.fetch(`${origin}/`), link ? readMatch(link.me, link.friends[0] ?? "", env, ctx) : null]);
  const headers = new Headers(page.headers);
  headers.delete("ETag"); // it belongs to the page as it was
  headers.set("X-Robots-Tag", "noindex"); // people share these with friends, not with search engines
  headers.set("Cache-Control", match ? "public, max-age=300" : "no-store");
  const html = await page.text();
  return new Response(req.method === "HEAD" ? null : match ? fill(html, match, origin, linkTo(match.me.name, link!.friends.filter(validUsername))) : html, { headers });
}

// null when either diary can't be read. The link then shows the site's standard preview.
async function readMatch(me: string, friend: string, env: Env, ctx: ExecutionContext): Promise<Match | null> {
  if (!validUsername(me) || !validUsername(friend) || me.toLowerCase() === friend.toLowerCase()) return null;
  const read = async (name: string): Promise<Person | null> => {
    const feed = await readFeed(name, env, ctx, env.PREVIEWS, "all previews"); // one shared limit: these come from a few big servers
    if (feed.status !== 200) return null;
    const films = parseRSS(await feed.text(), false);
    return films.length ? { name, films } : null;
  };
  const [a, b] = await Promise.all([read(me), read(friend)]);
  return a && b ? compare(a, b) : null;
}

function fill(html: string, m: Match, origin: string, path: string): string {
  const p = previewOf(m);
  const tags: Record<string, string> = {
    "description": p.description, "og:title": p.title, "og:description": p.description, "og:url": origin + path,
    "og:image": origin + p.picture, "og:image:width": "1200", "og:image:height": "630", "og:image:alt": p.alt, "twitter:title": p.headline,
  };
  return html.replace(/<title>[^<]*/, () => `<title>${esc(p.title)}`)
    .replace(/(<meta (?:name|property)="([^"]+)" content=")[^"]*/g, (as, start: string, name: string) => name in tags ? start + esc(tags[name]!) : as);
}

// A shared link is often read just once, by a Worker that has just started, when code runs slowest. So do the whole job on
// a made-up pair while the Worker loads: that doesn't count towards the 10 ms a request gets, and it halves the first one.
for (let i = 0; i < 5; i++) {
  const films = parseRSS(`<rss>${["Amélie", "Tom &amp; Jerry", "Don’t"].map((title, n) => `<item><guid isPermaLink="false">letterboxd-watch-${n}</guid><letterboxd:filmTitle>${title}</letterboxd:filmTitle><letterboxd:filmYear>2001</letterboxd:filmYear><letterboxd:memberRating>${n + 2}</letterboxd:memberRating></item>`).join("")}</rss>`, false);
  fill(`<title></title><meta property="og:title" content="" />`, compare({ name: "a", films }, { name: "b", films }), "", "");
}
