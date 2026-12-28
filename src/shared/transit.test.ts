import { describe, expect, it } from "vitest";
import {
  detectPreset,
  groupByLine,
  minutesUntil,
  parseDelay,
  parseTime,
  reachable,
  readEntityDepartures,
  transitType,
  upcoming,
} from "./transit";

// Fixtures are shaped like each integration's attributes, with made-up stops.
const NOW = new Date(2026, 11, 7, 12, 50, 0).getTime();
const at = (h: number, m: number) => new Date(2026, 11, 7, h, m, 0);
const iso = (h: number, m: number) => at(h, m).toISOString();
const entity = (attributes: Record<string, unknown>, state = "ok", entity_id = "sensor.stop") => ({
  entity_id,
  state,
  attributes,
});

describe("parseTime", () => {
  it("reads ISO, unix seconds and milliseconds", () => {
    expect(parseTime(iso(13, 5), NOW)).toBe(at(13, 5).getTime());
    expect(parseTime(at(13, 5).getTime() / 1000, NOW)).toBe(at(13, 5).getTime());
    expect(parseTime(at(13, 5).getTime(), NOW)).toBe(at(13, 5).getTime());
    expect(parseTime(String(at(13, 5).getTime() / 1000), NOW)).toBe(at(13, 5).getTime());
  });

  it("puts a clock time on the right day around midnight", () => {
    expect(parseTime("13:05", NOW)).toBe(at(13, 5).getTime());
    const lateEvening = new Date(2026, 11, 7, 23, 55).getTime();
    expect(parseTime("00:10", lateEvening)).toBe(new Date(2026, 11, 8, 0, 10).getTime());
    const afterMidnight = new Date(2026, 11, 8, 0, 1).getTime();
    expect(parseTime("23:58", afterMidnight)).toBe(new Date(2026, 11, 7, 23, 58).getTime());
  });

  it("reads Python's str(datetime) and rejects nonsense", () => {
    expect(parseTime("2026-12-07 13:05:00", NOW)).toBe(at(13, 5).getTime());
    expect(parseTime("soon", NOW)).toBeUndefined();
    expect(parseTime(42, NOW)).toBeUndefined();
  });
});

describe("parseDelay", () => {
  it("reads seconds, minutes and durations", () => {
    expect(parseDelay(180, "s")).toBe(3);
    expect(parseDelay(-60, "s")).toBe(-1);
    expect(parseDelay(4, "min")).toBe(4);
    expect(parseDelay("+2", "min")).toBe(2);
    expect(parseDelay("0:03:00", "min")).toBe(3);
    expect(parseDelay("-0:01:00", "min")).toBe(-1);
    expect(parseDelay("", "min")).toBeUndefined();
    expect(parseDelay(null, "min")).toBeUndefined();
  });
});

describe("transitType", () => {
  it("knows the integrations' own words", () => {
    expect(transitType("subway", "")).toBe("subway");
    expect(transitType("ptMetro", "")).toBe("subway");
    expect(transitType("ptTram", "")).toBe("tram");
    expect(transitType("ptBusCity", "")).toBe("bus");
    expect(transitType("suburban", "")).toBe("suburban");
    expect(transitType("nationalExpress", "")).toBe("train");
    expect(transitType("regional", "")).toBe("regional");
    expect(transitType("ferry", "")).toBe("ferry");
  });

  it("guesses from the line's name otherwise", () => {
    expect(transitType(undefined, "U2")).toBe("subway");
    expect(transitType(undefined, "S 41")).toBe("suburban");
    expect(transitType(undefined, "RE 7")).toBe("regional");
    expect(transitType(undefined, "ICE 1234")).toBe("train");
    expect(transitType(undefined, "142")).toBe("bus");
    expect(transitType(undefined, "Q")).toBe("other");
  });
});

