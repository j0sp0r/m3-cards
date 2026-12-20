import { describe, expect, it } from "vitest";
import {
  dayBase,
  defaultFeedingSlots,
  feedingCount,
  gridLayout,
  intervalState,
  keptTimes,
  parseDoneState,
  petMood,
  presetTasks,
  resolveTasks,
  ringState,
  slotStates,
  type PetText,
} from "./pet-tasks";
import type { M3PetCardConfig } from "../types";

const t: PetText = (key) => key;
const at = (h: number, m = 0, day = 12) => new Date(2026, 11, day, h, m).getTime();
const cfg = (extra: Partial<M3PetCardConfig> = {}): M3PetCardConfig => ({ type: "custom:m3-pet-card", ...extra });

describe("presets", () => {
  it("cat, dog and other bring their own tasks", () => {
    expect(presetTasks("cat", t).map((x) => [x.id, x.type])).toEqual([
      ["litter", "ring"],
      ["water", "ring"],
      ["deep_clean", "interval"],
    ]);
    expect(presetTasks("cat", t)[2].interval_days).toBe(42);
    const dog = presetTasks("dog", t);
    expect(dog.map((x) => x.id)).toEqual(["walk", "water", "brush"]);
    expect(dog[0].slots?.map((s) => s.from)).toEqual(["07:00", "12:00", "19:00"]);
    expect(dog[2].interval_days).toBe(14);
    expect(presetTasks("other", t).map((x) => x.id)).toEqual(["water"]);
  });

  it("own tasks replace the preset, an empty list too", () => {
    expect(resolveTasks(cfg({ tasks: [{ id: "x", name: "X", type: "ring" }] }), t).map((x) => x.id)).toEqual(["feeding", "x"]);
    expect(resolveTasks(cfg({ tasks: [] }), t).map((x) => x.id)).toEqual(["feeding"]);
    expect(resolveTasks(cfg({ pet_type: "dog" }), t).map((x) => x.id)).toEqual(["feeding", "walk", "water", "brush"]);
  });
});

describe("feeding slots", () => {
  it("1, 2 and 3 feedings make the right slots", () => {
    expect(defaultFeedingSlots(1, t).map((s) => [s.name, s.from])).toEqual([["pet_task_feed", "07:00"]]);
    expect(defaultFeedingSlots(2, t).map((s) => s.from)).toEqual(["06:00", "18:00"]);
    expect(defaultFeedingSlots(3, t).map((s) => s.from)).toEqual(["06:00", "12:00", "18:00"]);
  });

  it("reads a helper's count, and a quick-settings count wins over the config", () => {
    expect(feedingCount("2×")).toBe(2);
    expect(feedingCount("3")).toBe(3);
    expect(feedingCount("7")).toBe(1);
    expect(resolveTasks(cfg({ feedings_per_day: 1 }), t, 3)[0].slots).toHaveLength(3);
    expect(resolveTasks(cfg({ feeding_slots: [{ name: "A", from: "05:00" }] }), t)[0].slots).toHaveLength(1);
  });

  it("windows tile the day: two hours before a slot until the next one's window", () => {
    const [feeding] = resolveTasks(cfg({ feedings_per_day: 2, feeding_entity: "input_datetime.fed" }), t);
    const base = dayBase(new Date(at(9)), 0);
    const states = slotStates(feeding.slots, base, at(9), () => [at(5, 10)]);
    expect(states[0].window.start).toBe(at(4));
    expect(states[0].window.end).toBe(at(16));
    expect(states[1].window.start).toBe(at(16));
    expect(states[0]).toMatchObject({ status: "done", at: at(5, 10) });
    expect(states[1].status).toBe("upcoming");
  });

  it("due from its time, missed once its window has closed, done by the earliest time inside", () => {
    const [feeding] = resolveTasks(cfg({ feedings_per_day: 2 }), t);
    const base = dayBase(new Date(at(17)), 0);
    expect(slotStates(feeding.slots, base, at(7), () => []).map((s) => s.status)).toEqual(["due", "upcoming"]);
    expect(slotStates(feeding.slots, base, at(17), () => []).map((s) => s.status)).toEqual(["missed", "upcoming"]);
    expect(slotStates(feeding.slots, base, at(18, 30), () => [at(16, 30), at(18, 5)]).map((s) => s.status)).toEqual(["missed", "done"]);
    expect(slotStates(feeding.slots, base, at(18, 30), () => [at(16, 30), at(18, 5)])[1].at).toBe(at(16, 30));
  });

  it("a timestamp counts for one slot only", () => {
    const [feeding] = resolveTasks(cfg({ feedings_per_day: 3 }), t);
    const base = dayBase(new Date(at(11)), 0);
    // 10:30 is early for noon (from 10:00), not late for the morning.
    expect(slotStates(feeding.slots, base, at(11), () => [at(10, 30)]).map((s) => s.status)).toEqual(["missed", "done", "upcoming"]);
  });

  it("day_start moves the day: a late feeding still belongs to yesterday", () => {
    const [feeding] = resolveTasks(cfg({ feedings_per_day: 2, day_start: "03:00" }), t);
    // 01:30 on the 13th is still the 12th's day.
    const now = new Date(2026, 11, 13, 1, 30).getTime();
    const base = dayBase(new Date(now), 3 * 60);
    expect(base.getTime()).toBe(at(3));
    const st = slotStates(feeding.slots, base, now, () => [new Date(2026, 11, 13, 0, 40).getTime()]);
    expect(st.map((s) => s.status)).toEqual(["missed", "done"]);
    // Before day start without day_start, the evening window ends at midnight.
    const plain = resolveTasks(cfg({ feedings_per_day: 2 }), t)[0];
    const st2 = slotStates(plain.slots, dayBase(new Date(now), 0), now, () => [new Date(2026, 11, 13, 0, 40).getTime()]);
    expect(st2.map((s) => s.status)).toEqual(["upcoming", "upcoming"]);
  });

  it("an unreadable entity is unknown, never done", () => {
    const [feeding] = resolveTasks(cfg(), t);
    expect(slotStates(feeding.slots, dayBase(new Date(at(9)), 0), at(9), () => undefined)[0].status).toBe("unknown");
  });
});

