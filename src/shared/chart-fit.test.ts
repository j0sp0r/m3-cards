import { describe, expect, it } from "vitest";
import { fitLabels } from "./chart-fit";

const row = (n: number, column: number, width: number) =>
  Array.from({ length: n }, (_, i) => ({ center: column * (i + 0.5), width }));

describe("fitLabels", () => {
  it("shows every label that has room", () => {
    expect(fitLabels(row(7, 40, 20), 0, 280).every((l) => l.show && l.shift === 0)).toBe(true);
  });

  it("leaves out labels that would touch, and always keeps the last", () => {
    const fit = fitLabels(row(24, 14, 30), 0, 336);
    const shown = fit.map((l, i) => (l.show ? i : -1)).filter((i) => i >= 0);
    expect(shown[shown.length - 1]).toBe(23);
    for (let k = 1; k < shown.length; k++) expect((shown[k] - shown[k - 1]) * 14).toBeGreaterThanOrEqual(34 - 8);
    expect(shown.length).toBeGreaterThan(6);
  });

  it("pulls the outermost ones back inside", () => {
    const fit = fitLabels([{ center: 5, width: 30 }, { center: 195, width: 30 }], 0, 200);
    expect(fit).toEqual([{ show: true, shift: 10 }, { show: true, shift: -10 }]);
  });

  it("skips empty labels", () => {
    const fit = fitLabels([{ center: 5, width: 0 }, { center: 50, width: 20 }], 0, 100);
    expect(fit.map((l) => l.show)).toEqual([false, true]);
  });
});
