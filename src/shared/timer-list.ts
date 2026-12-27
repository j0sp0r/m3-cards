import type { HomeAssistant } from "../types";

// A `timer_list` entity (Home Assistant 2026.12) holds several timers — a
// voice satellite's "ten minutes for the pasta" — but its state is only the
// number of active ones, with no attributes. The timers themselves come from
// the `timer_list.get_timers` response, over the websocket's `call_service`
// with `return_response`, as the todo lists' items do (hass.callService drops
// the response).
//
// `remaining` in that response is a snapshot taken when it was sent, so the
// countdown is worked out here from `finishes_at`, not read.

export type TimerStatus = "active" | "paused" | "finished" | "cancelled";

export interface ListTimer {
  timer_id: string;
  name: string | null;
  status: TimerStatus;
  /** The duration it was started with, in seconds; adding time leaves it. */
  created_duration: number;
  /** The most time it has had left, in seconds; never falls. */
  total_duration: number;
  created_at: string;
  /** While active only. */
  finishes_at: string | null;
  /** While paused only, in seconds. */
  paused_remaining: number | null;
  /** Once finished or cancelled. */
  ended_at: string | null;
  remaining: number;
}

/** How long a finished timer stays on the card, as on Home Assistant's own. */
export const TIMER_FINISHED_SHOWN_MS = 5 * 60_000;

export async function fetchTimers(hass: HomeAssistant, entityId: string): Promise<ListTimer[]> {
  const result = await hass.callWS<{ response?: Record<string, { timers?: ListTimer[] }> }>({
    type: "call_service",
    domain: "timer_list",
    service: "get_timers",
    service_data: {},
    target: { entity_id: entityId },
    return_response: true,
  });
  const timers = result?.response?.[entityId]?.timers;
  return Array.isArray(timers) ? timers.filter((t) => t && typeof t.timer_id === "string") : [];
}

function time(iso: string | null | undefined): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : undefined;
}

/** Seconds left at `now`: counted down from the finish time while active. */
export function timerRemaining(timer: ListTimer, now: number): number {
  if (timer.status === "finished" || timer.status === "cancelled") return 0;
  if (timer.status === "paused") return Math.max(0, timer.paused_remaining ?? timer.remaining ?? 0);
  const end = time(timer.finishes_at);
  if (end === undefined) return Math.max(0, timer.remaining ?? 0);
  return Math.max(0, (end - now) / 1000);
}

/** How far it has run, 0 to 1, against the most time it has had. */
export function timerProgress(timer: ListTimer, now: number): number {
  if (timer.status === "finished") return 1;
  const total = timer.total_duration || timer.created_duration;
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, 1 - timerRemaining(timer, now) / total));
}

/**
 * The timers worth showing, in the order Home Assistant's own card uses:
 * finished first (they want attention), then running, then paused, each
 * soonest-to-finish first. A cancelled timer is gone; a finished one stays
 * a few minutes, unless `showFinished` is off.
 */
export function visibleTimers(timers: ListTimer[], now: number, showFinished = true): ListTimer[] {
  const rank: Record<TimerStatus, number> = { finished: 0, active: 1, paused: 2, cancelled: 3 };
  return timers
    .filter((t) => {
      if (t.status === "cancelled") return false;
      if (t.status !== "finished") return true;
      if (!showFinished) return false;
      const ended = time(t.ended_at);
      return ended === undefined || now - ended < TIMER_FINISHED_SHOWN_MS;
    })
    .sort((a, b) => rank[a.status] - rank[b.status] || timerRemaining(a, now) - timerRemaining(b, now));
}

/** A countdown as a clock reads: "4:05", "1:02:09". */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** The next moment the list changes without telling us: a running timer reaching zero. */
export function nextFinish(timers: ListTimer[], now: number): number | undefined {
  const ends = timers
    .filter((t) => t.status === "active")
    .map((t) => time(t.finishes_at))
    .filter((t): t is number => t !== undefined && t > now);
  return ends.length ? Math.min(...ends) : undefined;
}

/** `time_buttons` as minutes: numbers other than zero, each once (#230). */
export function timeButtons(raw: unknown, fallback: readonly number[]): number[] {
  if (!Array.isArray(raw)) return [...fallback];
  return [...new Set(raw.map(Number).filter((m) => Number.isFinite(m) && Math.round(m * 60) !== 0))];
}

/** A time button's text from the "+1 min" of the language: "+5 min", "−5 min". */
export function timeButtonLabel(pattern: string, minutes: number, language: string): string {
  const n = Math.abs(minutes).toLocaleString(language, { maximumFractionDigits: 2 });
  return pattern.replace("+1", `${minutes < 0 ? "\u2212" : "+"}${n}`);
}
