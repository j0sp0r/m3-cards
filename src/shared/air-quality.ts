// What the air quality card knows about air: which sensors belong to a room,
// how good a reading is, and what to do about it. No DOM, no texts: advice
// comes back as keys, so it can be tested and translated.
//
// The limits are for the moment, not for a day or a year:
//   CO₂      UBA hygienic guide values (1000 / 2000 ppm)
//   PM, NO₂, ozone   hourly steps of the UBA air quality index
//   VOC µg/m³        TVOC steps (1000 / 3000)
//   VOC index        100 is the sensor's own last 24 hours; 150 is where
//                    Sensirion's example has a purifier start. Never "bad":
//                    it says "more than usual", not how much.
//   radon    100 (WHO) / 300 (German reference value), against a 7-day mean
// VOC in ppb, PM1 and PM4 have no limit worth the name: shown, not judged.

import type { HassEntity, HomeAssistant } from "../types";
import { entityAreaId } from "./area-floor";
import { buildEntityFilterPredicate, type EntityFilterConfig } from "./entity-filter";
import type { SeriesPoint } from "./entity-history";
import { isHiddenEntity } from "./ha-registry";
import { lastSeen } from "./last-seen";

export const AIR_KINDS = [
  "carbon_dioxide",
  "pm25",
  "pm10",
  "pm1",
  "pm4",
  "volatile_organic_compounds",
  "volatile_organic_compounds_parts",
  "voc_index",
  "nitrogen_dioxide",
  "ozone",
  "radon",
  "aqi",
  "carbon_monoxide",
  "humidity",
] as const;
export type AirKind = (typeof AIR_KINDS)[number];

export interface AirLimits {
  /** Good up to here. */
  good: number;
  /** Bad above here. */
  bad: number;
}

/** In each kind's base unit; the card shows them in the sensor's own. */
export const AIR_LIMITS: Partial<Record<AirKind, AirLimits>> = {
  carbon_dioxide: { good: 1000, bad: 2000 },
  pm25: { good: 15, bad: 30 },
  pm10: { good: 27, bad: 54 },
  volatile_organic_compounds: { good: 1000, bad: 3000 },
  voc_index: { good: 150, bad: Infinity },
  nitrogen_dioxide: { good: 30, bad: 60 },
  ozone: { good: 72, bad: 144 },
  radon: { good: 100, bad: 300 },
  aqi: { good: 50, bad: 100 },
};
export const CO_WARN = 9;
export const CO_ALARM = 30;
export const CO2_OUTDOORS = 430;

const DUST = new Set<AirKind>(["pm25", "pm10"]);
/** Whether airing helps depends on what is outside. */
const ASKS_OUTSIDE = new Set<AirKind>(["pm25", "pm10", "nitrogen_dioxide", "ozone", "aqi"]);

export type AirLevel = 0 | 1 | 2;

export interface AirSensorConfig {
  entity: string;
  kind?: AirKind;
}
export interface AirRoomConfig {
  /** A room of Home Assistant: its sensors are found, what is set here wins. */
  area?: string;
  name?: string;
  sensors?: (string | AirSensorConfig)[];
  /** Contacts of the windows, and of doors that lead outside. */
  window?: string | string[];
  purifier?: string;
}
export interface AirOutdoorConfig {
  /** A thermometer, or a weather entity. */
  temperature?: string;
  pm25?: string;
  pm10?: string;
  ozone?: string;
  nitrogen_dioxide?: string;
  pollen?: string;
}
export interface AirSetup extends EntityFilterConfig {
  /** @default true */
  auto_discover?: boolean;
  rooms?: AirRoomConfig[];
  /** Which kinds; left out: all that are found. */
  values?: AirKind[];
  thresholds?: Partial<Record<AirKind, Partial<AirLimits>>>;
  outdoor?: AirOutdoorConfig;
  /** @default 0 */
  cold_below?: number;
  /** @default 30 */
  hot_above?: number;
  /** @default 3 */
  stale_hours?: number;
  /** ppm; only lower than the default. @default 9 */
  co_warn?: number;
  /** ppm; only lower than the default. @default 30 */
  co_alarm?: number;
}

