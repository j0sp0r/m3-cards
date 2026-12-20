import { afterEach, describe, expect, it } from "vitest";
import { decimalSeparator, formatNumber, setProfileNumberFormat } from "./formatting";

afterEach(() => setProfileNumberFormat(undefined));

describe("the profile's number format", () => {
  it("follows the language by default", () => {
    expect(formatNumber("de", 1234.5, { maximumFractionDigits: 1 })).toBe("1.234,5");
  });

  it("uses a decimal point when the profile says so, whatever the language", () => {
    setProfileNumberFormat("comma_decimal");
    expect(formatNumber("de", 1234.5, { maximumFractionDigits: 1 })).toBe("1,234.5");
    expect(decimalSeparator("de")).toBe(".");
  });

  it("uses a decimal comma, and no grouping, when asked", () => {
    setProfileNumberFormat("decimal_comma");
    expect(formatNumber("en", 1234.5, { maximumFractionDigits: 1 })).toBe("1.234,5");
    setProfileNumberFormat("none");
    expect(formatNumber("en", 1234.5, { maximumFractionDigits: 1 })).toBe("1234.5");
  });
});
