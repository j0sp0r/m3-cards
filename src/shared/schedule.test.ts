import { describe, expect, it } from "vitest";
import { DAY_S, ScheduleDraft, copyWeek, daySig, dayRuns, gaps, groupDays, groupTimes, parseClock, parseWeek, placeBlock, sameWeek, scheduleNow, schedulePayload, toClock, zonedNow } from "./schedule";

const ORDER = [0, 1, 2, 3, 4, 5, 6];
const h = (n: number) => n * 3600;
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
/** "06-08 16-22" per day, whole hours. */
const item = (...days: string[]) =>
  Object.fromEntries(DAYS.map((d, i) => [d, (days[i] ?? "").split(" ").filter(Boolean).map((x) => {
    const [f, t] = x.split("-");
    return { from: `${f}:00:00`, to: `${t}:00:00`, data: { temperature: 21 } };
  })]));
const week = (...days: string[]) => parseWeek(item(...days));
const show = (list: { f: number; t: number }[]) => list.map((b) => `${b.f / 3600}-${b.t / 3600}`).join(" ");
const open = (w: ReturnType<typeof week>, days: number[]) => {
  const d = new ScheduleDraft();
  d.load(w);
  d.openDays(days);
  return d;
};

describe("reading and writing", () => {
  it("reads times, midnight included, and drops what is none", () => {
    expect(parseClock("06:30")).toBe(23400);
    expect(parseClock("24:00:00")).toBe(DAY_S);
    expect(parseClock("25:00")).toBeUndefined();
    expect(parseClock("x")).toBeUndefined();
    expect(toClock(DAY_S)).toBe("24:00:00");
    expect(parseWeek({ monday: [{ from: "08:00:00", to: "07:00:00" }] })[0]).toEqual([]);
    expect(parseWeek(undefined)).toHaveLength(7);
  });
  it("hands back unchanged days and unknown keys as they came", () => {
    const raw = { id: "heat", name: "Heat", icon: "mdi:x", ...item("06-08", "06-08"), tuesday: [{ from: "06:00:00.500000", to: "08:00:00", data: { a: true, b: "x" } }] };
    const was = parseWeek(raw);
    const now = copyWeek(was);
    now[0][0].t = h(9);
    const out = schedulePayload(raw, was, now);
    expect(out).toMatchObject({ type: "schedule/update", schedule_id: "heat", name: "Heat", icon: "mdi:x" });
    expect(out.id).toBeUndefined();
    expect(out.tuesday).toBe(raw.tuesday);
    expect(out.monday).toEqual([{ from: "06:00:00", to: "09:00:00", data: { temperature: 21 } }]);
    expect(out.sunday).toEqual([]);
  });
  it("tells days apart by times and data, not by ids or key order", () => {
    const a = parseWeek({ monday: [{ from: "06:00", to: "08:00", data: { a: 1, b: 2 } }] });
    const b = parseWeek({ monday: [{ from: "06:00:00", to: "08:00:00", data: { b: 2, a: 1 } }] });
    expect(sameWeek(a, b)).toBe(true);
    b[0][0].data = { a: 2, b: 2 };
    expect(sameWeek(a, b)).toBe(false);
    expect(daySig(parseWeek({ monday: [{ from: "06:00", to: "08:00", data: {} }] })[0])).toBe(daySig(parseWeek({ monday: [{ from: "06:00", to: "08:00" }] })[0]));
  });
});

describe("now", () => {
  it("counts in Home Assistant's zone", () => {
    expect(zonedNow(Date.UTC(2026, 11, 27, 23, 30), "Europe/Berlin")).toEqual({ day: 0, at: 1800 });
    expect(zonedNow(Date.UTC(2026, 11, 27, 23, 30), "America/New_York")).toEqual({ day: 6, at: h(18.5) });
  });
  it("carries on past midnight and over touching blocks", () => {
    const w = week("20-22 22-24", "00-06");
    expect(scheduleNow(w, 0, h(21))).toMatchObject({ on: true, next: { days: 1, at: h(6) } });
    expect(scheduleNow(w, 0, h(8))).toEqual({ on: false, next: { days: 0, at: h(20) } });
    expect(scheduleNow(w, 1, h(8))).toEqual({ on: false, next: { days: 6, at: h(20) } });
  });
  it("knows always and never", () => {
    expect(scheduleNow(week(...Array(7).fill("00-24")), 2, h(5)).next).toBeUndefined();
    expect(scheduleNow(week(), 2, h(5))).toEqual({ on: false });
    expect(scheduleNow(week("08-10"), 0, h(9)).next).toEqual({ days: 0, at: h(10) });
    expect(scheduleNow(week("08-10"), 0, h(11)).next).toEqual({ days: 7, at: h(8) });
  });
});

