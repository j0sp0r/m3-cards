// What a robot mower's entities mean, for m3-mower-card.
//
// Home Assistant's `lawn_mower` has six states and four actions; everything
// else (battery, errors, the next start, blades) are entities of the same
// device, under names that differ from one integration to the next. This file
// puts them together and says what may be offered. Two rules run through it:
// a state nobody knows counts as moving, so there is a pause rather than a
// start, and nothing is offered to a mower Home Assistant cannot reach,
// because it drops such a call and still reports success.

import type { HassEntity, HomeAssistant } from "../types";
import { domainOf } from "./irrigation-automation";
import { nextAt, pauseUntil } from "./irrigation";
import type { StateSegment } from "./state-timeline";
import { DAY_S, zonedNow, type ScheduleWeek } from "./schedule";

export type MowerPhase = "docked" | "mowing" | "paused" | "idle" | "returning" | "error" | "gone" | "unknown";

export const MOWER_DOMAINS = ["lawn_mower", "vacuum"];
/** Without an answer for so long, the card says so. */
export const MOWER_ANSWER_MS = 20_000;
/** A plan switch that has not followed a pause by then is not going to. */
export const PLAN_SETTLE_MS = 90_000;
export const DEFAULT_BLADE_HOURS = 120;
export const DEFAULT_START_HOURS = 3;
/** Percent of blade life left at which they are due. */
export const BLADE_LOW = 5;

/** States beyond Home Assistant's own, from custom integrations. */
const FOREIGN: Record<string, MowerPhase> = {
  cleaning: "mowing",
  edgecut: "mowing",
  starting: "mowing",
  zoning: "mowing",
  searching_zone: "mowing",
  rain_delayed: "docked",
  escaped_digital_fence: "error",
  returning_home: "returning",
};
const KNOWN: MowerPhase[] = ["docked", "mowing", "paused", "idle", "returning", "error"];

export function mowerPhase(state: string | undefined): MowerPhase {
  if (!state || state === "unavailable") return "gone";
  if (KNOWN.includes(state as MowerPhase)) return state as MowerPhase;
  return FOREIGN[state] ?? "unknown";
}

/** Moves, or may be moving. */
export const mowerMoves = (p: MowerPhase): boolean => p === "mowing" || p === "returning" || p === "unknown";
/** Somewhere on the lawn. */
export const mowerOut = (p: MowerPhase): boolean => ["mowing", "paused", "idle", "returning", "error"].includes(p);

export interface MowerZone {
  name?: string;
  icon?: string;
  /** Size, for its share of the lawn. */
  size?: number;
  progress_entity?: string;
  /** Mammotion: the switch of this area. */
  area_entity?: string;
  /** Husqvarna: the number of this work area. */
  work_area_id?: number | string;
  /** Anything else: an action, for instance a script. */
  start?: { action?: string; perform_action?: string; service?: string; target?: Record<string, unknown>; data?: Record<string, unknown> };
}

/** What the card needs of its config here. */
export interface MowerSetup {
  entity?: string;
  battery_entity?: string;
  charging_entity?: string;
  error_entity?: string;
  next_start_entity?: string;
  progress_entity?: string;
  left_entity?: string;
  area_entity?: string;
  zone_entity?: string;
  schedule_switch?: string;
  confirm_entity?: string;
  blade_entity?: string;
  blade_reset_entity?: string;
  blade_hours?: number;
  height_entity?: string;
  plan_entity?: string;
  pause_entity?: string;
  winter_entity?: string;
  zones?: MowerZone[];
}

// ---- The other entities of the device ----------------------------------------

export type MowerPart =
  | "battery_entity"
  | "charging_entity"
  | "error_entity"
  | "next_start_entity"
  | "progress_entity"
  | "left_entity"
  | "area_entity"
  | "zone_entity"
  | "schedule_switch"
  | "confirm_entity"
  | "blade_entity"
  | "blade_reset_entity"
  | "height_entity"
  | "plan_entity"
  | "reason"
  | "rain";

