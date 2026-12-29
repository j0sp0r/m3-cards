import type { HomeAssistant, NameSource } from "../types";
import { entityAreaId, passesAreaFloor, hasAreaFloorFilter, type AreaFloorFilter } from "./area-floor";
export { areaFloorId, areaFloorOpts } from "./area-floor";
import { buildEntityFilterPredicate, type EntityFilterConfig } from "./entity-filter";

interface EntityRegistryEntry {
  entity_id: string;
  area_id?: string | null;
  device_id?: string | null;
  labels?: string[];
  platform?: string | null;
  /** The frontend's display registry says `hidden`; the full one `hidden_by`. */
  hidden?: boolean;
  hidden_by?: string | null;
}

interface DeviceRegistryEntry {
  id: string;
  area_id?: string | null;
  name?: string | null;
  name_by_user?: string | null;
  labels?: string[];
  model?: string | null;
}

interface AreaRegistryEntry {
  area_id: string;
  name: string;
  icon?: string | null;
}

interface RegistrySnapshot {
  entityEntries: EntityRegistryEntry[];
  entryByEntityId: Map<string, EntityRegistryEntry>;
  deviceById: Map<string, DeviceRegistryEntry>;
  areaById: Map<string, AreaRegistryEntry>;
}

/**
 * The three registries, without asking the backend for them again.
 *
 * The frontend already holds all three on `hass` for its own use, which the
 * area functions at the bottom of this file have relied on all along. The
 * discover* functions did not: each one fired its own
 * `config/entity_registry/list` and friends, so a dashboard with six
 * discovering cards fetched the same several-thousand-entry registry six
 * times over the websocket, on every reconnect.
 *
 * Entity ids come from the record's keys rather than the entries, because the
 * frontend's display registry is a lighter shape than the full one and only
 * the keys are guaranteed.
 *
 * The websocket path stays for a frontend old enough to lack the snapshots.
 * One difference is worth knowing: the snapshot omits disabled entities. That
 * is harmless here — every caller starts from `hass.states`, and a disabled
 * entity has no state.
 */
async function getRegistries(hass: HomeAssistant): Promise<RegistrySnapshot> {
  const entities = hass.entities as Record<string, Omit<EntityRegistryEntry, "entity_id">> | undefined;
  const devices = hass.devices as Record<string, DeviceRegistryEntry> | undefined;
  const areas = hass.areas as Record<string, AreaRegistryEntry> | undefined;

  if (entities && devices && areas) {
    const entityEntries = Object.entries(entities).map(([entity_id, entry]) => ({
      ...entry,
      entity_id,
    }));
    return {
      entityEntries,
      entryByEntityId: new Map(entityEntries.map((e) => [e.entity_id, e])),
      deviceById: new Map(Object.entries(devices).map(([id, d]) => [id, { ...d, id }])),
      areaById: new Map(Object.entries(areas).map(([area_id, a]) => [area_id, { ...a, area_id }])),
    };
  }

  const [entityEntries, deviceEntries, areaEntries] = await Promise.all([
    hass.callWS<EntityRegistryEntry[]>({ type: "config/entity_registry/list" }),
    hass.callWS<DeviceRegistryEntry[]>({ type: "config/device_registry/list" }),
    hass.callWS<AreaRegistryEntry[]>({ type: "config/area_registry/list" }),
  ]);
  return {
    entityEntries,
    entryByEntityId: new Map(entityEntries.map((e) => [e.entity_id, e])),
    deviceById: new Map(deviceEntries.map((d) => [d.id, d])),
    areaById: new Map(areaEntries.map((a) => [a.area_id, a])),
  };
}

/**
 * Whether the user has hidden this entity in Home Assistant — by hand, or
 * through a group created with "hide members", which hides every member. A
 * hidden entity is one the user has asked not to see on automatically built
 * dashboards, so discovery leaves it out (#33). Naming it in a card's own list
 * or in `include_entities` still shows it.
 */
export function isHiddenEntity(
  hass: HomeAssistant,
  entityId: string,
  entry?: { hidden?: boolean; hidden_by?: string | null },
): boolean {
  const e = entry ?? (hass.entities as Record<string, { hidden?: boolean; hidden_by?: string | null }> | undefined)?.[entityId];
  return !!(e?.hidden || e?.hidden_by);
}

export interface DiscoverPowerOptions extends AreaFloorFilter {
  includeAreas?: string[];
  /** Only what carries one of these labels, on the entity or its device. */
  includeLabels?: string[];
  /** Nothing that carries one of these labels, on the entity or its device (#118). */
  excludeLabels?: string[];
  excludeEntities?: string[];
  /** Nothing from these integrations, by domain, such as `remote_homeassistant`. */
  excludeIntegrations?: string[];
}

// Looks up the integration (domain) that owns an entity, e.g. "utility_meter"
// — used to gate editor-only actions (like calibration) to entities backed
// by that specific platform, rather than showing them for arbitrary sensors.
export async function getEntityPlatform(
  hass: HomeAssistant,
  entityId: string,
): Promise<string | undefined> {
  try {
    const entry = await hass.callWS<{ platform?: string }>({
      type: "config/entity_registry/get",
      entity_id: entityId,
    });
    return entry.platform;
  } catch {
    return undefined;
  }
}

// Auto-discovers entities by domain + device_class from hass.states,
// narrowing by area/label only when the caller actually configured those
// filters — avoids the entity/device registry round-trips otherwise.
async function discoverByDeviceClass(
  hass: HomeAssistant,
  domains: string[],
  deviceClasses: string[],
  opts: DiscoverPowerOptions,
): Promise<string[]> {
  const exclude = new Set(opts.excludeEntities ?? []);
  const domainSet = new Set(domains);
  const classSet = new Set(deviceClasses);
  const candidates = Object.values(hass.states)
    .filter((s) => {
      const domain = s.entity_id.split(".", 1)[0];
      return (
        domainSet.has(domain) &&
        classSet.has(s.attributes.device_class) &&
        !exclude.has(s.entity_id) &&
        !isHiddenEntity(hass, s.entity_id)
      );
    })
    .map((s) => s.entity_id);
  return narrowDiscovered(hass, candidates, opts);
}

