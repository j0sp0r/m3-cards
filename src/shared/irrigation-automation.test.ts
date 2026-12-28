import { describe, expect, it } from "vitest";
import type { HassEntity, HomeAssistant } from "../types";
import { automationById, guardAutomation, guardId, planAutomationOf, planMinutes, runData, runScript, sameBody, toDuration, usableZones, type IrrigationPlan } from "./irrigation-automation";

const words = { alias: "A", description: "B" };
const plan = (more: Partial<IrrigationPlan> = {}): IrrigationPlan => ({
  zones: [
    { entity: "valve.a", timer: "timer.a", minutes: 20 },
    { entity: "switch.b", timer: "timer.b" },
  ],
  plan_entity: "schedule.garden",
  ...more,
});
const hass = { states: { "number.l": { entity_id: "number.l", state: "0", attributes: { unit_of_measurement: "s", max: 3600 } }, "number.m": { entity_id: "number.m", state: "0", attributes: { unit_of_measurement: "min" } } } } as unknown as HomeAssistant;

describe("which zones count", () => {
  it("takes only valves, switches and helpers, each once", () => {
    const got = usableZones([{ entity: "valve.a" }, { entity: "valve.a" }, { entity: "lock.door" }, { entity: "switch.x') }}{{" }, null, {}, { entity: "input_boolean.t", timer: "script.x" }]);
    expect(got.map((z) => z.entity)).toEqual(["valve.a", "input_boolean.t"]);
    expect(got[1].timer).toBeUndefined();
  });
  it("survives a config that is no list", () => expect(usableZones("x")).toEqual([]));
});

describe("the guard", () => {
  it("closes with the word of the valve's own domain", () => {
    const v = JSON.stringify(guardAutomation(hass, plan(), plan().zones[0], words));
    expect(v).toContain("valve.close_valve");
    expect(v).not.toContain("homeassistant.turn_off");
    const s = JSON.stringify(guardAutomation(hass, plan(), plan().zones[1], words));
    expect(s).toContain("homeassistant.turn_off");
    expect(s).not.toContain("valve.close_valve");
  });
  it("is woken by a restart and by a valve that comes back", () => {
    const { triggers } = guardAutomation(hass, plan(), plan().zones[0], words) as { triggers: { id: string }[] };
    expect(triggers.map((t) => t.id)).toEqual(["clock", "clock", "hand", "shut", "back", "start"]);
  });
  it("gives a valve opened by hand the longest run", () => {
    expect((guardAutomation(hass, plan({ max_minutes: 90 }), plan().zones[0], words).variables as { limit: string }).limit).toBe("01:30:00");
  });
  it("sets the device's own limit in its unit, within what it can take", () => {
    const body = (id: string) => JSON.stringify(guardAutomation(hass, plan(), { ...plan().zones[0], device_limit_entity: id }, words));
    expect(body("number.m")).toContain('"value":62');
    expect(body("number.l")).toContain('"value":3600');
    expect(JSON.stringify(guardAutomation(hass, plan(), plan().zones[0], words))).not.toContain("set_value");
  });
  it("is named after the valve", () => expect(guardId("valve.a")).toBe("m3_irrigation_valve_a"));
});

describe("a run", () => {
  it("tells the script valve, timer and duration", () => {
    const p = plan();
    expect(runData(p, [{ zone: p.zones[1], minutes: 5 }, { zone: { entity: "valve.c" }, minutes: 5 }])).toEqual({
      zones: [{ valve: "switch.b", timer: "timer.b", duration: "00:05:00" }],
      queue: ["timer.a", "timer.b"],
      parallel: false,
    });
  });
  it("is one script for every card", () => expect(JSON.stringify(runScript(words))).not.toContain("timer.a"));
  it("writes durations past an hour", () => expect(toDuration(3725)).toBe("01:02:05"));
});

describe("the plan", () => {
  it("runs all zones for their own time", () => {
    const body = planAutomationOf(plan(), words) as { triggers: unknown[]; conditions: unknown[]; actions: { data: { zones: { duration: string }[] } }[] };
    expect(body.triggers).toEqual([{ trigger: "state", entity_id: "schedule.garden", from: "off", to: "on" }]);
    expect(body.conditions).toEqual([]);
    expect(body.actions[0].data.zones.map((z) => z.duration)).toEqual(["00:20:00", "00:10:00"]);
  });
  it("starts at a time when that is what was chosen", () => {
    expect(planAutomationOf(plan({ plan_entity: "input_datetime.t" }), words).triggers).toEqual([{ trigger: "time", at: "input_datetime.t" }]);
  });
  it("asks about winter, the pause and rain", () => {
    const c = planAutomationOf(plan({ winter_entity: "input_boolean.w", pause_entity: "input_datetime.p", rain_sensor: "binary_sensor.r", rain_entity: "sensor.mm", rain_skip: 3 }), words).conditions as Record<string, string>[];
    expect(c).toHaveLength(4);
    expect(c[1].value_template).toContain("input_datetime.p");
    expect(c[3].value_template).toContain("< 3");
  });
  it("multiplies by a factor, and by nothing it cannot read", () => {
    const by = (state: string, unit?: string) =>
      planMinutes({ "sensor.f": { entity_id: "sensor.f", state, attributes: { unit_of_measurement: unit } } as unknown as HassEntity }, { entity: "valve.a", minutes: 20, factor_entity: "sensor.f" }, 45);
    expect([by("0.5"), by("1.52"), by("0"), by("-1"), by("9"), by("80", "%")]).toEqual([10, 30, 0, 0, 45, 16]);
    expect([by("unavailable"), by(""), by("nan")]).toEqual([20, 20, 20]);
  });
  it("asks for the factor when it begins, and stays as it was without one", () => {
    const zones = (p: IrrigationPlan) => (planAutomationOf(p, words) as { actions: { data: { zones: unknown } }[] }).actions[0].data.zones;
    expect(Array.isArray(zones(plan()))).toBe(true);
    const got = zones(plan({ zones: [{ ...plan().zones[0], factor_entity: "sensor.f" }, plan().zones[1]] }));
    expect(got).toContain('"factor":"sensor.f"');
    expect(got).toContain('"timer":"timer.b","minutes":10,"factor":""');
    expect(Array.isArray(zones(plan({ zones: [{ ...plan().zones[0], factor_entity: "sensor.x') }}{{ 1" }] })))).toBe(true);
  });
  it("lets no template in through an entity", () => {
    expect(planAutomationOf(plan({ rain_entity: "sensor.x') }}{{ 1" }), words).conditions).toEqual([]);
  });
});

describe("what is there already", () => {
  const st = (state: string) => ({ "automation.x": { entity_id: "automation.x", state, attributes: { id: "m3" } } as unknown as HassEntity });
  it("ignores an automation left over in the registry", () => {
    expect(automationById(st("on"), "m3")).toBeDefined();
    expect(automationById(st("unavailable"), "m3")).toBeUndefined();
  });
  it("compares what a body does, not its name or the order of its keys", () => {
    const a = planAutomationOf(plan(), words);
    expect(sameBody(a, Object.fromEntries(Object.entries({ ...a, alias: "other" }).reverse()))).toBe(true);
    expect(sameBody(a, planAutomationOf(plan({ parallel: true }), words))).toBe(false);
    expect(sameBody(a, undefined)).toBe(false);
  });
});
