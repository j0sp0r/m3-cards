import { describe, expect, it } from "vitest";
import { applyPatch, isChanged, matches, splitLabel, type FormField } from "./form-logic";

const wrap: FormField = { name: "name_wrap", selector: { boolean: {} }, default: false, label: "Long name on two lines" };
const tap: FormField = { name: "tap_action", selector: { ui_action: {} }, default: { action: "toggle" } };

describe("the settings form", () => {
  it("counts a value as changed only when it differs from the default", () => {
    expect(isChanged(wrap, {})).toBe(false);
    expect(isChanged(wrap, { name_wrap: false })).toBe(false);
    expect(isChanged(wrap, { name_wrap: true })).toBe(true);
    expect(isChanged(tap, { tap_action: { action: "toggle" } })).toBe(false);
    expect(isChanged({ name: "icon_size", selector: { number: {} }, default: undefined }, { icon_size: 30 })).toBe(true);
  });

  it("sees a changed strength of a colour", () => {
    const color: FormField = { name: "color", selector: { color: { opacity: 20 } }, look: "color", keys: ["color_opacity"] };
    expect(isChanged(color, { color_opacity: 20 })).toBe(false);
    expect(isChanged(color, { color_opacity: 32 })).toBe(true);
    expect(isChanged(color, { color: "red" })).toBe(true);
  });

  it("finds a field by its name, its help and its YAML key", () => {
    expect(matches(wrap, "two long")).toBe(true);
    expect(matches(wrap, "name_wrap")).toBe(true);
    expect(matches(wrap, "colour")).toBe(false);
  });

  it("splits an explained label, and leaves a unit alone", () => {
    expect(splitLabel("Soft — light surface")).toEqual(["Soft", "Light surface"]);
    expect(splitLabel("Own corners (each one)")).toEqual(["Own corners", "Each one"]);
    expect(splitLabel("Fixed icon size (px)")).toEqual(["Fixed icon size (px)", ""]);
    expect(splitLabel("Good up to (µg/m³)")).toEqual(["Good up to (µg/m³)", ""]);
  });

  it("writes what was touched and nothing else", () => {
    const config = { type: "x", name_wrap: true, tap_action: { action: "toggle" } };
    // The tap is set to its default by hand and stays; the switch goes back to its default and leaves.
    expect(applyPatch(config, { name_wrap: false }, [wrap, tap])).toEqual({ type: "x", tap_action: { action: "toggle" } });
    expect(applyPatch({ type: "x", name: "a" } as object, { name: "" }, [])).toEqual({ type: "x" });
  });

  it("keeps the corners switch on before a corner is set", () => {
    const corners: FormField = { name: "corners", selector: {}, look: "corners" };
    expect(isChanged(corners, applyPatch({}, { corners: {} }, [corners]) as Record<string, unknown>)).toBe(true);
  });
});
