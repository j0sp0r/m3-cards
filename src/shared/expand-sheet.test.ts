import { describe, expect, it } from "vitest";
import { opensInSheet } from "./expand-sheet";

describe("opensInSheet (#179)", () => {
  it("opens in place unless the sheet is asked for", () => {
    expect(opensInSheet(undefined)).toBe(false);
    expect(opensInSheet({ expand_on_tap: true })).toBe(false);
    expect(opensInSheet({ expand_on_tap: true, expand_mode: "inline" })).toBe(false);
    expect(opensInSheet({ expand_on_tap: true, expand_mode: "sheet" })).toBe(true);
  });
});
