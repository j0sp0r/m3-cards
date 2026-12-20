import { describe, expect, it } from "vitest";
import { RADIUS, SHAPE } from "./tokens";

const SOURCES = import.meta.glob("../**/*.ts", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

const onScale = (n: number): boolean => (SHAPE as readonly number[]).includes(n);
// 1–3px corners round hairlines, bars and dots; 999 and up is "full".
const exempt = (n: number): boolean => n <= 3 || n >= 999;

describe("shape scale", () => {
  it("every CSS corner sits on the M3 shape scale or is a pill", () => {
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      if (file.endsWith(".test.ts")) continue;
      for (const m of text.matchAll(/border-radius: (\d+)px;/g)) {
        const n = Number(m[1]);
        if (onScale(n) || exempt(n)) continue;
        // A radius of half the element's own height or width is the full step.
        const start = text.lastIndexOf("{", m.index);
        const end = text.indexOf("}", m.index);
        const box = /(?<![-\w])(?:height|width): (\d+)px/.exec(text.slice(start, end));
        if (box && n * 2 >= Number(box[1]) - 2) continue;
        offenders.push(`${file}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("const.ts radii sit on the scale or are half their element", () => {
    const text = SOURCES["../const.ts"];
    const nums = new Map<string, number>();
    for (const m of text.matchAll(/^export const ([A-Z0-9_]+) = (\d+);/gm)) nums.set(m[1], Number(m[2]));
    const offenders: string[] = [];
    for (const [name, n] of nums) {
      if (!name.includes("RADIUS") || onScale(n) || exempt(n)) continue;
      const base = name.replace(/_RADIUS(_[A-Z]+)*$/, "");
      const pill = [...nums].some(
        ([k, v]) => k.startsWith(base + "_") && /_(HEIGHT|SIZE|WIDTH|DIAMETER|BOX)$/.test(k) && n * 2 >= v - 2,
      );
      if (!pill) offenders.push(`${name} = ${n}`);
    }
    expect(offenders).toEqual([]);
  });

  it("the shared radius tokens are on the scale", () => {
    const off = Object.entries(RADIUS).filter(([, v]) => !onScale(v));
    expect(off).toEqual([]);
  });
});
