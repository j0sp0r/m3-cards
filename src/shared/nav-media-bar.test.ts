import { describe, expect, it } from "vitest";
import {
  mediaBarCandidates,
  mediaBarConfig,
  mediaBarPlayer,
  mediaBarRemote,
  tvApp,
  mediaBarText,
  mediaProgress,
  pausedRule,
  runningPlayers,
} from "./nav-media-bar";

const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });

describe("mediaBarConfig", () => {
  it("turns on with true or an object, stays off otherwise", () => {
    expect(mediaBarConfig(true)).toEqual({});
    expect(mediaBarConfig({ players: ["media_player.a"] })).toEqual({ players: ["media_player.a"] });
    expect(mediaBarConfig(undefined)).toBeUndefined();
    expect(mediaBarConfig(false)).toBeUndefined();
    expect(mediaBarConfig({ enabled: false })).toBeUndefined();
  });
});

describe("mediaBarCandidates", () => {
  const states = {
    "media_player.kitchen": st("idle"),
    "media_player.tv": st("playing"),
    "light.lamp": st("on"),
  };
  it("takes every media player when none are listed", () => {
    expect(mediaBarCandidates({}, states)).toEqual(["media_player.kitchen", "media_player.tv"]);
  });
  it("keeps to the listed players and drops excluded ones", () => {
    expect(mediaBarCandidates({ players: ["media_player.tv", "light.lamp"] }, states)).toEqual(["media_player.tv"]);
    expect(mediaBarCandidates({ exclude: ["media_player.tv"] }, states)).toEqual(["media_player.kitchen"]);
  });

  it("leaves out Spotify's player while it mirrors a listed speaker or plays nowhere", () => {
    const speaker = { state: "playing", attributes: { friendly_name: "2 Arbeitszimmer" } };
    const registry = { entities: { "media_player.spotify_me": { platform: "spotify" } } };
    const mirror = {
      "media_player.office": speaker,
      "media_player.spotify_me": { state: "playing", attributes: { source: "2 Arbeitszimmer" } },
    };
    expect(mediaBarCandidates({}, mirror, registry)).toEqual(["media_player.office"]);
    const idle = { ...mirror, "media_player.spotify_me": { state: "idle", attributes: {} } };
    expect(mediaBarCandidates({}, idle, registry)).toEqual(["media_player.office"]);
    const phone = { ...mirror, "media_player.spotify_me": { state: "playing", attributes: { source: "Phone" } } };
    expect(mediaBarCandidates({}, phone, registry)).toEqual(["media_player.office", "media_player.spotify_me"]);
    expect(mediaBarCandidates({ players: ["media_player.spotify_me"] }, mirror, registry)).toEqual([
      "media_player.spotify_me",
    ]);
  });
});

describe("runningPlayers / mediaBarPlayer", () => {
  const states = {
    "media_player.a": st("paused"),
    "media_player.b": st("playing", { group_members: ["media_player.c", "media_player.b"] }),
    "media_player.c": st("playing", { group_members: ["media_player.c", "media_player.b"] }),
    "media_player.d": st("idle"),
  };
  const list = Object.keys(states);
  const always = { show: true, minutes: 0 };
  it("counts paused unless told not to, and a group once", () => {
    expect(runningPlayers(list, states, always, 0)).toEqual(["media_player.a", "media_player.c"]);
    expect(runningPlayers(list, states, { show: false, minutes: 0 }, 0)).toEqual(["media_player.c"]);
  });
  it("lets a paused player go after the timeout", () => {
    const at = "2026-12-14T12:00:00Z";
    const paused = { "media_player.tv": { ...st("paused"), last_changed: at } };
    const rule = pausedRule({});
    expect(rule).toEqual({ show: true, minutes: 30 });
    expect(runningPlayers(["media_player.tv"], paused, rule, Date.parse(at) + 29 * 60_000)).toEqual(["media_player.tv"]);
    expect(runningPlayers(["media_player.tv"], paused, rule, Date.parse(at) + 31 * 60_000)).toEqual([]);
    expect(runningPlayers(["media_player.tv"], paused, pausedRule({ paused_timeout: 0 }), Date.parse(at) + 10 * 3600_000)).toEqual(["media_player.tv"]);
  });
  it("prefers a playing one, keeps a hand pick while it runs", () => {
    const running = runningPlayers(list, states, always, 0);
    expect(mediaBarPlayer(running, states, undefined)).toBe("media_player.c");
    expect(mediaBarPlayer(running, states, "media_player.a")).toBe("media_player.a");
    expect(mediaBarPlayer(running, states, "media_player.d")).toBe("media_player.c");
    expect(mediaBarPlayer([], states, undefined)).toBeUndefined();
  });
});

