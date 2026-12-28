import type { HassEntity, HomeAssistant } from "../types";
import { buildEntityFilterPredicate, type EntityFilterConfig } from "./entity-filter";
import { areaOrder, isHiddenEntity } from "./ha-registry";

// What Home Assistant knows about a scene, and nothing more. A scene has no
// "on": it carries the time it was last started, set before anything is
// switched. So a card may say "Movie night, 19:42", and that no lamp has changed
// since, but never that a scene is active. Only Hue's smart scenes say so
// themselves (`is_active`).

export interface SceneLook {
  /** Up to three colours, the strongest first. */
  colors?: string[];
  /** 0 to 100; 0 is a scene that switches the lamps off. */
  brightness?: number;
  /** Chosen by hand: the editor does not offer the scene's own colours again. */
  own?: boolean;
}

export interface SceneItemConfig extends SceneLook {
  /** A `scene` or a `script`. */
  entity: string;
  name?: string;
  icon?: string;
  /** Seconds, for this one. */
  transition?: number;
}

export interface SceneSetup extends EntityFilterConfig {
  /** Only these areas, in this order. */
  areas?: string[];
  /** Instead of what is found. The only way to show a script. */
  scenes?: (string | SceneItemConfig)[];
  /** The colours the editor read from the scenes. */
  scene_looks?: Record<string, SceneLook>;
  /** These ask before they start. */
  confirm_scenes?: string[];
  /** Seconds, for every scene. */
  transition?: number;
}

export interface SceneItem {
  entity: string;
  name: string;
  icon: string;
  look?: SceneLook;
  script: boolean;
  /** The lamps it sets, groups taken apart. */
  lamps: string[];
  /** It lists its lamps itself, so what changed since can be told. */
  listed: boolean;
  /** It sets something that is no lamp. */
  others: boolean;
  transition?: number;
}

export interface SceneRoom {
  /** An area's id, or "home". */
  key: string;
  name: string;
  scenes: SceneItem[];
}

type Entry = { area_id?: string | null; device_id?: string | null; labels?: string[]; icon?: string | null };

export const SCENE_HOME = "home";
const DEAD = new Set(["unavailable", "unknown"]);
/** How long after the start a lamp may still report what the scene set. */
const SETTLE_MS = 10_000;

const ICON_RULES: [RegExp, string][] = [
  [/\baus\b|\boff\b|\buit\b|éteint|desligad|wyłącz|вимкн|关/i, "mdi:power"],
  [/film|movie|kino|cinema|cinéma|кіно|电影/i, "mdi:movie-open-outline"],
  [/\btv\b|fernseh|telewiz|télé/i, "mdi:television"],
  [/lesen|read|lezen|lecture|\bler\b|leitura|czyta|читан|阅读/i, "mdi:book-open-variant"],
  [/nacht|night|nuit|noite|\bnoc|нічн|ніч|夜/i, "mdi:weather-night"],
  [/aufwach|morgen|morning|wake|matin|manhã|porann|ранок|早/i, "mdi:weather-sunset-up"],
  [/sonnenuntergang|sunset|dämmer|dusk|zonsonder|coucher|pôr do sol|zachód|захід/i, "mdi:weather-sunset"],
  [/koch|cook|koken|cuisin|cozinh|gotow/i, "mdi:chef-hat"],
  [/essen|dinner|dining|\beten\b|dîner|jantar|kolacj|вечер|晚餐/i, "mdi:silverware-fork-knife"],
  [/party|feier|fête|festa|imprez/i, "mdi:party-popper"],
  [/konzentr|focus|arbeit|\bwork|bureau|trabalh|prac[ay]|робот|工作/i, "mdi:desk-lamp"],
  [/entspann|relax|chill|détend|odpocz/i, "mdi:sofa-outline"],
  [/hell|bright|energi|énergi|helder|jasn/i, "mdi:brightness-7"],
  [/gedimmt|\bdim|tamis|przyciemn/i, "mdi:brightness-4"],
];

/** From the name only the icon is guessed, never a colour. */
export function sceneIcon(name: string): string {
  return ICON_RULES.find(([re]) => re.test(name))?.[1] ?? "mdi:palette-outline";
}

const listOf = (st: HassEntity | undefined): string[] | undefined => {
  const ids = st?.attributes?.entity_id as unknown;
  return Array.isArray(ids) ? ids.filter((i): i is string => typeof i === "string") : undefined;
};
const isLamp = (id: string): boolean => id.startsWith("light.");

