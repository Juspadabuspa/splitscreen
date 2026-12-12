// The Worker. Everything that isn't a file, and isn't a browser opening a page, ends up here:
//   GET /api/rss/<username>       that user's public Letterboxd RSS feed, for the page on this same address. Other sites can't
//                                 call it from a browser (no CORS header): it is a helper for this page, not a feed service.
//   GET /match/<person>/<friend>  what X, WhatsApp and Discord are told about a shared link
import { readFeed, type Env } from "./feed";
import { preview } from "./preview";

const USER = /^\/api\/rss\/([A-Za-z0-9_]{2,40})\/?$/;

// The feed holds strangers' text. These stop a browser from ever treating it as one of our own pages.
const SAFE = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" };

// A home with IPv6 has billions of addresses that all start with the same four groups, so those count as one visitor.
// "::" stands for groups of zeros, so nothing after it is one of the four.
const visitor = (req: Request) => (req.headers.get("CF-Connecting-IP") ?? "").split("::")[0]!.split(":").slice(0, 4).join(":");

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const { pathname } = new URL(req.url), m = pathname.match(USER), shared = pathname.startsWith("/match/");
    if (!m && !shared) return new Response("Not found", { status: 404, headers: SAFE });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Only GET", { status: 405, headers: { ...SAFE, Allow: "GET, HEAD" } });
    if (!m) return preview(req, env, ctx);
    const feed = await readFeed(m[1]!, env, ctx, env.VISITORS, visitor(req));
    const out = new Response(req.method === "HEAD" ? null : feed.body, feed);
    for (const [k, v] of Object.entries(SAFE)) out.headers.set(k, v);
    return out;
  },
} satisfies ExportedHandler<Env>;
