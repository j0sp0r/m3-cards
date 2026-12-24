import { describe, expect, it } from "vitest";
import { paintOrder, stateColors, withRuleColors } from "./detail-states";

describe("withRuleColors (#207)", () => {
  const base = new Map([
    ["on", "accent"],
    ["off", "neutral"],
  ]);

  it("gives a state its rule's colour and leaves the others", () => {
    const out = withRuleColors(base, [{ value: "on", color: "red" }], (c) => `<${c}>`);
    expect([...out]).toEqual([
      ["on", "<red>"],
      ["off", "neutral"],
    ]);
    expect(base.get("on")).toBe("accent");
  });

  it("takes the first rule that matches, and a rule without a condition for the rest", () => {
    const levels = new Map(["10", "35", "80"].map((s) => [s, "x"] as const));
    const rules = [{ below: 20, color: "red" }, { below: 50, color: "orange" }, { color: "green" }];
    expect([...withRuleColors(levels, rules, (c) => c).values()]).toEqual(["red", "orange", "green"]);
  });

  it("changes nothing without rules, or where the rule names no colour", () => {
    expect([...withRuleColors(base, undefined, (c) => c)]).toEqual([...base]);
    expect([...withRuleColors(base, [{ value: "on", icon: "mdi:door" }], (c) => c)]).toEqual([...base]);
  });
});

describe("stateColors with more than two states", () => {
  // No DOM here: the neutral falls back to whatever tintOn makes of nothing.
  const host = {} as HTMLElement;
  const share = (state: string, ms: number) => ({ state, ms, count: 1 });

  it("keeps a state's colour when the period changes how long each lasted", () => {
    const day = stateColors(host, [share("off", 9), share("run", 5), share("finished", 2)], "#123456", false);
    const week = stateColors(host, [share("finished", 90), share("off", 50), share("run", 5)], "#123456", false);
    for (const s of ["off", "run", "finished"]) expect(week.get(s)).toBe(day.get(s));
    expect(day.get("run")).not.toBe(day.get("finished"));
  });

  it("gives the accent to a state that does something, never to off", () => {
    const colors = stateColors(host, [share("off", 9), share("cleaning", 1), share("charging", 5)], "#123456", false);
    expect(colors.get("cleaning")).toBe("#123456");
    expect(colors.get("off")).not.toBe("#123456");
  });

  it("keeps the resting states neutral, whatever the integration calls them", () => {
    const colors = stateColors(host, ["off", "idle", "inactive", "standby", "run"].map((s, i) => share(s, i + 1)), "#123456", false);
    for (const s of ["idle", "inactive", "standby"]) expect(colors.get(s)).toBe(colors.get("off"));
    expect(colors.get("run")).toBe("#123456");
  });
});

describe("paintOrder", () => {
  it("paints a short opening over the closed stretch that follows it", () => {
    const seg = (state: string, from: number, to: number) => ({ state, from, to });
    const segs = [seg("off", 0, 50), seg("on", 50, 50.003), seg("off", 50.003, 90), seg("unavailable", 90, 100)];
    expect(paintOrder(segs).map((s) => s.state)).toEqual(["off", "off", "unavailable", "on"]);
    expect(segs[1].state).toBe("on");
  });
});
