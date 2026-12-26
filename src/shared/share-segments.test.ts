import { describe, expect, it } from "vitest";
import { shareSegments } from "./share-segments";

const split = (values: number[], top = 7) => shareSegments(values, (v) => v, top);

describe("shareSegments", () => {
  it("sizes each row by its share of the total", () => {
    expect(split([27.3, 6.6]).map((s) => s.percent)).toEqual([81, 19]);
  });

  it("gathers the rows beyond the count in one segment without a row", () => {
    const segments = split([5, 4, 3, 2, 1], 3);
    expect(segments.map((s) => s.row)).toEqual([5, 4, 3, undefined]);
    expect(segments[3]).toMatchObject({ value: 3, percent: 20 });
  });

  it("has no extra segment when every row fits", () => {
    expect(split([2, 1], Infinity)).toHaveLength(2);
  });

  it("gives widths that add up to 100, however small the values", () => {
    const shares = split([0.05, 0.03]).map((s) => s.share);
    expect(shares[0] + shares[1]).toBeCloseTo(100);
  });

  it("is empty without consumption", () => {
    expect(split([])).toEqual([]);
    expect(split([0, 0])).toEqual([]);
  });
});
