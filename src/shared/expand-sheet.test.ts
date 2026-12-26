import { describe, expect, it } from "vitest";
import { fullCardConfig, opensInSheet } from "./expand-sheet";

describe("opensInSheet (#179)", () => {
  it("opens in place unless the sheet is asked for", () => {
    expect(opensInSheet(undefined)).toBe(false);
    expect(opensInSheet({ expand_on_tap: true })).toBe(false);
    expect(opensInSheet({ expand_on_tap: true, expand_mode: "inline" })).toBe(false);
    expect(opensInSheet({ expand_on_tap: true, expand_mode: "sheet" })).toBe(true);
  });
});

describe("fullCardConfig", () => {
  it("opens the full layout", () => {
    expect(fullCardConfig({ type: "x", layout: "row", expand_on_tap: true, expand_mode: "sheet" })).toEqual({
      type: "x", layout: "full", expand_on_tap: false, expand_mode: "inline",
    });
  });

  it("leaves a layout that means something else alone", () => {
    expect(fullCardConfig({ type: "x", size: "pill", layout: ["slider", "modes"] })).toMatchObject({ size: "full", layout: ["slider", "modes"] });
  });

  it("does not come folded", () => {
    expect(fullCardConfig({ type: "x", layout: "row", collapsible: true })).toMatchObject({ collapsible: false });
  });
});