/**
 * Area and labels on what discovery found, read only when configured. Labels
 * count on the entity and on its device, as the overview cards read them; an
 * excluded label always wins (#118).
 */
async function narrowDiscovered(hass: HomeAssistant, candidates: string[], opts: DiscoverPowerOptions): Promise<string[]> {
  const labelled = labelFilter(hass, opts.includeLabels, opts.excludeLabels);
  const platforms = new Set(opts.excludeIntegrations ?? []);
  const entities = hass.entities as Record<string, { platform?: string }> | undefined;
  const byLabel = candidates.filter((id) => labelled(id) && !platforms.has(entities?.[id]?.platform ?? ""));
  if (!hasAreaFloorFilter(opts)) return byLabel;

  const { entryByEntityId, deviceById } = await getRegistries(hass);
  return byLabel.filter((entityId) => {
    const entry = entryByEntityId.get(entityId);
    // Without a registry entry there is no area: it passes only filters that ask for none.
    const area = entry ? (entry.area_id ?? (entry.device_id ? deviceById.get(entry.device_id)?.area_id : undefined)) : undefined;
    return passesAreaFloor(hass, area, opts);
  });
}

export async function discoverPowerEntities(
  hass: HomeAssistant,
  opts: DiscoverPowerOptions,
): Promise<string[]> {
  return discoverByDeviceClass(hass, ["sensor"], ["power"], opts);
}

/** Soil moisture sensors, for the plant card (#165). */
export async function discoverMoistureEntities(
  hass: HomeAssistant,
  opts: DiscoverPowerOptions,
): Promise<string[]> {
  return discoverByDeviceClass(hass, ["sensor"], ["moisture"], opts);
}

export async function discoverBatteryEntities(
  hass: HomeAssistant,
  opts: DiscoverPowerOptions & { keep?: string[] },
): Promise<string[]> {
  const found = await discoverByDeviceClass(hass, ["sensor", "binary_sensor"], ["battery"], opts);
  // Many devices report their battery twice, as a level and as "low: yes/no".
  // The level says more, so the other one is left out — unless `keep` names it.
  const registry = hass.entities as Record<string, { device_id?: string | null }> | undefined;
  const deviceOf = (id: string): string | undefined => registry?.[id]?.device_id ?? undefined;
  const withLevel = new Set(found.filter((id) => id.startsWith("sensor.")).map(deviceOf));
  const keep = new Set(opts.keep ?? []);
  return found.filter((id) => {
    const device = deviceOf(id);
    return id.startsWith("sensor.") || keep.has(id) || !device || !withLevel.has(device);
  });
}

// Windows and doors for the openings card: binary sensors of the four
// opening classes.
export async function discoverOpeningEntities(
  hass: HomeAssistant,
  opts: DiscoverPowerOptions,
): Promise<string[]> {
  return discoverByDeviceClass(hass, ["binary_sensor"], ["door", "window", "opening", "garage_door"], opts);
}

/** Every cover, for the openings card's `include_covers` (#137). */
export async function discoverOpeningCovers(hass: HomeAssistant, opts: DiscoverPowerOptions): Promise<string[]> {
  const exclude = new Set(opts.excludeEntities ?? []);
  const candidates = Object.keys(hass.states).filter(
    (id) => id.startsWith("cover.") && !exclude.has(id) && !isHiddenEntity(hass, id),
  );
  return narrowDiscovered(hass, candidates, opts);
}

// Auto-discovers every `person.*` entity — unlike the device_class-based
// helpers above, `person` has no device_class, so this filters by domain
// alone (still supports the same area/label narrowing).
export async function discoverPersonEntities(
  hass: HomeAssistant,
  opts: DiscoverPowerOptions,
): Promise<string[]> {
  const exclude = new Set(opts.excludeEntities ?? []);
  const candidates = Object.keys(hass.states).filter(
    (id) => id.startsWith("person.") && !exclude.has(id) && !isHiddenEntity(hass, id),
  );
  return narrowDiscovered(hass, candidates, opts);
}

export interface DiscoverClimateRoomsOptions {
  filter?: EntityFilterConfig;
  nameStrip?: string[];
}

// Recognizes what kind of climate device an entity belongs to, so "mixed"
// mode (see m3-climate-overview-card's `mode` config) can prefer a group
// thermostat's own reading over an individual radiator valve's inaccurate
// onboard sensor. "plain" is the fallback when nothing matches.
export type ClimateTier = "group" | "wall" | "valve" | "plain";

const TIER_PATTERNS: Record<Exclude<ClimateTier, "plain">, string[]> = {
  group: [
    "HmIP-HEATING",
    "heizgruppe",
    "heating[ _-]?group",
    // Integrations whose whole purpose is to front several real thermostats.
    "versatile_thermostat",
    "better_thermostat",
    "generic_thermostat",
    "climate[ _-]?group",
  ],
  wall: ["HmIP-STHD", "HmIP-WTH", "wandthermostat", "wall[ _-]?thermostat"],
  valve: ["HmIP-eTRV", "eTRV", "TRV", "ventil", "radiator[ _-]?valve"],
};

function classifyTier(haystack: string): ClimateTier {
  const matches = (patterns: string[]) =>
    patterns.some((pattern) => {
      try {
        return new RegExp(pattern, "i").test(haystack);
      } catch {
        return false;
      }
    });
  if (matches(TIER_PATTERNS.group)) return "group";
  if (matches(TIER_PATTERNS.wall)) return "wall";
  if (matches(TIER_PATTERNS.valve)) return "valve";
  return "plain";
}

