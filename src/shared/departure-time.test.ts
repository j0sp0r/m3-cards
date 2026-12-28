import { describe, expect, it } from "vitest";
import { formatDepartureClock, formatDepartureDuration } from "./departure-time";
import { minutesUntil, readEntityDepartures, upcoming } from "./transit";

describe("departure duration", () => {
  it.each([
    [0, "0 хв"], [5, "5 хв"], [59, "59 хв"], [60, "1 год"],
    [75, "1 год 15 хв"], [423, "7 год 3 хв"], [1439, "23 год 59 хв"],
    [1440, "1 доба"], [1445, "1 доба 5 хв"], [1505, "1 доба 1 год 5 хв"],
    [2880, "2 доби"], [7200, "5 діб"], [-5, "0 хв"], [NaN, "0 хв"],
  ])("formats %s minutes as %s in Ukrainian", (minutes, text) => {
    expect(formatDepartureDuration(minutes, "uk-UA").replace(/\u00a0/g, " ")).toBe(text);
  });

  it.each(["de", "en", "fr", "nl-BE", "pl", "pt-PT"])("uses the units of %s", (language) => {
    const units = [[1, "day"], [1, "hour"], [5, "minute"]] as const;
    const expected = units.map(([value, unit]) => new Intl.NumberFormat(language, { style: "unit", unit, unitDisplay: "short" }).format(value));
    expect(formatDepartureDuration(1505, language).replace(/\u00a0/g, " ")).toBe(expected.join(" ").replace(/\u00a0/g, " "));
  });
});

describe("departure timestamps", () => {
  const now = new Date(2026, 11, 12, 23, 55).getTime();
  const midnight = new Date(2026, 11, 13, 0, 0).getTime();
  const departure = (minutes: number) => readEntityDepartures({
    entity_id: "sensor.departure",
    state: String(minutes),
    attributes: { line: "RE 1", destination: "Central", unit_of_measurement: "min" },
  }, {}, now)[0];

  it("preserves long countdown sensor states and clamps expired countdowns", () => {
    expect(minutesUntil(departure(1505), now)).toBe(1505);
    expect(minutesUntil(departure(0), now)).toBe(0);
    expect(minutesUntil(departure(-1), now)).toBe(0);
    expect(upcoming([departure(-1), departure(0), departure(1505)], now).map((d) => minutesUntil(d, now))).toEqual([0, 1505]);
  });

  it("shows a localized date for midnight and respects the clock preference", () => {
    expect(formatDepartureClock(now, "en", now, "24")).toBe("23:55");
    expect(formatDepartureClock(midnight, "en", now, "24")).toBe("Dec 13, 00:00");
    expect(formatDepartureClock(midnight, "en", now, "12")).toMatch(/^Dec 13, 12:00\sAM$/);
  });
});
