import { describe, expect, it } from "vitest";
import type { M3AquariumCardConfig } from "../../types";
import {
  aquariumDevices,
  aquariumPhases,
  aquariumTasks,
  cameraMode,
  lightNow,
  lightOn,
  phaseSegments,
  restoreCall,
  scalePct,
  targetBand,
  taskStatus,
  tempState,
} from "./model";

const base: M3AquariumCardConfig = { type: "custom:m3-aquarium-card" };
const at = (s: string) => new Date(s);

describe("aquariumDevices", () => {
  it("maps the old slots in their order, heater and pump read-only", () => {
    const d = aquariumDevices({
      ...base,
      heater: { entity: "switch.h" },
      light_day: { entity: "switch.day" },
      pump: { entity: "switch.p" },
      extra_devices: [{ entity: "switch.uv" }],
    });
    expect(d.map((x) => [x.entity, x.mode, x.slot])).toEqual([
      ["switch.day", "toggle", "light_day"],
      ["switch.p", "readonly", "pump"],
      ["switch.h", "readonly", "heater"],
      ["switch.uv", "toggle", undefined],
    ]);
  });

  it("takes devices over the slots, reading vital ones by name", () => {
    const d = aquariumDevices({
      ...base,
      light_day: { entity: "switch.ignored" },
      devices: [{ entity: "switch.a", name: "Filter" }, { entity: "switch.b" }, { entity: "switch.heizstab", mode: "confirm" }],
    });
    expect(d.map((x) => x.mode)).toEqual(["readonly", "toggle", "confirm"]);
  });

  it("lets a slot be switched after all", () => {
    expect(aquariumDevices({ ...base, heater: { entity: "switch.h", mode: "toggle" } })[0].mode).toBe("toggle");
  });
});

describe("temperature", () => {
  it("reads target ± tolerance, else the old range", () => {
    expect(targetBand({ ...base, target: 25 }, undefined)).toEqual({ lo: 24, hi: 26, target: 25 });
    expect(targetBand({ ...base, target: 25, tolerance: 0.5 }, 26)).toEqual({ lo: 25.5, hi: 26.5, target: 26 });
    expect(targetBand({ ...base, target_range: [25, 27] }, undefined)).toEqual({ lo: 25, hi: 27, target: 26 });
    expect(targetBand(base, undefined)).toEqual({ lo: 24, hi: 26, target: 25 });
  });

  it("measures below and above from the target", () => {
    const band = { lo: 24, hi: 26, target: 25 };
    expect(tempState(22.6, band)).toEqual({ state: "below", deltaK: 2.3999999999999986 });
    expect(tempState(25.5, band).state).toBe("in");
    expect(tempState(27, band)).toEqual({ state: "above", deltaK: 2 });
  });

  it("places a value on the scale, clamped", () => {
    expect(scalePct(24, 18, 30)).toBe(50);
    expect(scalePct(10, 18, 30)).toBe(0);
    expect(scalePct(40, 18, 30)).toBe(100);
  });
});

describe("lighting day", () => {
  const noon = at("2026-12-06T12:00:00");

  it("reads both spellings and input_datetime times", () => {
    const states = { "input_datetime.on": { state: "09:30:00" } };
    const p = aquariumPhases(
      {
        ...base,
        schedule: [
          { device: "day", start: "10:00", end: "18:00" },
          { type: "pause", from: "input_datetime.on", to: "11:00" },
        ],
      },
      states,
      noon,
    );
    expect(p).toEqual([
      { type: "day", start: 600, end: 1080, color: undefined },
      { type: "pause", start: 570, end: 660, color: undefined },
    ]);
  });

  it("reads a schedule helper for today", () => {
    const p = aquariumPhases({ ...base, schedule_entity: "schedule.x" }, { "schedule.x": { state: "on", attributes: { sunday: [{ from: "08:00:00", to: "20:00:00" }] } } }, noon);
    expect(p).toEqual([{ type: "day", start: 480, end: 1200 }]);
  });

  it("splits a phase over midnight", () => {
    expect(phaseSegments({ type: "night", start: 1080, end: 600 })).toEqual([
      { start: 1080, end: 1440 },
      { start: 0, end: 600 },
    ]);
  });

  it("knows when the light changes next, pauses and midnight included", () => {
    const phases = [
      { type: "day" as const, start: 600, end: 1080 },
      { type: "pause" as const, start: 780, end: 840 },
    ];
    expect(lightNow(phases, 720)).toEqual({ on: true, pause: false, next: 780 });
    expect(lightNow(phases, 800)).toEqual({ on: false, pause: true, next: 840 });
    expect(lightNow(phases, 1200)).toEqual({ on: false, pause: false, next: 600 });
    expect(lightOn([{ type: "day", start: 1320, end: 120 }], 30)).toBe(true);
    expect(lightNow([{ type: "night", start: 0, end: 60 }], 10)).toBeUndefined();
  });
});

