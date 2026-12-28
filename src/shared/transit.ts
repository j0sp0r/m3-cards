// Departures from whichever public-transport integration a user has.
//
// Every transit integration in Home Assistant carries the same handful of
// facts — a line, where it goes, when it leaves, how late it is, from which
// platform, whether it runs at all — and no two of them name or format those
// facts alike. Berlin Transport writes `line_name` and a delay in seconds;
// DB Infoscreen `train`, a clock time and a delay in minutes; HAFAS an
// "0:03:00" duration; Wiener Linien two ISO timestamps and no delay at all.
// This module reads any of them into one shape, `Departure`, so the card only
// ever draws that.
//
// It works in three steps, each of which a config can override:
//   1. find the list: a known attribute (`departures`, `next_departures`,
//      `next`, `connections`) or `fields.list`; an entity without one is a
//      single departure itself (Entur, Nederlandse Spoorwegen, GTFS);
//   2. read each field from the first of its candidate keys that is set —
//      the preset's keys first, then the generic aliases, `fields.*` before
//      both — dotted paths reach into nested objects;
//   3. normalise times (ISO, unix seconds/ms, "HH:MM", minutes from now) and
//      delays (seconds, minutes, "H:MM:SS"), working out whichever of planned
//      time, expected time and delay is missing from the other two.

export type TransitType =
  | "bus"
  | "tram"
  | "subway"
  | "suburban"
  | "regional"
  | "train"
  | "ferry"
  | "taxi"
  | "other";

export const TRANSIT_TYPES: readonly TransitType[] = [
  "bus",
  "tram",
  "subway",
  "suburban",
  "regional",
  "train",
  "ferry",
  "taxi",
  "other",
];

export type TransitPreset =
  | "berlin_transport"
  | "db_infoscreen"
  | "wiener_linien"
  | "hvv"
  | "hafas"
  | "rmv"
  | "swiss_transport";

export type TransitSource = "auto" | "entity" | TransitPreset;

export type DelayUnit = "s" | "min";

/** Keys (or dotted paths) to read a departure from. Each may list several, first set wins. */
export interface TransitFields {
  /** The attribute holding the list of departures. */
  list?: string;
  line?: string | string[];
  destination?: string | string[];
  /** The expected (real-time) departure. */
  time?: string | string[];
  /** The timetable departure. */
  planned_time?: string | string[];
  delay?: string | string[];
  delay_unit?: DelayUnit;
  platform?: string | string[];
  planned_platform?: string | string[];
  cancelled?: string | string[];
  type?: string | string[];
  color?: string | string[];
  text_color?: string | string[];
  notes?: string | string[];
  walking_time?: string | string[];
  /** The stop it leaves from, where one sensor covers several. */
  stop?: string | string[];
  arrival_options?: string | string[];
  arrival_station?: string | string[];
  arrival_station_id?: string | string[];
  arrival_time?: string | string[];
}

export interface DepartureArrival {
  station: string;
  stationId?: string;
  arrivalTime?: number;
}

export interface Departure {
  /** Stable enough to key a row across updates. */
  key: string;
  /** The entity it came from — a tap opens that entity's dialog. */
  entity: string;
  line: string;
  type: TransitType;
  destination: string;
  /** Epoch ms of the expected departure. */
  expected: number;
  /** Epoch ms of the timetable departure, when known. */
  planned?: number;
  /** Whole minutes late (negative: early), when known. */
  delay?: number;
  platform?: string;
  plannedPlatform?: string;
  cancelled: boolean;
  color?: string;
  textColor?: string;
  notes: string[];
  /** Minutes to walk to the stop, from the integration or the card's config. */
  walk?: number;
  /** The stop's name, when the integration gives one per departure. */
  stop?: string;
  /** The entity is this one departure (IDFM, Entur, GTFS…), not a stop's list. */
  single?: boolean;
  arrivals?: DepartureArrival[];
}

type Field = Exclude<keyof TransitFields, "list" | "delay_unit">;
type FieldKeys = Partial<Record<Field, string[]>>;

