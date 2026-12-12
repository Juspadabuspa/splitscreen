// What a visitor goes through, from opening an address to sharing their own link. src/main.ts runs here in a pretend browser
// that gets its elements from the real index.html. The diaries are made up, and nothing is fetched.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const PAGE = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const plain = (html: string) => html.replace(/<\/?(b|span|small|a)\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

class Box {
  value = ""; textContent = ""; onclick: ((e: unknown) => void) | null = null;
  private html = ""; private heard: [string, (e: unknown) => void][] = [];
  constructor(readonly id: string, public hidden: boolean) {}
  get innerHTML() { return this.html; }
  set innerHTML(html: string) { this.html = html; this.textContent = plain(html); }
  addEventListener(type: string, fn: (e: unknown) => void) { this.heard.push([type, fn]); }
  fire(type: string, e: unknown) { for (const [t, fn] of this.heard) if (t === type) fn(e); if (type === "click") this.onclick?.(e); }
  focus() { focused = this.id; }
  scrollIntoView() { scrolled = this.id; }
  setAttribute() {}
  select() {}
}

// The drawing of the share image needs a real browser. What these tests look at is which link goes with it.
vi.mock("../src/card", async original => ({ ...(await original<typeof import("../src/card")>()), shareCard: async (_: unknown, __: unknown, ___: unknown, link: string) => { images.push(link); return "shared"; } }));

const diary = (...films: [title: string, stars: number][]) => () => new Response(`<?xml version='1.0'?><rss version="2.0"><channel>${films.map(([title, stars], i) =>
  `<item><guid isPermaLink="false">letterboxd-watch-${i}</guid><letterboxd:filmTitle>${title}</letterboxd:filmTitle><letterboxd:filmYear>2023</letterboxd:filmYear><letterboxd:memberRating>${stars}</letterboxd:memberRating></item>`).join("")}</channel></rss>`);
const trouble = (status: number, upstream: string) => () => new Response("", { status, headers: { "X-Upstream-Status": upstream } });
const taste: [string, number][] = [["Perfect Days", 5], ["Cats", 1], ["Her", 3], ["Dune", 4], ["Flow", 2.5]];

let boxes: Map<string, Box>, page: Box, focused: string, scrolled: string, reloads: number, instead: Box | null;
let asked: string[], copied: string[], images: string[], kept: Map<string, string>, feeds: Record<string, () => Response | Promise<Response>>;
const at = (id: string) => boxes.get(id)!;
const seen = (id: string) => (at(id).hidden ? "" : at(id).textContent);
const visible = () => [...boxes.values()].filter(b => !b.hidden).map(b => b.id);
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const storage = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });

// Opens an address the way a browser does: nothing on the page is left over from before, except what storage kept.
async function open(address: string) {
  const url = new URL(address, "https://example.test");
  boxes = new Map([...PAGE.matchAll(/<\w+ [^>]*?\bid="(\w+)"[^>]*>/g)].map(([tag, id]) => [id!, new Box(id!, /\shidden[\s>]/.test(tag))]));
  page = new Box("", false); focused = scrolled = ""; reloads = 0; instead = null; asked = []; copied = []; images = [];
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("document", { getElementById: (id: string) => boxes.get(id) ?? null, createElement: () => new Box("", false) });
  vi.stubGlobal("location", Object.assign(url, { reload: () => { reloads++; } }));
  vi.stubGlobal("history", { replaceState: (_: unknown, __: string, to: string) => { url.href = new URL(to, url.origin).href; } });
  vi.resetModules();
  await import("../src/main");
  await settle();
}
async function answer(values: Record<string, string>, button = "") {
  for (const [id, text] of Object.entries(values)) at(id).value = text;
  at("form").fire("submit", { preventDefault() {}, submitter: { id: button } });
  await settle();
}
// Presses a button the page drew itself, the first one or a later one. The click goes to the part of the page that holds it.
async function press(label: string, nth = 0) {
  for (const box of boxes.values()) {
    const found = !box.hidden && [...box.innerHTML.matchAll(/<button ([^>]*)>([^<]*)</g)].filter(m => m[2] === label)[nth];
    if (!found) continue;
    const attr = (name: string) => found[1]!.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
    const btn = Object.assign(new Box("", false), { dataset: { link: attr("data-link"), text: attr("data-text"), n: attr("data-n"), friend: attr("data-friend") }, removeAttribute() {}, replaceWith(box: Box) { instead = box; }, closest: (want: string) => (want === `button.${attr("class")}` ? btn : null) });
    box.fire("click", { target: btn });
    return settle();
  }
  throw new Error(`no such button on the page: ${label}`);
}
const change = () => { at("change").fire("click", {}); return settle(); };
// This person's diary only comes in when the test calls what this returns.
function late(name: string, what: () => Response) {
  let arrive = () => {};
  feeds[name] = () => new Promise(r => { arrive = () => r(what()); });
  return () => { arrive(); return settle(); };
}

