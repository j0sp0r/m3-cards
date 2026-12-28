/**
 * The id of a UniFi Protect event that Home Assistant's history does not name
 * (#200). The integration keeps `event_id` out of the recorder, so an event
 * read from the history has none, and its clip cannot be addressed. The
 * integration's media source lists the same events with their ids: the one
 * that was running when the entity fired is the one that was tapped.
 */

import type { CameraEvent, CameraEventKind } from "./camera-events";

export interface MediaNode {
  title: string;
  media_content_id: string;
  thumbnail?: string | null;
  children?: MediaNode[];
}

export type Browse = (mediaContentId: string) => Promise<MediaNode>;

const SOURCE = "media-source://unifiprotect/";
/** An entity may fire a moment before the event's start, or after its end. */
const BEFORE_MS = 5_000;
const AFTER_MS = 20_000;

/** The console's id, where the path is a UniFi Protect clip by event id. */
export function unifiConsole(mediaPath: string): string | undefined {
  return /^media-source:\/\/unifiprotect\/([^:/{}]+):event:\{id\}$/.exec(mediaPath)?.[1];
}

/** A wall-clock time in `zone` (the browser's without one) as epoch ms. */
export function zonedTime(y: number, mo: number, d: number, h: number, mi: number, s: number, zone?: string): number {
  if (!zone) return new Date(y, mo - 1, d, h, mi, s).getTime();
  const wanted = Date.UTC(y, mo - 1, d, h, mi, s);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  let t = wanted;
  // Twice: the first step can land on the other side of a clock change.
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, Number(x.value)]));
    t += wanted - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return t;
}

export interface UnifiEvent {
  id: string;
  start: number;
  end: number;
  kinds: CameraEventKind[];
}

function kindsOf(text: string): CameraEventKind[] {
  if (/ring event/i.test(text)) return ["ring"];
  if (/motion event/i.test(text)) return ["motion"];
  const kinds: CameraEventKind[] = [];
  if (/person|face/i.test(text)) kinds.push("person");
  if (/package/i.test(text)) kinds.push("package");
  if (/vehicle|animal|licen[sc]e/i.test(text)) kinds.push("motion");
  return kinds.length ? kinds : ["other"];
}

/** "12/28/26 20:35:01 1m 3s Object Detection - Person", as the integration titles an event. */
export function parseUnifiEvent(node: MediaNode, zone?: string): UnifiEvent | undefined {
  const id = /:event:([^:]+)$/.exec(node.media_content_id)?.[1];
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}) (\d{1,2}):(\d{2}):(\d{2})((?: \d+[hms])*)(.*)$/.exec(node.title);
  if (!id || !m) return undefined;
  const year = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
  const start = zonedTime(year, Number(m[1]), Number(m[2]), Number(m[4]), Number(m[5]), Number(m[6]), zone);
  let seconds = 0;
  for (const [, n, unit] of m[7].matchAll(/(\d+)([hms])/g)) seconds += Number(n) * (unit === "h" ? 3600 : unit === "m" ? 60 : 1);
  return { id, start, end: start + seconds * 1000, kinds: kindsOf(m[8]) };
}

/** The event that was running at `event.at`: of the same kind if there is one, then the latest to start. */
export function matchUnifiEvent(list: readonly UnifiEvent[], event: Pick<CameraEvent, "at" | "kind">): string | undefined {
  const running = list.filter((e) => event.at >= e.start - BEFORE_MS && event.at <= e.end + AFTER_MS);
  const same = running.filter((e) => e.kinds.includes(event.kind));
  // A ring is never answered with someone walking past at the same time.
  const pool = same.length || event.kind === "ring" ? same : running;
  return [...pool].sort((a, b) => Math.abs(event.at - a.start) - Math.abs(event.at - b.start))[0]?.id;
}

/**
 * The media source's folder of one camera. Its thumbnail is the picture of
 * one of the camera's entities; without one, the folder carries its name.
 */
export function unifiCameraFolder(root: MediaNode, entities: readonly string[], names: readonly string[]): string | undefined {
  const folders = (root.children ?? []).filter((c) => /:browse:[^:]+$/.test(c.media_content_id) && !c.media_content_id.endsWith(":all"));
  const byPicture = folders.find((c) => entities.some((id) => c.thumbnail?.split("?")[0].endsWith(`/${id}`)));
  const hit = byPicture ?? folders.find((c) => names.includes(c.title));
  return hit?.media_content_id;
}

/** Looks the event up. Undefined when the camera or the event is not found. */
export async function findUnifiEventId(p: {
  browse: Browse;
  console: string;
  event: Pick<CameraEvent, "at" | "kind">;
  /** The camera's entities and names, to know its folder by. */
  entities: readonly string[];
  names: readonly string[];
  now: number;
  zone?: string;
}): Promise<string | undefined> {
  const folder = unifiCameraFolder(await p.browse(`${SOURCE}${p.console}:browse`), p.entities, p.names);
  if (!folder) return undefined;
  const age = p.now - p.event.at;
  const days = age < 86_000_000 ? 1 : age < 600_000_000 ? 7 : 30;
  const list = await p.browse(`${folder}:all:recent:${days}`);
  const events = (list.children ?? []).map((n) => parseUnifiEvent(n, p.zone)).filter((e): e is UnifiEvent => !!e);
  return matchUnifiEvent(events, p.event);
}
