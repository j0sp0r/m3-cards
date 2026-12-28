import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import { deviceLimit, moistureSource, plantMoisture, plantReadings, plantWatched, readingBar, withoutPlantDoubles } from "./plant-readings";

type S = [string, string, Record<string, unknown>?, string?, string?];
/** Rows of id, state, attributes, device, translation key. */
function hassOf(rows: S[]): HomeAssistant {
  const states: Record<string, unknown> = {};
  const entities: Record<string, unknown> = {};
  for (const [id, state, attributes = {}, device, key] of rows) {
    states[id] = { entity_id: id, state, attributes };
    if (device) entities[id] = { entity_id: id, device_id: device, translation_key: key };
  }
  return { states, entities } as unknown as HomeAssistant;
}

// The plant integration 2026.12: no moisture attribute, sensors and limits on the plant's device.
const PLANT: S[] = [
  ["plant.fern", "problem", { moisture_status: "Low" }, "p"],
  ["sensor.fern_soil_moisture", "24", { device_class: "moisture", external_sensor: "sensor.flora_moisture" }, "p", "moisture"],
  ["sensor.fern_illuminance", "300", { unit_of_measurement: "lx" }, "p", "illuminance"],
  ["sensor.fern_soil_temperature", "17", { device_class: "temperature" }, "p", "soil_temperature"],
  ["sensor.fern_temperature", "21.4", { device_class: "temperature", unit_of_measurement: "°C" }, "p", "temperature"],
  ["sensor.fern_conductivity", "2500", { device_class: "conductivity", unit_of_measurement: "μS/cm" }, "p", "conductivity"],
  ["number.fern_min_moisture", "35", {}, "p", "min_moisture"],
  ["number.fern_max_moisture", "70", {}, "p", "max_moisture"],
  ["number.fern_min_illuminance", "1000", {}, "p", "min_illuminance"],
  ["number.fern_max_illuminance", "3000", {}, "p", "max_illuminance"],
  ["number.fern_min_conductivity", "500", {}, "p"],
  ["number.fern_max_conductivity", "2000", {}, "p"],
  ["sensor.flora_moisture", "24", { device_class: "moisture" }, "f"],
  ["sensor.flora_battery", "12", { device_class: "battery", unit_of_measurement: "%" }, "f"],
];

describe("a plant entity's moisture", () => {
  it("comes from the device's sensor when the entity has none", () => {
    const hass = hassOf(PLANT);
    expect(moistureSource(hass, "plant.fern")).toBe("sensor.fern_soil_moisture");
    expect(plantMoisture(hass, "plant.fern")).toBe(24);
    expect(deviceLimit(hass, "plant.fern", "min", "moisture")).toBe(35);
  });
  it("stays with the attribute, or core's list of sensors", () => {
    const hass = hassOf([
      ["plant.a", "ok", { moisture: 41 }, "p"],
      ["sensor.a", "9", { device_class: "moisture" }, "p"],
      ["plant.b", "ok", { sensors: { "sensor.b": "moisture" } }],
      ["sensor.b", "33"],
    ]);
    expect(moistureSource(hass, "plant.a")).toBeUndefined();
    expect(plantMoisture(hass, "plant.a")).toBe(41);
    expect(plantMoisture(hass, "plant.b")).toBe(33);
  });
  it("is not counted again as a found sensor", () => {
    expect(withoutPlantDoubles(hassOf(PLANT), ["plant.fern"], ["sensor.fern_soil_moisture", "sensor.flora_moisture", "sensor.basil"])).toEqual(["sensor.basil"]);
  });
});

describe("plantReadings", () => {
  const all = ["battery", "temperature", "light", "conductivity", "humidity"] as const;
  it("reads the plant's device with its limits, and the battery behind it", () => {
    const list = plantReadings(hassOf(PLANT), "plant.fern", all);
    expect(list.map((r) => [r.kind, r.entity, r.level])).toEqual([
      ["light", "sensor.fern_illuminance", "low"],
      ["conductivity", "sensor.fern_conductivity", "high"],
      ["temperature", "sensor.fern_temperature", "ok"],
      ["battery", "sensor.flora_battery", "low"],
    ]);
  });
  it("shows nothing that was not asked for", () => {
    expect(plantReadings(hassOf(PLANT), "plant.fern", [])).toEqual([]);
  });
  it("reads a plain sensor's own device, but not a gateway of several", () => {
    const hass = hassOf([
      ["sensor.a_moisture", "40", { device_class: "moisture" }, "a"],
      ["sensor.a_battery", "80", { device_class: "battery" }, "a"],
      ["sensor.g1", "40", { device_class: "moisture" }, "g"],
      ["sensor.g2", "50", { device_class: "moisture" }, "g"],
      ["sensor.g_temperature", "5", { device_class: "temperature" }, "g"],
    ]);
    expect(plantReadings(hass, "sensor.a_moisture", all).map((r) => r.entity)).toEqual(["sensor.a_battery"]);
    expect(plantReadings(hass, "sensor.g1", all)).toEqual([]);
  });
  it("prefers the config's sensor and range", () => {
    const hass = hassOf([...PLANT, ["sensor.lux", "50", { unit_of_measurement: "lx" }]]);
    const [r] = plantReadings(hass, "plant.fern", ["light"], { entity: "plant.fern", light: "sensor.lux", light_min: 10, light_max: 100 });
    expect(r).toMatchObject({ entity: "sensor.lux", min: 10, max: 100, level: "ok" });
    expect(plantReadings(hassOf([["sensor.x", "unavailable"]]), "sensor.y", ["light"], { entity: "sensor.y", light: "sensor.x" })[0].level).toBe("unknown");
  });
  it("watches sensors and limits", () => {
    const ids = plantWatched(hassOf(PLANT), "plant.fern", ["light"]);
    expect(ids).toEqual(expect.arrayContaining(["sensor.fern_soil_moisture", "number.fern_min_moisture", "sensor.fern_illuminance", "number.fern_max_illuminance"]));
  });
});

describe("readingBar", () => {
  const r = { kind: "light" as const, entity: "x", unit: "lx", level: "ok" as const };
  it("puts the range in the middle and keeps the mark on the bar", () => {
    expect(readingBar({ ...r, value: 200, min: 100, max: 300 })).toEqual({ from: 0.25, to: 0.75, at: 0.5 });
    expect(readingBar({ ...r, value: 9000, min: 100, max: 300 })?.at).toBe(1);
  });
  it("needs both limits, except for a battery", () => {
    expect(readingBar({ ...r, value: 200, min: 100 })).toBeUndefined();
    expect(readingBar({ ...r, kind: "battery", value: 60, min: 20 })).toEqual({ from: 0.2, to: 1, at: 0.6 });
  });
});