/** A room's entities, before any of them is read. */
export interface AirPlace {
  key: string;
  name: string;
  area?: string;
  sensors: { entity: string; kind: AirKind }[];
  windows: string[];
  purifier?: string;
  /** Carbon monoxide detectors. */
  detectors: string[];
}

// ---- units ------------------------------------------------------------------

/** Two different letters are used for micro: U+00B5 and the Greek U+03BC. */
const plainUnit = (unit: unknown): string => String(unit ?? "").trim().replace(/\u03bc/g, "\u00b5");

/** Micrograms in a cubic metre for one ppb at 20 °C, as Home Assistant counts. */
const PER_PPB: Partial<Record<AirKind, number>> = { nitrogen_dioxide: 1.9125, ozone: 1.9954, carbon_monoxide: 1.1644 };

/**
 * What a reading is multiplied by to get to the base unit; undefined for a
 * unit that cannot be compared. VOC in ppb never becomes µg/m³: that depends
 * on the mixture.
 */
export function unitFactor(kind: AirKind, unit: unknown): number | undefined {
  const u = plainUnit(unit);
  const parts: Record<string, number> = { ppb: 1, ppm: 1000 };
  const mass: Record<string, number> = { "µg/m³": 1, "mg/m³": 1000, "µg/m3": 1, "mg/m3": 1000 };
  switch (kind) {
    case "carbon_dioxide":
      return u === "ppm" || !u ? 1 : u === "ppb" ? 0.001 : undefined;
    case "carbon_monoxide":
      if (u in parts || !u) return u ? parts[u] / 1000 : 1;
      return u in mass ? mass[u] / PER_PPB.carbon_monoxide! / 1000 : undefined;
    case "volatile_organic_compounds_parts":
      return parts[u];
    case "nitrogen_dioxide":
    case "ozone":
      return u in parts ? parts[u] * PER_PPB[kind]! : u ? mass[u] : 1;
    case "radon":
      return /pci/i.test(u) ? 37 : 1;
    case "aqi":
    case "voc_index":
    case "humidity":
      return 1;
    default:
      return u ? mass[u] : 1;
  }
}

// ---- which sensors ----------------------------------------------------------

const CLASSES = new Set<string>(AIR_KINDS.filter((k) => k !== "voc_index"));

/** VOC indexes come without a class and without a unit; the name is all there is. */
export function airKindOf(st: HassEntity | undefined): AirKind | undefined {
  if (!st?.entity_id?.startsWith("sensor.")) return undefined;
  const cls = st.attributes?.device_class as string | undefined;
  if (cls && CLASSES.has(cls)) return cls as AirKind;
  return !cls && /(^|[._])voc_index(_\d+)?$/.test(st.entity_id) ? "voc_index" : undefined;
}

type Entry = { device_id?: string | null; labels?: string[]; hidden?: boolean; entity_category?: string | null };

function configured(c: AirRoomConfig, hass: HomeAssistant): AirPlace["sensors"] {
  return (Array.isArray(c.sensors) ? c.sensors : [])
    .map((s) => (typeof s === "string" ? { entity: s } : s))
    .filter((s): s is AirSensorConfig => !!s?.entity)
    .map((s) => ({ entity: s.entity, kind: s.kind && AIR_KINDS.includes(s.kind) ? s.kind : airKindOf(hass.states[s.entity]) }))
    .filter((s): s is AirPlace["sensors"][number] => !!s.kind);
}

const list = (v: string | string[] | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : []);

/**
 * The rooms with an air sensor. One sensor per kind and room; windows count
 * only by their own class, because a door may lead into the hall. Humidity
 * comes along where there is air to judge. A carbon monoxide detector counts
 * even without a room.
 */
