import { describe, expect, it } from "vitest";
import type { HassEntity } from "../types";
import { RunMemory, canStart, flowTrouble, lastClosed, leakFlow, nextAt, nextBegin, pauseUntil, runView, stepMinutes, zoneViews } from "./irrigation";
import type { ScheduleWeek } from "./schedule";

const NOW = Date.parse("2026-12-29T17:20:00Z");
const iso = (s: number): string => new Date(NOW + s * 1000).toISOString();
const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, changed = -3600): HassEntity => ({ entity_id, state, attributes, last_changed: iso(changed), last_updated: iso(changed) }) as unknown as HassEntity;
const plan = { zones: ["a", "b", "c"].map((k) => ({ entity: `valve.${k}`, timer: `timer.${k}`, minutes: 15 })) };
const world = (...over: HassEntity[]): Record<string, HassEntity> =>
  Object.fromEntries([...["a", "b", "c"].flatMap((k) => [st(`valve.${k}`, "closed"), st(`timer.${k}`, "idle"), st(`automation.${k}`, "on", { id: `m3_irrigation_valve_${k}` })]), ...over].map((s) => [s.entity_id, s]));
const active = (k: string, left: number, changed: number, duration = "0:15:00"): HassEntity => st(`timer.${k}`, "active", { duration, finishes_at: iso(left) }, changed);
const views = (...over: HassEntity[]) => zoneViews(world(...over), plan, NOW);

describe("a zone", () => {
  it("can be started when it is shut and guarded", () => expect(views().every(canStart)).toBe(true));
  it("cannot without its guard, or with the guard switched off", () => {
    expect(canStart(views(st("automation.a", "off", { id: "m3_irrigation_valve_a" }))[0])).toBe(false);
    expect(canStart(views(st("timer.a", "unavailable"))[0])).toBe(false);
  });
  it("opens, and is late after half a minute", () => {
    expect(views(active("a", 890, -10))[0]).toMatchObject({ phase: "opening", late: false });
    expect(views(active("a", 860, -40))[0]).toMatchObject({ phase: "opening", late: true });
  });
  it("counts from the opening, so a longer run keeps what it has done", () => {
    const [a] = views(st("valve.a", "open", {}, -600), active("a", 600, 0, "0:10:00"));
    expect(a).toMatchObject({ phase: "open", left: 600, total: 1200, minutes: 20 });
  });
  it("closes, and is stuck after half a minute", () => {
    expect(views(st("valve.a", "open", {}, -900), st("timer.a", "idle", {}, -5))[0].phase).toBe("closing");
    expect(views(st("valve.a", "open", {}, -900), st("timer.a", "idle", {}, -60))[0].phase).toBe("stuck");
  });
  it("has no end when nobody guards the open valve", () => {
    const off = st("automation.a", "off", { id: "m3_irrigation_valve_a" });
    const [a] = views(st("valve.a", "open"), off);
    expect([a.phase, a.left]).toEqual(["open", undefined]);
    expect(views(st("valve.a", "open"), off, active("a", 600, -60))[0].left).toBeUndefined();
  });
  it("still runs when the valve falls silent", () => expect(views(st("valve.a", "unavailable"), active("a", 300, -600))[0]).toMatchObject({ phase: "open", lost: true }));
});

describe("the run", () => {
  const line = views(st("valve.b", "open", {}, -300), active("b", 600, -300), st("timer.c", "paused", { duration: "0:05:00" }, -299), st("timer.a", "paused", { duration: "0:10:00" }, -298));
  it("waits in the order it was put in line", () => expect(line.map((v) => v.queue)).toEqual([2, 0, 1]));
  it("adds up what is left", () => expect(runView(line)).toMatchObject({ lead: { id: "valve.b" }, left: 600 + 300 + 600 }));
  it("talks about the valve that does not close first", () => {
    const run = runView(views(st("valve.a", "open", {}, -900), st("timer.a", "idle", {}, -60), st("valve.b", "open", {}, -300), active("b", 600, -300)));
    expect(run.lead?.id).toBe("valve.a");
  });
  it("remembers who is done until it ends", () => {
    const m = new RunMemory();
    const s1 = world(st("valve.a", "open"), active("a", 1, -900), st("timer.b", "paused", {}, -900));
    m.update(s1, zoneViews(s1, plan, NOW));
    const s2 = world(st("timer.a", "idle", { last_transition: "finished" }, 0), st("valve.b", "open"), active("b", 900, 0));
    expect([...m.update(s2, zoneViews(s2, plan, NOW))]).toEqual(["valve.a"]);
    const s3 = world(st("timer.a", "idle", { last_transition: "finished" }, 0));
    expect(m.update(s3, zoneViews(s3, plan, NOW)).size).toBe(0);
  });
});

describe("the flow", () => {
  const meter = (n: string) => st("sensor.f", n, { unit_of_measurement: "L/min" });
  const trouble = (...over: HassEntity[]) => flowTrouble(world(...over), views(...over), "sensor.f", undefined, NOW);
  it("sees water with everything shut", () => {
    expect(trouble(meter("3"))).toBe("leak");
    expect(trouble(meter("0.1"))).toBeUndefined();
    expect(trouble(meter("unavailable"))).toBeUndefined();
  });
  it("waits for the pipe to run dry", () => expect(trouble(meter("3"), st("valve.a", "closed", {}, -20))).toBeUndefined());
  it("sees that nothing comes", () => expect(trouble(meter("0"), st("valve.a", "open", {}, -120), active("a", 600, -120))).toBe("dry"));
  it("knows the usual units", () => {
    expect(leakFlow("m³/h")).toBe(0.018);
    expect(leakFlow("L/min")).toBe(0.3);
    expect(leakFlow("L/min", 2)).toBe(2);
  });
});

describe("times", () => {
  it("steps by minutes up to five, then by fives", () => {
    expect([4, 5, 12, 60].map((m) => stepMinutes(m, 1, 60))).toEqual([5, 10, 15, 60]);
    expect([1, 5, 10, 12].map((m) => stepMinutes(m, -1, 60))).toEqual([1, 4, 5, 10]);
  });
  it("takes a daily time in Home Assistant's zone", () => {
    expect(nextAt(st("input_datetime.t", "06:00:00", { has_date: false }), NOW, "Europe/Berlin")).toBe(Date.parse("2026-12-30T05:00:00Z"));
  });
  it("finds the next beginning, not the one that runs", () => {
    const day = [{ id: 1, f: 18 * 3600, t: 19 * 3600 }];
    const week: ScheduleWeek = Array.from({ length: 7 }, () => day);
    expect(nextBegin(week, NOW, "Europe/Berlin")).toBe(Date.parse("2026-12-30T17:00:00Z"));
  });
  it("ends a pause", () => {
    expect(pauseUntil(st("input_datetime.p", "x", { timestamp: NOW / 1000 + 60 }), NOW)).toBe(NOW + 60_000);
    expect(pauseUntil(st("input_datetime.p", "x", { timestamp: NOW / 1000 - 60 }), NOW)).toBeUndefined();
  });
  it("reads when a valve last shut", () => {
    expect(lastClosed({ a: [{ s: "closed", lu: 5 }, { s: "open", lu: 10 }, { s: "unavailable", lu: 15 }, { s: "closed", lu: 20 }], b: [{ s: "off", lu: 99 }] })).toBe(20_000);
    expect(lastClosed(undefined)).toBeUndefined();
  });
});
