import { describe, expect, it } from "vitest";
import { isLeaf } from "./ha-field-dress";

describe("ha-field-dress", () => {
  it("looks into every picker, also one named after an icon", () => {
    for (const name of ["ha-icon-picker", "ha-entity-picker", "ha-navigation-picker", "ha-generic-picker", "ha-picker-field", "ha-select", "ha-form", "ha-service-picker"])
      expect(isLeaf(name), name).toBe(false);
  });

  it("stops at rows, icons and web awesome", () => {
    for (const name of ["ha-icon", "ha-svg-icon", "ha-combo-box-item", "ha-list-item-option", "wa-popover", "state-badge"]) expect(isLeaf(name), name).toBe(true);
  });
});
