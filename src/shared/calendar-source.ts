// Per-calendar rules of the calendar card (#108, #109): which of a calendar's
// events it shows, how long today's all-day events stay, and the marker set in
// front of each title. Pure, so the card and the tests share it.

import type { CalendarEvent } from "./ha-calendar";

/** A list as written: one string, comma-separated, or a YAML list. */
function terms(value: string | string[] | undefined): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return list.map((t) => t.trim().toLowerCase()).filter(Boolean);
}

/**
 * Whether an event passes a calendar's title filter. `include` keeps only the
 * events whose title contains one of its terms; `exclude` drops those that
 * contain one. Both case-insensitive, both plain text, not patterns.
 */
export function titlePasses(summary: string, include?: string | string[], exclude?: string | string[]): boolean {
  const title = summary.toLowerCase();
  const inc = terms(include);
  if (inc.length && !inc.some((t) => title.includes(t))) return false;
  return !terms(exclude).some((t) => title.includes(t));
}

/** "15:00" or "15:00:00" as minutes after midnight; undefined when unreadable. */
export function clockMinutes(value: string | undefined): number | undefined {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec((value ?? "").trim());
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : undefined;
}

/**
 * Whether an all-day event is over for today: on today's date, after the
 * calendar's `all_day_until` time. A timed event, another day or no time set
 * never is.
 */
export function allDayOver(event: CalendarEvent, day: Date, now: Date, until: string | undefined): boolean {
  if (!event.allDay) return false;
  const cut = clockMinutes(until);
  if (cut === undefined) return false;
  const sameDay = day.getFullYear() === now.getFullYear() && day.getMonth() === now.getMonth() && day.getDate() === now.getDate();
  return sameDay && now.getHours() * 60 + now.getMinutes() >= cut;
}

export type CalendarLabel =
  | { kind: "icon"; icon: string }
  | { kind: "picture"; url: string; alt: string }
  | { kind: "text"; text: string };

/**
 * The marker in front of an event's title. An `mdi:` name is an icon; an
 * entity id with a picture (a person, typically) is that picture, and the
 * entity's name's initial when it has none; anything else is shown as written,
 * an emoji or a short tag.
 */
export function resolveLabel(
  label: string | undefined,
  states: Record<string, { attributes?: Record<string, unknown> } | undefined> | undefined,
): CalendarLabel | undefined {
  const value = (label ?? "").trim();
  if (!value) return undefined;
  if (/^[a-z]+:[a-z0-9-]+$/i.test(value) && !value.includes(".")) return { kind: "icon", icon: value };
  if (/^[a-z_]+\.[a-z0-9_]+$/.test(value)) {
    const attrs = states?.[value]?.attributes;
    const name = (attrs?.friendly_name as string | undefined) ?? value.split(".")[1];
    const picture = attrs?.entity_picture as string | undefined;
    if (picture) return { kind: "picture", url: picture, alt: name };
    return { kind: "text", text: name.charAt(0).toUpperCase() };
  }
  return { kind: "text", text: value };
}
