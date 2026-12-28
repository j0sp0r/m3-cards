// What m3-irrigation-card shows: each zone's state from its valve, its timer
// and its guard (shared/irrigation-automation.ts), and the run as a whole.

import type { HassEntity } from "../types";
import { automationById, guardId, maxMinutes, minutesOf, planMinutes, usableZones, type IrrigationPlan, type IrrigationZone } from "./irrigation-automation";
import { DAY_S, parseClock, scheduleNow, zonedNow, type ScheduleWeek } from "./schedule";

type States = Record<string, HassEntity>;

/** An answer from the valve is awaited this long before something is wrong. */
export const ANSWER_MS = 30_000;
/** Water still in the pipe, or a meter that is a step behind. */
export const FLOW_SETTLE_MS = 60_000;

export type ZonePhase = "closed" | "opening" | "open" | "closing" | "stuck" | "gone";

export interface ZoneView {
  zone: IrrigationZone;
  id: string;
  phase: ZonePhase;
  /** Its place in the line, from 1; 0: not waiting. */
  queue: number;
  /** Paused since, for the order of the line. */
  since: number;
  /** Seconds left; missing on an open valve: nobody will close it. */
  left?: number;
  /** Seconds the run takes in all. */
  total?: number;
  /** What it is set to, or what a waiting zone was given. */
  minutes: number;
  /** Its guard is there and on, and so is its timer. */
  guarded: boolean;
  /** Runs, but the valve does not answer any more. */
  lost: boolean;
  /** Told to open, and has not for a while. */
  late: boolean;
  /** Open since, ms. */
  openSince?: number;
  moisture?: number;
  battery?: number;
}

const OPEN = ["on", "open", "opening", "closing"];
const GONE = ["unavailable", "unknown"];

