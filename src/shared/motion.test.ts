import { describe, expect, it } from "vitest";
import { SPRINGS, SPRING_TOKENS, springCssVars, springDurationMs, springLinear, springProgress, springTransition } from "./motion";

describe("springs", () => {
  it("uses M3's published tokens", () => {
    // Android: material-components Motion.md (standard), Compose ExpressiveMotionTokens.
    expect(SPRINGS.standard["default-spatial"]).toEqual({ damping: 0.9, stiffness: 700 });
    expect(SPRINGS.expressive["fast-spatial"]).toEqual({ damping: 0.6, stiffness: 800 });
    expect(SPRINGS.expressive["default-spatial"]).toEqual({ damping: 0.8, stiffness: 380 });
    expect(SPRINGS.expressive["slow-spatial"]).toEqual({ damping: 0.8, stiffness: 200 });
    expect(SPRINGS.expressive["default-effects"]).toEqual(SPRINGS.standard["default-effects"]);
  });

  it("starts at 0 and settles at 1", () => {
    for (const scheme of ["standard", "expressive"] as const) {
      for (const token of SPRING_TOKENS) {
        const p = SPRINGS[scheme][token];
        expect(springProgress(p, 0)).toBeCloseTo(0, 6);
        expect(Math.abs(springProgress(p, springDurationMs(p) / 1000) - 1)).toBeLessThan(0.003);
      }
    }
  });

  it("effects never overshoot; expressive spatial does", () => {
    const peak = (p: { damping: number; stiffness: number }) => {
      const d = springDurationMs(p) / 1000;
      let max = 0;
      for (let i = 0; i <= 500; i++) max = Math.max(max, springProgress(p, (d * i) / 500));
      return max;
    };
    for (const token of ["fast-effects", "default-effects", "slow-effects"] as const) {
      expect(peak(SPRINGS.expressive[token])).toBeLessThanOrEqual(1);
    }
    expect(peak(SPRINGS.expressive["fast-spatial"])).toBeGreaterThan(1.05);
  });

  it("settle times stay in the range cards move in", () => {
    const ms = (scheme: "standard" | "expressive", token: (typeof SPRING_TOKENS)[number]) => springDurationMs(SPRINGS[scheme][token]);
    expect(ms("standard", "default-spatial")).toBeGreaterThan(250);
    expect(ms("standard", "default-spatial")).toBeLessThan(400);
    expect(ms("expressive", "default-spatial")).toBeLessThan(550);
    expect(ms("expressive", "fast-effects")).toBeLessThan(200);
  });

  it("traces the curve as a linear() easing ending at 1", () => {
    const css = springLinear(SPRINGS.expressive["default-spatial"]);
    expect(css.startsWith("linear(0, ")).toBe(true);
    expect(css.endsWith(", 1)")).toBe(true);
  });

  it("falls back to the bezier without linear() support, same duration", () => {
    const vars = springCssVars("expressive", false);
    expect(vars["--m3-spring-default-spatial"]).toMatch(/^cubic-bezier/);
    expect(vars["--m3-spring-default-spatial-ms"]).toBe(`${springDurationMs(SPRINGS.expressive["default-spatial"])}ms`);
  });

  it("writes transitions through the published variables", () => {
    expect(springTransition(["height"], "default-spatial")).toMatch(
      /^height var\(--m3-spring-default-spatial-ms, \d+ms\) var\(--m3-spring-default-spatial, cubic-bezier/,
    );
  });
});
