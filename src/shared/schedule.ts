// The week behind m3-schedule-card: reading and writing Home Assistant's
// schedule helper, and everything that can be done to it, without a DOM.
//
// Times are whole seconds since midnight, days run from 0 (Monday) to 6. Home
// Assistant allows no overlap within a day (touching is fine) and nothing
// across midnight, so a night is two blocks. `data` on a block is the user's
// own and is always handed back as it came.

export const DAY_S = 86_400;
export const HOUR_S = 3600;
export const SCHEDULE_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const UNDO_STEPS = 20;
/** Presses on one button within this are one step back. */
const SAME_STEP_MS = 1500;

export interface ScheduleBlock {
  id: number;
  f: number;
  t: number;
  data?: Record<string, unknown>;
}
export type ScheduleWeek = ScheduleBlock[][];
export type ScheduleEnd = "f" | "t";
/** An item of Home Assistant's schedule collection. */
export type ScheduleItem = Record<string, unknown> & { id?: string; name?: string };

let uid = 0;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const copyData = (data: ScheduleBlock["data"]): ScheduleBlock["data"] => (data ? { ...data } : undefined);
const copyDay = (list: ScheduleBlock[]): ScheduleBlock[] => list.map((b) => ({ ...b, data: copyData(b.data) }));
export const copyWeek = (week: ScheduleWeek): ScheduleWeek => week.map(copyDay);

/** "06:30", "06:30:00", "24:00:00" in seconds; undefined when it is no time. */
export function parseClock(raw: unknown): number | undefined {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(String(raw ?? "").trim());
  if (!m) return undefined;
  const s = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
  return s <= DAY_S ? s : undefined;
}

export function toClock(s: number): string {
  const p = (n: number): string => String(Math.floor(n)).padStart(2, "0");
  return `${p(s / 3600)}:${p((s % 3600) / 60)}:${p(s % 60)}`;
}

export function parseWeek(item: Record<string, unknown> | undefined): ScheduleWeek {
  return SCHEDULE_DAYS.map((day) => {
    const raw = item?.[day];
    if (!Array.isArray(raw)) return [];
    const out: ScheduleBlock[] = [];
    for (const r of raw as Record<string, unknown>[]) {
      const f = parseClock(r?.from);
      const t = parseClock(r?.to);
      if (f === undefined || t === undefined || t <= f) continue;
      out.push({ id: ++uid, f, t, ...(r.data && typeof r.data === "object" ? { data: { ...(r.data as Record<string, unknown>) } } : {}) });
    }
    return out.sort((a, b) => a.f - b.f);
  });
}

/** What a day says, for telling two of them apart. */
export function daySig(list: ScheduleBlock[]): string {
  const data = (d: ScheduleBlock["data"]): unknown => (d && Object.keys(d).length ? Object.keys(d).sort().map((k) => [k, d[k]]) : 0);
  return JSON.stringify(list.map((b) => [b.f, b.t, data(b.data)]));
}
export const sameWeek = (a: ScheduleWeek, b: ScheduleWeek): boolean => a.every((d, i) => daySig(d) === daySig(b[i]));

/**
 * The message that saves `week`. An update replaces the whole schedule, so
 * everything the card did not change goes back exactly as `item` has it.
 */
export function schedulePayload(item: ScheduleItem, was: ScheduleWeek, week: ScheduleWeek): Record<string, unknown> {
  const { id, ...rest } = item;
  const out: Record<string, unknown> = { ...rest, type: "schedule/update", schedule_id: id };
  SCHEDULE_DAYS.forEach((day, i) => {
    if (daySig(week[i]) !== daySig(was[i]))
      out[day] = week[i].map((b) => ({ from: toClock(b.f), to: toClock(b.t), ...(b.data ? { data: b.data } : {}) }));
    else out[day] = item[day] ?? [];
  });
  return out;
}

/** The free stretches of a day, as if block `id` were not there. */
export function gaps(list: ScheduleBlock[], id?: number): [number, number][] {
  const out: [number, number][] = [];
  let at = 0;
  for (const b of list) {
    if (b.id === id) continue;
    if (b.f > at) out.push([at, b.f]);
    at = Math.max(at, b.t);
  }
  if (at < DAY_S) out.push([at, DAY_S]);
  return out;
}

