/**
 * What a plant's device measures besides soil moisture (#233): light,
 * nutrients, temperature, humidity, battery, each with its range where the
 * device or the config gives one. And where a `plant.*` entity keeps its
 * moisture: newer versions of the plant integration dropped the attribute and
 * leave the reading to a sensor on the plant's device.
 */

import type { HomeAssistant, PlantEntryConfig, PlantReadingKind } from "../types";
import { deviceSiblings } from "./last-seen";
import { moistureOf } from "./plants";

export const PLANT_READING_KINDS: readonly PlantReadingKind[] = ["light", "conductivity", "temperature", "humidity", "battery"];

export const PLANT_READING_ICONS: Record<PlantReadingKind, string> = {
  light: "mdi:white-balance-sunny",
  conductivity: "mdi:flask-outline",
  temperature: "mdi:thermometer",
  humidity: "mdi:cloud-percent-outline",
  battery: "mdi:battery",
};

/** Below this a battery counts as low, where the config sets nothing. */
export const PLANT_BATTERY_LOW = 20;

type Kind = PlantReadingKind | "moisture";

/** The plant integration's word (translation key), and the sensor's device class. */
const WORDS: Record<Kind, { key: string; classes: string[]; legacy: string }> = {
  moisture: { key: "moisture", classes: ["moisture"], legacy: "moisture" },
  light: { key: "illuminance", classes: ["illuminance"], legacy: "brightness" },
  conductivity: { key: "conductivity", classes: ["conductivity"], legacy: "conductivity" },
  temperature: { key: "temperature", classes: ["temperature"], legacy: "temperature" },
  humidity: { key: "humidity", classes: ["humidity"], legacy: "humidity" },
  battery: { key: "battery", classes: ["battery"], legacy: "battery" },
};

interface Entry {
  translation_key?: string | null;
}

const isPlant = (id: string) => id.startsWith("plant.");
const keyOf = (hass: HomeAssistant, id: string) => (hass.entities as Record<string, Entry> | undefined)?.[id]?.translation_key ?? undefined;
const classOf = (hass: HomeAssistant, id: string) => String(hass.states[id]?.attributes.device_class ?? "");
const sensorsNear = (hass: HomeAssistant, id: string) => deviceSiblings(hass, id).filter((s) => s.startsWith("sensor.") && hass.states[s]);

/** Core's plant integration names its sensors: `sensors: { "sensor.x": "moisture" }`. */
function fromAttribute(hass: HomeAssistant, id: string, kind: Kind): string | undefined {
  const map = hass.states[id]?.attributes.sensors;
  if (!map || typeof map !== "object") return undefined;
  return Object.entries(map as Record<string, unknown>).find(([entity, reading]) => reading === WORDS[kind].legacy && hass.states[entity])?.[0];
}

function pickSensor(hass: HomeAssistant, ids: string[], kind: Kind): string | undefined {
  const { key, classes } = WORDS[kind];
  return (
    ids.find((id) => keyOf(hass, id) === key) ??
    // The soil's own temperature is not the plant's.
    ids.find((id) => classes.includes(classOf(hass, id)) && !/soil_temperature/.test(`${keyOf(hass, id) ?? ""} ${id}`))
  );
}

/** The sensor a `plant.*` entity's moisture comes from, where it has no attribute of its own. */
export function moistureSource(hass: HomeAssistant, id: string): string | undefined {
  if (!isPlant(id) || moistureOf(hass.states[id]) !== undefined) return undefined;
  return fromAttribute(hass, id, "moisture") ?? pickSensor(hass, sensorsNear(hass, id), "moisture");
}

/** A plant's moisture, wherever it is kept. */
export function plantMoisture(hass: HomeAssistant, id: string): number | undefined {
  const source = moistureSource(hass, id);
  return moistureOf(hass.states[source ?? id]);
}

/** The sensors the plant integration copies: "external_sensor" on each of its own. */
function externalSensors(hass: HomeAssistant, id: string): string[] {
  return sensorsNear(hass, id)
    .map((s) => hass.states[s]?.attributes.external_sensor)
    .filter((s): s is string => typeof s === "string" && !!hass.states[s]);
}

/**
 * Found sensors that are a listed `plant.*` once more: the integration's own
 * moisture sensor, and the real one behind it.
 */
export function withoutPlantDoubles(hass: HomeAssistant, own: readonly string[], found: readonly string[]): string[] {
  const doubles = new Set<string>();
  for (const id of own) {
    if (!isPlant(id)) continue;
    for (const s of sensorsNear(hass, id)) doubles.add(s);
    for (const s of externalSensors(hass, id)) doubles.add(s);
    const map = hass.states[id]?.attributes.sensors;
    if (map && typeof map === "object") for (const s of Object.keys(map)) doubles.add(s);
  }
  return found.filter((id) => !doubles.has(id));
}

