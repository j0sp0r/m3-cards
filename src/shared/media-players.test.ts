import { describe, expect, it } from "vitest";
import {
  activePlayer,
  otherPlaying,
  volumeActionsFor,
  canGroup,
  groupMembers,
  groupToggleCall,
  groupVolume,
  groupVolumeCalls,
  playerList,
  playerRows,
  releasePick,
} from "./media-players";
import { FEATURE_GROUPING } from "./media-output";

const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });

describe("playerList", () => {
  it("puts the card's entity first and drops repeats and non-players", () => {
    expect(playerList("media_player.a", ["media_player.b", "media_player.a", "light.x", { entity: "media_player.c" }])).toEqual([
      "media_player.a",
      "media_player.b",
      "media_player.c",
    ]);
  });
  it("is just the entity without players", () => {
    expect(playerList("media_player.a", undefined)).toEqual(["media_player.a"]);
  });
});

describe("playerRows", () => {
  it("shows a grouped player under its leader, not as a row", () => {
    const states = {
      "media_player.a": st("playing", { group_members: ["media_player.a", "media_player.b"] }),
      "media_player.b": st("playing", { group_members: ["media_player.a", "media_player.b"] }),
      "media_player.c": st("off"),
    };
    expect(playerRows(["media_player.a", "media_player.b", "media_player.c"], states)).toEqual([
      { id: "media_player.a", members: ["media_player.b"] },
      { id: "media_player.c", members: [] },
    ]);
  });
  it("keeps a member as a row when its leader is not listed", () => {
    const states = { "media_player.b": st("playing", { group_members: ["media_player.x", "media_player.b"] }) };
    expect(playerRows(["media_player.b"], states)).toEqual([{ id: "media_player.b", members: [] }]);
  });
});

describe("activePlayer", () => {
  const rows = [{ id: "a", members: [] }, { id: "b", members: [] }, { id: "c", members: [] }];
  it("follows the one that plays", () => {
    expect(activePlayer(rows, { a: st("off"), b: st("paused"), c: st("playing") }, undefined)).toBe("c");
  });
  it("takes a paused one when nothing plays, else the first", () => {
    expect(activePlayer(rows, { a: st("off"), b: st("paused"), c: st("idle") }, undefined)).toBe("b");
    expect(activePlayer(rows, { a: st("off"), b: st("off"), c: st("idle") }, undefined)).toBe("a");
  });
  it("keeps a hand pick while it is a row", () => {
    expect(activePlayer(rows, { c: st("playing") }, "a")).toBe("a");
    expect(activePlayer(rows, { c: st("playing") }, "gone")).toBe("c");
  });
});

describe("releasePick", () => {
  const rows = [{ id: "a", members: [] }, { id: "b", members: [] }];
  it("lets go of a pick that played and stopped while another plays", () => {
    expect(releasePick("a", true, rows, { a: st("idle"), b: st("playing") })).toBe(true);
  });
  it("holds a pick that plays or is paused, or when nothing else plays", () => {
    expect(releasePick("a", true, rows, { a: st("paused"), b: st("playing") })).toBe(false);
    expect(releasePick("a", true, rows, { a: st("idle"), b: st("idle") })).toBe(false);
  });
  it("holds a pick made while it was off, though another plays", () => {
    expect(releasePick("a", false, rows, { a: st("off"), b: st("playing") })).toBe(false);
  });
});

describe("grouping", () => {
  const can = st("playing", { supported_features: FEATURE_GROUPING, group_members: ["a", "b"], volume_level: 0.6 });
  it("knows who can group", () => {
    expect(canGroup("a", { a: can })).toBe(true);
    expect(canGroup("a", { a: st("playing", { supported_features: 152461 }) })).toBe(false);
    expect(canGroup("a", { a: st("unavailable", { supported_features: FEATURE_GROUPING }) })).toBe(false);
  });
  it("joins an outsider and unjoins a member", () => {
    const states = { a: can };
    expect(groupToggleCall("a", "c", states)).toEqual({ domain: "media_player", service: "join", data: { entity_id: "a", group_members: ["c"] } });
    expect(groupToggleCall("a", "b", states)).toEqual({ domain: "media_player", service: "unjoin", data: { entity_id: "b" } });
    expect(groupToggleCall("a", "a", states)).toBeUndefined();
  });
  it("lists the group with the shown player first", () => {
    expect(groupMembers("b", { b: st("playing", { group_members: ["a", "b"] }) })).toEqual(["b", "a"]);
    expect(groupMembers("a", { a: st("playing") })).toEqual(["a"]);
  });
});

describe("group volume", () => {
  const states = {
    a: st("playing", { volume_level: 0.6 }),
    b: st("playing", { volume_level: 0.2 }),
    c: st("playing", {}),
  };
  it("is the mean of the members that report one", () => {
    expect(groupVolume(["a", "b", "c"], states)).toBeCloseTo(0.4);
    expect(groupVolume(["c"], states)).toBeUndefined();
  });
  it("scales every member by the same factor and caps at 1", () => {
    expect(groupVolumeCalls(["a", "b", "c"], states, 0.8).map((c) => c.data.volume_level)).toEqual([1, 0.4]);
    expect(groupVolumeCalls(["a", "b"], states, 0.2).map((c) => c.data.volume_level)).toEqual([0.3, 0.1]);
  });
  it("sets every member to the level from silence", () => {
    const quiet = { a: st("playing", { volume_level: 0 }), b: st("playing", { volume_level: 0 }) };
    expect(groupVolumeCalls(["a", "b"], quiet, 0.3).map((c) => c.data.volume_level)).toEqual([0.3, 0.3]);
  });
});

describe("activePlayer keeps an idle player shown (#158)", () => {
  const rows = [{ id: "a", members: [] }, { id: "b", members: [] }];
  const st = (state: string) => ({ state, attributes: {} });
  it("stays on a paused Cast player that went idle", () => {
    expect(activePlayer(rows, { a: st("off"), b: st("idle") }, undefined, "b")).toBe("b");
  });
  it("hands back once it is off, and follows another that plays", () => {
    expect(activePlayer(rows, { a: st("off"), b: st("off") }, undefined, "b")).toBe("a");
    expect(activePlayer(rows, { a: st("playing"), b: st("idle") }, undefined, "b")).toBe("a");
  });
});

describe("otherPlaying (#158)", () => {
  const st = (state: string) => ({ state, attributes: {} });
  it("is true only for a listed player playing outside the shown one's group", () => {
    const rows = [{ id: "a", members: ["c"] }, { id: "b", members: [] }];
    expect(otherPlaying(rows, { a: st("playing"), b: st("playing") }, "a")).toBe(true);
    expect(otherPlaying(rows, { a: st("playing"), b: st("paused") }, "a")).toBe(false);
    expect(otherPlaying([{ id: "a", members: [] }], { a: st("playing") }, "a")).toBe(false);
  });
});

describe("volumeActionsFor (#158)", () => {
  const ir = { action: "perform-action" };
  const sonos = { action: "toggle" };
  const cfg = {
    entity: "media_player.tv",
    volume_up_action: ir,
    players: ["media_player.kitchen", { entity: "media_player.sonos", volume_up_action: sonos }],
  };
  it("gives the card's actions to its own entity only", () => {
    expect(volumeActionsFor(cfg, "media_player.tv").up).toBe(ir);
    expect(volumeActionsFor(cfg, "media_player.kitchen")).toEqual({});
    expect(volumeActionsFor(cfg, "media_player.sonos").up).toBe(sonos);
  });
});
