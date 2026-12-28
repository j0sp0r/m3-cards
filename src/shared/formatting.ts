// Shared locale-aware number formatting, used by every card that displays a
// numeric value (power, energy, percentages, totals). Centralizes the
// `new Intl.NumberFormat(language, options)` call that was previously
// reimplemented ad-hoc per card.
// Constructing an Intl formatter is markedly more expensive than formatting
// with one, and list cards build a formatter per value per render. Keyed by
// language plus the options object, so the handful of shapes this suite uses
// are each built once for the life of the page.
const numberFormatters = new Map<string, Intl.NumberFormat>();

// The profile's "Number format" (hass.locale.number_format): decimal comma or
// point regardless of the language, the browser's own setting, or no
// grouping. One user per page, so the cards set it once from their `hass`
// (templated-card.ts) and every formatter follows it.
let profileNumberFormat: string | undefined;

/** From the card base on every `hass`; cheap when nothing changed. */
export function setProfileNumberFormat(format: string | undefined): void {
  if (format === profileNumberFormat) return;
  profileNumberFormat = format;
  numberFormatters.clear();
  separators.clear();
}

// The profile's "Time format" (hass.locale.time_format): "12", "24", or the
// language's own ("language" / "system"). Set beside the number format, so a
// clock any card prints follows it without each card passing it along.
let profileHourCycle: Intl.DateTimeFormatOptions["hourCycle"];

export function setProfileTimeFormat(format: string | undefined): void {
  profileHourCycle = format === "12" ? "h12" : format === "24" ? "h23" : undefined;
}

/** The profile's 12/24-hour choice as an `hour12` option (undefined: the language decides). */
export function profileHour12(): boolean | undefined {
  return profileHourCycle === "h12" ? true : profileHourCycle === "h23" ? false : undefined;
}

/** The locale and options the profile's number format turns a language into. */
function profileLocale(language: string, options?: Intl.NumberFormatOptions): [string | undefined, Intl.NumberFormatOptions | undefined] {
  switch (profileNumberFormat) {
    case "comma_decimal":
      return ["en-US", options];
    case "decimal_comma":
      return ["de", options];
    case "space_comma":
      return ["fr", options];
    case "system":
      return [undefined, options];
    case "none":
      return [language, { ...options, useGrouping: false }];
    default:
      return [language, options];
  }
}

