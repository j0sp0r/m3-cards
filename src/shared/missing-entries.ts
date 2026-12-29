import type { HomeAssistant } from "../types";

// Entries of a card's own list that Home Assistant does not know any more: a
// device was removed, the card still names it. The settings offer to take them
// off the card (m3-frame.ts). Nothing here touches Home Assistant itself.

/** While Home Assistant starts, an entity may be missing only for a moment. */
function isRunning(hass: HomeAssistant): boolean {
  const state = (hass.config as { state?: string } | undefined)?.state;
  return state === undefined || state === "RUNNING";
}

export function missingEntries(hass: HomeAssistant | undefined, config: Record<string, unknown> | undefined): string[] {
  const list = config?.entities;
  if (!hass || !Object.keys(hass.states ?? {}).length || !isRunning(hass) || !Array.isArray(list)) return [];
  const out = list.map(entityOf).filter((id): id is string => !!id && !hass.states[id]);
  return [...new Set(out)];
}

export function withoutEntries(config: Record<string, unknown>, gone: string[]): Record<string, unknown> {
  const drop = new Set(gone);
  return { ...config, entities: (config.entities as unknown[]).filter((item) => !drop.has(entityOf(item) ?? "")) };
}

function entityOf(item: unknown): string | undefined {
  const id = typeof item === "string" ? item : (item as { entity?: unknown } | null)?.entity;
  return typeof id === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(id) ? id : undefined;
}
