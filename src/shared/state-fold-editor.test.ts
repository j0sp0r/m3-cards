import { describe, expect, it } from "vitest";
import { STATE_FOLD_OPTIONS } from "./appearance-editor";

// The editor offers these options per card; each card must actually read them,
// or the switch does nothing.
const SOURCES = import.meta.glob(["../m3-*-card.ts", "../m3-humidifier-card-mini.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("state and fold options in the editor", () => {
  for (const [type, opts] of Object.entries(STATE_FOLD_OPTIONS)) {
    const file = `../${type.replace("custom:", "")}.ts`;
    it(`${type} reads what its editor offers`, () => {
      // The system card is the NAS card with another source.
      const src = type === "custom:m3-system-card" ? SOURCES["../m3-nas-card.ts"] : SOURCES[file];
      expect(src, file).toBeTruthy();
      if (opts.shape) expect(src).toMatch(/stateRadius\(/);
      if (opts.fill) expect(src).toMatch(/stateFill\(/);
      if (opts.collapsible) expect(src).toMatch(/new CardFold\(/);
      if (opts.scroll) expect(src).toMatch(/easeAndReveal|new CardFold\(|ScrollReveal/);
      if (opts.idle) expect(src).toMatch(/foldOnIdle|new CardFold\(/);
    });
  }

  // And the other way round: a card that can scroll into view as it unfolds
  // has the switch for it, here or in its own editor.
  const EDITORS = import.meta.glob("../m3-*-card-editor.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  for (const [file, src] of Object.entries(SOURCES)) {
    if (!/new CardFold\(|scroll_on_expand/.test(src)) continue;
    const tag = file.slice(3, -3);
    it(`${tag} offers scroll_on_expand`, () => {
      const own = /scroll_on_expand/.test(EDITORS[`../${tag}-editor.ts`] ?? "");
      expect(own || STATE_FOLD_OPTIONS[`custom:${tag}`]?.scroll === true).toBe(true);
    });
  }
});
