import { describe, expect, it } from "vitest";
import type { HassEntity } from "../types";
import { FanDraft, airLevel, fanLevel, fanPresetIcon, fanPresetKind, levelPercentage, prettyPreset, readFan, snapFan, stepFan } from "./fan";
import { coastPath, rotorRate, rotorShape } from "./rotor";

const fan = (state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id: "fan.a", state, attributes }) as unknown as HassEntity;

describe("reading a fan", () => {
  it("shows only what the device can do", () => {
    const r = readFan(fan("on", { supported_features: 1 | 8, percentage: 66, percentage_step: 100 / 3, preset_modes: ["auto"], oscillating: false }));
    expect(r).toMatchObject({ on: true, canSpeed: true, canOscillate: false, canDirection: false, steps: 3, percentage: 66, presets: ["auto"] });
    // Preset names without the feature are not usable.
    expect(readFan(fan("on", { supported_features: 1, preset_modes: ["auto"] })).presets).toEqual([]);
  });

  it("has no speed when the device names none", () => {
    expect(readFan(fan("on", { supported_features: 9, percentage: null, preset_mode: "auto" })).percentage).toBeUndefined();
    expect(readFan(fan("on", { supported_features: 9, percentage: 0 })).percentage).toBeUndefined();
  });

  it("is unavailable without a state", () => {
    expect(readFan(undefined).unavailable).toBe(true);
    expect(readFan(fan("unavailable")).unavailable).toBe(true);
  });
});

describe("speeds", () => {
  // Home Assistant turns a percentage back into a speed by rounding up.
  const inCore = (pct: number, steps: number): number => Math.ceil((pct * steps) / 100);
  it("sends a percentage that Home Assistant reads as the same speed", () => {
    for (let steps = 1; steps <= 100; steps++)
      for (let level = 0; level <= steps; level++) {
        const pct = levelPercentage(level, steps);
        expect(inCore(pct, steps), `${level}/${steps}`).toBe(level);
        expect(fanLevel(pct, steps)).toBe(level);
      }
  });

  it("takes a rounded-up percentage for the speed it is", () => {
    expect(fanLevel(67, 3)).toBe(2);
    expect(fanLevel(17, 6)).toBe(1);
  });

  it("snaps a position and steps by key", () => {
    expect(snapFan(0.6, 3)).toBe(66);
    expect(snapFan(-1, 3)).toBe(0);
    expect(snapFan(0.424, 100)).toBe(42);
    expect(stepFan(33, 1, 3)).toBe(66);
    expect(stepFan(40, 1, 100)).toBe(45);
    expect(stepFan(3, -1, 100)).toBe(0);
  });
});

describe("what was sent", () => {
  const at = (percentage: number) => readFan(fan("on", { supported_features: 1, percentage, percentage_step: 1 }));

  it("late echoes of a drag do not pull the handle back", () => {
    const d = new FanDraft(4000);
    d.set({ percentage: 80 }, 0);
    expect(d.apply(at(40), 100).percentage).toBe(80);
    expect(d.apply(at(60), 200).percentage).toBe(80);
    expect(d.apply(at(80), 300).percentage).toBe(80);
    // Confirmed: from here on the device is right again.
    expect(d.apply(at(50), 400).percentage).toBe(50);
  });

  it("gives up after a while", () => {
    const d = new FanDraft(4000);
    d.set({ on: false }, 0);
    expect(d.apply(at(40), 3999).on).toBe(false);
    expect(d.apply(at(40), 4000).on).toBe(true);
  });
});

describe("presets and air", () => {
  it("knows the common names in any spelling", () => {
    expect(fanPresetKind("Sleep_Mode")).toBe("sleep");
    expect(fanPresetKind("Nature")).toBe("nature");
    expect(fanPresetKind("Automation X")).toBeUndefined();
    expect(fanPresetIcon("Automation X")).toBe("mdi:tune-variant");
    expect(prettyPreset("anti_mould")).toBe("Anti mould");
  });
  it("puts a reading in its band", () => {
    expect([12, 13, 35, 36].map((v) => airLevel(v, 12, 35))).toEqual(["good", "moderate", "moderate", "bad"]);
  });
});

describe("the rotor", () => {
  it("every shape has the same points, inside the box", () => {
    for (const s of [0, 0.2, 0.5, 1]) {
      const nums = [...rotorShape(s).matchAll(/(-?[\d.]+)%/g)].map((m) => Number(m[1]));
      expect(nums).toHaveLength(192);
      expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...nums)).toBeLessThanOrEqual(100);
    }
  });
  it("turns faster with the speed, backwards in reverse", () => {
    expect(rotorRate(0)).toBe(0);
    expect(rotorRate(1)).toBeGreaterThan(rotorRate(0.2));
    expect(rotorRate(0.5, true)).toBe(-rotorRate(0.5));
  });
  it("comes to rest on a quarter turn, in the direction it had", () => {
    for (const rate of [0.86, -0.86]) {
      const { begin, end, duration } = coastPath(1e8 + 130, rate);
      expect(Math.abs(end % 250)).toBe(0);
      expect(Math.sign(end - begin)).toBe(Math.sign(rate));
      expect(duration).toBeGreaterThan(0);
    }
  });
});