beforeEach(() => {
  kept = new Map();
  feeds = { demo_ana: diary(...taste), demo_ben: diary(...taste), demo_cleo: diary(["Perfect Days", 1], ["Cats", 5], ["Her", 3], ["Dune", 2]), demo_dee: diary(["Playtime", 5]) };
  vi.stubGlobal("localStorage", storage());
  vi.stubGlobal("navigator", { clipboard: { writeText: async (text: string) => { copied.push(text); } } });
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return (feeds[url.replace("/api/rss/", "")] ?? trouble(404, "404"))();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("somebody's own link, /with/<name>", () => {
  test("a first visit asks for one name, shows the match, and then offers the visitor their own link", async () => {
    await open("/with/demo_ana");
    expect(seen("ask")).toBe("How alike is your film taste to demo_ana's?");
    expect(visible()).toEqual(expect.arrayContaining(["form", "ask", "me"]));
    for (const id of ["others", "alone", "who", "results", "next"]) expect(at(id).hidden, id).toBe(true);
    expect(focused).toBe("me");

    await answer({ me: "@demo_ben" });
    expect(seen("results")).toContain("demo_ben × demo_ana");
    expect(at("form").hidden).toBe(true);
    expect(at("you").textContent).toBe("demo_ben");
    expect(seen("next")).toContain("Your own link");
    expect(seen("next")).toContain("example.test/with/demo_ben");
    await press("Share my link");
    expect(copied).toEqual(["https://example.test/with/demo_ben"]);
  });

  test("the next visit needs no typing", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    await open("/with/demo_cleo");
    expect(seen("results")).toContain("demo_ben × demo_cleo");
    expect(at("form").hidden).toBe(true);
    expect(at("who").hidden).toBe(false);
    expect(asked.sort()).toEqual(["/api/rss/demo_ben", "/api/rss/demo_cleo"]);
  });

  test("the page scrolls to the line with your name, not past it: maybe it isn't your phone", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    expect(scrolled).toBe("who");
    await open("/with/demo_ana");
    expect(scrolled).toBe("who");
    await open("/");
    await answer({ friends: "demo_ana" });
    expect(scrolled).toBe("results"); // it's below the form there
  });

  test("\"Not you? Change\" forgets the name and asks again", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    await change();
    expect(location.pathname).toBe("/with/demo_ana");
    expect(kept.size).toBe(0);
    for (const id of ["who", "results", "next", "fine"]) expect(at(id).hidden, id).toBe(true);
    expect([at("form").hidden, at("me").value, focused]).toEqual([false, "", "me"]);
    await answer({ me: "demo_cleo" });
    expect(seen("results")).toContain("demo_cleo × demo_ana");
    await open("/with/demo_ben");
    expect(seen("results")).toContain("demo_cleo × demo_ben");
  });

  test("pressing it while a diary is still being read doesn't bring the old name back", async () => {
    await open("/");
    await answer({ me: "demo_ben" }, "own");
    const arrive = late("demo_ana", diary(...taste));
    await answer({ me: "demo_ben", friends: "demo_ana" });
    await change();
    await arrive();
    expect([kept.size, at("results").hidden, at("who").hidden]).toEqual([0, true, true]);
  });

  test("pressing it before we know that the link can't work: the next person still hears that", async () => {
    kept.set("splitscreen.you", "demo_ben");
    const arrive = late("nobody_here", trouble(404, "404"));
    await open("/with/nobody_here");
    await change();
    await arrive();
    expect(at("notice").textContent).toContain("This link can't compare you with nobody_here");
  });

  test("a late first answer about the owner doesn't wipe the result that's there by then", async () => {
    const arrive = late("demo_ana", trouble(502, "503"));
    await open("/with/demo_ana");
    feeds.demo_ana = diary(...taste);
    await answer({ me: "demo_ben" });
    await arrive();
    expect([at("results").hidden, at("status").textContent]).toEqual([false, ""]);
  });

  test("the Back button doesn't bring a forgotten name back", async () => {
    const back = () => page.fire("pageshow", { persisted: true }); // the browser shows the page just as it was left
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    back();
    expect(reloads).toBe(0);
    kept.clear(); // "Not you? Change" on another page
    back();
    expect(reloads).toBe(1);

    vi.stubGlobal("localStorage", null); // nothing to compare with, and starting afresh would lose the name
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    back();
    expect(reloads).toBe(0);
  });

  test("the owner opening it gets the link to share, not a comparison with themself", async () => {
    await open("/with/demo_ana");
    await answer({ me: "Demo_Ana" }); // on a new phone, say
    expect(at("results").hidden).toBe(true);
    expect(seen("next")).toContain("example.test/with/Demo_Ana");
    await open("/with/demo_ana");
    expect(at("form").hidden).toBe(true);
    expect(seen("next")).toContain("Your own link");
  });

  test("no public diary under that name, or an empty one: says so before asking anything, and the ordinary form takes over", async () => {
    feeds.demo_empty = diary();
    for (const [name, why] of [["nobody_here", "no public diary under that name"], ["demo_empty", "no films in that diary yet"]]) {
      await open(`/with/${name}`);
      expect(at("notice").textContent).toBe(`This link can't compare you with ${name}: ${why}. You can still compare with somebody else.`);
      for (const id of ["form", "others", "alone"]) expect(at(id).hidden, id).toBe(false);
      expect(at("ask").hidden).toBe(true);
      await answer({ me: "demo_ben", friends: "demo_cleo" });
      expect(seen("results")).toContain("demo_ben × demo_cleo");
      expect(at("notice").textContent).toBe("");
      expect(location.pathname).toBe("/match/demo_ben/demo_cleo");
      await open(`/with/${name}`); // and the same for somebody we know
      expect(at("notice").textContent).toContain(why);
      expect([at("form").hidden, at("me").value]).toEqual([false, "demo_ben"]);
      kept.clear();
    }
  });

  test.each([["new", ""], ["known", "demo_ben"]])("a refusal that may pass keeps the question, so pressing the button tries again: a %s visitor", async (_, name) => {
    if (name) kept.set("splitscreen.you", name);
    feeds.demo_ana = trouble(502, "503");
    await open("/with/demo_ana");
    expect(at("status").textContent).toBe("demo_ana: Letterboxd didn't answer [503], try again in a minute.");
    expect([at("form").hidden, at("ask").hidden, at("others").hidden, at("me").value]).toEqual([false, false, true, name]);
    feeds.demo_ana = diary(...taste);
    await answer({ me: "demo_ben" });
    expect(seen("results")).toContain("demo_ben × demo_ana");
    expect(at("status").textContent).toBe("");
  });

  test("a known visitor whose own diary can't be read gets the question, with their name still in it", async () => {
    await open("/");
    await answer({ me: "demo_ben" }, "own");
    feeds.demo_ben = trouble(502, "503");
    await open("/with/demo_ana");
    expect(at("status").textContent).toBe("demo_ben: Letterboxd didn't answer [503], try again in a minute.");
    expect([at("form").hidden, at("ask").hidden, at("me").value]).toEqual([false, false, "demo_ben"]);
    expect(kept.size).toBe(1);
  });

  test("the owner, when their own diary can't be read: says so, and doesn't ask how alike they are to themself", async () => {
    kept.set("splitscreen.you", "demo_ben");
    feeds.demo_ben = trouble(502, "503");
    await open("/with/demo_ben");
    expect(at("status").textContent).toBe("demo_ben: Letterboxd didn't answer [503], try again in a minute.");
    expect([at("ask").hidden, at("others").hidden, seen("next").includes("example.test/with/demo_ben")]).toEqual([true, false, true]);
  });

  test("a name whose diary is gone isn't kept, and gets no link to share", async () => {
    for (const [address, question] of [["/with/nobody_here", false], ["/with/demo_ana", true]] as const) {
      kept.set("splitscreen.you", "nobody_here"); // they have another name by now, say
      await open(address);
      expect(at("status").textContent).toBe("nobody_here: no public diary under that name.");
      expect([at("ask").hidden, at("others").hidden, at("me").value], address).toEqual([!question, question, "nobody_here"]);
      expect([kept.size, at("who").hidden, at("next").hidden], address).toEqual([0, true, true]);
    }
  });

  test("a link that can't work says so first, also when something's wrong with the visitor's own diary", async () => {
    kept.set("splitscreen.you", "nobody_here");
    feeds.demo_empty = diary();
    await open("/with/demo_empty");
    expect(at("notice").textContent).toContain("This link can't compare you with demo_empty: no films in that diary yet.");
    expect([at("others").hidden, at("status").textContent]).toEqual([false, ""]);
  });

  test("no films in common: says so, and still offers the visitor their own link", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_dee" });
    expect(seen("results")).toContain("No films in common in their recent diaries yet.");
    expect(seen("next")).toContain("example.test/with/demo_dee");
  });

  test.each([
    ["throws", () => Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new DOMException("blocked", "SecurityError"); } })],
    ["is null", () => vi.stubGlobal("localStorage", null)],
    ["is full", () => vi.stubGlobal("localStorage", { ...storage(), setItem() { throw new DOMException("full", "QuotaExceededError"); } })],
  ])("storage that %s: everything works for this visit, and the page doesn't promise to remember", async (_, block) => {
    block();
    await open("/with/demo_ana");
    expect(at("kept").textContent).toBe("This browser doesn't remember things for sites, so you'll type your name each time.");
    await answer({ me: "demo_ben" });
    expect(seen("results")).toContain("demo_ben × demo_ana");
    expect(seen("next")).toContain("example.test/with/demo_ben");
    await open("/with/demo_ana");
    expect([at("form").hidden, at("results").hidden]).toEqual([false, true]);
  });

  test("storage that starts refusing halfway doesn't get in the way of the result", async () => {
    await open("/with/demo_ana");
    localStorage.setItem = () => { throw new DOMException("blocked", "SecurityError"); };
    await answer({ me: "demo_ben" });
    expect(seen("results")).toContain("demo_ben × demo_ana");
    expect([at("you").textContent, at("next").hidden]).toEqual(["demo_ben", false]);
  });

  test("the visitor's name goes nowhere but into the request for their own diary", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    expect(location.href).toBe("https://example.test/with/demo_ana");
    expect(asked.filter(url => url.includes("demo_ben"))).toEqual(["/api/rss/demo_ben"]);
    expect([...kept.values()]).toEqual(["demo_ben"]);
  });
});

