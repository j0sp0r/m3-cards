import { describe, expect, it } from "vitest";
import { foldLine, foldNumber, midSentence } from "./folded-row";

const CARDS = import.meta.glob("../m3-*-card.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("the folded row", () => {
  it("shortens a figure to about three digits", () => {
    expect(foldNumber(342.75, "de")).toBe("343");
    expect(foldNumber(11.42, "de")).toBe("11,4");
    expect(foldNumber(0.21, "de")).toBe("0,21");
    expect(foldNumber(-12.34, "en")).toBe("-12.3");
    expect(foldNumber(24.6, "en", 0)).toBe("25");
  });

  it("joins only what there is", () => {
    expect(foldLine("Ready", undefined, "", "5G")).toBe("Ready · 5G");
  });

  it("puts a phrase after another", () => {
    expect(midSentence("Seit 19 Std.", "de")).toBe("seit 19 Std.");
    expect(midSentence(undefined, "de")).toBeUndefined();
  });

  it("no pill hides the chevron: a card folds from its own arrow", () => {
    const bad = Object.entries(CARDS)
      .filter(([, s]) => /class="(battery|power-pill|done-pill)[^"]*pill-toggle/.test(s))
      .map(([f]) => f);
    expect(bad).toEqual([]);
  });
});
