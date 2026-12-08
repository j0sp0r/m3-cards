import { describe, expect, it, vi } from "vitest";
import { daysBegun,
  followEnergyPeriod,
  bucketOf,
  bucketsOf,
  getSharedPeriod,
  haEnergyCollection,
  isFuture,
  kindFromRange,
  periodFor,
  periodLabel,
  setSharedPeriod,
  shiftPeriod,
  subscribeSharedPeriod,
} from "./energy-period";

const NOW = new Date(2026, 10, 16, 20, 30); // Monday 16 Nov 2026
const words = { today: "Heute", yesterday: "Gestern" };

describe("energy periods", () => {
  it("starts weeks on Monday and months on the first", () => {
    expect(periodFor("week", NOW).start).toEqual(new Date(2026, 10, 16));
    expect(periodFor("week", new Date(2026, 10, 15)).start).toEqual(new Date(2026, 10, 9));
    expect(periodFor("month", NOW).start).toEqual(new Date(2026, 10, 1));
    expect(periodFor("month", NOW).end).toEqual(new Date(2026, 11, 1));
  });

  it("steps back and forward and knows the future", () => {
    const m = periodFor("month", NOW);
    expect(shiftPeriod(m, -1).start).toEqual(new Date(2026, 9, 1));
    expect(isFuture(shiftPeriod(m, 1), NOW)).toBe(true);
    expect(isFuture(m, NOW)).toBe(false);
  });

  it("buckets by hour, day and month", () => {
    expect(bucketOf("day")).toBe("hour");
    expect(bucketsOf(periodFor("day", NOW))).toHaveLength(24);
    expect(bucketsOf(periodFor("month", NOW))).toHaveLength(30);
    expect(bucketsOf(periodFor("year", NOW))).toHaveLength(12);
  });

  it("names the period", () => {
    expect(periodLabel(periodFor("day", NOW), "de", NOW, words)).toBe("Heute, 16. Nov.");
    expect(periodLabel(periodFor("week", new Date(2026, 10, 12)), "de", NOW, words)).toBe("9. – 15. Nov.");
    expect(periodLabel(periodFor("month", NOW), "de", NOW, words)).toBe("November 2026");
    expect(periodLabel(periodFor("year", NOW), "en", NOW, words)).toBe("2026");
  });

  it("shares one period per key", () => {
    const seen: string[] = [];
    const unsub = subscribeSharedPeriod("t", () => periodFor("day", NOW), (p) => seen.push(p.kind));
    setSharedPeriod("t", periodFor("week", NOW));
    expect(getSharedPeriod("t", () => periodFor("day", NOW)).kind).toBe("week");
    unsub();
    setSharedPeriod("t", periodFor("month", NOW));
    expect(seen).toEqual(["week"]);
  });

  it("finds a native energy collection only where one exists", () => {
    expect(haEnergyCollection({})).toBeUndefined();
    const c = { start: new Date() };
    expect(haEnergyCollection({ _energy: c })).toBe(c);
    expect(haEnergyCollection({ _energy_x: c }, "x")).toBe(c);
    expect(haEnergyCollection({ _energy_x: c }, "energy_x")).toBe(c);
    expect(haEnergyCollection({ _energy: c }, "energy")).toBe(c);
    expect(kindFromRange(new Date(2026, 10, 1), new Date(2026, 10, 30, 23, 59))).toBe("month");
  });
});

describe("daysBegun", () => {
  const at = (s: string) => new Date(s);
  it("counts today and no day still to come", () => {
    const month = periodFor("month", at("2026-11-27T10:00:00"));
    expect(daysBegun(month.start, month.end, at("2026-11-27T10:00:00"))).toBe(27);
    expect(daysBegun(month.start, month.end, at("2026-11-01T00:00:00"))).toBe(1);
  });
  it("counts every day of a period that is over, and none of one ahead", () => {
    const oct = periodFor("month", at("2026-10-15T12:00:00"));
    expect(daysBegun(oct.start, oct.end, at("2026-11-27T10:00:00"))).toBe(31);
    const dec = periodFor("month", at("2026-12-15T12:00:00"));
    expect(daysBegun(dec.start, dec.end, at("2026-11-27T10:00:00"))).toBe(0);
    const day = periodFor("day", at("2026-11-20T12:00:00"));
    expect(daysBegun(day.start, day.end, at("2026-11-27T10:00:00"))).toBe(1);
  });
});

describe("followEnergyPeriod", () => {
  it("follows the shared period and lets go", () => {
    const seen: string[] = [];
    const f = followEnergyPeriod(undefined, "follow-test", () => periodFor("day", new Date(2026, 11, 7)), (p) => seen.push(p.kind));
    expect(f.period.kind).toBe("day");
    setSharedPeriod("follow-test", periodFor("week", new Date(2026, 11, 7)));
    f.stop();
    setSharedPeriod("follow-test", periodFor("month", new Date(2026, 11, 7)));
    expect(seen).toEqual(["week"]);
  });

  it("adopts Home Assistant's selection where its collection exists", () => {
    const coll = { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30, 23, 59), subscribe: () => () => undefined };
    const f = followEnergyPeriod({ _energy: coll }, "energy", () => periodFor("day", new Date(2026, 11, 7)), () => undefined);
    expect(f.period.kind).toBe("month");
    expect(f.period.start.getMonth()).toBe(10);
    f.stop();
  });
});

describe("followEnergyPeriod with a late collection", () => {
  it("joins Home Assistant's collection once it appears", () => {
    vi.useFakeTimers();
    try {
      const conn: Record<string, unknown> = {};
      const seen: string[] = [];
      const f = followEnergyPeriod(conn, "late-test", () => periodFor("day", new Date(2026, 11, 7)), (p) => seen.push(p.kind), "energy");
      expect(f.period.kind).toBe("day");
      let notify: (() => void) | undefined;
      const coll = {
        start: new Date(2026, 10, 1),
        end: new Date(2026, 10, 30, 23, 59),
        subscribe: (cb: () => void) => {
          notify = cb;
          return () => (notify = undefined);
        },
      };
      conn._energy = coll;
      vi.advanceTimersByTime(1000);
      expect(seen).toEqual(["month"]);
      coll.start = new Date(2026, 9, 5);
      coll.end = new Date(2026, 9, 5, 23, 59);
      notify?.();
      expect(seen).toEqual(["month", "day"]);
      f.stop();
      expect(notify).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
