import { describe, expect, it } from "vitest";
import { knownSpans, splitGaps } from "./state-timeline";

const seg = (state: string, from: number, to: number) => ({ state, from, to });

describe("splitGaps", () => {
  it("takes unavailable, unknown and the time before the first record as gaps", () => {
    const out = splitGaps([seg("off", 30, 50), seg("unavailable", 50, 55), seg("unknown", 55, 60), seg("on", 60, 100)], 0, 100, 5);
    expect(out.gaps).toEqual([
      { from: 0, to: 30 },
      { from: 50, to: 60 },
    ]);
    expect(out.states).toEqual([seg("off", 30, 50), seg("on", 60, 100)]);
  });

  it("runs the state before a short dropout on, and joins it with the same state after", () => {
    const out = splitGaps([seg("home", 0, 40), seg("unavailable", 40, 41), seg("home", 41, 80), seg("unavailable", 80, 82), seg("away", 82, 100)], 0, 100, 5);
    expect(out.gaps).toEqual([]);
    expect(out.states).toEqual([seg("home", 0, 82), seg("away", 82, 100)]);
  });

  it("closes a short gap at either end, and is one gap where nothing is known", () => {
    expect(splitGaps([seg("on", 2, 97), seg("unavailable", 97, 100)], 0, 100, 5)).toEqual({ states: [seg("on", 0, 100)], gaps: [] });
    expect(splitGaps([seg("unavailable", 0, 100)], 0, 100, 5)).toEqual({ states: [], gaps: [{ from: 0, to: 100 }] });
    expect(splitGaps([], 0, 100, 200)).toEqual({ states: [], gaps: [{ from: 0, to: 100 }] });
  });
});

describe("knownSpans", () => {
  it("is what the gaps leave", () => {
    expect(knownSpans([{ from: 0, to: 30 }, { from: 50, to: 60 }], 0, 100)).toEqual([{ from: 30, to: 50 }, { from: 60, to: 100 }]);
    expect(knownSpans([], 0, 100)).toEqual([{ from: 0, to: 100 }]);
  });
});