/** Where a block of `len` wanted at `f` goes: the nearest place it fits, so it stops at a neighbour and jumps once past its middle. */
export function placeBlock(list: ScheduleBlock[], id: number, f: number, len: number): number | undefined {
  let best: number | undefined;
  for (const [a, b] of gaps(list, id)) {
    if (b - a < len) continue;
    const at = clamp(f, a, b - len);
    if (best === undefined || Math.abs(at - f) < Math.abs(best - f)) best = at;
  }
  return best;
}

/** The hour and weekday in Home Assistant's zone, which is what a schedule runs on. */
export function zonedNow(ms: number, zone: string | undefined): { day: number; at: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(ms);
    const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "0";
    return {
      day: Math.max(0, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday"))),
      at: Number(get("hour")) * 3600 + Number(get("minute")) * 60 + Number(get("second")),
    };
  } catch {
    const d = new Date(ms);
    return { day: (d.getDay() + 6) % 7, at: d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() };
  }
}

export interface ScheduleNow {
  on: boolean;
  /** The block that is running. */
  block?: ScheduleBlock;
  /** When that changes: days from today, and the time. Missing: never. */
  next?: { days: number; at: number };
}

/** What the plan says right now. A block that carries on past midnight counts as one. */
export function scheduleNow(week: ScheduleWeek, day: number, at: number): ScheduleNow {
  const block = week[day].find((b) => b.f <= at && at < b.t);
  if (block) {
    let days = 0;
    let end = block.t;
    // Touching blocks too: nothing switches between them.
    for (let guard = 0; guard < 400; guard++) {
      const carry: ScheduleBlock | undefined =
        end === DAY_S ? week[(day + days + 1) % 7].find((b) => b.f === 0) : week[(day + days) % 7].find((b) => b.f === end);
      if (!carry) return { on: true, block, next: { days, at: end } };
      if (end === DAY_S) days++;
      if (days > 7) break;
      end = carry.t;
    }
    return { on: true, block };
  }
  for (let days = 0; days < 8; days++) {
    const next = week[(day + days) % 7].find((b) => days > 0 || b.f > at);
    if (next) return { on: false, next: { days, at: next.f } };
  }
  return { on: false };
}

/** The days in `order`, alike ones together; the open ones stay a group of their own. */
export function groupDays(week: ScheduleWeek, order: number[], open?: number[]): number[][] {
  const out: number[][] = [];
  const by = new Map<string, number[]>();
  let own: number[] | undefined;
  for (const d of order) {
    if (open?.includes(d)) {
      if (own) own.push(d);
      else out.push((own = [d]));
      continue;
    }
    const sig = daySig(week[d]);
    const group = by.get(sig);
    if (group) group.push(d);
    else {
      const fresh = [d];
      by.set(sig, fresh);
      out.push(fresh);
    }
  }
  return out;
}

/** The runs of neighbouring days in a group: Mon to Fri, then Sun. */
export function dayRuns(days: number[], order: number[]): number[][] {
  const runs: number[][] = [];
  let last = -2;
  for (const d of [...days].sort((a, b) => order.indexOf(a) - order.indexOf(b))) {
    const at = order.indexOf(d);
    if (at === last + 1) runs[runs.length - 1].push(d);
    else runs.push([d]);
    last = at;
  }
  return runs;
}

/** The times of a group of days. A night that every one of them carries into the next day is one time here. */
export function groupTimes(week: ScheduleWeek, days: number[]): { f: number; t: number }[] {
  const list = week[days[0]];
  if (!list.length) return [];
  const prev = (d: number): ScheduleBlock | undefined => week[(d + 6) % 7][week[(d + 6) % 7].length - 1];
  const next = (d: number): ScheduleBlock | undefined => week[(d + 1) % 7][0];
  const first = list[0];
  const last = list[list.length - 1];
  const into = first.f === 0 && first.t < DAY_S && days.every((d) => prev(d)?.t === DAY_S && prev(d)!.f > 0);
  const morning = next(days[0]);
  const out =
    last.t === DAY_S && last.f > 0 && morning?.f === 0 && morning.t < DAY_S && days.every((d) => next(d)?.f === 0 && next(d)!.t === morning.t);
  // A day with nothing but such a morning still says so, rather than "off".
  const own = into && list.length > 1 ? list.slice(1) : list;
  return own.map((b) => ({ f: b.f, t: out && b === last ? morning!.t : b.t }));
}

