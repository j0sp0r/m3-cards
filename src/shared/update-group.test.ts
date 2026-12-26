import { describe, expect, it } from "vitest";
import { updateGroup } from "./update-group";
import type { HassEntity, HomeAssistant } from "../types";

const st = (attributes = {}) => ({ state: "on", attributes }) as unknown as HassEntity;
const hass = (platform?: string) => ({ entities: { "update.x": { platform } } }) as unknown as HomeAssistant;

describe("updateGroup", () => {
  it("knows a mirrored instance before the registry is loaded", () => {
    expect(updateGroup(hass("remote_homeassistant"), "update.x", st({ device_class: "firmware" }))).toBe("remote");
  });
  it("tells core, add-on, Marketplace and firmware apart", () => {
    expect(updateGroup(undefined, "update.home_assistant_core_update", st(), undefined, "hassio")).toBe("core");
    expect(updateGroup(hass("hassio"), "update.x", st())).toBe("addon");
    expect(updateGroup(hass("marketplace"), "update.x", st())).toBe("hacs");
    expect(updateGroup(hass("mqtt"), "update.x", st())).toBe("firmware");
    expect(updateGroup(hass(), "update.x", st())).toBe("other");
  });
  it("lets a pattern win", () => {
    expect(updateGroup(hass("mqtt"), "update.x", st(), { x: "addon" })).toBe("addon");
  });
});
