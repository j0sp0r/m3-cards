import { describe, it, expect } from "vitest";
import { stateRadius } from "./state-shape";

describe("stateRadius", () => {
  it("tightens to the buttons' active radius only while on and asked for", () => {
    expect(stateRadius({ shape_by_state: true }, true, 28)).toBe(16);
    expect(stateRadius({ shape_by_state: true }, false, 28)).toBe(28);
    expect(stateRadius({}, true, 28)).toBe(28);
    expect(stateRadius(undefined, true, 24)).toBe(24);
  });
  it("keeps a radius the card was given while off", () => {
    expect(stateRadius({ shape_by_state: true, radius: 40 }, false, 28)).toBe(40);
  });
});
