import { describe, expect, it } from "vitest";
import { tileSizeVars } from "./tile-size";

describe("tileSizeVars", () => {
  it("leaves everything to the stylesheet by default", () => {
    expect(tileSizeVars("x")).toEqual({
      "x-size": undefined,
      "x-height": undefined,
      "x-ratio": undefined,
    });
  });
  it("sets the least width and keeps the square", () => {
    expect(tileSizeVars("x", 180)).toEqual({
      "x-size": "180px",
      "x-height": undefined,
      "x-ratio": undefined,
    });
  });
  it("a fixed height lets go of the square", () => {
    expect(tileSizeVars("x", undefined, 130)).toEqual({
      "x-size": undefined,
      "x-height": "130px",
      "x-ratio": "auto",
    });
  });
  it("clamps and ignores nonsense", () => {
    expect(tileSizeVars("x", 10, 9999)).toEqual({
      "x-size": "90px",
      "x-height": "400px",
      "x-ratio": "auto",
    });
    expect(tileSizeVars("x", Number.NaN, -5)).toEqual({
      "x-size": undefined,
      "x-height": undefined,
      "x-ratio": undefined,
    });
  });
});
