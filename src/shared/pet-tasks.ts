import type { M3PetCardConfig, PetSlotConfig, PetTaskConfig, PetTaskType, PetType } from "../types";

// The pet card's tasks and when they are due. Plain data in, plain data out:
// the card, its editor, the notification automation and the tests all read
// the same answer from here.
//
// Three kinds of task:
// - `slots`: times of day ("Morgens ab 06:00, Abends ab 18:00"). A slot is
//   done when a timestamp falls in its window, due from its time on.
// - `ring`: done every so many hours (litter, water). A ring empties from full
//   to nothing; thresholds turn it amber and then due.
// - `interval`: done every so many days (deep clean, brushing).

/** Text lookups the presets need; the card passes its localize. */
export type PetText = (key: PetTextKey) => string;

export type PetTextKey =
  | "pet_task_feed"
  | "pet_slot_morning"
  | "pet_slot_noon"
  | "pet_slot_evening"
  | "pet_task_litter"
  | "pet_task_litter_due"
  | "pet_task_water"
  | "pet_task_water_due"
  | "pet_task_deep_clean"
  | "pet_task_deep_clean_desc"
  | "pet_task_walk"
  | "pet_task_brush"
  | "pet_task_brush_desc";

export const FEEDING_ID = "feeding";
/** A slot's window opens this long before its time. */
export const SLOT_LEAD_MIN = 120;
const DAY_MIN = 24 * 60;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export const PET_ICON: Record<PetType, string> = { cat: "mdi:cat", dog: "mdi:dog", other: "mdi:paw" };

export interface ResolvedSlot extends PetSlotConfig {
  icon: string;
  /** Minutes after the day's start. */
  offset: number;
}

export interface ResolvedTask {
  id: string;
  name: string;
  icon: string;
  type: PetTaskType;
  /** The feeding task: the food stock follows it. */
  feeding: boolean;
  entity?: string;
  tap_action?: PetTaskConfig["tap_action"];
  confirm?: boolean;
  description?: string;
  slots: ResolvedSlot[];
  intervalHours: number;
  warnAt: number;
  dueAt: number;
  dueText?: string;
  intervalDays: number;
}

/** "07:00" / "7:00:00" as minutes after midnight; undefined when unreadable. */
export function parseHm(value: string | undefined): number | undefined {
  const m = /^\s*(\d{1,2}):(\d{2})/.exec(value ?? "");
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : undefined;
}

export function petType(cfg: Pick<M3PetCardConfig, "pet_type">): PetType {
  return cfg.pet_type === "dog" || cfg.pet_type === "other" ? cfg.pet_type : "cat";
}

/** 1, 2 or 3; anything else reads as 1. A helper's "2×" or "2" counts too. */
export function feedingCount(value: unknown): 1 | 2 | 3 {
  const n = typeof value === "number" ? value : parseInt(String(value ?? ""), 10);
  return n === 2 || n === 3 ? n : 1;
}

export function defaultFeedingSlots(count: 1 | 2 | 3, t: PetText): PetSlotConfig[] {
  if (count === 1) return [{ name: t("pet_task_feed"), from: "07:00", icon: "mdi:bowl-mix-outline" }];
  const morning = { name: t("pet_slot_morning"), from: "06:00", icon: "mdi:weather-sunset-up" };
  const noon = { name: t("pet_slot_noon"), from: "12:00", icon: "mdi:white-balance-sunny" };
  const evening = { name: t("pet_slot_evening"), from: "18:00", icon: "mdi:weather-sunset-down" };
  return count === 2 ? [morning, evening] : [morning, noon, evening];
}

/** The animal's default tasks, feeding left out (it is always there). */
export function presetTasks(type: PetType, t: PetText): PetTaskConfig[] {
  const water: PetTaskConfig = {
    id: "water",
    name: t("pet_task_water"),
    icon: "mdi:water-outline",
    type: "ring",
    interval_hours: 24,
    due_text: t("pet_task_water_due"),
  };
  if (type === "cat") {
    return [
      {
        id: "litter",
        name: t("pet_task_litter"),
        icon: "mdi:shovel",
        type: "ring",
        interval_hours: 24,
        due_text: t("pet_task_litter_due"),
      },
      water,
      {
        id: "deep_clean",
        name: t("pet_task_deep_clean"),
        icon: "mdi:spray-bottle",
        type: "interval",
        interval_days: 42,
        description: t("pet_task_deep_clean_desc"),
      },
    ];
  }
  if (type === "dog") {
    return [
      {
        id: "walk",
        name: t("pet_task_walk"),
        icon: "mdi:dog-side",
        type: "slots",
        slots: [
          { name: t("pet_slot_morning"), from: "07:00", icon: "mdi:weather-sunset-up" },
          { name: t("pet_slot_noon"), from: "12:00", icon: "mdi:white-balance-sunny" },
          { name: t("pet_slot_evening"), from: "19:00", icon: "mdi:weather-sunset-down" },
        ],
      },
      water,
      {
        id: "brush",
        name: t("pet_task_brush"),
        icon: "mdi:brush",
        type: "interval",
        interval_days: 14,
        description: t("pet_task_brush_desc"),
      },
    ];
  }
  return [water];
}