interface Step {
  week: ScheduleWeek;
  selId?: number;
  open?: number[];
}

/**
 * The week being edited: which days are open, which block is chosen, and what
 * can be taken back. It knows nothing of saving; `week` against what Home
 * Assistant has says whether there is something to save.
 */
export class ScheduleDraft {
  week: ScheduleWeek = SCHEDULE_DAYS.map(() => []);
  open?: number[];
  selId?: number;
  end: ScheduleEnd = "f";
  /** An hour offered on a free spot; a second tap takes it. */
  ghost?: { f: number; t: number };
  drag?: { b: ScheduleBlock; part: ScheduleEnd | "m"; f: number; t: number };
  /** Just added: it grows in. */
  freshId?: number;
  private _undo: Step[] = [];
  private _before: Record<number, ScheduleBlock[]> = {};
  private _key = "";
  private _keyAt = 0;

  constructor(public step = 900) {}

  get list(): ScheduleBlock[] {
    return this.open ? this.week[this.open[0]] : [];
  }
  get sel(): ScheduleBlock | undefined {
    return this.list.find((b) => b.id === this.selId);
  }
  get undoDepth(): number {
    return this._undo.length;
  }

  /** Another plan altogether. */
  load(week: ScheduleWeek): void {
    this.week = copyWeek(week);
    this._undo = [];
    this._before = {};
    this.ghost = undefined;
    this.drag = undefined;
    this.settle();
  }

  openDays(days: number[] | undefined, today?: number, now = 0): void {
    this.open = days?.length ? [...days] : undefined;
    this._before = {};
    this._undo = [];
    this.ghost = undefined;
    this.end = "f";
    const list = this.list;
    this.selId = ((today !== undefined && days?.includes(today) && list.find((b) => b.t > now)) || list[0])?.id;
  }

  // ---- taking back ----------------------------------------------------------

  mark(key = "", now = Date.now()): void {
    const same = key !== "" && key === this._key && now - this._keyAt < SAME_STEP_MS;
    this._key = key;
    this._keyAt = now;
    if (same) return;
    this._undo.push({ week: copyWeek(this.week), selId: this.selId, open: this.open && [...this.open] });
    if (this._undo.length > UNDO_STEPS) this._undo.shift();
  }

  /** One step back, or to where the list was `depth` steps long. */
  back(depth?: number): boolean {
    if (depth) this._undo.length = Math.min(this._undo.length, depth);
    const step = this._undo.pop();
    if (!step) return false;
    this._key = "";
    this.ghost = undefined;
    this.week = step.week;
    if (this.open && step.open) {
      this.open = step.open;
      this.selId = step.selId;
    }
    this.settle();
    return true;
  }

  clearUndo(): void {
    this._undo = [];
    this._key = "";
  }

  // ---- changing -------------------------------------------------------------

  private _set(list: ScheduleBlock[]): void {
    list.sort((a, b) => a.f - b.f);
    this.open?.forEach((d, i) => (this.week[d] = i ? copyDay(list) : list));
  }

  /** The open days are alike; after a change that hit only some of them, the largest group of equal ones stays open. */
  settle(): void {
    if (!this.open) return;
    const by = new Map<string, number[]>();
    for (const d of this.open) by.set(daySig(this.week[d]), [...(by.get(daySig(this.week[d])) ?? []), d]);
    this.open = [...by.values()].sort((a, b) => b.length - a.length)[0];
    if (!this.sel) this.selId = this.list[0]?.id;
  }

