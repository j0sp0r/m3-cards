import { formatNumber } from "./shared/formatting";
import type { HomeAssistant } from "./types";
import en from "./translations/en";
import { resolveLang, type Lang } from "./translations/resolve-lang";
import { TRANSLATIONS_LOADED_EVENT, editorTablesMissing, loadEditorLanguage, loadLanguage, tables } from "./translations/tables";

export { resolveLang, TRANSLATIONS_LOADED_EVENT };
export type { Lang };

export type TranslationKey = keyof typeof en;

// English ships with the cards in every build; in the split one it is the only
// language here from the start.
tables.en = { ...en, ...tables.en };

/**
 * A user-supplied translation map: any subset of the built-in keys. Keys it
 * leaves out fall back to the built-in strings.
 */
export type CustomTranslations = Partial<Record<TranslationKey, string>>;

/**
 * Translations supplied from outside the bundle, keyed by language tag
 * (`nl`, `nl-BE`, `fr`, …).
 *
 * A small module registered as its own Lovelace resource can add a language
 * or override the wording in a language shipped with the bundle:
 *
 *   window.m3CardsTranslations = { ...window.m3CardsTranslations, nl: { energy_weekday_today: "Vandaag" } };
 *   window.dispatchEvent(new Event("m3-cards-translations-loaded"));
 *
 * Lovelace resources load in parallel and in no fixed order, so the registry
 * is read on every call rather than once at import: whichever module runs
 * first, the next render picks it up. The event covers the other order — the
 * cards already rendered in English before the translations arrived — see
 * TRANSLATIONS_LOADED_EVENT.
 */
export type CustomTranslationRegistry = Record<string, CustomTranslations | undefined>;

declare global {
  interface Window {
    m3CardsTranslations?: CustomTranslationRegistry;
  }
}

/**
 * The user's string for this key, if any: the full tag first (`nl-BE`), then
 * its base language (`nl`). Anything that is not a string — a typo'd nested
 * object, a number, `null` — is ignored rather than rendered.
 */
function customString(key: TranslationKey, language?: string): string | undefined {
  if (!language) return undefined;
  const registry = (globalThis as { m3CardsTranslations?: unknown }).m3CardsTranslations;
  if (!registry || typeof registry !== "object") return undefined;
  const maps = registry as Record<string, unknown>;
  const base = language.split("-")[0].toLowerCase();
  for (const tag of language === base ? [base] : [language, base]) {
    const map = maps[tag];
    if (!map || typeof map !== "object") continue;
    const value = (map as Record<string, unknown>)[key];
    if (typeof value === "string") return value;
  }
  return undefined;
}

export function localize(key: TranslationKey, language?: string): string {
  const custom = customString(key, language);
  if (custom !== undefined) return custom;
  return builtIn(resolveLang(language), key) ?? builtIn("en", key) ?? key;
}

/**
 * A built-in language's text for a key.
 *
 * In the split build (tables-split.ts) a language arrives a moment after it
 * was first asked for, and the editors' texts only with the first editor. So
 * asking here is also what fetches them: the caller gets English meanwhile,
 * and TRANSLATIONS_LOADED_EVENT renders the cards again.
 */
function builtIn(lang: Lang, key: string): string | undefined {
  if (!tables[lang]) void loadLanguage(lang);
  const own = (tables[lang] as Record<string, string | undefined> | undefined)?.[key];
  if (own === undefined && editorTablesMissing(lang) && key.startsWith("editor_")) void loadEditorLanguage(lang);
  return own;
}

/** One language's own text for a key, or undefined: no English fallback. */
function ownString(key: string, lang: Lang, language?: string): string | undefined {
  const custom = customString(key as TranslationKey, language);
  if (custom !== undefined) return custom;
  return builtIn(lang, key);
}

const pluralRules = new Map<string, Intl.PluralRules>();
function pluralCategory(lang: string, n: number): Intl.LDMLPluralRule {
  let rules = pluralRules.get(lang);
  if (!rules) {
    try {
      rules = new Intl.PluralRules(lang);
    } catch {
      rules = new Intl.PluralRules("en");
    }
    pluralRules.set(lang, rules);
  }
  return rules.select(n);
}

/**
 * A text with a count in it, in the grammatical number the language wants
 * for that count: "1 sensor", "2 sensors"; Polish and Ukrainian tell 2–4
 * from 5+ as well.
 *
 * Keys follow the CLDR categories of Intl.PluralRules: `base_one`,
 * `base_few`, `base_many`, `base_other`. Tried in order, in the language
 * first and then in English: `base_<category>`, `base_other`, the older
 * `base_many` (which meant "plural" before 3.0), and `base` itself — so a
 * key that has always held the plural keeps working and only needs its
 * `_one` added. `{n}` is filled with the count, formatted for the language,
 * and `vars` fill any other placeholders.
 */
export function localizeCount(
  base: string,
  n: number,
  language?: string,
  vars: Record<string, string | number> = {},
): string {
  const lang = resolveLang(language);
  const pick = (l: Lang, tag?: string): string | undefined => {
    const cat = pluralCategory(l, n);
    for (const key of [`${base}_${cat}`, `${base}_other`, `${base}_many`, base]) {
      const v = l === "en" ? (customString(key as TranslationKey, tag) ?? builtIn("en", key)) : ownString(key, l, tag);
      // A "one" text without the number ("One sensor") is for exactly 1: in
      // Ukrainian the category also holds 21, 31 …, which need the number.
      if (v !== undefined && key === `${base}_one` && n !== 1 && !v.includes("{n}")) continue;
      if (v !== undefined) return v;
    }
    return undefined;
  };
  const text = pick(lang, language) ?? (lang !== "en" ? pick("en") : undefined) ?? base;
  let out = text.replace(/\{n\}/g, formatNumber(language ?? lang, n, { maximumFractionDigits: 2 }));
  for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

/** Home Assistant can validate a card before it assigns the hass object. */
export function localizeConfigError(key: TranslationKey, hass?: HomeAssistant): string {
  return localize(key, hass?.locale?.language ?? hass?.language ?? globalThis.document?.documentElement.lang);
}