describe("integrations", () => {
  it("Berlin Transport: timestamp is real time, delay in seconds", () => {
    const st = entity({
      departures: [
        {
          line_name: "U2", line_type: "subway", time: "12:54", timestamp: iso(12, 54), direction: "Pankow",
          color: "#da421e", text_color: "#fff", cancelled: false, delay: 120, warnings: ["Lift out of order"],
          walking_time: 4, platform: "1", planned_platform: "1", other_stop_name: "Main Street",
        },
      ],
    });
    expect(detectPreset((st.attributes.departures as Record<string, unknown>[])[0])).toBe("berlin_transport");
    const [d] = readEntityDepartures(st, {}, NOW);
    expect(d).toMatchObject({
      line: "U2", type: "subway", destination: "Pankow", delay: 2, platform: "1", color: "#da421e",
      textColor: "#fff", cancelled: false, notes: ["Lift out of order"], walk: 4, stop: "Main Street",
    });
    expect(d.expected).toBe(at(12, 54).getTime());
    expect(d.planned).toBe(at(12, 52).getTime());
  });

  it("DB Infoscreen: unix timestamps, delay in minutes, isCancelled", () => {
    const st = entity({
      next_departures: [
        {
          train: "RE 7", destination: "Hafenstadt", platform: "13", scheduledPlatform: "12",
          scheduledDeparture: "13:04", delayDeparture: 3, departure_current: "13:07",
          departure_timestamp: at(13, 7).getTime() / 1000, scheduled_timestamp: at(13, 4).getTime() / 1000,
          isCancelled: false,
        },
        { train: "RB 23", destination: "Waldheim", scheduledDeparture: "13:15", delayDeparture: 0, isCancelled: true },
      ],
    });
    const [a, b] = readEntityDepartures(st, {}, NOW);
    expect(a).toMatchObject({ line: "RE 7", type: "regional", platform: "13", plannedPlatform: "12", delay: 3 });
    expect(a.expected).toBe(at(13, 7).getTime());
    expect(a.planned).toBe(at(13, 4).getTime());
    expect(b.cancelled).toBe(true);
    expect(b.expected).toBe(at(13, 15).getTime());
  });

  it("Wiener Linien: planned and real ISO times give the delay", () => {
    const st = entity({
      departures: [
        { line: "U4", towards: "Hütteldorf", type: "ptMetro", countdown: 5, time_planned: iso(12, 54), time_real: iso(12, 55), platform: "2" },
      ],
    });
    const [d] = readEntityDepartures(st, {}, NOW);
    expect(d).toMatchObject({ line: "U4", destination: "Hütteldorf", type: "subway", delay: 1 });
    expect(d.expected).toBe(at(12, 55).getTime());
  });

  it("HVV: departure already includes the delay (seconds)", () => {
    const st = entity({
      next: [{ departure: iso(12, 58), line: "S1", origin: "A", direction: "Seestadt", type: "S", id: "x", delay: 180, cancelled: false }],
    });
    const [d] = readEntityDepartures(st, {}, NOW);
    expect(d).toMatchObject({ line: "S1", destination: "Seestadt", delay: 3, type: "suburban" });
    expect(d.expected).toBe(at(12, 58).getTime());
    expect(d.planned).toBe(at(12, 55).getTime());
  });

  it("HAFAS: planned departure plus an H:MM:SS delay", () => {
    const st = entity({
      connections: [
        { origin: "A", departure: iso(13, 0), delay: "0:02:00", destination: "B", transfers: 0, canceled: false, products: "S 5" },
      ],
    });
    const [d] = readEntityDepartures(st, {}, NOW);
    expect(d).toMatchObject({ line: "S 5", destination: "B", delay: 2 });
    expect(d.expected).toBe(at(13, 2).getTime());
  });

  it("RMV: the first departure sits on the entity itself", () => {
    const st = entity({
      line: "U5", direction: "Preungesheim", departure_time: iso(12, 53), product: "U-Bahn", minutes: 3,
      next_departures: [{ line: "U5", direction: "Preungesheim", departure_time: iso(13, 3), product: "U-Bahn", minutes: 13 }],
    });
    const list = readEntityDepartures(st, {}, NOW);
    expect(list.map((d) => d.expected)).toEqual([at(12, 53).getTime(), at(13, 3).getTime()]);
    expect(list[0].type).toBe("subway");
  });

  it("one departure per entity: state is the time or the minutes", () => {
    const byTime = entity({ route: "Line 3", destination: "Harbour", delay: 1 }, iso(13, 10), "sensor.a");
    const [a] = readEntityDepartures(byTime, {}, NOW);
    expect(a).toMatchObject({ line: "Line 3", destination: "Harbour", delay: 1 });
    expect(a.expected).toBe(at(13, 10).getTime());

    const byMinutes = entity({ route: "17", final_stop: "Square", unit_of_measurement: "min" }, "6", "sensor.b");
    const [b] = readEntityDepartures(byMinutes, {}, NOW);
    expect(b.expected).toBe(NOW + 6 * 60_000);
  });

  it("fields map any other integration", () => {
    const st = entity({
      upcoming: [{ ln: { short: "7" }, goes_to: "Airport", leaves: iso(13, 0), late_s: 60, gate: "B" }],
    });
    const [d] = readEntityDepartures(
      st,
      {
        fields: {
          list: "upcoming",
          line: "ln.short",
          destination: "goes_to",
          time: "leaves",
          delay: "late_s",
          delay_unit: "s",
          platform: "gate",
          type: [],
        },
      },
      NOW,
    );
    expect(d).toMatchObject({ line: "7", destination: "Airport", delay: 1, platform: "B" });
  });

  it("an unavailable entity has no departures", () => {
    expect(readEntityDepartures(entity({ departures: [] }, "unavailable"), {}, NOW)).toEqual([]);
    expect(readEntityDepartures(undefined, {}, NOW)).toEqual([]);
  });
});