/** By domain and the integration's own key; the first one there wins. */
const PARTS: [MowerPart, string, string[]][] = [
  ["charging_entity", "binary_sensor", ["charging"]],
  ["charging_entity", "sensor", ["remaining_charging_time"]],
  ["battery_entity", "sensor", ["battery_percent", "battery"]],
  ["error_entity", "sensor", ["error", "error_1_message"]],
  ["next_start_entity", "sensor", ["next_start_timestamp", "next_schedule"]],
  ["progress_entity", "sensor", ["progress", "daily_progress"]],
  ["left_entity", "sensor", ["left_time"]],
  ["area_entity", "sensor", ["stats_area_mower", "area"]],
  ["zone_entity", "sensor", ["work_area"]],
  // Worx: its party mode holds the plan back. `auto_schedule` does not, a plan
  // made by hand goes on without it.
  ["schedule_switch", "switch", ["enable_schedule", "party_mode"]],
  ["confirm_entity", "button", ["confirm_error"]],
  ["blade_entity", "sensor", ["cutting_blade_usage_time", "blade_runtime_current", "blade_used_time", "lifespan_blade"]],
  ["blade_reset_entity", "button", ["reset_cutting_blade_usage_time", "reset_blade_time", "reset_lifespan_blade"]],
  ["height_entity", "number", ["cutting_height", "blade_height"]],
  ["reason", "sensor", ["restricted_reason"]],
  ["rain", "sensor", ["rain_delay_remaining"]],
];

interface Entry {
  entity_id: string;
  device_id?: string | null;
  translation_key?: string | null;
  platform?: string | null;
  hidden?: boolean;
}

const registryOf = (hass: HomeAssistant | undefined): Record<string, Entry> => (hass?.entities ?? {}) as unknown as Record<string, Entry>;
export const platformOf = (hass: HomeAssistant | undefined, id: string | undefined): string | undefined => registryOf(hass)[id ?? ""]?.platform ?? undefined;

/** Found on the mower's own device. Hidden ones too: Home Assistant only leaves them out of its own lists. */
export function discoverMower(hass: HomeAssistant | undefined, id: string | undefined): Partial<Record<MowerPart, string>> {
  const all = registryOf(hass);
  const device = all[id ?? ""]?.device_id;
  if (!hass || !device) return {};
  const own = Object.values(all).filter((e) => e.device_id === device && e.entity_id !== id && hass.states[e.entity_id]);
  const found: Partial<Record<MowerPart, string>> = {};
  for (const [part, domain, keys] of PARTS) {
    if (found[part]) continue;
    const there = own.filter((e) => domainOf(e.entity_id) === domain);
    for (const key of keys) {
      // An id only counts where the integration gives no key: "work_area" ends in "area".
      const hit = there.find((e) => e.translation_key === key) ?? there.find((e) => !e.translation_key && e.entity_id.endsWith(`_${key}`));
      if (hit) {
        found[part] = hit.entity_id;
        break;
      }
    }
  }
  const byClass = (domain: string, cls: string): string | undefined => own.find((e) => domainOf(e.entity_id) === domain && hass.states[e.entity_id].attributes?.device_class === cls)?.entity_id;
  found.battery_entity ??= byClass("sensor", "battery");
  found.charging_entity ??= byClass("binary_sensor", "battery_charging");
  found.plan_entity ??= own.find((e) => domainOf(e.entity_id) === "calendar")?.entity_id;
  return found;
}

/** A plan switch that is on while the plan is held back. */
export function planReversed(hass: HomeAssistant | undefined, id: string | undefined): boolean {
  return registryOf(hass)[id ?? ""]?.translation_key === "party_mode" || /_party_mode$/.test(id ?? "");
}

// ---- Reading them ------------------------------------------------------------------

type States = Record<string, HassEntity>;

