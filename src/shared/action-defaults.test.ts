import { describe, expect, it } from "vitest";
import { definedOnly, withoutUnsetDefaults } from "./action-defaults";

const defaults = { tap_action: { action: "toggle" }, hold_action: { action: "more-info" } };

describe("actions in the editor", () => {
  it("leaves the tap alone when only the long press is changed", () => {
    const value = { tap_action: { action: "toggle" }, hold_action: { action: "none" } };
    expect(withoutUnsetDefaults(value, { entity: "light.x" }, defaults)).toEqual({ hold_action: { action: "none" } });
  });

  it("keeps an action that is set, also when set back to the default", () => {
    const value = { tap_action: { action: "toggle" }, hold_action: { action: "more-info" } };
    expect(withoutUnsetDefaults(value, { tap_action: { action: "none" } }, defaults)).toEqual({ tap_action: { action: "toggle" } });
  });

  it("takes only what is set", () => {
    expect(definedOnly({ a: 1, b: undefined } as { a?: number; b?: number }, ["a", "b"])).toEqual({ a: 1 });
  });
});