describe("rows", () => {
  it("puts alike days together and leaves the open ones alone", () => {
    const w = week("06-08", "06-08", "", "06-08", "06-08", "08-23", "08-23");
    expect(groupDays(w, ORDER)).toEqual([[0, 1, 3, 4], [2], [5, 6]]);
    expect(groupDays(w, ORDER, [1])).toEqual([[0, 3, 4], [1], [2], [5, 6]]);
    expect(groupDays(w, [6, 0, 1, 2, 3, 4, 5])).toEqual([[6, 5], [0, 1, 3, 4], [2]]);
    expect(dayRuns([0, 1, 3, 4], ORDER)).toEqual([[0, 1], [3, 4]]);
    expect(dayRuns([5, 6], [6, 0, 1, 2, 3, 4, 5])).toEqual([[6], [5]]);
  });
  it("shows a night as one time where every day carries on", () => {
    const w = week(...Array(7).fill("00-06 22-24"));
    expect(show(groupTimes(w, ORDER))).toBe("22-6");
    const some = week("22-24", "00-06");
    expect(show(groupTimes(some, [0]))).toBe("22-6");
    expect(show(groupTimes(some, [1]))).toBe("0-6");
    expect(show(groupTimes(week("00-24", "00-24"), [0]))).toBe("0-24");
  });
});

describe("placing", () => {
  const list = week("06-08 12-14")[0];
  it("finds the gaps", () => {
    expect(gaps(list)).toEqual([[0, h(6)], [h(8), h(12)], [h(14), DAY_S]]);
    expect(gaps(list, list[0].id)).toEqual([[0, h(12)], [h(14), DAY_S]]);
    expect(gaps(week("00-24")[0])).toEqual([]);
  });
  it("stops at a neighbour and jumps past its middle", () => {
    expect(placeBlock(list, list[0].id, h(11), h(2))).toBe(h(10));
    expect(placeBlock(list, list[0].id, h(12.5), h(2))).toBe(h(14));
    expect(placeBlock(list, list[0].id, h(23), h(2))).toBe(h(22));
  });
});

