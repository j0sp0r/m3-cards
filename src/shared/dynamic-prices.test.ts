import { describe, it, expect } from "vitest";
import {
  parsePriceList,
  slotsFromAttributes,
  slotsFromResponse,
  toHourly,
  isSubHourly,
  viewSlots,
  slotAt,
  levelOf,
  bestWindow,
  levelRunEnd,
  displayUnit,
  defaultDecimals,
  averagePrice,
  type PriceSlot,
} from "./dynamic-prices";

const H = 3_600_000;
const day0 = new Date(2026, 11, 18, 0, 0, 0).getTime();
const at = (h: number, m = 0) => day0 + h * H + m * 60_000;
const hours = (prices: number[], start = day0): PriceSlot[] =>
  prices.map((price, i) => ({ start: start + i * H, end: start + (i + 1) * H, price }));

describe("parsePriceList", () => {
  it("reads Tibber items (startsAt + total)", () => {
    const s = parsePriceList(
      [
        { startsAt: new Date(at(0)).toISOString(), total: 0.25 },
        { startsAt: new Date(at(1)).toISOString(), total: 0.2 },
      ],
      day0,
    );
    expect(s).toEqual([
      { start: at(0), end: at(1), price: 0.25 },
      { start: at(1), end: at(2), price: 0.2 },
    ]);
  });

  it("reads Nord Pool raw items with an end, and plain number lists spread over the day", () => {
    const raw = parsePriceList([{ start: new Date(at(3)).toISOString(), end: new Date(at(3, 15)).toISOString(), value: 0.1 }], day0);
    expect(raw[0].end).toBe(at(3, 15));
    const plain = parsePriceList(Array.from({ length: 24 }, (_, i) => i), day0);
    expect(plain).toHaveLength(24);
    expect(plain[5]).toEqual({ start: at(5), end: at(6), price: 5 });
  });

  it("skips nulls and unreadable items, and honours own keys", () => {
    expect(parsePriceList([null, null], day0)).toEqual([]);
    const s = parsePriceList([{ when: at(2) / 1000, cost: "0.3" }], day0, { startKey: "when", priceKey: "cost" });
    expect(s[0]).toEqual({ start: at(2), end: at(3), price: 0.3 });
  });
});

describe("slotsFromAttributes / slotsFromResponse", () => {
  it("merges today and tomorrow, preferring raw lists", () => {
    const today = Array.from({ length: 24 }, (_, i) => i / 100);
    const tomorrow = Array.from({ length: 24 }, () => 0.5);
    const s = slotsFromAttributes({ today, tomorrow }, at(10));
    expect(s).toHaveLength(48);
    expect(s[24].start).toBe(day0 + 24 * H);
  });

  it("finds the list nested in a service response", () => {
    const res = { prices: { Home: [{ start_time: new Date(at(4)).toISOString(), price: 0.31 }] } };
    expect(slotsFromResponse(res, at(9))).toEqual([{ start: at(4), end: at(5), price: 0.31 }]);
  });
});

describe("toHourly / views", () => {
  it("averages quarter hours into hours", () => {
    const q: PriceSlot[] = [0, 1, 2, 3].map((i) => ({ start: at(1, i * 15), end: at(1, (i + 1) * 15), price: i }));
    expect(isSubHourly(q)).toBe(true);
    expect(toHourly(q)).toEqual([{ start: at(1), end: at(2), price: 1.5 }]);
  });

  it("cuts today, tomorrow and the next 24 h", () => {
    const s = hours(Array.from({ length: 48 }, (_, i) => i));
    expect(viewSlots(s, "today", at(13, 40))).toHaveLength(24);
    expect(viewSlots(s, "tomorrow", at(13, 40))[0].price).toBe(24);
    const next = viewSlots(s, "next_24h", at(13, 40));
    expect(next[0].price).toBe(13);
    expect(next).toHaveLength(24);
    expect(slotAt(s, at(13, 40))).toBe(13);
  });
});

