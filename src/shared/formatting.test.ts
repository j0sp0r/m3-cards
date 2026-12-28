import { describe, it, expect } from "vitest";
import { formatClock, formatDayMonth, formatDuration, formatNumber, formatSpan, parseDecimal } from "./formatting";

describe("formatClock", () => {
  const now = Date.parse("2026-09-13T15:00:00Z");

  it("drops the date when the time is today", () => {
    // A chip saying when the print finishes needs the number, not nine words
    // of date around it.
    expect(formatClock("2026-09-13T15:55:00Z", "de-DE", now)).toMatch(/^\d{2}:\d{2}$/);
  });

  it("keeps a short date when the job runs past midnight", () => {
    const out = formatClock("2026-09-14T02:10:00Z", "de-DE", now)!;
    expect(out).toContain("14");
    expect(out).toMatch(/\d{2}:\d{2}$/);
  });

  it("returns nothing for a value that is not a timestamp", () => {
    expect(formatClock("unknown", "de-DE", now)).toBeUndefined();
    expect(formatClock(undefined, "de-DE", now)).toBeUndefined();
  });
});

describe("formatDuration", () => {
  const strings = { hm: "{h} Std. {m} Min.", m: "{m} Min." };

  it("reads Bambu's hours-as-a-float", () => {
    // The raw state of a job one minute from done, which is what the header
    // used to print verbatim.
    expect(formatDuration("0.0166666666666667", "h", strings)).toBe("1 Min.");
    expect(formatDuration("2.25", "h", strings)).toBe("2 Std. 15 Min.");
  });

  it("reads seconds, which is what OctoPrint and Moonraker report", () => {
    expect(formatDuration("90", "s", strings)).toBe("2 Min.");
    expect(formatDuration("5400", "s", strings)).toBe("1 Std. 30 Min.");
  });

  it("treats a bare number as minutes", () => {
    expect(formatDuration("45", undefined, strings)).toBe("45 Min.");
  });

  it("gives up on anything that is not a number, so the caller can fall back", () => {
    expect(formatDuration("2h 14m", undefined, strings)).toBeUndefined();
    expect(formatDuration("unknown", "h", strings)).toBeUndefined();
    expect(formatDuration("", "h", strings)).toBeUndefined();
    expect(formatDuration("5", "parsecs", strings)).toBeUndefined();
  });
});

describe("formatSpan", () => {
  it("keeps a number and its unit on one line", () => {
    expect(formatSpan(75 * 60_000, "de")).toBe("1\u00a0Std. 15\u00a0Min.");
  });

  it("uses at most two units, larger first, and drops an empty second one", () => {
    expect(formatSpan(12 * 60_000, "en").replace(/\u00a0/g, " ")).toBe("12 min");
    expect(formatSpan(3 * 3_600_000 + 5 * 60_000, "en").replace(/\u00a0/g, " ")).toBe("3 hr 5 min");
    expect(formatSpan(3 * 3_600_000, "en").replace(/\u00a0/g, " ")).toBe("3 hr");
    expect(formatSpan(2 * 86_400_000 + 4 * 3_600_000 + 59 * 60_000, "en").replace(/\u00a0/g, " ")).toBe("2 days 4 hr");
  });
});

describe("formatDayMonth", () => {
  const nov9 = new Date(2026, 10, 9, 12);

  it("follows the language when the profile says nothing or 'language'", () => {
    expect(formatDayMonth(nov9, "en-US")).toBe("11/9");
    expect(formatDayMonth(nov9, "en-US", "language")).toBe("11/9");
    expect(formatDayMonth(nov9, "de")).toBe("9.11.");
  });

  it("puts the day first for DMY, keeping the language's separator", () => {
    expect(formatDayMonth(nov9, "en", "DMY")).toBe("9/11");
    expect(formatDayMonth(nov9, "de", "DMY")).toBe("9.11.");
  });

  it("puts the month first for MDY and YMD", () => {
    expect(formatDayMonth(nov9, "en-GB", "MDY")).toBe("11/09");
    expect(formatDayMonth(nov9, "en", "YMD")).toBe("11/9");
  });
});

describe("formatNumber and negative zero", () => {
  it("drops the sign of a value that rounds to zero", () => {
    expect(formatNumber("de", -0.3, { maximumFractionDigits: 0 })).toBe("0");
    expect(formatNumber("en", -0.04, { minimumFractionDigits: 1, maximumFractionDigits: 1 })).toBe("0.0");
    expect(formatNumber("de", -0)).toBe("0");
  });
  it("keeps the sign of a value that does not", () => {
    expect(formatNumber("de", -0.6, { maximumFractionDigits: 0 })).toBe("-1");
    expect(formatNumber("en", -0.3, { maximumFractionDigits: 1 })).toBe("-0.3");
  });
});

describe("parseDecimal", () => {
  it("reads what a German types", () => {
    expect(parseDecimal("de", "1250,5")).toBe(1250.5);
    expect(parseDecimal("de", "1.250,5")).toBe(1250.5);
    expect(parseDecimal("de", "1.250")).toBe(1250);
    expect(parseDecimal("de", "12.5")).toBe(12.5);
  });

  it("reads what an American types", () => {
    expect(parseDecimal("en", "1,250.5")).toBe(1250.5);
    expect(parseDecimal("en", "1,250")).toBe(1250);
    expect(parseDecimal("en", "1.250")).toBe(1.25);
  });

  it("takes spaces and apostrophes as grouping", () => {
    expect(parseDecimal("fr", "1 250,5")).toBe(1250.5);
    expect(parseDecimal("de-CH", "1'250.5")).toBe(1250.5);
  });

  it("refuses anything that is not one number", () => {
    for (const text of ["", "abc", "12 kWh", "1,2,3", "-"]) expect(parseDecimal("de", text)).toBeUndefined();
  });
});
