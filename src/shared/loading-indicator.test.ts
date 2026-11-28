import { describe, it, expect } from "vitest";
import { LOADER_PATHS } from "./loading-indicator";

describe("loading indicator shapes", () => {
  it("are seven, each with the same number of points, so SVG can morph between them", () => {
    expect(LOADER_PATHS.length).toBe(7);
    const counts = new Set(LOADER_PATHS.map((d) => d.split("L").length));
    expect(counts.size).toBe(1);
  });
  it("stay inside the 48 px box", () => {
    for (const d of LOADER_PATHS) {
      const nums = d.replace(/[MLZ]/g, " ").trim().split(/\s+/).map(Number);
      expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...nums)).toBeLessThanOrEqual(48);
    }
  });
});
