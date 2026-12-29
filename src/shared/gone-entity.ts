import type { HassEntity, HomeAssistant } from "../types";

// What Home Assistant still lists although nothing provides it any more: a
// device that was removed leaves its entities in the registry, unavailable for
// good. The state then carries `restored`.
//
// `restored` alone does not say that something is gone. An integration that
// could not be set up — a camera without power, a server that is down — leaves
// the same mark on everything it has, so the state of its config entry is asked
// too. And even a loaded integration may have a device that is only switched
// off, which is why the words say so and deleting always asks first.

export interface GoneEntity {
  entityId: string;
  /** The integration's domain. */
  platform?: string;
  /** False: the integration is not set up right now, so nothing may be deleted. */
  loaded: boolean;
  /** What deleting takes away: all of the device, once none of it is provided. */
  ids: string[];
}

type Registry = Record<string, { device_id?: string | null; platform?: string } | undefined>;

export const isRestored = (st: HassEntity | undefined): boolean => st?.attributes?.restored === true;

/** While Home Assistant starts, everything is `restored` until its integration is there. */
export function isRunning(hass: HomeAssistant | undefined): boolean {
  const state = (hass?.config as { state?: string } | undefined)?.state;
  return state === undefined || state === "RUNNING";
}

export function goneIds(hass: HomeAssistant, entityId: string): string[] {
  const registry = (hass.entities ?? {}) as Registry;
  const device = registry[entityId]?.device_id;
  if (!device) return [entityId];
  const all = Object.keys(registry).filter((id) => registry[id]?.device_id === device && hass.states[id]);
  return all.length && all.every((id) => isRestored(hass.states[id])) ? all : [entityId];
}

/** Undefined when the entity is there, or when this user could not delete it anyway. */
export async function readGone(hass: HomeAssistant, entityId: string): Promise<GoneEntity | undefined> {
  if (!isRestored(hass.states[entityId]) || !isRunning(hass) || hass.user?.is_admin !== true) return undefined;
  try {
    const entry = await hass.callWS<{ platform?: string; config_entry_id?: string | null }>({ type: "config/entity_registry/get", entity_id: entityId });
    let loaded = true;
    if (entry.config_entry_id) {
      const got = await hass.callWS<{ config_entry?: { state?: string } }>({ type: "config_entries/get_single", entry_id: entry.config_entry_id });
      loaded = got.config_entry?.state === "loaded";
    }
    return { entityId, platform: entry.platform, loaded, ids: goneIds(hass, entityId) };
  } catch {
    // Not in the registry, or an older Home Assistant: nothing to offer.
    return undefined;
  }
}

/** Takes them out of the registry. What came back in the meantime stays. */
export async function deleteGone(hass: HomeAssistant, ids: string[]): Promise<number> {
  let done = 0;
  for (const id of ids) {
    if (!isRestored(hass.states[id])) continue;
    await hass.callWS({ type: "config/entity_registry/remove", entity_id: id });
    done++;
  }
  return done;
}

/** The entities in a card's own list that Home Assistant does not know at all. */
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