  /** An hour in the largest gap, or from the next full hour where `after` leaves room today. */
  add(f?: number, t?: number, after?: number): boolean {
    const list = this.list;
    if (!this.open) return false;
    if (f === undefined || t === undefined) {
      const free = gaps(list);
      const from = after === undefined ? undefined : Math.ceil(after / HOUR_S) * HOUR_S;
      const soon = from === undefined ? undefined : free.find(([a, b]) => b - Math.max(a, from) >= HOUR_S);
      const gap = soon ?? [...free].sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
      if (!gap) return false;
      const wish = soon ? Math.max(gap[0], from!) : Math.ceil((gap[0] + gap[1]) / 2 / HOUR_S) * HOUR_S - HOUR_S;
      f = clamp(wish, gap[0], Math.max(gap[0], gap[1] - HOUR_S));
      t = Math.min(gap[1], f + HOUR_S);
    }
    this.mark();
    // The block before it says what applies: a heating time without its
    // temperature would switch to nothing.
    const like = [...list].reverse().find((b) => b.t <= f!) ?? list[0];
    const b: ScheduleBlock = { id: ++uid, f, t, ...(like?.data ? { data: copyData(like.data) } : {}) };
    this.ghost = undefined;
    this.selId = this.freshId = b.id;
    this.end = "f";
    this._set([...list, b]);
    return true;
  }

  /** Takes the chosen block out and returns it. */
  remove(): ScheduleBlock | undefined {
    const b = this.sel;
    if (!b) return undefined;
    this.mark();
    const list = this.list;
    const i = list.indexOf(b);
    this._set(list.filter((x) => x !== b));
    this.selId = (this.list[i] ?? this.list[i - 1])?.id;
    return b;
  }

  /** Sets one entry of what the chosen block carries. */
  setValue(key: string, v: number): boolean {
    const b = this.sel;
    if (!b || b.data?.[key] === v) return false;
    this.mark(`${b.id}v`);
    b.data = { ...b.data, [key]: v };
    this._set(this.list);
    return true;
  }

  /** How far an end of the chosen block can go. */
  limits(end: ScheduleEnd): [number, number] {
    const b = this.sel!;
    const i = this.list.indexOf(b);
    const min = Math.min(this.step, b.t - b.f);
    return end === "f" ? [i > 0 ? this.list[i - 1].t : 0, b.t - min] : [b.f + min, this.list[i + 1]?.f ?? DAY_S];
  }

  setEnd(end: ScheduleEnd, v: number): boolean {
    const b = this.sel;
    if (!b) return false;
    const [lo, hi] = this.limits(end);
    const old = b[end];
    b[end] = clamp(v, lo, hi);
    this._set(this.list);
    return b[end] !== old;
  }

  /** One step along, onto the grid. */
  nudge(dir: number, end = this.end): boolean {
    const b = this.sel;
    if (!b) return false;
    this.end = end;
    const v = b[end];
    const to = dir > 0 ? Math.floor(v / this.step) * this.step + this.step : Math.ceil(v / this.step) * this.step - this.step;
    const [lo, hi] = this.limits(end);
    if (clamp(to, lo, hi) === v) return false;
    this.mark(`${b.id}${end}`);
    return this.setEnd(end, to);
  }

  /** Moves the chosen block as a whole. */
  shift(by: number): boolean {
    const b = this.sel;
    if (!b) return false;
    const len = b.t - b.f;
    const f = placeBlock(this.list, b.id, b.f + by, len);
    if (f === undefined || (f - b.f) * by <= 0) return false;
    this.mark(`${b.id}m`);
    b.f = f;
    b.t = f + len;
    this._set(this.list);
    return true;
  }

  /**
   * A typed time for the active end. An end at or before the start runs into
   * the next day: "midnight". "limit": a neighbour stopped it short.
   */
  type(v: number): "none" | "ok" | "midnight" | "limit" {
    const b = this.sel;
    if (!b || !this.open) return "none";
    if (this.end === "t" && v === 0) v = DAY_S;
    if (v === b[this.end]) return "none";
    this.mark();
    if (this.end === "t" && v <= b.f) {
      const night = b.data;
      this.setEnd("t", DAY_S);
      if (b.t === DAY_S) {
        // Which blocks open the next days is settled first: with several days
        // open, one day's next day may be another open one.
        const next = this.open.map((d) => (d + 1) % 7);
        for (const n of next) {
          const list = this.week[n];
          const had = list[0]?.f === 0 && list[0].id !== b.id ? list[0] : undefined;
          const rest = had ? list.slice(1) : list;
          const t = Math.min(v, rest[0]?.f ?? DAY_S);
          if (t <= 0) continue;
          this.week[n] = [had ? { ...had, t } : { id: ++uid, f: 0, t, ...(night ? { data: copyData(night) } : {}) }, ...rest];
        }
        this.settle();
        return "midnight";
      }
      return "limit";
    }
    this.setEnd(this.end, v);
    return b[this.end] === v ? "ok" : "limit";
  }