// Returns a cached formatter, or undefined for a locale/options combination
// Intl rejects. Exposed so callers that need formatToParts (currency symbol
// splitting) share the same cache instead of building their own.
export function getNumberFormat(
  language: string,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat | undefined {
  const key = language + "|" + (options ? JSON.stringify(options) : "");
  const cached = numberFormatters.get(key);
  if (cached) return cached;
  try {
    const [locale, opts] = profileLocale(language, options);
    const fmt = new Intl.NumberFormat(locale, opts);
    numberFormatters.set(key, fmt);
    return fmt;
  } catch {
    // An unusable locale tag from hass.locale would otherwise throw mid
    // render. Two of the nine per-card copies guarded this, seven did not;
    // consolidating keeps the safer behaviour for all of them.
    return undefined;
  }
}

export function formatNumber(
  language: string,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  const fmt = getNumberFormat(language, options);
  const format = (v: number) => (fmt ? fmt.format(v) : v.toFixed(options?.maximumFractionDigits ?? 0));
  // A small negative that rounds to zero (-0.3 at no decimals) keeps its sign
  // in Intl and toFixed alike — "-0°" next to "0°". Zero has no sign.
  if ((value < 0 || Object.is(value, -0)) && format(-value) === format(0)) return format(0);
  return format(value);
}

// Locale's decimal separator (e.g. "," for de, "." for en) — used by the
// counter-card's digit-roll to pick the correct separator glyph.
const separators = new Map<string, string>();

export function decimalSeparator(language: string): string {
  const cached = separators.get(language);
  if (cached !== undefined) return cached;
  const parts = getNumberFormat(language)?.formatToParts(1.1) ?? [];
  const sep = parts.find((p) => p.type === "decimal")?.value ?? ".";
  separators.set(language, sep);
  return sep;
}

/**
 * A number as typed. Comma or point, whichever the reader is used to: a single
 * one is the decimal sign unless it stands where their language groups
 * thousands ("1.250" in German), and with both the last one is. Undefined for
 * anything that is not a number as a whole — "1.250,5" was once read as 1.25
 * and written to a meter.
 */
export function parseDecimal(language: string, text: string): number | undefined {
  let s = text.trim().replace(/[\s\u00a0\u202f'’]/g, "");
  const comma = s.lastIndexOf(",");
  const point = s.lastIndexOf(".");
  if (comma >= 0 && point >= 0) {
    const [group, decimal] = comma > point ? [".", ","] : [",", "."];
    s = s.split(group).join("").replace(decimal, ".");
  } else if (comma >= 0 || point >= 0) {
    const sign = comma >= 0 ? "," : ".";
    const grouped = new RegExp(`^[+-]?\\d{1,3}(\\${sign}\\d{3})+$`).test(s);
    const once = s.indexOf(sign) === s.lastIndexOf(sign);
    s = grouped && (!once || decimalSeparator(language) !== sign) ? s.split(sign).join("") : s.replace(sign, ".");
  }
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : undefined;
}

// Coarse "how long ago" used by the occupancy card's status line: minutes up
// to an hour, then hours up to a day, then days. Deliberately one unit and no
// decimals — "seit 2 Std." is what a glance needs, "seit 2 Std. 14 Min." is
// not. The caller supplies the localized units: a "{n} min" string, or a
// function of the count for units that need a singular ("1 minute").
type SinceUnit = string | ((n: number) => string);
export function formatSince(
  fromIso: string | undefined,
  units: { minutes: SinceUnit; hours: SinceUnit; days: SinceUnit },
  now = Date.now(),
): string | undefined {
  if (!fromIso) return undefined;
  const then = Date.parse(fromIso);
  if (isNaN(then)) return undefined;
  const fill = (unit: SinceUnit, n: number) => (typeof unit === "function" ? unit(n) : unit.replace("{n}", String(n)));
  const minutes = Math.max(0, Math.floor((now - then) / 60000));
  if (minutes < 60) return fill(units.minutes, minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return fill(units.hours, hours);
  return fill(units.days, Math.floor(hours / 24));
}

/**
 * A timestamp as short as it can be without being ambiguous.
 *
 * Home Assistant's own `formatEntityState` gives a timestamp sensor its full
 * date — "13. September 2026 um 17:55" — which is correct and useless inside a
 * chip that says when a print finishes, twenty minutes from now. So the date is
 * dropped when it is today's, kept in short form when it is not, and a job
 * running past midnight still says which day it lands on.
 */
export function formatClock(
  iso: string | undefined,
  language: string,
  now = Date.now(),
  hourCycle: Intl.DateTimeFormatOptions["hourCycle"] = profileHourCycle,
): string | undefined {
  if (!iso) return undefined;
  const when = Date.parse(iso);
  if (isNaN(when)) return undefined;
  const date = new Date(when);
  const today = new Date(now);
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  const time = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit", hourCycle }).format(
    date,
  );
  if (sameDay) return time;
  const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" }).format(date);
  return `${day}, ${time}`;
}

/**
 * A duration sensor as a person would say it.
 *
 * Printers report "time remaining" in whatever unit the firmware thinks in —
 * Bambu in hours, OctoPrint and Moonraker in seconds — so the raw state is as
 * likely to be `0.0166666666666667` as `60`. Home Assistant's own formatter
 * turns the first into "0h, 1 Min.", which is correct and reads like a
 * stopwatch; this drops the empty leading unit.
 *
 * Returns undefined for anything that is not a number, so a caller can fall
 * back to whatever the integration already formatted itself.
 */
export function formatDuration(
  raw: string | number | undefined,
  unit: string | undefined,
  strings: { hm: string; m: string },
): string | undefined {
  if (raw === undefined || raw === "") return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return undefined;

  const perUnit: Record<string, number> = { d: 1440, h: 60, hr: 60, min: 1, m: 1, s: 1 / 60, sec: 1 / 60 };
  const factor = perUnit[(unit ?? "min").toLowerCase().trim()];
  if (factor === undefined) return undefined;

  const total = Math.round(value * factor);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours > 0) {
    return strings.hm.replace("{h}", String(hours)).replace("{m}", String(minutes));
  }
  return strings.m.replace("{m}", String(minutes));
}

/**
 * A length of time in at most two units, the larger first: "12 Min.",
 * "3 Std. 5 Min.", "2 Tg. 4 Std." — what a timeline's "how long was it open"
 * needs. The units are Intl's own short forms, so every language Home
 * Assistant ships gets its words without a translation table here.
 */
export function formatSpan(ms: number, language: string): string {
  return formatSpanParts(ms, language).join(" ");
}

/** The same, one string per unit, so a layout can break between them and never inside one. */
export function formatSpanParts(
  ms: number,
  language: string,
  options?: { includeRemainingMinutes?: boolean; formatDays?: (days: number) => string },
): string[] {
  const unit = (n: number, u: "minute" | "hour" | "day") => {
    if (u === "day" && options?.formatDays) return options.formatDays(n);
    const fmt = getNumberFormat(language, { style: "unit", unit: u, unitDisplay: "short" });
    // A number never stands on another line than its unit.
    return (fmt ? fmt.format(n) : `${n} ${u[0]}`).replace(/ /g, "\u00a0");
  };
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return [unit(minutes, "minute")];
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? [unit(hours, "hour"), unit(minutes % 60, "minute")] : [unit(hours, "hour")];
  const days = Math.floor(hours / 24);
  const parts = [unit(days, "day")];
  if (hours % 24) parts.push(unit(hours % 24, "hour"));
  if (options?.includeRemainingMinutes && minutes % 60) parts.push(unit(minutes % 60, "minute"));
  return parts;
}

/**
 * A date as day and month in numbers ("9/11", "11/9", "9.11."), in the order
 * the profile asks for.
 *
 * Home Assistant keeps the order of a date's numbers as its own profile
 * setting, apart from the language: English with day-first dates is a common
 * choice outside the US. Formatting by language alone gave such a user
 * "11/9" for the 9th of November. "language" (or no setting) keeps the
 * language's own form; "system" asks the browser; DMY / MDY / YMD reorder the
 * language's numbers, keeping its separator ("/" in English, "." in German).
 */
export function formatDayMonth(date: Date, language: string, dateFormat?: string): string {
  const fmt = new Intl.DateTimeFormat(dateFormat === "system" ? undefined : language, {
    day: "numeric",
    month: "numeric",
  });
  if (dateFormat !== "DMY" && dateFormat !== "MDY" && dateFormat !== "YMD") return fmt.format(date);
  const parts = fmt.formatToParts(date);
  const day = parts.find((p) => p.type === "day")?.value ?? String(date.getDate());
  const month = parts.find((p) => p.type === "month")?.value ?? String(date.getMonth() + 1);
  const inner = parts.find((p, i) => p.type === "literal" && i > 0 && i < parts.length - 1);
  const sep = inner?.value ?? "/";
  const last = parts[parts.length - 1];
  const trailing = last?.type === "literal" ? last.value : "";
  return dateFormat === "DMY" ? `${day}${sep}${month}${trailing}` : `${month}${sep}${day}${trailing}`;
}

/** "today 06:55", "tomorrow 06:00", "Thu 18:00", and with its date from a week on. */
export function formatWhen(ms: number, now: number, language: string): string {
  const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(ms) - midnight(now)) / 86_400_000);
  const day =
    Math.abs(days) < 2
      ? new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(days, "day")
      : new Intl.DateTimeFormat(language, { weekday: "short", ...(Math.abs(days) > 6 ? { day: "numeric", month: "short" } : {}) }).format(ms).replace(/\.$/, "");
  return `${day} ${formatClock(new Date(ms).toISOString(), language, ms) ?? ""}`;
}
