import type { HassEntity, HomeAssistant } from "../types";

// What a new card starts with. The first entity of a domain is rarely the one
// to show: it was a fan controller for the thermostat card, an update for the
// button, a lamp out of reach for the light card.

export interface StubQuery {
  domains: string[];
  /** Entities that fail this are never picked. */
  test?: (st: HassEntity, id: string) => boolean;
  /** Most important first; each one met puts an entity ahead of those that miss it. */
  prefer?: ((st: HassEntity, id: string) => boolean)[];
  count?: number;
}

interface RegistryEntry {
  entity_category?: string | null;
  hidden?: boolean;
  area_id?: string | null;
  device_id?: string | null;
}

/** The entities that show a card best: in reach, not a setting or a diagnosis, in a room. */
export function pickEntities(hass: HomeAssistant | undefined, query: StubQuery): string[] {
  const states = hass?.states ?? {};
  const registry = (hass as { entities?: Record<string, RegistryEntry> } | undefined)?.entities ?? {};
  const devices = (hass as { devices?: Record<string, { area_id?: string | null }> } | undefined)?.devices ?? {};
  const scored: { id: string; score: number }[] = [];
  for (const [id, st] of Object.entries(states)) {
    if (!query.domains.includes(id.split(".")[0])) continue;
    const entry = registry[id];
    if (entry?.hidden || entry?.entity_category) continue;
    if (query.test && !query.test(st, id)) continue;
    const reachable = st.state !== "unavailable" && st.state !== "unknown";
    const placed = !!(entry?.area_id ?? (entry?.device_id ? devices[entry.device_id]?.area_id : undefined));
    const wishes = [reachable, ...(query.prefer ?? []).map((p) => p(st, id)), placed];
    scored.push({ id, score: wishes.reduce((sum, met) => sum * 2 + (met ? 1 : 0), 0) });
  }
  // Stable: equals stay in Home Assistant's order.
  return scored.sort((a, b) => b.score - a.score).slice(0, query.count ?? 1).map((s) => s.id);
}

/** The best one, or "" — the card then asks for an entity. */
export function pickEntity(hass: HomeAssistant | undefined, query: StubQuery): string {
  return pickEntities(hass, query)[0] ?? "";
}

export const hasClass =
  (...classes: string[]) =>
  (st: HassEntity): boolean =>
    classes.includes(String(st.attributes?.device_class ?? ""));

/** A thermostat rather than a fan or an air conditioner. */
export const heats = (st: HassEntity): boolean =>
  ((st.attributes?.hvac_modes as string[] | undefined) ?? []).some((m) => m === "heat" || m === "auto" || m === "heat_cool");
