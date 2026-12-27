import { describe, expect, it } from "vitest";
import {
  appendLive,
  axisLabels,
  bucketCount,
  curveRuns,
  yOnRuns,
  graphScale,
  mean,
  median,
  graphRooms,
  roomsToEntries,
  normalizeEntities,
  classProfile,
  shortValue,
  formatValue,
  sortEntries,
  resolveFocus,
  resolveRanges,
  ruleStops,
  smoothCurve,
  statRowsToSteps,
  stepExtremes,
  stepMeans,
  stepPeaks,
  highestIndex,
} from "./multi-graph";

const H = 3_600_000;

describe("entries, ranges, focus", () => {
  it("reads a room list as the climate overview card writes it, and drops rooms without a sensor", () => {
    expect(
      roomsToEntries([
        { name: "Wohnzimmer", temperature_entity: "sensor.a", humidity_entity: "sensor.h" },
        { temperature_entity: "sensor.b", color: "#fff" },
        { name: "Neu", temperature_entity: "" },
      ]),
    ).toEqual([
      { entity: "sensor.a", name: "Wohnzimmer", color: undefined },
      { entity: "sensor.b", name: undefined, color: "#fff" },
    ]);
  });

  it("sorts as the climate overview card does", () => {
    const rows = [
      { name: "Bad", live: 20 },
      { name: "Flur", live: 23 },
      { name: "Arbeitszimmer", live: null },
    ];
    expect(sortEntries(rows, "area", "de").map((r) => r.name)).toEqual(["Bad", "Flur", "Arbeitszimmer"]);
    expect(sortEntries(rows, "name", "de").map((r) => r.name)).toEqual(["Arbeitszimmer", "Bad", "Flur"]);
    expect(sortEntries(rows, "temp_desc", "de").map((r) => r.name)).toEqual(["Flur", "Bad", "Arbeitszimmer"]);
    expect(sortEntries(rows, "temp_asc", "de").map((r) => r.name)).toEqual(["Bad", "Flur", "Arbeitszimmer"]);
  });

  it("keeps known ranges in order and falls back to the default", () => {
    expect(resolveRanges(["7d", "bogus", "24h", "7d"], ["24h", "7d"])).toEqual({ ranges: ["7d", "24h"], initial: "7d" });
    expect(resolveRanges(undefined, ["24h", "7d"], "7d")).toEqual({ ranges: ["24h", "7d"], initial: "7d" });
    expect(resolveRanges(["24h"], ["24h", "7d"], "7d").initial).toBe("24h");
  });

  it("finds the focus by index or entity id", () => {
    const entries = [{ entity: "sensor.a" }, { entity: "sensor.b" }, { entity: "sensor.c" }];
    expect(resolveFocus(2, entries)).toBe(2);
    expect(resolveFocus("sensor.b", entries)).toBe(1);
    expect(resolveFocus("1", entries)).toBe(1);
    expect(resolveFocus(9, entries)).toBe(0);
    expect(resolveFocus("sensor.x", entries)).toBe(0);
  });
});

describe("stepPeaks", () => {
  const M = 60_000;
  it("draws a short peak and a short dip at their full height", () => {
    const steps = [
      { t: 0, v: 200 },
      { t: 10 * M, v: 3000 },
      { t: 12 * M, v: 200 },
      { t: 70 * M, v: 0 },
      { t: 72 * M, v: 200 },
    ];
    const { values, line } = stepPeaks(steps, 0, 2 * H, 2);
    expect(line.map((p) => p.v)).toEqual([200, 3000, 200, 0]);
    expect(values[0]).toBe(3000);
    expect(stepMeans(steps, 0, 2 * H, 2)[0]).toBeLessThan(300);
  });

  it("keeps the highest reading in a bucket that was busy most of the time", () => {
    const steps = [
      { t: 0, v: 100 },
      { t: H, v: 6000 },
      { t: H + 40 * M, v: 8000 },
      { t: H + 45 * M, v: 100 },
    ];
    const { values, line } = stepPeaks(steps, 0, 4 * H, 4);
    expect(values).toEqual([100, 8000, 100, 100]);
    expect(Math.max(...line.map((p) => p.v ?? 0))).toBe(8000);
  });

  it("holds a reading until the next, and leaves holes where the means do", () => {
    const steps = [
      { t: -H, v: 20 },
      { t: 2 * H, v: null },
      { t: 3 * H, v: 21 },
    ];
    const { values, line } = stepPeaks(steps, 0, 4 * H, 4);
    expect(values).toEqual([20, 20, null, 21]);
    expect(line.map((p) => p.v)).toEqual([20, 20, null, 21]);
    expect(stepPeaks([], 0, H, 2).values).toEqual([null, null]);
  });
});