describe("transport.opendata.ch (#231)", () => {
  const dep = { line: "11", category: "T", number: "11", to: "Zürich, Auzelg", departure: iso(13, 5), departure_ts: at(13, 5).getTime() / 1000, delay: 3, platform: null, platform_changed: false, cancelled: false, direction: "H", direction_id: 0 };
  it("adds the delay to the timetable, and reads the type and destination", () => {
    const st = entity({ departures: [dep, { ...dep, line: "768", category: "B", delay: 0, cancelled: true }] });
    expect(detectPreset(dep)).toBe("swiss_transport");
    const [a, b] = readEntityDepartures(st, {}, NOW);
    expect(a).toMatchObject({ line: "11", type: "tram", destination: "Zürich, Auzelg", planned: at(13, 5).getTime(), expected: at(13, 8).getTime(), delay: 3 });
    expect(b).toMatchObject({ line: "768", type: "bus", cancelled: true, expected: at(13, 5).getTime() });
  });
});

describe("upcoming", () => {
  const list = readEntityDepartures(
    entity({
      departures: [
        { line_name: "100", line_type: "bus", timestamp: iso(13, 10), direction: "Zoo", delay: 0 },
        { line_name: "U2", line_type: "subway", timestamp: iso(12, 54), direction: "Pankow", delay: 0, walking_time: 6 },
        { line_name: "U2", line_type: "subway", timestamp: iso(12, 40), direction: "Pankow", delay: 0 },
        { line_name: "U2", line_type: "subway", timestamp: iso(13, 4), direction: "Pankow", delay: 0 },
      ],
    }),
    {},
    NOW,
  );

  it("drops what has left, sorts by time", () => {
    expect(upcoming(list, NOW).map((d) => d.expected)).toEqual([at(12, 54), at(13, 4), at(13, 10)].map((d) => d.getTime()));
  });

  it("filters by line, type and destination", () => {
    expect(upcoming(list, NOW, { lines: ["u2"] })).toHaveLength(2);
    expect(upcoming(list, NOW, { types: ["bus"] })).toHaveLength(1);
    expect(upcoming(list, NOW, { exclude_destinations: ["pank"] })).toHaveLength(1);
  });

  it("removes the same departure from two sensors", () => {
    expect(upcoming([...list, ...list], NOW)).toHaveLength(3);
  });

  it("knows minutes left and whether one can still make it", () => {
    const [first] = upcoming(list, NOW);
    expect(minutesUntil(first, NOW)).toBe(4);
    expect(reachable(first, NOW)).toBe(false);
    expect(reachable(first, NOW - 3 * 60_000)).toBe(true);
  });

  it("groups by line and destination", () => {
    const groups = groupByLine(upcoming(list, NOW));
    expect(groups.map((g) => [g.first.line, g.then.length])).toEqual([
      ["U2", 1],
      ["100", 0],
    ]);
  });
});