/** Lamps instead of the groups they are in. A group that lists nothing known stays. */
function lampsOf(hass: HomeAssistant, ids: readonly string[], depth = 0): string[] {
  const out = new Set<string>();
  for (const id of ids.filter(isLamp)) {
    const inside = depth < 4 ? listOf(hass.states[id])?.filter((i) => isLamp(i) && i !== id && hass.states[i]) : undefined;
    for (const lamp of inside?.length ? lampsOf(hass, inside, depth + 1) : [id]) out.add(lamp);
  }
  return [...out];
}

function areaOf(hass: HomeAssistant, id: string): string | undefined {
  const e = (hass.entities as Record<string, Entry> | undefined)?.[id];
  const device = e?.device_id ? (hass.devices as Record<string, { area_id?: string | null }> | undefined)?.[e.device_id] : undefined;
  return e?.area_id ?? device?.area_id ?? undefined;
}

function itemOf(hass: HomeAssistant, cfg: SceneItemConfig, setup: SceneSetup, areaName?: string): SceneItem {
  const st = hass.states[cfg.entity];
  const entry = (hass.entities as Record<string, Entry> | undefined)?.[cfg.entity];
  const script = cfg.entity.startsWith("script.");
  const ids = script ? undefined : listOf(st);
  let lamps = lampsOf(hass, ids ?? []);
  if (!ids && !script && entry?.device_id) {
    // A Hue scene lists nothing, but the light group of its room is the same device.
    const group = Object.entries(hass.entities as Record<string, Entry>).filter(([id, e]) => isLamp(id) && e.device_id === entry.device_id && hass.states[id]);
    lamps = lampsOf(hass, group.map(([id]) => id));
  }
  let name = cfg.name || (st?.attributes?.friendly_name as string | undefined) || cfg.entity.split(".")[1].replace(/_/g, " ");
  // "Living room Relax" under the tab "Living room" is "Relax".
  if (!cfg.name && areaName && name.toLowerCase().startsWith(`${areaName.toLowerCase()} `)) name = name.slice(areaName.length + 1);
  const saved = setup.scene_looks?.[cfg.entity];
  const own = st?.attributes?.brightness as number | undefined;
  const colors = (cfg.colors ?? saved?.colors)?.filter((c) => typeof c === "string" && c).slice(0, 3);
  const brightness = cfg.brightness ?? saved?.brightness ?? (!ids && typeof own === "number" ? own : undefined);
  return {
    entity: cfg.entity,
    name,
    icon: cfg.icon || (st?.attributes?.icon as string | undefined) || entry?.icon || (script ? "mdi:script-text-outline" : sceneIcon(name)),
    look: colors?.length || brightness !== undefined ? { ...(colors?.length ? { colors } : {}), ...(brightness !== undefined ? { brightness } : {}) } : undefined,
    script,
    lamps,
    listed: !!ids,
    others: !!ids?.some((i) => !isLamp(i)),
    transition: cfg.transition ?? setup.transition,
  };
}

