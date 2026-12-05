// Where the label's year comes from.
//
// 1. `year` in the config: a number, a template (rendered by the card before it
//    gets here), an entity id whose state is the year, or "attribute:<name>"
//    for one of the player's own attributes.
// 2. The player's own attributes, where an integration reports one.
// 3. Only when `year_lookup` asks for it: iTunes or MusicBrainz, once per
//    artist and album, remembered in this browser. Nothing leaves the house
//    unless the dashboard's author switched it on.

import type { HomeAssistant } from "../../types";

export type YearLookup = "none" | "itunes" | "musicbrainz";

const NOW = (): number => new Date().getFullYear();

/** The first plausible year in a value: 1900 up to next year. */
export function parseYear(value: unknown): number | undefined {
  if (typeof value === "number") return value >= 1900 && value <= NOW() + 1 ? Math.floor(value) : undefined;
  if (typeof value !== "string") return undefined;
  const m = value.match(/(?:^|\D)(19\d\d|20\d\d)(?!\d)/);
  if (!m) return undefined;
  const y = Number(m[1]);
  return y <= NOW() + 1 ? y : undefined;
}

const OWN_ATTRIBUTES = ["media_year", "media_album_release_date", "media_release_date", "release_date", "year"];

/** The year from the config or the player, without asking anyone. */
export function localYear(
  setting: string | number | undefined,
  attrs: Record<string, unknown>,
  hass: Pick<HomeAssistant, "states"> | undefined,
): number | undefined {
  if (setting !== undefined && setting !== "") {
    if (typeof setting === "number") return parseYear(setting);
    const s = setting.trim();
    if (s.startsWith("attribute:")) return parseYear(attrs[s.slice("attribute:".length).trim()]);
    if (/^[a-z_]+\.[a-z0-9_]+$/.test(s)) return parseYear(hass?.states[s]?.state);
    return parseYear(s);
  }
  for (const key of OWN_ATTRIBUTES) {
    const y = parseYear(attrs[key]);
    if (y) return y;
  }
  return undefined;
}

const CACHE_PREFIX = "m3-cassette-year:";
/** Failed or pending lookups this session: asked once, then left alone. */
const asked = new Set<string>();

export function cacheKey(provider: YearLookup, artist: string, album: string): string {
  return `${CACHE_PREFIX}${provider}:${artist.trim().toLowerCase()}|${album.trim().toLowerCase()}`;
}

function readCache(key: string): number | null | undefined {
  try {
    const v = localStorage.getItem(key);
    if (v === null) return undefined;
    const n = Number(v);
    return n > 0 ? n : null;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, year: number | undefined): void {
  try {
    localStorage.setItem(key, String(year ?? 0));
  } catch {
    /* private mode or full storage: the session set still stops repeats */
  }
}

/** The lookup's URL; exported for the tests. */
export function lookupUrl(provider: YearLookup, artist: string, album: string): string | undefined {
  if (provider === "itunes") {
    const term = encodeURIComponent(`${artist} ${album}`);
    return `https://itunes.apple.com/search?term=${term}&entity=album&limit=1`;
  }
  if (provider === "musicbrainz") {
    const esc = (s: string) => s.replace(/(["\\])/g, "\\$1");
    const q = encodeURIComponent(`releasegroup:"${esc(album)}" AND artist:"${esc(artist)}"`);
    return `https://musicbrainz.org/ws/2/release-group/?query=${q}&fmt=json&limit=1`;
  }
  return undefined;
}

/** The year in a provider's answer. */
export function yearFromResponse(provider: YearLookup, body: unknown): number | undefined {
  const b = body as Record<string, unknown> | undefined;
  if (provider === "itunes") {
    const r = (b?.results as Record<string, unknown>[] | undefined)?.[0];
    return parseYear(r?.releaseDate);
  }
  if (provider === "musicbrainz") {
    const r = (b?.["release-groups"] as Record<string, unknown>[] | undefined)?.[0];
    return parseYear(r?.["first-release-date"]);
  }
  return undefined;
}

/**
 * A remembered year, or undefined. With `fetchIfMissing`, asks the provider
 * (once per album and session) and resolves with what it found.
 */
export function cachedYear(provider: YearLookup, artist: string, album: string): number | undefined {
  if (provider === "none" || !artist || !album) return undefined;
  return readCache(cacheKey(provider, artist, album)) ?? undefined;
}

export async function lookupYear(
  provider: YearLookup,
  artist: string,
  album: string,
  fetcher: typeof fetch = fetch,
): Promise<number | undefined> {
  if (provider === "none" || !artist || !album) return undefined;
  const key = cacheKey(provider, artist, album);
  const cached = readCache(key);
  if (cached !== undefined) return cached ?? undefined;
  if (asked.has(key)) return undefined;
  asked.add(key);
  const url = lookupUrl(provider, artist, album);
  if (!url) return undefined;
  try {
    const res = await fetcher(url, { headers: { Accept: "application/json" }, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) return undefined;
    const year = yearFromResponse(provider, await res.json());
    writeCache(key, year);
    return year;
  } catch {
    return undefined;
  }
}

/** For the tests: forget what this session asked. */
export function resetLookupSession(): void {
  asked.clear();
}
