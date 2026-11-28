import { describe, it, expect } from "vitest";
import { foldOnIdle } from "./collapse-state";

describe("foldOnIdle", () => {
  it("folds once, on the change from busy to idle, when asked for", () => {
    expect(foldOnIdle(true, true, false, false)).toBe(true);
  });
  it("leaves a card alone that is idle from the start, still busy, already folded or not asked", () => {
    expect(foldOnIdle(true, undefined, false, false)).toBe(false);
    expect(foldOnIdle(true, false, false, false)).toBe(false);
    expect(foldOnIdle(true, true, true, false)).toBe(false);
    expect(foldOnIdle(true, true, false, true)).toBe(false);
    expect(foldOnIdle(undefined, true, false, false)).toBe(false);
  });
});