/** The scenes of every room; those that belong to none, or to several, under "home" at the end. */
export function sceneRooms(hass: HomeAssistant, setup: SceneSetup, homeName: string): SceneRoom[] {
  const chosen = Array.isArray(setup.scenes) && setup.scenes.length ? setup.scenes.map((s) => (typeof s === "string" ? { entity: s } : s)).filter((s) => !!s?.entity) : undefined;
  const passes = buildEntityFilterPredicate(setup, hass);
  const registry = (hass.entities ?? {}) as Record<string, Entry>;
  const areas = (hass.areas ?? {}) as Record<string, { name?: string } | undefined>;
  const list: SceneItemConfig[] =
    chosen ??
    Object.keys(hass.states)
      .filter((id) => id.startsWith("scene."))
      .filter((id) => {
        if (setup.include_entities?.includes(id)) return true;
        return !isHiddenEntity(hass, id) && passes({ entityId: id, areaId: areaOf(hass, id), labels: registry[id]?.labels ?? [] });
      })
      .map((entity) => ({ entity }));

  const rooms = new Map<string, SceneRoom>();
  for (const cfg of list) {
    let area = areaOf(hass, cfg.entity);
    if (!area) {
      const set = new Set(lampsOf(hass, listOf(hass.states[cfg.entity]) ?? []).map((id) => areaOf(hass, id)));
      if (set.size === 1) area = [...set][0];
    }
    const key = area && areas[area] ? area : SCENE_HOME;
    if (setup.areas?.length && !setup.areas.includes(key)) continue;
    const name = key === SCENE_HOME ? homeName : (areas[key]?.name ?? key);
    let room = rooms.get(key);
    if (!room) rooms.set(key, (room = { key, name, scenes: [] }));
    if (!room.scenes.some((s) => s.entity === cfg.entity)) room.scenes.push(itemOf(hass, cfg, setup, key === SCENE_HOME ? undefined : name));
  }
  const out = [...rooms.values()];
  const order = areaOrder(hass);
  const at = (r: SceneRoom): number => setup.areas!.indexOf(r.key);
  out.sort((a, b) =>
    setup.areas?.length ? at(a) - at(b) : Number(a.key === SCENE_HOME) - Number(b.key === SCENE_HOME) || order(a.key, b.key) || a.name.localeCompare(b.name),
  );
  if (!chosen) for (const r of out) r.scenes.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** When it was last started, by whomever; undefined for never. A script says when it last ran, not that it set the light. */
export function sceneStarted(hass: HomeAssistant, s: SceneItem): number | undefined {
  if (s.script) return undefined;
  const t = Date.parse(hass.states[s.entity]?.state ?? "");
  return Number.isFinite(t) ? t : undefined;
}

export interface LastScene {
  scene: SceneItem;
  at: number;
  /** No lamp of it has changed since; undefined where that cannot be known. */
  same?: boolean;
}

/** `failed` holds the start times this browser saw fail: Home Assistant sets the time all the same. */
export function lastScene(hass: HomeAssistant, room: SceneRoom, failed?: ReadonlyMap<string, number>): LastScene | undefined {
  let last: LastScene | undefined;
  for (const scene of room.scenes) {
    const at = sceneStarted(hass, scene);
    if (at !== undefined && (!last || at > last.at)) last = { scene, at };
  }
  if (!last) return undefined;
  const { scene, at } = last;
  const smart = hass.states[scene.entity]?.attributes?.is_active;
  if (typeof smart === "boolean") return { scene, at, same: smart };
  if (!scene.listed) return last;
  const until = at + (scene.transition ?? 0) * 1000 + SETTLE_MS;
  const there = scene.lamps.map((id) => hass.states[id]).filter((st): st is HassEntity => !!st && !DEAD.has(st.state));
  if (!there.length) return last;
  return { scene, at, same: failed?.get(scene.entity) !== at && there.every((st) => Date.parse(st.last_updated) <= until) };
}

/** The lamps of a scene that do not answer. */
export function lampsGone(hass: HomeAssistant, s: SceneItem): string[] {
  return s.lamps.filter((id) => !hass.states[id] || hass.states[id].state === "unavailable");
}

/** The lamps missing in every scene of a room: said once, not on each. */
export function goneEverywhere(hass: HomeAssistant, room: SceneRoom): string[] {
  const lists = room.scenes.filter((s) => s.lamps.length).map((s) => lampsGone(hass, s));
  if (!lists.length) return [];
  return lists[0].filter((id) => lists.every((l) => l.includes(id)));
}

/** Nothing would happen on a tap. */
export function sceneDead(hass: HomeAssistant, s: SceneItem): boolean {
  const st = hass.states[s.entity];
  if (!st || st.state === "unavailable") return true;
  return !s.script && !s.others && s.lamps.length > 0 && lampsGone(hass, s).length === s.lamps.length;
}

const KEPT = ["brightness", "color_mode", "color_temp_kelvin", "hs_color", "rgb_color", "rgbw_color", "rgbww_color", "xy_color", "effect"];

/** The lamps as they are now, for `scene.apply`. One that does not answer is left alone. */
export function lampsBefore(hass: HomeAssistant, s: SceneItem): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const id of s.lamps) {
    const st = hass.states[id];
    if (!st || DEAD.has(st.state)) continue;
    const kept: Record<string, unknown> = { state: st.state };
    if (st.state === "on") for (const key of KEPT) if (st.attributes[key] !== undefined && st.attributes[key] !== null) kept[key] = st.attributes[key];
    out[id] = kept;
  }
  return out;
}

export interface SceneCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
  target?: { entity_id: string };
}

const fade = (s: SceneItem): Record<string, unknown> => (typeof s.transition === "number" && s.transition >= 0 ? { transition: s.transition } : {});

export function startCall(s: SceneItem): SceneCall {
  return { domain: s.script ? "script" : "scene", service: "turn_on", data: s.script ? {} : fade(s), target: { entity_id: s.entity } };
}

export function undoCall(s: SceneItem, before: Record<string, Record<string, unknown>>): SceneCall | undefined {
  return Object.keys(before).length ? { domain: "scene", service: "apply", data: { entities: before, ...fade(s) } } : undefined;
}

// ---- colours ------------------------------------------------------------------

type Rgb = [number, number, number];
const clamp = (v: number): number => Math.min(255, Math.max(0, v));
const hexOf = (c: Rgb): string => `#${c.map((v) => Math.round(clamp(v)).toString(16).padStart(2, "0")).join("")}`;

/** Hue 0 to 360, saturation 0 to 1. */
function hueOf([r, g, b]: Rgb): [number, number] {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return [0, 0];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / max];
}

