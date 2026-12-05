import { afterEach, describe, expect, it, vi } from "vitest";
import { hubSpeed, livePosition, progressOf, reelRadii, REEL_R0, REEL_R1 } from "./geometry";
import { ageOf, coverFilter, inkOpacity, paperPath, seedOf, stains } from "./label-aging";
import { cacheKey, localYear, lookupUrl, lookupYear, parseYear, resetLookupSession, yearFromResponse } from "./year-source";

describe("reels", () => {
  it("start full on the left and end full on the right", () => {
    expect(reelRadii(0).left).toBeCloseTo(REEL_R1);
    expect(reelRadii(0).right).toBeCloseTo(REEL_R0);
    expect(reelRadii(1).left).toBeCloseTo(REEL_R0);
    expect(reelRadii(1).right).toBeCloseTo(REEL_R1);
  });
  it("keep the tape's area constant", () => {
    for (const p of [0, 0.2, 0.5, 0.9]) {
      const { left, right } = reelRadii(p);
      expect(left * left + right * right).toBeCloseTo(REEL_R0 * REEL_R0 + REEL_R1 * REEL_R1);
    }
  });
  it("turn the full hub slowly and the empty one fast, and swap over the track", () => {
    const start = reelRadii(0.1);
    expect(hubSpeed(start.left)).toBeLessThan(hubSpeed(start.right));
    const end = reelRadii(0.9);
    expect(hubSpeed(end.left)).toBeGreaterThan(hubSpeed(end.right));
  });
  it("clamp nonsense progress", () => {
    expect(reelRadii(Number.NaN)).toEqual(reelRadii(0));
    expect(progressOf(30, 0)).toBe(0);
    expect(progressOf(90, 60)).toBe(1);
  });
  it("carry the position forward while playing, not while paused", () => {
    const at = "2026-12-05T20:00:00Z";
    const now = new Date(at).getTime() + 10_000;
    expect(livePosition(30, at, true, now)).toBeCloseTo(40);
    expect(livePosition(30, at, false, now)).toBe(30);
    expect(livePosition(30, at, true, now, 35)).toBe(35);
  });
});

describe("aging", () => {
  it("goes from 0 to 1 over sixty years, 0 without a year", () => {
    expect(ageOf(2026, 2026)).toBe(0);
    expect(ageOf(1996, 2026)).toBeCloseTo(0.5);
    expect(ageOf(1950, 2026)).toBe(1);
    expect(ageOf(undefined, 2026)).toBe(0);
  });
  it("is the same pattern for the same album", () => {
    const s = seedOf("Depeche Mode|Violator");
    expect(stains(s, 0.6, 260, 34)).toEqual(stains(seedOf("Depeche Mode|Violator"), 0.6, 260, 34));
    expect(paperPath(s, 0.6, 0, 0, 100, 30)).toBe(paperPath(s, 0.6, 0, 0, 100, 30));
    expect(stains(s, 0.6, 260, 34)).not.toEqual(stains(seedOf("Other|Album"), 0.6, 260, 34));
  });
  it("leaves a new label clean and straight", () => {
    expect(stains(1, 0, 100, 30)).toEqual([]);
    expect(paperPath(1, 0, 0, 0, 120, 30)).not.toMatch(/\.\d*[1-9]/);
    expect(coverFilter(0)).toBe("none");
  });
  it("keeps the ink readable", () => {
    expect(inkOpacity(1)).toBeGreaterThanOrEqual(0.85);
  });
});

// The suite runs in node, which has no localStorage: a small map stands in.
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
});

describe("year", () => {
  afterEach(() => {
    resetLookupSession();
    localStorage.clear();
  });
  it("reads plausible years only", () => {
    expect(parseYear("1990-03-19")).toBe(1990);
    expect(parseYear(1979)).toBe(1979);
    expect(parseYear("Track 7")).toBeUndefined();
    expect(parseYear(1800)).toBeUndefined();
    expect(parseYear("31990")).toBeUndefined();
  });
  it("takes the setting, an attribute, an entity, or the player's own", () => {
    const hass = { states: { "sensor.year": { state: "1984" } } } as never;
    expect(localYear(1971, {}, hass)).toBe(1971);
    expect(localYear("attribute:album_year", { album_year: "2001" }, hass)).toBe(2001);
    expect(localYear("sensor.year", {}, hass)).toBe(1984);
    expect(localYear(undefined, { media_album_release_date: "1997-05-21" }, hass)).toBe(1997);
    expect(localYear(undefined, {}, hass)).toBeUndefined();
  });
  it("builds the lookups and reads their answers", () => {
    expect(lookupUrl("itunes", "Air", "Moon Safari")).toContain("itunes.apple.com/search?term=Air%20Moon%20Safari");
    expect(lookupUrl("musicbrainz", "Air", "Moon Safari")).toContain("musicbrainz.org/ws/2/release-group/");
    expect(lookupUrl("none", "a", "b")).toBeUndefined();
    expect(yearFromResponse("itunes", { results: [{ releaseDate: "1998-01-16T08:00:00Z" }] })).toBe(1998);
    expect(yearFromResponse("musicbrainz", { "release-groups": [{ "first-release-date": "1998-01-16" }] })).toBe(1998);
  });
  it("asks nobody when off, and once per album when on", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ results: [{ releaseDate: "1998-01-16" }] })));
    expect(await lookupYear("none", "Air", "Moon Safari", fetcher as never)).toBeUndefined();
    expect(fetcher).not.toHaveBeenCalled();
    expect(await lookupYear("itunes", "Air", "Moon Safari", fetcher as never)).toBe(1998);
    expect(await lookupYear("itunes", "Air", "Moon Safari", fetcher as never)).toBe(1998);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(cacheKey("itunes", "Air", "Moon Safari"))).toBe("1998");
  });
  it("stays quiet when the lookup fails", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await lookupYear("musicbrainz", "A", "B", fetcher as never)).toBeUndefined();
    expect(await lookupYear("musicbrainz", "A", "B", fetcher as never)).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
