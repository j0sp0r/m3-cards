import { formatDayMonth, profileHour12 } from "./formatting";
import type { TodoItem } from "./ha-todo";

// When a to-do item is due: Home Assistant sends "2026-12-28" for a day and an
// ISO date-time for a moment.

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface Due {
  /** A day-only date is due at the end of that day, in the reader's time zone. */
  at: Date;
  allDay: boolean;
}

export function parseDue(due: string | undefined): Due | undefined {
  if (!due) return undefined;
  const day = DAY_ONLY.exec(due);
  // `new Date("2026-12-28")` is midnight UTC: the day before, west of Greenwich.
  const at = day ? new Date(+day[1], +day[2] - 1, +day[3], 23, 59, 59, 999) : new Date(due);
  return Number.isNaN(at.getTime()) ? undefined : { at, allDay: !!day };
}

/** Earliest first; items without a date keep the list's order behind them. */
export function sortByDue(items: readonly TodoItem[]): TodoItem[] {
  const at = (i: TodoItem) => parseDue(i.due)?.at.getTime() ?? Infinity;
  return items
    .map((item, index) => ({ item, index, at: at(item) }))
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at - b.at))
    .map((e) => e.item);
}

const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

/** "today", "tomorrow, 18:00", "28.12.", and with another year the year as well. */
export function dueLabel(due: Due, now: Date, language: string, dateFormat?: string): string {
  const days = dayNumber(due.at) - dayNumber(now);
  let text: string;
  if (Math.abs(days) <= 1) text = new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(days, "day");
  else if (due.at.getFullYear() === now.getFullYear() || Math.abs(days) < 180) text = formatDayMonth(due.at, language, dateFormat);
  else text = new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year: "numeric" }).format(due.at);
  if (due.allDay) return text;
  const time = new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit", hour12: profileHour12() }).format(due.at);
  return `${text}, ${time}`;
}