const live = (states: States, id: string | undefined): HassEntity | undefined => {
  const st = id ? states[id] : undefined;
  return st && st.state !== "unavailable" && st.state !== "unknown" ? st : undefined;
};
const num = (states: States, id: string | undefined): number | undefined => {
  const st = live(states, id);
  const n = st && st.state.trim() !== "" ? Number(st.state) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const percent = (n: number | undefined): number | undefined => (n === undefined ? undefined : Math.min(100, Math.max(0, n)));

/** A duration in minutes, whatever its unit. Without one, minutes. */
export function minutesOfSensor(st: HassEntity | undefined): number | undefined {
  const n = Number(st?.state);
  if (!st || st.state.trim() === "" || !Number.isFinite(n)) return undefined;
  const unit = String(st.attributes?.unit_of_measurement ?? "min").toLowerCase();
  return unit === "d" ? n * 1440 : unit === "h" ? n * 60 : unit === "s" ? n / 60 : n;
}

export interface MowerZoneView {
  zone: MowerZone;
  key: string;
  name: string;
  progress?: number;
  now: boolean;
}

export interface MowerView {
  id: string;
  phase: MowerPhase;
  raw: string;
  /** Since when, as Home Assistant remembers it. */
  since: number;
  battery?: number;
  charging: boolean;
  fullAt?: number;
  progress?: number;
  /** Minutes. */
  left?: number;
  zones: MowerZoneView[];
  /** Several zones can be started together. */
  multi: boolean;
  rain?: { minutes?: number };
  next?: number;
  /** What the plan switch says; undefined: there is none. */
  plan?: "on" | "off";
  hold?: { until?: number; state: "set" | "setting" | "against" };
  winter: boolean;
  blades?: { hours?: number; percent?: number };
  /** It takes a length for a start. */
  timed: boolean;
  /** Who keeps "do not mow": the mower itself, or an automation. */
  holds?: "mower" | "helper";
  assumed: boolean;
  can: { start: boolean; pause: boolean; stop: boolean; dock: boolean };
}

// Husqvarna's "sensor" is its weather timer, which is about growth, not rain.
const RAIN_REASONS = ["smart_routine_rain_guard"];

/** The bits of `supported_features`, for a `vacuum` in the terms of a mower. */
function abilities(st: HassEntity, vacuum: boolean): MowerView["can"] {
  const f = Number(st.attributes?.supported_features);
  const has = (bit: number): boolean => Number.isFinite(f) && (f & bit) !== 0;
  return vacuum ? { start: has(8192), pause: has(4), stop: has(8), dock: has(16) } : { start: has(1), pause: has(2), stop: has(8), dock: has(4) };
}

export function mowerView(hass: HomeAssistant, c: MowerSetup, found: Partial<Record<MowerPart, string>>, now: number): MowerView | undefined {
  const states = hass.states as States;
  const id = c.entity;
  const st = id ? states[id] : undefined;
  if (!id || !st) return undefined;
  const pick = (part: Exclude<MowerPart, "reason" | "rain">): string | undefined => c[part] || found[part];
  const phase = mowerPhase(st.state);
  const zone = hass.config?.time_zone;

  const chargingId = pick("charging_entity");
  const wait = domainOf(chargingId) === "sensor" ? minutesOfSensor(live(states, chargingId)) : undefined;
  const charging = phase === "docked" && (live(states, chargingId)?.state === "on" || (wait ?? 0) > 0);

  const here = live(states, pick("zone_entity"))?.state?.trim().toLowerCase();
  const zones = (Array.isArray(c.zones) ? c.zones : []).map((z, i): MowerZoneView => {
    const name = z.name || states[z.area_entity ?? ""]?.attributes?.friendly_name || `${i + 1}`;
    return { zone: z, key: String(i), name, progress: percent(num(states, z.progress_entity)), now: mowerOut(phase) && !!here && here === name.toLowerCase() };
  });

  const planId = pick("schedule_switch");
  const planState = live(states, planId)?.state;
  const plan = planState === "on" || planState === "off" ? ((planState === "on") !== planReversed(hass, planId) ? "on" : "off") : undefined;

  const reason = live(states, found.reason)?.state;
  const winter = live(states, c.winter_entity)?.state === "on";
  const husqvarna = platformOf(hass, id) === "husqvarna_automower";
  const holds = c.pause_entity && planId ? "helper" : husqvarna ? "mower" : undefined;
  const next = nextAt(live(states, pick("next_start_entity")), now, zone);

  let hold: MowerView["hold"];
  const until = holds === "helper" ? pauseUntil(live(states, c.pause_entity), now) : undefined;
  if (until) {
    const age = now - (Date.parse(states[c.pause_entity!].last_changed) || 0);
    hold = { until, state: plan === "off" ? "set" : age < PLAN_SETTLE_MS ? "setting" : "against" };
  } else if (holds === "mower" && reason === "park_override") hold = { until: next, state: "set" };

  const rainMinutes = minutesOfSensor(live(states, found.rain));
  const rain = phase === "docked" && (st.state === "rain_delayed" || (!!reason && RAIN_REASONS.includes(reason))) ? { minutes: rainMinutes || undefined } : undefined;

  const bladeSt = live(states, pick("blade_entity"));
  const left = bladeSt?.attributes?.unit_of_measurement === "%" ? num(states, bladeSt.entity_id) : undefined;
  const run = left === undefined ? minutesOfSensor(bladeSt) : undefined;
  const limit = Number(c.blade_hours) > 0 ? Number(c.blade_hours) : DEFAULT_BLADE_HOURS;
  const blades = left !== undefined ? (left < BLADE_LOW ? { percent: left } : undefined) : run !== undefined && run / 60 >= limit ? { hours: Math.floor(run / 60) } : undefined;

  const vacuum = domainOf(id) === "vacuum";
  return {
    id,
    phase,
    raw: st.state,
    since: Date.parse(st.last_changed) || now,
    battery: percent(num(states, pick("battery_entity")) ?? (Number.isFinite(Number(st.attributes?.battery_level ?? NaN)) ? Number(st.attributes.battery_level) : undefined)),
    charging,
    fullAt: charging && wait ? now + wait * 60_000 : undefined,
    progress: zones.find((z) => z.now)?.progress ?? percent(num(states, pick("progress_entity"))),
    left: phase === "mowing" ? minutesOfSensor(live(states, pick("left_entity"))) || undefined : undefined,
    zones,
    multi: zones.length > 0 && zones.every((z) => !!z.zone.area_entity),
    rain,
    next,
    plan,
    hold: winter ? undefined : hold,
    winter,
    blades,
    timed: husqvarna,
    holds,
    assumed: st.attributes?.assumed_state === true,
    can: phase === "gone" ? { start: false, pause: false, stop: false, dock: false } : abilities(st, vacuum),
  };
}

export type MowerCommand = "start" | "pause" | "stop" | "dock" | "confirm";

/** What can be done now, the main one first. Never a start after an error: someone may have their hands on it. */
export function mowerOffers(v: MowerView): MowerCommand[] {
  if (v.phase === "error" || v.phase === "gone") return [];
  const out: MowerCommand[] = [];
  if (mowerMoves(v.phase)) {
    if (v.can.pause) out.push("pause");
    else if (v.can.stop) out.push("stop");
    if (v.can.dock && v.phase !== "returning") out.push("dock");
  } else {
    if (v.can.start) out.push("start");
    if (v.can.dock && v.phase !== "docked") out.push("dock");
  }
  return out;
}

/** Whether the mower has done, or can no longer do, what it was told. */
export function mowerAnswered(what: MowerCommand, v: MowerView): boolean {
  if (v.phase === "gone") return true;
  if (what === "confirm") return v.phase !== "error";
  if (v.phase === "error") return true;
  if (what === "start") return v.phase === "mowing";
  if (what === "dock") return v.phase === "returning" || v.phase === "docked";
  return !mowerMoves(v.phase);
}

export interface MowerCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
  target?: Record<string, unknown>;
}

