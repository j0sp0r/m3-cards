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

describe("hide_when_idle", () => {
  function player(state: string, playable: boolean) {
    const entity = { entity_id: "media_player.tv", state, last_changed: "now" };
    const callWS = vi.fn(async () => ({ children: [{ can_play: playable }] }));
    const card = Object.create(prototype, {
      _config: { value: { entity: entity.entity_id, hide_when_idle: true } },
      hass: { value: { states: { [entity.entity_id]: entity }, callWS } },
      hidden: { value: false, writable: true },
      dispatchEvent: { value: vi.fn() },
    }) as { hidden: boolean; _syncHidden(): void };
    return { card, entity, callWS };
  }

  it("starts hidden until the first idle queue confirms a playable item", async () => {
    const { card, callWS } = player("idle", true);
    card._syncHidden();
    expect(card.hidden).toBe(true);
    await vi.waitFor(() => expect(card.hidden).toBe(false));
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it("stays visible on a stop until the queue answers", async () => {
    const { card, entity } = player("playing", false);
    card._syncHidden();
    entity.state = "idle";
    card._syncHidden();
    expect(card.hidden).toBe(false);
    await vi.waitFor(() => expect(card.hidden).toBe(true));
  });
});
