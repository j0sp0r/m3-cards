import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { M3HeadingCardConfig, M3HeadingChipConfig, StatusRule } from "./types";

interface HeadingInternals {
  _badge(): { text: string; rule?: StatusRule } | undefined;
  _chipValue(chip: M3HeadingChipConfig): string | undefined;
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

function cardWith(config: Partial<M3HeadingCardConfig>, states: Record<string, string>): HeadingInternals {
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
  return card;
}
const badge = (config: Partial<M3HeadingCardConfig>, states: Record<string, string> = {}) => cardWith(config, states)._badge();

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

describe("heading buttons with a value", () => {
  const value = (chip: M3HeadingChipConfig, states: Record<string, string> = {}) => cardWith({}, states)._chipValue(chip);

  it("say the entity's state, and hide at 0 unless told to stay", () => {
    expect(value({ entity: "sensor.open" }, { "sensor.open": "3" })).toBe("3 %");
    expect(value({ entity: "sensor.open" }, { "sensor.open": "0" })).toBeUndefined();
    expect(value({ entity: "sensor.open", show_zero: true }, { "sensor.open": "0.0" })).toBe("0,0 %");
  });
  it("count what is on", () => {
    const chip = { count_entities: ["light.a", "light.b", "light.c"] };
    expect(value(chip, { "light.a": "on", "light.b": "off", "light.c": "unavailable" })).toBe("1");
    expect(value(chip, { "light.a": "off" })).toBeUndefined();
    expect(value({ ...chip, show_zero: true }, { "light.a": "off" })).toBe("0");
  });
  it("stay, without a claim, while the entity cannot be reached", () => {
    expect(value({ entity: "sensor.open" }, { "sensor.open": "unavailable" })).toBe("–");
    expect(value({ entity: "sensor.gone" })).toBe("–");
  });
  it("need no value", () => {
    expect(value({ icon: "mdi:refresh" })).toBe("");
  });
});

interface HeadingRenderInternals {
  _renderActions(): { strings?: string[] } | undefined;
}

/** The template strings of the actions row, or "" when the card renders none. */
function actionsMarkup(config: Partial<M3HeadingCardConfig>, states: Record<string, string>): string {
  const card = cardWith(config, states) as unknown as HeadingRenderInternals;
  const result = card._renderActions();
  return result?.strings?.join("") ?? "";
}

describe("heading actions row", () => {
  it("holds the action at the right when every chip is hidden at 0", () => {
    const config: Partial<M3HeadingCardConfig> = {
      actions: [{ entity: "sensor.fenster" }, { entity: "sensor.turen" }],
      action: { name: "Alle", icon: "mdi:dots-grid" },
    };
    const hidden = { "sensor.fenster": "0", "sensor.turen": "0" };
    expect(actionsMarkup(config, hidden)).toContain('class="actions"');
    // A visible chip keeps the row, as before.
    expect(actionsMarkup(config, { "sensor.fenster": "2", "sensor.turen": "0" })).toContain('class="actions"');
  });
});
