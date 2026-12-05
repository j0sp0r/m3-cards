import { describe, it, expect } from "vitest";
import type { M3MediaCardConfig } from "../types";
import {
  isCompactPlayingLayout,
  resolveCompactExtras,
  compactDeviceLabel,
  mergeMediaEditorPatch,
} from "./media-compact";

describe("isCompactPlayingLayout", () => {
  it("recognises compact and mini, rejects full and undefined", () => {
    expect(isCompactPlayingLayout("compact")).toBe(true);
    expect(isCompactPlayingLayout("mini")).toBe(true);
    expect(isCompactPlayingLayout("full")).toBe(false);
    expect(isCompactPlayingLayout(undefined)).toBe(false);
  });
});

describe("resolveCompactExtras", () => {
  it("defaults both extras off when omitted so existing compact cards do not grow", () => {
    expect(resolveCompactExtras({}, false)).toEqual({ showDevice: false, showVolume: false });
    expect(resolveCompactExtras(undefined, false)).toEqual({ showDevice: false, showVolume: false });
  });

  it("enables player name and volume only when explicitly set to true", () => {
    expect(resolveCompactExtras({ show_device_chip: true }, false)).toEqual({
      showDevice: true,
      showVolume: false,
    });
    expect(resolveCompactExtras({ show_volume: true }, false)).toEqual({
      showDevice: false,
      showVolume: true,
    });
    expect(resolveCompactExtras({ show_device_chip: true, show_volume: true }, false)).toEqual({
      showDevice: true,
      showVolume: true,
    });
    expect(resolveCompactExtras({ show_device_chip: false, show_volume: false }, false)).toEqual({
      showDevice: false,
      showVolume: false,
    });
  });

  it("suppresses both extras while a full card is folded via collapsible", () => {
    expect(resolveCompactExtras({ show_device_chip: true, show_volume: true }, true)).toEqual({
      showDevice: false,
      showVolume: false,
    });
  });
});

describe("compactDeviceLabel", () => {
  it("returns the name when opted in and distinct from the title", () => {
    expect(compactDeviceLabel("Office Display", "Enjoy the Silence", true)).toBe("Office Display");
  });

  it("hides the label when disabled, empty, or identical to the title fallback", () => {
    expect(compactDeviceLabel("Office Display", "Enjoy the Silence", false)).toBeUndefined();
    expect(compactDeviceLabel("", "Enjoy the Silence", true)).toBeUndefined();
    expect(compactDeviceLabel("Office TV", "Office TV", true)).toBeUndefined();
  });
});

describe("mergeMediaEditorPatch", () => {
  const base: M3MediaCardConfig = { type: "custom:m3-media-card", entity: "media_player.office" };

  it("drops hydrated defaults when switching from full to compact", () => {
    const merged = mergeMediaEditorPatch(base, {
      playing_layout: "compact",
      show_volume: true,
      show_device_chip: true,
    });
    expect(merged.playing_layout).toBe("compact");
    expect(merged.show_volume).toBeUndefined();
    expect(merged.show_device_chip).toBeUndefined();
  });

  it("drops hydrated defaults when switching from compact back to full", () => {
    const prev: M3MediaCardConfig = { ...base, playing_layout: "compact" };
    const merged = mergeMediaEditorPatch(prev, {
      playing_layout: "full",
      show_volume: false,
      show_device_chip: false,
    });
    expect(merged.playing_layout).toBe("full");
    expect(merged.show_volume).toBeUndefined();
    expect(merged.show_device_chip).toBeUndefined();
  });

  it("keeps explicit toggles intact when staying in compact or switching layouts", () => {
    const compact: M3MediaCardConfig = { ...base, playing_layout: "compact" };
    const toggled = mergeMediaEditorPatch(compact, {
      playing_layout: "compact",
      show_volume: true,
      show_device_chip: true,
    });
    expect(toggled.show_volume).toBe(true);
    expect(toggled.show_device_chip).toBe(true);

    const switched = mergeMediaEditorPatch(toggled, {
      playing_layout: "full",
      show_volume: true,
      show_device_chip: true,
    });
    expect(switched.show_volume).toBe(true);
    expect(switched.show_device_chip).toBe(true);
  });

  it("preserves explicit full-only options hidden from the compact schema", () => {
    const prev: M3MediaCardConfig = {
      ...base,
      playing_layout: "compact",
      show_source_select: true,
      meta_chips: ["year"],
    };
    const merged = mergeMediaEditorPatch(prev, { playing_layout: "compact", show_volume: true });
    expect(merged.show_source_select).toBe(true);
    expect(merged.meta_chips).toEqual(["year"]);
    expect(merged.show_volume).toBe(true);
  });
});