interface PresetSpec {
  list: string;
  keys: FieldKeys;
  delayUnit: DelayUnit;
  /** Keys every item of this integration carries — how `auto` tells them apart. */
  signature: string[];
}

export const PRESETS: Record<TransitPreset, PresetSpec> = {
  // vas3k/home-assistant-berlin-transport and its forks for other VBB/HAFAS
  // cities: `timestamp` is the real-time departure, `delay` is in seconds.
  berlin_transport: {
    list: "departures",
    keys: {
      line: ["line_name"],
      destination: ["direction"],
      time: ["timestamp"],
      type: ["line_type"],
      notes: ["warnings"],
    },
    delayUnit: "s",
    signature: ["line_name", "line_type", "timestamp"],
  },
  // FaserF/ha-db_infoscreen: unix timestamps, delay in minutes.
  db_infoscreen: {
    list: "next_departures",
    keys: {
      line: ["train"],
      time: ["departure_timestamp", "departure_current"],
      planned_time: ["scheduled_timestamp", "scheduledDeparture"],
      delay: ["delayDeparture"],
      planned_platform: ["scheduledPlatform"],
      cancelled: ["isCancelled"],
      notes: ["messages.delay", "messages.qos"],
    },
    delayUnit: "min",
    signature: ["train", "scheduledDeparture"],
  },
  // wiener_linien_austria: planned and real time as ISO, no delay field.
  wiener_linien: {
    list: "departures",
    keys: {
      destination: ["towards"],
      time: ["time_real", "time_planned"],
      planned_time: ["time_planned"],
    },
    delayUnit: "min",
    signature: ["towards", "time_planned"],
  },
  // Home Assistant's HVV integration: `departure` includes the delay (seconds).
  hvv: {
    list: "next",
    keys: { time: ["departure"] },
    delayUnit: "s",
    signature: ["line", "departure", "direction", "origin"],
  },
  // akloeckner/hacs-hafas: journeys A → B; delay as "H:MM:SS", planned departure.
  hafas: {
    list: "connections",
    keys: {
      line: ["products"],
      planned_time: ["departure"],
      time: [],
      cancelled: ["canceled"],
      notes: ["remarks"],
    },
    delayUnit: "min",
    signature: ["products", "departure", "transfers"],
  },
  // Home Assistant's RMV integration.
  rmv: {
    list: "next_departures",
    keys: { time: ["departure_time"], type: ["product"] },
    delayUnit: "min",
    signature: ["product", "departure_time", "minutes"],
  },
  // Its times are the timetable's; `delay` is on top of them (#231).
  swiss_transport: {
    list: "departures",
    keys: {
      destination: ["to"],
      time: [],
      planned_time: ["departure_ts", "departure"],
      type: ["category"],
    },
    delayUnit: "min",
    signature: ["to", "departure_ts", "category"],
  },
};

/** Aliases tried after the preset's own keys, for integrations without a preset. */
const GENERIC: Required<FieldKeys> = {
  line: ["line", "line_name", "route", "route_short_name", "train", "name", "product_name", "products"],
  destination: ["destination", "direction", "towards", "headsign", "to", "final_stop"],
  time: [
    "expected",
    "expected_departure",
    "departure_timestamp",
    "real_time",
    "time_real",
    "timestamp",
    "departure",
    "departure_time",
    "departure_time_actual",
    "expected_at",
    "datetime",
    "time",
  ],
  planned_time: [
    "planned",
    "planned_departure",
    "scheduled",
    "scheduled_departure",
    "scheduledDeparture",
    "time_planned",
    "departure_time_planned",
    "aimed_departure",
  ],
  delay: ["delay", "delay_minutes", "departure_delay", "delayDeparture"],
  platform: ["platform", "track", "departure_platform_actual", "stop_position"],
  planned_platform: ["planned_platform", "scheduled_platform", "departure_platform_planned"],
  cancelled: ["cancelled", "canceled", "is_cancelled", "isCancelled"],
  type: ["type", "line_type", "mode", "product", "vehicle_type", "route_type_name"],
  color: ["color", "line_color", "route_color", "background_color"],
  text_color: ["text_color", "route_text_color", "foreground_color"],
  notes: ["notes", "warnings", "remarks", "messages", "info"],
  walking_time: ["walking_time"],
  stop: ["stop", "stop_name", "other_stop_name", "station", "origin"],
  arrival_options: ["arrival_options"],
  arrival_station: ["station"],
  arrival_station_id: ["station_id"],
  arrival_time: ["arrival_time"],
};

