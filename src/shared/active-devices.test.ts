import { describe, expect, it } from "vitest";
import type { HomeAssistant, M3ActiveCardConfig } from "../types";
import { activeCandidates, activeItems, byRoom, devicePowerSensor, isActive, matchesGlob, switchable, totalWatts, usageOf } from "./active-devices";
import { groupCalls, offCall, restoreCalls } from "./active-off";

const NOW = Date.parse("2026-12-26T21:00:00Z");
const st = (id: string, state: string, attributes: Record<string, unknown> = {}, minutes = 5) => ({
  entity_id: id,
  state,
  attributes,
  last_changed: new Date(NOW - minutes * 60_000).toISOString(),
  last_updated: "",
});
const W = { device_class: "power", unit_of_measurement: "W" };

function home(pc = "85", extra: ReturnType<typeof st>[] = []): HomeAssistant {
  const list = [
    st("light.floor", "on", { brightness: 128, color_mode: "color_temp", color_temp_kelvin: 2700 }, 200),
    st("light.desk", "off"),
    st("switch.pc", "on", {}, 600),
    st("sensor.pc_power", pc, W),
    st("switch.monitor", "on"),
    st("sensor.monitor_power", "20", W),
    st("switch.strip_1", "on"),
    st("switch.strip_2", "on"),
    st("sensor.strip_power", "40", W),
    st("switch.lamp_relay", "on"),
    st("light.lamp", "on"),
    st("switch.pc_child_lock", "on"),
    st("switch.pc_indicator", "on"),
    ...extra,
  ];
  const e = (device_id: string, more = {}) => ({ device_id, labels: [], ...more });
  return {
    states: Object.fromEntries(list.map((s) => [s.entity_id, s])),
    entities: {
      "light.floor": e("d_floor", { labels: ["off"], area_id: "living" }),
      "light.desk": e("d_desk", { labels: ["off"], area_id: "office" }),
      "switch.pc": e("d_pc", { area_id: "office" }),
      "sensor.pc_power": e("d_pc"),
      "switch.pc_child_lock": e("d_pc", { entity_category: "config" }),
      "switch.pc_indicator": e("d_pc"),
      "switch.monitor": e("d_mon", { area_id: "office" }),
      "sensor.monitor_power": e("d_mon"),
      "switch.strip_1": e("d_strip"),
      "switch.strip_2": e("d_strip"),
      "sensor.strip_power": e("d_strip"),
      "switch.lamp_relay": e("d_lamp"),
      "light.lamp": e("d_lamp"),
    },
    devices: { d_pc: { labels: ["off"] }, d_strip: { labels: ["off"] }, d_lamp: { labels: ["off"] } },
    areas: {},
  } as unknown as HomeAssistant;
}
const cfg = (c: Partial<M3ActiveCardConfig>): M3ActiveCardConfig => ({ type: "custom:m3-active-card", ...c });
const ids = (h: HomeAssistant, c: M3ActiveCardConfig) => activeCandidates(h, c).map((x) => x.id);
const items = (h: HomeAssistant, c: M3ActiveCardConfig) => activeItems(h, c, activeCandidates(h, c), NOW);

describe("what the card watches", () => {
  it("is nothing without a list or a label", () => {
    expect(ids(home(), cfg({}))).toEqual([]);
  });
  it("takes labelled entities and devices, no settings, a device once, both sockets of a strip", () => {
    expect(ids(home(), cfg({ label: "off" })).sort()).toEqual(
      ["light.desk", "light.floor", "light.lamp", "switch.pc", "switch.strip_1", "switch.strip_2"].sort(),
    );
  });
  it("keeps what is listed by hand, and once", () => {
    expect(ids(home(), cfg({ entities: ["switch.lamp_relay", "light.lamp", "light.lamp"] }))).toEqual(["switch.lamp_relay", "light.lamp"]);
  });
  it("narrows and excludes", () => {
    expect(ids(home(), cfg({ label: ["off"], areas: ["office"] })).sort()).toEqual(["light.desk", "switch.pc"]);
    expect(ids(home(), cfg({ label: "off", domains: ["switch"], exclude: { entities: ["switch.strip_*"] } }))).toContain("switch.pc");
    expect(ids(home(), cfg({ label: "off", exclude: { entities: ["switch.strip_*"] } }))).not.toContain("switch.strip_1");
    expect(matchesGlob("switch.a*", "switchxab")).toBe(false);
  });
  it("gives a socket its own power sensor, never a strip's total", () => {
    expect(devicePowerSensor(home(), "switch.pc")).toBe("sensor.pc_power");
    expect(devicePowerSensor(home(), "switch.strip_1")).toBeUndefined();
  });
});

describe("on", () => {
  it("leaves out off, unavailable and idle players", () => {
    expect(isActive(st("switch.a", "unavailable"))).toBe(false);
    expect(isActive(st("media_player.a", "idle"))).toBe(false);
    expect(isActive(st("media_player.a", "idle"), ["idle"])).toBe(true);
    expect(isActive(st("climate.a", "heat"))).toBe(true);
    expect(isActive(st("climate.a", "off"))).toBe(false);
  });
});

