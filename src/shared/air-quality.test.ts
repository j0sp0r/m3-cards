import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import {
  airAdvice,
  airKindOf,
  airLevelOf,
  airLimits,
  airPlaces,
  byWorst,
  coAlarm,
  coLimits,
  coSilent,
  hourLevels,
  levelSince,
  minutesUntilGood,
  readAirRoom,
  readOutside,
  unitFactor,
  uses112,
  type AirMemory,
  type AirRoom,
  type AirSetup,
} from "./air-quality";
import { airNotifyParts, coNotifyParts } from "./air-quality-notify";

const NOW = Date.parse("2026-01-11T21:40:00Z");
const MIN = 60_000;
const ago = (m: number): string => new Date(NOW - m * MIN).toISOString();
type S = [string, Record<string, unknown>?, number?];

/** `area:` in the attributes puts an entity into a room. */
function home(states: Record<string, S>, extra: Record<string, unknown> = {}): HomeAssistant {
  const entities: Record<string, unknown> = {};
  const out: Record<string, unknown> = {};
  for (const [id, [state, a = {}, since = 60]] of Object.entries(states)) {
    const { area, device, category, hidden, ...attributes } = a;
    entities[id] = { area_id: area, device_id: device, entity_category: category, hidden };
    out[id] = { entity_id: id, state, attributes, last_changed: ago(since), last_updated: ago(since) };
  }
  return { states: out, entities, devices: {}, areas: { bed: { name: "Bedroom" }, living: { name: "Living room" }, balcony: { name: "Balcony" } }, config: {}, ...extra } as unknown as HomeAssistant;
}
const co2 = (v: number | string, area = "bed"): S => [String(v), { device_class: "carbon_dioxide", unit_of_measurement: "ppm", area }];
const pm = (v: number | string, area = "bed"): S => [String(v), { device_class: "pm25", unit_of_measurement: "μg/m³", area }];
const memory = (): AirMemory => ({ levels: new Map(), means: new Map() });
const rooms = (hass: HomeAssistant, setup: AirSetup = {}, m = memory()): AirRoom[] => airPlaces(hass, setup).map((p) => readAirRoom(hass, p, setup, m, NOW));
const advise = (hass: HomeAssistant, setup: AirSetup = {}, steps?: { t: number; v: number }[]) => airAdvice(rooms(hass, setup)[0], readOutside(hass, setup), setup, { steps }, NOW);

describe("units", () => {
  it("reads both micro signs, and converts to the base unit", () => {
    expect(unitFactor("pm25", "μg/m³")).toBe(1);
    expect(unitFactor("pm25", "µg/m³")).toBe(1);
    expect(unitFactor("volatile_organic_compounds", "mg/m³")).toBe(1000);
    expect(unitFactor("radon", "pCi/L")).toBe(37);
    expect(unitFactor("carbon_monoxide", "ppb")).toBe(0.001);
    expect(35 * unitFactor("carbon_monoxide", "mg/m³")!).toBeCloseTo(30, 0);
  });
  it("never turns VOC in ppb into micrograms", () => {
    expect(unitFactor("volatile_organic_compounds", "ppb")).toBeUndefined();
    expect(unitFactor("volatile_organic_compounds_parts", "µg/m³")).toBeUndefined();
  });
});

