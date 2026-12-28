import { describe, expect, it } from "vitest";
import { fontScale, syncFontScale } from "./font-scale";

const SOURCES = import.meta.glob(["../**/*.ts", "!../translations/**"], { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

// Drawn in Home Assistant's edit dialog, not on a dashboard; and the tape, whose print is part of a drawing.
const EDITOR =
  /\/cassette\/|(-editor|\.test)\.ts$|\/(editor|editor-helpers|editor-chrome|ha-field-dress|m3-form|m3-frame|m3-editor|m3-chip-list|color-picker|card-picker|picker-tile)\.ts$/;

describe("font_scale", () => {
  it("every text size of a card follows it", () => {
    const fixed: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      if (EDITOR.test(file)) continue;
      for (const m of text.matchAll(/font-size:\s*([^;`]+);/g)) {
        const size = m[1];
        // em and inherit follow their parent; the clock face is drawn to the card's width.
        if (/^(0|[\d.]+em|inherit)$/.test(size) || /^\$\{unsafeCSS\(\w+_EM\)\}em$/.test(size)) continue;
        if (/--clock-(digit|cell|lock)/.test(size)) continue;
        if (!size.includes("--m3-font-scale")) fixed.push(`${file}: ${size}`);
      }
      for (const m of text.matchAll(/font: [^;`]*?\d+px[^;`]*;/g)) if (!m[0].includes("--m3-font-scale")) fixed.push(`${file}: ${m[0]}`);
    }
    expect(fixed).toEqual([]);
  });

  it("takes a factor within its range and nothing else", () => {
    expect(fontScale(1.15)).toBe(1.15);
    expect(fontScale("1.2")).toBe(1.2);
    expect(fontScale(3)).toBe(1.3);
    expect(fontScale(0.5)).toBe(0.85);
    for (const bad of [undefined, null, "", "115%", 0, -1, NaN, true]) expect(fontScale(bad)).toBeUndefined();
  });

  it("sets, changes and clears the host's own factor, and leaves the calendar to its own", () => {
    const props = new Map<string, string>();
    const host = (localName: string) =>
      ({
        localName,
        style: {
          getPropertyValue: (k: string) => props.get(k) ?? "",
          setProperty: (k: string, v: string) => props.set(k, v),
          removeProperty: (k: string) => props.delete(k),
        },
      }) as unknown as HTMLElement;
    syncFontScale(host("m3-battery-card"), 1.2);
    expect(props.get("--m3-font-scale")).toBe("1.2");
    syncFontScale(host("m3-battery-card"), undefined);
    expect(props.size).toBe(0);
    syncFontScale(host("m3-calendar-card"), 1.4);
    expect(props.size).toBe(0);
  });
});