export function airPlaces(hass: HomeAssistant, setup: AirSetup): AirPlace[] {
  const entries = (hass.entities ?? {}) as Record<string, Entry>;
  const devices = (hass.devices ?? {}) as Record<string, { labels?: string[] }>;
  const areas = (hass.areas ?? {}) as Record<string, { name?: string }>;
  const own = Array.isArray(setup.rooms) ? setup.rooms.filter(Boolean) : [];
  const wanted = setup.values?.length ? new Set<AirKind>(setup.values) : undefined;
  const passes = buildEntityFilterPredicate(setup, hass);
  const named = new Set(setup.include_entities ?? []);
  const taken = new Set(own.filter((r) => !r.area).flatMap((r) => configured(r, hass).map((s) => s.entity)));
  const places = new Map<string, AirPlace>();
  const best = new Map<string, { entity: string; score: number }>();
  const humid = new Map<string, { entity: string; device?: string | null }[]>();
  const place = (area: string): AirPlace => {
    let p = places.get(area);
    if (!p) places.set(area, (p = { key: area, name: areas[area]?.name ?? area, area, sensors: [], windows: [], detectors: [] }));
    return p;
  };
  const loose: AirPlace[] = [];
  const auto = setup.auto_discover !== false;
  const asked = new Set(own.map((r) => r.area).filter((a): a is string => !!a));

  for (const [id, st] of Object.entries(hass.states)) {
    const domain = id.split(".", 1)[0];
    if (domain !== "sensor" && domain !== "binary_sensor") continue;
    const cls = st.attributes?.device_class;
    const kind = domain === "sensor" ? airKindOf(st) : undefined;
    const detector = domain === "binary_sensor" && cls === "carbon_monoxide";
    const window = domain === "binary_sensor" && cls === "window";
    if ((!kind && !detector && !window) || taken.has(id)) continue;
    const entry = entries[id];
    if (entry?.entity_category || (!named.has(id) && isHiddenEntity(hass, id, entry))) continue;
    const area = entityAreaId(hass, id);
    if (!auto && !(area && asked.has(area))) continue;
    if (window) {
      if (area) place(area).windows.push(id);
      continue;
    }
    const labels = [...(entry?.labels ?? []), ...((entry?.device_id && devices[entry.device_id]?.labels) || [])];
    // Danger is not narrowed down by a list of what to show, only by what is left out.
    const danger = detector || kind === "carbon_monoxide";
    const loosely = danger ? buildEntityFilterPredicate({ exclude_area: setup.exclude_area, exclude_floor: setup.exclude_floor, exclude_entities: setup.exclude_entities, exclude_labels: setup.exclude_labels }, hass) : passes;
    if (!(area && asked.has(area) && !setup.exclude_entities?.includes(id)) && !loosely({ entityId: id, areaId: area, labels })) continue;
    if (!area) {
      if (!danger && !named.has(id)) continue;
      const name = String(st.attributes?.friendly_name ?? id);
      loose.push({ key: id, name, sensors: kind ? [{ entity: id, kind }] : [], windows: [], detectors: detector ? [id] : [] });
    } else if (detector) place(area).detectors.push(id);
    else if (kind === "humidity") {
      if (!wanted || wanted.has(kind)) humid.set(area, [...(humid.get(area) ?? []), { entity: id, device: entry?.device_id }]);
    } else if (kind && (danger || !wanted || wanted.has(kind))) {
      place(area);
      const score = (Number.isFinite(Number(st.state)) && st.state !== "" ? 2 : 0) + (st.attributes?.state_class === "measurement" ? 1 : 0);
      const key = `${area} ${kind}`;
      const have = best.get(key);
      if (!have || score > have.score) best.set(key, { entity: id, score });
    }
  }
  for (const [key, { entity }] of best) {
    const cut = key.lastIndexOf(" ");
    places.get(key.slice(0, cut))!.sensors.push({ entity, kind: key.slice(cut + 1) as AirKind });
  }

  // What was set for a room wins over what was found in it.
  const out: AirPlace[] = [];
  own.forEach((c, i) => {
    const found = c.area ? place(c.area) : undefined;
    const sensors = configured(c, hass);
    const windows = list(c.window);
    const chosen: AirPlace = {
      key: c.area ?? `own:${i}`,
      name: c.name || found?.name || String(hass.states[sensors[0]?.entity]?.attributes?.friendly_name ?? ""),
      area: c.area,
      sensors: sensors.length ? sensors : (found?.sensors ?? []),
      windows: windows.length ? windows : (found?.windows ?? []),
      purifier: c.purifier || undefined,
      detectors: found?.detectors ?? [],
    };
    if (found) places.delete(c.area!);
    out.push(chosen);
  });
  const rest = [...places.values()].sort((a, b) => a.name.localeCompare(b.name));
  const all = [...out, ...rest, ...loose].filter((p) => p.sensors.length || p.detectors.length);
  for (const p of all) {
    const near = p.area ? humid.get(p.area) : undefined;
    if (near && !p.sensors.some((s) => s.kind === "humidity") && p.sensors.some((s) => s.kind !== "carbon_monoxide")) {
      const same = near.find((h) => h.device && p.sensors.some((s) => entries[s.entity]?.device_id === h.device));
      p.sensors.push({ entity: (same ?? near[0]).entity, kind: "humidity" });
    }
    p.sensors.sort((a, b) => AIR_KINDS.indexOf(a.kind) - AIR_KINDS.indexOf(b.kind));
  }
  return all;
}

