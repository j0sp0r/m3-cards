import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import { entityNameFrom } from "./ha-registry";

const hass = {
  states: {
    "light.a": { attributes: { friendly_name: "Desk Lamp Light" } },
    "light.lone": { attributes: { friendly_name: "Lone" } },
  },
  entities: { "light.a": { entity_id: "light.a", device_id: "d1" }, "light.lone": { entity_id: "light.lone" } },
  devices: { d1: { id: "d1", name: "Desk Lamp", area_id: "office" } },
  areas: { office: { area_id: "office", name: "Office" } },
} as unknown as HomeAssistant;

describe("entityNameFrom (#203)", () => {
  it("names by entity, device or area", () => {
    expect(entityNameFrom(hass, "light.a", undefined)).toBe("Desk Lamp Light");
    expect(entityNameFrom(hass, "light.a", "entity")).toBe("Light");
    expect(entityNameFrom(hass, "light.a", "device")).toBe("Desk Lamp");
    expect(entityNameFrom(hass, "light.a", "area")).toBe("Office");
  });
  it("keeps the own name without a device or an area", () => {
    expect(entityNameFrom(hass, "light.lone", "device")).toBe("Lone");
    expect(entityNameFrom(hass, "light.lone", "area")).toBe("Lone");
    expect(entityNameFrom(hass, "light.gone", "device")).toBe("light.gone");
  });
});
