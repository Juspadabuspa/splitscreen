// API Worker. GET /api/rss/<username> → that user's public Letterboxd RSS feed, for the page on this same address.
// Other sites can't call it from a browser (no CORS header): it is a helper for this page, not a public feed service.
import { readFeed, type Env } from "./feed";

const USER = /^\/api\/rss\/([A-Za-z0-9_]{2,40})\/?$/;

// The feed holds strangers' text. These stop a browser from ever treating it as one of our own pages.
const SAFE = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" };

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const m = new URL(req.url).pathname.match(USER);
    if (!m) return new Response("Not found", { status: 404, headers: SAFE });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Only GET", { status: 405, headers: { ...SAFE, Allow: "GET, HEAD" } });
    const feed = await readFeed(m[1]!, env, ctx);
    const out = new Response(req.method === "HEAD" ? null : feed.body, feed);
    for (const [k, v] of Object.entries(SAFE)) out.headers.set(k, v);
    return out;
  },
} satisfies ExportedHandler<Env>;