// Temperature sensors prefer a freestanding ("plain") sensor over one built
// into a wall thermostat or radiator valve — those run warmer/cooler than
// the room — unless a "group" thermostat (fronting several real devices)
// offers its own reading. Climate entities go the other way: a group
// thermostat wins outright, then a wall thermostat, then a valve.
const TEMP_TIER_PRIORITY: ClimateTier[] = ["group", "plain", "wall", "valve"];
const CLIMATE_TIER_PRIORITY: ClimateTier[] = ["group", "wall", "valve", "plain"];

function pickByTier(
  candidates: Map<ClimateTier, string>,
  priority: ClimateTier[],
): { entity?: string; tier?: ClimateTier } {
  for (const tier of priority) {
    const entity = candidates.get(tier);
    if (entity) return { entity, tier };
  }
  return {};
}

export interface DiscoveredClimateRoom {
  key: string;
  areaId?: string;
  /**
   * The device the sensors sit on, when they have one. Only interesting for a
   * room that has no area: that is the one case where the device is the sole
   * remaining handle on what else belongs to this room.
   */
  deviceId?: string;
  name: string;
  icon?: string;
  /** Undefined when the room has only a thermostat and no dedicated
   * temperature sensor. */
  temperatureEntity?: string;
  humidityEntity?: string;
  climateEntity?: string;
  /** Tier of `climateEntity`, when present — see `ClimateTier`. */
  climateTier?: ClimateTier;
}

function stripFallbackName(raw: string, patterns: string[]): string {
  let name = raw;
  for (const pattern of patterns) {
    try {
      name = name.replace(new RegExp(pattern, "i"), "");
    } catch {
      // ignore invalid user-supplied regex
    }
  }
  return name.trim() || raw;
}

interface ClimateRoomBucket {
  key: string;
  areaId?: string;
  deviceId?: string;
  temps: Map<ClimateTier, string>;
  climates: Map<ClimateTier, string>;
  humidity?: string;
  fallbackName: string;
}

