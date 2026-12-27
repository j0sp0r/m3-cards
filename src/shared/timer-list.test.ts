import { describe, expect, it } from "vitest";
import {
  fetchTimers,
  formatCountdown,
  nextFinish,
  timerProgress,
  timerRemaining,
  visibleTimers,
  TIMER_FINISHED_SHOWN_MS,
  type ListTimer,
  timeButtonLabel,
  timeButtons,
} from "./timer-list";
import type { HomeAssistant } from "../types";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function timer(over: Partial<ListTimer>): ListTimer {
  return {
    timer_id: "t",
    name: null,
    status: "active",
    created_duration: 600,
    total_duration: 600,
    created_at: iso(NOW - 300_000),
    finishes_at: iso(NOW + 300_000),
    paused_remaining: null,
    ended_at: null,
    remaining: 300,
    ...over,
  };
}

describe("timerRemaining", () => {
  it("counts a running timer down from its finish time, not the snapshot", () => {
    expect(timerRemaining(timer({ remaining: 999 }), NOW + 60_000)).toBe(240);
  });

  it("holds a paused timer at what it had left", () => {
    expect(timerRemaining(timer({ status: "paused", finishes_at: null, paused_remaining: 90 }), NOW + 60_000)).toBe(90);
  });

  it("is zero once finished or cancelled, and never below zero", () => {
    expect(timerRemaining(timer({ status: "finished" }), NOW)).toBe(0);
    expect(timerRemaining(timer({ status: "cancelled" }), NOW)).toBe(0);
    expect(timerRemaining(timer({}), NOW + 600_000)).toBe(0);
  });
});

describe("timerProgress", () => {
  it("measures against the most time it has had, so added time moves the bar back", () => {
    expect(timerProgress(timer({}), NOW)).toBeCloseTo(0.5);
    expect(timerProgress(timer({ total_duration: 1200 }), NOW)).toBeCloseTo(0.75);
  });

  it("is full when finished and empty without a duration", () => {
    expect(timerProgress(timer({ status: "finished" }), NOW)).toBe(1);
    expect(timerProgress(timer({ total_duration: 0, created_duration: 0 }), NOW)).toBe(0);
  });
});

describe("visibleTimers", () => {
  const finished = timer({ timer_id: "f", status: "finished", finishes_at: null, ended_at: iso(NOW - 60_000) });
  const old = timer({ timer_id: "o", status: "finished", finishes_at: null, ended_at: iso(NOW - TIMER_FINISHED_SHOWN_MS - 1) });
  const cancelled = timer({ timer_id: "c", status: "cancelled", finishes_at: null });
  const soon = timer({ timer_id: "s", finishes_at: iso(NOW + 30_000) });
  const late = timer({ timer_id: "l", finishes_at: iso(NOW + 900_000) });
  const paused = timer({ timer_id: "p", status: "paused", finishes_at: null, paused_remaining: 10 });

  it("orders finished, running (soonest first), paused, and drops cancelled and long-finished", () => {
    const ids = visibleTimers([paused, late, cancelled, old, soon, finished], NOW).map((t) => t.timer_id);
    expect(ids).toEqual(["f", "s", "l", "p"]);
  });

  it("leaves finished timers out on request", () => {
    expect(visibleTimers([finished, soon], NOW, false).map((t) => t.timer_id)).toEqual(["s"]);
  });
});

describe("formatCountdown", () => {
  it("reads like a clock, rounding the part second up", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(4.2)).toBe("0:05");
    expect(formatCountdown(245)).toBe("4:05");
    expect(formatCountdown(3729)).toBe("1:02:09");
  });
});

describe("nextFinish", () => {
  it("is the soonest running timer's end", () => {
    const a = timer({ finishes_at: iso(NOW + 5000) });
    const b = timer({ finishes_at: iso(NOW + 2000) });
    const p = timer({ status: "paused", finishes_at: null });
    expect(nextFinish([a, b, p], NOW)).toBe(NOW + 2000);
    expect(nextFinish([p], NOW)).toBeUndefined();
  });
});

describe("fetchTimers", () => {
  it("asks for the response over the websocket and reads the entity's list", async () => {
    let sent: Record<string, unknown> | undefined;
    const hass = {
      callWS: async (msg: Record<string, unknown>) => {
        sent = msg;
        return { response: { "timer_list.kitchen": { timers: [timer({ timer_id: "a" }), { bogus: true }] } } };
      },
    } as unknown as HomeAssistant;
    const timers = await fetchTimers(hass, "timer_list.kitchen");
    expect(sent).toMatchObject({ type: "call_service", domain: "timer_list", service: "get_timers", return_response: true });
    expect(timers.map((t) => t.timer_id)).toEqual(["a"]);
  });
});

describe("time buttons (#230)", () => {
  it("takes numbers other than zero, each once, and falls back without a list", () => {
    expect(timeButtons(undefined, [1])).toEqual([1]);
    expect(timeButtons([], [1])).toEqual([]);
    expect(timeButtons(["-5", 1, 1, 0, "x", 0.5], [1])).toEqual([-5, 1, 0.5]);
  });

  it("writes them like the language's +1 min", () => {
    expect(timeButtonLabel("+1 min", 1, "en")).toBe("+1 min");
    expect(timeButtonLabel("+1 Min.", -5, "de")).toBe("\u22125 Min.");
  });
});
