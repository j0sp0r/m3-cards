// The camera card's configuration, normalised.
//
// Every camera comes out as a full CameraConfig: a plain "camera.x" is short
// for `{ camera: camera.x }`, and the card-wide actions, door and talk fill in
// for a camera that has none of its own. The card then only ever reads one
// shape.

import { CAMERA_MAX_SENSORS } from "../const";
import type { CameraConfig, CameraDoorActionConfig, M3CameraCardConfig } from "../types";

/**
 * A camera as the card works with it: the config plus `id`, which names it in
 * chips and caches — the camera entity, or the doorbell for one without a
 * camera (an intercom).
 */
export type CameraEntry = CameraConfig & { id: string };

export function normalizeCameras(config: M3CameraCardConfig | undefined): CameraEntry[] {
  if (!config) return [];
  const raw: Array<string | CameraConfig> = [
    ...(config.cameras ?? []),
    ...(config.camera && !(config.cameras ?? []).length ? [config.camera] : []),
  ];
  const seen = new Set<string>();
  const out: CameraEntry[] = [];
  for (const item of raw) {
    const base: CameraConfig | undefined = typeof item === "string" ? { camera: item } : item ? { ...item } : undefined;
    const id = base?.camera || base?.doorbell;
    if (!base || !id || seen.has(id)) continue;
    seen.add(id);
    const cam: CameraEntry = { ...base, id };
    cam.actions ??= config.actions;
    cam.door_action ??= config.door_action;
    cam.talk_action ??= config.talk_action;
    out.push(cam);
  }
  return out;
}

/**
 * A door the camera's buttons open, with a key that names it in the card's
 * state: one camera can watch a gate and a wicket gate beside it (#85).
 */
export type CameraDoor = CameraDoorActionConfig & { key: string };

/** A camera's doors: `door_action` is one door, or a list of them. */
export function cameraDoors(cam: CameraConfig & { id?: string }): CameraDoor[] {
  const raw = cam.door_action;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const id = cam.id ?? cam.camera ?? cam.doorbell ?? "";
  return list.filter((d): d is CameraDoorActionConfig => !!d && typeof d === "object").map((d, i) => ({ ...d, key: `${id}#${i}` }));
}

/** The camera shown first: `default_camera` when it is one of them, else the first. */
export function initialCamera(cameras: readonly CameraEntry[], preferred?: string): string | undefined {
  if (preferred && cameras.some((c) => c.id === preferred)) return preferred;
  return cameras[0]?.id;
}

/** Every entity a camera reads, for shouldUpdate and the history request. */
export function cameraEntities(cam: CameraConfig): string[] {
  return [
    cam.camera,
    cam.battery,
    ...cameraSensors(cam),
    ...eventEntities(cam),
    ...cameraDoors(cam).map((d) => d.feedback_entity),
    ...(cam.actions ?? []).map((a) => a.entity),
    ...(cam.actions ?? []).flatMap((a) => (Array.isArray(a.busy) ? a.busy : a.busy ? [a.busy] : [])),
    ...(cam.actions ?? []).flatMap((a) => (Array.isArray(a.busy_off) ? a.busy_off : a.busy_off ? [a.busy_off] : [])),
    cam.presets,
    cam.power,
  ].filter((e): e is string => !!e);
}

/** The readings shown beside the camera's name: two at most, so the name keeps its room. */
export function cameraSensors(cam: CameraConfig): string[] {
  return (cam.sensors ?? []).filter((e): e is string => typeof e === "string" && !!e).slice(0, CAMERA_MAX_SENSORS);
}

/** The entities whose changes are events, with the role each plays. */
export function eventEntities(cam: CameraConfig): string[] {
  return [...new Set([cam.doorbell, cam.person, cam.package, cam.motion, ...(cam.events ?? [])].filter((e): e is string => !!e))];
}

/**
 * Short labels for a camera's saved positions. Names such as "Viewpoint 1",
 * "Viewpoint 2" share everything but the number, and five of them do not fit
 * a row: the shared part becomes the row's label and the buttons say "1",
 * "2". Names with nothing in common stay whole.
 */
export function presetLabels(options: string[]): { prefix?: string; labels: string[] } {
  if (options.length < 2) return { labels: options };
  let prefix = options[0];
  for (const o of options) {
    while (prefix && !o.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  // Only a whole word ending in a space counts, so "Sofa" and "Sofa left" keep their names.
  const cut = prefix.lastIndexOf(" ");
  prefix = cut > 0 ? prefix.slice(0, cut + 1) : "";
  const labels = options.map((o) => o.slice(prefix.length));
  if (!prefix || labels.some((l) => !l)) return { labels: options };
  return { prefix: prefix.trim(), labels };
}

/**
 * Whether one of these automations or scripts is running: an automation
 * counts its runs in `current`, a script is "on" while it runs.
 */
export function anyRunning(states: Record<string, { state: string; attributes: Record<string, unknown> } | undefined>, ids: string | string[] | undefined): boolean {
  const list = Array.isArray(ids) ? ids : ids ? [ids] : [];
  return list.some((id) => {
    const st = states[id];
    if (!st) return false;
    if (id.startsWith("automation.")) return Number(st.attributes.current ?? 0) > 0;
    return st.state === "on";
  });
}
