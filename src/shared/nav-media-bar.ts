// The nav card's mini player: a strip above the bar while something plays,
// as music apps keep one above their navigation. A tap on it opens the media
// card in the detail sheet; the play button pauses on the spot.
//
// This module is the logic without the DOM: which players the strip follows,
// which one it shows, and how far the track has got.

import type { NavMediaBarConfig } from "../types";

interface StateLike {
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
}

type States = Record<string, StateLike | undefined>;

const PLAYING = new Set(["playing", "buffering"]);

// ---- television apps

/**
 * What a TV reports in front when nothing is being watched: the home
 * screens, the screensaver, settings, the remote service that comes up while
 * a phone or Home Assistant steers it, and the Cast receiver, whose music the
 * Cast player itself reports with title and cover.
 */
const IDLE_APPS = new Set([
  "com.google.android.apps.tv.launcherx",
  "com.google.android.tvlauncher",
  "com.google.android.leanbacklauncher",
  "com.spocky.projengmenu",
  "com.google.android.apps.tv.dreamx",
  "com.google.android.backdrop",
  "com.google.android.katniss",
  "com.android.tv.settings",
  "com.google.android.apps.mediashell",
]);

/**
 * Packages that stand in front of whatever really runs. A Chromecast with
 * Google TV has been seen reporting the remote service for hours while
 * SmartTube played, so the television counts as on, under its own name.
 */
const OPAQUE_APPS = new Set(["com.google.android.tv.remote.service"]);

/** Names and icons for the usual apps; Android TV Remote reports only the package for most. */
const KNOWN_APPS: [RegExp, string, string][] = [
  [/smarttube/, "SmartTube", "mdi:youtube"],
  [/^com\.google\.android\.youtube/, "YouTube", "mdi:youtube"],
  [/^com\.netflix\./, "Netflix", "mdi:netflix"],
  [/^com\.amazon\.amazonvideo/, "Prime Video", "mdi:filmstrip"],
  [/^com\.disney\./, "Disney+", "mdi:filmstrip"],
  [/^com\.crunchyroll\./, "Crunchyroll", "mdi:filmstrip"],
  [/^com\.spotify\./, "Spotify", "mdi:spotify"],
  [/^com\.plexapp\./, "Plex", "mdi:plex"],
  [/^org\.xbmc\.kodi/, "Kodi", "mdi:kodi"],
  [/^tv\.twitch\./, "Twitch", "mdi:twitch"],
  [/^com\.apple\.atve\./, "Apple TV", "mdi:apple"],
  [/^de\.zdf\./, "ZDF", "mdi:television-classic"],
  [/^de\.swr\.|ardmediathek/, "ARD", "mdi:television-classic"],
  [/^com\.wbd\.stream|^com\.hbo\./, "Max", "mdi:filmstrip"],
];

const PACKAGE_NOISE = new Set(["com", "org", "net", "de", "tv", "android", "app", "apps", "google", "stable", "beta", "mobile", "leanback", "atv", "androidtv"]);

/**
 * The app in front on a television, from an Android TV-style player: one
 * reporting a package as `app_id`. Undefined for the home screen and the
 * rest of IDLE_APPS, and for a player that reports no package at all (Cast
 * gives an id like `CAD366A1`).
 */
export function tvApp(stateObj: StateLike | undefined): { id: string; name: string; icon: string } | undefined {
  const id = stateObj?.attributes.app_id;
  if (typeof id !== "string" || !id.includes(".") || IDLE_APPS.has(id)) return undefined;
  if (["off", "unavailable", "unknown", "standby"].includes(stateObj?.state ?? "")) return undefined;
  if (OPAQUE_APPS.has(id)) {
    const name = stateObj?.attributes.friendly_name;
    return { id, name: typeof name === "string" && name.trim() ? name.trim() : "TV", icon: "mdi:television" };
  }
  const known = KNOWN_APPS.find(([re]) => re.test(id));
  if (known) return { id, name: known[1], icon: known[2] };
  const reported = stateObj?.attributes.app_name;
  if (typeof reported === "string" && reported.trim() && reported !== id) return { id, name: reported.trim(), icon: "mdi:television-play" };
  const word = id.split(".").find((p) => p && !PACKAGE_NOISE.has(p.toLowerCase())) ?? id;
  return { id, name: word.charAt(0).toUpperCase() + word.slice(1), icon: "mdi:television-play" };
}

/** `media_bar: true` and an object both turn it on; `false`, `enabled: false` or nothing leave it off. */
export function mediaBarConfig(raw: unknown): NavMediaBarConfig | undefined {
  if (raw === true) return {};
  if (!raw || typeof raw !== "object") return undefined;
  const cfg = raw as NavMediaBarConfig;
  return cfg.enabled === false ? undefined : cfg;
}

/**
 * The players the strip follows: the configured ones, else every
 * media_player in Home Assistant, less the excluded ones.
 */
