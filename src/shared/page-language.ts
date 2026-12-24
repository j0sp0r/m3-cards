import type { HomeAssistant } from "../types";

type HomeAssistantRoot = HTMLElement & { hass?: Pick<HomeAssistant, "locale" | "language"> };

/**
 * The user's language where there is no card to ask: before the first card
 * exists, and in a static method. Home Assistant keeps the last choice in
 * local storage, which is there before the connection is.
 */
export function pageLanguage(): string | undefined {
  const hass = document.querySelector<HomeAssistantRoot>("home-assistant")?.hass;
  const known = hass?.locale?.language ?? hass?.language;
  if (known) return known;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem("selectedLanguage") ?? "null");
    if (typeof stored === "string" && stored) return stored;
  } catch {
    // Storage blocked, or not JSON.
  }
  return document.documentElement.lang || navigator.language;
}