describe("stepMeans", () => {
  it("weights each reading by how long it held", () => {
    // 20° for the first half hour, 22° for the second: one bucket of an hour.
    const steps = [
      { t: 0, v: 20 },
      { t: H / 2, v: 22 },
    ];
    expect(stepMeans(steps, 0, H, 1)).toEqual([21]);
    expect(stepMeans(steps, 0, H, 2)).toEqual([20, 22]);
  });

  it("leaves a hole where the sensor read nothing numeric", () => {
    const steps = [
      { t: 0, v: 20 },
      { t: H, v: null },
      { t: 2 * H, v: 21 },
    ];
    expect(stepMeans(steps, 0, 3 * H, 3)).toEqual([20, null, 21]);
  });

  it("averages only the numeric part of a partly missing bucket", () => {
    const steps = [
      { t: 0, v: 20 },
      { t: H / 2, v: null },
    ];
    expect(stepMeans(steps, 0, H, 1)).toEqual([20]);
  });

  it("is empty before the first reading", () => {
    expect(stepMeans([{ t: 2 * H, v: 19 }], 0, 4 * H, 4)).toEqual([null, null, 19, 19]);
  });

  it("holds the last reading to the end of the window", () => {
    expect(stepMeans([{ t: -5 * H, v: 18 }], 0, 2 * H, 2)).toEqual([18, 18]);
  });
});

describe("statRowsToSteps", () => {
  it("holds each mean for its hour and breaks at a missing one", () => {
    const steps = statRowsToSteps(
      [
        { start: 0, mean: 20 },
        { start: H, mean: 21 },
        { start: 3 * H, mean: 22 },
      ],
      H,
    );
    expect(stepMeans(steps, 0, 4 * H, 4)).toEqual([20, 21, null, 22]);
  });

  it("reads ISO start times", () => {
    const steps = statRowsToSteps([{ start: new Date(0).toISOString(), mean: 20 }], H);
    expect(steps[0]).toEqual({ t: 0, v: 20 });
  });
});

describe("live readings and extremes", () => {
  it("adds a new reading and ignores a repeat", () => {
    const steps = [{ t: 0, v: 20 }];
    expect(appendLive(steps, 10, 20)).toBe(steps);
    expect(appendLive(steps, 10, 21)).toEqual([...steps, { t: 10, v: 21 }]);
    expect(appendLive(steps, 10, null)).toEqual([...steps, { t: 10, v: null }]);
  });

  it("counts a reading that was still holding when the window opened", () => {
    const steps = [
      { t: -H, v: 15 },
      { t: H, v: 20 },
      { t: 2 * H, v: 22 },
    ];
    expect(stepExtremes(steps, 0)).toEqual({ min: 15, max: 22 });
    expect(stepExtremes(steps, 1.5 * H)).toEqual({ min: 20, max: 22 });
  });
});

describe("summary figures", () => {
  it("mean, median, warmest", () => {
    expect(mean([20, 22, 24])).toBe(22);
    expect(median([24, 20, 22, 30])).toBe(23);
    expect(median([])).toBeUndefined();
    // A tie goes to the first in the list.
    expect(highestIndex([21.9, 23.6, 23.6, null])).toBe(1);
    expect(highestIndex([null, null])).toBe(-1);
  });
});

describe("drawing", () => {
  it("spends about one point per 4px", () => {
    expect(bucketCount(400, 4, 24, 240)).toBe(100);
    expect(bucketCount(40, 4, 24, 240)).toBe(24);
    expect(bucketCount(4000, 4, 24, 240)).toBe(240);
  });

  it("puts the highest value at the top pad and the lowest at the bottom", () => {
    const s = graphScale([[18, 20, null], [24]], 130, 10)!;
    expect(s.lo).toBe(18);
    expect(s.hi).toBe(24);
    expect(s.y(24)).toBe(10);
    expect(s.y(18)).toBe(120);
  });

  it("draws a flat line through the middle", () => {
    const s = graphScale([[20, 20]], 100, 10)!;
    expect(s.y(20)).toBe(50);
  });

  it("splits a curve at its holes", () => {
    const runs = curveRuns([1, 2, null, 3], (i) => i, (v) => v);
    expect(runs).toEqual([
      [
        { x: 0, y: 1 },
        { x: 1, y: 2 },
      ],
      [{ x: 3, y: 3 }],
    ]);
  });
});