describe("mediaBarText", () => {
  it("falls back from artist to app", () => {
    expect(mediaBarText(st("playing", { media_title: "Song", media_artist: "Band" }))).toEqual({ title: "Song", subtitle: "Band" });
    expect(mediaBarText(st("playing", { media_title: "Folge 3", app_name: "Netflix" }))).toEqual({ title: "Folge 3", subtitle: "Netflix" });
    expect(mediaBarText(st("playing", { app_name: "YouTube", friendly_name: "TV" }))).toEqual({ title: "YouTube", subtitle: "" });
  });
});

describe("mediaProgress", () => {
  it("runs on with the clock while playing", () => {
    const at = "2026-12-14T12:00:00Z";
    const s = st("playing", { media_duration: 200, media_position: 50, media_position_updated_at: at });
    expect(mediaProgress(s, Date.parse(at) + 50_000)).toBeCloseTo(0.5);
    expect(mediaProgress({ ...s, state: "paused" }, Date.parse(at) + 50_000)).toBeCloseTo(0.25);
  });
  it("says nothing without a duration", () => {
    expect(mediaProgress(st("playing", { media_position: 10 }), 0)).toBeUndefined();
  });
});

describe("mediaBarRemote", () => {
  const states = {
    "media_player.cast": st("playing"),
    "media_player.atv": st("on"),
    "remote.atv": st("on"),
    "remote.soundbar": st("on"),
  };
  const registry = {
    entities: {
      "media_player.cast": { device_id: "cast" },
      "media_player.atv": { device_id: "atv" },
      "remote.atv": { device_id: "atv" },
      "remote.soundbar": { device_id: "bar" },
    },
    devices: {
      cast: { name: "Google TV", area_id: "wohnzimmer" },
      atv: { name: "Google TV", area_id: "wohnzimmer" },
      bar: { name: "Soundbar", area_id: "wohnzimmer" },
    },
  };

  it("takes the remote on the player's own device", () => {
    expect(mediaBarRemote({}, "media_player.atv", states, registry)).toBe("remote.atv");
  });

  it("finds the twin device of the same name in the same room", () => {
    expect(mediaBarRemote({}, "media_player.cast", states, registry)).toBe("remote.atv");
  });

  it("does not cross rooms, and gives none when two would fit", () => {
    const moved = { ...registry, devices: { ...registry.devices, atv: { name: "Google TV", area_id: "kuche" } } };
    expect(mediaBarRemote({}, "media_player.cast", states, moved)).toBeUndefined();
    const twice = {
      entities: { ...registry.entities, "remote.atv2": { device_id: "atv2" } },
      devices: { ...registry.devices, atv2: { name: "Google TV", area_id: "wohnzimmer" } },
    };
    expect(mediaBarRemote({}, "media_player.cast", { ...states, "remote.atv2": st("on") }, twice)).toBeUndefined();
  });

  it("follows remotes and remote: false", () => {
    expect(mediaBarRemote({ remotes: { "media_player.cast": "remote.soundbar" } }, "media_player.cast", states, registry)).toBe(
      "remote.soundbar",
    );
    expect(mediaBarRemote({ remote: false }, "media_player.atv", states, registry)).toBeUndefined();
  });

  it("gives none for a speaker with no remote", () => {
    const reg = { entities: { "media_player.nest": { device_id: "nest" } }, devices: { nest: { name: "Nest Mini" } } };
    expect(mediaBarRemote({}, "media_player.nest", { "media_player.nest": st("playing") }, reg)).toBeUndefined();
  });
});

