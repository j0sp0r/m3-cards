import { resolveLang } from "../localize";
import { pickerDescriptions } from "../translations/tables";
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
    if (!entry.type.startsWith("m3-")) continue;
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
        return pickerDescriptions[lang]?.get(entry.type) ?? fallback;
      },
      set(value: string | undefined) {
        Object.defineProperty(entry, "description", { ...original, value });
      },
    });
  }
}
