import { describe, expect, it, vi } from "vitest";
import type { HomeAssistant, M3EnergyCardConfig } from "../types";
import { energySeries, liveSeriesValue, stackUnit } from "./energy-stack";
import { fetchEnergyDays } from "./ha-statistics";

const sensor = (state: string, unit?: string, device_class?: string) => ({
  state,
  attributes: { unit_of_measurement: unit, device_class },
});
const home = (states: Record<string, ReturnType<typeof sensor>>, callWS = vi.fn()) =>
  ({ states, callWS }) as unknown as HomeAssistant;
const config = (c: Partial<M3EnergyCardConfig>) => ({ type: "custom:m3-energy-card", ...c }) as M3EnergyCardConfig;
const list = (...ids: string[]) => ids.map((entity) => ({ entity }));

describe("energySeries", () => {
  it("takes ids and objects, and drops rows still without a sensor", () => {
    const series = energySeries(config({ entities: ["sensor.a", { entity: "sensor.b", name: "B" }, { entity: "" }] }));
    expect(series).toEqual([{ entity: "sensor.a" }, { entity: "sensor.b", name: "B" }]);
  });

  it("is empty without a list, and in solar mode", () => {
    expect(energySeries(config({ entity: "sensor.a" }))).toEqual([]);
    expect(energySeries(config({ mode: "solar", entities: ["sensor.a"] }))).toEqual([]);
  });
});

describe("stackUnit", () => {
  it("adds Wh and kWh up in kWh", () => {
    const hass = home({ a: sensor("1", "Wh"), b: sensor("1", "kWh") });
    expect(stackUnit(hass, list("a", "b"))).toEqual({ unit: "kWh", volume: undefined });
  });

  it("converts volumes to the first one's unit", () => {
    const hass = home({ a: sensor("1", "L"), b: sensor("1", "m³") });
    expect(stackUnit(hass, list("a", "b"))).toEqual({ unit: "L", volume: "L" });
  });

  it("takes any other unit when all share it", () => {
    const hass = home({ a: sensor("1", "EUR"), b: sensor("1", "EUR") });
    expect(stackUnit(hass, list("a", "b")).conflict).toBeUndefined();
  });

  it("refuses volume beside energy", () => {
    const hass = home({ a: sensor("1", "m³"), b: sensor("1", "kWh") });
    expect(stackUnit(hass, list("a", "b")).conflict).toEqual(["m³", "kWh"]);
  });

  it("does not call a missing or unavailable sensor a conflict", () => {
    const hass = home({ a: sensor("1", "L"), b: sensor("unavailable") });
    expect(stackUnit(hass, list("a", "b", "gone"))).toEqual({ unit: "L", volume: "L" });
  });
});

describe("liveSeriesValue", () => {
  it("converts to kWh and to the stack's volume unit", () => {
    expect(liveSeriesValue(sensor("2500", "Wh") as never)).toBe(2.5);
    expect(liveSeriesValue(sensor("2", "m³") as never, "L")).toBe(2000);
  });

  it("is undefined where there is nothing to read", () => {
    expect(liveSeriesValue(sensor("unavailable", "kWh") as never)).toBeUndefined();
    expect(liveSeriesValue(undefined)).toBeUndefined();
  });
});

describe("statistics units", () => {
  const unitsAsked = async (unit: string, deviceClass: string, target?: string) => {
    const callWS = vi.fn().mockResolvedValue({ "sensor.x": [{ start: 0, state: 1 }] });
    await fetchEnergyDays(home({ "sensor.x": sensor("1", unit, deviceClass) }, callWS), "sensor.x", 3, "state", target);
    return callWS.mock.calls[0][0].units;
  };

  it("converts a gas meter that counts energy as energy", async () => {
    expect(await unitsAsked("Wh", "gas")).toEqual({ energy: "kWh" });
  });

  it("keeps a single volume meter in its own unit", async () => {
    expect(await unitsAsked("m³", "gas")).toEqual({ volume: "m³" });
  });

  it("asks for the stack's unit", async () => {
    expect(await unitsAsked("m³", "water", "L")).toEqual({ volume: "L" });
  });
});
