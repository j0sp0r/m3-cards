import { describe, expect, it } from "vitest";
import type { HassEntity } from "../types";
import { heatingOn } from "./heating-on";

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes }) as unknown as HassEntity;

describe("heatingOn", () => {
  it("believes what the thermostat does, not its mode", () => {
    expect(heatingOn(st("climate.a", "heat", { hvac_action: "heating" }))).toBe(true);
    expect(heatingOn(st("climate.a", "heat", { hvac_action: "idle", temperature: 25, current_temperature: 19 }))).toBe(false);
    expect(heatingOn(st("climate.a", "off", { hvac_action: "off" }))).toBe(false);
  });
  it("without an action compares target and reading", () => {
    expect(heatingOn(st("climate.a", "heat", { temperature: 21, current_temperature: 19 }))).toBe(true);
    expect(heatingOn(st("climate.a", "heat", { temperature: 18, current_temperature: 19 }))).toBe(false);
    expect(heatingOn(st("climate.a", "off", { temperature: 21, current_temperature: 19 }))).toBe(false);
    expect(heatingOn(st("climate.a", "heat"))).toBe(false);
  });
  it("reads relays, valves and percentages", () => {
    expect(heatingOn(st("switch.pump", "on"))).toBe(true);
    expect(heatingOn(st("switch.pump", "off"))).toBe(false);
    expect(heatingOn(st("sensor.valve", "35"))).toBe(true);
    expect(heatingOn(st("sensor.valve", "0"))).toBe(false);
    expect(heatingOn(st("valve.x", "unavailable"))).toBe(false);
    expect(heatingOn(undefined)).toBe(false);
  });
});