function fromHue(hue: number, sat: number, value = 255): Rgb {
  const f = (n: number): number => {
    const k = (n + hue / 60) % 6;
    return value - value * sat * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

/** Tanner Helland's fit, as Home Assistant uses it. */
function fromKelvin(kelvin: number): Rgb {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  return [
    t <= 66 ? 255 : clamp(329.7 * (t - 60) ** -0.1332),
    t <= 66 ? clamp(99.47 * Math.log(t) - 161.12) : clamp(288.12 * (t - 60) ** -0.0755),
    t >= 66 ? 255 : t <= 19 ? 0 : clamp(138.52 * Math.log(t - 10) - 305.04),
  ];
}

function fromXy(x: number, y: number): Rgb | undefined {
  if (!(y > 0)) return undefined;
  const [X, Z] = [x / y, (1 - x - y) / y];
  const linear = [X * 1.656492 - 0.354851 - Z * 0.255038, -X * 0.707196 + 1.655397 + Z * 0.036152, X * 0.051713 - 0.121364 + Z * 1.01153].map((v) => Math.max(0, v));
  const max = Math.max(...linear, 1e-6);
  return linear.map((v) => 255 * ((c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))(v / max)) as Rgb;
}

const numbers = (v: unknown, n: number): number[] | undefined => (Array.isArray(v) && v.length >= n && v.slice(0, n).every((x) => Number.isFinite(Number(x))) ? v.slice(0, n).map(Number) : undefined);
/** A lamp that can only be dimmed is taken for warm white. */
const WARM = 2700;

/** The colour a lamp shows with these attributes. */
export function lampColor(a: Record<string, unknown>): string {
  const rgb = numbers(a.rgb_color, 3);
  if (rgb) return hexOf(rgb as Rgb);
  const hs = numbers(a.hs_color, 2);
  if (hs) return hexOf(fromHue(((hs[0] % 360) + 360) % 360, Math.min(1, Math.max(0, hs[1] / 100))));
  const xy = numbers(a.xy_color, 2);
  const mixed = xy && fromXy(xy[0], xy[1]);
  if (mixed) return hexOf(mixed);
  const kelvin = Number(a.color_temp_kelvin) || (Number(a.color_temp) > 0 ? 1_000_000 / Number(a.color_temp) : 0) || Number(a.kelvin) || WARM;
  return hexOf(fromKelvin(kelvin));
}

const SAME_HUE = 20;
const WHITE = 0.12;

/** Colours and brightness of a scene as it is saved; undefined for one without lamps. */
export function lookFromScene(entities: Record<string, unknown> | undefined): SceneLook | undefined {
  const lamps = Object.entries(entities ?? {})
    .filter(([id]) => isLamp(id))
    .map(([, v]) => (v && typeof v === "object" ? (v as Record<string, unknown>) : { state: v }));
  if (!lamps.length) return undefined;
  const isOn = (v: unknown): boolean => v === "on" || v === true;
  const on = lamps.filter((l) => isOn(l.state)).map((l) => ({ light: Number(l.brightness) > 0 ? Math.min(255, Number(l.brightness)) : 255, color: lampColor(l) }));
  if (!on.length) return { brightness: 0 };
  const groups: { color: string; hue: number; sat: number; weight: number; top: number }[] = [];
  for (const { light, color } of on) {
    const [hue, sat] = hueOf([1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as Rgb);
    const g = groups.find((x) => (x.sat < WHITE && sat < WHITE) || (x.sat >= WHITE && sat >= WHITE && Math.min(Math.abs(x.hue - hue), 360 - Math.abs(x.hue - hue)) < SAME_HUE));
    if (!g) groups.push({ color, hue, sat, weight: light, top: light });
    else {
      g.weight += light;
      if (light > g.top) Object.assign(g, { color, hue, sat, top: light });
    }
  }
  groups.sort((a, b) => b.weight - a.weight);
  return { colors: groups.slice(0, 3).map((g) => g.color), brightness: Math.max(1, Math.round((on.reduce((a, l) => a + l.light, 0) / on.length / 255) * 100)) };
}

const MOST_SAT = 0.62;
const VALUE = 240;

/** One tone for all: the hue stays, the saturation is capped, and every colour is equally light. A colour that is no hex stays as it is. */
export function sceneTone(color: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const [hue, sat] = hueOf([0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as Rgb);
  return hexOf(fromHue(hue, Math.min(MOST_SAT, sat), VALUE));
}

export const sameLook = (a: SceneLook | undefined, b: SceneLook | undefined): boolean => JSON.stringify([a?.colors ?? [], a?.brightness]) === JSON.stringify([b?.colors ?? [], b?.brightness]);
