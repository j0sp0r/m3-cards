import { describe, expect, it } from "vitest";
import { X_ICON_MIN_FILL, expressiveSliderClass, iconOutsideFill, isExpressiveSlider } from "./expressive-slider";

describe("expressive slider", () => {
  it("knows its two styles from the wave shapes", () => {
    expect(["expressive", "expressive_wide"].every(isExpressiveSlider)).toBe(true);
    expect(["wavy", "flat", "plain", undefined].some(isExpressiveSlider)).toBe(false);
  });

  it("puts the state into the class", () => {
    expect(expressiveSliderClass("expressive")).toBe("x-slider");
    expect(expressiveSliderClass("expressive_wide", { held: true })).toBe("x-slider wide held");
    expect(expressiveSliderClass("expressive", { bare: true })).toBe("x-slider bare");
  });

  it("moves the icon off a fill too short to hold it", () => {
    expect(iconOutsideFill(0, 340)).toBe(true);
    expect(iconOutsideFill(0.1, 340)).toBe(true);
    expect(iconOutsideFill(X_ICON_MIN_FILL / 340, 340)).toBe(false);
    expect(iconOutsideFill(0.2, 120)).toBe(true);
  });
});
