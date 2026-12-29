import { describe, expect, it } from "vitest";
import { missingEntries, withoutEntries } from "./missing-entries";

const hass = (state = "RUNNING") => ({ states: { "sensor.a": { state: "unavailable" } }, config: { state } }) as never;
const config = { type: "custom:m3-battery-card", entities: ["sensor.a", { entity: "sensor.old", name: "Old" }, "sensor.older", { name: "no entity" }] };

describe("entries of a card's list", () => {
  it("finds the ones Home Assistant does not know, an unavailable one is known", () => {
    expect(missingEntries(hass(), config)).toEqual(["sensor.old", "sensor.older"]);
    expect(missingEntries(hass("STARTING"), config)).toEqual([]);
    expect(missingEntries(hass(), { entities: { a: 1 } })).toEqual([]);
  });

  it("removes only those", () => {
    expect(withoutEntries(config, ["sensor.old", "sensor.older"]).entities).toEqual(["sensor.a", { name: "no entity" }]);
  });
});