export function mediaBarCandidates(cfg: NavMediaBarConfig, states: States, registry?: RegistryLike): string[] {
  const listed = (cfg.players ?? []).filter((p) => typeof p === "string" && p.startsWith("media_player."));
  const pool = listed.length ? listed : Object.keys(states).filter((id) => id.startsWith("media_player."));
  const exclude = new Set(cfg.exclude ?? []);
  const out = [...new Set(pool)].filter((id) => !exclude.has(id));
  // Players named by hand stay as they are; found ones lose Spotify's mirror.
  return listed.length ? out : out.filter((id) => !spotifyMirror(id, out, states, registry));
}

/**
 * Spotify's player in Home Assistant is a remote for whatever Spotify plays
 * on, not a speaker of its own. Playing on a speaker that is in the list,
 * it is that speaker a second time; idle, it is a speaker that is off.
 * Playing on a phone or a computer, it is the only sign of the music, and
 * it stays.
 */
export function spotifyMirror(id: string, list: string[], states: States, registry?: RegistryLike): boolean {
  const platform = registry?.entities?.[id]?.platform;
  if (platform ? platform !== "spotify" : !id.startsWith("media_player.spotify")) return false;
  const st = states[id];
  if (!st || !PLAYING.has(st.state) && st.state !== "paused") return true;
  const source = st.attributes.source;
  return (
    typeof source === "string" &&
    list.some((other) => other !== id && states[other]?.attributes.friendly_name === source)
  );
}

/** Minutes a paused player keeps the strip unless `paused_timeout` says otherwise. */
export const DEFAULT_PAUSED_TIMEOUT = 30;

/** How the strip treats a paused player: whether at all, and for how many minutes (0: for good). */
export interface PausedRule {
  show: boolean;
  minutes: number;
}

export function pausedRule(cfg: NavMediaBarConfig): PausedRule {
  const minutes = Number(cfg.paused_timeout ?? DEFAULT_PAUSED_TIMEOUT);
  return { show: cfg.show_paused !== false, minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : 0 };
}

/**
 * When a paused player stops counting, in ms since the epoch; undefined
 * while it counts for good. `last_changed` is when it paused: a player only
 * comes back by playing again, which moves it.
 */
export function pausedUntil(stateObj: StateLike | undefined, rule: PausedRule): number | undefined {
  if (!rule.minutes) return undefined;
  const since = Date.parse(stateObj?.last_changed ?? "");
  return Number.isFinite(since) ? since + rule.minutes * 60_000 : undefined;
}

/**
 * Whether the strip counts a player as running: playing; paused only while
 * shown at all and not paused for longer than the timeout. A Cast device
 * switched off keeps reporting "paused" for hours, so without the timeout
 * the strip stayed for a player that cannot play.
 */
export function isRunning(id: string, states: States, rule: PausedRule, now: number): boolean {
  const s = states[id]?.state ?? "";
  if (PLAYING.has(s)) return true;
  // A television only says "on"; that an app other than the home screen is
  // in front is all there is to go on.
  if (s === "on") return !!tvApp(states[id]);
  if (s !== "paused" || !rule.show) return false;
  const until = pausedUntil(states[id], rule);
  return until === undefined || now < until;
}

/**
 * The players that are running, each group once: a player grouped under
 * another running one is that one's music, not a second stream.
 */
export function runningPlayers(
  list: string[],
  states: States,
  rule: PausedRule,
  now: number,
  registry?: RegistryLike,
): string[] {
  const running = list.filter((id) => isRunning(id, states, rule, now));
  return running.filter((id) => {
    const group = states[id]?.attributes.group_members;
    if (Array.isArray(group) && group.length >= 2 && group[0] !== id && running.includes(group[0] as string)) return false;
    return !(registry && (staleBesideTv(id, list, states, registry) || opaqueBesidePlaying(id, list, states, registry)));
  });
}

/**
 * A TV that only says "on" (OPAQUE_APPS) gives way to its Cast twin while
 * that one plays: the twin knows the title.
 */
function opaqueBesidePlaying(id: string, list: string[], states: States, registry: RegistryLike): boolean {
  const app = states[id]?.attributes.app_id;
  if (typeof app !== "string" || !OPAQUE_APPS.has(app)) return false;
  const key = twinKey(id, registry);
  if (!key) return false;
  return list.some((other) => other !== id && twinKey(other, registry) === key && PLAYING.has(states[other]?.state ?? ""));
}

/**
 * A Google TV is a Cast player and an Android TV player, twins of one name
 * in one room. Cast keeps its last session — "paused: Spotify" — long after
 * the set has moved on to another app, which only the Android TV twin sees.
 * While that twin is on with something other than the Cast receiver in
 * front, a Cast player that is not playing is that old session.
 */
