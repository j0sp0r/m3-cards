import { localize, type TranslationKey } from "../localize";
import { formatClock, formatWhen, getNumberFormat } from "./formatting";
import { alertLive, type WeatherAlert } from "./weather-alerts";

// A warning's time in words, and as cells of equal length.

const MINUTE = 60_000;
const DAY = 86_400_000;
const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
const dayOff = (t: number, now: number): number => Math.round((midnight(t) - midnight(now)) / DAY);

const say = (key: TranslationKey, language: string, vars: Record<string, string>): string => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, language));
export const clock = (t: number, language: string): string => formatClock(new Date(t).toISOString(), language, t) ?? "";
/** "19:00" for today, else with the day. */
export const at = (t: number, now: number, language: string): string => (dayOff(t, now) ? formatWhen(t, now, language) : clock(t, language));
export const dayName = (t: number, now: number, language: string): string =>
  dayOff(t, now) === 0 ? say("schedule_today", language, {}) : new Intl.DateTimeFormat(language, { weekday: "short" }).format(t).replace(/\.$/, "");

/** 40 minutes, 1:40 hours, 14 hours, 3 days. */
function measure(ms: number): { n: number; unit: "minute" | "hour" | "day" } | { hm: string } {
  const min = Math.max(1, Math.ceil(ms / MINUTE));
  if (min < 60) return { n: min, unit: "minute" };
  if (min < 720) return { hm: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}` };
  return min < 2880 ? { n: Math.round(min / 60), unit: "hour" } : { n: Math.round(min / 1440), unit: "day" };
}

/** "1:40 h left", "in 4:40 h", "Open-ended". */
export function alertLeft(w: WeatherAlert, now: number, language: string): string {
  if (!alertLive(w, now)) {
    const m = measure((w.start ?? now) - now);
    if ("hm" in m) return say("alert_in", language, { t: say("alert_hours", language, { t: m.hm }) });
    return new Intl.RelativeTimeFormat(language, { style: m.unit === "day" ? "long" : "short" }).format(m.n, m.unit);
  }
  if (w.end === undefined) return say("alert_open_end", language, {});
  const m = measure(w.end - now);
  const t = "hm" in m ? say("alert_hours", language, { t: m.hm }) : (getNumberFormat(language, { style: "unit", unit: m.unit, unitDisplay: m.unit === "day" ? "long" : "short" })?.format(m.n) ?? String(m.n));
  return say("alert_left", language, { t });
}

/** "until 19:00", "22:00 to tomorrow 09:00". */
export function alertPeriod(w: WeatherAlert, now: number, language: string): string {
  const t = (x: number): string => at(x, now, language);
  if (alertLive(w, now)) return w.end !== undefined ? say("alert_until", language, { t: t(w.end) }) : w.start ? say("alert_since", language, { t: t(w.start) }) : "";
  if (w.end === undefined) return say("alert_from", language, { t: t(w.start!) });
  return alertSpan(w.start!, w.end, now, language);
}

export function alertSpan(a: number, b: number, now: number, language: string): string {
  return say("alert_span", language, { a: at(a, now, language), b: midnight(a) === midnight(b) ? clock(b, language) : at(b, now, language) });
}

export interface AlertCell {
  on: boolean;
  past: boolean;
  now: boolean;
  /** Pales out where the end is open. */
  fade: number;
}
export interface AlertCells {
  days: { at: number; cells: AlertCell[] }[];
  count: number;
  from: number;
  to?: number;
}

const STEPS = [15, 30, 60, 120, 180, 360, 720, 1440];

/** Cells rather than a bar: a bar with a line for "now" looks like a slider. */
export function alertCells(w: WeatherAlert, now: number): AlertCells {
  const start = w.start ?? now;
  const a = Math.min(start, now);
  const b = w.end ?? Math.max(now, start) + 6 * 3_600_000;
  const minutes = STEPS.find((s) => Math.ceil((b - a) / (s * MINUTE)) + 1 <= 24) ?? 1440;
  const step = minutes * MINUTE;
  const base = midnight(a);
  const first = base + Math.floor((a - base) / step) * step;
  const days = new Map<number, AlertCell[]>();
  let count = 0;
  let nowAt = -1;
  for (let t = first; t < b && count < 60; t += step) {
    const end = t + step;
    // A cell belongs to it when half of it does.
    const on = Math.min(end, b) - Math.max(t, start) >= Math.min(step / 2, (b - start) / 2);
    const here = t <= now && now < end;
    if (here) nowAt = count;
    const day = midnight(t);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push({ on, past: end <= now, now: here, fade: w.end === undefined ? Math.min(1, Math.max(0.15, 1 - (count - nowAt) * 0.16)) : 1 });
    count++;
  }
  return { days: [...days].map(([d, cells]) => ({ at: d, cells })), count, from: Math.max(first, w.start !== undefined && w.start < now ? w.start : first), to: w.end };
}
