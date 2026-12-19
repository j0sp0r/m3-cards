import { describe, it, expect } from "vitest";
import { childPowerSensors, untrackedPower } from "./untracked-power";

describe("childPowerSensors", () => {
  it("maps a parent's power sensor to its children's", () => {
    const map = childPowerSensors([
      { stat: "sensor.main_energy", power: "sensor.main_power" },
      { stat: "sensor.tv_energy", power: "sensor.tv_power", parent: "sensor.main_energy" },
      { stat: "sensor.amp_energy", power: "sensor.amp_power", parent: "sensor.main_energy" },
      { stat: "sensor.fridge_energy", power: "sensor.fridge_power" },
    ]);
    expect(map.get("sensor.main_power")).toEqual(["sensor.tv_power", "sensor.amp_power"]);
    expect(map.has("sensor.fridge_power")).toBe(false);
  });

  it("skips children without a power sensor and parents without one", () => {
    const map = childPowerSensors([
      { stat: "sensor.main_energy" },
      { stat: "sensor.tv_energy", power: "sensor.tv_power", parent: "sensor.main_energy" },
      { stat: "sensor.other_energy", power: "sensor.other_power" },
      { stat: "sensor.lamp_energy", parent: "sensor.other_energy" },
    ]);
    expect(map.size).toBe(0);
  });

  it("only takes direct children, so a grandchild is not subtracted twice", () => {
    const map = childPowerSensors([
      { stat: "a", power: "pa" },
      { stat: "b", power: "pb", parent: "a" },
      { stat: "c", power: "pc", parent: "b" },
    ]);
    expect(map.get("pa")).toEqual(["pb"]);
    expect(map.get("pb")).toEqual(["pc"]);
  });
});

describe("untrackedPower", () => {
  it("subtracts the children", () => {
    expect(untrackedPower(300, [120, 80])).toBe(100);
  });
  it("never goes below zero", () => {
    expect(untrackedPower(100, [80, 40])).toBe(0);
  });
  it("counts an unavailable child as zero", () => {
    expect(untrackedPower(100, [NaN, 30])).toBe(70);
  });
});
