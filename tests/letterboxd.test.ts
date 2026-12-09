import { describe, expect, test } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { keyOf, norm, parseCSV, parseRSS, readZip, libraryFromExport, validUsername } from "../src/lib/letterboxd";

const fx = (p: string) => new URL(`./fixtures/${p}`, import.meta.url);

describe("letterboxd parsers (ported from ReelRecall)", () => {
  test("norm and keys", () => {
    expect(keyOf("The Lord of the Rings: The Fellowship of the Ring", 2001)).toBe("lord of the rings the fellowship of the ring|2001");
    expect(norm("Amélie")).toBe("amelie");
    expect(norm("Fast & Furious")).toBe("fast and furious");
  });

  test("CSV: quotes, commas, BOM; usernames", () => {
    const rows = parseCSV('﻿Name,Year,Review\n"Crouching Tiger, Hidden Dragon",2000,"He said ""wow"""\n');
    expect(rows[0]!.Name).toBe("Crouching Tiger, Hidden Dragon");
    expect(rows[0]!.Review).toBe('He said "wow"');
    expect(validUsername("dave") && !validUsername("../etc") && !validUsername("a b")).toBe(true);
  });

  test("demo export zip → library", async () => {
    const files = await readZip(readFileSync(fx("letterboxd-export-demo.zip")));
    expect(files).toHaveProperty("diary.csv");
    const { films, watchlist } = libraryFromExport(files);
    expect(Object.keys(films)).toHaveLength(18);
    const tm = films[keyOf("The Third Man", 1949)]!;
    expect(tm.rating).toBe(4.5); expect(tm.watched).toBe("2025-01-18"); expect(tm.review).toMatch(/zither/);
    expect(films[keyOf("Inception", 2010)]!.rewatch).toBe(true);
    expect(Object.keys(watchlist)).toHaveLength(3);
  });

  test("RSS: keeps diary films, drops lists and TV", () => {
    const items = parseRSS(readFileSync(fx("rss-demo.xml"), "utf8"));
    expect(items.every(i => i.title && i.year)).toBe(true);
    expect(items.some(i => i.title === "Adolescence" || i.title === "Comfort films")).toBe(false);
    const pd = items.find(i => i.title === "Perfect Days")!;
    expect(pd.rating).toBe(4.5); expect(pd.watched).toBe("2026-12-03"); expect(pd.review).toMatch(/toilets/);
    expect(items.find(i => i.title === "Anora")!.review).toBe("");
    expect(() => parseRSS("<html>nope</html>")).toThrow();
  });

  const REAL = process.env.REAL_RSS;
  test.skipIf(!REAL || !existsSync(REAL))("RSS: a real saved feed (set REAL_RSS)", () => {
    const items = parseRSS(readFileSync(REAL!, "utf8"));
    expect(items.length).toBeGreaterThanOrEqual(20);
    expect(items.every(i => /^\d{4}$/.test(i.year))).toBe(true);
  });
});