describe("care", () => {
  it("turns the old feeding and cleaning options into tasks", () => {
    const t = aquariumTasks({
      ...base,
      feeding_entity: "input_datetime.fed",
      cleaning_entity: "input_datetime.clean",
      cleaning_interval_entity: "input_number.days",
      tasks: [{ name: "Filter", last: "input_datetime.filter", interval_days: 30 }, { name: "x" }],
    });
    expect(t.map((x) => [x.key, x.entity, x.daily, x.intervalDays ?? null])).toEqual([
      ["feeding", "input_datetime.fed", true, null],
      ["cleaning", "input_datetime.clean", false, 14],
      ["task0", "input_datetime.filter", false, 30],
    ]);
    expect(t[1].intervalEntity).toBe("input_number.days");
  });

  const daily = { key: "f", entity: "input_datetime.f", daily: true, dueTime: "19:00:00" };
  const every = { key: "c", entity: "input_datetime.c", daily: false, intervalDays: 7 };

  it("reads a daily task by the calendar day and its due time", () => {
    expect(taskStatus(daily, "2026-12-06 08:10:00", at("2026-12-06T20:14:00")).state).toBe("done");
    expect(taskStatus(daily, "2026-12-05 18:10:00", at("2026-12-06T12:00:00")).state).toBe("pending");
    const due = taskStatus(daily, "2026-12-05 18:10:00", at("2026-12-06T20:14:00"));
    expect(due.state).toBe("due");
    expect(due.last?.getDate()).toBe(5);
    expect(taskStatus({ ...daily, dueTime: undefined }, "unknown", at("2026-12-06T06:00:00")).state).toBe("due");
  });

  it("turns a missed feeding amber after a whole day, red after more than two", () => {
    expect(taskStatus(daily, "2026-12-05 18:10:00", at("2026-12-06T12:00:00")).level).toBeUndefined();
    expect(taskStatus(daily, "2026-12-05 18:10:00", at("2026-12-06T20:00:00")).level).toBe("warn");
    expect(taskStatus(daily, "2026-12-04 18:10:00", at("2026-12-06T08:00:00"))).toMatchObject({ state: "due", level: "warn" });
    expect(taskStatus(daily, "2026-12-03 18:10:00", at("2026-12-06T08:00:00"))).toMatchObject({ state: "due", level: "alert" });
    expect(taskStatus(every, "2026-11-28 09:00:00", at("2026-12-06T20:00:00"))).toMatchObject({ level: "warn" });
    expect(taskStatus(every, "2026-11-26 09:00:00", at("2026-12-06T20:00:00"))).toMatchObject({ level: "alert" });
  });

  it("counts an interval task in days", () => {
    expect(taskStatus(every, "2026-12-06 09:00:00", at("2026-12-06T20:00:00")).state).toBe("done");
    expect(taskStatus(every, "2026-12-02 09:00:00", at("2026-12-06T20:00:00"))).toMatchObject({ state: "ok", days: 3 });
    expect(taskStatus(every, "2026-11-26 09:00:00", at("2026-12-06T20:00:00"))).toMatchObject({ state: "due", days: 3 });
    expect(taskStatus(every, "2026-11-29 09:00:00", at("2026-12-06T08:00:00"))).toMatchObject({ state: "due", days: 0 });
    expect(taskStatus(every, "2026-11-26 09:00:00", at("2026-12-06T20:00:00"), 14)).toMatchObject({ state: "ok", days: 4 });
    expect(taskStatus(every, undefined, at("2026-12-06T20:00:00")).state).toBe("due");
  });

  it("puts a helper back the way it holds its value", () => {
    expect(restoreCall("input_datetime.x", "2026-12-05 18:10:00", { has_date: true, has_time: true })?.data).toEqual({
      entity_id: "input_datetime.x",
      datetime: "2026-12-05 18:10:00",
    });
    expect(restoreCall("input_datetime.x", "2026-12-05", { has_date: true, has_time: false })?.data.date).toBe("2026-12-05");
    expect(restoreCall("input_button.x", "2026-12-05T18:10:00+00:00", undefined)).toBeUndefined();
    expect(restoreCall("input_datetime.x", "unknown", undefined)).toBeUndefined();
  });
});

describe("cameraMode", () => {
  it("maps the old styles", () => {
    expect(cameraMode(base)).toBe("none");
    expect(cameraMode({ ...base, camera_entity: "camera.a" })).toBe("button");
    expect(cameraMode({ ...base, camera_entity: "camera.a", camera_style: "thumbnail" })).toBe("button");
    expect(cameraMode({ ...base, camera_entity: "camera.a", camera_style: "live" })).toBe("button");
    expect(cameraMode({ ...base, camera_entity: "camera.a", camera_style: "banner" })).toBe("banner");
    expect(cameraMode({ ...base, camera_entity: "camera.a", camera_mode: "none" })).toBe("none");
  });
});