describe("whose name is remembered", () => {
  test("not one out of a result somebody shares; the visitor sees that result and is asked to join in", async () => {
    await open("/match/demo_ana/demo_ben");
    expect(seen("results")).toContain("demo_ana × demo_ben");
    expect(kept.size).toBe(0);
    expect([at("who").hidden, at("form").hidden, at("me").value]).toEqual([true, true, ""]); // the form is about you, not about them
    expect(at("next").innerHTML).toContain(`href="/with/demo_ana"`);
    expect(at("next").innerHTML).toContain(`href="/with/demo_ben"`);
    expect(seen("next")).toContain("How alike are you and…");
    expect(seen("next")).not.toContain("Your own link");
  });

  test("somebody who is in that result gets their own link there, whichever side they're on", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    await open("/match/demo_ana/demo_ben");
    expect(seen("next")).toContain("example.test/with/demo_ben");
    expect([at("you").textContent, at("form").hidden]).toEqual(["demo_ben", true]);
    await open("/match/demo_ana/demo_cleo");
    expect(seen("next")).not.toContain("Your own link");
    expect(at("you").textContent).toBe("demo_ben");
  });

  test("your own comparison comes back with the form filled in, so you can change it", async () => {
    await open("/");
    await answer({ me: "demo_ben", friends: "demo_ana demo_dee" });
    await open(location.pathname);
    expect([at("form").hidden, at("me").value, at("friends").value]).toEqual([false, "demo_ben", "demo_ana demo_dee"]);
    await answer({ friends: "demo_cleo" });
    expect(seen("results")).toContain("demo_ben × demo_cleo");
  });

  test("a shared result that can't be read: says why, and the ordinary page takes over", async () => {
    await open("/match/nobody_here/demo_ben");
    expect(at("notice").textContent).toBe("This result can't be shown. nobody_here: no public diary under that name.");
    expect([at("form").hidden, at("me").value, at("friends").value]).toEqual([false, "", ""]);
  });

  test("\"Not you? Change\" on somebody else's result gives the box to type your name in", async () => {
    await open("/");
    await answer({ me: "demo_cleo" }, "own");
    await open("/match/demo_ana/demo_ben");
    await change();
    expect(kept.size).toBe(0);
    expect([at("who").hidden, at("results").hidden, at("form").hidden, at("me").value, focused]).toEqual([true, true, false, "", "me"]);
  });

  test("\"Not you? Change\" takes the old name out of the address and away from the screen", async () => {
    await open("/");
    await answer({ me: "demo_ben" }, "own");
    expect(location.pathname).toBe("/with/demo_ben");
    await change();
    expect(location.pathname).toBe("/");
    await answer({ me: "demo_ben", friends: "demo_ana demo_cleo" });
    expect([location.pathname, at("guess").hidden]).toEqual(["/match/demo_ben/demo_ana/demo_cleo", false]);
    await change();
    expect([location.pathname, at("guess").hidden]).toEqual(["/", true]);
  });

  test("not a name without a diary, so a typo doesn't stick", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_bne" });
    expect(at("status").textContent).toBe("demo_bne: no public diary under that name.");
    expect(kept.size).toBe(0);
    expect(at("form").hidden).toBe(false);
  });

  test("something odd in storage is ignored", async () => {
    kept.set("splitscreen.you", "<img src=x>");
    await open("/with/demo_ana");
    expect([at("form").hidden, at("me").value]).toEqual([false, ""]);
  });
});