/** Attributes a list of departures is found under, in this order. */
const LIST_KEYS = ["departures", "next_departures", "next", "connections", "journeys", "trips"];

type Item = Record<string, unknown>;

/** Reads `a.b.c` from an object; arrays are entered by index (`legs.0.name`). */
export function readPath(item: unknown, path: string): unknown {
  let cur: unknown = item;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function asList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function pick(item: Item, keys: string[]): unknown {
  for (const key of keys) {
    const v = readPath(item, key);
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

/** "2026-12-07T13:05:00+01:00", 1765109100, 1765109100000, "13:05", "2026-12-07T13:05". */
export function parseTime(value: unknown, now: number): number | undefined {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && isFinite(value)) {
    if (value > 1e12) return value;
    if (value > 1e9) return value * 1000;
    return undefined;
  }
  if (typeof value !== "string") return undefined;
  const s = value.trim();
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (clock) {
    const d = new Date(now);
    d.setHours(Number(clock[1]), Number(clock[2]), Number(clock[3] ?? 0), 0);
    // A clock time far behind now is tomorrow's: the 00:10 after 23:55.
    if (d.getTime() < now - 6 * 3600_000) d.setDate(d.getDate() + 1);
    // …and one far ahead is yesterday's, a departure from 23:58 still listed at 00:01.
    else if (d.getTime() > now + 18 * 3600_000) d.setDate(d.getDate() - 1);
    return d.getTime();
  }
  if (/^\d{9,13}$/.test(s)) return parseTime(Number(s), now);
  // Python's str(datetime) has a space where ISO has a T.
  const iso = /^\d{4}-\d{2}-\d{2} \d/.test(s) ? s.replace(" ", "T") : s;
  const t = Date.parse(iso);
  return isNaN(t) ? undefined : t;
}

/** Minutes, from a number in `unit` or a "H:MM:SS" / "-0:01:00" duration. */
export function parseDelay(value: unknown, unit: DelayUnit): number | undefined {
  if (typeof value === "number" && isFinite(value)) return unit === "s" ? Math.round(value / 60) : Math.round(value);
  if (typeof value !== "string") return undefined;
  const s = value.trim();
  const dur = /^(-)?(?:(\d+) days?, )?(\d+):(\d{2}):(\d{2})$/.exec(s);
  if (dur) {
    const mins = Number(dur[2] ?? 0) * 1440 + Number(dur[3]) * 60 + Number(dur[4]) + Number(dur[5]) / 60;
    return Math.round(dur[1] ? -mins : mins);
  }
  const n = Number(s.replace(/^\+/, ""));
  return isFinite(n) && s !== "" ? parseDelay(n, unit) : undefined;
}

function asText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(", ") || undefined;
  if (typeof value === "object") {
    const o = value as Item;
    return asText(o.name ?? o.text ?? o.summary ?? o.title ?? o.head);
  }
  return undefined;
}

function asBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return ["true", "yes", "1", "cancelled", "canceled"].includes(value.toLowerCase());
  return false;
}

