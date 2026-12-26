import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { HomeAssistant, M3EnergyCardConfig } from "./types";

interface Bar {
  label: string;
  value: number;
  isCurrent: boolean;
  segments?: number[];
  forecastValue?: number;
}

interface CardInternals {
  hass: HomeAssistant;
  _config: M3EnergyCardConfig;
  _monthCompletedValues: number[];
  _monthRealCount: number;
  setConfig(config: M3EnergyCardConfig): void;
  _fetchStackData(): Promise<void>;
  _buildBars(current: number): Bar[];
  _buildMonthBars(): Bar[];
  _stackBars(bars: Bar[]): Bar[];
  _currentSegments(): (number | undefined)[];
  _monthProjection(soFar: number): number;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-energy-card")).M3EnergyCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

const sensor = (state: string, unit = "kWh") => ({ state, attributes: { unit_of_measurement: unit, device_class: "energy" } });

type Rows = Record<string, unknown[]>;

function card(config: Partial<M3EnergyCardConfig>, states: Record<string, ReturnType<typeof sensor>>, rows: (msg: { statistic_ids: string[]; types: string[] }) => Rows): CardInternals {
  const c = Object.create(prototype) as CardInternals;
  for (const [key, value] of Object.entries({
    hass: {
      states,
      locale: { language: "en" },
      callWS: vi.fn(async (msg) => rows(msg)),
    },
    _config: undefined,
    _fold: { configure: () => undefined },
    _seriesData: new Map(),
    _dayValues: [],
    _monthCompletedValues: [],
    _monthCurrentValue: 0,
    _monthRealCount: 0,
    _loading: true,
    _markLoadedOnce: vi.fn(),
    _fetchDone: vi.fn(),
  })) {
    Object.defineProperty(c, key, { value, writable: true });
  }
  c.setConfig({ type: "custom:m3-energy-card", ...config } as M3EnergyCardConfig);
  return c;
}

const yesterday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - 1);
  return d.getTime();
};

describe("stacked energy card", () => {
  it("needs no `entity` beside a list, and one of the two", () => {
    expect(() => card({ entities: ["sensor.gas"] }, {}, () => ({}))).not.toThrow();
    const empty = card({ entities: [] }, {}, () => ({})) as unknown as { _config?: unknown };
    expect(empty._config).toBeUndefined();
  });

  it("stacks past and running days, each series by its own statistic type", async () => {
    const c = card(
      { days: 3, entities: ["sensor.gas", { entity: "sensor.power", statistic_type: "change" }] },
      { "sensor.gas": sensor("6.6"), "sensor.power": sensor("9000") },
      ({ statistic_ids: [id], types: [type] }) => ({
        [id]: id === "sensor.gas" ? [{ start: yesterday(), state: 4 }] : [{ start: yesterday(), change: type === "change" ? 20 : 0 }],
      }),
    );
    await c._fetchStackData();
    const bars = c._stackBars(c._buildBars(0));
    expect(bars[bars.length - 2].segments).toEqual([4, 20]);
    expect(bars[bars.length - 2].value).toBe(24);
    // Today: the gas meter's state, the lifetime meter's change since midnight.
    expect(bars[bars.length - 1].segments).toEqual([6.6, 20]);
  });

  it("counts a failing, a negative or an unavailable series as zero", async () => {
    const c = card(
      { days: 3, entities: ["sensor.bad", "sensor.neg", "sensor.off", "sensor.gone"] },
      { "sensor.bad": sensor("1"), "sensor.neg": sensor("-5"), "sensor.off": sensor("unavailable") },
      ({ statistic_ids: [id] }) => {
        if (id === "sensor.bad") throw new Error("no recorder");
        return { [id]: id === "sensor.gone" ? [] : [{ start: yesterday(), state: id === "sensor.neg" ? -3 : 2 }] };
      },
    );
    const quiet = [vi.spyOn(console, "warn"), vi.spyOn(console, "error")].map((s) => s.mockImplementation(() => undefined));
    await c._fetchStackData();
    quiet.forEach((s) => s.mockRestore());
    const bars = c._stackBars(c._buildBars(0));
    expect(bars[bars.length - 2].segments).toEqual([0, 0, 2, 0]);
    expect(c._currentSegments()).toEqual([1, 0, undefined, undefined]);
  });

  it("keeps what statistics hold for an unreadable sensor, and the bars over a failed refresh", async () => {
    let down = false;
    const c = card(
      { days: 3, statistic_type: "change", entities: ["sensor.a"] },
      { "sensor.a": sensor("unavailable") },
      () => {
        if (down) throw new Error("socket closed");
        return { "sensor.a": [{ start: yesterday(), change: 5 }] };
      },
    );
    await c._fetchStackData();
    expect(c._currentSegments()).toEqual([5]);
    const quiet = [vi.spyOn(console, "warn"), vi.spyOn(console, "error")].map((s) => s.mockImplementation(() => undefined));
    down = true;
    await new Promise((r) => setTimeout(r, 0));
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    await c._fetchStackData();
    vi.useRealTimers();
    quiet.forEach((s) => s.mockRestore());
    const bars = c._stackBars(c._buildBars(0));
    expect(bars[bars.length - 2].segments).toEqual([5]);
  });

  it("sums months, projects the total and keeps the longest history", async () => {
    const lastMonth = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 2).getTime();
    const older = new Date(new Date().getFullYear(), new Date().getMonth() - 2, 2).getTime();
    const c = card(
      { period: "month", months: 3, entities: ["sensor.a", "sensor.b"] },
      { "sensor.a": sensor("0"), "sensor.b": sensor("0") },
      ({ statistic_ids: [id] }) => ({
        [id]: id === "sensor.a" ? [{ start: older, change: 1 }, { start: lastMonth, change: 2 }] : [{ start: lastMonth, change: 10 }],
      }),
    );
    await c._fetchStackData();
    expect(c._monthCompletedValues).toEqual([1, 12]);
    expect(c._monthRealCount).toBe(2);
    const current = c._stackBars(c._buildMonthBars()).slice(-1)[0];
    expect(current.forecastValue).toBeCloseTo(c._monthProjection(current.value));
  });
});
