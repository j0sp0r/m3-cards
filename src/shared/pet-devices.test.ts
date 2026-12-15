import { describe, expect, it } from "vitest";
import { guessKind, planDevice, shortName } from "./pet-devices";

const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });

describe("planDevice: a PetKit feeder", () => {
  const p = "fresh_element_solo1";
  const states = {
    [`binary_sensor.${p}_food_level`]: st("on", { device_class: "problem" }),
    [`binary_sensor.${p}_battery_installed`]: st("off"),
    [`button.${p}_reset_desiccant`]: st("unknown"),
    [`button.${p}_cancel_manual_feed`]: st("unknown"),
    [`select.${p}_manual_feed`]: st("", { options: ["", "1/10th Cup (10g)", "1/5th Cup (20g)"] }),
    [`sensor.${p}_status`]: st("normal"),
    [`sensor.${p}_battery_status`]: st("unavailable"),
    [`sensor.${p}_error`]: st("no_error"),
    [`sensor.${p}_rssi`]: st("-59", { device_class: "signal_strength", unit_of_measurement: "dBm" }),
    [`sensor.${p}_times_dispensed`]: st("1"),
    [`sensor.${p}_planned`]: st("0", { unit_of_measurement: "g" }),
    [`sensor.${p}_dispensed`]: st("10", { unit_of_measurement: "g" }),
    [`sensor.${p}_manually_dispensed`]: st("10", { unit_of_measurement: "g" }),
    [`switch.${p}_child_lock`]: st("off"),
  };
  // As PetKit registers them: the status and the counts are diagnostic.
  const registry = Object.fromEntries(
    Object.keys(states).map((id) => [
      id,
      { device_id: "dev1", entity_category: /status|error|rssi|dispensed|planned/.test(id) ? "diagnostic" : undefined },
    ]),
  );
  const plan = planDevice({ device: "dev1" }, states, registry);

  it("is a feeder that feeds through its select", () => {
    expect(plan.kind).toBe("feeder");
    expect(plan.actions).toEqual([
      { entity: `select.${p}_manual_feed`, kind: "feed_select", options: ["1/10th Cup (10g)", "1/5th Cup (20g)"] },
    ]);
  });
  it("reads its status, its problem and today's counts", () => {
    expect(plan.status).toBe(`sensor.${p}_status`);
    expect(plan.problems).toEqual([`binary_sensor.${p}_food_level`]);
    expect(plan.stats).toEqual([`sensor.${p}_times_dispensed`, `sensor.${p}_dispensed`]);
  });
  it("leaves out what is excluded", () => {
    const less = planDevice({ device: "dev1", exclude: [`select.${p}_manual_feed`] }, states, registry);
    expect(less.actions).toEqual([]);
  });
});

describe("planDevice: a Litter-Robot", () => {
  const states = {
    "vacuum.lr4_litter_box": st("docked"),
    "sensor.lr4_waste_drawer": st("40", { unit_of_measurement: "%" }),
    "sensor.lr4_litter_level": st("90", { unit_of_measurement: "%" }),
    "sensor.lr4_pet_weight": st("4.2", { unit_of_measurement: "kg" }),
    "sensor.lr4_status_code": st("rdy"),
    "camera.lr4": st("idle"),
  };
  const plan = planDevice({ entities: Object.keys(states) }, states, undefined);
  it("cleans through its vacuum and shows its levels and camera", () => {
    expect(plan.kind).toBe("litter_box");
    expect(plan.status).toBe("vacuum.lr4_litter_box");
    expect(plan.actions).toEqual([{ entity: "vacuum.lr4_litter_box", kind: "clean" }]);
    expect(plan.levels).toEqual(["sensor.lr4_litter_level", "sensor.lr4_waste_drawer"]);
    expect(plan.camera).toBe("camera.lr4");
    expect(plan.stats).toEqual(["sensor.lr4_pet_weight"]);
  });
});

describe("guessKind and shortName", () => {
  it("guesses from the ids", () => {
    expect(guessKind(["sensor.purobot_times_used"])).toBe("litter_box");
    expect(guessKind(["sensor.eversweet_water_level"])).toBe("fountain");
    expect(guessKind(["light.x"])).toBe("other");
  });
  it("drops the device's name in front", () => {
    expect(shortName("FRESH ELEMENT SOLO1 Food level", "FRESH ELEMENT SOLO1", "x")).toBe("Food level");
    expect(shortName(undefined, "A", "x")).toBe("x");
  });
});