const SERVICES: Record<string, Partial<Record<MowerCommand, string>>> = {
  lawn_mower: { start: "start_mowing", pause: "pause", stop: "stop", dock: "dock" },
  vacuum: { start: "start", pause: "pause", stop: "stop", dock: "return_to_base" },
};

/** `chosen`: only these zones; empty for the whole lawn. */
export function mowerCall(v: MowerView, what: Exclude<MowerCommand, "confirm">, chosen: MowerZoneView[] = [], hours = DEFAULT_START_HOURS): MowerCall | undefined {
  const target = { entity_id: v.id };
  if (what === "start") {
    const duration = { hours };
    if (chosen.length) {
      const [{ zone }] = chosen;
      if (v.multi) return { domain: "mammotion", service: "start_mow", data: { areas: chosen.map((z) => z.zone.area_entity!) }, target };
      if (zone.work_area_id !== undefined && zone.work_area_id !== "") return { domain: "husqvarna_automower", service: "override_schedule_work_area", data: { work_area_id: Number(zone.work_area_id), duration }, target };
      const [domain, service] = String(zone.start?.perform_action ?? zone.start?.service ?? "").split(".");
      return domain && service ? { domain, service, data: { ...(zone.start?.data ?? {}) }, target: zone.start?.target } : undefined;
    }
    // Its own start only goes on with the plan, which outside of it means: stays.
    if (v.timed) return { domain: "husqvarna_automower", service: "override_schedule", data: { duration, override_mode: "mow" }, target };
  }
  const domain = domainOf(v.id);
  const service = SERVICES[domain]?.[what];
  return service ? { domain, service, data: {}, target } : undefined;
}

