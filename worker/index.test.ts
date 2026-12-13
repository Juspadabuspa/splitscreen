// The Worker, run in Node with a pretend Letterboxd, a pretend cache and the real index.html. No network.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import worker from "./index";

const FEED = `<?xml version='1.0'?><rss version="2.0"><channel></channel></rss>`;
const PAGE = readFileSync(new URL("../index.html", import.meta.url), "utf8");
let answers: Record<string, () => Response>, asked: string[], waiting: Promise<unknown>[], store: Map<string, Response>;
let visitors: Map<string, number>, allowed: number; // how many new diaries each visitor asked for, and how many they may
const ctx = { waitUntil: (p: Promise<unknown>) => { waiting.push(p); }, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const env = {
  ASSETS: { fetch: async (url: string) => (expect(url).toBe("https://example.test/"), new Response(PAGE, { headers: { "Content-Type": "text/html", ETag: '"page"' } })) } as unknown as Fetcher,
  VISITORS: { limit: async ({ key }: { key: string }) => {
    visitors.set(key, (visitors.get(key) ?? 0) + 1);
    return { success: visitors.get(key)! <= allowed };
  } },
};
const get = async (path: string, method = "GET", ip = "203.0.113.5") => {
  const res = await worker.fetch(new Request(`https://example.test${path}`, { method, headers: { "CF-Connecting-IP": ip } }) as never, env, ctx);
  await Promise.all(waiting);
  return res;
};

beforeEach(() => {
  asked = []; waiting = []; store = new Map(); answers = {}; visitors = new Map(); allowed = Infinity;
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

  test("one visitor can't make us ask Letterboxd without end, and doesn't use up another visitor's share", async () => {
    allowed = 2;
    answers = Object.fromEntries(["a1", "a2", "a3"].map(u => [`/${u}/rss/`, () => new Response(FEED)]));
    expect((await get("/api/rss/a1")).status).toBe(200);
    expect((await get("/api/rss/a2")).status).toBe(200);
    const refused = await get("/api/rss/a3");
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("60");
    expect(refused.headers.get("X-Upstream-Status")).toBe("busy"); // how the page knows this 429 from Cloudflare's own
    expect((await get("/api/rss/a1")).status).toBe(200); // we still have a copy of that one
    expect((await get("/api/rss/a3", "GET", "203.0.113.6")).status).toBe(200); // and the refusal wasn't remembered
    expect(asked).toHaveLength(3);
  });

  test.each([
    ["2001:db8:1:2", "2001:db8:1:2:aaaa::1", "2001:db8:1:2:bbbb::9"],
    ["2001:db8", "2001:db8::1", "2001:db8::9"], // "::" stands for groups of zeros
  ])("a home with IPv6 counts as one visitor: %s", async (home, one, other) => {
    await get("/api/rss/nobody_1", "GET", one);
    await get("/api/rss/nobody_2", "GET", other);
    expect([...visitors]).toEqual([[home, 2]]);
  });
});

const diary = (...films: [title: string, stars: number][]) => () => new Response(`<?xml version='1.0'?><rss version="2.0"><channel>${films.map(([title, stars], i) =>
  `<item><guid isPermaLink="false">letterboxd-watch-${i}</guid><letterboxd:filmTitle>${title}</letterboxd:filmTitle><letterboxd:filmYear>2023</letterboxd:filmYear><letterboxd:memberRating>${stars}</letterboxd:memberRating></item>`).join("")}</channel></rss>`);
const films: [string, number][] = [["Perfect Days", 5], ["Cats", 1], ["Her", 3], ["Dune", 4], ["Flow", 2.5]];
// Reads a tag the way a link-preview program does.
const meta = (html: string, name: string) => {
  const found = [...html.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, "g"))].map(m => m[1]!.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)));
  expect(found, name).toHaveLength(1);
  return found[0]!;
};