describe("the front page", () => {
  test("your name and friends' names still work, and end with your own link", async () => {
    await open("/");
    for (const id of ["form", "others", "alone"]) expect(at(id).hidden, id).toBe(false);
    for (const id of ["ask", "who", "next"]) expect(at(id).hidden, id).toBe(true);
    await answer({ me: "demo_ben", friends: "demo_ana" });
    expect(location.pathname).toBe("/match/demo_ben/demo_ana");
    expect(seen("results")).toContain("demo_ben × demo_ana");
    expect(seen("next")).toContain("example.test/with/demo_ben");
    expect([at("form").hidden, at("alone").hidden]).toEqual([false, true]); // no button for a link that's already there
  });

  test("two or more friends: guess first, then everybody ranked, then your own link", async () => {
    await open("/");
    await answer({ me: "demo_ben", friends: "demo_cleo demo_ana" });
    expect(at("results").hidden).toBe(true);
    expect(at("next").hidden).toBe(true);
    await press("demo_cleo");
    expect(seen("results")).toContain("You guessed demo_cleo. It's demo_ana.");
    expect(location.pathname).toBe("/match/demo_ben/demo_ana/demo_cleo");
    expect(at("next").hidden).toBe(false);
  });

  test("your own link without typing a friend, and only when it would work", async () => {
    await open("/");
    await answer({ me: "demo_bne" }, "own");
    expect(at("status").textContent).toContain("no public diary");
    expect(at("next").hidden).toBe(true);
    await answer({ me: "demo_ben" }, "own");
    expect(seen("next")).toContain("example.test/with/demo_ben");
    expect(location.pathname).toBe("/with/demo_ben"); // so the browser's own share button shares the right thing
    expect(focused).toBe("next");
  });

  test("nobody to compare with: says what to do, and leaves the rest of the page alone", async () => {
    await open("/");
    await answer({ me: "demo_ben" });
    expect(at("status").textContent).toBe("Add at least one friend's username, or get your own link instead.");
    expect([at("alone").hidden, asked]).toEqual([false, []]);
    await answer({ me: "demo_ben" }, "own");
    await answer({ me: "demo_ben" });
    expect(at("status").textContent).toContain("get your own link instead");
    expect([at("next").hidden, seen("next").includes("example.test/with/demo_ben")]).toEqual([false, true]); // it's right there
    await answer({ me: "demo_ben", friends: "demo_ana" });
    await answer({ me: "jo-hn" });
    expect(at("status").textContent).toContain("doesn't look right");
    expect(seen("results")).toContain("demo_ben × demo_ana");
  });

  test("when a known visitor's comparison fails, their own link is still there", async () => {
    kept.set("splitscreen.you", "demo_ben");
    feeds.demo_ben = trouble(502, "503");
    await open("/");
    await answer({ friends: "demo_ana" });
    expect(at("status").textContent).toContain("demo_ben: Letterboxd didn't answer [503]");
    expect(seen("next")).toContain("example.test/with/demo_ben");
    await answer({ me: "demo_bne" }); // a typo doesn't cost them the name we know
    expect([at("you").textContent, kept.size]).toEqual(["demo_ben", 1]);
  });

  test("a known visitor finds their name and link there, and nothing is fetched for that", async () => {
    await open("/with/demo_ana");
    await answer({ me: "demo_ben" });
    await open("/");
    expect(at("me").value).toBe("demo_ben");
    expect(at("you").textContent).toBe("demo_ben");
    expect(seen("next")).toContain("example.test/with/demo_ben");
    expect(at("alone").hidden).toBe(true);
    expect(asked).toEqual([]);
  });

  test("links from before 12 December keep working; other addresses say there's nothing there", async () => {
    await open("/?u=demo_ana&f=demo_ben,demo_cleo");
    await press("Skip");
    expect(seen("results")).toContain("demo_ana × demo_ben");
    expect(location.pathname + location.search).toBe("/match/demo_ana/demo_ben/demo_cleo");
    expect(kept.size).toBe(0);
    await open("/match/demo_ana/demo_ben?u=x1&f=y2"); // something an app added
    expect(seen("results")).toContain("demo_ana × demo_ben");
    for (const address of ["/nope", "/with", "/with/jo-hn", "/with/demo_ana/demo_ben", "/match/demo_ana", "/match/jo-hn/demo_ben", "/?u=jo-hn&f=demo_ben"]) {
      await open(address);
      expect(at("notice").textContent, address).toContain("There's nothing at that address.");
      expect(at("others").hidden, address).toBe(false);
    }
  });
});

