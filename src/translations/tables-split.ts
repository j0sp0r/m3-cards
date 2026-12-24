import type { CustomTranslations } from "../localize";
import { TRANSLATIONS_LOADED_EVENT, type Lang } from "./resolve-lang";
import type { PickerDescriptions } from "./tables";

export { TRANSLATIONS_LOADED_EVENT };

// The split build's tables.ts: a language is a file of its own, and so are the
// editors' texts, which are three quarters of every language and which nobody
// looking at a dashboard needs.
//
// `?card` and `?editor` are the two halves of a language file, cut by the
// plugin in vite.config.ts. English's card half is part of the cards' own
// chunk (localize.ts), since it is the fallback for all of them.

type Table = CustomTranslations;
interface CardHalf {
  strings: Table;
  descriptions: PickerDescriptions;
}

const merge = (...maps: PickerDescriptions[]): PickerDescriptions => new Map(maps.flatMap((m) => [...m]));

const cardHalves: Record<Exclude<Lang, "en">, () => Promise<CardHalf>> = {
  de: async () => {
    const [t, d] = await Promise.all([import("./de?card"), import("./de-card-descriptions")]);
    return { strings: t.default, descriptions: merge(d.germanCardDescriptions, d.germanBadgeDescriptions) };
  },
  fr: async () => {
    const [t, d] = await Promise.all([import("./fr?card"), import("./fr-card-descriptions")]);
    return { strings: t.default, descriptions: merge(d.frenchCardDescriptions, d.frenchBadgeDescriptions) };
  },
  "nl-BE": async () => {
    const [t, d] = await Promise.all([import("./nl-be?card"), import("./nl-be-card-descriptions")]);
    return { strings: t.default, descriptions: merge(d.dutchBeCardDescriptions, d.dutchBeBadgeDescriptions) };
  },
  pl: async () => {
    const [t, d] = await Promise.all([import("./pl?card"), import("./pl-card-descriptions")]);
    return { strings: t.default, descriptions: merge(d.polishCardDescriptions, d.polishBadgeDescriptions) };
  },
  "pt-PT": async () => {
    const [t, d] = await Promise.all([import("./pt-pt?card"), import("./pt-pt-card-descriptions")]);
    return { strings: t.default, descriptions: merge(d.portuguesePtCardDescriptions, d.portuguesePtBadgeDescriptions) };
  },
  uk: async () => {
    const [t, d] = await Promise.all([import("./uk?card"), import("./uk-card-descriptions")]);
    return { strings: t.default, descriptions: merge(d.ukrainianCardDescriptions, d.ukrainianBadgeDescriptions) };
  },
  zh: async () => {
    const [t, d] = await Promise.all([import("./zh?card"), import("./zh-card-descriptions")]);
    return { strings: t.default, descriptions: d.chineseCardDescriptions };
  },
};

const editorHalves: Record<Lang, () => Promise<{ default: Table }>> = {
  de: () => import("./de?editor"),
  en: () => import("./en?editor"),
  fr: () => import("./fr?editor"),
  "nl-BE": () => import("./nl-be?editor"),
  pl: () => import("./pl?editor"),
  "pt-PT": () => import("./pt-pt?editor"),
  uk: () => import("./uk?editor"),
  zh: () => import("./zh?editor"),
};

export const tables: Partial<Record<Lang, Table>> = {};
export const pickerDescriptions: Partial<Record<Lang, PickerDescriptions>> = {};

const editorLoaded = new Set<Lang>();
const running = new Map<string, Promise<void>>();
const failedAt = new Map<string, number>();
/** How long a file that did not arrive is left alone: `localize` asks on every render. */
const RETRY_MS = 30_000;

/** Loads once, however often it is asked. Never rejects: English stands in. */
function once(id: string, load: () => Promise<void>): Promise<void> {
  const active = running.get(id);
  if (active) return active;
  const failed = failedAt.get(id);
  if (failed !== undefined && Date.now() - failed < RETRY_MS) return Promise.resolve();
  const promise = load().then(
    () => {
      window.dispatchEvent(new Event(TRANSLATIONS_LOADED_EVENT));
    },
    (err: unknown) => {
      running.delete(id);
      failedAt.set(id, Date.now());
      console.warn(`M3 Cards: the "${id}" texts could not be loaded`, err);
    },
  );
  running.set(id, promise);
  return promise;
}

/** A language's texts for the cards. */
export function loadLanguage(lang: Lang): Promise<void> {
  if (lang === "en") return Promise.resolve();
  return once(lang, async () => {
    const half = await cardHalves[lang]();
    tables[lang] = { ...half.strings, ...tables[lang] };
    pickerDescriptions[lang] = half.descriptions;
  });
}

/** A language's texts for the editors, and English's for what it lacks. */
export async function loadEditorLanguage(lang: Lang): Promise<void> {
  await Promise.all(
    [...new Set<Lang>([lang, "en"])].map((l) =>
      once(`${l} editor`, async () => {
        const [half] = await Promise.all([editorHalves[l](), loadLanguage(l)]);
        tables[l] = { ...tables[l], ...half.default };
        editorLoaded.add(l);
      }),
    ),
  );
}

export function editorTablesMissing(lang: Lang): boolean {
  return !editorLoaded.has(lang);
}
