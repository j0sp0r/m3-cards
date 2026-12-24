import type { CustomTranslations } from "../localize";
import de from "./de";
import { germanBadgeDescriptions, germanCardDescriptions } from "./de-card-descriptions";
import en from "./en";
import fr from "./fr";
import { frenchBadgeDescriptions, frenchCardDescriptions } from "./fr-card-descriptions";
import nlBe from "./nl-be";
import { dutchBeBadgeDescriptions, dutchBeCardDescriptions } from "./nl-be-card-descriptions";
import pl from "./pl";
import { polishBadgeDescriptions, polishCardDescriptions } from "./pl-card-descriptions";
import ptPt from "./pt-pt";
import { portuguesePtBadgeDescriptions, portuguesePtCardDescriptions } from "./pt-pt-card-descriptions";
import { TRANSLATIONS_LOADED_EVENT, type Lang } from "./resolve-lang";
import uk from "./uk";
import { ukrainianBadgeDescriptions, ukrainianCardDescriptions } from "./uk-card-descriptions";
import zh from "./zh";
import { chineseCardDescriptions } from "./zh-card-descriptions";

export { TRANSLATIONS_LOADED_EVENT };

// Every built-in language, all of them in the bundle. This is what the single
// file `m3-cards.js` and the tests use. The split build (`npm run build:split`)
// puts tables-split.ts in this file's place, which has the same exports and
// fetches a language when it is needed.

/** What the card picker says about a card or badge, by its type. */
export type PickerDescriptions = ReadonlyMap<string, string>;

export const tables: Partial<Record<Lang, CustomTranslations>> = { de, en, fr, "nl-BE": nlBe, pl, "pt-PT": ptPt, uk, zh };

export const pickerDescriptions: Partial<Record<Lang, PickerDescriptions>> = {
  de: new Map([...germanCardDescriptions, ...germanBadgeDescriptions]),
  fr: new Map([...frenchCardDescriptions, ...frenchBadgeDescriptions]),
  "nl-BE": new Map([...dutchBeCardDescriptions, ...dutchBeBadgeDescriptions]),
  pl: new Map([...polishCardDescriptions, ...polishBadgeDescriptions]),
  "pt-PT": new Map([...portuguesePtCardDescriptions, ...portuguesePtBadgeDescriptions]),
  uk: new Map([...ukrainianCardDescriptions, ...ukrainianBadgeDescriptions]),
  zh: chineseCardDescriptions,
};

const READY = Promise.resolve();

export function loadLanguage(_lang: Lang): Promise<void> {
  return READY;
}

export function loadEditorLanguage(_lang: Lang): Promise<void> {
  return READY;
}

export function editorTablesMissing(_lang: Lang): boolean {
  return false;
}
