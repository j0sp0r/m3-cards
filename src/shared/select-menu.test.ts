import { describe, expect, it } from "vitest";
import type { HassEntity, HomeAssistant } from "../types";
import { selectMenuEntity, selectMenuItems } from "./select-menu";

const entity = (entity_id: string, state: string, options?: unknown): HassEntity =>
  ({ entity_id, state, attributes: { options } }) as unknown as HassEntity;
const hass = (...list: HassEntity[]) =>
  ({ states: Object.fromEntries(list.map((e) => [e.entity_id, e])) }) as unknown as HomeAssistant;

describe("selectMenuEntity", () => {
  const mode = entity("input_select.mode", "Home", ["Home", "Away"]);

  it("takes a select or an input_select, and only when the option is on", () => {
    const h = hass(mode, entity("select.fan", "low", ["low", "high"]));
    expect(selectMenuEntity(h, "input_select.mode", true)).toBe(mode);
    expect(selectMenuEntity(h, "select.fan", true)?.state).toBe("low");
    expect(selectMenuEntity(h, "input_select.mode", undefined)).toBeUndefined();
  });

  it("leaves the tap alone where there is nothing to choose", () => {
    const h = hass(
      entity("select.gone", "unavailable", ["a"]),
      entity("select.empty", "unknown", []),
      entity("light.lamp", "on", ["a"]),
    );
    for (const id of ["select.gone", "select.empty", "light.lamp", "select.missing"]) {
      expect(selectMenuEntity(h, id, true)).toBeUndefined();
    }
  });
});

describe("selectMenuItems", () => {
  it("names the options as Home Assistant does and marks the current one", () => {
    const st = entity("select.fan", "low", ["low", "high"]);
    const format = { formatEntityState: (_: HassEntity, s?: string) => (s === "low" ? "Niedrig" : "") };
    expect(selectMenuItems(format, st)).toEqual([
      { value: "low", label: "Niedrig", selected: true },
      { value: "high", label: "high", selected: false },
    ]);
  });
});
