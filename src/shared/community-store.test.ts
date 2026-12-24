import { describe, expect, it } from "vitest";
import { communityStoreLabel } from "./community-store";

const hass = (components: string[]) => ({ config: { components } }) as unknown as Parameters<typeof communityStoreLabel>[0];

describe("communityStoreLabel", () => {
  it("says Marketplace where it is built in, HACS on an older Home Assistant", () => {
    expect(communityStoreLabel(hass(["update", "marketplace"]))).toBe("updates_group_marketplace");
    expect(communityStoreLabel(hass(["update", "hacs"]))).toBe("updates_group_hacs");
    expect(communityStoreLabel(undefined)).toBe("updates_group_hacs");
  });
});
