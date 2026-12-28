import { describe, expect, it } from "vitest";
import { isLongNames, isNameClass, slideAt } from "./long-names";

describe("long names", () => {
  it("wait, slide to the end, wait, and slide back", () => {
    // 60 px at 30 px a second: two seconds each way.
    expect(slideAt(0, 60, "slide")).toEqual({ at: 0, rest: 5000 });
    expect(slideAt(6000, 60, "slide").at).toBeCloseTo(30);
    expect(slideAt(7500, 60, "slide")).toEqual({ at: 60, rest: 1000 });
    expect(slideAt(9500, 60, "slide").at).toBeCloseTo(30);
    expect(slideAt(10500, 60, "slide")).toEqual({ at: 0, rest: 5000 });
  });

  it("once is over after one way there and back", () => {
    expect(slideAt(1200 + 1000, 60, "once").at).toBeCloseTo(30);
    expect(slideAt(1200 + 2000 + 1500 + 2000, 60, "once")).toEqual({ at: 0 });
    expect(slideAt(1e7, 60, "once")).toEqual({ at: 0 });
  });

  it("moves names, not readings", () => {
    for (const c of ["name", "tile-name", "m3-subtitle", "row-name", "mode-label", "area-name"]) expect(isNameClass(c)).toBe(true);
    for (const c of ["tile-value", "tile-label value", "state-text", "tunit", "row-value on", "chip"]) expect(isNameClass(c)).toBe(false);
  });

  it("knows its three modes", () => {
    expect(["cut", "once", "slide", "marquee", undefined, true].map(isLongNames)).toEqual([true, true, true, false, false, false]);
  });
});