describe("television apps", () => {
  const always = { show: true, minutes: 0 };
  const atv = (app: string, state = "on") => st(state, { app_id: app, app_name: app });

  it("names the app, and leaves out the home screen", () => {
    expect(tvApp(atv("org.smarttube.stable"))?.name).toBe("SmartTube");
    expect(tvApp(atv("com.crunchyroll.crunchyroid"))?.name).toBe("Crunchyroll");
    expect(tvApp(atv("com.example.coolplayer"))?.name).toBe("Example");
    expect(tvApp(atv("com.google.android.apps.tv.launcherx"))).toBeUndefined();
    expect(tvApp(atv("org.smarttube.stable", "off"))).toBeUndefined();
    expect(tvApp(st("paused", { app_id: "CAD366A1", app_name: "Spotify" }))).toBeUndefined();
  });

  it("counts a TV that reports only the remote service as on, under its own name", () => {
    const tv = st("on", { app_id: "com.google.android.tv.remote.service", friendly_name: "Google TV" });
    expect(tvApp(tv)).toEqual({ id: "com.google.android.tv.remote.service", name: "Google TV", icon: "mdi:television" });
    const registry = {
      entities: { "media_player.cast": { device_id: "c" }, "media_player.atv": { device_id: "a" } },
      devices: { c: { name: "Google TV", area_id: "wz" }, a: { name: "Google TV", area_id: "wz" } },
    };
    // The Cast twin's old pause goes; the TV stays.
    const stale = { "media_player.cast": st("paused", { app_id: "CAD366A1" }), "media_player.atv": tv };
    expect(runningPlayers(Object.keys(stale), stale, always, 0, registry)).toEqual(["media_player.atv"]);
    // The Cast twin really playing knows the title, and wins.
    const casting = { "media_player.cast": st("playing", { app_id: "CAD366A1", media_title: "Song" }), "media_player.atv": tv };
    expect(runningPlayers(Object.keys(casting), casting, always, 0, registry)).toEqual(["media_player.cast"]);
  });

  it("counts a TV with an app in front as running and shows the app", () => {
    const states = { "media_player.atv": atv("org.smarttube.stable"), "media_player.home": atv("com.google.android.apps.tv.launcherx") };
    expect(runningPlayers(Object.keys(states), states, always, 0)).toEqual(["media_player.atv"]);
    expect(mediaBarText(states["media_player.atv"])).toEqual({ title: "SmartTube", subtitle: "" });
  });

  it("drops the Cast twin's old session while the TV runs another app", () => {
    const registry = {
      entities: { "media_player.cast": { device_id: "c" }, "media_player.atv": { device_id: "a" } },
      devices: { c: { name: "Google TV", area_id: "wz" }, a: { name: "Google TV", area_id: "wz" } },
    };
    const stale = {
      "media_player.cast": st("paused", { app_id: "CAD366A1", media_title: "Forgotten Ghost" }),
      "media_player.atv": atv("org.smarttube.stable"),
    };
    expect(runningPlayers(Object.keys(stale), stale, always, 0, registry)).toEqual(["media_player.atv"]);
    // Cast really playing: the TV shows the Cast receiver, which is not an app of its own.
    const casting = {
      "media_player.cast": st("playing", { app_id: "CAD366A1", media_title: "Song" }),
      "media_player.atv": atv("com.google.android.apps.mediashell"),
    };
    expect(runningPlayers(Object.keys(casting), casting, always, 0, registry)).toEqual(["media_player.cast"]);
    // Paused on Cast while the TV still shows the receiver: a real pause, kept.
    const paused = { ...casting, "media_player.cast": st("paused", { app_id: "CAD366A1" }) };
    expect(runningPlayers(Object.keys(paused), paused, always, 0, registry)).toEqual(["media_player.cast"]);
  });
});
