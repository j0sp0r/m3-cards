import { describe, expect, it } from "vitest";
import { SURFACE_TONE, surfaceTone } from "./color-config";
import { TINT } from "./tokens";

const SOURCES = import.meta.glob("../**/*.ts", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

describe("surface tones", () => {
  it("builds a mix at a named level", () => {
    expect(surfaceTone("high")).toBe(
      "color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent)",
    );
    expect(SURFACE_TONE.low).toContain("4%");
  });

  // A background that mixes the text colour at a free 4–14 % is a surface
  // that skipped the scale. Lines (border, dashed) and stripe gradients are
  // allowed their own values.
  it("no background picks its own percentage", () => {
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      if (file.endsWith(".test.ts")) continue;
      const lines = text.split("\n");
      lines.forEach((line, i) => {
        if (!/var\(--primary-text-color\) (?:[4-9]|1[0-4])%/.test(line)) return;
        const near = lines.slice(Math.max(0, i - 4), i + 1).join("\n");
        if (/border|dashed|outline|shadow|gradient\(/.test(near)) return;
        if (/background/.test(near)) offenders.push(`${file}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  // tintOn / tintInk take their strength from the TINT scale; a bare number
  // up to 30 is a tint that skipped it.
  it("accent tints come from the TINT scale", () => {
    expect(Object.values(TINT)).toEqual([5, 8, 12, 16, 20, 28]);
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      if (file.endsWith(".test.ts") || file.endsWith("color-config.ts")) continue;
      for (const m of text.matchAll(/\btint(?:On|Ink)\(([^;]*?)\)/g)) {
        const args = m[1].split(",");
        const fourth = args[3]?.trim();
        if (fourth && /^\d+$/.test(fourth) && Number(fourth) <= 30) offenders.push(`${file}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
