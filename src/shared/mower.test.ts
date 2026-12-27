import { describe, expect, it } from "vitest";
import type { HassEntity, HomeAssistant } from "../types";
import { dayFrame, discoverMower, endOfToday, hoursOfDay, lastReport, mowerAnswered, mowerCall, mowerOffers, mowerPhase, mowerView, planReversed, weekSpans, type MowerSetup } from "./mower";
import { mowerHoldAutomation } from "./mower-automation";

const NOW = Date.parse("2026-06-16T13:20:00Z");
type Def = [state: string, attributes?: Record<string, unknown>, key?: string];

function home(defs: Record<string, Def>, platform = "test"): HomeAssistant {
  const states: Record<string, HassEntity> = {};
  const entities: Record<string, unknown> = {};
  for (const [id, [state, attributes = {}, key]] of Object.entries(defs)) {
    states[id] = { entity_id: id, state, attributes, last_changed: new Date(NOW - 600_000).toISOString(), last_updated: "" } as HassEntity;
    entities[id] = { entity_id: id, device_id: "d", translation_key: key, platform };
  }
  return { states, entities, config: { time_zone: "Europe/Berlin" } } as unknown as HomeAssistant;
}
const ALL = { supported_features: 7 };
const view = (defs: Record<string, Def>, c: MowerSetup = {}, platform?: string) => {
  const hass = home(defs, platform);
  return mowerView(hass, { entity: "lawn_mower.a", ...c }, discoverMower(hass, "lawn_mower.a"), NOW)!;
};

describe("mower states", () => {
  it("takes a state it does not know for moving: pause, no start", () => {
    expect(mowerPhase("doing_something")).toBe("unknown");
    expect(mowerOffers(view({ "lawn_mower.a": ["doing_something", ALL] }))).toEqual(["pause", "dock"]);
  });
  it("offers nothing after an error or out of reach", () => {
    expect(mowerOffers(view({ "lawn_mower.a": ["error", ALL] }))).toEqual([]);
    expect(mowerOffers(view({ "lawn_mower.a": ["escaped_digital_fence", ALL] }))).toEqual([]);
    expect(mowerOffers(view({ "lawn_mower.a": ["unavailable", ALL] }))).toEqual([]);
  });
  it("offers stop where there is no pause", () => {
    expect(mowerOffers(view({ "lawn_mower.a": ["mowing", { supported_features: 13 }] }))).toEqual(["stop", "dock"]);
  });
  it("can be paused on its way home", () => {
    expect(mowerOffers(view({ "lawn_mower.a": ["returning", ALL] }))).toEqual(["pause"]);
  });
  it("reads a vacuum in the terms of a mower", () => {
    const hass = home({ "vacuum.a": ["cleaning", { supported_features: 8192 + 4 + 16 }] });
    const v = mowerView(hass, { entity: "vacuum.a" }, {}, NOW)!;
    expect([v.phase, mowerOffers(v)]).toEqual(["mowing", ["pause", "dock"]]);
    expect(mowerCall(v, "dock")).toMatchObject({ domain: "vacuum", service: "return_to_base" });
  });
});

describe("answers", () => {
  it("a pause is answered by standing, not by any change", () => {
    expect(mowerAnswered("pause", view({ "lawn_mower.a": ["mowing", ALL] }))).toBe(false);
    expect(mowerAnswered("pause", view({ "lawn_mower.a": ["returning", ALL] }))).toBe(false);
    expect(mowerAnswered("pause", view({ "lawn_mower.a": ["paused", ALL] }))).toBe(true);
    expect(mowerAnswered("start", view({ "lawn_mower.a": ["docked", ALL] }))).toBe(false);
    expect(mowerAnswered("confirm", view({ "lawn_mower.a": ["error", ALL] }))).toBe(false);
  });
});

