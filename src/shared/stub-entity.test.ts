import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import { hasClass, heats, pickEntities, pickEntity } from "./stub-entity";

const hass = (states: Record<string, [string, Record<string, unknown>?]>, entities: Record<string, unknown> = {}) =>
  ({
    states: Object.fromEntries(Object.entries(states).map(([id, [state, attributes = {}]]) => [id, { entity_id: id, state, attributes }])),
    entities,
    devices: { d1: { area_id: "bath" } },
  }) as unknown as HomeAssistant;

describe("what a new card starts with", () => {
  it("skips what is out of reach, hidden or a setting", () => {
    const h = hass(
      { "light.a": ["unavailable"], "light.b": ["off"], "light.c": ["on"], "light.d": ["on"] },
      { "light.c": { hidden: true }, "light.d": { entity_category: "config" } },
    );
    expect(pickEntity(h, { domains: ["light"] })).toBe("light.b");
  });

  it("takes one out of reach rather than none", () => {
    expect(pickEntity(hass({ "light.a": ["unavailable"] }), { domains: ["light"] })).toBe("light.a");
  });

  it("weighs the first wish above the rest, then a room", () => {
    const h = hass(
      { "climate.fan": ["cool", { hvac_modes: ["cool"] }], "climate.x": ["heat", { hvac_modes: ["heat"] }], "climate.y": ["heat", { hvac_modes: ["heat"] }] },
      { "climate.fan": { area_id: "hall" }, "climate.y": { device_id: "d1" } },
    );
    expect(pickEntities(h, { domains: ["climate"], prefer: [heats], count: 3 })).toEqual(["climate.y", "climate.x", "climate.fan"]);
  });

  it("finds nothing without a match, on a bare Home Assistant too", () => {
    expect(pickEntity(hass({ "sensor.a": ["1"] }), { domains: ["sensor"], test: hasClass("energy") })).toBe("");
    expect(pickEntity(undefined, { domains: ["light"] })).toBe("");
  });
});