describe("a line set by hand (#127)", () => {
  // IDFM: one entity per departure, the time as the state, no line in the attributes.
  const idfm = {
    entity_id: "sensor.idfm_nanterre_0",
    state: new Date(NOW + 6 * 60_000).toISOString(),
    attributes: { device_class: "timestamp", destination: "Marne-la-Vallée Chessy", direction: "Marne-la-Vallée", platform: "2", status: "onTime", at_stop: false },
  };

  it("names the line, its colour and type where the sensor gives none", () => {
    const [d] = readEntityDepartures(idfm, { line: { name: "A", color: "#e3051c", type: "suburban" } }, NOW);
    expect(d).toMatchObject({ line: "A", color: "#e3051c", type: "suburban", destination: "Marne-la-Vallée Chessy", platform: "2" });
    expect(d.expected).toBe(NOW + 6 * 60_000);
  });

  it("leaves a line the sensor reports alone", () => {
    const st = { entity_id: "sensor.x", state: "5", attributes: { line: "U2", destination: "Pankow", color: "#da421e" } };
    const [d] = readEntityDepartures(st, { line: { name: "A", color: "#e3051c", type: "suburban" } }, NOW);
    expect(d).toMatchObject({ line: "U2", color: "#da421e", type: "subway" });
  });

  it("without one the line stays empty, as before", () => {
    const [d] = readEntityDepartures(idfm, {}, NOW);
    expect(d.line).toBe("");
  });
});

describe("arrival options", () => {
  it("reads conventional options, filters malformed entries and preserves order", () => {
    const [d] = readEntityDepartures(entity({ departures: [{ line: "7", destination: "End", time: iso(13, 0), arrival_options: [
      null, {}, { station: "Alpha", station_id: 42, arrival_time: iso(13, 10) },
      { station: "Alpha", station_id: 42, arrival_time: iso(13, 10) },
      { station: "Beta", arrival_time: "nonsense" }, { station: "Gamma", arrival_time: at(13, 30).getTime() / 1000 },
    ] }] }), {}, NOW);
    expect(d.arrivals).toEqual([
      { station: "Alpha", stationId: "42", arrivalTime: at(13, 10).getTime() },
      { station: "Beta" }, { station: "Gamma", arrivalTime: at(13, 30).getTime() },
    ]);
    const [without] = readEntityDepartures(entity({ line: "7", destination: "End", time: iso(13, 0) }), {}, NOW);
    expect(without).not.toHaveProperty("arrivals");
  });

  it("maps nested candidate paths and parses offsets and clock-only arrivals", () => {
    const departure = new Date(2026, 11, 7, 23, 55).getTime();
    const [d] = readEntityDepartures(entity({ departures: [{ line: "7", time: departure, details: { stops: [
      { place: { label: "Night", code: "n" }, times: { arrival: "00:10" } },
      { place: { label: "Offset" }, times: { arrival: "2026-12-08T01:20:00+02:00" } },
      { place: { label: "Invalid" }, times: { arrival: "25:70" } },
    ] } }] }), { fields: {
      arrival_options: ["missing", "details.stops"], arrival_station: ["missing", "place.label"],
      arrival_station_id: "place.code", arrival_time: "times.arrival",
    } }, departure);
    expect(d.arrivals).toEqual([
      { station: "Night", stationId: "n", arrivalTime: new Date(2026, 11, 8, 0, 10).getTime() },
      { station: "Offset", arrivalTime: Date.parse("2026-12-08T01:20:00+02:00") },
      { station: "Invalid" },
    ]);
  });

  it("merges options on duplicate departures without mutating the inputs", () => {
    const records = [{ line: "7", time: iso(13, 0), arrival_options: [{ station: "A", arrival_time: "13:10" }] },
      { line: "7", time: iso(13, 0), arrival_options: [{ station: "A", arrival_time: "13:10" }, { station: "B" }] }];
    const list = readEntityDepartures(entity({ departures: records }), {}, NOW);
    const before = JSON.stringify(list);
    const result = upcoming(list, NOW);
    expect(result).toHaveLength(1);
    expect(result[0].arrivals).toEqual([{ station: "A", arrivalTime: at(13, 10).getTime() }, { station: "B" }]);
    expect(JSON.stringify(list)).toBe(before);
  });
});
