import { describe, expect, it } from "vitest";
import { sheetsIn, stepsBack } from "./sheet-history";

describe("a sheet's step in the history", () => {
  it("counts its own entry and those opened from it", () => {
    const state = { root: true, m3Sheets: ["outer", "inner"] };
    expect(stepsBack(state, "inner")).toBe(1);
    expect(stepsBack(state, "outer")).toBe(2);
  });

  it("takes nothing out after a navigation", () => {
    expect(stepsBack({ root: true }, "outer")).toBe(0);
    expect(stepsBack(null, "outer")).toBe(0);
    expect(sheetsIn({ m3Sheets: "x" })).toEqual([]);
  });
});