// Groups temperature sensors, humidity sensors and thermostats into "rooms":
// entities assigned to a Home Assistant area are grouped by that area (using
// the area's registry name/icon); entities without an area but sharing a
// device (e.g. a combo temp+humidity sensor) are grouped by device instead,
// using the device's name; anything left over becomes a solo room named from
// its own (name_strip-cleaned) friendly name. Rooms with neither a
// temperature sensor nor a thermostat are dropped — humidity alone doesn't
// make a room.
export async function discoverClimateRooms(
  hass: HomeAssistant,
  opts: DiscoverClimateRoomsOptions,
): Promise<DiscoveredClimateRoom[]> {
  const nameStrip = opts.nameStrip ?? [];
  const passesFilter = buildEntityFilterPredicate(opts.filter, hass);

  const isSensor = (entityId: string, deviceClass: string): boolean => {
    if (!entityId.startsWith("sensor.")) return false;
    const st = hass.states[entityId];
    return !!st && st.attributes.device_class === deviceClass;
  };

  const tempIds = Object.keys(hass.states).filter((id) => isSensor(id, "temperature"));
  const humidityIds = Object.keys(hass.states).filter((id) => isSensor(id, "humidity"));
  const climateIds = Object.keys(hass.states).filter((id) => id.startsWith("climate."));
  if (tempIds.length === 0 && climateIds.length === 0) return [];

  const { entryByEntityId, deviceById, areaById } =
    await getRegistries(hass);

  function resolve(entityId: string): { areaId?: string; deviceId?: string; labels: string[]; tier: ClimateTier } {
    const entry = entryByEntityId.get(entityId);
    const device = entry?.device_id ? deviceById.get(entry.device_id) : undefined;
    const haystack = [
      device?.model ?? "",
      device?.name_by_user ?? device?.name ?? "",
      entry?.platform ?? "",
      entityId,
      hass.states[entityId]?.attributes.friendly_name ?? "",
    ].join(" ");
    return {
      areaId: entry?.area_id ?? device?.area_id ?? undefined,
      deviceId: entry?.device_id ?? undefined,
      labels: [...(entry?.labels ?? []), ...(device?.labels ?? [])],
      tier: classifyTier(haystack),
    };
  }

  const buckets = new Map<string, ClimateRoomBucket>();

  const named = new Set(opts.filter?.include_entities ?? []);

  function bucketFor(entityId: string, kind: "temp" | "humidity" | "climate"): void {
    if (!named.has(entityId) && isHiddenEntity(hass, entityId, entryByEntityId.get(entityId))) return;
    const { areaId, deviceId, labels, tier } = resolve(entityId);
    if (!passesFilter({ entityId, areaId, labels })) return;
    const key = areaId ? `area:${areaId}` : deviceId ? `device:${deviceId}` : `solo:${entityId}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      const friendlyName = hass.states[entityId]?.attributes.friendly_name ?? entityId;
      bucket = {
        key,
        areaId,
        deviceId,
        temps: new Map(),
        climates: new Map(),
        fallbackName: stripFallbackName(friendlyName, nameStrip),
      };
      buckets.set(key, bucket);
    }
    if (kind === "temp" && !bucket.temps.has(tier)) bucket.temps.set(tier, entityId);
    if (kind === "climate" && !bucket.climates.has(tier)) bucket.climates.set(tier, entityId);
    if (kind === "humidity" && !bucket.humidity) bucket.humidity = entityId;
  }

  for (const id of tempIds) bucketFor(id, "temp");
  for (const id of climateIds) bucketFor(id, "climate");
  for (const id of humidityIds) bucketFor(id, "humidity");

  const rooms: DiscoveredClimateRoom[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.temps.size === 0 && bucket.climates.size === 0) continue;
    const area = bucket.areaId ? areaById.get(bucket.areaId) : undefined;
    const device = !area && bucket.deviceId ? deviceById.get(bucket.deviceId) : undefined;
    const rawName = area?.name ?? device?.name_by_user ?? device?.name ?? bucket.fallbackName;
    const name = area ? rawName : stripFallbackName(rawName, nameStrip);
    const temp = pickByTier(bucket.temps, TEMP_TIER_PRIORITY);
    const climate = pickByTier(bucket.climates, CLIMATE_TIER_PRIORITY);
    rooms.push({
      key: bucket.key,
      areaId: bucket.areaId,
      deviceId: bucket.deviceId,
      name,
      icon: area?.icon ?? undefined,
      temperatureEntity: temp.entity,
      humidityEntity: bucket.humidity,
      climateEntity: climate.entity,
      climateTier: climate.tier,
    });
  }
  return rooms;
}

// ---- one sensor of a device class per area --------------------------------

export interface DiscoveredAreaSensor {
  areaId?: string;
  name: string;
  entity: string;
}

/**
 * One sensor of `deviceClass` per area, for the multi graph card when it
 * compares something other than temperature or humidity (those go through
 * `discoverClimateRooms`, as on the climate overview card). Config and
 * diagnostic entities, hidden and disabled ones are skipped; within an area a
 * `measurement` sensor with a number wins over one without. A sensor without
 * an area is taken only when `include_entities` names it, and then under its
 * own name with `nameStrip` applied.
 */
export async function discoverAreaSensors(
  hass: HomeAssistant,
  deviceClass: string,
  opts: DiscoverClimateRoomsOptions,
): Promise<DiscoveredAreaSensor[]> {
  const passesFilter = buildEntityFilterPredicate(opts.filter, hass);
  const named = new Set(opts.filter?.include_entities ?? []);
  const { entryByEntityId, deviceById, areaById } = await getRegistries(hass);
  const score = (id: string): number => {
    const st = hass.states[id];
    const numeric = Number.isFinite(Number(st?.state)) ? 2 : 0;
    return numeric + (st?.attributes?.state_class === "measurement" ? 1 : 0);
  };
  const byKey = new Map<string, DiscoveredAreaSensor & { score: number }>();
  for (const [id, st] of Object.entries(hass.states)) {
    if (!id.startsWith("sensor.") || st.attributes?.device_class !== deviceClass) continue;
    const entry = entryByEntityId.get(id) as (RegistryEntity & { labels?: string[] }) | undefined;
    if (entry?.entity_category || entry?.disabled_by) continue;
    if (!named.has(id) && isHiddenEntity(hass, id, entry)) continue;
    const device = entry?.device_id ? deviceById.get(entry.device_id) : undefined;
    const areaId = entry?.area_id ?? device?.area_id ?? undefined;
    const labels = [...(entry?.labels ?? []), ...(device?.labels ?? [])];
    if (!passesFilter({ entityId: id, areaId, labels })) continue;
    if (!areaId && !named.has(id)) continue;
    const key = areaId ? `area:${areaId}` : `solo:${id}`;
    const area = areaId ? areaById.get(areaId) : undefined;
    const name = area?.name ?? stripFallbackName((st.attributes?.friendly_name as string | undefined) ?? id, opts.nameStrip ?? []);
    const candidate = { areaId, name, entity: id, score: score(id) };
    const have = byKey.get(key);
    if (!have || candidate.score > have.score) byKey.set(key, candidate);
  }
  return [...byKey.values()].map(({ score: _score, ...rest }) => rest);
}

// ---- occupancy sensors ----------------------------------------------------

export interface DiscoverOccupancyOptions extends AreaFloorFilter {
  includeAreas?: string[];
  includeLabels?: string[];
  excludeLabels?: string[];
  excludeEntities?: string[];
  nameStrip?: string[];
}

export interface DiscoveredOccupancyRoom {
  key: string;
  areaId?: string;
  name: string;
  icon?: string;
  /**
   * Every occupancy sensor in this room. A room is occupied when any of them
   * is — a camera that exposes person/pet/cell detection as three entities
   * would otherwise fill the card with three identical rows.
   */
  entities: string[];
  /** Sibling sensors found on the same device, when it exposes them. */
  illuminanceEntity?: string;
  batteryEntity?: string;
  signalEntity?: string;
  timeoutEntity?: string;
}

const OCCUPANCY_DEVICE_CLASSES = new Set(["occupancy", "motion", "presence"]);

// Finds motion/occupancy/presence binary sensors and names each one after the
// area it sits in, falling back to its own cleaned friendly name. The side
// sensors (illuminance, battery, signal, motion timeout) are looked up on the
// same device: a Zigbee presence sensor publishes them as separate entities,
// and pairing them by device is the only link that survives renaming.
export async function discoverOccupancyRooms(
  hass: HomeAssistant,
  opts: DiscoverOccupancyOptions,
): Promise<DiscoveredOccupancyRoom[]> {
  const exclude = new Set(opts.excludeEntities ?? []);
  const nameStrip = opts.nameStrip ?? [];
  const labelled = labelFilter(hass, opts.includeLabels, opts.excludeLabels);

  const candidates = Object.keys(hass.states).filter((id) => {
    if (!id.startsWith("binary_sensor.") || exclude.has(id) || !labelled(id)) return false;
    const deviceClass = hass.states[id]?.attributes?.device_class;
    return typeof deviceClass === "string" && OCCUPANCY_DEVICE_CLASSES.has(deviceClass);
  });
  if (candidates.length === 0) return [];

  const { entityEntries, entryByEntityId, deviceById, areaById } =
    await getRegistries(hass);

  // entity id -> device id, for every entity, so siblings resolve in one pass.
  const byDevice = new Map<string, string[]>();
  for (const entry of entityEntries) {
    if (!entry.device_id) continue;
    byDevice.set(entry.device_id, [...(byDevice.get(entry.device_id) ?? []), entry.entity_id]);
  }


  const sibling = (
    deviceId: string | undefined,
    match: (entityId: string) => boolean,
  ): string | undefined => {
    if (!deviceId) return undefined;
    return (byDevice.get(deviceId) ?? []).find((id) => hass.states[id] && match(id));
  };

  const hasClass = (id: string, deviceClass: string): boolean =>
    hass.states[id]?.attributes?.device_class === deviceClass;

  const rooms = new Map<string, DiscoveredOccupancyRoom>();
  for (const entity of candidates) {
    const entry = entryByEntityId.get(entity);
    if (isHiddenEntity(hass, entity, entry)) continue;
    const device = entry?.device_id ? deviceById.get(entry.device_id) : undefined;
    const areaId = entry?.area_id ?? device?.area_id ?? undefined;
    if (!passesAreaFloor(hass, areaId, opts)) continue;

    const area = areaId ? areaById.get(areaId) : undefined;
    const rawName =
      area?.name ??
      device?.name_by_user ??
      device?.name ??
      (hass.states[entity]?.attributes?.friendly_name as string | undefined) ??
      entity;
    const name = area?.name ? rawName : stripFallbackName(rawName, nameStrip);
    const deviceId = entry?.device_id ?? undefined;

    // Group by area, then by device, then stand alone — the same fallback
    // ladder discoverClimateRooms uses, so a sensor with no area still shows
    // up instead of being silently dropped.
    const key = areaId ?? deviceId ?? entity;
    const existing = rooms.get(key);
    if (existing) {
      existing.entities.push(entity);
      existing.illuminanceEntity ??= sibling(deviceId, (id) => id.startsWith("sensor.") && hasClass(id, "illuminance"));
      existing.batteryEntity ??= sibling(deviceId, (id) => id.startsWith("sensor.") && hasClass(id, "battery"));
      existing.signalEntity ??= sibling(deviceId, (id) => id.startsWith("sensor.") && hasClass(id, "signal_strength"));
      existing.timeoutEntity ??= sibling(deviceId, (id) => id.startsWith("number.") && /timeout|_delay(_|$)/i.test(id));
      continue;
    }
    rooms.set(key, {
      key,
      entities: [entity],
      areaId,
      name,
      icon: area?.icon ?? undefined,
      illuminanceEntity: sibling(deviceId, (id) => id.startsWith("sensor.") && hasClass(id, "illuminance")),
      batteryEntity: sibling(deviceId, (id) => id.startsWith("sensor.") && hasClass(id, "battery")),
      // signal_strength is the device_class Zigbee2MQTT gives LQI/RSSI.
      signalEntity: sibling(deviceId, (id) => id.startsWith("sensor.") && hasClass(id, "signal_strength")),
      // Z2M exposes the motion-clear delay as a writable number, named
      // differently per model, so it is matched by name. It must say "timeout"
      // outright: matching "motion" alone also caught a camera's
      // motion_detection_sensitivity, and offering that as a timeout stepper
      // would have the user turning a completely different screw.
      timeoutEntity: sibling(deviceId, (id) => id.startsWith("number.") && /timeout|_delay(_|$)/i.test(id)),
    });
  }
  return [...rooms.values()];
}

// ---- Leak sensors ---------------------------------------------------------
export interface DiscoveredLeakSensor {
  entity: string;
  name: string;
  areaName?: string;
  batteryEntity?: string;
}

// Discovers moisture binary_sensors, one entry per sensor (not grouped into
// rooms — a leak card lists individual sensors), resolving each sensor's area
// name and a battery sibling on the same device.
export async function discoverLeakSensors(
  hass: HomeAssistant,
  opts: AreaFloorFilter & { includeLabels?: string[]; excludeLabels?: string[]; excludeEntities?: string[] },
): Promise<DiscoveredLeakSensor[]> {
  const exclude = new Set(opts.excludeEntities ?? []);
  const labelled = labelFilter(hass, opts.includeLabels, opts.excludeLabels);
  const candidates = Object.keys(hass.states).filter((id) => {
    if (!id.startsWith("binary_sensor.") || exclude.has(id) || !labelled(id)) return false;
    return hass.states[id]?.attributes?.device_class === "moisture";
  });
  if (!candidates.length) return [];

  const { entityEntries, entryByEntityId, deviceById, areaById } =
    await getRegistries(hass);
  const byDevice = new Map<string, string[]>();
  for (const entry of entityEntries) {
    if (!entry.device_id) continue;
    byDevice.set(entry.device_id, [...(byDevice.get(entry.device_id) ?? []), entry.entity_id]);
  }

  const out: DiscoveredLeakSensor[] = [];
  for (const entity of candidates) {
    const entry = entryByEntityId.get(entity);
    if (isHiddenEntity(hass, entity, entry)) continue;
    const device = entry?.device_id ? deviceById.get(entry.device_id) : undefined;
    const areaId = entry?.area_id ?? device?.area_id ?? undefined;
    if (!passesAreaFloor(hass, areaId, opts)) continue;
    const areaName = areaId ? areaById.get(areaId)?.name : undefined;
    const battery = entry?.device_id
      ? (byDevice.get(entry.device_id) ?? []).find(
          (id) => id.startsWith("sensor.") && hass.states[id]?.attributes?.device_class === "battery",
        )
      : undefined;
    out.push({
      entity,
      name: (hass.states[entity]?.attributes?.friendly_name as string) ?? entity,
      areaName,
      batteryEntity: battery,
    });
  }
  return out;
}

// ---- Area contents ---------------------------------------------------------

/**
 * Every entity that belongs to an area, ready to use in a render path.
 *
 * Unlike the discover* functions above this needs no websocket round-trip: the
 * modern frontend hands the card `hass.areas`, `hass.devices` and
 * `hass.entities` directly, so an area's contents are already in memory. That
 * matters here because the room card resolves its whole layout from this, on
 * every tick, rather than once at setup.
 *
 * Three kinds of entity are dropped, and the first is the important one:
 *
 *   `entity_category` — a device's own config and diagnostic entities. A single
 *   Zigbee plug contributes a child lock, an indicator light and a power-on
 *   behaviour select, all in the `switch` and `select` domains. Measured on the
 *   author's install: the living room holds 32 switches, of which 2 are things
 *   a person would call a switch. Without this filter the card is unusable.
 *
 *   hidden and disabled entities, because the user has already said they do not
 *   want to see them.
 *
 *   entities with no state, which are in the registry but not loaded.
 */
interface AreaCache {
  devices: unknown;
  byArea: Map<string, string[]>;
  byDevice: Map<string, string[]>;
}

// Keyed on the entity registry object itself: every card on the dashboard is
// handed the same one, so the ~3400-entry walk happens once per registry
// version per area no matter how many room cards ask for it.
const areaCache = new WeakMap<object, AreaCache>();

/**
 * A label filter over an entity's own labels and its device's, the way the
 * overview cards read them: an exclusion always wins, and an include list,
 * when given, keeps only what carries one of its labels.
 */
export function labelFilter(
  hass: HomeAssistant,
  include: string[] | undefined,
  exclude: string[] | undefined,
): (entityId: string) => boolean {
  if (!include?.length && !exclude?.length) return () => true;
  const registry = hass.entities as unknown as Record<string, { device_id?: string | null; labels?: string[] }> | undefined;
  const devices = hass.devices as unknown as Record<string, { labels?: string[] }> | undefined;
  const filter = buildEntityFilterPredicate({ include_labels: include, exclude_labels: exclude }, hass);
  return (entityId) => {
    const entry = registry?.[entityId];
    const device = entry?.device_id ? devices?.[entry.device_id] : undefined;
    return filter({ entityId, labels: [...(entry?.labels ?? []), ...(device?.labels ?? [])] });
  };
}

export function areaEntityIds(hass: HomeAssistant, areaId: string): string[] {
  const registry = hass.entities as unknown as Record<string, RegistryEntity> | undefined;
  const devices = hass.devices as unknown as Record<string, { area_id?: string | null }> | undefined;
  if (!registry || !devices) return [];

  let cache = areaCache.get(registry);
  if (!cache || cache.devices !== devices) {
    cache = { devices, byArea: new Map(), byDevice: new Map() };
    areaCache.set(registry, cache);
  }
  const hit = cache.byArea.get(areaId);
  if (hit) return hit;

  const ids: string[] = [];
  for (const [entityId, entry] of Object.entries(registry)) {
    if (entry.entity_category) continue;
    if (entry.hidden || entry.hidden_by || entry.disabled_by) continue;
    const area = entry.area_id ?? (entry.device_id ? devices[entry.device_id]?.area_id : undefined);
    if (area !== areaId) continue;
    if (!hass.states[entityId]) continue;
    ids.push(entityId);
  }
  ids.sort();
  cache.byArea.set(areaId, ids);
  return ids;
}

/**
 * Every entity belonging to one device, filtered like `areaEntityIds`.
 *
 * The area lookup is the one to reach for normally. This exists for the rooms
 * that have no area at all: a thermostat that exposes both its own temperature
 * sensor and its `climate` entity groups by device, and then the device is the
 * only thing tying the two together.
 */
export function deviceEntityIds(hass: HomeAssistant, deviceId: string): string[] {
  const registry = hass.entities as unknown as Record<string, RegistryEntity> | undefined;
  const devices = hass.devices as unknown as Record<string, { area_id?: string | null }> | undefined;
  if (!registry || !devices) return [];

  let cache = areaCache.get(registry);
  if (!cache || cache.devices !== devices) {
    cache = { devices, byArea: new Map(), byDevice: new Map() };
    areaCache.set(registry, cache);
  }
  const hit = cache.byDevice.get(deviceId);
  if (hit) return hit;

  const ids: string[] = [];
  for (const [entityId, entry] of Object.entries(registry)) {
    if (entry.device_id !== deviceId) continue;
    if (entry.entity_category) continue;
    if (entry.hidden || entry.hidden_by || entry.disabled_by) continue;
    if (!hass.states[entityId]) continue;
    ids.push(entityId);
  }
  ids.sort();
  cache.byDevice.set(deviceId, ids);
  return ids;
}

/**
 * The other entities of `entityId`'s device, for the detail view's "same
 * device" list.
 *
 * Unlike `deviceEntityIds`, diagnostic entities are kept: a thermometer's
 * battery and signal strength are diagnostic, and they are exactly what
 * someone looking at its humidity wants next. Configuration entities (a
 * child lock, an LED brightness) are settings rather than readings and stay
 * out, as do hidden and disabled ones. Primary entities come first, then
 * diagnostic, each in id order.
 */
export function deviceSiblings(hass: HomeAssistant, entityId: string): string[] {
  const registry = hass.entities as unknown as Record<string, RegistryEntity> | undefined;
  const deviceId = registry?.[entityId]?.device_id;
  if (!registry || !deviceId) return [];
  const primary: string[] = [];
  const diagnostic: string[] = [];
  for (const [id, entry] of Object.entries(registry)) {
    if (id === entityId || entry.device_id !== deviceId) continue;
    if (entry.entity_category === "config") continue;
    if (entry.hidden || entry.hidden_by || entry.disabled_by) continue;
    if (!hass.states[id]) continue;
    (entry.entity_category === "diagnostic" ? diagnostic : primary).push(id);
  }
  return [...primary.sort(), ...diagnostic.sort()];
}

/**
 * An entity's name without its device's name in front (#87). Home Assistant
 * builds `friendly_name` as "<device> <entity>" for an entity that has a name
 * of its own on a device — a switch shown as a light becomes "KitchenSwitch
 * Kitchen Light" — and drops the device part itself wherever the device is
 * already clear from context. A name that is only the device's (the device's
 * main entity) stays whole.
 */
export function entityShortName(hass: HomeAssistant, entityId: string): string {
  const full = (hass.states[entityId]?.attributes?.friendly_name as string | undefined) ?? entityId;
  const registry = hass.entities as unknown as Record<string, RegistryEntity> | undefined;
  const deviceId = registry?.[entityId]?.device_id;
  if (!deviceId) return full;
  const device = (hass.devices as unknown as Record<string, DeviceRegistryEntry> | undefined)?.[deviceId];
  const deviceName = (device?.name_by_user || device?.name || "").trim();
  if (!deviceName || full.length <= deviceName.length) return full;
  if (!full.toLowerCase().startsWith(deviceName.toLowerCase())) return full;
  // Only a whole word: a device "Hall" leaves "Hallway lamp" alone.
  if (!/[\s:·\-–—]/.test(full.charAt(deviceName.length))) return full;
  const rest = full.slice(deviceName.length).replace(/^[\s:·\-–—]+/, "");
  return rest || full;
}

/**
 * An entity's name as `name_source` asks for it (#203). An entity without a
 * device or an area has nothing to be named after and keeps its own name.
 */
export function entityNameFrom(hass: HomeAssistant, entityId: string, source: NameSource | undefined): string {
  const full = (hass.states[entityId]?.attributes?.friendly_name as string | undefined) || entityId;
  if (source === "entity") return entityShortName(hass, entityId);
  if (source === "device") {
    const deviceId = (hass.entities as unknown as Record<string, RegistryEntity> | undefined)?.[entityId]?.device_id;
    const device = deviceId
      ? (hass.devices as unknown as Record<string, DeviceRegistryEntry> | undefined)?.[deviceId]
      : undefined;
    return (device?.name_by_user || device?.name || "").trim() || full;
  }
  if (source === "area") {
    const areaId = entityAreaId(hass, entityId);
    return (areaId && areaInfo(hass, areaId)?.name) || full;
  }
  return full;
}

interface RegistryEntity {
  area_id?: string | null;
  device_id?: string | null;
  entity_category?: string | null;
  hidden?: boolean;
  hidden_by?: string | null;
  disabled_by?: string | null;
}

export interface AreaInfo {
  areaId: string;
  name: string;
  icon?: string;
  /** The area's picture from its settings, as Home Assistant serves it. */
  picture?: string;
  /** Set in HA's own area settings; the best source for the climate chips. */
  temperatureEntity?: string;
  humidityEntity?: string;
}

export function areaInfo(hass: HomeAssistant, areaId: string): AreaInfo | undefined {
  const areas = hass.areas as unknown as Record<string, {
    area_id: string;
    name: string;
    icon?: string | null;
    picture?: string | null;
    temperature_entity_id?: string | null;
    humidity_entity_id?: string | null;
  }> | undefined;
  const area = areas?.[areaId];
  if (!area) return undefined;
  return {
    areaId: area.area_id,
    name: area.name,
    icon: area.icon ?? undefined,
    picture: area.picture ?? undefined,
    temperatureEntity: area.temperature_entity_id ?? undefined,
    humidityEntity: area.humidity_entity_id ?? undefined,
  };
}

export function listAreas(hass: HomeAssistant): AreaInfo[] {
  const areas = hass.areas as unknown as Record<string, { area_id: string }> | undefined;
  if (!areas) return [];
  return Object.keys(areas)
    .map((id) => areaInfo(hass, id))
    .filter((a): a is AreaInfo => !!a)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---- Lights overview ------------------------------------------------------------

export type LightGroupHandling = "all" | "prefer_groups" | "prefer_members";

export interface DiscoverLightRoomsOptions {
  /** Defaults to `["light"]`. Add `switch` for lamps on smart plugs. */
  domains?: string[];
  filter?: EntityFilterConfig;
  groupHandling?: LightGroupHandling;
  /** Defaults to `filter` — pass a narrower one when what's shown and what a
   * tap actually switches should differ. */
  toggleFilter?: EntityFilterConfig;
  toggleGroupHandling?: LightGroupHandling;
}

export interface DiscoveredLightRoom {
  /** Absent for a light named in `include_entities` that sits in no area. */
  areaId?: string;
  name: string;
  icon?: string;
  /** Lights shown on this room's tile, after the display filter. */
  entities: string[];
  /** Subset a tap actually switches, after the (separate) toggle filter. */
  toggleEntities: string[];
}

// Groups light.* entities into rooms by Home Assistant area — unlike
// discoverClimateRooms/discoverOccupancyRooms, a light with no area to switch
// as a group isn't useful here, so device-only and area-less lights are
// dropped rather than falling back to a solo room. The one exception is a
// light named in `include_entities`: picking it by hand is explicit enough
// that it shows under its own name even without an area (#190), the same way
// a named hidden light shows and a named area-less sensor is taken.
//
// Two independent EntityFilterConfig predicates decide, per light, whether
// it's *shown* on the tile and whether it's *switched* by tapping it — a
// caller that only needs one filter passes the same config for both (the
// default). groupHandling/toggleGroupHandling additionally drop one side of a
// `light.group` + its members when set, so a group and its members aren't
// both counted as separate lights in the same room.
//
// Deliberately state-blind: include_state/exclude_state are not applied
// here. A light's state changes far more often than its area/label
// assignment, and this result is only recomputed when the filter key
// changes — baking state in would mean a light that turns off stays shown
// until the next unrelated re-discovery. Callers apply EntityFilterConfig's
// state predicate themselves, live, on every render.
export async function discoverLightRooms(
  hass: HomeAssistant,
  opts: DiscoverLightRoomsOptions,
): Promise<DiscoveredLightRoom[]> {
  // Not every light is a `light`. A lamp on a smart plug shows up as a
  // `switch`, and there is no attribute that says "this switch is lighting" —
  // only the person who wired it knows. So the domains are configurable and
  // the existing include/exclude filters narrow them down to the ones that
  // really are lights.
  const domains = opts.domains?.length ? opts.domains : ["light"];
  const prefixes = domains.map((d) => `${d}.`);
  const lightIds = Object.keys(hass.states).filter((id) => prefixes.some((p) => id.startsWith(p)));
  if (lightIds.length === 0) return [];

  const showEntity = buildEntityFilterPredicate(opts.filter, hass);
  const toggleFilter = opts.toggleFilter ?? opts.filter;
  const toggleEntity = buildEntityFilterPredicate(toggleFilter, hass);

  const groupHandling = opts.groupHandling ?? "all";
  const toggleGroupHandling = opts.toggleGroupHandling ?? groupHandling;

  // A light group exposes its members via `entity_id` on its own state
  // attributes — cheaper than a second registry round-trip, and the
  // attribute is already loaded in hass.states for every card.
  const groupIds = new Set<string>();
  const memberIds = new Set<string>();
  if (groupHandling !== "all" || toggleGroupHandling !== "all") {
    for (const id of lightIds) {
      const members = hass.states[id]?.attributes.entity_id;
      if (Array.isArray(members) && members.length > 0) {
        groupIds.add(id);
        for (const member of members) if (typeof member === "string") memberIds.add(member);
      }
    }
  }
  const passesGrouping = (id: string, handling: LightGroupHandling): boolean => {
    if (handling === "prefer_groups") return !memberIds.has(id);
    if (handling === "prefer_members") return !groupIds.has(id);
    return true;
  };

  const { entryByEntityId, deviceById, areaById } = await getRegistries(hass);

  const buckets = new Map<
    string,
    { areaId?: string; name: string; icon?: string; shown: string[]; switchable: string[] }
  >();
  const named = new Set(opts.filter?.include_entities ?? []);
  const toggleNamed = new Set(toggleFilter?.include_entities ?? []);

  for (const id of lightIds) {
    const entry = entryByEntityId.get(id);
    // A hidden light gets no tile, but the room's switch still reaches it:
    // "all off" should not leave on a lamp the user merely tidied away.
    const hidden = !named.has(id) && isHiddenEntity(hass, id, entry);
    const device = entry?.device_id ? deviceById.get(entry.device_id) : undefined;
    const areaId = entry?.area_id ?? device?.area_id ?? undefined;
    if (!areaId && !named.has(id) && !toggleNamed.has(id)) continue;

    const labels = [...(entry?.labels ?? []), ...(device?.labels ?? [])];
    const ctx = { entityId: id, areaId, labels };
    const shown = !hidden && passesGrouping(id, groupHandling) && showEntity(ctx);
    const switchable = passesGrouping(id, toggleGroupHandling) && toggleEntity(ctx);
    if (!shown && !switchable) continue;

    const bucketKey = areaId ? `area:${areaId}` : `solo:${id}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      const area = areaId ? areaById.get(areaId) : undefined;
      bucket = {
        areaId,
        name:
          area?.name ??
          areaId ??
          (hass.states[id]?.attributes.friendly_name as string | undefined) ??
          id,
        icon: area?.icon ?? undefined,
        shown: [],
        switchable: [],
      };
      buckets.set(bucketKey, bucket);
    }
    if (shown) bucket.shown.push(id);
    if (switchable) bucket.switchable.push(id);
  }

  const rooms: DiscoveredLightRoom[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.shown.length === 0) continue;
    rooms.push({
      areaId: bucket.areaId,
      name: bucket.name,
      icon: bucket.icon,
      entities: bucket.shown.sort(),
      toggleEntities: bucket.switchable.sort(),
    });
  }
  return rooms;
}

