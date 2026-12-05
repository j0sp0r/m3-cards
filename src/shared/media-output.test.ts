import { describe, expect, it } from "vitest";
import { FEATURE_GROUPING, normaliseOutputPlayers, outputCall, outputItems, resolveOutputMode } from "./media-output";

const states = {
  "media_player.kitchen": { state: "playing", attributes: { friendly_name: "Kitchen", group_members: ["media_player.kitchen", "media_player.bath"] } },
  "media_player.bath": { state: "playing", attributes: { friendly_name: "Bath" } },
  "media_player.office": { state: "idle", attributes: { friendly_name: "Office" } },
};

describe("normaliseOutputPlayers", () => {
  it("takes strings and objects, drops what is not a player", () => {
    expect(normaliseOutputPlayers(["media_player.a", { entity: "media_player.b", name: "B" }, "light.x", null, 3])).toEqual([
      { entity: "media_player.a" },
      { entity: "media_player.b", name: "B" },
    ]);
    expect(normaliseOutputPlayers(undefined)).toEqual([]);
  });
});

describe("resolveOutputMode", () => {
  it("auto groups where the player can, else transfers with Music Assistant", () => {
    expect(resolveOutputMode("auto", FEATURE_GROUPING, true)).toBe("join");
    expect(resolveOutputMode(undefined, 0, true)).toBe("transfer");
    expect(resolveOutputMode("auto", 0, false)).toBeUndefined();
  });
  it("an explicit mode needs what it uses", () => {
    expect(resolveOutputMode("transfer", FEATURE_GROUPING, false)).toBeUndefined();
    expect(resolveOutputMode("transfer", FEATURE_GROUPING, true)).toBe("transfer");
    expect(resolveOutputMode("join", 0, true)).toBeUndefined();
  });
});

describe("outputItems", () => {
  it("lists the player first, then the others, marking grouped ones in join mode", () => {
    const items = outputItems("media_player.kitchen", [{ entity: "media_player.bath" }, { entity: "media_player.office", name: "Study" }], states, "join");
    expect(items.map((i) => [i.label, i.selected])).toEqual([
      ["Kitchen", true],
      ["Bath", true],
      ["Study", false],
    ]);
  });
  it("in transfer mode only the player itself is current, and unknown entities drop", () => {
    const items = outputItems("media_player.kitchen", [{ entity: "media_player.bath" }, { entity: "media_player.gone" }], states, "transfer");
    expect(items.map((i) => [i.value, i.selected])).toEqual([
      ["media_player.kitchen", true],
      ["media_player.bath", false],
    ]);
  });
});

describe("outputCall", () => {
  it("transfers the queue to the picked player", () => {
    expect(outputCall("media_player.kitchen", "media_player.office", "transfer", states)).toEqual({
      domain: "music_assistant",
      service: "transfer_queue",
      data: { entity_id: "media_player.office", source_player: "media_player.kitchen" },
    });
  });
  it("joins a speaker, and takes a grouped one out again", () => {
    expect(outputCall("media_player.kitchen", "media_player.office", "join", states)?.service).toBe("join");
    expect(outputCall("media_player.kitchen", "media_player.bath", "join", states)).toEqual({
      domain: "media_player",
      service: "unjoin",
      data: { entity_id: "media_player.bath" },
    });
  });
  it("picking the player itself does nothing", () => {
    expect(outputCall("media_player.kitchen", "media_player.kitchen", "join", states)).toBeUndefined();
  });
});