describe("history and parsing", () => {
  it("drops values that were taken back", () => {
    expect(keptTimes([at(6), at(7), at(6), undefined])).toEqual([at(6), at(6)]);
    expect(keptTimes([at(6), at(18)])).toEqual([at(6), at(18)]);
  });

  it("reads input_datetime, ISO and the never-set 1970", () => {
    expect(parseDoneState("2026-12-12 07:10:00")).toBe(at(7, 10));
    expect(parseDoneState(new Date(at(7, 10)).toISOString())).toBe(at(7, 10));
    expect(parseDoneState("1970-01-01 00:00:00")).toBeUndefined();
    expect(parseDoneState("unknown")).toBeUndefined();
  });
});

describe("rings", () => {
  it("accent → amber at 40 % left → due at 15 %, overdue at 0", () => {
    const h = 3_600_000;
    expect(ringState(at(0), at(0) + 10 * h, 24, 0.4, 0.15).tone).toBe("ok");
    expect(ringState(at(0), at(0) + 15 * h, 24, 0.4, 0.15).tone).toBe("warn");
    expect(ringState(at(0), at(0) + 21 * h, 24, 0.4, 0.15)).toMatchObject({ tone: "due", overdue: false });
    expect(ringState(at(0), at(0) + 25 * h, 24, 0.4, 0.15)).toMatchObject({ tone: "due", overdue: true, rest: 0 });
    expect(ringState(undefined, at(0), 24, 0.4, 0.15).tone).toBe("due");
  });
});

describe("intervals", () => {
  it("in X days, the last fifth amber, due on the day, overdue after", () => {
    const last = new Date(2026, 10, 1, 10).getTime();
    expect(intervalState(last, new Date(2026, 11, 5, 9).getTime(), 42)).toMatchObject({ tone: "warn", daysLeft: 8, daysAgo: 34 });
    expect(intervalState(last, new Date(2026, 10, 20, 9).getTime(), 42).tone).toBe("ok");
    expect(intervalState(last, new Date(2026, 11, 13, 8).getTime(), 42)).toMatchObject({ tone: "due", daysLeft: 0, overdue: true });
    expect(intervalState(last, new Date(2026, 11, 15, 8).getTime(), 42).daysLeft).toBe(-2);
  });
});

describe("mood", () => {
  const ok = { tone: "ok" as const, rest: 1, overdue: false };
  const due = { tone: "due" as const, rest: 0.1, overdue: false };
  const overdue = { tone: "due" as const, rest: 0, overdue: true };

  it("happy with nothing open, warn with one or two, error with more or something past its interval", () => {
    expect(petMood({ slots: ["done", "upcoming"], rings: [ok], intervals: [] })).toEqual({ mood: "happy", open: 0 });
    expect(petMood({ slots: ["done"], rings: [due], intervals: [] })).toEqual({ mood: "warn", open: 1 });
    expect(petMood({ slots: ["due"], rings: [due, due], intervals: [] })).toEqual({ mood: "error", open: 3 });
    expect(petMood({ slots: [], rings: [overdue], intervals: [] }).mood).toBe("error");
    // Nothing open because nothing could be read is not contentment.
    expect(petMood({ slots: ["unknown", "unknown"], rings: [], intervals: [] }).mood).toBe("unknown");
    expect(petMood({ slots: ["unknown", "done"], rings: [], intervals: [] }).mood).toBe("happy");
    expect(petMood({ slots: [], rings: [], intervals: [] }).mood).toBe("happy");
    expect(petMood({ slots: ["missed"], rings: [{ ...ok, tone: "warn" }], intervals: [] }).mood).toBe("happy");
  });
});

describe("layout", () => {
  it("an odd number of rings lets the first interval fill the free cell", () => {
    const tasks = resolveTasks(cfg({ tasks: [{ id: "a", name: "A", type: "ring" }, { id: "b", name: "B", type: "interval" }, { id: "c", name: "C", type: "interval" }] }), t);
    const l = gridLayout(tasks);
    expect(l.tiles.map((x) => x.id)).toEqual(["a", "b"]);
    expect(l.rows.map((x) => x.id)).toEqual(["c"]);
    const cat = gridLayout(resolveTasks(cfg(), t));
    expect(cat.tiles.map((x) => x.id)).toEqual(["litter", "water"]);
    expect(cat.rows.map((x) => x.id)).toEqual(["deep_clean"]);
  });
});