const num = (st: HassEntity | undefined): number | undefined => {
  const n = st && st.state !== "" ? Number(st.state) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const at = (raw: unknown): number => {
  const t = Date.parse(String(raw ?? ""));
  return Number.isFinite(t) ? t : 0;
};

export function zoneViews(states: States, plan: IrrigationPlan, now: number, guards?: ReadonlyMap<string, string>): ZoneView[] {
  const max = maxMinutes(plan);
  const views = usableZones(plan.zones).map((zone): ZoneView => {
    const valve = states[zone.entity];
    const timer = zone.timer ? states[zone.timer] : undefined;
    const guard = guards ? states[guards.get(zone.entity) ?? ""] : automationById(states, guardId(zone.entity));
    const guarded = guard?.state === "on" && !!timer && !GONE.includes(timer.state);
    const gone = !valve || GONE.includes(valve.state);
    const open = !gone && OPEN.includes(valve.state);
    const active = timer?.state === "active";
    const changed = at(timer?.last_changed);
    const view: ZoneView = {
      zone,
      id: zone.entity,
      phase: gone ? "gone" : "closed",
      queue: 0,
      since: timer?.state === "paused" ? changed || 1 : 0,
      // Left out of the plan, it can still be watered by hand.
      minutes: planMinutes(states, zone, max) || minutesOf(zone, max),
      guarded,
      lost: false,
      late: false,
      moisture: num(states[zone.moisture_entity ?? ""]),
      battery: num(states[zone.battery_entity ?? ""]),
    };
    if (view.since) view.minutes = Math.max(1, Math.round((parseClock(timer!.attributes.duration) ?? view.minutes * 60) / 60));
    if (active) {
      view.left = Math.max(0, (at(timer!.attributes.finishes_at) - now) / 1000);
      const length = parseClock(timer!.attributes.duration) ?? view.left;
      const flowing = open && valve.state !== "opening";
      // A run made longer keeps what it has done: counted from the opening.
      const done = flowing ? Math.max(0, (now - at(valve.last_changed)) / 1000) : 0;
      view.total = Math.max(length, done + view.left, 1);
      view.minutes = Math.max(1, Math.round(view.total / 60));
      view.lost = gone;
      view.late = !flowing && !gone && now - changed > ANSWER_MS;
      view.phase = flowing || (gone && now - changed > ANSWER_MS) ? "open" : "opening";
      if (flowing) view.openSince = at(valve.last_changed);
      // The timer runs, but nobody listens to it.
      if (flowing && !guarded) view.left = undefined;
    } else if (open) {
      view.openSince = at(valve.last_changed);
      if (!guarded) view.phase = "open";
      else view.phase = now - Math.max(changed, view.openSince) > ANSWER_MS ? "stuck" : "closing";
    }
    return view;
  });
  views
    .filter((v) => v.since)
    .sort((a, b) => a.since - b.since)
    .forEach((v, i) => (v.queue = i + 1));
  return views;
}

export const isRunning = (v: ZoneView): boolean => v.phase !== "closed" && v.phase !== "gone";
/** Whether it can be chosen now. */
export const canStart = (v: ZoneView): boolean => v.phase === "closed" && v.guarded && !v.queue;

export interface RunView {
  running: ZoneView[];
  waiting: ZoneView[];
  /** The zone the card talks about: the one that runs longest. */
  lead?: ZoneView;
  /** Everything together, in seconds; missing when a valve stays open. */
  left?: number;
}

export function runView(views: ZoneView[]): RunView {
  const running = views.filter(isRunning);
  const waiting = views.filter((v) => v.queue).sort((a, b) => a.queue - b.queue);
  const endless = running.some((v) => v.phase === "open" && v.left === undefined);
  // What does not close by itself comes first, then the longest.
  const weight = (v: ZoneView): number => (v.phase === "stuck" ? 2e9 : v.phase === "open" && v.left === undefined ? 1e9 : (v.left ?? -1));
  const lead = [...running].sort((a, b) => weight(b) - weight(a))[0];
  const rest = waiting.reduce((s, v) => s + v.minutes * 60, 0);
  return { running, waiting, lead: lead ?? waiting[0], left: endless || (!running.length && !waiting.length) ? undefined : Math.max(0, ...running.map((v) => v.left ?? 0)) + rest };
}

/** Which zones of the run under way are done; it is forgotten when the run ends. */
export class RunMemory {
  private _done = new Set<string>();
  private _was = new Set<string>();

  update(states: States, views: ZoneView[]): ReadonlySet<string> {
    const busy = views.some((v) => isRunning(v) || v.queue);
    const running = new Set(views.filter(isRunning).map((v) => v.id));
    if (!busy) this._done = new Set();
    else {
      const start = Math.min(...views.filter((v) => v.since).map((v) => v.since));
      for (const v of views) {
        if (running.has(v.id) || v.queue) this._done.delete(v.id);
        else {
          const t = states[v.zone.timer ?? ""];
          const finished = t?.attributes?.last_transition === "finished";
          // The card may have come in the middle: whoever finished after the
          // others were put in line was one of them.
          if (finished && (this._was.has(v.id) || at(t?.last_changed) >= start)) this._done.add(v.id);
        }
      }
    }
    this._was = running;
    return this._done;
  }
}

/** What counts as flowing with every valve shut, in the meter's own unit: 0.3 l/min. */
export function leakFlow(unit: string | undefined, own?: number): number {
  if (own !== undefined && Number.isFinite(Number(own)) && Number(own) > 0) return Number(own);
  const u = (unit ?? "").toLowerCase().replace(/\s/g, "");
  if (/^m(³|3)\/h/.test(u)) return 0.018;
  if (/^l\/h/.test(u)) return 18;
  if (/^ml\/s/.test(u)) return 5;
  if (/^l\/s/.test(u)) return 0.005;
  if (/^gal\/h/.test(u)) return 4.8;
  if (/^gal/.test(u) || u === "gpm") return 0.08;
  if (/^ft(³|3)\/min/.test(u)) return 0.01;
  return 0.3;
}

/** Water that nobody asked for, or none where there should be. */
export function flowTrouble(states: States, views: ZoneView[], flowEntity: string | undefined, limit: number | undefined, now: number): "leak" | "dry" | undefined {
  const st = flowEntity ? states[flowEntity] : undefined;
  const flow = num(st);
  if (flow === undefined) return undefined;
  const flows = flow >= leakFlow(st?.attributes?.unit_of_measurement, limit);
  const running = views.filter(isRunning);
  if (running.length) {
    const open = running.filter((v) => v.phase === "open" && !v.lost && v.openSince);
    return !flows && open.length === running.length && open.every((v) => now - v.openSince! > FLOW_SETTLE_MS) ? "dry" : undefined;
  }
  // A valve out of reach may well be the open one.
  if (!flows || views.some((v) => v.queue)) return undefined;
  const last = Math.max(0, ...views.map((v) => at(states[v.id]?.last_changed)));
  return now - last > FLOW_SETTLE_MS ? "leak" : undefined;
}

/** When an `input_datetime` or a timestamp sensor says it is next. */
export function nextAt(st: HassEntity | undefined, now: number, zone?: string): number | undefined {
  if (!st) return undefined;
  if (st.entity_id.startsWith("input_datetime.")) {
    const a = st.attributes;
    if (a.has_date) return Number(a.timestamp) * 1000 > now ? Number(a.timestamp) * 1000 : undefined;
    const clock = parseClock(st.state);
    if (clock === undefined) return undefined;
    // Home Assistant's clock, not the browser's.
    const wait = (clock - zonedNow(now, zone).at + DAY_S) % DAY_S || DAY_S;
    return Math.floor(now / 1000 + wait) * 1000;
  }
  const t = Date.parse(st.state);
  return Number.isFinite(t) && t > now ? t : undefined;
}

/** The next beginning in a weekly plan; the one that is running does not count. */
export function nextBegin(week: ScheduleWeek, now: number, zone?: string): number | undefined {
  const { day, at: t } = zonedNow(now, zone);
  let state = scheduleNow(week, day, t);
  let days = 0;
  if (state.on) {
    if (!state.next) return undefined;
    days = state.next.days + Math.floor(state.next.at / DAY_S);
    const from = state.next.at % DAY_S;
    state = scheduleNow(week, (day + days) % 7, from);
    if (state.on) return undefined;
  }
  return state.next && Math.floor((now / 1000 - t + (days + state.next.days) * DAY_S + state.next.at) / 60) * 60_000;
}

/** The end of a pause that is still to come. */
export function pauseUntil(st: HassEntity | undefined, now: number): number | undefined {
  const t = Number(st?.attributes?.timestamp) * 1000;
  return Number.isFinite(t) && t > now ? t : undefined;
}

/** One step of plus or minus: single minutes up to five, then fives. */
export function stepMinutes(m: number, dir: number, max: number): number {
  const s = dir > 0 ? (m < 5 ? 1 : 5) : m <= 5 ? 1 : 5;
  return Math.min(max, Math.max(1, dir > 0 ? Math.floor(m / s) * s + s : Math.ceil(m / s) * s - s));
}

/** The last moment a valve went from open to shut, from Home Assistant's history. */
export function lastClosed(history: Record<string, { s: string; lu?: number; lc?: number }[]> | undefined): number | undefined {
  let last = 0;
  for (const list of Object.values(history ?? {})) {
    let open = false;
    for (const p of list) {
      if (["on", "open"].includes(p.s)) open = true;
      else if (["off", "closed"].includes(p.s)) {
        if (open) last = Math.max(last, (p.lc ?? p.lu ?? 0) * 1000);
        open = false;
      }
    }
  }
  return last || undefined;
}