describe("axisLabels", () => {
  it("labels a day on a six-hour clock grid and ends with now", () => {
    const t1 = new Date(2026, 10, 5, 23, 30).getTime();
    const labels = axisLabels("24h", t1 - 24 * H, t1, "de", "jetzt");
    expect(labels.map((l) => l.label)).toEqual(["0 Uhr", "6", "12", "18", "jetzt"]);
    expect(labels[labels.length - 1]).toMatchObject({ at: 1, align: "end" });
  });

  it("keeps AM/PM on every label of a 12-hour clock", () => {
    const t1 = new Date(2026, 10, 5, 23, 30).getTime();
    const labels = axisLabels("24h", t1 - 24 * H, t1, "en-US", "now");
    expect(labels.slice(0, -1).every((l) => /AM|PM/.test(l.label))).toBe(true);
  });

  it("follows the profile's 12/24-hour setting over the language", () => {
    const t1 = new Date(2026, 10, 5, 23, 30).getTime();
    const us24 = axisLabels("24h", t1 - 24 * H, t1, "en-US", "now", undefined, false);
    expect(us24.slice(0, -1).some((l) => /AM|PM/.test(l.label))).toBe(false);
    const de12 = axisLabels("24h", t1 - 24 * H, t1, "de", "jetzt", undefined, true);
    expect(de12.slice(0, -1).every((l) => /AM|PM/i.test(l.label))).toBe(true);
  });

  it("labels a week with weekdays", () => {
    const t1 = new Date(2026, 10, 5, 12, 0).getTime();
    const labels = axisLabels("7d", t1 - 7 * 24 * H, t1, "de", "jetzt");
    const days = labels.slice(0, -1).map((l) => l.label);
    expect(days.length).toBeGreaterThanOrEqual(5);
    expect(days.every((d) => !d.endsWith("."))).toBe(true);
  });
});

describe("smoothCurve", () => {
  it("rounds off a step and keeps the level either side", () => {
    const out = smoothCurve([20, 20, 20, 21, 21, 21], 1);
    expect(out[0]).toBe(20);
    expect(out[5]).toBe(21);
    expect(out[2]).toBeGreaterThan(20);
    expect(out[3]).toBeLessThan(21);
  });

  it("never averages across a hole", () => {
    expect(smoothCurve([20, 20, null, 30, 30], 2)).toEqual([20, 20, null, 30, 30]);
  });
});

describe("graphRooms", () => {
  const rooms = [
    { name: "Flur", areaId: "flur", temperatureEntity: "sensor.flur_t", humidityEntity: "sensor.flur_h" },
    { name: "System", temperatureEntity: "sensor.system_monitor" },
    { name: "Kammer", temperatureEntity: "sensor.kammer" },
    { name: "Bad", areaId: "bad", temperatureEntity: "sensor.bad_t" },
  ];

  it("keeps rooms with an area, and a sensor without one only when named", () => {
    expect(graphRooms(rooms, undefined).map((r) => r.entity)).toEqual(["sensor.flur_t", "sensor.bad_t"]);
    expect(graphRooms(rooms, ["sensor.kammer"]).map((r) => r.entity)).toEqual(["sensor.flur_t", "sensor.kammer", "sensor.bad_t"]);
  });

  it("takes the humidity sensor for the humidity measure, and skips rooms without one", () => {
    expect(graphRooms(rooms, undefined, "humidity")).toEqual([{ name: "Flur", entity: "sensor.flur_h" }]);
  });
});

describe("roomsToEntries for humidity", () => {
  it("reads humidity_entity and skips rooms without it", () => {
    expect(
      roomsToEntries(
        [
          { name: "Bad", temperature_entity: "sensor.bad_t", humidity_entity: "sensor.bad_h" },
          { name: "Flur", temperature_entity: "sensor.flur_t" },
        ],
        "humidity",
      ),
    ).toEqual([{ entity: "sensor.bad_h", name: "Bad", color: undefined }]);
  });
});

