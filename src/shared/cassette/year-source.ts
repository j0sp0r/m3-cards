// Where the label's year comes from.
//
// 1. `year` in the config: a number, a template (rendered by the card before it
//    gets here), an entity id whose state is the year, or "attribute:<name>"
//    for one of the player's own attributes.
// 2. The player's own attributes, where an integration reports one.
//
// Nothing is looked up anywhere: without a year the label is simply new.

import type { HomeAssistant } from "../../types";

const NOW = (): number => new Date().getFullYear();

/** The first plausible year in a value: 1900 up to next year. */
export function parseYear(value: unknown): number | undefined {
  if (typeof value === "number") return value >= 1900 && value <= NOW() + 1 ? Math.floor(value) : undefined;
  if (typeof value !== "string") return undefined;
  const m = value.match(/(?:^|\D)(19\d\d|20\d\d)(?!\d)/);
  if (!m) return undefined;
  const y = Number(m[1]);
  return y <= NOW() + 1 ? y : undefined;
}

const OWN_ATTRIBUTES = ["media_year", "media_album_release_date", "media_release_date", "release_date", "year"];

/** The year from the config or the player, without asking anyone. */
export function localYear(
  setting: string | number | undefined,
  attrs: Record<string, unknown>,
  hass: Pick<HomeAssistant, "states"> | undefined,
): number | undefined {
  if (setting !== undefined && setting !== "") {
    if (typeof setting === "number") return parseYear(setting);
    const s = setting.trim();
    if (s.startsWith("attribute:")) return parseYear(attrs[s.slice("attribute:".length).trim()]);
    if (/^[a-z_]+\.[a-z0-9_]+$/.test(s)) return parseYear(hass?.states[s]?.state);
    return parseYear(s);
  }
  for (const key of OWN_ATTRIBUTES) {
    const y = parseYear(attrs[key]);
    if (y) return y;
  }
  return undefined;
}
