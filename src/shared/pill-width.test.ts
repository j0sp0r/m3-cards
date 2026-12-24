import { describe, expect, it } from "vitest";

const SOURCES = import.meta.glob("../m3-*-card.ts", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

// A pill is as wide as its content. `container-type: inline-size` takes the
// content out of that sum, so a pill that is a query container shrinks to its
// padding. The rule has to leave the pill out (`.card-inner:not(.compact)`).
const pillCards = Object.entries(SOURCES).filter(([, text]) => /\.card-inner\.compact\.pill|compact-host/.test(text));

describe("cards that can be a pill", () => {
  it("are found", () => {
    expect(pillCards.length).toBeGreaterThan(2);
  });

  it.each(pillCards)("%s: no bare .card-inner is a query container", (_file, text) => {
    const css = text.replace(/\/\*[\s\S]*?\*\//g, "");
    const bare = [...css.matchAll(/([^{}]*)\{[^{}]*container-type:\s*inline-size/g)]
      .map((m) => m[1].trim())
      .filter((selector) => selector.split(",").some((s) => s.trim() === ".card-inner"));
    expect(bare).toEqual([]);
  });
});