describe("the device", () => {
  const husqvarna: Record<string, Def> = {
    "lawn_mower.a": ["docked", ALL],
    "sensor.x_akku": ["64", { device_class: "battery", unit_of_measurement: "%" }],
    "sensor.x_naechster": ["2026-06-17T07:00:00+00:00", {}, "next_start_timestamp"],
    "sensor.x_work_area": ["Hinten", {}, "work_area"],
    "sensor.x_messer": ["130", { unit_of_measurement: "h" }, "cutting_blade_usage_time"],
    "switch.x_plan": ["on", {}, "enable_schedule"],
    "sensor.x_grund": ["park_override", {}, "restricted_reason"],
    "calendar.x": ["off"],
  };
  it("finds its parts by the integration's keys, whatever they are called", () => {
    const hass = home(husqvarna);
    const f = discoverMower(hass, "lawn_mower.a");
    expect(f).toMatchObject({ battery_entity: "sensor.x_akku", next_start_entity: "sensor.x_naechster", zone_entity: "sensor.x_work_area", schedule_switch: "switch.x_plan", plan_entity: "calendar.x" });
    // "work_area" ends in "area", and is not one.
    expect(f.area_entity).toBeUndefined();
  });
  it("Husqvarna: parks by itself, starts with a length", () => {
    const v = view(husqvarna, {}, "husqvarna_automower");
    expect(v.hold).toEqual({ until: Date.parse("2026-06-17T07:00:00Z"), state: "set" });
    expect(v.blades).toEqual({ hours: 130 });
    expect(mowerCall(v, "start", [], 2)).toEqual({ domain: "husqvarna_automower", service: "override_schedule", data: { duration: { hours: 2 }, override_mode: "mow" }, target: { entity_id: "lawn_mower.a" } });
  });
  it("a weather timer is not rain", () => {
    expect(view({ "lawn_mower.a": ["docked", ALL], "sensor.r": ["sensor", {}, "restricted_reason"] }).rain).toBeUndefined();
    expect(view({ "lawn_mower.a": ["rain_delayed", ALL], "sensor.r": ["40", { unit_of_measurement: "min" }, "rain_delay_remaining"] }).rain).toEqual({ minutes: 40 });
  });
  it("Worx: party mode on means that the plan is off", () => {
    const worx: Record<string, Def> = { "lawn_mower.a": ["docked", ALL], "switch.p": ["on", {}, "party_mode"] };
    expect(planReversed(home(worx), "switch.p")).toBe(true);
    expect(view(worx).plan).toBe("off");
  });
  it("a held plan that is on all the same is said", () => {
    const base: Record<string, Def> = { "lawn_mower.a": ["docked", ALL], "switch.p": ["off", {}, "enable_schedule"], "input_datetime.u": ["x", { timestamp: NOW / 1000 + 3600 }] };
    const c = { pause_entity: "input_datetime.u" };
    expect(view(base, c).hold?.state).toBe("set");
    expect(view({ ...base, "switch.p": ["on", {}, "enable_schedule"] }, c).hold?.state).toBe("against");
  });
  it("starts zones the way the integration wants it", () => {
    const zones = [
      { name: "A", area_entity: "switch.a" },
      { name: "B", area_entity: "switch.b" },
    ];
    const v = view({ "lawn_mower.a": ["docked", ALL] }, { zones });
    expect(v.multi).toBe(true);
    expect(mowerCall(v, "start", [v.zones[1]])).toMatchObject({ domain: "mammotion", data: { areas: ["switch.b"] } });
    const own = view({ "lawn_mower.a": ["docked", ALL] }, { zones: [{ name: "A" }] });
    expect(mowerCall(own, "start", own.zones)).toBeUndefined();
  });
});

describe("the day", () => {
  const zone = "Europe/Berlin";
  it("cuts stretches at midnight and counts in Home Assistant's zone", () => {
    const h = 3_600_000;
    expect(hoursOfDay([{ from: NOW - 4 * h, to: NOW - 2 * h }], 0, NOW, zone)).toEqual([[expect.closeTo(11.33, 1), expect.closeTo(13.33, 1)]]);
    expect(hoursOfDay([{ from: NOW, to: NOW + 20 * h }], 1, NOW, zone)[0][0]).toBe(0);
    expect(new Date(endOfToday(NOW, zone)).toISOString()).toBe("2026-06-16T22:00:00.000Z");
  });
  it("takes today and tomorrow from a weekly plan", () => {
    const week = Array.from({ length: 7 }, (_, d) => (d === 1 ? [{ id: 1, f: 9 * 3600, t: 11 * 3600 }] : d === 2 ? [{ id: 2, f: 8 * 3600, t: 9 * 3600 }] : [])) as never;
    const spans = weekSpans(week, NOW, zone);
    expect(hoursOfDay(spans, 0, NOW, zone)).toEqual([[9, 11]]);
    expect(hoursOfDay(spans, 1, NOW, zone)).toEqual([[8, 9]]);
    expect(dayFrame([[9, 11]], 15.3)).toEqual({ from: 8, to: 17, step: 2 });
  });
  it("knows what was last reported before it went silent", () => {
    expect(lastReport([{ state: "mowing", from: 1, to: 5 }, { state: "unavailable", from: 5, to: 9 }])).toEqual({ phase: "mowing", at: 5 });
  });
});

describe("the automation", () => {
  const words = { alias: "a", description: "d" };
  const h = { mower: "lawn_mower.a", plan: "switch.p", until: "input_datetime.u", winter: "input_boolean.w" };
  it("never starts the mower itself", () => {
    expect(JSON.stringify(mowerHoldAutomation(undefined, h, words))).not.toMatch(/start_mowing|vacuum\.start/);
  });
  it("switches party mode the other way round", () => {
    const text = JSON.stringify(mowerHoldAutomation(undefined, { ...h, plan: "switch.x_party_mode" }, words));
    expect(text.indexOf("turn_on")).toBeLessThan(text.indexOf("turn_off"));
  });
  it("takes nothing but plain ids", () => {
    expect(mowerHoldAutomation(undefined, { ...h, plan: "switch.p') }}{{" }, words)).toBeUndefined();
    expect(mowerHoldAutomation(undefined, { ...h, until: undefined }, words)).toBeUndefined();
    expect(JSON.stringify(mowerHoldAutomation(undefined, { ...h, winter: undefined }, words))).not.toContain("spring");
  });
});
