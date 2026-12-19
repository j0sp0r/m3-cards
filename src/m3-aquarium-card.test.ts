import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { HomeAssistant } from "./types";

interface AquariumInternals {
  shouldUpdate(changed: Map<string, unknown>): boolean;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-aquarium-card")).M3AquariumCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

const state = (s: string) => ({ state: s, attributes: {} });

function tick(config: Record<string, unknown>, before: Record<string, unknown>, after: Record<string, unknown>) {
  const card = Object.create(prototype) as AquariumInternals;
  const prev = { states: before } as unknown as HomeAssistant;
  const next = { states: after } as unknown as HomeAssistant;
  Object.defineProperty(card, "hass", { value: next });
  Object.defineProperty(card, "_config", { value: { type: "custom:m3-aquarium-card", variant: "classic", ...config } });
  return card.shouldUpdate(new Map([["hass", prev]]));
}

describe("classic aquarium card: repaints for its device tiles", () => {
  const temp = state("25");

  it("a slot device switching repaints", () => {
    expect(
      tick({ pump: { entity: "switch.pump" } }, { "switch.pump": state("off"), "sensor.t": temp }, { "switch.pump": state("on"), "sensor.t": temp }),
    ).toBe(true);
  });

  it("an extra device switching repaints", () => {
    expect(
      tick({ extra_devices: [{ entity: "switch.air" }] }, { "switch.air": state("off") }, { "switch.air": state("on") }),
    ).toBe(true);
  });

  it("an unrelated entity does not", () => {
    const pump = state("on");
    expect(
      tick({ pump: { entity: "switch.pump" } }, { "switch.pump": pump, "light.x": state("off") }, { "switch.pump": pump, "light.x": state("on") }),
    ).toBe(false);
  });
});
