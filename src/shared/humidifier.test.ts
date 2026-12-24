import { describe, expect, it, vi } from "vitest";
import { readHumidifier, setHumidityTarget } from "./humidifier";
import type { HomeAssistant } from "../types";

const hass = (states: Record<string, { state: string; attributes?: Record<string, unknown> }>): HomeAssistant =>
  ({
    states: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { entity_id: id, attributes: {}, ...s }])),
    callService: vi.fn(),
  }) as unknown as HomeAssistant;

const entity = "humidifier.cellar";

describe("readHumidifier", () => {
  it("takes everything off a humidifier entity", () => {
    const r = readHumidifier(
      hass({
        [entity]: {
          state: "on",
          attributes: { humidity: 50, current_humidity: 61, min_humidity: 35, max_humidity: 80, target_humidity_step: 5, action: "drying", device_class: "dehumidifier" },
        },
      }),
      { entity },
    );
    expect(r).toMatchObject({
      unavailable: false, on: true, kind: "dehumidifier", current: 61, target: 50, range: { min: 35, max: 80 }, step: 5, action: "drying",
    });
  });

  it("reads a switch with a number and a sensor beside it", () => {
    const h = hass({
      "switch.d": { state: "on" },
      "sensor.h": { state: "64.4" },
      "number.t": { state: "55", attributes: { min: 40, max: 70, step: 5 } },
    });
    const cfg = { entity: "switch.d", device_kind: "dehumidifier" as const, current_entity: "sensor.h", target_entity: "number.t" };
    expect(readHumidifier(h, cfg)).toMatchObject({ kind: "dehumidifier", current: 64.4, target: 55, range: { min: 40, max: 70 }, step: 5, action: "drying" });
    setHumidityTarget(h, cfg, 60);
    expect(h.callService).toHaveBeenCalledWith("number", "set_value", { value: 60, entity_id: "number.t" });
  });

  it("works out what it does when nothing says so", () => {
    const at = (state: string, current?: number, target?: number) =>
      readHumidifier(hass({ [entity]: { state, attributes: { humidity: target, current_humidity: current } } }), { entity }).action;
    expect(at("on", 40, 50)).toBe("humidifying");
    expect(at("on", 60, 50)).toBe("drying");
    expect(at("on", 50.4, 50)).toBe("idle");
    expect(at("on", undefined, 50)).toBe("idle");
    expect(at("off", 40, 50)).toBe("off");
  });

  it("lets the options win, and survives a range or step that cannot be", () => {
    const h = hass({ [entity]: { state: "on", attributes: { min_humidity: 35, max_humidity: 80, target_humidity_step: 5 } } });
    expect(readHumidifier(h, { entity, min_humidity: 40, max_humidity: 60, humidity_step: 2 })).toMatchObject({ range: { min: 40, max: 60 }, step: 2 });
    const odd = readHumidifier(h, { entity, min_humidity: 90, humidity_step: 0 });
    expect(odd.range.max).toBeGreaterThan(odd.range.min);
    expect(odd.step).toBe(1);
  });

  it("is unavailable without the entity, or while it is unknown", () => {
    expect(readHumidifier(hass({}), { entity })).toMatchObject({ unavailable: true, on: false, main: undefined });
    expect(readHumidifier(hass({ [entity]: { state: "unknown" } }), { entity }).unavailable).toBe(true);
  });

  it("sets the target on a humidifier through its own service", () => {
    const h = hass({ [entity]: { state: "on" } });
    setHumidityTarget(h, { entity }, 45);
    expect(h.callService).toHaveBeenCalledWith("humidifier", "set_humidity", { humidity: 45, entity_id: entity });
  });
});
