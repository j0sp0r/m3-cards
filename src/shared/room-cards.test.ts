import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import { roomCardConditionEntities, roomCardVisible } from "./room-cards";

const NOW = Date.parse("2026-12-07T16:00:00Z");

function hassWith(states: Record<string, string>): HomeAssistant {
  const out: Record<string, unknown> = {};
  for (const [id, state] of Object.entries(states)) {
    out[id] = {
      entity_id: id,
      state,
      attributes: {},
      last_changed: "2026-12-07T15:00:00Z",
      last_updated: "2026-12-07T15:00:00Z",
    };
  }
  return { states: out } as unknown as HomeAssistant;
}

describe("roomCardVisible", () => {
  const hass = hassWith({
    "switch.washer": "on",
    "media_player.tv": "playing",
    "light.desk": "off",
    "sensor.power": "140",
  });

  it("returns false for undefined card and true when no visibility rules are set", () => {
    expect(roomCardVisible(hass, undefined, NOW)).toBe(false);
    expect(roomCardVisible(hass, { type: "custom:m3-button-card", entity: "light.desk" }, NOW)).toBe(true);
  });

  it("respects hidden boolean and rendered template strings", () => {
    expect(roomCardVisible(hass, { type: "x", hidden: true }, NOW)).toBe(false);
    expect(roomCardVisible(hass, { type: "x", hidden: "true" }, NOW)).toBe(false);
    expect(roomCardVisible(hass, { type: "x", hidden: "false" }, NOW)).toBe(true);
    expect(roomCardVisible(hass, { type: "x", hidden: "{{ states('switch.washer') == 'on' }}" }, NOW)).toBe(true);
  });

  it("evaluates visible condition against explicit entity and value", () => {
    expect(
      roomCardVisible(
        hass,
        { type: "custom:m3-detail-card", entity: "sensor.power", visible: { entity: "switch.washer" } },
        NOW,
      ),
    ).toBe(true);
    expect(
      roomCardVisible(
        hass,
        {
          type: "custom:m3-detail-card",
          entity: "sensor.power",
          visible: { entity: "media_player.tv", value: "playing" },
        },
        NOW,
      ),
    ).toBe(true);
    expect(
      roomCardVisible(
        hass,
        {
          type: "custom:m3-detail-card",
          entity: "sensor.power",
          visible: { entity: "media_player.tv", value: "paused" },
        },
        NOW,
      ),
    ).toBe(false);
  });

  it("falls back to card.entity when condition omits entity", () => {
    expect(
      roomCardVisible(
        hass,
        { type: "custom:m3-detail-card", entity: "sensor.power", visible: { above: 100 } },
        NOW,
      ),
    ).toBe(true);
    expect(
      roomCardVisible(
        hass,
        { type: "custom:m3-button-card", entity: "light.desk", visible: { value: "on" } },
        NOW,
      ),
    ).toBe(false);
  });

  it("evaluates template-based visible conditions", () => {
    expect(
      roomCardVisible(
        hass,
        { type: "custom:m3-status-card", visible: { template: "true" } },
        NOW,
      ),
    ).toBe(true);
    expect(
      roomCardVisible(
        hass,
        { type: "custom:m3-status-card", visible: { template: "false" } },
        NOW,
      ),
    ).toBe(false);
    expect(
      roomCardVisible(
        hass,
        { type: "custom:m3-status-card", visible: { template: "{{ is_state('switch.washer', 'on') }}" } },
        NOW,
      ),
    ).toBe(false);
  });

  it("requires all conditions in an array to hold", () => {
    expect(
      roomCardVisible(
        hass,
        {
          type: "custom:m3-detail-card",
          entity: "sensor.power",
          visible: [{ entity: "switch.washer" }, { above: 100 }],
        },
        NOW,
      ),
    ).toBe(true);
    expect(
      roomCardVisible(
        hass,
        {
          type: "custom:m3-detail-card",
          entity: "sensor.power",
          visible: [{ entity: "switch.washer" }, { above: 200 }],
        },
        NOW,
      ),
    ).toBe(false);
  });
});

describe("roomCardConditionEntities", () => {
  it("collects condition entities and fallback card.entity", () => {
    expect(roomCardConditionEntities(undefined)).toEqual([]);
    expect(
      roomCardConditionEntities([
        { type: "custom:m3-button-card", entity: "light.desk" },
        { type: "custom:m3-detail-card", entity: "sensor.power", visible: { entity: "switch.washer" } },
        {
          type: "custom:m3-detail-card",
          entity: "sensor.power",
          visible: [{ entity: "media_player.tv" }, { above: 50 }],
        },
      ]),
    ).toEqual(["switch.washer", "media_player.tv", "sensor.power"]);
  });
});