describe("editing", () => {
  it("changes every open day and no other", () => {
    const d = open(week("06-08", "06-08", "06-08"), [0, 1]);
    expect(d.nudge(1, "t")).toBe(true);
    expect([0, 1, 2].map((i) => d.week[i][0].t)).toEqual([h(8.25), h(8.25), h(8)]);
    expect(d.back()).toBe(true);
    expect(d.week[0][0].t).toBe(h(8));
    expect(d.back()).toBe(false);
  });
  it("steps onto the grid and never below one step", () => {
    const w = week("06-07");
    w[0][0].t = h(6) + 22 * 60;
    const d = open(w, [0]);
    d.nudge(-1, "t");
    expect(d.sel!.t).toBe(h(6.25));
    expect(d.nudge(-1, "t")).toBe(false);
    expect(d.undoDepth).toBe(1);
  });
  it("a new time takes the data of the one before", () => {
    const d = open(week("06-08"), [0]);
    d.add();
    expect(d.list).toHaveLength(2);
    expect(d.sel!.data).toEqual({ temperature: 21 });
    const full = open(week("00-24"), [0]);
    expect(full.add()).toBe(false);
    expect(full.undoDepth).toBe(0);
    const today = open(week("06-08"), [0]);
    today.add(undefined, undefined, h(17.3));
    expect(show(today.list)).toBe("6-8 18-19");
  });
  it("drags as far as the neighbour and can be called off", () => {
    const d = open(week("06-08 12-14"), [0]);
    d.start(d.list[0], "t");
    expect(d.dragTo(h(7))).toBe(true);
    expect(d.sel!.t).toBe(h(12));
    d.cancel();
    expect(show(d.list)).toBe("6-8 12-14");
    expect(d.undoDepth).toBe(0);
    d.start(d.list[0], "m");
    expect(d.dragTo(h(1))).toBe(false);
    expect(d.drop()).toBe(true);
    expect(show(d.list)).toBe("7-9 12-14");
    d.start(d.list[0], "m");
    d.dragTo(60);
    expect(d.drop()).toBe(false);
    expect(d.undoDepth).toBe(1);
  });
  it("an end before the start goes into the next day", () => {
    const d = open(week("22-23"), [0]);
    d.end = "t";
    expect(d.type(h(6))).toBe("midnight");
    expect(show(d.week[0])).toBe("22-24");
    expect(show(d.week[1])).toBe("0-6");
    expect(d.week[1][0].data).toEqual({ temperature: 21 });
  });
  it("over midnight for every day leaves two blocks in each", () => {
    const d = open(week(...Array(7).fill("22-23")), ORDER);
    d.end = "t";
    d.type(h(6));
    expect(d.week.map(show)).toEqual(Array(7).fill("0-6 22-24"));
    expect(d.open).toHaveLength(7);
    expect(show([d.sel!])).toBe("22-24");
  });
  it("over midnight keeps the morning's own data and stops at its neighbour", () => {
    const w = week("22-23", "00-02 04-05");
    w[1][0].data = { temperature: 17 };
    const d = open(w, [0]);
    d.end = "t";
    d.type(h(6));
    expect(show(d.week[1])).toBe("0-4 4-5");
    expect(d.week[1][0].data).toEqual({ temperature: 17 });
  });
  it("a typed time stops at the neighbour", () => {
    const d = open(week("06-08 12-14"), [0]);
    d.end = "t";
    expect(d.type(h(13))).toBe("limit");
    expect(d.sel!.t).toBe(h(12));
    expect(d.type(h(9))).toBe("ok");
    expect(d.type(h(9))).toBe("none");
  });
  it("a day taken in gets the times, and its own back when let go", () => {
    const d = open(week("06-08", "10-12"), [0]);
    expect(d.toggleDay(1, true, ORDER)).toBe("copied");
    expect(d.open).toEqual([0, 1]);
    expect(show(d.week[1])).toBe("6-8");
    expect(d.toggleDay(1, true, ORDER)).toBe("off");
    expect(show(d.week[1])).toBe("10-12");
    expect(d.toggleDay(0, true, ORDER)).toBe("none");
  });
  it("copying leaves the open day alone", () => {
    const d = open(week("06-08", "10-12"), [0]);
    expect(d.toggleDay(1, false, ORDER)).toBe("copied");
    expect(d.open).toEqual([0]);
    expect(d.toggleDay(1, false, ORDER)).toBe("off");
    expect(show(d.week[1])).toBe("10-12");
  });
  it("deletes and chooses the next one", () => {
    const d = open(week("06-08 12-14"), [0]);
    d.remove();
    expect(show([d.sel!])).toBe("12-14");
    d.remove();
    expect(d.sel).toBeUndefined();
    d.back(1);
    expect(show(d.list)).toBe("6-8 12-14");
  });
});

describe("someone else's change", () => {
  const was = week("06-08", "06-08");
  it("on another day: both stay", () => {
    const d = open(was, [0]);
    d.nudge(1, "t");
    expect(d.merge(was, week("06-08", "10-12")).mine).toBeUndefined();
    expect(show(d.week[0])).toBe("6-8.25");
    expect(show(d.week[1])).toBe("10-12");
    expect(d.sel).toBeDefined();
  });
  it("on the same day: theirs stands, mine is offered", () => {
    const d = open(was, [0]);
    d.nudge(1, "t");
    const { mine } = d.merge(was, week("05-07", "06-08"));
    expect(show(d.week[0])).toBe("5-7");
    d.take(mine!);
    expect(show(d.week[0])).toBe("6-8.25");
  });
});

describe("a time's value", () => {
  it("changes on every open day, keeps the rest of the data and is one step back", () => {
    const d = open(week("06-08", "06-08"), [0, 1]);
    d.sel!.data!.mode = "eco";
    expect(d.setValue("temperature", 21)).toBe(false);
    d.setValue("temperature", 21.5);
    d.setValue("temperature", 22);
    expect([d.week[0][0].data, d.week[1][0].data]).toEqual([{ temperature: 22, mode: "eco" }, { temperature: 22, mode: "eco" }]);
    d.back();
    expect(d.week[0][0].data?.temperature).toBe(21);
  });
});
