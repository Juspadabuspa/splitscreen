// The relay, run in Node with a pretend Letterboxd and a pretend cache. No network.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import worker from "./index";

const FEED = `<?xml version='1.0'?><rss version="2.0"><channel></channel></rss>`;
let answers: Record<string, () => Response>, asked: string[], waiting: Promise<unknown>[], store: Map<string, Response>;
const ctx = { waitUntil: (p: Promise<unknown>) => { waiting.push(p); }, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const get = async (path: string, method = "GET") => {
  const res = await worker.fetch(new Request(`https://example.test${path}`, { method }) as never, {}, ctx);
  await Promise.all(waiting);
  return res;
};

beforeEach(() => {
  asked = []; waiting = []; store = new Map();
  vi.stubGlobal("caches", { default: {
    match: async (r: Request) => store.get(r.url)?.clone(),
    put: async (r: Request, res: Response) => { store.set(r.url, res); },
  } });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe("manual");
    asked.push(url);
    const a = answers[new URL(url).pathname];
    return a ? a() : new Response("<html>not found</html>", { status: 404 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("/api/rss/<user>", () => {
  test("relays a feed once, then answers from the cache, whatever the capitals", async () => {
    answers = { "/demo_ana/rss/": () => new Response(FEED) };
    const res = await get("/api/rss/Demo_Ana");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(FEED);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect((await get("/api/rss/demo_ana")).status).toBe(200);
    expect(asked).toEqual(["https://letterboxd.com/demo_ana/rss/"]);
  });

  test("never follows a redirect to a web page", async () => {
    answers = { "/demo_ana/rss/": () => new Response(null, { status: 302, headers: { Location: "/sign-in/" } }) };
    const res = await get("/api/rss/demo_ana");
    expect(res.status).toBe(502);
    expect(res.headers.get("X-Upstream-Status")).toBe("302");
    answers = { "/demo_ben/rss/": () => new Response(null, { status: 302, headers: { Location: "https://elsewhere.test/demo_ben/rss/" } }) };
    expect((await get("/api/rss/demo_ben")).status).toBe(502);
    expect(asked).toHaveLength(2);
  });

  test("follows a renamed account to its new feed, but not round in circles", async () => {
    answers = {
      "/old_name/rss/": () => new Response(null, { status: 301, headers: { Location: "/demo_ana/rss/" } }),
      "/demo_ana/rss/": () => new Response(FEED),
      "/loop/rss/": () => new Response(null, { status: 301, headers: { Location: "/loop/rss/" } }),
    };
    expect((await get("/api/rss/old_name")).status).toBe(200);
    asked.length = 0;
    expect((await get("/api/rss/loop")).status).toBe(502);
    expect(asked).toHaveLength(2);
  });

  test("a web page served as 200 is a failure, not a feed", async () => {
    answers = { "/demo_ana/rss/": () => new Response("<!doctype html><title>Just a moment...</title>") };
    const res = await get("/api/rss/demo_ana");
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("");
    expect(res.headers.get("X-Upstream-Status")).toBe("not-a-feed");
  });

  test("remembers failures for a short time, so Letterboxd isn't asked again at once", async () => {
    answers = { "/demo_down/rss/": () => new Response("", { status: 503 }) };
    expect((await get("/api/rss/demo_down")).status).toBe(502);
    expect((await get("/api/rss/demo_down")).status).toBe(502);
    expect((await get("/api/rss/nobody_here")).status).toBe(404);
    const again = await get("/api/rss/nobody_here");
    expect(again.status).toBe(404);
    expect(again.headers.get("Cache-Control")).toBe("public, max-age=600");
    expect(asked).toHaveLength(2);
  });

  test("a network failure is an answer, not a crash", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("network"); });
    const res = await get("/api/rss/demo_ana");
    expect(res.status).toBe(502);
    expect(res.headers.get("X-Upstream-Status")).toBe("unreachable");
  });

  test("only GET and HEAD, only usernames", async () => {
    answers = { "/demo_ana/rss/": () => new Response(FEED) };
    expect((await get("/api/rss/demo_ana", "POST")).status).toBe(405);
    const head = await get("/api/rss/demo_ana", "HEAD");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    for (const p of ["/api/rss/a%20b", "/api/rss/../etc", "/api/rss/jo-hn", "/api/rss/", "/anything"]) expect((await get(p)).status).toBe(404);
  });
});