describe("rooms", () => {
  it("puts sensors into their rooms, a VOC index by its name", () => {
    const hass = home({
      "sensor.a": co2(700),
      "sensor.t_pm25": pm(3, "living"),
      "sensor.t_voc_index": ["48", { area: "living", device: "d" }],
      "sensor.t_humidity": ["57", { device_class: "humidity", area: "living", device: "d" }],
      "sensor.other_humidity": ["40", { device_class: "humidity", area: "living" }],
      "sensor.bath": ["60", { device_class: "humidity", area: "balcony" }],
    });
    const found = airPlaces(hass, {});
    expect(found.map((p) => p.name)).toEqual(["Bedroom", "Living room"]);
    expect(found[1].sensors.map((s) => s.kind)).toEqual(["pm25", "voc_index", "humidity"]);
  });
  it("leaves out hidden, diagnostic and excluded ones, and takes only windows for windows", () => {
    const hass = home({
      "sensor.a": co2(700),
      "sensor.h": ["1", { device_class: "pm25", area: "bed", hidden: true }],
      "sensor.d": ["1", { device_class: "pm10", area: "bed", category: "diagnostic" }],
      "sensor.o": pm(50, "balcony"),
      "binary_sensor.w": ["on", { device_class: "window", area: "bed" }],
      "binary_sensor.door": ["on", { device_class: "door", area: "bed" }],
    });
    const found = airPlaces(hass, { exclude_area: ["balcony"] });
    expect(found).toHaveLength(1);
    expect(found[0].sensors).toHaveLength(1);
    expect(found[0].windows).toEqual(["binary_sensor.w"]);
  });
  it("lets a configured room keep what was found and change the rest", () => {
    const hass = home({ "sensor.a": co2(700), "sensor.b": pm(3, "living"), "sensor.x": ["9", {}] });
    const found = airPlaces(hass, { rooms: [{ area: "living", name: "Lounge", window: "binary_sensor.terrace", purifier: "fan.p" }, { name: "Shed", sensors: [{ entity: "sensor.x", kind: "pm10" }] }] });
    expect(found.map((p) => p.name)).toEqual(["Lounge", "Shed", "Bedroom"]);
    expect(found[0]).toMatchObject({ windows: ["binary_sensor.terrace"], purifier: "fan.p", sensors: [{ entity: "sensor.b" }] });
    expect(airPlaces(hass, { auto_discover: false, rooms: [{ area: "living" }] }).map((p) => p.name)).toEqual(["Living room"]);
  });
  it("counts a CO detector without a room, and one that the filter does not name", () => {
    const hass = home({ "sensor.a": co2(700), "binary_sensor.co": ["off", { device_class: "carbon_monoxide", friendly_name: "Boiler" }], "binary_sensor.co2": ["off", { device_class: "carbon_monoxide", area: "living" }] });
    expect(airPlaces(hass, { include_area: ["bed"] }).map((p) => p.name).sort()).toEqual(["Bedroom", "Boiler", "Living room"]);
  });
  it("knows a kind only by class or by that name", () => {
    expect(airKindOf(home({ "sensor.voc": ["5"] }).states["sensor.voc"])).toBeUndefined();
    expect(airKindOf(home({ "sensor.x_voc_index_2": ["5"] }).states["sensor.x_voc_index_2"])).toBe("voc_index");
  });
});

