import { describe, it, expect } from "vitest";
import type { HassEntity } from "../types";
import { drySince, moistureOf, plantState, sortPlants, isWatering, waterService, wateringMinutesLeft, type SortablePlant } from "./plants";

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes }) as unknown as HassEntity;
const H = 3_600_000;

describe("moistureOf", () => {
  it("reads a sensor's state and a plant entity's attribute", () => {
    expect(moistureOf(st("sensor.basil", "24.5"))).toBe(24.5);
    expect(moistureOf(st("plant.fern", "problem", { moisture: 31 }))).toBe(31);
    expect(moistureOf(st("sensor.x", "unavailable"))).toBeUndefined();
    expect(moistureOf(undefined)).toBeUndefined();
  });
});

describe("drySince", () => {
  const rows = [
    { s: "40", lu: 1000 },
    { s: "33", lu: 2000 },
    { s: "28", lu: 3000 },
    { s: "unavailable", lu: 3500 },
    { s: "25", lu: 4000 },
  ];
  it("is when it went below and stayed there", () => {
    expect(drySince(rows, 30, 0)).toBe(3_000_000);
  });
  it("is the first reading when it never was above", () => {
    expect(drySince([{ s: "20", lu: 5 }], 30, 1234)).toBe(5000);
    expect(drySince([{ s: "20" }], 30, 1234)).toBe(1234);
  });
});

describe("plantState", () => {
  const base = { threshold: 30, overdueAfterMs: 24 * H, now: 100 * H };
  it("ok, dry, overdue, wet, unknown", () => {
    expect(plantState({ ...base, moisture: 40 })).toBe("ok");
    expect(plantState({ ...base, moisture: 20, drySince: 90 * H })).toBe("dry");
    expect(plantState({ ...base, moisture: 20, drySince: 70 * H })).toBe("overdue");
    expect(plantState({ ...base, moisture: 20 })).toBe("dry");
    expect(plantState({ ...base, moisture: 90, max: 80 })).toBe("wet");
    expect(plantState({ ...base, moisture: 90 })).toBe("ok");
    expect(plantState({ ...base })).toBe("unknown");
  });
});

describe("sortPlants", () => {
  const p = (name: string, state: SortablePlant["state"], moisture?: number, extra: Partial<SortablePlant> = {}): SortablePlant => ({ name, state, moisture, threshold: 30, ...extra });
  const list = [p("Orchid", "ok", 63), p("Monstera", "ok", 48), p("Fern", "dry", 24), p("Basil", "overdue", 12, { drySince: 5 }), p("Chili", "overdue", 20, { drySince: 9 }), p("Cactus", "unknown")];
  it("thirst: overdue longest first, then dry, then closest to the minimum", () => {
    expect(sortPlants(list, "thirst").map((x) => x.name)).toEqual(["Basil", "Chili", "Fern", "Monstera", "Orchid", "Cactus"]);
  });
  it("name and moisture", () => {
    expect(sortPlants(list, "name")[0].name).toBe("Basil");
    expect(sortPlants(list, "moisture").map((x) => x.name).slice(0, 2)).toEqual(["Basil", "Chili"]);
  });
});

describe("watering", () => {
  it("knows valves, switches and buttons", () => {
    expect(isWatering(st("valve.zone", "open"))).toBe(true);
    expect(isWatering(st("switch.pump", "off"))).toBe(false);
    expect(waterService("valve.zone", true)).toEqual({ domain: "valve", service: "open_valve" });
    expect(waterService("valve.zone", false)).toEqual({ domain: "valve", service: "close_valve" });
    expect(waterService("switch.pump", false)).toEqual({ domain: "switch", service: "turn_off" });
    expect(waterService("script.water", true)).toEqual({ domain: "script", service: "turn_on" });
  });
  it("reads the minutes left from a duration or an end time", () => {
    expect(wateringMinutesLeft(st("valve.z", "open", { remaining_time: "0:04:30" }), 0)).toBe(5);
    expect(wateringMinutesLeft(st("valve.z", "open", { end_time: new Date(10 * 60000).toISOString() }), 0)).toBe(10);
    expect(wateringMinutesLeft(st("valve.z", "open", { remaining: 300 }), 0)).toBeUndefined();
  });
});