function clampShare(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : fallback;
}

function positive(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Slots sorted by their place in the day, with unreadable times dropped. */
export function resolveSlots(slots: PetSlotConfig[] | undefined, dayStart: number, fallbackIcon: string): ResolvedSlot[] {
  return (slots ?? [])
    .map((s) => {
      const at = parseHm(s.from);
      if (at === undefined) return undefined;
      return { ...s, icon: s.icon || fallbackIcon, offset: (at - dayStart + DAY_MIN) % DAY_MIN };
    })
    .filter((s): s is ResolvedSlot => !!s)
    .sort((a, b) => a.offset - b.offset);
}

function resolveTask(task: PetTaskConfig, dayStart: number, feeding = false): ResolvedTask {
  const type: PetTaskType = task.type === "ring" || task.type === "interval" ? task.type : "slots";
  const icon = task.icon || (type === "ring" ? "mdi:refresh" : type === "interval" ? "mdi:calendar-refresh" : "mdi:check");
  return {
    id: task.id,
    name: task.name,
    icon,
    type,
    feeding,
    entity: task.entity || undefined,
    tap_action: task.tap_action,
    confirm: task.confirm,
    description: task.description,
    slots: type === "slots" ? resolveSlots(task.slots, dayStart, icon) : [],
    intervalHours: positive(task.interval_hours, 24),
    warnAt: clampShare(task.warn_at, 0.4),
    dueAt: clampShare(task.due_at, 0.15),
    dueText: task.due_text,
    intervalDays: positive(task.interval_days, 30),
  };
}

/**
 * The feeding slots: the card's own, or the default ones for the count. A
 * count from the quick settings that differs from the own list takes the
 * first slots of it, or the defaults for more — keeping each position's own
 * helper, so switching 2× → 1× → 2× loses nothing.
 */
export function feedingSlotsFor(own: PetSlotConfig[] | undefined, count: number | undefined, t: PetText): PetSlotConfig[] {
  if (own?.length && (count === undefined || count === own.length)) return own;
  const n = feedingCount(count);
  if (own?.length && n < own.length) return own.slice(0, n);
  return defaultFeedingSlots(n, t).map((slot, i) => (own?.[i]?.entity ? { ...slot, entity: own[i].entity } : slot));
}

/**
 * Every task the card shows, in order: the feeding first, then the configured
 * tasks or else the animal's preset. `feedings` is the count from a quick
 * settings helper, which wins over `feedings_per_day`.
 */
export function resolveTasks(cfg: M3PetCardConfig, t: PetText, feedings?: number): ResolvedTask[] {
  const dayStart = parseHm(cfg.day_start) ?? 0;
  const own = Array.isArray(cfg.tasks) ? cfg.tasks : presetTasks(petType(cfg), t);
  const ownFeeding = own.find((x) => x.id === FEEDING_ID);
  const feedingSlots = feedingSlotsFor(cfg.feeding_slots, feedings ?? (cfg.feeding_slots?.length ? undefined : cfg.feedings_per_day), t);
  const feeding = ownFeeding
    ? resolveTask({ ...ownFeeding, type: "slots", entity: ownFeeding.entity || cfg.feeding_entity, slots: ownFeeding.slots?.length ? ownFeeding.slots : feedingSlots }, dayStart, true)
    : resolveTask(
        { id: FEEDING_ID, name: t("pet_task_feed"), icon: "mdi:bowl-mix-outline", type: "slots", entity: cfg.feeding_entity, slots: feedingSlots },
        dayStart,
        true,
      );
  return [feeding, ...own.filter((x) => x.id !== FEEDING_ID).map((x) => resolveTask(x, dayStart))];
}

// ---- time ------------------------------------------------------------------

/** The most recent day start at or before `now`, as a wall-clock time. */
export function dayBase(now: Date, dayStart: number): Date {
  const base = new Date(now);
  base.setHours(Math.floor(dayStart / 60), dayStart % 60, 0, 0);
  if (base.getTime() > now.getTime()) base.setDate(base.getDate() - 1);
  return base;
}

/** A point `offset` minutes into the day that began at `base`, on the wall clock. */
export function atOffset(base: Date, offset: number): Date {
  const d = new Date(base);
  d.setMinutes(d.getMinutes() + offset);
  return d;
}

/**
 * A "last done" state as a time. An input_datetime reads "2026-11-02 08:12:00"
 * (local), an input_button or a timestamp sensor an ISO string.
 */
export function parseDoneState(state: string | undefined): number | undefined {
  if (!state || state === "unknown" || state === "unavailable") return undefined;
  const d = new Date(state.includes("T") ? state : state.replace(" ", "T"));
  const ms = d.getTime();
  // An input_datetime that was never set reads 1970-01-01.
  return Number.isNaN(ms) || ms < DAY_MS ? undefined : ms;
}

/**
 * A history of "last done" values, with those that were taken back dropped:
 * a value followed by an earlier one was undone (the card's Rückgängig, or a
 * correction by hand), so it never happened.
 */
export function keptTimes(values: (number | undefined)[]): number[] {
  const seq = values.filter((v): v is number => v !== undefined);
  return seq.filter((v, i) => i === seq.length - 1 || v <= seq[i + 1]);
}

export interface SlotWindow {
  /** Window opens (ms). */
  start: number;
  /** The slot's own time (ms). */
  from: number;
  /** Window closes (ms, exclusive). */
  end: number;
}

/**
 * Each slot owns the stretch from two hours before its time to the start of
 * the next slot's window; the first never reaches back past the day's start,
 * the last runs to the day's end. Where two hours before a slot would reach
 * into the previous slot's time, the boundary is that time instead. So the
 * windows tile the day without overlap and a timestamp counts for one slot.
 */
export function slotWindows(slots: { offset: number }[], base: Date): SlotWindow[] {
  return slotBounds(slots).map((b, i) => ({
    start: atOffset(base, b.start).getTime(),
    from: atOffset(base, slots[i].offset).getTime(),
    end: atOffset(base, b.end).getTime(),
  }));
}

/** The same windows in minutes after the day's start; the automation uses these. */
export function slotBounds(slots: { offset: number }[]): { start: number; end: number }[] {
  const starts = slots.map((s, i) =>
    i === 0 ? Math.max(0, s.offset - SLOT_LEAD_MIN) : Math.max(s.offset - SLOT_LEAD_MIN, slots[i - 1].offset),
  );
  return starts.map((start, i) => ({ start, end: i + 1 < starts.length ? starts[i + 1] : DAY_MIN }));
}

export type SlotStatus = "upcoming" | "due" | "done" | "missed" | "unknown" | "unlinked";

export interface SlotState {
  status: SlotStatus;
  window: SlotWindow;
  /** When it was done (earliest timestamp in the window). */
  at?: number;
}

/**
 * The state of each slot. `times(i)` gives the timestamps that may count for
 * slot i: its own entity's, or the shared entity's whole day; `available(i)`
 * whether the entity behind it can be read at all.
 */
export function slotStates(
  slots: ResolvedSlot[],
  base: Date,
  now: number,
  times: (i: number) => number[] | undefined,
): SlotState[] {
  const windows = slotWindows(slots, base);
  return windows.map((w, i) => {
    const list = times(i);
    if (list === undefined) return { status: "unknown", window: w };
    const inside = list.filter((t) => t >= w.start && t < w.end);
    if (inside.length) return { status: "done", window: w, at: Math.min(...inside) };
    if (now < w.from) return { status: "upcoming", window: w };
    if (now >= w.end) return { status: "missed", window: w };
    return { status: "due", window: w };
  });
}

export type Tone = "ok" | "warn" | "due" | "unknown" | "unlinked";

export interface RingState {
  tone: Tone;
  /** Share of the interval left, 1 → 0. */
  rest: number;
  /** Since it was last done (ms); undefined when never. */
  elapsed?: number;
  /** Past the whole interval. */
  overdue: boolean;
}

export function ringState(last: number | undefined, now: number, hours: number, warnAt: number, dueAt: number): RingState {
  if (last === undefined) return { tone: "due", rest: 0, overdue: true };
  const elapsed = Math.max(0, now - last);
  const rest = Math.max(0, Math.min(1, 1 - elapsed / (hours * HOUR_MS)));
  const tone: Tone = rest <= dueAt ? "due" : rest <= warnAt ? "warn" : "ok";
  return { tone, rest, elapsed, overdue: rest <= 0 };
}

export interface IntervalState {
  tone: Tone;
  /** Share of the interval gone, 0 → 1 (capped). */
  progress: number;
  /** Calendar days until due; negative when overdue. */
  daysLeft: number;
  /** Calendar days since it was done. */
  daysAgo?: number;
  overdue: boolean;
}

function calendarDays(from: number, to: number): number {
  const a = new Date(from);
  const b = new Date(to);
  a.setHours(12, 0, 0, 0);
  b.setHours(12, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

/** The last fifth of the interval is amber, then it is due. */
export const INTERVAL_WARN_SHARE = 0.8;

export function intervalState(last: number | undefined, now: number, days: number): IntervalState {
  if (last === undefined) return { tone: "due", progress: 1, daysLeft: 0, overdue: true };
  const dueAt = new Date(last);
  dueAt.setDate(dueAt.getDate() + days);
  const daysLeft = calendarDays(now, dueAt.getTime());
  const progress = Math.max(0, (now - last) / (days * DAY_MS));
  const overdue = daysLeft <= 0;
  const tone: Tone = overdue ? "due" : progress >= INTERVAL_WARN_SHARE ? "warn" : "ok";
  return { tone, progress: Math.min(1, progress), daysLeft, daysAgo: calendarDays(last, now), overdue };
}

// ---- the whole card ------------------------------------------------------------

export type Mood = "happy" | "warn" | "error" | "unknown";

export interface MoodInput {
  slots: SlotStatus[];
  rings: RingState[];
  intervals: IntervalState[];
}

/**
 * Open: a slot that is due, a ring at its due mark, an interval that is due.
 * A missed slot is past doing and an amber ring or bar is only "soon", so
 * neither counts. Nothing open is happy; more than two, or something past its
 * whole interval, is error; one or two is warn.
 */
export function petMood(input: MoodInput): { mood: Mood; open: number } {
  const open =
    input.slots.filter((s) => s === "due").length +
    input.rings.filter((r) => r.tone === "due").length +
    input.intervals.filter((r) => r.tone === "due").length;
  const overdue = input.rings.some((r) => r.overdue && r.tone === "due") || input.intervals.some((r) => r.overdue);
  // Nothing open because nothing could be read is not contentment: with the
  // feedings list unavailable every slot is "unknown" and the card said happy.
  const known = input.slots.some((s) => s !== "unknown" && s !== "unlinked") || input.rings.length > 0 || input.intervals.length > 0;
  const mood: Mood = open === 0 ? (known || !input.slots.length ? "happy" : "unknown") : open > 2 || overdue ? "error" : "warn";
  return { mood, open };
}

/**
 * The tiles in the 2-column grid: every ring task, plus the first interval
 * task when the rings leave a cell free. The rest are rows below.
 */
export function gridLayout(tasks: ResolvedTask[]): { tiles: ResolvedTask[]; rows: ResolvedTask[] } {
  const rings = tasks.filter((t) => t.type === "ring");
  const intervals = tasks.filter((t) => t.type === "interval");
  if (rings.length % 2 === 1 && intervals.length) return { tiles: [...rings, intervals[0]], rows: intervals.slice(1) };
  return { tiles: rings, rows: intervals };
}

/** Every entity the card reads, for shouldUpdate. */
export function petEntities(cfg: M3PetCardConfig, tasks: ResolvedTask[]): string[] {
  const ids = new Set<string>();
  for (const task of tasks) {
    if (task.entity) ids.add(task.entity);
    for (const s of task.slots) if (s.entity) ids.add(s.entity);
  }
  for (const id of [cfg.feeding_entity, cfg.feedings_entity, cfg.food?.entity, cfg.food?.unit_entity]) if (id) ids.add(id);
  if (typeof cfg.food?.portion === "string") ids.add(cfg.food.portion);
  return [...ids];
}

/** The entity a slot writes to and reads from: its own, else the task's. */
export function slotEntity(task: ResolvedTask, slot: ResolvedSlot): string | undefined {
  return slot.entity || task.entity;
}
