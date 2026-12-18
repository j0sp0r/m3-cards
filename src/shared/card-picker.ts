import { resolveLang } from "../localize";
import { germanCardDescriptions } from "../translations/de-card-descriptions";
import { frenchBadgeDescriptions, frenchCardDescriptions } from "../translations/fr-card-descriptions";
import { dutchBeCardDescriptions } from "../translations/nl-be-card-descriptions";
import { polishCardDescriptions } from "../translations/pl-card-descriptions";
import { portuguesePtCardDescriptions } from "../translations/pt-pt-card-descriptions";
import { ukrainianBadgeDescriptions, ukrainianCardDescriptions } from "../translations/uk-card-descriptions";
import { chineseCardDescriptions } from "../translations/zh-card-descriptions";
import type { HomeAssistant } from "../types";

interface CardPickerEntry {
  type: string;
  description?: string;
}

type HomeAssistantRoot = HTMLElement & { hass?: Pick<HomeAssistant, "locale" | "language"> };

export function localizeCardPickerDescriptions(): void {
  const { customCards, customBadges } = window as Window & {
    customCards?: CardPickerEntry[];
    customBadges?: CardPickerEntry[];
  };
  for (const entry of [...(customCards ?? []), ...(customBadges ?? [])]) {
    const ukrainian = ukrainianCardDescriptions.get(entry.type) ?? ukrainianBadgeDescriptions.get(entry.type);
    const dutchBe = dutchBeCardDescriptions.get(entry.type);
    const polish = polishCardDescriptions.get(entry.type);
    const portuguesePt = portuguesePtCardDescriptions.get(entry.type);
    const german = germanCardDescriptions.get(entry.type);
    const chinese = chineseCardDescriptions.get(entry.type);
    const french = frenchCardDescriptions.get(entry.type) ?? frenchBadgeDescriptions.get(entry.type);
    if (!ukrainian && !dutchBe && !polish && !portuguesePt && !german && !chinese && !french) continue;
    const original = Object.getOwnPropertyDescriptor(entry, "description");
    if (!original?.configurable || typeof original.value !== "string") continue;

    // The picker reads the registry when it opens, after the profile is ready.
    const fallback = entry.description;
    Object.defineProperty(entry, "description", {
      configurable: true,
      enumerable: original.enumerable,
      get() {
        const hass = document.querySelector<HomeAssistantRoot>("home-assistant")?.hass;
        const lang = resolveLang(hass?.locale?.language ?? hass?.language);
        if (lang === "uk" && ukrainian) return ukrainian;
        if (lang === "nl-BE" && dutchBe) return dutchBe;
        if (lang === "pl" && polish) return polish;
        if (lang === "pt-PT" && portuguesePt) return portuguesePt;
        if (lang === "de" && german) return german;
        if (lang === "zh" && chinese) return chinese;
        if (lang === "fr" && french) return french;
        return fallback;
      },
      set(value: string | undefined) {
        Object.defineProperty(entry, "description", { ...original, value });
      },
    });
  }
}
