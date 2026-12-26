import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { M3BatteryCardConfig } from "./types";

interface Row {
  entity: string;
}
interface BatteryInternals {
  _buildRows(): Row[];
  _sortRows(rows: Row[]): Row[];
  _splitRows(rows: Row[]): { visible: Row[]; hidden: Row[]; note?: string };
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-battery-card")).M3BatteryCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

/** Splits a card whose entities have the given states, keyed by entity id. */
function split(states: Record<string, string>, config: Partial<M3BatteryCardConfig> = {}) {
  const c = Object.create(prototype) as BatteryInternals;
  const entities = Object.keys(states).map((entity) => ({ entity }));
  Object.defineProperty(c, "_config", {
    value: { type: "custom:m3-battery-card", auto_discover: false, entities, ...config },
  });
  Object.defineProperty(c, "hass", {
    value: {
      language: "en",
      states: Object.fromEntries(Object.entries(states).map(([id, state]) => [id, { state, attributes: {} }])),
    },
  });
  const result = c._splitRows(c._sortRows(c._buildRows()));
  const ids = (rows: Row[]) => rows.map((r) => r.entity.split(".")[1]);
  return { visible: ids(result.visible), hidden: ids(result.hidden), note: result.note };
}

const levels = (...values: (number | string)[]) =>
  Object.fromEntries(values.map((v, i) => [`sensor.b${i}`, String(v)]));

describe("battery card max_level", () => {
  it("shows only batteries at or below the limit, the rest hidden in order", () => {
    expect(split(levels(64, 8, 91, 27), { max_level: 30 })).toEqual({
      visible: ["b1", "b3"],
      hidden: ["b0", "b2"],
      note: undefined,
    });
  });

  it("compares the rounded level, as the row shows it", () => {
    expect(split(levels(30, 30.4, 30.5), { max_level: 30 }).visible).toEqual(["b0", "b1"]);
  });

  it("treats a low binary sensor as within the limit and a normal one as above", () => {
    const result = split({ "binary_sensor.low": "on", "binary_sensor.fine": "off" }, { max_level: 30 });
    expect(result.visible).toEqual(["low"]);
    expect(result.hidden).toEqual(["fine"]);
  });

  it("keeps the old split without a limit", () => {
    const states = levels("unavailable", "unavailable", "unavailable", 8);
    expect(split(states, { max_visible: 3 }).hidden).toEqual(["b3"]);
    expect(split(states).hidden).toEqual([]);
  });

  it.each([150, -5, "abc", ""])("ignores the invalid value %j", (value) => {
    expect(split(levels(8, 64), { max_level: value as number }).visible).toEqual(["b0", "b1"]);
  });

  it("reads a quoted number", () => {
    expect(split(levels(8, 64), { max_level: "30" as unknown as number }).visible).toEqual(["b0"]);
  });

  it("caps the readable rows within the limit with max_visible", () => {
    const result = split(levels(5, 4, 3, 2, 1, 90), { max_level: 30, max_visible: 3 });
    expect(result.visible).toEqual(["b4", "b3", "b2"]);
    expect(result.hidden).toEqual(["b1", "b0", "b5"]);
  });

  it("shows every row within the limit for max_visible 0", () => {
    expect(split(levels(5, 4, 3, 2, 1), { max_level: 30, max_visible: 0 }).visible).toHaveLength(5);
  });

  it("does not let unavailable batteries use up max_visible slots", () => {
    const states = levels("unavailable", "unknown", "unavailable", 8);
    expect(split(states, { max_level: 30, max_visible: 3 }).visible).toHaveLength(4);
  });

  it("says so when no battery is within the limit", () => {
    expect(split(levels(64, 91), { max_level: 30 }).note).toBe("No battery at or below 30 %");
    expect(split(levels(64, "unavailable"), { max_level: 30 }).note).toBeUndefined();
    expect(split({}, { max_level: 30 }).note).toBeUndefined();
  });
});
