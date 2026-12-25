import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

interface Playing {
  title: string;
  artist?: string;
}

interface MediaInternals {
  _renderPlayback(entity: { state: string }, attrs: Record<string, unknown>, name: string): Playing;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-media-card")).M3MediaCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

/** What the card hands to its mini row for a playing entity. */
function playing(attrs: Record<string, unknown>): Playing {
  const card = Object.create(prototype) as MediaInternals;
  const own = (key: string, value: unknown): void => {
    Object.defineProperty(card, key, { value });
  };
  own("_config", { type: "custom:m3-media-card", entity: "media_player.tv" });
  own("_fold", { folded: true });
  own("_syncWaveAnimation", () => undefined);
  own("_renderPlayingCompact", (view: Playing) => view);
  return card._renderPlayback({ state: "playing" }, attrs, "TV");
}

describe("media card content id", () => {
  it("a number, as Plex reports it, does not break the card", () => {
    expect(playing({ media_content_id: 38284, media_title: "Pilot" }).title).toBe("Pilot");
    expect(playing({ media_content_id: 38284 }).title).toBe("TV");
  });

  it("a file path still names the track when there is no title", () => {
    const shown = playing({ media_content_id: "http://nas/music/Artist/Album/02 - Song.mp3?token=1" });
    expect(shown.title).toBe("Song");
    expect(shown.artist).toBe("Artist");
  });
});
