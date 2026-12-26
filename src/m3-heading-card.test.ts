import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { M3HeadingCardConfig, StatusRule } from "./types";

interface HeadingInternals {
  _badge(): { text: string; rule?: StatusRule } | undefined;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-heading-card")).M3HeadingCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function badge(config: Partial<M3HeadingCardConfig>, states: Record<string, string> = {}) {
  const card = Object.create(prototype) as HeadingInternals;
  Object.defineProperty(card, "_config", { value: { type: "custom:m3-heading-card", style: "status", ...config } });
  Object.defineProperty(card, "hass", {
    value: {
      locale: { language: "de" },
      states: Object.fromEntries(
        Object.entries(states).map(([id, state]) => [id, { state, attributes: { unit_of_measurement: "%" } }]),
      ),
      formatEntityState: (s: { state: string }) => `${s.state.replace(".", ",")} %`,
    },
  });
  return card._badge();
}

const RULES: StatusRule[] = [{ above: 90, color: "red" }, { above: 70, color: "orange", label: "High" }, { color: "green" }];

describe("heading badge", () => {
  it("is written as Home Assistant writes the state", () => {
    expect(badge({ badge: "sensor.memory" }, { "sensor.memory": "23.1" })?.text).toBe("23,1 %");
  });
  it("takes its own decimals, and leaves a state that is no number alone", () => {
    expect(badge({ badge: "sensor.memory", decimals: 0 }, { "sensor.memory": "23.1" })?.text).toBe("23 %");
    expect(badge({ badge: "sensor.memory", decimals: 2 }, { "sensor.memory": "23.1" })?.text).toBe("23,10 %");
    expect(badge({ badge: "sensor.memory", decimals: 1 }, { "sensor.memory": "unavailable" })?.text).toBe("unavailable %");
  });
  it("takes the first rule its value matches", () => {
    const at = (v: string) => badge({ badge: "sensor.memory", states: RULES }, { "sensor.memory": v });
    expect(at("95")?.rule?.color).toBe("red");
    expect(at("80")?.text).toBe("High");
    expect(at("10")?.rule?.color).toBe("green");
  });
  it("rules count by the number of entities that are on", () => {
    const count = { count_entities: ["light.a", "light.b"], states: [{ above: 1, color: "red" }] };
    expect(badge(count, { "light.a": "on", "light.b": "on" })?.rule?.color).toBe("red");
    expect(badge(count, { "light.a": "on", "light.b": "off" })?.rule).toBeUndefined();
  });
  it("fixed text stays as it is", () => {
    expect(badge({ badge: "Beta" })).toEqual({ text: "Beta", rule: undefined });
  });
});
