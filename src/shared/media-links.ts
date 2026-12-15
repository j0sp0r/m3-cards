// Links out of the media card to the app that is playing, and the library
// sources that have no place on a speaker.

/**
 * Home Assistant's own media sources that hold pictures, video and speech
 * rather than music: on a speaker's library they are entries that play
 * nothing worth hearing. Matched on the source's domain.
 */
const NON_MUSIC_SOURCES = new Set([
  "ai_task",
  "camera",
  "image",
  "image_upload",
  "tts",
  "shelly",
  "tapo_control",
  "motioneye",
  "frigate",
  "nest",
  "unifiprotect",
  "reolink",
  "xiaomi_miio",
  "synology_dsm",
  "immich",
  "google_photos",
  "netatmo",
  "ring",
]);

/** Whether a library entry is a music source; only the top level is sorted. */
export function isMusicSource(contentId: string | undefined): boolean {
  const m = /^media-source:\/\/([^/]+)/.exec(contentId ?? "");
  return !m || !NON_MUSIC_SOURCES.has(m[1]);
}

/** Which kind of device the link is opened on. */
export type LinkPlatform = "android" | "ios" | "desktop";

export function linkPlatform(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): LinkPlatform {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && /mobile/i.test(userAgent))) return "ios";
  return "desktop";
}

/**
 * A link that takes the user to Spotify while it plays.
 *
 * On a phone it opens the app itself and nothing in it: Spotify plays a
 * track link it is handed, so the song that was playing would start over.
 * Opened bare, the app shows what plays in its own player and leaves it be.
 * On a computer the link goes to what is playing on Spotify's web page,
 * which shows it without playing it. Undefined when Spotify is not playing.
 */
export function spotifyLink(contentId: unknown, source: string, platform: LinkPlatform = linkPlatform()): string | undefined {
  const m =
    typeof contentId === "string"
      ? /^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]+)/.exec(contentId)
      : null;
  if (!m && !/^spotify$/i.test(source.trim())) return undefined;
  if (platform === "android") return "intent://#Intent;scheme=spotify;package=com.spotify.music;end";
  if (platform === "ios") return "spotify:";
  return m ? `https://open.spotify.com/${m[1]}/${m[2]}` : "https://open.spotify.com/";
}
