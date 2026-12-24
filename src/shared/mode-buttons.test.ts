import { describe, expect, it } from "vitest";
import { modeButtonsClass } from "./mode-buttons";

describe("mode buttons", () => {
  it("adds nothing for the cards' own look, or for a value it does not know", () => {
    expect(modeButtonsClass(undefined)).toBe("");
    expect(modeButtonsClass("separate")).toBe("");
    expect(modeButtonsClass("round")).toBe("");
  });

  it("marks the row for the two button groups", () => {
    expect(modeButtonsClass("connected")).toBe("mb-group mb-connected");
    expect(modeButtonsClass("grow")).toBe("mb-group mb-grow");
  });
});
