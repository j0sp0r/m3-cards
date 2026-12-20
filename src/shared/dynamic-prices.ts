/**
 * Dynamic electricity prices (#170): Tibber, Nord Pool, EPEX Spot, aWATTar and
 * friends publish the day's prices as a list — in a sensor attribute or in a
 * service response. Every one spells it differently, so this reads them all
 * into one shape: slots with a start, an end and a price.
 */

export interface PriceSlot {
  /** Epoch ms. */
  start: number;
  /** Epoch ms, exclusive. */
  end: number;
  price: number;
}

export type PriceLevel = "negative" | "cheap" | "average" | "expensive";

export interface PriceKeys {
  /** Key of the price within a list item; tried before the usual names. */
  priceKey?: string;
  /** Key of the start time within a list item; tried before the usual names. */
  startKey?: string;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

const START_KEYS = ["startsAt", "start", "start_time", "starts_at", "from", "time", "datetime", "date"];
const END_KEYS = ["endsAt", "end", "end_time", "ends_at", "till", "to"];
const PRICE_KEYS = ["total", "price", "value", "price_per_kwh", "price_ct_per_kwh", "marketprice", "electricity_price"];

/** Attributes holding today's list, in the order they are tried. */
export const TODAY_ATTRIBUTES = ["raw_today", "today", "prices_today", "data", "prices", "forecast"];
/** Attributes holding tomorrow's list, in the order they are tried. */
export const TOMORROW_ATTRIBUTES = ["raw_tomorrow", "tomorrow", "prices_tomorrow"];

function pick(obj: Record<string, unknown>, first: string | undefined, keys: string[]): unknown {
  if (first && obj[first] !== undefined) return obj[first];
  for (const k of keys) if (obj[k] !== undefined) return obj[k];
  return undefined;
}

/**
 * A price under a name the list above does not know — Frank Energie's
 * `total_price_eur_kwh`, say (#191): a numeric field with "price" in its name,
 * the all-in one ("total") before the parts (`market_price`, `energy_tax_price`).
 */
function guessPrice(o: Record<string, unknown>): unknown {
  const named = Object.keys(o).filter((k) => /price/i.test(k) && Number.isFinite(toNumber(o[k])));
  return o[named.find((k) => /total|all_?in/i.test(k)) ?? named[0]];
}

function toTime(v: unknown): number {
  if (typeof v === "number") return v < 1e12 ? v * 1000 : v;
  if (typeof v === "string") return Date.parse(v);
  return NaN;
}

function toNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

/**
 * One list into slots. Items are objects with a start and a price, or bare
 * numbers (Nord Pool's `today`), which are spread evenly over the day that
 * starts at `dayStart`. A slot without an end runs to the next one's start, the
 * last one as long as the others.
 */
export function parsePriceList(list: unknown, dayStart: number, keys: PriceKeys = {}): PriceSlot[] {
  if (!Array.isArray(list) || list.length === 0) return [];
  const raw: { start: number; end: number; price: number }[] = [];
  if (list.every((v) => typeof v === "number" || v === null)) {
    const step = DAY_MS / list.length;
    list.forEach((v, i) => {
      if (typeof v === "number" && Number.isFinite(v)) raw.push({ start: dayStart + i * step, end: dayStart + (i + 1) * step, price: v });
    });
    return raw;
  }
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const start = toTime(pick(o, keys.startKey, START_KEYS));
    const price = toNumber(pick(o, keys.priceKey, PRICE_KEYS) ?? guessPrice(o));
    if (!Number.isFinite(start) || !Number.isFinite(price)) continue;
    raw.push({ start, end: toTime(pick(o, undefined, END_KEYS)), price });
  }
  raw.sort((a, b) => a.start - b.start);
  const steps = raw.slice(1).map((s, i) => s.start - raw[i].start).filter((d) => d > 0);
  const step = steps.length ? Math.min(...steps) : HOUR_MS;
  return raw.map((s, i) => ({
    start: s.start,
    end: Number.isFinite(s.end) && s.end > s.start ? s.end : (raw[i + 1]?.start ?? s.start + step),
    price: s.price,
  }));
}