describe("levels", () => {
  it("is good up to a limit and leaves a level only 5 % below it", () => {
    const l = { good: 1000, bad: 2000 };
    expect([1000, 1001, 2000, 2001].map((v) => airLevelOf(v, l))).toEqual([0, 1, 1, 2]);
    expect(airLevelOf(1970, l, 2)).toBe(2);
    expect(airLevelOf(1890, l, 2)).toBe(1);
    expect(airLevelOf(960, l, 1)).toBe(1);
    expect(airLevelOf(940, l, 1)).toBe(0);
  });
  it("judges nothing without a limit, unless one is set", () => {
    expect(airLimits("pm1", {})).toBeUndefined();
    expect(airLimits("volatile_organic_compounds_parts", {})).toBeUndefined();
    expect(airLimits("pm1", { thresholds: { pm1: { good: 10 } } })).toEqual({ good: 10, bad: Infinity });
    expect(airLimits("carbon_monoxide", { thresholds: { carbon_monoxide: { good: 90 } } })).toBeUndefined();
  });
  it("leads with the worst value, and never with humidity", () => {
    const hass = home({ "sensor.a": co2(1200), "sensor.b": pm(40), "sensor.h": ["95", { device_class: "humidity", area: "bed" }] });
    expect(rooms(hass)[0].lead?.kind).toBe("pm25");
  });
  it("lets an index lead only when it says something", () => {
    const at = (index: string) => rooms(home({ "sensor.a": co2(500), "sensor.voc_index": [index, { area: "bed" }] }))[0].lead?.kind;
    expect([at("110"), at("180")]).toEqual(["carbon_dioxide", "voc_index"]);
  });
  it("does not call a silent sensor good", () => {
    const hass = home({ "sensor.a": co2("unavailable"), "sensor.b": pm(3, "living") });
    const all = rooms(hass);
    expect(all[0]).toMatchObject({ level: undefined, values: [{ trouble: "gone" }] });
    expect([...all].sort(byWorst)[0].name).toBe("Living room");
  });
  it("takes a value for old only with proof", () => {
    const base = home({ "sensor.a": co2(700) });
    const st = base.states["sensor.a"] as unknown as Record<string, unknown>;
    st.last_changed = st.last_updated = ago(600);
    expect(rooms(base)[0].level).toBe(0);
    st.last_reported = ago(600);
    expect(rooms(base)[0].values[0].trouble).toBe("stale");
    expect(advise(base)).toMatchObject({ verb: "stale", n: NOW - 600 * MIN });
  });
  it("judges radon by its mean", () => {
    const hass = home({ "sensor.r": ["400", { device_class: "radon", unit_of_measurement: "Bq/m³", area: "bed" }] });
    const m = memory();
    expect(rooms(hass, {}, m)[0].level).toBeUndefined();
    m.means.set("sensor.r", 120);
    expect(rooms(hass, {}, m)[0].level).toBe(1);
  });
});

describe("carbon monoxide", () => {
  const co = (v: number): S => [String(v), { device_class: "carbon_monoxide", unit_of_measurement: "ppm", area: "bed" }];
  it("warns from 9, alarms from 30, and is never good", () => {
    const at = (v: number, setup: AirSetup = {}) => {
      const hass = home({ "sensor.co": co(v), "sensor.a": co2(500) });
      return coAlarm(hass, rooms(hass, setup), setup);
    };
    expect(at(8.9)).toBeUndefined();
    expect(at(9)).toMatchObject({ severe: false });
    expect(at(30)).toMatchObject({ severe: true });
    expect(rooms(home({ "sensor.co": co(0) }))[0].level).toBeUndefined();
  });
  it("lets the limits only be lowered", () => {
    expect(coLimits({ co_warn: 50, co_alarm: 200 })).toEqual({ warn: 9, alarm: 30 });
    expect(coLimits({ co_warn: 5, co_alarm: 20 })).toEqual({ warn: 5, alarm: 20 });
    expect(coLimits({ co_alarm: 6 })).toEqual({ warn: 6, alarm: 6 });
  });
  it("hears a detector, and says when it is silent", () => {
    const on = home({ "binary_sensor.co": ["on", { device_class: "carbon_monoxide", area: "bed" }] });
    expect(coAlarm(on, rooms(on), {})).toMatchObject({ severe: true });
    const gone = home({ "binary_sensor.co": ["unavailable", { device_class: "carbon_monoxide", area: "bed" }] });
    expect(coSilent(gone, rooms(gone))).toBe(true);
    expect(coSilent(on, rooms(on))).toBe(false);
  });
  it("keeps an old value that was dangerous", () => {
    const hass = home({ "sensor.co": co(48) });
    Object.assign(hass.states["sensor.co"], { last_changed: ago(600), last_updated: ago(600), last_reported: ago(600) });
    expect(coAlarm(hass, rooms(hass), {})).toMatchObject({ severe: true });
  });
  it("names 112 only where it is the number", () => {
    expect(uses112({ config: { country: "DE" } } as unknown as HomeAssistant)).toBe(true);
    expect(uses112({ config: { country: "US" } } as unknown as HomeAssistant)).toBe(false);
    expect(uses112({ config: {} } as unknown as HomeAssistant)).toBe(false);
  });
});

