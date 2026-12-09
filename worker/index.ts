// API Worker. GET /api/rss/<username> → that user's public Letterboxd RSS feed, with CORS and a 30-minute cache.
// It relays one public feed per request, the way any RSS reader does, and stores nothing. No HTML pages are ever
// fetched: Letterboxd's terms forbid scraping, and the feed is what they publish for readers.
// Ported from ReelRecall's proxy/worker.js.

const USER = /^\/api\/rss\/([A-Za-z0-9_]{2,40})\/?$/;
const UA = "splitscreen/0.0 (RSS reader; one fetch per user per 30 min)";

export default {
  async fetch(req: Request, _env: unknown, ctx: ExecutionContext): Promise<Response> {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET" };
    const m = new URL(req.url).pathname.match(USER);
    if (req.method !== "GET" || !m) return new Response("Not found", { status: 404, headers: cors });

    const key = new Request(`https://letterboxd.com/${m[1]}/rss/`);
    const cache = caches.default;
    let res = await cache.match(key);
    if (!res) {
      const up = await fetch(key, { headers: { "User-Agent": UA } });
      // Pass the upstream status through in a header: Phase 0's kill test needs to see a 403 if Letterboxd refuses us.
      if (!up.ok) return new Response("", { status: up.status === 404 ? 404 : 502, headers: { ...cors, "X-Upstream-Status": String(up.status) } });
      res = new Response(up.body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=1800" } });
      ctx.waitUntil(cache.put(key, res.clone()));
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
} satisfies ExportedHandler;