// ---- floors and the order of areas ------------------------------------------

interface FloorLike {
  floor_id?: string;
  name?: string;
  level?: number | null;
}

/** A floor's display name, or undefined for an unknown floor. */
export function floorName(hass: HomeAssistant, floorId: string | undefined): string | undefined {
  if (!floorId) return undefined;
  return (hass.floors as Record<string, FloorLike> | undefined)?.[floorId]?.name;
}

/**
 * Areas in the order Home Assistant shows them (#141, #143): by floor, the
 * floors by level and then as arranged in the area settings, the areas within
 * a floor as arranged there, and anything without an area or floor last. The
 * registry's own order is the order of its records, which is what the area
 * settings' drag-and-drop rewrites.
 *
 * Returns a comparator over area ids; ties fall through to the caller's
 * tie-break (a name, usually).
 */
export function areaOrder(hass: HomeAssistant): (a: string | undefined, b: string | undefined) => number {
  const areas = (hass.areas as Record<string, { floor_id?: string | null }> | undefined) ?? {};
  const floors = (hass.floors as Record<string, FloorLike> | undefined) ?? {};
  const floorIds = Object.keys(floors);
  const floorRank = new Map<string, [number, number]>(
    floorIds.map((id, i) => [id, [floors[id]?.level ?? Number.POSITIVE_INFINITY, i]]),
  );
  const areaRank = new Map(Object.keys(areas).map((id, i) => [id, i]));
  const key = (areaId: string | undefined): [number, number, number] => {
    if (!areaId || !areaRank.has(areaId)) return [Infinity, Infinity, Infinity];
    const floor = areas[areaId]?.floor_id;
    const [level, index] = (floor && floorRank.get(floor)) || [Infinity, Infinity];
    return [level, index, areaRank.get(areaId)!];
  };
  return (a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < 3; i++) {
      if (ka[i] !== kb[i]) return ka[i] === Infinity ? 1 : kb[i] === Infinity ? -1 : ka[i] - kb[i];
    }
    return 0;
  };
}
