import type { HomeAssistant } from "../types";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** The day a week begins on, 0 for Sunday: the profile's choice, or the language's. */
export function weekStart(hass: HomeAssistant | undefined, language: string): number {
  const first = (hass?.locale as { first_weekday?: string } | undefined)?.first_weekday;
  const at = DAYS.indexOf(first ?? "");
  if (at >= 0) return at;
  // Intl knows this per locale from Firefox 122 / Chrome 130; where it does
  // not, Monday is right for every locale the cards are translated into.
  const day = (new Intl.Locale(language) as unknown as { weekInfo?: { firstDay?: number } }).weekInfo?.firstDay;
  return day === undefined ? 1 : day % 7;
}
