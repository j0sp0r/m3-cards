import { formatClock, formatNumber, formatSpanParts } from "./formatting";
import { formatUkrainianDays } from "../translations/uk-duration";

export function formatDepartureDuration(minutes: number, language: string): string {
  const total = Number.isFinite(minutes) ? Math.max(0, Math.floor(minutes)) : 0;
  const formatDays = language.toLowerCase().split("-", 1)[0] === "uk"
    ? (days: number) => formatUkrainianDays(days, formatNumber(language, days))
    : undefined;
  return formatSpanParts(total * 60_000, language, { includeRemainingMinutes: true, formatDays }).join(" ");
}

export function formatDepartureClock(ms: number, language: string, now: number, preference?: string): string {
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return "";
  const hourCycle = preference === "12" ? "h12" : preference === "24" ? "h23" : undefined;
  return formatClock(date.toISOString(), language, now, hourCycle) ?? "";
}
