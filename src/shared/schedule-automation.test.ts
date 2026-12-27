import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import { planAutomation, planAutomationId, planAutomationState, sameAutomation, stepValue, valueRange, type SchedulePlan } from "./schedule-automation";

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });
const hass = {
  config: { unit_system: { temperature: "°C" } },
  states: Object.fromEntries(
    [
      st("climate.a", "heat", { hvac_modes: ["off", "heat"], min_temp: 5, max_temp: 30, target_temp_step: 0.5 }),
      st("climate.b", "off", { hvac_modes: ["off", "auto"], min_temp: 7, max_temp: 28, target_temp_step: 1 }),
      st("automation.x", "on", { id: "m3_schedule_plan_heat" }),
      st("automation.y", "unavailable", { id: "m3_schedule_plan_gone" }),
    ].map((s) => [s.entity_id, s]),
  ),
} as unknown as HomeAssistant;
interface Step {
  action: string;
  target: { entity_id: string | string[] };
  data: Record<string, unknown>;
  if?: unknown[];
  then: Step[];
  else: Step[];
}
interface Body extends Record<string, unknown> {
  triggers: unknown[];
  conditions: { conditions: unknown[] }[];
  actions: Step[];
}
const words = { alias: "A", description: "B" };
const build = (plan: Partial<SchedulePlan>) => planAutomation(hass, { entity: "schedule.heat", ...plan }, "temperature", words) as unknown as Body;

describe("the plan's automation", () => {
  it("leaves a thermostat that is off alone when it only lowers", () => {
    const [run] = build({ control_entities: ["climate.a"], control_rest: 17 }).actions;
    expect(run.then).toEqual([
      {
        if: [{ condition: "not", conditions: [{ condition: "state", entity_id: "climate.a", state: "off" }] }],
        then: [{ action: "climate.set_temperature", target: { entity_id: "climate.a" }, data: { temperature: "{{ wanted }}" }, continue_on_error: true }],
      },
    ]);
    expect(run.else[0].then[0].data).toEqual({ temperature: 17 });
  });
  it("switches on in a mode the thermostat has when it switches off outside", () => {
    const [run] = build({ control_entities: ["climate.a", "climate.b"], control_rest: "off" }).actions;
    expect(run.then.map((s) => s.data.hvac_mode ?? "t")).toEqual(["heat", "t", "auto", "t"]);
    expect(run.else.map((s) => s.data.hvac_mode)).toEqual(["off", "off"]);
  });
  it("switches the rest together, valves by their own action, and takes no windows for them", () => {
    const a = build({ control_entities: ["switch.a", "light.b", "valve.c"], control_windows: ["binary_sensor.w"] });
    expect(a.actions[0].then.map((s) => [s.action, s.target.entity_id])).toEqual([["homeassistant.turn_on", ["switch.a", "light.b"]], ["valve.open_valve", ["valve.c"]]]);
    expect(a.actions[0].else.map((s) => s.action)).toEqual(["homeassistant.turn_off", "valve.close_valve"]);
    expect(JSON.stringify(a)).not.toContain("binary_sensor.w");
  });
  it("waits for the windows and catches up when one closes", () => {
    const a = build({ control_entities: ["climate.a"], control_windows: ["binary_sensor.w"] });
    expect(a.triggers[2]).toEqual({ trigger: "state", entity_id: ["binary_sensor.w"], from: "on", to: "off", id: "window" });
    expect(a.conditions[2].conditions[0]).toMatchObject({ match: "any", state: "on" });
  });
  it("knows its own again, whatever the order of keys and the name", () => {
    const a = build({ control_entities: ["climate.a"] });
    const b = { ...Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(a))).reverse()), id: "x", alias: "Mine" };
    expect(sameAutomation(a, b)).toBe(true);
    expect(sameAutomation(a, build({ control_entities: ["climate.a"], control_value: 22 }))).toBe(false);
    expect(sameAutomation(undefined, a)).toBe(false);
  });
  it("is found by the plan, unless it was deleted", () => {
    expect(planAutomationId("schedule.heat")).toBe("m3_schedule_plan_heat");
    expect(planAutomationState(hass.states, "schedule.heat")?.entity_id).toBe("automation.x");
    expect(planAutomationState(hass.states, "schedule.gone")).toBeUndefined();
  });
});

describe("a value's range and steps", () => {
  it("is what every thermostat can do", () => {
    expect(valueRange(hass, { entity: "x", control_entities: ["climate.a", "climate.b"] }, "temperature")).toEqual({ min: 7, max: 28, step: 1 });
    expect(valueRange(hass, { entity: "x" }, "temperature")).toEqual({ min: 5, max: 35, step: 0.5 });
    expect(valueRange(hass, { entity: "x" }, "speed", 10).step).toBe(10);
  });
  it("steps onto the grid and stops at the ends", () => {
    const r = { min: 5, max: 30, step: 0.5 };
    expect(stepValue(21, 1, r)).toBe(21.5);
    expect(stepValue(21.3, 1, r)).toBe(21.5);
    expect(stepValue(21.3, -1, r)).toBe(21);
    expect(stepValue(30, 1, r)).toBe(30);
    expect(stepValue(0.3, -1, { min: 0, max: 1, step: 0.1 })).toBe(0.2);
  });
});
