import { describe, expect, it } from "vitest";
import { withRuleColors } from "./detail-states";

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