describe("sharing", () => {
  test("a share image of your own match goes out with your own link, one of other people with the link to their match", async () => {
    await open("/match/demo_ana/demo_ben");
    await press("Save share image");
    expect(images).toEqual(["/match/demo_ana/demo_ben"]); // we don't know who's looking
    kept.set("splitscreen.you", "demo_cleo");
    await open("/match/demo_ana/demo_ben/demo_cleo");
    await press("Skip");
    await press("Save share image", 0);
    await press("Save share image", 1);
    expect(images).toEqual(["/match/demo_ana/demo_ben", "/with/demo_cleo"]);
  });

  test("on a phone your own link goes to the share sheet, and closing that does nothing else", async () => {
    const sheets: ShareData[] = [], share = vi.fn(async (data: ShareData) => { sheets.push(data); });
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    kept.set("splitscreen.you", "demo_ben");
    await open("/");
    await press("Share my link");
    share.mockRejectedValue(new DOMException("closed", "AbortError"));
    await press("Share my link");
    expect([sheets, copied]).toEqual([[{ text: "How alike is your film taste to mine?", url: "https://example.test/with/demo_ben" }], []]);
    share.mockRejectedValue(new DOMException("not now", "NotAllowedError"));
    await press("Share my link");
    expect(copied).toEqual(["https://example.test/with/demo_ben"]);
  });

  test("when the clipboard refuses, the link is there to copy by hand", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: async () => { throw new DOMException("no", "NotAllowedError"); } } });
    await open("/match/demo_ana/demo_ben");
    await press("Copy link");
    expect(instead!.value).toBe("https://example.test/match/demo_ana/demo_ben");
  });

  test("what 50% means is under every result, and only there", async () => {
    await open("/");
    expect(at("fine").hidden).toBe(true);
    await answer({ me: "demo_ben", friends: "demo_ana" });
    expect(at("fine").hidden).toBe(false);
    await answer({ friends: "nobody_here" });
    expect(at("fine").hidden).toBe(true);
  });
});