function asNotes(value: unknown): string[] {
  if (value === undefined || value === null || value === false) return [];
  const list = Array.isArray(value) ? value : [value];
  const out: string[] = [];
  for (const v of list) {
    const t = asText(v);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

const TYPE_WORDS: [RegExp, TransitType][] = [
  [/^(u|m|ubahn|u-bahn|subway|metro|underground|tube|ptmetro)$/, "subway"],
  [/^(s|sbahn|s-bahn|suburban|ptrains|commuter|rer|light_rail)$/, "suburban"],
  [/^(tram|t|str|strab|streetcar|tramway|pttram|ptwlb|light rail)$/, "tram"],
  [/^(re|rb|regional|regionalexp|regionalexpress|region)$/, "regional"],
  [/^(ice|ic|ir|ec|ece|train|rail|national|nationalexpress|express|long_distance|ptrain|pttrainr)$/, "train"],
  [/^(ferry|bat|ship|boat|f|faehre|fähre)$/, "ferry"],
  [/^(taxi|ast|ruftaxi|on_demand)$/, "taxi"],
  [/^(bus|b|busse|ptbus|ptbuscity|ptbusnight|ptbusregion|coach|trolleybus|express_bus|metrobus|nachtbus)$/, "bus"],
];

/** The integration's own word for the vehicle, else a guess from the line's name. */
export function transitType(raw: unknown, line: string): TransitType {
  const word = asText(raw)?.toLowerCase().replace(/[\s_]+/g, "");
  if (word) {
    for (const [re, type] of TYPE_WORDS) if (re.test(word)) return type;
    if (word.startsWith("ptbus") || word.includes("bus")) return "bus";
    if (word.startsWith("pttram") || word.includes("tram")) return "tram";
  }
  const l = line.trim();
  if (/^U\s?\d/i.test(l)) return "subway";
  if (/^S\s?\d/i.test(l)) return "suburban";
  if (/^(RE|RB|IRE|MEX)\s?\d/i.test(l)) return "regional";
  if (/^(ICE|IC|EC|ECE|TGV|RJX?|NJ|EN|FLX)\b/i.test(l)) return "train";
  if (/^(STR|Tram|M\d{1,2}$)/i.test(l)) return "tram";
  if (/^(Bus|X\d|N\d|\d{2,3}$)/i.test(l)) return "bus";
  if (/^F\s?\d/i.test(l)) return "ferry";
  return "other";
}

/** Which preset an item looks like, from the keys it carries. */
export function detectPreset(item: Item): TransitPreset | undefined {
  let best: TransitPreset | undefined;
  let score = 0;
  for (const [name, spec] of Object.entries(PRESETS) as [TransitPreset, PresetSpec][]) {
    const hits = spec.signature.filter((k) => k in item).length;
    if (hits === spec.signature.length && hits > score) {
      best = name;
      score = hits;
    }
  }
  return best;
}

export interface SourceOptions {
  source?: TransitSource;
  fields?: TransitFields;
  /** Minutes to walk to this stop; wins over the integration's own figure. */
  walkingTime?: number;
  /**
   * The line for sensors that do not report one (IDFM, #127): used where a
   * departure has no line, colour or type of its own.
   */
  line?: { name?: string; color?: string; type?: TransitType };
}

interface EntityLike {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

/** Finds the list attribute and which preset reads it. */
function locate(
  st: EntityLike,
  opts: SourceOptions,
): { items: Item[]; preset?: TransitPreset } {
  const attrs = st.attributes ?? {};
  const source = opts.source ?? "auto";
  if (source === "entity") return { items: [] };
  const preset = source !== "auto" ? PRESETS[source] : undefined;
  const listKey = opts.fields?.list ?? preset?.list;
  const candidates = listKey ? [listKey] : LIST_KEYS;
  for (const key of candidates) {
    const v = readPath(attrs, key);
    if (Array.isArray(v)) {
      let items = v.filter((x): x is Item => !!x && typeof x === "object" && !Array.isArray(x));
      // RMV keeps the first departure on the entity itself and only the rest in
      // the list; put it back in front.
      const name = preset ? (source as TransitPreset) : items[0] ? detectPreset(items[0]) : undefined;
      if (name === "rmv" && "line" in attrs && "departure_time" in attrs) {
        items = [{ line: attrs.line, direction: attrs.direction, departure_time: attrs.departure_time, product: attrs.product, minutes: attrs.minutes }, ...items];
      }
      return { items, preset: name };
    }
  }
  return { items: [] };
}

function keysFor(field: Field, preset: TransitPreset | undefined, fields: TransitFields | undefined): string[] {
  const own = asList(fields?.[field]);
  const presetKeys = preset ? PRESETS[preset].keys[field] : undefined;
  // A preset that names an empty list for a field means "never read this one"
  // (HAFAS's `departure` is the timetable time, not a real-time one).
  if (presetKeys && presetKeys.length === 0 && !own.length) return [];
  return [...own, ...(presetKeys ?? []), ...GENERIC[field]];
}

function mergeArrivals(first: DepartureArrival[], second: DepartureArrival[]): DepartureArrival[] {
  const result = [...first];
  for (const arrival of second) {
    if (!result.some((a) => a.station === arrival.station && a.arrivalTime === arrival.arrivalTime)) result.push(arrival);
  }
  return result;
}

function readArrivals(item: Item, expected: number, preset: TransitPreset | undefined, fields: TransitFields | undefined): DepartureArrival[] {
  const options = pick(item, keysFor("arrival_options", preset, fields));
  if (!Array.isArray(options)) return [];
  const arrivals: DepartureArrival[] = [];
  for (const option of options) {
    if (!option || typeof option !== "object" || Array.isArray(option)) continue;
    const get = (field: Field) => pick(option as Item, keysFor(field, preset, fields));
    const station = asText(get("arrival_station"));
    if (!station) continue;
    const stationId = asText(get("arrival_station_id"));
    const rawTime = get("arrival_time");
    let arrivalTime = parseTime(rawTime, expected);
    // Clock-only values describe an arrival after departure, including across midnight.
    if (typeof rawTime === "string" && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(rawTime.trim())) {
      const parts = rawTime.trim().split(":").map(Number);
      if (parts[0] > 23 || parts[1] > 59 || (parts[2] ?? 0) > 59) arrivalTime = undefined;
      else if (arrivalTime !== undefined && arrivalTime < expected) {
        const date = new Date(arrivalTime);
        date.setDate(date.getDate() + 1);
        arrivalTime = date.getTime();
      }
    }
    const arrival: DepartureArrival = { station };
    if (stationId !== undefined) arrival.stationId = stationId;
    if (arrivalTime !== undefined && Number.isFinite(new Date(arrivalTime).getTime())) arrival.arrivalTime = arrivalTime;
    if (!arrivals.some((a) => a.station === arrival.station && a.arrivalTime === arrival.arrivalTime)) arrivals.push(arrival);
  }
  return arrivals;
}

/** One raw item (or a whole entity, for one-departure-per-entity integrations) as a Departure. */
export function readDeparture(
  item: Item,
  entity: string,
  index: number,
  now: number,
  preset: TransitPreset | undefined,
  opts: SourceOptions,
  stateFallback?: { state: string; unit?: string },
): Departure | undefined {
  const fields = opts.fields;
  const get = (f: Field) => pick(item, keysFor(f, preset, fields));
  const unit: DelayUnit = fields?.delay_unit ?? (preset ? PRESETS[preset].delayUnit : "min");

  const ownLine = asText(get("line"));
  const line = ownLine || opts.line?.name || "";
  const destination = asText(get("destination")) ?? "";
  let expected = parseTime(get("time"), now);
  let planned = parseTime(get("planned_time"), now);
  let delay = parseDelay(get("delay"), unit);

  // The entity is the departure (Entur, GTFS, NS…): its state is the time, or
  // the minutes until it.
  if (expected === undefined && planned === undefined && stateFallback) {
    const s = stateFallback.state;
    const mins = Number(s);
    if (s.trim() && Number.isFinite(mins) && (stateFallback.unit === "min" || (stateFallback.unit === undefined && Math.abs(mins) < 1e9))) {
      expected = now + mins * 60_000;
    } else {
      expected = parseTime(s, now);
    }
  }
  // A "minutes from now" field is the last resort for a time.
  if (expected === undefined && planned === undefined) {
    const mins = Number(pick(item, ["countdown", "minutes", "departure_in", "next_up_in"]));
    if (isFinite(mins)) expected = now + mins * 60_000;
  }

  if (expected !== undefined && planned !== undefined && delay === undefined) {
    delay = Math.round((expected - planned) / 60_000);
  } else if (expected === undefined && planned !== undefined) {
    expected = planned + (delay ?? 0) * 60_000;
  } else if (expected !== undefined && planned === undefined && delay !== undefined) {
    planned = expected - delay * 60_000;
  }
  if (expected === undefined || (!line && !destination)) return undefined;

  const walkRaw = Number(get("walking_time"));
  const arrivals = readArrivals(item, expected, preset, fields);
  return {
    key: `${entity}|${line}|${destination}|${planned ?? expected}|${index}`,
    entity,
    line,
    // The type set by hand only where the sensor names neither a type nor a line.
    type: get("type") === undefined && !ownLine && opts.line?.type ? opts.line.type : transitType(get("type"), line),
    destination,
    expected,
    planned,
    delay,
    platform: asText(get("platform")),
    plannedPlatform: asText(get("planned_platform")),
    cancelled: asBool(get("cancelled")),
    color: asText(get("color")) ?? opts.line?.color,
    textColor: asText(get("text_color")),
    notes: asNotes(get("notes")),
    walk: opts.walkingTime ?? (isFinite(walkRaw) && walkRaw > 0 ? walkRaw : undefined),
    stop: asText(get("stop")),
    ...(arrivals.length ? { arrivals } : {}),
  };
}

/** All departures one entity carries, in the order it gives them. */
export function readEntityDepartures(st: EntityLike | undefined, opts: SourceOptions, now: number): Departure[] {
  if (!st || st.state === "unavailable") return [];
  const { items, preset } = locate(st, opts);
  if (items.length) {
    const out: Departure[] = [];
    items.forEach((item, i) => {
      const d = readDeparture(item, st.entity_id, i, now, preset, opts);
      if (d) out.push(d);
    });
    return out;
  }
  const one = readDeparture(st.attributes ?? {}, st.entity_id, 0, now, undefined, opts, {
    state: st.state,
    unit: st.attributes?.unit_of_measurement as string | undefined,
  });
  return one ? [{ ...one, single: true }] : [];
}

export interface DepartureFilter {
  lines?: string[];
  types?: TransitType[];
  exclude_destinations?: string[];
}

/** Departures still to come, filtered and sorted; one that left a moment ago stays a little. */
export function upcoming(list: Departure[], now: number, filter: DepartureFilter = {}, graceMs = 30_000): Departure[] {
  const lines = filter.lines?.map((l) => l.toLowerCase());
  const dests = filter.exclude_destinations?.map((d) => d.toLowerCase());
  const seen = new Map<string, Departure>();
  const filtered = list
    .filter((d) => d.expected >= now - graceMs)
    .filter((d) => !lines?.length || lines.includes(d.line.toLowerCase()))
    .filter((d) => !filter.types?.length || filter.types.includes(d.type))
    .filter((d) => !dests?.length || !dests.some((x) => d.destination.toLowerCase().includes(x)));
  for (const d of filtered) {
    // Two sensors on the same stop list the same departure twice.
    const id = `${d.line}|${d.destination}|${d.planned ?? d.expected}`;
    const previous = seen.get(id);
    if (!previous) seen.set(id, d);
    else if (d.arrivals?.length) seen.set(id, { ...previous, arrivals: mergeArrivals(previous.arrivals ?? [], d.arrivals) });
  }
  return [...seen.values()].sort((a, b) => a.expected - b.expected);
}

/** Whole minutes until a departure, never below zero. */
export function minutesUntil(d: Departure, now: number): number {
  return Math.max(0, Math.floor((d.expected - now) / 60_000));
}

/** Can one still get there on foot? Unknown walking time: yes. */
export function reachable(d: Departure, now: number): boolean {
  return d.walk === undefined || d.expected - now >= d.walk * 60_000;
}

export interface DepartureGroup {
  first: Departure;
  then: Departure[];
}

/** Departures by line and destination, each group led by its next one. */
export function groupByLine(list: Departure[]): DepartureGroup[] {
  const groups = new Map<string, DepartureGroup>();
  for (const d of list) {
    const id = `${d.line}|${d.destination}`;
    const g = groups.get(id);
    if (g) g.then.push(d);
    else groups.set(id, { first: d, then: [] });
  }
  return [...groups.values()];
}