describe("advice", () => {
  const window = (minutes: number): S => ["on", { device_class: "window", area: "bed" }, minutes];
  const out = (v: number, t = 6): Record<string, S> => ({ "sensor.op": [String(v), { unit_of_measurement: "µg/m³" }], "sensor.ot": [String(t), { unit_of_measurement: "°C" }] });
  const outdoor = { outdoor: { pm25: "sensor.op", temperature: "sensor.ot" } };
  it("airs for carbon dioxide", () => {
    expect(advise(home({ "sensor.a": co2(2100) }))).toMatchObject({ verb: "now", reason: "level", level: 2 });
    expect(advise(home({ "sensor.a": co2(1200) }))).toMatchObject({ verb: "soon" });
    expect(advise(home({ "sensor.a": co2(600) }))).toMatchObject({ verb: "good" });
  });
  it("keeps it short in frost, heat and dust, and waits in the heat", () => {
    const at = (v: number, o: Record<string, S>) => advise(home({ "sensor.a": co2(v), ...o }), outdoor);
    expect(at(1200, out(5, -8))).toMatchObject({ verb: "short", n: -8 });
    expect(at(1200, out(5, 34))).toMatchObject({ verb: "later" });
    expect(at(2100, out(5, 34))).toMatchObject({ verb: "short" });
    expect(at(2100, out(44))).toMatchObject({ verb: "short", reason: "dirty_outside", kind: "pm25" });
  });
  it("does not air fine dust in from outside", () => {
    const fan = { rooms: [{ area: "bed", purifier: "fan.p" }] };
    const at = (o: Record<string, S>, setup: AirSetup) => advise(home({ "sensor.b": pm(40), "fan.p": ["off"], ...o }), setup);
    expect(at(out(52), outdoor)).toMatchObject({ verb: "keep_shut", n: 52 });
    expect(at(out(52), { ...outdoor, ...fan })).toMatchObject({ verb: "purify", reason: "not_with_outside" });
    expect(at({}, {})).toMatchObject({ verb: "source" });
    expect(at(out(5), outdoor)).toMatchObject({ verb: "now" });
  });
  it("with the window open says whether it works", () => {
    const fall = Array.from({ length: 12 }, (_, i) => ({ t: NOW - (11 - i) * MIN, v: 430 + 1200 * Math.exp(-0.09 * i) }));
    const last = Math.round(fall[11].v);
    expect(last).toBeLessThan(1000);
    const early = [{ t: NOW - 60 * MIN, v: 1630 }, ...fall.slice(0, 7).map((p) => ({ ...p, t: p.t + 5 * MIN }))];
    const hass = home({ "sensor.a": co2(Math.round(early[7].v)), "binary_sensor.w": window(7) });
    const a = advise(hass, {}, early);
    expect(a).toMatchObject({ verb: "better", reason: "falling_until", works: true });
    expect(a.n).toBeGreaterThanOrEqual(1);
    expect(a.n).toBeLessThan(4);
    expect(advise(home({ "sensor.a": co2(1500), "binary_sensor.w": window(1) }))).toMatchObject({ verb: "airing" });
    expect(advise(home({ "sensor.a": co2(1500), "binary_sensor.w": window(20) }), {}, [{ t: NOW - 60 * MIN, v: 1500 }])).toMatchObject({ verb: "wider" });
    expect(advise(home({ "sensor.a": co2(700), "binary_sensor.w": window(20) }))).toMatchObject({ verb: "can_shut" });
    expect(advise(home({ "sensor.b": pm(40), "binary_sensor.w": window(20), ...out(58) }), outdoor)).toMatchObject({ verb: "shut", n: 58 });
  });
  it("gives no time that the readings do not carry", () => {
    const [room] = rooms(home({ "sensor.a": co2(1500), "binary_sensor.w": window(12) }));
    expect(minutesUntilGood(room, [1500, 1800, 1400, 1700, 1500].map((v, i) => ({ t: NOW - (10 - 2 * i) * MIN, v })), NOW)).toBeUndefined();
    expect(minutesUntilGood(room, [{ t: NOW - 5 * MIN, v: 1700 }], NOW)).toBeUndefined();
  });
  it("counts how long it has been like this", () => {
    const steps = [700, 1100, 1300, 2100].map((v, i) => ({ t: NOW - (40 - 10 * i) * MIN, v }));
    expect(levelSince(steps, { good: 1000, bad: 2000 }, 1, NOW)).toBe(NOW - 30 * MIN);
    expect(levelSince(steps.slice(1), { good: 1000, bad: 2000 }, 1, NOW)).toBeUndefined();
  });
  it("reads a weather entity in Fahrenheit", () => {
    const hass = home({ "weather.home": ["sunny", { temperature: 14, temperature_unit: "°F" }] });
    expect(readOutside(hass, { outdoor: { temperature: "weather.home" } }).temperature).toBeCloseTo(-10);
  });
});