// ---- how good ----------------------------------------------------------------

export function airLimits(kind: AirKind, setup: AirSetup): AirLimits | undefined {
  const base = AIR_LIMITS[kind];
  const mine = setup.thresholds?.[kind];
  const good = Number(mine?.good ?? base?.good);
  if (!Number.isFinite(good) || kind === "carbon_monoxide" || kind === "humidity") return undefined;
  const bad = Number(mine?.bad ?? (mine?.good !== undefined && base && base.bad < good ? Infinity : (base?.bad ?? Infinity)));
  return { good, bad: bad >= good ? bad : good };
}

/** A level is left again only 5 % below its limit, or the advice would flicker. */
export function airLevelOf(value: number, limits: AirLimits, before?: AirLevel): AirLevel {
  const at = (limit: number, held: boolean): boolean => value > (held ? limit * 0.95 : limit);
  return at(limits.bad, before === 2) ? 2 : at(limits.good, (before ?? 0) > 0) ? 1 : 0;
}

export interface AirValue {
  entity: string;
  kind: AirKind;
  /** In the base unit. */
  value?: number;
  unit: string;
  factor: number;
  limits?: AirLimits;
  level?: AirLevel;
  /** `gone`: does not answer. `stale`: has not sent anything for hours. */
  trouble?: "gone" | "stale";
  /** When it last said something, for `stale`. */
  seen?: number;
}
export interface AirRoom extends AirPlace {
  values: AirValue[];
  /** The value that decides; none if nothing can be judged. */
  lead?: AirValue;
  level?: AirLevel;
  /** Since when a window is open. */
  openSince?: number;
  purifying?: boolean;
}

/** What the card remembers between two readings. */
export interface AirMemory {
  levels: Map<string, AirLevel>;
  /** Means over days, for radon. */
  means: Map<string, number>;
}

const HOUR = 3_600_000;

export function readAirRoom(hass: HomeAssistant, place: AirPlace, setup: AirSetup, memory: AirMemory, now = Date.now()): AirRoom {
  const stale = (setup.stale_hours ?? 3) * HOUR;
  const values = place.sensors.map(({ entity, kind }): AirValue => {
    const st = hass.states[entity];
    const unit = plainUnit(st?.attributes?.unit_of_measurement);
    const factor = unitFactor(kind, unit);
    const raw = st && st.state.trim() !== "" ? Number(st.state) : NaN;
    const v: AirValue = { entity, kind, unit, factor: factor ?? 1 };
    if (!Number.isFinite(raw)) return { ...v, trouble: "gone" };
    v.value = raw * (factor ?? 1);
    const seen = stale > 0 ? lastSeen(hass, entity) : undefined;
    if (seen?.reported && now - seen.at > stale) return { ...v, trouble: "stale", seen: seen.at };
    v.limits = factor === undefined ? undefined : airLimits(kind, setup);
    const judged = kind === "radon" ? memory.means.get(entity) : v.value;
    if (v.limits && judged !== undefined) {
      v.level = airLevelOf(judged, v.limits, memory.levels.get(entity));
      memory.levels.set(entity, v.level);
    }
    return v;
  });
  const share = (v: AirValue): number => v.value! / v.limits!.good;
  // Radon last among equals: what can be aired away now goes first. An index
  // is always about 100 in a good room, which says less than an amount does.
  const back = (v: AirValue): number => Number(v.kind === "radon" || (v.kind === "voc_index" && !v.level));
  const lead = values
    .filter((v) => v.level !== undefined)
    .sort((a, b) => b.level! - a.level! || back(a) - back(b) || share(b) - share(a))[0];
  const open = place.windows.map((id) => hass.states[id]).filter((st) => st?.state === "on");
  const since = open.map((st) => Date.parse(st.last_changed)).filter((t) => !Number.isNaN(t));
  return {
    ...place,
    values,
    lead,
    level: lead?.level,
    openSince: open.length ? Math.min(now, ...since) : undefined,
    purifying: place.purifier ? !["off", "unavailable", "unknown", undefined].includes(hass.states[place.purifier]?.state) : undefined,
  };
}

