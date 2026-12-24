export type Lang = "de" | "en" | "fr" | "nl-BE" | "pl" | "pt-PT" | "uk" | "zh";

/** The built-in language that serves a language tag of Home Assistant. */
export function resolveLang(language?: string): Lang {
  const normalized = language?.toLowerCase();
  if (normalized?.startsWith("de")) return "de";
  if (normalized?.split("-", 1)[0] === "fr") return "fr";
  // Home Assistant offers Dutch as plain "nl"; the Belgian translation serves
  // every Dutch tag, since it reads far better to a Dutch speaker than English.
  if (normalized?.split("-", 1)[0] === "nl") return "nl-BE";
  if (normalized?.split("-", 1)[0] === "pl") return "pl";
  // Home Assistant uses "pt" for European Portuguese and "pt-BR" for Brazilian
  // Portuguese. The one table serves both: closer to a Brazilian reader than English.
  if (normalized?.split("-", 1)[0] === "pt") return "pt-PT";
  // Simplified and traditional Chinese share the one table: it is written in
  // simplified characters, which every Chinese reader parses, and a machine
  // conversion to traditional would be worse than no conversion at all.
  if (normalized?.split("-", 1)[0] === "zh") return "zh";
  return normalized?.split("-", 1)[0] === "uk" ? "uk" : "en";
}

/**
 * Fired on `window` by a translation module after it has filled in
 * `window.m3CardsTranslations`. Every card listens for it and re-renders
 * (shared/templated-card.ts), so translations that arrive after the first
 * render still show without a page reload.
 *
 * An event rather than a setter on the registry: a setter can only be
 * installed once the bundle has run, and the translation module may well run
 * first — an assignment made before the setter exists would never be seen.
 * Reading at call time plus one event works in either order.
 */
export const TRANSLATIONS_LOADED_EVENT = "m3-cards-translations-loaded";