function staleBesideTv(id: string, list: string[], states: States, registry: RegistryLike): boolean {
  if (PLAYING.has(states[id]?.state ?? "")) return false;
  const own = states[id]?.attributes.app_id;
  if (typeof own === "string" && own.includes(".")) return false;
  const key = twinKey(id, registry);
  if (!key) return false;
  return list.some((other) => {
    if (other === id || twinKey(other, registry) !== key) return false;
    const st = states[other];
    const app = st?.attributes.app_id;
    return st?.state === "on" && typeof app === "string" && app.includes(".") && app !== "com.google.android.apps.mediashell";
  });
}

/** Device name and room, the only thing tying a TV's Cast and Android TV halves together. */
function twinKey(id: string, registry: RegistryLike): string | undefined {
  const entities = registry.entities ?? {};
  const devices = registry.devices ?? {};
  const deviceId = entities[id]?.device_id;
  const device = deviceId ? devices[deviceId] : undefined;
  const name = (device?.name_by_user || device?.name || "").trim().toLowerCase();
  if (!name) return undefined;
  return `${name}|${entities[id]?.area_id ?? device?.area_id ?? ""}`;
}

/**
 * The player the strip shows: the one picked by hand while it still runs,
 * else the first that plays, else the first paused. Undefined: nothing runs,
 * the strip goes.
 */
export function mediaBarPlayer(
  running: string[],
  states: States,
  picked: string | undefined,
): string | undefined {
  if (picked && running.includes(picked)) return picked;
  return running.find((id) => PLAYING.has(states[id]?.state ?? "")) ?? running[0];
}

/** Title, then what is playing it, for the strip's two lines. */
export function mediaBarText(stateObj: StateLike | undefined): { title: string; subtitle: string } {
  const a = stateObj?.attributes ?? {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "");
  // A television app with nothing more to say: its name, not the package.
  const app = tvApp(stateObj);
  if (app && !str(a.media_title)) return { title: app.name, subtitle: "" };
  const title = str(a.media_title) || str(a.app_name) || str(a.friendly_name);
  const subtitle =
    str(a.media_artist) || str(a.media_album_artist) || str(a.media_series_title) || str(a.media_album_name) ||
    (str(a.media_title) ? str(a.app_name) : "");
  return { title, subtitle };
}

/**
 * How far the track has got, 0 to 1, or undefined where the player says
 * nothing about it (radio, a TV app). The position is as of
 * `media_position_updated_at` and runs on with the clock while playing.
 */
export function mediaProgress(stateObj: StateLike | undefined, now: number): number | undefined {
  const a = stateObj?.attributes ?? {};
  const duration = Number(a.media_duration);
  const position = Number(a.media_position);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) return undefined;
  let at = position;
  if (stateObj?.state === "playing") {
    const stamp = Date.parse(String(a.media_position_updated_at ?? ""));
    if (Number.isFinite(stamp)) at += Math.max(0, (now - stamp) / 1000);
  }
  return Math.min(1, Math.max(0, at / duration));
}

interface RegistryLike {
  entities?: Record<string, { device_id?: string | null; area_id?: string | null; platform?: string } | undefined>;
  devices?: Record<string, { name?: string | null; name_by_user?: string | null; area_id?: string | null } | undefined>;
}

/**
 * The remote that steers a player, for a television: the media sheet then
 * gets a button that opens the remote card.
 *
 * A `remotes` entry wins. Otherwise a `remote.*` on the player's own device,
 * else one on a device of the same name in the same room: a Google TV is
 * two devices in Home Assistant, Google Cast with the picture and Android TV
 * Remote with the keys, and the only thing tying them is that they are
 * called the same and stand in the same place. More than one such remote
 * gives none: guessing would steer the wrong set.
 */
export function mediaBarRemote(
  cfg: NavMediaBarConfig,
  player: string,
  states: States,
  registry: RegistryLike,
): string | undefined {
  if (cfg.remote === false) return undefined;
  const listed = cfg.remotes?.[player];
  if (typeof listed === "string" && listed.startsWith("remote.")) return listed;
  const entities = registry.entities ?? {};
  const devices = registry.devices ?? {};
  const remotes = Object.keys(states).filter((id) => id.startsWith("remote."));
  const deviceId = entities[player]?.device_id ?? undefined;
  if (!deviceId) return undefined;
  const own = remotes.filter((id) => entities[id]?.device_id === deviceId);
  if (own.length) return own.length === 1 ? own[0] : undefined;
  const device = devices[deviceId];
  const name = (device?.name_by_user || device?.name || "").trim().toLowerCase();
  if (!name) return undefined;
  const areaOf = (id: string, devId: string | null | undefined): string | undefined =>
    entities[id]?.area_id ?? (devId ? devices[devId]?.area_id : undefined) ?? undefined;
  const area = areaOf(player, deviceId);
  const twins = remotes.filter((id) => {
    const devId = entities[id]?.device_id;
    const dev = devId ? devices[devId] : undefined;
    if ((dev?.name_by_user || dev?.name || "").trim().toLowerCase() !== name) return false;
    const other = areaOf(id, devId);
    return !area || !other || other === area;
  });
  return twins.length === 1 ? twins[0] : undefined;
}
