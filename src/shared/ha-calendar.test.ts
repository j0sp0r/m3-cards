import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistant } from "../types";
import { clearCalendarCache, daysSpanned, fetchCalendarEvents, localTimestamp, occursOn, parseCalendarDate, type CalendarEvent } from "./ha-calendar";

describe("fetchCalendarEvents", () => {
  beforeEach(() => clearCalendarCache());

  // execute_script is admin-only; a non-admin user saw no events (#32).
  it("asks through call_service with return_response, not execute_script", async () => {
    const callWS = vi.fn().mockResolvedValue({
      context: {},
      response: { "calendar.home": { events: [{ start: "2026-11-09", end: "2026-11-10", summary: "Bins" }] } },
    });
    const hass = { callWS, states: {} } as unknown as HomeAssistant;
    const start = new Date(2026, 10, 9);
    const end = new Date(2026, 10, 16);

    const { events, failed } = await fetchCalendarEvents(hass, ["calendar.home"], start, end);

    expect(callWS).toHaveBeenCalledWith({
      type: "call_service",
      domain: "calendar",
      service: "get_events",
      service_data: { start_date_time: localTimestamp(start), end_date_time: localTimestamp(end) },
      target: { entity_id: "calendar.home" },
      return_response: true,
    });
    expect(failed).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ calendarId: "calendar.home", summary: "Bins", allDay: true });
  });

  it("reports a calendar whose call fails instead of failing the card", async () => {
    const hass = { callWS: vi.fn().mockRejectedValue(new Error("unauthorized")), states: {} } as unknown as HomeAssistant;
    const { events, failed } = await fetchCalendarEvents(hass, ["calendar.home"], new Date(), new Date());
    expect(events).toEqual([]);
    expect(failed).toEqual(["calendar.home"]);
  });
});

describe("parseCalendarDate", () => {
  // `new Date("2026-12-03")` is UTC midnight: in Calgary that is the 2nd at
  // 17:00, and the waste card announced the bins a day early (#90).
  it("reads an all-day date as local midnight of that day", () => {
    const d = parseCalendarDate("2026-12-03");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 3, 0]);
  });

  it("keeps a timestamp with an offset as the instant it names", () => {
    expect(parseCalendarDate("2026-12-03T09:00:00+01:00").toISOString()).toBe("2026-12-03T08:00:00.000Z");
  });
});

describe("days an event covers", () => {
  const event = (start: Date, end: Date, allDay = false): CalendarEvent => ({ calendarId: "calendar.home", summary: "x", start, end, allDay });

  it("ends an event at midnight on the day before", () => {
    const film = event(new Date(2026, 9, 24, 22), new Date(2026, 9, 25));
    expect(daysSpanned(film)).toBe(1);
    expect(occursOn(film, new Date(2026, 9, 24))).toBe(true);
    expect(occursOn(film, new Date(2026, 9, 25))).toBe(false);
  });

  it("counts both days of one past midnight", () => {
    const party = event(new Date(2026, 9, 24, 23, 30), new Date(2026, 9, 25, 1));
    expect(daysSpanned(party)).toBe(2);
    expect(occursOn(party, new Date(2026, 9, 25))).toBe(true);
  });

  it("keeps an event without a length on its day", () => {
    const at = new Date(2026, 9, 25);
    expect(daysSpanned(event(at, at))).toBe(1);
    expect(occursOn(event(at, at), at)).toBe(true);
  });

  // 25 October 2026 has 25 hours in Europe: 24 hours after its midnight is
  // 23:00 on the same day.
  it("finds a late event on the day the clocks change", () => {
    const late = event(new Date(2026, 9, 25, 23, 15), new Date(2026, 9, 25, 23, 45));
    expect(occursOn(late, new Date(2026, 9, 25))).toBe(true);
    expect(occursOn(late, new Date(2026, 9, 26))).toBe(false);
  });
});
