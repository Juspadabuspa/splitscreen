// Reads one person's public RSS feed from Letterboxd, politely: only that feed, and then not again for 30 minutes (each
// Cloudflare location counts for itself).
// Letterboxd's terms forbid scraping, so a web page must never be fetched, not even by following a redirect.

export interface Env {
  ASSETS: Fetcher;      // the built page
  VISITORS: RateLimit;  // how many new diaries one visitor may ask for
  FEED_ORIGIN?: string; // for tests on your own PC with made-up feeds; never set on the live site
}

const UA = "splitscreen/0.0 (RSS reader; keeps each feed for 30 min)";
const LETTERBOXD = "https://letterboxd.com";
const TIMEOUT = 8_000;
// How long an answer is kept, in seconds. "No such user" and "Letterboxd refused" are kept too, so asking for them
// again and again doesn't reach Letterboxd again and again.
const KEEP = { ok: 1800, missing: 600, failed: 60 };

// A home with IPv6 has billions of addresses that all start with the same four groups, so those count as one visitor.
// "::" stands for groups of zeros, so nothing after it is one of the four.
const visitor = (req: Request) => (req.headers.get("CF-Connecting-IP") ?? "").split("::")[0]!.split(":").slice(0, 4).join(":");

// status: 200 with the feed, 404 no such public diary, 502 Letterboxd failed (upstream says how: an HTTP code or a word),
// 429 whoever sent this request has had enough new diaries for now. A diary we still have a copy of is never refused.
// The page tells our failures from Cloudflare's own by X-Upstream-Status.
export async function readFeed(name: string, req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const user = name.toLowerCase(), cache = caches.default;
  const key = new Request(`${LETTERBOXD}/${user}/rss/`);
  const hit = await cache.match(key);
  if (hit) return hit;
  if (!(await env.VISITORS.limit({ key: visitor(req) })).success) return new Response(null, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store", "X-Upstream-Status": "busy" } });

  const { status, xml, upstream } = await fetchFeed(user, env.FEED_ORIGIN ?? LETTERBOXD);
  const keep = status === 200 ? KEEP.ok : status === 404 ? KEEP.missing : KEEP.failed;
  const res = new Response(xml, { status, headers: {
    "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": `public, max-age=${keep}`, "X-Upstream-Status": upstream,
  } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

async function fetchFeed(user: string, origin: string): Promise<{ status: 200 | 404 | 502; xml: string; upstream: string }> {
  const failed = (upstream: string) => ({ status: 502 as const, xml: "", upstream });
  const signal = AbortSignal.timeout(TIMEOUT); // for both tries together: Discord and WhatsApp give up on a preview after 10 seconds
  try {
    for (let hop = 0; hop < 2; hop++) {
      const up = await fetch(`${origin}/${user}/rss/`, { headers: { "User-Agent": UA }, redirect: "manual", signal });
      if (up.status === 404) return { status: 404, xml: "", upstream: "404" };
      if (up.status >= 300 && up.status < 400) {
        // A renamed account may point at its new feed. Any other redirect leads to a web page, so stop there.
        const to = new URL(up.headers.get("Location") ?? "", `${origin}/${user}/rss/`);
        const next = to.origin === new URL(origin).origin && to.pathname.match(/^\/([A-Za-z0-9_]{2,40})\/rss\/?$/);
        if (!next) return failed(String(up.status));
        user = next[1]!.toLowerCase();
        continue;
      }
      if (!up.ok) return failed(String(up.status));
      const xml = await up.text();
      return /<rss[\s>]/.test(xml.slice(0, 1000)) ? { status: 200, xml, upstream: "200" } : failed("not-a-feed");
    }
    return failed("redirects");
  } catch (e) {
    return failed(e instanceof Error && e.name === "TimeoutError" ? "timeout" : "unreachable");
  }
}