describe("levels", () => {
  it("relative to the average, ±10 % by default", () => {
    expect(levelOf(17, 20, { mode: "relative" })).toBe("cheap");
    expect(levelOf(19, 20, { mode: "relative" })).toBe("average");
    expect(levelOf(23, 20, { mode: "relative" })).toBe("expensive");
    expect(levelOf(-1, 20, { mode: "relative" })).toBe("negative");
  });
  it("fixed thresholds", () => {
    const rule = { mode: "fixed" as const, cheapBelow: 20, expensiveAbove: 30 };
    expect(levelOf(20, undefined, rule)).toBe("cheap");
    expect(levelOf(25, undefined, rule)).toBe("average");
    expect(levelOf(30, undefined, rule)).toBe("expensive");
  });
  it("finds how long the current level lasts", () => {
    const s = hours([1, 1, 1, 5, 5]);
    const lv = ["cheap", "cheap", "cheap", "expensive", "expensive"] as const;
    expect(levelRunEnd(s, [...lv], 1)).toBe(at(3));
    expect(levelRunEnd(s, [...lv], 3)).toBeUndefined();
  });
});

describe("bestWindow", () => {
  const s = hours([30, 28, 10, 9, 11, 25, 40, 42, 41, 20]);
  it("finds the cheapest three hours from now on", () => {
    const w = bestWindow(s, 3, at(0))!;
    expect([w.start, w.end, w.index]).toEqual([at(2), at(5), 2]);
    expect(w.average).toBe(10);
  });
  it("skips what has passed and the dearest run", () => {
    expect(bestWindow(s, 3, at(6))!.start).toBe(at(7));
    expect(bestWindow(s, 3, at(0), "dearest")!.start).toBe(at(6));
  });
  it("is undefined with fewer hours left, or for 0", () => {
    expect(bestWindow(s, 3, at(8, 30))).toBeUndefined();
    expect(bestWindow(s, 0, at(0))).toBeUndefined();
  });
  it("does not run across a gap", () => {
    const gap = [...hours([5, 5]), ...hours([1, 1], at(5))];
    expect(bestWindow(gap, 3, at(0))).toBeUndefined();
  });
});

describe("display", () => {
  it("shows €/kWh as cents", () => {
    expect(displayUnit("EUR/kWh")).toEqual({ factor: 100, unit: "ct" });
    expect(displayUnit("€/kWh")).toEqual({ factor: 100, unit: "ct" });
    expect(displayUnit("SEK/kWh")).toEqual({ factor: 1, unit: "SEK" });
    expect(displayUnit("EUR/kWh", { factor: 1, unit: "€" })).toEqual({ factor: 1, unit: "€" });
  });
  it("reads a service's missing unit from the size of the prices", () => {
    expect(displayUnit(undefined, undefined, hours([0.21, 0.34]))).toEqual({ factor: 100, unit: "ct" });
    expect(displayUnit(undefined, undefined, hours([85, 120]))).toEqual({ factor: 0.1, unit: "ct" });
    expect(displayUnit(undefined, undefined, hours([8, 12]))).toEqual({ factor: 1, unit: "" });
    expect(displayUnit(undefined, { factor: 1, unit: "€" }, hours([0.2]))).toEqual({ factor: 1, unit: "€" });
  });
  it("picks decimals from the size of the price", () => {
    expect(defaultDecimals(hours([0.25]), 100)).toBe(1);
    expect(defaultDecimals(hours([0.25]), 1)).toBe(3);
    expect(averagePrice([])).toBeUndefined();
  });
});

describe("Frank Energie lists (#191)", () => {
  it("reads total_price_eur_kwh without price_key, before the parts", () => {
    const now = Date.parse("2026-12-20T10:00:00+01:00");
    const slots = slotsFromAttributes(
      {
        prices: [
          { from: "2026-12-20T00:00:00+01:00", till: "2026-12-20T00:15:00+01:00", market_price: 0.14, energy_tax_price: 0.11, total_price_eur_kwh: 0.305 },
          { from: "2026-12-20T00:15:00+01:00", till: "2026-12-20T00:30:00+01:00", market_price: 0.15, energy_tax_price: 0.11, total_price_eur_kwh: 0.309 },
        ],
      },
      now,
    );
    expect(slots.map((s) => s.price)).toEqual([0.305, 0.309]);
    expect(slots[0].end - slots[0].start).toBe(15 * 60_000);
  });
});
