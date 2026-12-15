import { describe, expect, it } from "vitest";
import { isMusicSource, linkPlatform, spotifyLink } from "./media-links";

const TRACK = "spotify:track:0zoS7dKEZaiciffRzov7cG";

describe("spotifyLink", () => {
  it("opens the Spotify app bare on a phone, so the playing song does not start over", () => {
    expect(spotifyLink(TRACK, "Spotify", "android")).toBe(
      "intent://#Intent;scheme=spotify;package=com.spotify.music;end",
    );
    expect(spotifyLink(TRACK, "Spotify", "ios")).toBe("spotify:");
  });

  it("shows what plays on Spotify's web page on a computer", () => {
    expect(spotifyLink(TRACK, "Spotify", "desktop")).toBe("https://open.spotify.com/track/0zoS7dKEZaiciffRzov7cG");
    expect(spotifyLink(undefined, "Spotify", "desktop")).toBe("https://open.spotify.com/");
  });

  it("leaves other sources alone", () => {
    expect(spotifyLink("https://example.com/stream.mp3", "Radio", "android")).toBeUndefined();
    expect(spotifyLink(undefined, "YouTube Music", "desktop")).toBeUndefined();
  });
});

describe("linkPlatform", () => {
  it("tells a phone from a computer", () => {
    expect(linkPlatform("Mozilla/5.0 (Linux; Android 14; SM-S928B) Home Assistant/2026.12")).toBe("android");
    expect(linkPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("ios");
    expect(linkPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131")).toBe("desktop");
  });
});

describe("isMusicSource", () => {
  it("leaves out pictures, cameras and speech, and keeps the rest", () => {
    expect(isMusicSource("media-source://camera")).toBe(false);
    expect(isMusicSource("media-source://tts")).toBe(false);
    expect(isMusicSource("media-source://image_upload")).toBe(false);
    expect(isMusicSource("media-source://media_source")).toBe(true);
    expect(isMusicSource("media-source://radio_browser")).toBe(true);
    expect(isMusicSource("spotify://library")).toBe(true);
    expect(isMusicSource(undefined)).toBe(true);
  });
});
