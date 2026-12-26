import { afterEach, describe, expect, it, vi } from "vitest";
import { homePath } from "./collapse-state";
import { foldKey } from "./card-fold";

const SOURCES = import.meta.glob(["../**/*.ts", "!../**/*.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("the page a fold is remembered for", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stays the card's own after the dashboard moved on", () => {
    const card = {};
    vi.stubGlobal("location", { pathname: "/lovelace/devices" });
    expect(homePath(card)).toBe("/lovelace/devices");
    vi.stubGlobal("location", { pathname: "/lovelace/garden" });
    expect(homePath(card)).toBe("/lovelace/devices");
    expect(homePath({})).toBe("/lovelace/garden");
  });

  it("is what every folding card builds its key from", () => {
    const bad = Object.entries(SOURCES)
      .filter(([, s]) => /-folded:\$\{location\.pathname\}/.test(s))
      .map(([f]) => f);
    expect(bad).toEqual([]);
  });
});

describe("foldKey", () => {
  it("tells two charts of one meter apart", () => {
    expect(foldKey({ entity: "sensor.a", name: "Day" })).not.toBe(foldKey({ entity: "sensor.a", name: "Month" }));
  });
  it("falls back to what the card has", () => {
    expect(foldKey({ entity: "sensor.a" })).toBe("sensor.a");
    expect(foldKey({ name: "Day" })).toBe("Day");
    expect(foldKey({ entities: [{ entity: "sensor.b" }] })).toBe("sensor.b");
  });
});
