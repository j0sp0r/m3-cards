import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { M3EnergyCardConfig } from "./types";

interface EditorInternals {
  _config: M3EnergyCardConfig;
  _addSeries(): void;
  _removeSeries(index: number): void;
  _moveSeries(index: number, by: -1 | 1): void;
  _seriesChanged(index: number, ev: CustomEvent): void;
  _entitiesSchema(): Array<{ name: string }>;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-energy-card-editor")).M3EnergyCardEditor.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function editor(config: Partial<M3EnergyCardConfig>): EditorInternals {
  const ed = Object.create(prototype) as EditorInternals;
  Object.defineProperty(ed, "dispatchEvent", { value: vi.fn() });
  Object.defineProperty(ed, "_t", { value: (k: string) => k });
  Object.defineProperty(ed, "_config", { value: { type: "custom:m3-energy-card", ...config }, writable: true });
  return ed;
}

const change = (value: Record<string, string>) => new CustomEvent("value-changed", { detail: { value } });
const fields = (ed: EditorInternals) => ed._entitiesSchema().map((f) => f.name);

describe("energy card editor: stacked bars", () => {
  it("makes the card's sensor the bottom series when a second is added", () => {
    const ed = editor({ entity: "sensor.gas" });
    ed._addSeries();
    ed._seriesChanged(1, change({ entity: "sensor.power" }));
    expect(ed._config.entities).toEqual(["sensor.gas", "sensor.power"]);
    expect(ed._config.entity).toBeUndefined();
    expect(fields(ed)).not.toContain("entity");
  });

  it("stores a statistic type only where it differs from the card's", () => {
    const ed = editor({ entities: ["sensor.a", "sensor.b"] });
    ed._seriesChanged(0, change({ statistic_type: "state" }));
    ed._seriesChanged(1, change({ statistic_type: "change" }));
    expect(ed._config.entities).toEqual(["sensor.a", { entity: "sensor.b", statistic_type: "change" }]);
  });

  it("switches an active report off when the card becomes stacked", () => {
    const ed = editor({ entity: "sensor.a", notify_enabled: true });
    ed._addSeries();
    expect(ed._config.notify_enabled).toBe(false);
  });

  it("keeps a series' own statistic type when another field is edited", () => {
    const ed = editor({ period: "month", entities: [{ entity: "sensor.a", statistic_type: "change" }] });
    ed._seriesChanged(0, change({ name: "A", statistic_type: "change" }));
    expect(ed._config.entities).toEqual([{ entity: "sensor.a", statistic_type: "change", name: "A" }]);
  });

  it("reorders, and goes back to `entity` once the list is emptied", () => {
    const ed = editor({ entities: ["sensor.a", "sensor.b"] });
    ed._moveSeries(1, -1);
    expect(ed._config.entities).toEqual(["sensor.b", "sensor.a"]);
    ed._removeSeries(0);
    ed._removeSeries(0);
    expect(ed._config.entities).toBeUndefined();
    expect(ed._config.entity).toBe("sensor.a");
    expect(fields(ed)).toContain("entity");
  });
});