/** The worst first; without a reading last. */
export function byWorst(a: AirRoom, b: AirRoom): number {
  const share = (r: AirRoom): number => (r.lead?.limits ? r.lead.value! / r.lead.limits.good : 0);
  return (b.level ?? -1) - (a.level ?? -1) || share(b) - share(a);
}

// ---- carbon monoxide -----------------------------------------------------------

export interface CoAlarm {
  room: AirRoom;
  /** None if a detector went off, rather than a reading. */
  value?: AirValue;
  /** Leave now, or leave the room and have it looked at. */
  severe: boolean;
}

/** Can only be lowered. */
export function coLimits(setup: AirSetup): { warn: number; alarm: number } {
  const low = (v: unknown, most: number): number => (Number(v) > 0 ? Math.min(Number(v), most) : most);
  const alarm = low(setup.co_alarm, CO_ALARM);
  return { warn: Math.min(low(setup.co_warn, CO_WARN), alarm), alarm };
}

/** No mean, no delay, and a value that is old counts all the same. */
export function coAlarm(hass: HomeAssistant, rooms: readonly AirRoom[], setup: AirSetup): CoAlarm | undefined {
  const { warn, alarm } = coLimits(setup);
  const hits: CoAlarm[] = [];
  for (const room of rooms) {
    if (room.detectors.some((id) => hass.states[id]?.state === "on")) hits.push({ room, severe: true });
    for (const value of room.values)
      if (value.kind === "carbon_monoxide" && value.value !== undefined && value.value >= warn) hits.push({ room, value, severe: value.value >= alarm });
  }
  return hits.sort((a, b) => Number(b.severe) - Number(a.severe) || (b.value?.value ?? 0) - (a.value?.value ?? 0))[0];
}

/** Something that should watch for carbon monoxide says nothing. */
export function coSilent(hass: HomeAssistant, rooms: readonly AirRoom[]): boolean {
  return rooms.some(
    (r) => r.values.some((v) => v.kind === "carbon_monoxide" && v.trouble) || r.detectors.some((id) => !["on", "off"].includes(hass.states[id]?.state ?? "")),
  );
}

const USES_112 = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS NO LI CH GB".split(" "));
export const uses112 = (hass: HomeAssistant | undefined): boolean => USES_112.has(String((hass?.config as { country?: string | null } | undefined)?.country ?? ""));

// ---- what to do -----------------------------------------------------------------

export interface AirOutside {
  temperature?: number;
  /** In each kind's base unit. */
  values: Partial<Record<AirKind, number>>;
}

export function readOutside(hass: HomeAssistant, setup: AirSetup): AirOutside {
  const o = setup.outdoor ?? {};
  const out: AirOutside = { values: {} };
  const t = hass.states[o.temperature ?? ""];
  if (t) {
    const weather = t.entity_id?.startsWith("weather.");
    const raw = weather ? t.attributes?.temperature : t.state;
    const n = raw === "" || raw === null || raw === undefined ? NaN : Number(raw);
    const unit = String((weather ? t.attributes?.temperature_unit : t.attributes?.unit_of_measurement) ?? "");
    if (Number.isFinite(n)) out.temperature = unit.includes("F") ? ((n - 32) * 5) / 9 : n;
  }
  for (const kind of ["pm25", "pm10", "ozone", "nitrogen_dioxide"] as const) {
    const st = hass.states[o[kind] ?? ""];
    const f = unitFactor(kind, st?.attributes?.unit_of_measurement);
    if (st && f !== undefined && st.state !== "" && Number.isFinite(Number(st.state))) out.values[kind] = Number(st.state) * f;
  }
  return out;
}

