import { describe, expect, it } from "vitest";
import { DAY_S } from "./schedule";
import { miniArc, ringPoint, ringSector, turnOf } from "./schedule-ring";

describe("the ring", () => {
  it("has midnight on top and runs clockwise", () => {
    expect(turnOf(0, -1)).toBe(0);
    expect(turnOf(1, 0)).toBe(DAY_S / 4);
    expect(turnOf(-1, 0)).toBe((DAY_S * 3) / 4);
    const [x, y] = ringPoint(DAY_S / 4, 100);
    expect([Math.round(x), Math.round(y)]).toEqual([236, 136]);
  });
  it("takes the long way only for more than half a day", () => {
    expect(ringSector(0, DAY_S / 4)).toContain(" 0 0 1 ");
    expect(ringSector(0, DAY_S * 0.8)).toContain(" 0 1 1 ");
    expect(ringSector(0, DAY_S)).not.toContain("NaN");
    expect(miniArc(0, DAY_S)).toContain(" 0 1 1 ");
  });
});
