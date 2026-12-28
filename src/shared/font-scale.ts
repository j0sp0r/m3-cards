// The size of a card's text (`font_scale`): a factor on every font size in the
// suite. A theme sets it for a whole dashboard with `m3-font-scale: 1.15`; a
// card's own setting wins.
//
// Every font size in a card is written `calc(13px * var(--m3-font-scale, 1))`,
// so there is nothing to do per card: the variable on the host reaches all of
// it, the detail sheet in its shadow root and the cards inside it included.
// Two exceptions, both in the CSS itself:
//  - nothing goes below 11px, Material 3's smallest role;
//  - figures from 24px up take half the step. They are readable as they are,
//    and at full size they would push the text beside them off the card.
// font-scale.test.ts keeps new sizes to the rule.

export const FONT_SCALE_VAR = "--m3-font-scale";
export const FONT_SCALE_MIN = 0.85;
export const FONT_SCALE_MAX = 1.3;
export const FONT_SCALE_STEP = 0.05;

/** The calendar card's `font_scale` is older and sizes its events alone (#48). */
export const OWN_FONT_SCALE_CARDS: ReadonlySet<string> = new Set(["m3-calendar-card"]);

/** The factor to use, or undefined when nothing usable is set. */
export function fontScale(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "" || typeof value === "boolean") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, n));
}

/**
 * Puts a card's own factor on its host; without one the theme's is inherited.
 * `held` is the theme's brought back into range (heldFontScale).
 */
export function syncFontScale(host: HTMLElement, configured: unknown, held?: number): void {
  const scale = (OWN_FONT_SCALE_CARDS.has(host.localName) ? undefined : fontScale(configured)) ?? held;
  const next = scale === undefined ? "" : String(scale);
  if (host.style.getPropertyValue(FONT_SCALE_VAR) === next) return;
  if (next) host.style.setProperty(FONT_SCALE_VAR, next);
  else host.style.removeProperty(FONT_SCALE_VAR);
}

/** What a card holds against a theme out of range (`m3-font-scale: 0` would hide all text); undefined when the theme's is fine. */
export function heldFontScale(host: HTMLElement): number | undefined {
  const own = host.style.getPropertyValue(FONT_SCALE_VAR);
  if (own) host.style.removeProperty(FONT_SCALE_VAR);
  const raw = getComputedStyle(host).getPropertyValue(FONT_SCALE_VAR).trim();
  if (own) host.style.setProperty(FONT_SCALE_VAR, own);
  if (raw === "") return undefined;
  const scale = fontScale(raw) ?? 1;
  return scale === Number(raw) ? undefined : scale;
}

/** The factor in force on a card, for the few that place text by its width. */
export function fontScaleOf(host: HTMLElement): number {
  if (!host.isConnected || typeof getComputedStyle !== "function") return 1;
  return fontScale(getComputedStyle(host).getPropertyValue(FONT_SCALE_VAR).trim()) ?? 1;
}

/**
 * Declares the variable as a number. Undeclared, a theme's `m3-font-scale: 115%`
 * would make every `calc()` invalid and drop all text to the page's size.
 */
export function installFontScale(): void {
  if (typeof CSS === "undefined" || typeof CSS.registerProperty !== "function") return;
  try {
    CSS.registerProperty({ name: FONT_SCALE_VAR, syntax: "<number>", inherits: true, initialValue: "1" });
  } catch {
    // Declared already: the bundle is on the page twice.
  }
}
