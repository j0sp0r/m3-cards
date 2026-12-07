import { describe, expect, it } from "vitest";
import { allDayOver, clockMinutes, resolveLabel, titlePasses } from "./calendar-source";
import type { CalendarEvent } from "./ha-calendar";

const ev = (allDay: boolean): CalendarEvent => ({
  calendarId: "calendar.a",
  summary: "x",
  start: new Date(2026, 11, 7, 0, 0),
  end: new Date(2026, 11, 8, 0, 0),
  allDay,
});

describe("titlePasses", () => {
  it("keeps only matching titles with include, drops matches with exclude", () => {
    expect(titlePasses("Standup – Müller", "müller")).toBe(true);
    expect(titlePasses("Standup – Schmidt", "müller")).toBe(false);
    expect(titlePasses("Standup – Schmidt", "müller, schmidt")).toBe(true);
    expect(titlePasses("Standup – Schmidt", ["Meier", "Schmidt"])).toBe(true);
    expect(titlePasses("Team lunch", undefined, "lunch")).toBe(false);
    expect(titlePasses("Team lunch", "team", "lunch")).toBe(false);
    expect(titlePasses("Anything", "", "")).toBe(true);
  });
});

describe("allDayOver", () => {
  const day = new Date(2026, 11, 7);
  it("hides today's all-day events after the set time", () => {
    expect(allDayOver(ev(true), day, new Date(2026, 11, 7, 14, 59), "15:00")).toBe(false);
    expect(allDayOver(ev(true), day, new Date(2026, 11, 7, 15, 0), "15:00")).toBe(true);
    expect(allDayOver(ev(true), new Date(2026, 11, 8), new Date(2026, 11, 7, 16, 0), "15:00")).toBe(false);
    expect(allDayOver(ev(false), day, new Date(2026, 11, 7, 16, 0), "15:00")).toBe(false);
    expect(allDayOver(ev(true), day, new Date(2026, 11, 7, 23, 0), undefined)).toBe(false);
  });
  it("reads clock times", () => {
    expect(clockMinutes("15:00")).toBe(900);
    expect(clockMinutes("9:30:00")).toBe(570);
    expect(clockMinutes("25:00")).toBeUndefined();
    expect(clockMinutes("soon")).toBeUndefined();
  });
});

describe("resolveLabel", () => {
  const states = {
    "person.anna": { attributes: { friendly_name: "Anna", entity_picture: "/api/image/anna.jpg" } },
    "person.ben": { attributes: { friendly_name: "Ben" } },
  };
  it("tells icons, pictures and text apart", () => {
    expect(resolveLabel("mdi:trash-can", states)).toEqual({ kind: "icon", icon: "mdi:trash-can" });
    expect(resolveLabel("person.anna", states)).toEqual({ kind: "picture", url: "/api/image/anna.jpg", alt: "Anna" });
    expect(resolveLabel("person.ben", states)).toEqual({ kind: "text", text: "B" });
    expect(resolveLabel("🗑️", states)).toEqual({ kind: "text", text: "🗑️" });
    expect(resolveLabel("  ", states)).toBeUndefined();
  });
});
