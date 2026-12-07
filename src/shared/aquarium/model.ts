// The aquarium card's new layout, as plain data: what the old options mean in
// the new terms, where the water stands against its target, which part of the
// lighting day it is, and which care tasks are open. No Lit and no hass object
// here, so the card and its tests share one answer.

import type { AquariumDeviceConfig, HaActionConfig, M3AquariumCardConfig } from "../../types";
import { minutesOfDay, parseFeedingState } from "../aquarium-feeding";

export type AquariumDeviceMode = "toggle" | "confirm" | "readonly";

/** The fixed slots of the old layout, in the order they stood. */
export const AQUARIUM_SLOTS = ["light_day", "light_night", "pump", "heater", "co2"] as const;
export type AquariumSlot = (typeof AQUARIUM_SLOTS)[number];

export interface AquariumDevice {
  entity: string;
  name?: string;
  icon?: string;
  mode: AquariumDeviceMode;
  /** Which old slot it came from, for its default name and icon. */
  slot?: AquariumSlot;
}

/** Equipment that keeps the fish alive: shown, but not switched by a stray tap. */
const VITAL = /heiz|heater|pump|filter/i;

export function defaultDeviceMode(entity: string, name: string | undefined, slot?: AquariumSlot): AquariumDeviceMode {
  if (slot === "pump" || slot === "heater") return "readonly";
  if (slot) return "toggle";
  return VITAL.test(`${name ?? ""} ${entity}`) ? "readonly" : "toggle";
}

/**
 * `devices` when set; otherwise the old fixed slots and `extra_devices`, in
 * their old order, so a card configured before the redesign keeps its tiles.
 */
export function aquariumDevices(cfg: M3AquariumCardConfig): AquariumDevice[] {
  if (cfg.devices?.length) {
    return cfg.devices
      .filter((d) => !!d?.entity)
      .map((d) => ({
        entity: d.entity,
        name: d.name,
        icon: d.icon,
        mode: d.mode ?? defaultDeviceMode(d.entity, d.name),
      }));
  }
  const out: AquariumDevice[] = [];
  for (const slot of AQUARIUM_SLOTS) {
    const d = cfg[slot] as AquariumDeviceConfig | undefined;
    if (d?.entity) out.push({ entity: d.entity, name: d.name, icon: d.icon, slot, mode: d.mode ?? defaultDeviceMode(d.entity, d.name, slot) });
  }
  for (const d of cfg.extra_devices ?? []) {
    if (d?.entity) out.push({ entity: d.entity, name: d.name, icon: d.icon, mode: d.mode ?? defaultDeviceMode(d.entity, d.name) });
  }
  return out;
}

// ---- temperature ----------------------------------------------------------

export const DEFAULT_TOLERANCE_K = 1;
export const DEFAULT_SCALE: [number, number] = [18, 30];

export interface TargetBand {
  lo: number;
  hi: number;
  /** The value "Soll" names: the set target, or the middle of a range. */
  target: number;
}

/**
 * The target band: `target_entity` (a number or a thermostat's setpoint) or
 * `target`, each ± `tolerance`; else the old `target_range`; else 24–26.
 */
export function targetBand(cfg: M3AquariumCardConfig, entityTarget: number | undefined): TargetBand {
  const tol = cfg.tolerance ?? DEFAULT_TOLERANCE_K;
  const t = entityTarget ?? cfg.target;
  if (typeof t === "number" && Number.isFinite(t)) return { lo: t - tol, hi: t + tol, target: t };
  const [lo, hi] = cfg.target_range ?? [24, 26];
  return { lo: Math.min(lo, hi), hi: Math.max(lo, hi), target: (lo + hi) / 2 };
}

export type TempState = "in" | "below" | "above";

export function tempState(value: number, band: TargetBand): { state: TempState; deltaK: number } {
  if (value < band.lo) return { state: "below", deltaK: band.target - value };
  if (value > band.hi) return { state: "above", deltaK: value - band.target };
  return { state: "in", deltaK: 0 };
}

/** A value's place on the scale, 0–100. */
export function scalePct(value: number, min: number, max: number): number {
  const span = max - min || 1;
  return Math.min(100, Math.max(0, ((value - min) / span) * 100));
}