describe("in use", () => {
  const pc = cfg({ entities: [{ entity: "switch.pc", in_use_above: 10 }] });
  const usage = (h: HomeAssistant, c: M3ActiveCardConfig) => usageOf(h, activeCandidates(h, c)[0], c);
  it("goes by the watts", () => {
    expect(usage(home("85"), pc)).toBe("used");
    expect(usage(home("1.9"), pc)).toBe("idle");
    expect(usage(home("10"), pc)).toBe("idle");
  });
  it("is unknown without a reading, and unasked without a threshold", () => {
    expect(usage(home("unavailable"), pc)).toBe("unknown");
    expect(usage(home(), cfg({ entities: ["switch.pc"] }))).toBeUndefined();
  });
  it("reads another device's meter", () => {
    const c = cfg({ entities: [{ entity: "switch.monitor", in_use_entity: "sensor.pc_power", in_use_above: 10 }] });
    expect(usage(home("85"), c)).toBe("used");
    expect(usage(home("1.9"), c)).toBe("idle");
  });
  it("takes the card's threshold for sockets, not for lamps", () => {
    expect(usage(home(), cfg({ in_use_above: 10, entities: ["switch.pc"] }))).toBe("used");
    expect(usage(home(), cfg({ in_use_above: 10, entities: [{ entity: "light.floor", power_entity: "sensor.pc_power" }] }))).toBeUndefined();
    expect(usage(home(), cfg({ in_use_above: 10, entities: [{ entity: "switch.pc", in_use_above: 0 }] }))).toBeUndefined();
  });
  it("keeps all off away from what is used, unknown or protected", () => {
    expect(items(home("85"), pc).map(switchable)).toEqual([false]);
    expect(items(home("1"), pc).map(switchable)).toEqual([true]);
    expect(items(home("unknown"), pc).map(switchable)).toEqual([false]);
    expect(items(home("1"), { ...pc, protected: ["switch.pc"] }).map(switchable)).toEqual([false]);
  });
});

describe("the list", () => {
  it("puts long on first, but not what is in use", () => {
    const c = cfg({ entities: ["switch.monitor", { entity: "switch.pc", in_use_above: 10 }, "light.floor"] });
    expect(items(home("85"), c).map((i) => [i.id, i.long])).toEqual([["light.floor", true], ["switch.monitor", false], ["switch.pc", false]]);
    expect(items(home("1"), c)[0].id).toBe("switch.pc");
    expect(items(home("1"), { ...c, long_on_minutes: { light: 0, switch: 0 } }).some((i) => i.long)).toBe(false);
  });
  it("adds up measured power only, a sensor once", () => {
    expect(totalWatts(items(home(), cfg({ entities: ["light.floor"] })))).toBeUndefined();
    const twice = cfg({ entities: ["switch.pc", { entity: "switch.monitor", power_entity: "sensor.pc_power" }] });
    expect(totalWatts(items(home("85"), twice))).toBe(85);
  });
  it("sorts rooms by how many, unassigned last", () => {
    const c = cfg({ entities: ["switch.strip_1", "light.floor", "switch.pc", "switch.monitor"] });
    expect(byRoom(items(home(), c), (a) => a, "en").map((r) => r.areaId)).toEqual(["office", "living", undefined]);
  });
});

describe("off and back", () => {
  it("groups by service", () => {
    const calls = ["light.a", "light.b", "switch.c"].map((id) => offCall(st(id, "on"))!);
    expect(groupCalls(calls).map((c) => [c.domain, c.ids])).toEqual([["light", ["light.a", "light.b"]], ["switch", ["switch.c"]]]);
  });
  it("knows what a player can do", () => {
    expect(offCall(st("media_player.a", "playing", { supported_features: 1 }))?.service).toBe("media_pause");
    expect(offCall(st("media_player.a", "playing", { supported_features: 257 }), "pause")?.service).toBe("media_pause");
    expect(offCall(st("media_player.a", "playing", { supported_features: 0 }))).toBeUndefined();
    expect(offCall(st("climate.a", "heat", { hvac_modes: ["heat"] }))).toBeUndefined();
  });
  it("restores brightness, colour, mode and temperature", () => {
    const back = (s: ReturnType<typeof st>) => restoreCalls(s, offCall(s)!).map((c) => [c.service, c.data]);
    expect(back(st("light.a", "on", { brightness: 128, color_mode: "color_temp", color_temp_kelvin: 2700, hs_color: [30, 50] }))).toEqual([["turn_on", { brightness: 128, color_temp_kelvin: 2700 }]]);
    expect(back(st("light.a", "on", { brightness: 9, color_mode: "hs", hs_color: [30, 50] }))).toEqual([["turn_on", { brightness: 9, hs_color: [30, 50] }]]);
    expect(back(st("climate.a", "heat", { temperature: 21 }))).toEqual([["set_hvac_mode", { hvac_mode: "heat" }], ["set_temperature", { temperature: 21 }]]);
    expect(back(st("media_player.a", "paused", { supported_features: 1 }))).toEqual([]);
    expect(back(st("media_player.a", "playing", { supported_features: 1 }))).toEqual([["media_play", {}]]);
  });
});
