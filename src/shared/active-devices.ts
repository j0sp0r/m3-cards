import type { ActiveEntityConfig, ActiveKind, HassEntity, HomeAssistant, M3ActiveCardConfig } from "../types";
import { ACTIVE_LONG_ON, DEFAULT_ACTIVE_DOMAINS, DEFAULT_ACTIVE_MEDIA_STATES } from "../const";
import { entityAreaId } from "./area-floor";

// Which devices the active card watches, which of them are on, and whether one
// is in use. Kept apart from the card so the rules can be tested on their own.
//
// The card never sweeps up every switch in the house: a real install has a
// hundred of them on at any moment, child locks and LED settings among them.
// Only what is listed, or carries a chosen label, is ever shown.

export interface ActiveCandidate {
  id: string;
  kind: ActiveKind;
  config: ActiveEntityConfig;
  areaId?: string;
  deviceId?: string;
  powerId?: string;
}

/** `unknown`: there is a threshold, but nothing to hold against it right now. */
export type Usage = "used" | "idle" | "unknown";

export interface ActiveItem extends ActiveCandidate {
  state: HassEntity;
  watts?: number;
  usage?: Usage;
  protected: boolean;
  since: number;
  long: boolean;
}

interface RegistryEntry {
  device_id?: string | null;
  labels?: string[];
  hidden?: boolean;
  hidden_by?: string | null;
  disabled_by?: string | null;
  entity_category?: string | null;
}

const KIND_ORDER: readonly ActiveKind[] = ["light", "media_player", "climate", "fan", "switch"];
const GONE = new Set(["unavailable", "unknown", ""]);

export function kindOf(entityId: string): ActiveKind {
  const domain = entityId.split(".")[0];
  return domain === "light" || domain === "media_player" || domain === "climate" || domain === "fan" ? domain : "switch";
}

export function asList(value: string | string[] | undefined): string[] {
  return (Array.isArray(value) ? value : value ? [value] : []).filter(Boolean);
}

export function entryOf(item: string | ActiveEntityConfig): ActiveEntityConfig {
  return typeof item === "string" ? { entity: item } : item;
}