// ---- lighting day ---------------------------------------------------------

export type PhaseType = "day" | "night" | "pause" | "co2" | "on";

export interface Phase {
  type: PhaseType;
  /** Minutes after midnight; `end` before `start` runs over midnight. */
  start: number;
  end: number;
  color?: string;
}

/** "10:00", or an input_datetime whose state is the time. */
export function resolveTime(value: string | undefined, states: Record<string, { state: string } | undefined>): number | undefined {
  if (!value) return undefined;
  if (/^[a-z_]+\.[a-z0-9_]+$/.test(value)) return minutesOfDay(states[value]?.state);
  return minutesOfDay(value);
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/**
 * The phases of the day: `schedule` in either spelling — the old
 * `{device, start, end}` or the new `{type, from, to}` — or a `schedule`
 * helper's ranges for today, each read as light on.
 */
export function aquariumPhases(
  cfg: M3AquariumCardConfig,
  states: Record<string, { state: string; attributes?: Record<string, unknown> } | undefined>,
  now: Date,
): Phase[] {
  const out: Phase[] = [];
  if (cfg.schedule?.length) {
    for (const e of cfg.schedule) {
      const start = resolveTime(e.from ?? e.start, states);
      const end = resolveTime(e.to ?? e.end, states);
      if (start === undefined || end === undefined || start === end) continue;
      const type = (e.type ?? e.device ?? "day") as PhaseType;
      out.push({ type, start, end, color: e.color });
    }
    return out;
  }
  if (cfg.schedule_entity) {
    const ranges = states[cfg.schedule_entity]?.attributes?.[WEEKDAYS[now.getDay()]];
    if (Array.isArray(ranges)) {
      for (const r of ranges as { from?: string; to?: string }[]) {
        const start = minutesOfDay(r?.from);
        const end = minutesOfDay(r?.to);
        if (start !== undefined && end !== undefined && start !== end) out.push({ type: "day", start, end });
      }
    }
  }
  return out;
}

/** A phase as one or two pieces inside 0–1440, for drawing. */
export function phaseSegments(p: Phase): { start: number; end: number }[] {
  if (p.end > p.start) return [{ start: p.start, end: p.end }];
  const parts = [{ start: p.start, end: 1440 }];
  if (p.end > 0) parts.push({ start: 0, end: p.end });
  return parts;
}

function covers(p: Phase, min: number): boolean {
  return p.end > p.start ? min >= p.start && min < p.end : min >= p.start || min < p.end;
}

/** The main light is on: inside a day phase and outside any pause. */
export function lightOn(phases: Phase[], min: number): boolean {
  const m = ((min % 1440) + 1440) % 1440;
  const day = phases.some((p) => (p.type === "day" || p.type === "on") && covers(p, m));
  return day && !phases.some((p) => p.type === "pause" && covers(p, m));
}

export interface LightNow {
  on: boolean;
  /** In a pause between two day stretches, rather than the night. */
  pause: boolean;
  /** When it next changes, minutes after midnight; undefined without a schedule. */
  next?: number;
}

export function lightNow(phases: Phase[], nowMin: number): LightNow | undefined {
  if (!phases.some((p) => p.type === "day" || p.type === "on")) return undefined;
  const on = lightOn(phases, nowMin);
  const pause = !on && phases.some((p) => p.type === "pause" && covers(p, nowMin));
  for (let i = 1; i <= 1440; i++) {
    if (lightOn(phases, nowMin + i) !== on) return { on, pause, next: (nowMin + i) % 1440 };
  }
  return { on, pause };
}

// ---- care ---------------------------------------------------------------

export interface AquariumTask {
  key: string;
  /** Where the last time is kept: an input_datetime, or an input_button. */
  entity: string;
  /** "feeding" and "cleaning" come from the old options and get their names. */
  kind?: "feeding" | "cleaning";
  name?: string;
  icon?: string;
  daily: boolean;
  intervalDays?: number;
  /** An input_number holding the interval, read before `intervalDays`. */
  intervalEntity?: string;
  /** Daily tasks: counts as overdue from this time on. */
  dueTime?: string;
  buttonLabel?: string;
  action?: HaActionConfig;
}

/** Feeding and cleaning from the old options first, then `tasks`. */
export function aquariumTasks(cfg: M3AquariumCardConfig): AquariumTask[] {
  const out: AquariumTask[] = [];
  if (cfg.feeding_entity) {
    out.push({ key: "feeding", kind: "feeding", entity: cfg.feeding_entity, daily: true, dueTime: cfg.feeding_due_time ?? "19:00:00" });
  }
  if (cfg.cleaning_entity) {
    out.push({
      key: "cleaning",
      kind: "cleaning",
      entity: cfg.cleaning_entity,
      daily: false,
      intervalDays: cfg.cleaning_interval ?? 14,
      intervalEntity: cfg.cleaning_interval_entity,
    });
  }
  (cfg.tasks ?? []).forEach((t, i) => {
    const entity = t.last ?? t.entity;
    if (!entity) return;
    out.push({
      key: `task${i}`,
      entity,
      name: t.name,
      icon: t.icon,
      daily: t.daily === true || !t.interval_days,
      intervalDays: t.interval_days,
      dueTime: t.due_time,
      buttonLabel: t.button_label,
      action: t.action,
    });
  });
  return out;
}

export type TaskState = "done" | "ok" | "pending" | "due";

export interface TaskStatus {
  state: TaskState;
  last?: Date;
  /** ok: days until due. due (interval): days overdue. */
  days?: number;
  /** How loud a due task is: warn (amber) or alert (red). */
  level?: "warn" | "alert";
}

/** Overdue by more than this many days and a task turns from amber to red. */
const ALERT_AFTER_DAYS = 2;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Calendar days between two moments, local time. */
export const dayDiff = (a: Date, b: Date) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);

