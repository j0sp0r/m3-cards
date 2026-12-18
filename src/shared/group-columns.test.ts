import { describe, expect, it } from "vitest";
import { groupColumns } from "./group-columns";

describe("groupColumns (#173)", () => {
  it("takes a whole number from 1 to 6, else 1", () => {
    expect(groupColumns(2)).toBe(2);
    expect(groupColumns("3")).toBe(3);
    expect(groupColumns(9)).toBe(6);
    expect(groupColumns(0)).toBe(1);
    expect(groupColumns(undefined)).toBe(1);
  });
});
