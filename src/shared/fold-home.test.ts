import { afterEach, describe, expect, it, vi } from "vitest";
import { homePath } from "./collapse-state";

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
