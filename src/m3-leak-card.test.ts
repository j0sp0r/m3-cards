import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { HomeAssistant } from "./types";

interface LeakInternals {
  _buildRows(): Array<{ entity: string; rowState: string }>;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-leak-card")).M3LeakCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function rowState(state: string): string {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const card = Object.create(prototype) as LeakInternals;
  const hass = {
    states: {
      "binary_sensor.sink_leak": {
        entity_id: "binary_sensor.sink_leak",
        state,
        attributes: { friendly_name: "Sink" },
        last_changed: iso,
        last_updated: iso,
      },
    },
    entities: {},
    devices: {},
  } as unknown as HomeAssistant;
  Object.defineProperty(card, "hass", { value: hass });
  Object.defineProperty(card, "_now", { value: now });
  Object.defineProperty(card, "_config", {
    value: { type: "custom:m3-leak-card", sensors: [{ entity: "binary_sensor.sink_leak" }] },
  });
  return card._buildRows()[0].rowState;
}

describe("leak card row state", () => {
  it("on is wet, off is dry", () => {
    expect(rowState("on")).toBe("wet");
    expect(rowState("off")).toBe("dry");
  });

  it("unavailable is not dry", () => {
    expect(rowState("unavailable")).toBe("unavailable");
  });

  it("unknown is not dry either", () => {
    expect(rowState("unknown")).toBe("unavailable");
  });
});
