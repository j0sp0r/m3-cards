import { describe, expect, it, vi } from "vitest";
import { deleteGone, goneIds, missingEntries, readGone, withoutEntries } from "./gone-entity";

const st = (id: string, restored = false) => ({ entity_id: id, state: restored ? "unavailable" : "on", attributes: restored ? { restored: true } : {} });

function setup(entryState = "loaded", extra: object = {}) {
  const callWS = vi.fn(async (m: { type: string }) =>
    m.type === "config/entity_registry/get" ? { platform: "mqtt", config_entry_id: "e1" } : { config_entry: { state: entryState } },
  );
  const hass = {
    states: { "sensor.a": st("sensor.a", true), "sensor.b": st("sensor.b", true), "sensor.c": st("sensor.c", true), "sensor.d": st("sensor.d") },
    entities: { "sensor.a": { device_id: "gone" }, "sensor.b": { device_id: "gone" }, "sensor.c": { device_id: "half" }, "sensor.d": { device_id: "half" } },
    config: { state: "RUNNING" },
    user: { is_admin: true },
    callWS,
    ...extra,
  };
  return { hass: hass as never, callWS };
}

describe("goneIds", () => {
  it("is the whole device once none of it is provided, else the one entity", () => {
    const { hass } = setup();
    expect(goneIds(hass, "sensor.a")).toEqual(["sensor.a", "sensor.b"]);
    expect(goneIds(hass, "sensor.c")).toEqual(["sensor.c"]);
  });
});

describe("readGone", () => {
  it("offers what a loaded integration no longer provides", async () => {
    expect(await readGone(setup().hass, "sensor.a")).toEqual({ entityId: "sensor.a", platform: "mqtt", loaded: true, ids: ["sensor.a", "sensor.b"] });
  });

  it("says when the integration is not set up", async () => {
    expect((await readGone(setup("setup_retry").hass, "sensor.a"))?.loaded).toBe(false);
  });

  it("stays silent for what is there, for non-admins and while Home Assistant starts", async () => {
    expect(await readGone(setup().hass, "sensor.d")).toBeUndefined();
    expect(await readGone(setup("loaded", { user: { is_admin: false } }).hass, "sensor.a")).toBeUndefined();
    expect(await readGone(setup("loaded", { config: { state: "STARTING" } }).hass, "sensor.a")).toBeUndefined();
  });
});

describe("deleteGone", () => {
  it("leaves alone what came back in the meantime", async () => {
    const { hass, callWS } = setup();
    expect(await deleteGone(hass, ["sensor.a", "sensor.d"])).toBe(1);
    expect(callWS.mock.calls.map(([m]) => m)).toEqual([{ type: "config/entity_registry/remove", entity_id: "sensor.a" }]);
  });
});

describe("entries of a card's list", () => {
  const config = { type: "custom:m3-battery-card", entities: ["sensor.a", { entity: "sensor.old", name: "Old" }, "sensor.older", { name: "no entity" }] };

  it("finds the ones Home Assistant does not know, an unavailable one is known", () => {
    expect(missingEntries(setup().hass, config)).toEqual(["sensor.old", "sensor.older"]);
    expect(missingEntries(setup("loaded", { config: { state: "STARTING" } }).hass, config)).toEqual([]);
    expect(missingEntries(setup().hass, { entities: { a: 1 } })).toEqual([]);
  });

  it("removes only those", () => {
    expect(withoutEntries(config, ["sensor.old", "sensor.older"]).entities).toEqual(["sensor.a", { name: "no entity" }]);
  });
});
