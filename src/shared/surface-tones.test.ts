import { describe, expect, it } from "vitest";
import { SURFACE_TONE, surfaceTone } from "./color-config";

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
});