// The page promises that your name is remembered "in this browser, nowhere else". Cloudflare logs every request, address and
// all, unless it's told not to, and addresses hold names.
test("no log of who looked at whom", () => {
  const settings = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8").replace(/#.*/g, "");
  expect(settings.match(/\[observability[^[]*/g)).toEqual([expect.stringMatching(/^\[observability\]\s+enabled = false\s*$/)]);
});

describe("/with/<person>, as X, WhatsApp and Discord see it", () => {
  test("invites, with the owner's name and the ready-made picture, and reads only their diary", async () => {
    answers = { "/demo_ana/rss/": diary(...films) };
    const res = await get("/with/demo_ana"), html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(html).toContain("<title>How alike is your film taste to demo_ana&#39;s?</title>");
    for (const name of ["og:title", "twitter:title"]) expect(meta(html, name)).toBe("How alike is your film taste to demo_ana's?");
    expect(meta(html, "og:description")).toContain("Type your Letterboxd username");
    expect(meta(html, "og:url")).toBe("https://example.test/with/demo_ana");
    expect(meta(html, "og:image")).toBe("https://example.test/score/invite.png");
    expect(meta(html, "og:image:height")).toBe("630");
    expect(asked).toEqual(["https://letterboxd.com/demo_ana/rss/"]);
    const body = (page: string) => page.slice(page.indexOf("</head>"));
    expect(body(html)).toBe(body(PAGE));
  });

  test("a sloppy link means the same person here as on the page", async () => {
    answers = { "/demo_ana/rss/": diary(...films) };
    expect(meta(await (await get("/With/@demo_ana/")).text(), "og:url")).toBe("https://example.test/with/demo_ana");
  });

  test("a name is only shown when there is a diary under it; everything else gives the standard preview", async () => {
    answers = { "/demo_ana/rss/": diary(...films), "/demo_empty/rss/": diary(), "/demo_private/rss/": () => new Response("", { status: 403 }), "/demo_odd/rss/": () => new Response("<!doctype html>") };
    for (const path of ["/with/you_have_won_a_prize", "/with/demo_empty", "/with/demo_private", "/with/demo_odd", "/with/jo-hn", "/with/%3Cb%3E", "/with/%zz", "/with/demo_ana/you_have_won", "/with", "/with/"]) {
      const res = await get(path);
      expect([res.status, res.headers.get("Cache-Control")], path).toEqual([200, "no-store"]);
      expect(await res.text(), path).toBe(PAGE);
    }
    expect((await get("/without/demo_ana")).status).toBe(404);
  });

  test("counts towards the same limit as everything else", async () => {
    allowed = 2;
    answers = Object.fromEntries(["a1", "a2", "a3"].map(u => [`/${u}/rss/`, diary(...films)]));
    for (const u of ["a1", "a2", "a3"]) await get(`/with/${u}`);
    expect(asked).toHaveLength(2);
    expect(await (await get("/with/a3")).text()).toBe(PAGE);
    expect((await get("/with/a1", "POST")).status).toBe(405);
  });
});

describe("/match/<person>/<friend>, as X, WhatsApp and Discord see it", () => {
  test("names, score, one film and that score's picture", async () => {
    answers = { "/demo_ana/rss/": diary(...films), "/demo_ben/rss/": diary(...films) };
    const res = await get("/match/demo_ana/demo_ben"), html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(res.headers.get("ETag")).toBeNull();
    const score = html.match(/<title>demo_ana × demo_ben: (\d+)% film taste match<\/title>/)![1];
    expect(meta(html, "og:title")).toBe(`demo_ana × demo_ben: ${score}% film taste match`);
    expect(meta(html, "og:description")).toBe("Both loved Perfect Days (2023). 5 films rated by both.");
    expect(meta(html, "og:image")).toBe(`https://example.test/score/${score}.png`);
    expect(meta(html, "og:image:height")).toBe("630");
    expect(meta(html, "og:image:alt")).toBe(`Film taste match: ${score}%.`);
    expect(meta(html, "og:url")).toBe("https://example.test/match/demo_ana/demo_ben");
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
    expect(meta(html, "twitter:title")).toBe("demo_ana × demo_ben both loved Perfect Days (2023)");
    const body = (page: string) => page.slice(page.indexOf("</head>"));
    expect(body(html)).toBe(body(PAGE)); // a browser too old to say it's one ends up here, and must get the same page
  });

  test("a group link shows the first friend, reads nobody else, and has the other names only in its own address", async () => {
    answers = { "/demo_ana/rss/": diary(...films), "/demo_ben/rss/": diary(...films), "/demo_cleo/rss/": diary(...films) };
    const html = await (await get("/match/demo_ana/demo_ben/demo_cleo/you_have_won_a_prize/jo-hn")).text();
    expect(meta(html, "og:title")).toContain("demo_ana × demo_ben:");
    expect(meta(html, "og:url")).toBe("https://example.test/match/demo_ana/demo_ben/demo_cleo/you_have_won_a_prize");
    expect(html.split("you_have_won")).toHaveLength(2);
    expect(asked).toHaveLength(2);
  });

  test("a sloppy link means the same people here as on the page", async () => {
    answers = { "/demo_ana/rss/": diary(...films), "/demo_ben/rss/": diary(...films) };
    const html = await (await get("/Match/@demo_ana/jo-hn/DEMO_ANA/%20demo_ben,f1/f1/f2/f3/f4/f5/f6/f7/f8/")).text();
    expect(meta(html, "og:title")).toContain("demo_ana × demo_ben:");
    expect(meta(html, "og:url")).toBe("https://example.test/match/demo_ana/demo_ben/f1/f2/f3/f4/f5/f6/f7");
  });

  test("film titles can't become part of the page", async () => {
    const nasty = "&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; $&amp; $1";
    answers = { "/demo_ana/rss/": diary([nasty, 5], ["Cats", 1]), "/demo_ben/rss/": diary([nasty, 5], ["Cats", 1]) };
    const html = await (await get("/match/demo_ana/demo_ben")).text();
    expect(html).not.toContain("<script>alert");
    expect(meta(html, "twitter:title")).toBe(`demo_ana × demo_ben both loved "><script>alert(1)</script> $& $1 (2023)`);
  });

  test("a missing, private, empty or broken diary gives the standard preview, with nothing from the address in it", async () => {
    answers = {
      "/demo_ana/rss/": diary(...films), "/demo_empty/rss/": diary(), "/demo_private/rss/": () => new Response("", { status: 403 }),
      "/demo_down/rss/": () => new Response("", { status: 503 }), "/demo_odd/rss/": () => new Response("<!doctype html>") };
    for (const friend of ["you_have_won_a_prize", "demo_empty", "demo_private", "demo_down", "demo_odd", "jo-hn", "%3Cb%3E", "%zz", "DEMO_ana", ""]) {
      const res = await get(`/match/demo_ana/${friend}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(await res.text(), friend).toBe(PAGE);
    }
    for (const path of ["/match/you_have_won_a_prize/demo_ana", "/match", "/match/", "/match/demo_ana"]) expect(await (await get(path)).text(), path).toBe(PAGE);
  });

  test("a flood of links from one visitor stops asking Letterboxd, and spoils nothing for anybody else", async () => {
    answers = { "/demo_ana/rss/": diary(...films), "/demo_ben/rss/": diary(...films), "/demo_cleo/rss/": diary(...films) };
    const flood = "203.0.113.66", standard = async (path: string, ip?: string) => (await (await get(path, "GET", ip)).text()) === PAGE;
    allowed = 6;
    expect(await standard("/match/demo_ana/demo_ben", flood)).toBe(false);
    for (let i = 0; i < 50; i++) await get(`/match/made_up_${i}/made_up_too_${i}`, "GET", flood);
    expect(asked).toHaveLength(6);
    expect((await get("/api/rss/demo_cleo", "GET", flood)).status).toBe(429); // the page and previews count together
    expect(await standard("/match/demo_ana/demo_ben", flood)).toBe(false); // we still have those diaries
    expect(await standard("/match/demo_ana/demo_cleo")).toBe(false); // somebody else, with a diary we have to ask for
  });

  test("HEAD gives the headers only, other methods are refused", async () => {
    answers = { "/demo_ana/rss/": diary(...films), "/demo_ben/rss/": diary(...films) };
    const head = await get("/match/demo_ana/demo_ben", "HEAD");
    expect([head.status, await head.text()]).toEqual([200, ""]);
    expect((await get("/match/demo_ana/demo_ben", "POST")).status).toBe(405);
  });
});