export type AirVerb =
  | "good"
  | "now"
  | "soon"
  | "short"
  | "later"
  | "often"
  | "keep_shut"
  | "shut"
  | "can_shut"
  | "airing"
  | "better"
  | "wider"
  | "purify"
  | "purifying"
  | "source"
  | "unrated"
  | "stale"
  | "none";
export type AirReason =
  | "level"
  | "highest"
  | "open_good"
  | "open"
  | "falling"
  | "falling_until"
  | "steady"
  | "more_outside"
  | "not_with_outside"
  | "same_outside"
  | "no_outside"
  | "dirty_outside"
  | "temperature"
  | "last_value"
  | "no_answer"
  | "no_limit";

export interface AirAdvice {
  verb: AirVerb;
  reason: AirReason;
  /** Which kind the reason speaks of, and its level. */
  kind?: AirKind;
  level?: AirLevel;
  /** Minutes until good; the value or the temperature outside; the time of the last value. */
  n?: number;
  /** The window is open and it helps, or may. */
  works?: boolean;
}

export interface AirPast {
  /** Of the lead value, in its base unit. */
  steps?: readonly SeriesPoint[];
}

const MINUTE = 60_000;

/**
 * "Air the room" only where that helps. With a window open the question is
 * whether it works, and the trend answers it, not the contact.
 */
export function airAdvice(room: AirRoom, outside: AirOutside, setup: AirSetup, past: AirPast = {}, now = Date.now()): AirAdvice {
  const lead = room.lead;
  if (!lead) {
    const old = room.values.filter((v) => v.trouble === "stale").sort((a, b) => b.seen! - a.seen!)[0];
    if (room.values.some((v) => !v.trouble)) return { verb: "unrated", reason: "no_limit" };
    return old ? { verb: "stale", reason: "last_value", n: old.seen } : { verb: "none", reason: "no_answer" };
  }
  const { kind } = lead;
  const level = lead.level!;
  const there = outside.values[kind];
  const asks = ASKS_OUTSIDE.has(kind);
  const dirtier = there !== undefined && there >= lead.value! * 0.8;
  const state = { reason: "level" as const, kind, level };
  const purifier = DUST.has(kind) && room.purifier ? { verb: (room.purifying ? "purifying" : "purify") as AirVerb } : undefined;

  if (room.openSince !== undefined && kind !== "radon") {
    const minutes = (now - room.openSince) / MINUTE;
    if (asks && dirtier && level) return { verb: "shut", reason: "more_outside", kind, level, n: there };
    if (!level) return { verb: "can_shut", reason: "open_good", level };
    if (minutes >= 3) {
      const change = airTrend(past.steps, lead.value!, Math.min(minutes, 8) * MINUTE, now);
      if (change !== undefined && change < -0.04) {
        const n = minutesUntilGood(room, past.steps, now);
        return { verb: "better", reason: n ? "falling_until" : "falling", kind, level, n, works: true };
      }
      if (minutes >= 10 && change !== undefined) return { verb: "wider", reason: "steady", kind, level };
    }
    return { verb: "airing", reason: "open", kind, level, works: true };
  }
  if (!level) return { verb: "good", reason: room.values.filter((v) => v.level !== undefined).length > 1 ? "highest" : "level", kind, level };
  if (kind === "radon") return { ...state, verb: "often" };
  if (asks) {
    if (dirtier) return purifier ? { ...purifier, reason: "not_with_outside", kind, level, n: there } : { verb: "keep_shut", reason: "same_outside", kind, level, n: there };
    if (there === undefined) return purifier ? { ...state, ...purifier } : { verb: "source", reason: "no_outside", kind, level };
    return { ...state, verb: level > 1 ? "now" : "soon" };
  }
  for (const k of ["pm25", "pm10", "ozone"] as const) {
    const v = outside.values[k];
    const limits = airLimits(k, setup);
    if (v !== undefined && limits && v > limits.bad) return { verb: "short", reason: "dirty_outside", kind: k, level, n: v };
  }
  const t = outside.temperature;
  if (t !== undefined && t >= (setup.hot_above ?? 30)) return { verb: level > 1 ? "short" : "later", reason: "temperature", kind, level, n: t };
  if (t !== undefined && t <= (setup.cold_below ?? 0)) return { verb: "short", reason: "temperature", kind, level, n: t };
  return { ...state, verb: level > 1 ? "now" : "soon" };
}