/** An entity id, or one with `*` in it. */
export function matchesGlob(pattern: string, id: string): boolean {
  if (!pattern.includes("*")) return pattern === id;
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}$`).test(id);
}

/**
 * Whether a switch is a setting of the socket it hangs on. Zigbee sockets bring
 * a child lock and an indicator light as switches, often without a category to
 * tell them by; their names do: `switch.pc` and `switch.pc_child_lock`.
 */
function isSetting(registry: Record<string, RegistryEntry>, id: string): boolean {
  const entry = registry[id];
  if (entry?.entity_category) return true;
  if (!entry?.device_id || !id.startsWith("switch.")) return false;
  return Object.keys(registry).some((o) => o !== id && o.startsWith("switch.") && registry[o].device_id === entry.device_id && id.startsWith(`${o}_`));
}

/**
 * The power sensor that measures a switch: on its device, and on a strip with
 * several the one named after the socket. With no clear answer there is none —
 * a neighbour's watts would call the wrong device in use.
 */
export function devicePowerSensor(hass: HomeAssistant, entityId: string): string | undefined {
  const registry = (hass.entities ?? {}) as Record<string, RegistryEntry>;
  const deviceId = registry[entityId]?.device_id;
  if (!deviceId) return undefined;
  const ids = Object.keys(registry).filter(
    (id) =>
      registry[id].device_id === deviceId &&
      id.startsWith("sensor.") &&
      hass.states[id]?.attributes.device_class === "power",
  );
  if (ids.length > 1) {
    const own = entityId.split(".")[1];
    const named = ids.filter((id) => id.split(".")[1].startsWith(`${own}_`));
    return named.length === 1 ? named[0] : undefined;
  }
  if (!ids.length) return undefined;
  // One reading for several sockets is the strip's total, not this socket's.
  const sockets = Object.keys(registry).filter(
    (id) => registry[id].device_id === deviceId && id.startsWith("switch.") && hass.states[id] && !isSetting(registry, id),
  );
  return sockets.length > 1 && !ids[0].split(".")[1].startsWith(`${entityId.split(".")[1]}_`) ? undefined : ids[0];
}

/** Everything the card watches, on or off, in the order it is configured. */
export function activeCandidates(hass: HomeAssistant, cfg: M3ActiveCardConfig): ActiveCandidate[] {
  const registry = (hass.entities ?? {}) as Record<string, RegistryEntry>;
  const devices = (hass.devices ?? {}) as Record<string, { labels?: string[] }>;
  const out: ActiveCandidate[] = [];
  const seen = new Set<string>();
  const add = (config: ActiveEntityConfig): void => {
    const id = config.entity;
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({
      id,
      kind: kindOf(id),
      config,
      areaId: entityAreaId(hass, id),
      deviceId: registry[id]?.device_id ?? undefined,
      powerId: config.power_entity ?? devicePowerSensor(hass, id),
    });
  };
  for (const item of cfg.entities ?? []) add(entryOf(item));
  const listed = out.length;

  const labels = new Set(asList(cfg.label));
  if (labels.size) {
    const domains = new Set<string>(cfg.domains?.length ? cfg.domains : DEFAULT_ACTIVE_DOMAINS);
    const ex = cfg.exclude ?? {};
    for (const [id, entry] of Object.entries(registry)) {
      if (!domains.has(id.split(".")[0]) || !hass.states[id]) continue;
      if (entry.hidden || entry.hidden_by || entry.disabled_by || entry.entity_category) continue;
      const own = [...(entry.labels ?? []), ...((entry.device_id ? devices[entry.device_id]?.labels : undefined) ?? [])];
      if (!own.some((l) => labels.has(l)) || own.some((l) => ex.labels?.includes(l))) continue;
      // The device's label means the socket, not its child lock.
      if (!entry.labels?.some((l) => labels.has(l)) && isSetting(registry, id)) continue;
      const area = entityAreaId(hass, id);
      if (cfg.areas?.length && (!area || !cfg.areas.includes(area))) continue;
      if (area && ex.areas?.includes(area)) continue;
      if (ex.entities?.some((p) => matchesGlob(p, id))) continue;
      const deviceClass = hass.states[id].attributes.device_class as string | undefined;
      if (deviceClass && ex.device_classes?.includes(deviceClass)) continue;
      add({ entity: id });
    }
  }

  // A lamp and the switch on the same device are one device, shown as the
  // lamp. Two switches are two sockets of a strip and both stay, as does
  // whatever was listed by hand.
  const best = new Map<string, number>();
  for (const c of out) {
    if (!c.deviceId) continue;
    best.set(c.deviceId, Math.min(best.get(c.deviceId) ?? Infinity, KIND_ORDER.indexOf(c.kind)));
  }
  return out.filter((c, i) => i < listed || !c.deviceId || KIND_ORDER.indexOf(c.kind) === best.get(c.deviceId));
}

export function isActive(st: HassEntity | undefined, mediaStates?: string[]): boolean {
  if (!st || GONE.has(st.state)) return false;
  switch (kindOf(st.entity_id)) {
    case "media_player":
      return (mediaStates?.length ? mediaStates : (DEFAULT_ACTIVE_MEDIA_STATES as readonly string[])).includes(st.state);
    case "climate":
      return st.state !== "off";
    default:
      return st.state === "on";
  }
}

/** A power reading in W, whatever unit it comes in. */
export function readWatts(st: HassEntity | undefined): number | undefined {
  if (!st || GONE.has(st.state)) return undefined;
  const value = Number(st.state);
  if (!Number.isFinite(value)) return undefined;
  const unit = st.attributes.unit_of_measurement as string | undefined;
  return value * (unit === "kW" ? 1000 : unit === "mW" ? 0.001 : unit === "MW" ? 1_000_000 : 1);
}

/**
 * Whether a device is in use: a computer's socket is on all day, the computer
 * only while it draws more than its standby. No threshold, no answer. With a
 * threshold but no reading it is `unknown`, and the card asks rather than
 * cutting the power to something that may be running.
 */
export function usageOf(hass: HomeAssistant, c: ActiveCandidate, cfg: M3ActiveCardConfig): Usage | undefined {
  const own = c.config.in_use_above;
  if (own === 0) return undefined;
  const signalId = c.config.in_use_entity;
  if (signalId) {
    const st = hass.states[signalId];
    if (!st || GONE.has(st.state)) return "unknown";
    const watts = readWatts(st);
    if (watts === undefined) return ["off", "standby", "idle", "not_home", "closed"].includes(st.state) ? "idle" : "used";
    return watts > (own ?? cfg.in_use_above ?? 0) ? "used" : "idle";
  }
  // The card's threshold is about sockets: a 60 W lamp is not "in use".
  const limit = own ?? (c.kind === "switch" && c.powerId ? cfg.in_use_above : undefined);
  if (!limit) return undefined;
  const watts = c.powerId ? readWatts(hass.states[c.powerId]) : undefined;
  return watts === undefined ? "unknown" : watts > limit ? "used" : "idle";
}

export function longLimitMs(c: ActiveCandidate, cfg: M3ActiveCardConfig): number {
  return (c.config.long_on_minutes ?? cfg.long_on_minutes?.[c.kind] ?? ACTIVE_LONG_ON[c.kind]) * 60_000;
}

/**
 * The devices that are on now: long on first, the longest at the top, then in
 * the card's order. One in use is never "on for long" — a computer someone
 * works at all day is not a lamp that was forgotten.
 */
export function activeItems(
  hass: HomeAssistant,
  cfg: M3ActiveCardConfig,
  candidates: ActiveCandidate[],
  now: number,
  sinceOf: (id: string) => number | undefined = () => undefined,
): ActiveItem[] {
  const guarded = new Set(cfg.protected ?? []);
  const items = candidates
    .filter((c) => isActive(hass.states[c.id], cfg.media_active_states))
    .map((c): ActiveItem => {
      const state = hass.states[c.id];
      const usage = usageOf(hass, c, cfg);
      const since = sinceOf(c.id) ?? Date.parse(state.last_changed);
      const limit = longLimitMs(c, cfg);
      return {
        ...c,
        state,
        watts: c.powerId ? readWatts(hass.states[c.powerId]) : undefined,
        usage,
        protected: c.config.protected ?? guarded.has(c.id),
        since,
        long: usage !== "used" && limit > 0 && Number.isFinite(since) && now - since >= limit,
      };
    });
  return [...items.filter((i) => i.long).sort((a, b) => a.since - b.since), ...items.filter((i) => !i.long)];
}

/** The measured total, each sensor counted once; undefined when nothing is measured. */
export function totalWatts(items: ActiveItem[]): number | undefined {
  const seen = new Map<string, number>();
  for (const i of items) if (i.powerId && i.watts !== undefined) seen.set(i.powerId, i.watts);
  return seen.size ? [...seen.values()].reduce((a, b) => a + b, 0) : undefined;
}

/** What "All off" may switch: nothing protected, nothing in use or possibly so. */
export function switchable(item: ActiveItem): boolean {
  return !item.protected && item.usage !== "used" && item.usage !== "unknown";
}

export interface ActiveRoom {
  areaId?: string;
  items: ActiveItem[];
}

/** By room, the fullest first, then by name; devices without an area last. */
export function byRoom(items: ActiveItem[], nameOf: (areaId: string) => string, language: string): ActiveRoom[] {
  const rooms = new Map<string | undefined, ActiveItem[]>();
  for (const i of items) rooms.set(i.areaId, [...(rooms.get(i.areaId) ?? []), i]);
  return [...rooms]
    .map(([areaId, list]) => ({ areaId, items: list }))
    .sort((a, b) => {
      if (!a.areaId !== !b.areaId) return a.areaId ? -1 : 1;
      return b.items.length - a.items.length || nameOf(a.areaId ?? "").localeCompare(nameOf(b.areaId ?? ""), language);
    });
}