describe("device classes", () => {
  it("reads the temperature field for temperature, the humidity field for humidity, and no room for other classes", () => {
    const rooms = [{ name: "Bad", temperature_entity: "sensor.t", humidity_entity: "sensor.h" }];
    expect(roomsToEntries(rooms).map((e) => e.entity)).toEqual(["sensor.t"]);
    expect(roomsToEntries(rooms, "humidity").map((e) => e.entity)).toEqual(["sensor.h"]);
    expect(roomsToEntries(rooms, "carbon_dioxide")).toEqual([]);
  });

  it("takes an entities list of ids and objects", () => {
    expect(normalizeEntities(["sensor.a", { entity: "sensor.b", name: "B", color: "" }, { entity: " " }])).toEqual([
      { entity: "sensor.a", name: undefined, color: undefined },
      { entity: "sensor.b", name: "B", color: undefined },
    ]);
  });

  it("knows icon and decimals of the common classes, and has a fallback", () => {
    expect(classProfile(undefined)).toEqual({ icon: "mdi:thermometer", decimals: 1, summary: "mean" });
    expect(classProfile("power").summary).toBe("sum");
    expect(classProfile("carbon_dioxide").decimals).toBe(0);
    expect(classProfile("something_new")).toEqual({ icon: "mdi:chart-line", decimals: 1, summary: "mean" });
  });

  it("writes a temperature with a bare degree sign and anything else with its unit", () => {
    expect(shortValue("21,4", "temperature", "°C")).toBe("21,4°");
    expect(shortValue("48", "humidity", "%")).toBe("48\u202f%");
    expect(shortValue("612", "carbon_dioxide", "ppm")).toBe("612\u202fppm");
    expect(shortValue("3", "something", "")).toBe("3");
  });

  it("goes by the sensor's unit, not the card's class (#180)", () => {
    expect(shortValue("699", "temperature", "W")).toBe("699\u202fW");
    expect(shortValue("26", "temperature", "%")).toBe("26\u202f%");
    expect(shortValue("21,4", undefined, "")).toBe("21,4°");
    expect(shortValue("70", "power", "°F")).toBe("70°");
  });

  it("keeps a temperature's unit with full", () => {
    expect(shortValue("33,9", "temperature", "°C", true)).toBe("33,9\u202f°C");
    expect(shortValue("33,9", "temperature", "", true)).toBe("33,9°");
    expect(shortValue("48", "humidity", "%", true)).toBe("48\u202f%");
  });

  it("reads the climate overview card's temp_* sort names as the value orders", () => {
    const rows = [
      { name: "A", live: 1 },
      { name: "B", live: 3 },
    ];
    expect(sortEntries(rows, "temp_desc", "de").map((r) => r.name)).toEqual(["B", "A"]);
    expect(sortEntries(rows, "value_desc", "de").map((r) => r.name)).toEqual(["B", "A"]);
    expect(sortEntries(rows, "value_asc", "de").map((r) => r.name)).toEqual(["A", "B"]);
  });
});

describe("formatValue", () => {
  it("never writes -0", () => {
    expect(formatValue(-0.2, 0, "de")).toBe("0");
    expect(formatValue(-0.04, 1, "de")).toBe("0,0");
    expect(formatValue(-0.6, 0, "de")).toBe("-1");
  });
});

describe("yOnRuns", () => {
  const runs = [[{ x: 0, y: 10 }, { x: 10, y: 20 }], [{ x: 30, y: 5 }]];
  it("gives the line's own height, between two points as well", () => {
    expect(yOnRuns(runs, 10)).toBe(20);
    expect(yOnRuns(runs, 5)).toBe(15);
    expect(yOnRuns(runs, 30)).toBe(5);
  });
  it("is undefined in a gap and past the ends", () => {
    expect(yOnRuns(runs, 20)).toBeUndefined();
    expect(yOnRuns(runs, 31)).toBeUndefined();
    expect(yOnRuns([], 1)).toBeUndefined();
  });
});

describe("ruleStops (#225)", () => {
  const co2 = [
    { above: 1400, color: "red" },
    { above: 1000, color: "orange" },
    { below: 1000, color: "green" },
  ];

  it("changes hard at every threshold with steps", () => {
    expect(ruleStops(co2, "blue", 600, 1800, false)).toEqual([
      { v: 600, color: "green" },
      { v: 1000, color: "green" },
      { v: 1000, color: "orange" },
      { v: 1400, color: "orange" },
      { v: 1400, color: "red" },
      { v: 1800, color: "red" },
    ]);
  });

  it("is halfway at a threshold and pure in the middle of a band when smooth", () => {
    expect(ruleStops(co2, "blue", 600, 1800, true)).toEqual([
      { v: 800, color: "green" },
      { v: 1200, color: "orange" },
      { v: 1600, color: "red" },
    ]);
  });

  it("uses the curve's own color where no rule applies", () => {
    expect(ruleStops([{ above: 25, color: "red" }], "blue", 20, 28, true)).toEqual([
      { v: 23, color: "blue" },
      { v: 27, color: "red" },
    ]);
  });

  it("has nothing to say without thresholds, or when all bands look alike", () => {
    expect(ruleStops([{ color: "red" }], "blue", 0, 1, false)).toBeUndefined();
    expect(ruleStops(undefined, "blue", 0, 1, false)).toBeUndefined();
    expect(ruleStops([{ above: 5, color: "red" }, { color: "red" }], "blue", 0, 9, false)).toBeUndefined();
  });
});