/** Change against `ms` ago, as a share; undefined without a reading from then. */
export function airTrend(steps: readonly SeriesPoint[] | undefined, value: number, ms: number, now: number): number | undefined {
  const before = (steps ?? []).filter((p) => p.t <= now - ms && p.v !== null);
  const then = before[before.length - 1]?.v;
  return then ? (value - then) / then : undefined;
}

/**
 * Minutes until carbon dioxide is good: an exponential fall towards the air
 * outside, fitted to what was measured since the window opened. Only CO₂, whose
 * outdoor level is known, and only if the readings do fall like that.
 */
export function minutesUntilGood(room: AirRoom, steps: readonly SeriesPoint[] | undefined, now: number): number | undefined {
  const lead = room.lead;
  if (!steps || lead?.kind !== "carbon_dioxide" || room.openSince === undefined || !lead.limits) return undefined;
  const good = lead.limits.good;
  if (now - room.openSince < 4 * MINUTE || lead.value! <= good || good <= CO2_OUTDOORS) return undefined;
  const from = Math.max(room.openSince + MINUTE, now - 15 * MINUTE);
  const points = steps
    .filter((p): p is { t: number; v: number } => p.t >= from && p.v !== null && p.v > CO2_OUTDOORS)
    .map((p) => [(p.t - now) / MINUTE, Math.log(p.v - CO2_OUTDOORS)] as const);
  if (points.length < 4) return undefined;
  const mean = (i: 0 | 1): number => points.reduce((s, p) => s + p[i], 0) / points.length;
  const [mx, my] = [mean(0), mean(1)];
  const sum = (f: (x: number, y: number) => number): number => points.reduce((s, [x, y]) => s + f(x - mx, y - my), 0);
  const [sxy, sxx, syy] = [sum((x, y) => x * y), sum((x) => x * x), sum((_, y) => y * y)];
  if (!sxx || !syy || (sxy * sxy) / (sxx * syy) < 0.9) return undefined;
  const rate = -sxy / sxx;
  if (rate < 0.01) return undefined;
  const minutes = Math.log((lead.value! - CO2_OUTDOORS) / (good - CO2_OUTDOORS)) / rate;
  return minutes > 45 ? undefined : minutes < 8 ? Math.max(1, Math.ceil(minutes)) : Math.round(minutes / 5) * 5;
}

/** Since when the value has been at this level or worse; undefined if longer than the past reaches. */
export function levelSince(steps: readonly SeriesPoint[] | undefined, limits: AirLimits | undefined, level: AirLevel, now: number): number | undefined {
  if (!steps?.length || !limits || !level) return undefined;
  const limit = (level === 2 ? limits.bad : limits.good) * 0.95;
  let since: number | undefined;
  for (let i = steps.length - 1; i >= 0; i--) {
    const v = steps[i].v;
    if (v === null || v <= limit) return since;
    since = Math.min(now, steps[i].t);
  }
  return undefined;
}

// ---- the day -----------------------------------------------------------------------

/** The worst level of each hour, oldest first; undefined where nothing was recorded. */
export function hourLevels(
  room: AirRoom,
  means: ReadonlyMap<string, readonly (number | null)[]>,
  hours = 24,
): (AirLevel | undefined)[] {
  return Array.from({ length: hours }, (_, i) => {
    if (i === hours - 1 && room.level !== undefined) return room.level;
    let worst: AirLevel | undefined;
    for (const v of room.values) {
      const m = means.get(v.entity)?.[i];
      if (!v.limits || v.kind === "radon" || m === null || m === undefined) continue;
      const level = airLevelOf(m, v.limits);
      if (worst === undefined || level > worst) worst = level;
    }
    return worst;
  });
}