/** When "not today any more" ends: Home Assistant's next midnight. */
export function endOfToday(now: number, zone?: string): number {
  return Math.round(now / 1000 + DAY_S - zonedNow(now, zone).at) * 1000;
}

// ---- Today and tomorrow ----------------------------------------------------------------

export type HourBlock = [from: number, to: number];
interface Span {
  from: number;
  to: number;
}

/** Stretches of time as hours of one day, 0 being today, in Home Assistant's zone. */
export function hoursOfDay(spans: readonly Span[], day: number, now: number, zone?: string): HourBlock[] {
  const start = now - zonedNow(now, zone).at * 1000 + day * DAY_S * 1000;
  return spans
    .map(({ from, to }): HourBlock => [Math.max(0, (from - start) / 3_600_000), Math.min(24, (to - start) / 3_600_000)])
    .filter(([a, b]) => b - a > 0.01)
    .sort((a, b) => a[0] - b[0]);
}

export function weekSpans(week: ScheduleWeek, now: number, zone?: string): Span[] {
  const { day, at } = zonedNow(now, zone);
  const start = now - at * 1000;
  return [0, 1].flatMap((d) => (week[(day + d) % 7] ?? []).map((b) => ({ from: start + (d * DAY_S + b.f) * 1000, to: start + (d * DAY_S + b.t) * 1000 })));
}

/** When it mowed, from its history. */
export const mownSpans = (segments: readonly StateSegment[]): Span[] => segments.filter((s) => mowerPhase(s.state) === "mowing");

/** The last thing it reported before it went silent. */
export function lastReport(segments: readonly StateSegment[]): { phase: MowerPhase; at: number } | undefined {
  for (let i = segments.length - 1; i >= 0; i--) {
    const phase = mowerPhase(segments[i].state);
    if (phase !== "gone" && phase !== "unknown") return { phase, at: segments[i].to };
  }
  return undefined;
}

/** The hours both days are drawn over: one before the first block to one after the last. */
export function dayFrame(blocks: readonly HourBlock[], hour: number): { from: number; to: number; step: number } {
  const from = Math.max(0, Math.floor(Math.min(hour, ...blocks.map((b) => b[0])) + 0.05) - 1);
  const to = Math.min(24, Math.ceil(Math.max(hour, ...blocks.map((b) => b[1])) - 0.05) + 1);
  return { from, to, step: to - from > 12 ? 4 : 2 };
}