/** Slots in start order, one per start; a later list wins over an earlier one. */
export function mergeSlots(...lists: PriceSlot[][]): PriceSlot[] {
  const byStart = new Map<number, PriceSlot>();
  for (const list of lists) for (const s of list) byStart.set(s.start, s);
  return [...byStart.values()].sort((a, b) => a.start - b.start);
}

function localMidnight(t: number, addDays = 0): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + addDays);
  return d.getTime();
}

/** A price sensor's attributes into slots: today's list and tomorrow's. */
export function slotsFromAttributes(
  attrs: Record<string, unknown> | undefined,
  now: number,
  opts: PriceKeys & { todayAttribute?: string; tomorrowAttribute?: string } = {},
): PriceSlot[] {
  if (!attrs) return [];
  const first = (names: string[], own?: string): unknown => {
    for (const n of own ? [own, ...names] : names) {
      const v = attrs[n];
      if (Array.isArray(v) && v.length) return v;
    }
    return undefined;
  };
  const today = parsePriceList(first(TODAY_ATTRIBUTES, opts.todayAttribute), localMidnight(now), opts);
  const tomorrow = parsePriceList(first(TOMORROW_ATTRIBUTES, opts.tomorrowAttribute), localMidnight(now, 1), opts);
  return mergeSlots(today, tomorrow);
}

/**
 * A service response into slots (`tibber.get_prices`, `nordpool.get_prices_for_date`
 * and the like): the first list that reads as prices, wherever it is nested.
 */
export function slotsFromResponse(response: unknown, now: number, keys: PriceKeys = {}): PriceSlot[] {
  const seen = new Set<unknown>();
  const walk = (v: unknown, depth: number): PriceSlot[] => {
    if (!v || typeof v !== "object" || depth > 6 || seen.has(v)) return [];
    seen.add(v);
    if (Array.isArray(v)) {
      const slots = parsePriceList(v, localMidnight(now), keys);
      if (slots.length) return slots;
      return [];
    }
    for (const child of Object.values(v as Record<string, unknown>)) {
      const slots = walk(child, depth + 1);
      if (slots.length) return slots;
    }
    return [];
  };
  return walk(response, 0);
}

/** 15-minute prices into hours: the mean of each hour's slots. */
export function toHourly(slots: PriceSlot[]): PriceSlot[] {
  const byHour = new Map<number, number[]>();
  for (const s of slots) {
    const d = new Date(s.start);
    d.setMinutes(0, 0, 0);
    const key = d.getTime();
    const list = byHour.get(key) ?? [];
    list.push(s.price);
    byHour.set(key, list);
  }
  return [...byHour.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([start, prices]) => ({ start, end: start + HOUR_MS, price: prices.reduce((a, b) => a + b, 0) / prices.length }));
}

/** Whether the slots are finer than an hour. */
export function isSubHourly(slots: PriceSlot[]): boolean {
  return slots.some((s) => s.end - s.start < HOUR_MS - 1000);
}

export type PriceView = "today" | "tomorrow" | "next_24h";

/** The slots a view shows: a calendar day, or the 24 hours from the current hour. */
export function viewSlots(slots: PriceSlot[], view: PriceView, now: number): PriceSlot[] {
  let from: number;
  let to: number;
  if (view === "next_24h") {
    const d = new Date(now);
    d.setMinutes(0, 0, 0);
    from = d.getTime();
    to = from + DAY_MS;
  } else {
    from = localMidnight(now, view === "tomorrow" ? 1 : 0);
    to = localMidnight(now, view === "tomorrow" ? 2 : 1);
  }
  return slots.filter((s) => s.start >= from && s.start < to);
}

/** The slot running at `now`. */
export function slotAt(slots: PriceSlot[], now: number): number {
  return slots.findIndex((s) => s.start <= now && now < s.end);
}

export function averagePrice(slots: PriceSlot[]): number | undefined {
  if (!slots.length) return undefined;
  return slots.reduce((a, s) => a + s.price, 0) / slots.length;
}

export interface LevelRule {
  mode: "relative" | "fixed";
  /** relative: how far from the average, in percent, before a price is cheap or expensive. */
  percent?: number;
  /** fixed: at or below this, cheap. */
  cheapBelow?: number;
  /** fixed: at or above this, expensive. */
  expensiveAbove?: number;
}