  /**
   * A day taken in or let go. `join`: it belongs to the open row (grouped);
   * otherwise it only gets the same times. A day let go has its old times
   * back, as long as the row stays open.
   */
  toggleDay(d: number, join: boolean, order: number[]): "none" | "off" | "on" | "copied" {
    const open = this.open;
    if (!open) return "none";
    const same = daySig(this.week[d]) === daySig(this.list);
    const on = join ? open.includes(d) : same;
    if (join ? on && open.length === 1 : d === open[0]) return "none";
    if (on) {
      const was = this._before[d];
      if (!join && !was) return "none";
      this.mark();
      if (was) {
        this.week[d] = was;
        delete this._before[d];
      }
      if (join) this.open = open.filter((x) => x !== d);
      if (!this.sel) this.selId = this.list[0]?.id;
      return "off";
    }
    this.mark();
    if (!same) {
      this._before[d] = this.week[d];
      this.week[d] = copyDay(this.list);
    }
    if (join) this.open = order.filter((x) => open.includes(x) || x === d);
    return same ? "on" : "copied";
  }

  // ---- dragging -------------------------------------------------------------

  start(b: ScheduleBlock, part: ScheduleEnd | "m"): void {
    this.mark();
    this.selId = b.id;
    this.ghost = undefined;
    if (part !== "m") this.end = part;
    this.drag = { b, part, f: b.f, t: b.t };
  }

  /** `by` seconds from where the drag began. True when a neighbour or midnight holds it. */
  dragTo(by: number): boolean {
    const drag = this.drag;
    if (!drag) return false;
    const { b, part, f, t } = drag;
    const snap = (v: number): number => Math.round(v / this.step) * this.step;
    if (part === "m") {
      const want = Math.abs(by) < this.step / 2 ? f : snap(f + by);
      const at = placeBlock(this.list, b.id, want, t - f);
      if (at === undefined) return true;
      b.f = at;
      b.t = at + t - f;
      this._set(this.list);
      return at !== want;
    }
    const from = part === "f" ? f : t;
    const want = Math.abs(by) < this.step / 2 ? from : snap(from + by);
    this.setEnd(part, want);
    return b[part] !== want;
  }

  /** The finger lifts. False when nothing has moved. */
  drop(): boolean {
    const drag = this.drag;
    this.drag = undefined;
    if (!drag) return false;
    const moved = drag.b.f !== drag.f || drag.b.t !== drag.t;
    if (!moved) this._undo.pop();
    return moved;
  }

  cancel(): void {
    const drag = this.drag;
    this.drag = undefined;
    if (!drag) return;
    drag.b.f = drag.f;
    drag.b.t = drag.t;
    this._set(this.list);
    this._undo.pop();
  }

  // ---- someone else ---------------------------------------------------------

  /**
   * The plan changed elsewhere, from `was` to `theirs`. What was changed here
   * on other days stays; on the same day theirs stands, and `mine` comes back
   * for the offer to take it after all.
   */
  merge(was: ScheduleWeek, theirs: ScheduleWeek): { mine?: Record<number, ScheduleBlock[]> } {
    const next = copyWeek(theirs);
    const mine: Record<number, ScheduleBlock[]> = {};
    let clash = false;
    for (let d = 0; d < 7; d++) {
      const here = daySig(this.week[d]);
      if (here === daySig(theirs[d])) {
        // The same times: keep the blocks, so the chosen one stays chosen.
        next[d] = this.week[d];
        continue;
      }
      if (here === daySig(was[d])) continue;
      mine[d] = copyDay(this.week[d]);
      if (daySig(theirs[d]) === daySig(was[d])) next[d] = this.week[d];
      else clash = true;
    }
    this.week = next;
    this._undo = [];
    this._before = {};
    this.ghost = undefined;
    this.settle();
    return clash ? { mine } : {};
  }

  /** Puts days back as they were here. */
  take(days: Record<number, ScheduleBlock[]>): void {
    for (const [d, list] of Object.entries(days)) this.week[Number(d)] = copyDay(list);
    this.settle();
  }
}
