import { describe, expect, it } from "vitest";
import { swipesAway } from "./swipe-away";

describe("swipesAway", () => {
  it("needs a third of the row, 140 px at most", () => {
    expect(swipesAway(100, 0, 360)).toBe(false);
    expect(swipesAway(-130, 0, 360)).toBe(true);
    expect(swipesAway(141, 0, 900)).toBe(true);
  });
  it("takes a flick, but not one back", () => {
    expect(swipesAway(40, 0.8, 360)).toBe(true);
    expect(swipesAway(40, -0.8, 360)).toBe(false);
    expect(swipesAway(20, 2, 360)).toBe(false);
  });
});