export const DEFAULT_LEVEL_PERCENT = 10;

/** Cheap, average or expensive; below zero always negative (you get paid). */
export function levelOf(price: number, average: number | undefined, rule: LevelRule): PriceLevel {
  if (price < 0) return "negative";
  if (rule.mode === "fixed") {
    if (rule.cheapBelow !== undefined && price <= rule.cheapBelow) return "cheap";
    if (rule.expensiveAbove !== undefined && price >= rule.expensiveAbove) return "expensive";
    return "average";
  }
  if (average === undefined) return "average";
  const band = Math.abs(average) * ((rule.percent ?? DEFAULT_LEVEL_PERCENT) / 100);
  if (price <= average - band) return "cheap";
  if (price >= average + band) return "expensive";
  return "average";
}

export interface PriceWindow {
  start: number;
  end: number;
  average: number;
  /** Index of the first slot within the list searched. */
  index: number;
  count: number;
}

/**
 * The cheapest (or dearest) run of `hours` in a row among the slots that have
 * not ended by `from`. Undefined when fewer remain.
 */
export function bestWindow(slots: PriceSlot[], hours: number, from: number, kind: "cheapest" | "dearest" = "cheapest"): PriceWindow | undefined {
  if (!(hours > 0) || !slots.length) return undefined;
  const firstOpen = slots.findIndex((s) => s.end > from);
  if (firstOpen < 0) return undefined;
  const step = slots[0].end - slots[0].start || HOUR_MS;
  const count = Math.max(1, Math.round((hours * HOUR_MS) / step));
  let best: PriceWindow | undefined;
  for (let i = firstOpen; i + count <= slots.length; i++) {
    const run = slots.slice(i, i + count);
    // A gap in the data breaks the run: it would not be `hours` in a row.
    if (run[run.length - 1].end - run[0].start > count * step + 1000) continue;
    const avg = run.reduce((a, s) => a + s.price, 0) / count;
    if (!best || (kind === "cheapest" ? avg < best.average : avg > best.average)) {
      best = { start: run[0].start, end: run[run.length - 1].end, average: avg, index: i, count };
    }
  }
  return best;
}

/** From `index` on, until when the price stays at the same level. */
export function levelRunEnd(slots: PriceSlot[], levels: PriceLevel[], index: number): number | undefined {
  if (index < 0 || index >= slots.length) return undefined;
  let i = index;
  while (i + 1 < slots.length && levels[i + 1] === levels[index] && slots[i + 1].start === slots[i].end) i++;
  return i + 1 < slots.length ? slots[i].end : undefined;
}

/**
 * How to show the sensor's prices: €/kWh as cents, everything else as given.
 * `factor` multiplies the raw price, `unit` is the short label after the number.
 */
export function displayUnit(
  sensorUnit: string | undefined,
  override?: { factor?: number; unit?: string },
  slots?: PriceSlot[],
): { factor: number; unit: string } {
  const u = (sensorUnit ?? "").trim();
  const perKwh = u.replace(/\s*\/\s*kwh$/i, "");
  let auto = /^(eur|€)$/i.test(perKwh) ? { factor: 100, unit: "ct" } : { factor: 1, unit: perKwh || u };
  // A service's response carries no unit: read it from the size of the
  // prices — under 5 a price per kWh (Tibber), over 20 one per MWh (Nord Pool).
  if (!u && slots?.length) {
    const top = Math.max(...slots.map((s) => Math.abs(s.price)));
    if (top <= 5) auto = { factor: 100, unit: "ct" };
    else if (top >= 20) auto = { factor: 0.1, unit: "ct" };
  }
  return { factor: override?.factor ?? auto.factor, unit: override?.unit ?? auto.unit };
}

/** Enough digits that a price in cents reads 19.8 and one in euros 0.198. */
export function defaultDecimals(slots: PriceSlot[], factor: number): number {
  const avg = averagePrice(slots);
  if (avg === undefined) return 1;
  return Math.abs(avg * factor) < 5 ? 3 : 1;
}