/** The sensor for one reading: the config's, else one on the plant's device. */
export function readingEntity(hass: HomeAssistant, id: string, kind: PlantReadingKind, entry?: PlantEntryConfig): string | undefined {
  const own = entry?.[kind];
  if (own) return own;
  if (isPlant(id)) {
    const near = fromAttribute(hass, id, kind) ?? pickSensor(hass, sensorsNear(hass, id), kind);
    if (near) return near;
    // The integration has no battery: it sits on the device of the real sensor.
    for (const source of externalSensors(hass, id)) {
      const hit = kind === "battery" ? pickSensor(hass, sensorsNear(hass, source), kind) : undefined;
      if (hit) return hit;
    }
    return undefined;
  }
  const near = sensorsNear(hass, id);
  // A gateway with several soil sensors: none of its readings is this plant's.
  if (near.some((s) => classOf(hass, s) === "moisture")) return undefined;
  return pickSensor(hass, near, kind);
}

/** The plant device's `number` for a limit, "min_illuminance" and the like. */
export function limitEntity(hass: HomeAssistant, id: string, side: "min" | "max", kind: Kind): string | undefined {
  if (!isPlant(id)) return undefined;
  const key = `${side}_${WORDS[kind].key}`;
  const numbers = deviceSiblings(hass, id).filter((n) => n.startsWith("number.") && hass.states[n]);
  return numbers.find((n) => keyOf(hass, n) === key) ?? numbers.find((n) => !keyOf(hass, n) && n.endsWith(`_${key}`));
}

export function deviceLimit(hass: HomeAssistant, id: string, side: "min" | "max", kind: Kind): number | undefined {
  const entity = limitEntity(hass, id, side, kind);
  const v = entity ? parseFloat(hass.states[entity]?.state ?? "") : NaN;
  return Number.isFinite(v) ? v : undefined;
}

export interface PlantReading {
  kind: PlantReadingKind;
  entity: string;
  value?: number;
  unit: string;
  min?: number;
  max?: number;
  level: "ok" | "low" | "high" | "unknown";
}

export function plantReadings(hass: HomeAssistant, id: string, kinds: readonly PlantReadingKind[], entry?: PlantEntryConfig): PlantReading[] {
  const out: PlantReading[] = [];
  for (const kind of PLANT_READING_KINDS) {
    if (!kinds.includes(kind)) continue;
    const entity = readingEntity(hass, id, kind, entry);
    if (!entity) continue;
    const st = hass.states[entity];
    const v = parseFloat(st?.state ?? "");
    const value = Number.isFinite(v) ? v : undefined;
    const min = entry?.[`${kind}_min`] ?? deviceLimit(hass, id, "min", kind) ?? (kind === "battery" ? PLANT_BATTERY_LOW : undefined);
    const max = kind === "battery" ? undefined : (entry?.[`${kind}_max`] ?? deviceLimit(hass, id, "max", kind));
    out.push({
      kind,
      entity,
      value,
      unit: String(st?.attributes.unit_of_measurement ?? ""),
      min,
      max,
      level: value === undefined ? "unknown" : min !== undefined && value < min ? "low" : max !== undefined && value > max ? "high" : "ok",
    });
  }
  return out;
}

/**
 * Where the value and the good range sit on the small bar, 0 to 1. The range
 * takes the middle, with half its width to either side. Undefined without
 * both limits: there is no scale to draw then. A battery's scale is its own.
 */
export function readingBar(r: PlantReading): { from: number; to: number; at: number } | undefined {
  if (r.value === undefined) return undefined;
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  if (r.kind === "battery") return { from: clamp((r.min ?? 0) / 100), to: 1, at: clamp(r.value / 100) };
  if (r.min === undefined || r.max === undefined || r.max <= r.min) return undefined;
  const pad = (r.max - r.min) / 2;
  const at = (x: number) => clamp((x - r.min! + pad) / (r.max! - r.min! + 2 * pad));
  return { from: at(r.min), to: at(r.max), at: at(r.value) };
}

/** Every entity whose change can alter the plant's row. */
export function plantWatched(hass: HomeAssistant, id: string, kinds: readonly PlantReadingKind[], entry?: PlantEntryConfig): string[] {
  const out: (string | undefined)[] = [moistureSource(hass, id), limitEntity(hass, id, "min", "moisture"), limitEntity(hass, id, "max", "moisture")];
  for (const kind of kinds) out.push(readingEntity(hass, id, kind, entry), limitEntity(hass, id, "min", kind), limitEntity(hass, id, "max", kind));
  return out.filter((e): e is string => !!e);
}
