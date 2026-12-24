import { describe, expect, it } from "vitest";
import { STATE_LAYER_CSS } from "./state-layer";

const SOURCES = import.meta.glob(["../*.ts", "../aquarium/*.ts", "./*.ts", "!../**/*.test.ts", "!./*.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("state layer", () => {
  it("hovers only with a hovering pointer, and stays below every card rule", () => {
    expect(STATE_LAYER_CSS).toMatch(/@media \(hover: hover\)/);
    // Every selector is inside :where(), so a card's own rule always wins.
    const css = STATE_LAYER_CSS.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const rule of css.match(/^[^@{}\n][^{}]*\{/gm) ?? []) {
      expect(rule.trim().startsWith(":where(")).toBe(true);
    }
  });
  it("uses 8 % for hover and 10 % for focus and press", () => {
    expect(STATE_LAYER_CSS).toMatch(/:hover\)[^}]*currentColor 8%/);
    expect(STATE_LAYER_CSS).toMatch(/:focus-visible\)[^}]*currentColor 10%/);
    expect(STATE_LAYER_CSS).toMatch(/:active\)[^}]*currentColor 10%/);
  });
  it("rounds what has no corners of its own, and leaves a control around the pressed one alone", () => {
    expect(STATE_LAYER_CSS).toMatch(/:not\(ha-card\)[^}]*border-radius: 16px/);
    expect(STATE_LAYER_CSS).toMatch(/:has\([^}]*:active\)\) \{ box-shadow: none/);
    // The exception comes after the layer it takes back: neither has any specificity.
    expect(STATE_LAYER_CSS.indexOf("box-shadow: none")).toBeGreaterThan(STATE_LAYER_CSS.lastIndexOf("currentColor 10%"));
  });
  it("stays off headers and text blocks, which have no surface to tint", () => {
    let seen = 0;
    for (const [file, source] of Object.entries(SOURCES)) {
      for (const [tag] of source.matchAll(/class="(?:m3-header|header|hero-temp|text-block|c-main)[ "](?:(?!<|">\s)[\s\S]){0,240}?role=(?:"button"|\$\{[^}]*"button")/g)) {
        seen++;
        expect(tag, file).toContain("m3-no-state");
      }
    }
    expect(seen).toBeGreaterThan(10);
  });
});
