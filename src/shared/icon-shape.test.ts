import { describe, expect, it } from "vitest";
import { ICON_SHAPES, iconShapeCss, iconShapeSheetText, isIconShape } from "./icon-shape";
import { NO_ICON_SHAPE_CARDS } from "./appearance-editor";

const CARDS = import.meta.glob("../m3-*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("icon_shape", () => {
  it("every outline stays in its box and fills it", () => {
    for (const s of ICON_SHAPES) {
      const pts = [...iconShapeCss(s).matchAll(/(-?[\d.]+)% (-?[\d.]+)%/g)].map((m) => [Number(m[1]), Number(m[2])]);
      if (!pts.length) continue;
      const all = pts.flat();
      expect(Math.min(...all), s).toBeGreaterThanOrEqual(0);
      expect(Math.max(...all), s).toBeLessThanOrEqual(100);
      expect(Math.max(...all) - Math.min(...all), s).toBeGreaterThan(94);
      // The glyph is half the icon's size: its box has to stay inside.
      const near = Math.min(...pts.map(([x, y]) => Math.hypot(x - 50, y - 50)));
      expect(near, s).toBeGreaterThan(33);
    }
  });

  it("knows its shapes and nothing else", () => {
    expect(isIconShape("cookie_7")).toBe(true);
    expect(isIconShape("star")).toBe(false);
    expect(isIconShape(undefined)).toBe(false);
  });

  it("has one rule per shape", () => {
    expect(iconShapeSheetText().match(/m3-icon-shape="/g)?.length).toBe(ICON_SHAPES.length);
  });

  it("every card that offers it marks its icon", () => {
    const missing: string[] = [];
    for (const [file, text] of Object.entries(CARDS)) {
      const tag = /@customElement\("(m3-[a-z-]+-card(?:-mini)?)"\)/.exec(text)?.[1];
      if (!tag || file.endsWith(".test.ts")) continue;
      const marked = /\sm3-icon[\s>]|renderCardHeader\(|extends M3(Camera|Cover|Nas)Card/.test(text);
      if (marked === NO_ICON_SHAPE_CARDS.has(tag)) missing.push(tag);
    }
    expect(missing).toEqual([]);
  });

  it("an open card's own head takes the shape as the folded row does", () => {
    const bare = Object.entries(CARDS).flatMap(([file, text]) =>
      [...text.matchAll(/<div[^>]*data-fold-part="icon"/g)].filter((m) => !/\sm3-icon\s/.test(m[0])).map(() => file),
    );
    expect(bare).toEqual([]);
  });
});