describe("the day", () => {
  it("takes the worst value of an hour, and now for the last", () => {
    const [room] = rooms(home({ "sensor.a": co2(2100), "sensor.b": pm(3) }));
    const means = new Map([["sensor.a", [900, 1200, null, 700]], ["sensor.b", [40, 2, null, 2]]]);
    expect(hourLevels(room, means, 4)).toEqual([2, 1, undefined, 2]);
  });
});

describe("messages", () => {
  const texts = { message: "Air {room}. {kind} above {limit} for {min} min.", kind: (k: string) => k, number: String };
  const hass = home({ "sensor.a": co2(700), "sensor.v": ["48", { area: "bed" }], "binary_sensor.w": ["off", { device_class: "window", area: "bed" }], "sensor.co": ["0", { device_class: "carbon_monoxide", unit_of_measurement: "mg/m³", area: "living" }], "binary_sensor.co": ["off", { device_class: "carbon_monoxide", area: "bed" }] });
  it("watches the bad limit, with the window shut, outside the quiet hours", () => {
    const n = airNotifyParts(hass, airPlaces(hass, {}), {}, { minutes: 15, from: "22:00:00", to: "07:00:00", texts })!;
    expect(n.triggers).toEqual([{ trigger: "numeric_state", entity_id: "sensor.a", above: 2000, for: { minutes: 15 }, id: "air_0" }]);
    expect(n.variables).toMatchObject({ texts: { air_0: "Air Bedroom. carbon_dioxide above 2000 ppm for 15 min." }, windows: { air_0: ["binary_sensor.w"] } });
    expect(n.conditions[0]).toEqual({ condition: "time", after: "07:00:00", before: "22:00:00" });
  });
  it("lets no template through a room's name", () => {
    const n = airNotifyParts(hass, [{ key: "x", name: "{{ now() }}", sensors: [{ entity: "sensor.a", kind: "carbon_dioxide" }], windows: [], detectors: [] }], {}, { minutes: 5, texts })!;
    expect(JSON.stringify(n.variables)).not.toContain("{{");
  });
  it("watches carbon monoxide in the sensor's unit, without waiting", () => {
    const n = coNotifyParts(hass, airPlaces(hass, {}), {})!;
    expect(n.triggers).toHaveLength(3);
    expect(n.triggers.every((t) => !("for" in t))).toBe(true);
    const level = n.triggers.find((t) => t.trigger === "numeric_state")!.above as number;
    expect(level).toBeCloseTo(34.93, 1);
    expect(coNotifyParts(home({ "sensor.a": co2(700) }), airPlaces(hass, { exclude_area: ["bed", "living"] }), {})).toBeUndefined();
  });
});
