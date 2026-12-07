/**
 * Days from today until a waste sensor's next collection.
 *
 * Integrations disagree on what the state is. Most count days ("3"), but
 * others — the Belgian Recycle! app among them — hand over the date itself
 * ("2026-11-26", or a full timestamp). `parseFloat` reads the year of such a
 * date as a day count, which is how "in 2026 days" happened. A date is
 * therefore recognised first, by its shape, and counted in calendar days in
 * the browser's time zone; anything else falls back to the number.
 */
export function wasteDaysFromState(state: string | undefined, now: Date = new Date()): number | undefined {
  if (!state) return undefined;
  let s = state.trim();
  // A word before the date — Afvalbeheer's "Vandaag, 07-12-2026" or
  // "Donderdag, 10-12-2026". Left on, the browser's own parser read the
  // day-first date in US order and put the collection months in the past.
  const prefixed = /^[^\d,]+,\s*(\d.*)$/.exec(s);
  if (prefixed) s = prefixed[1];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = (y: number, m: number, d: number): number | undefined => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
    const at = new Date(y, m - 1, d);
    return Math.round((at.getTime() - today.getTime()) / 86400_000);
  };
  // A plain count first: "3", "3.0", "3,0".
  if (/^-?\d+(?:[.,]\d+)?$/.test(s) && !/^\d{4}$/.test(s)) return Math.round(Number(s.replace(",", ".")));
  // Year first: 2026-11-26, 2026/11/26, 2026.11.26, 2026-11-6 — or a timestamp.
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T ])/.exec(s);
  if (ymd) {
    // A timestamp carries its own zone: the local calendar day it falls on.
    // A bare date is already a calendar day.
    if (s.length > 10 && /[T ]\d/.test(s) && !isNaN(Date.parse(s))) {
      const at = new Date(Date.parse(s));
      return days(at.getFullYear(), at.getMonth() + 1, at.getDate());
    }
    return days(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  }
  // Day first, as most of Europe writes it: 26.11.2026, 26-11-2026, 26/11/2026.
  // With a slash and a middle part above 12 it can only be the US order.
  const dmy = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})(?:$|[T ,])/.exec(s);
  if (dmy) {
    const a = Number(dmy[1]);
    const b = Number(dmy[3]);
    const usOrder = dmy[2] === "/" && b > 12 && a <= 12;
    return usOrder ? days(Number(dmy[4]), a, b) : days(Number(dmy[4]), b, a);
  }
  // A written date with a four-digit year ("Fri Nov 27 2026", "27 November
  // 2026"): whatever the browser understands. A bare year is never a count.
  if (/\d{4}/.test(s) && /[a-z]/i.test(s) && !isNaN(Date.parse(s))) {
    const at = new Date(Date.parse(s));
    return days(at.getFullYear(), at.getMonth() + 1, at.getDate());
  }
  return undefined;
}

/**
 * Days until the collection, from the integration's own count where it gives
 * one (Afvalbeheer's `Days_until`, the `days`/`days_until` of others), else
 * from the state. The count also covers states that carry no date at all,
 * such as a bare weekday.
 */
export function wasteDays(
  state: string | undefined,
  attributes: Record<string, unknown> | undefined,
  now: Date = new Date(),
): number | undefined {
  for (const key of ["Days_until", "days_until", "daysTo", "days"]) {
    const v = attributes?.[key];
    const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN;
    if (Number.isFinite(n)) return n;
  }
  return wasteDaysFromState(state, now);
}

/**
 * The entity's own name without its device's: since HA's entity naming, a
 * friendly name is "<device> <entity>", and for a collection schedule the
 * device is often the street address.
 */
export function withoutDeviceName(name: string, deviceName: string | undefined | null): string {
  if (!deviceName) return name;
  const d = deviceName.trim();
  if (!d || name.length <= d.length || !name.toLowerCase().startsWith(d.toLowerCase())) return name;
  const rest = name.slice(d.length).replace(/^[\s\-–:·,]+/, "");
  return rest || name;
}