/**
 * - done: done today.
 * - ok: an interval task not due yet (`days` until it is).
 * - pending: a daily task not done yet, before its due time.
 * - due: open, and it is time.
 */
export function taskStatus(task: AquariumTask, state: string | undefined, now: Date, intervalDays?: number): TaskStatus {
  const last = parseFeedingState(state);
  if (last && dayDiff(last, now) <= 0) return { state: "done", last };
  if (task.daily) {
    // Days since the last time: 1 is only today still open; 2 is a whole day
    // missed (amber, whatever the hour); more than 2 is red.
    const since = last ? dayDiff(last, now) : undefined;
    if (since !== undefined && since > ALERT_AFTER_DAYS) return { state: "due", last, level: "alert" };
    if (since !== undefined && since > 1) return { state: "due", last, level: "warn" };
    const due = minutesOfDay(task.dueTime);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return due === undefined || nowMin >= due ? { state: "due", last, level: "warn" } : { state: "pending", last };
  }
  if (!last) return { state: "due", level: "warn" };
  const interval = intervalDays ?? task.intervalDays ?? 14;
  const left = interval - dayDiff(last, now);
  if (left > 0) return { state: "ok", last, days: left };
  const over = Math.max(0, -left);
  return { state: "due", last, days: over, level: over > ALERT_AFTER_DAYS ? "alert" : "warn" };
}

/**
 * The service call that puts a helper back to what it held: an
 * input_datetime with date and time takes `datetime`, a date-only one `date`,
 * a time-only one `time`. undefined when there is nothing to go back to.
 */
export function restoreCall(
  entity: string,
  previous: string | undefined,
  attrs: { has_date?: boolean; has_time?: boolean } | undefined,
): { domain: string; service: string; data: Record<string, unknown> } | undefined {
  if (!entity.startsWith("input_datetime.") || !previous || previous === "unknown" || previous === "unavailable") return undefined;
  const hasDate = attrs?.has_date !== false;
  const hasTime = attrs?.has_time !== false;
  const data: Record<string, unknown> = { entity_id: entity };
  if (hasDate && hasTime) data.datetime = previous;
  else if (hasDate) data.date = previous;
  else data.time = previous;
  return { domain: "input_datetime", service: "set_datetime", data };
}

/** The camera as the new layout shows it; the old styles mapped. */
export function cameraMode(cfg: M3AquariumCardConfig): "button" | "banner" | "none" {
  if (!cfg.camera_entity) return "none";
  if (cfg.camera_mode) return cfg.camera_mode;
  if (cfg.camera_style === "banner") return "banner";
  if (cfg.camera_style === "none") return "none";
  return "button";
}
