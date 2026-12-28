import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import { sceneLayers, sceneRim, sceneShape } from "./scene-shape";
import { goneEverywhere, lampColor, lampsBefore, lampsGone, lastScene, lookFromScene, sceneDead, sceneIcon, sceneRooms, sceneTone, startCall, undoCall, type SceneSetup } from "./scenes";

const T0 = Date.parse("2026-01-11T19:42:00Z");
const at = (s: number): string => new Date(T0 + s * 1000).toISOString();
type S = [string, Record<string, unknown>?, number?];

/** `area`, `device`, `hidden` in the attributes go into the registry; the number is when it last changed, in seconds from T0. */
function home(states: Record<string, S>): HomeAssistant {
  const entities: Record<string, unknown> = {};
  const out: Record<string, unknown> = {};
  for (const [id, [state, a = {}, changed = -60]] of Object.entries(states)) {
    const { area, device, hidden, ...attributes } = a;
    entities[id] = { area_id: area, device_id: device, hidden };
    out[id] = { entity_id: id, state, attributes, last_changed: at(changed), last_updated: at(changed) };
  }
  return { states: out, entities, devices: {}, floors: {}, areas: { living: { area_id: "living", name: "Living room" }, bed: { area_id: "bed", name: "Bedroom" } } } as unknown as HomeAssistant;
}
const rooms = (h: HomeAssistant, setup: SceneSetup = {}) => sceneRooms(h, setup, "Home");
const first = (h: HomeAssistant, setup?: SceneSetup) => rooms(h, setup)[0];
const LAMPS: Record<string, S> = {
  "light.a": ["on", { area: "living", brightness: 200, color_mode: "hs", hs_color: [30, 80], min_mireds: 153 }],
  "light.b": ["off", { area: "living" }],
};
const FILM: S = [at(0), { friendly_name: "Film", entity_id: ["light.a", "light.b"] }];

describe("where a scene belongs", () => {
  it("takes its own area, else the one all its lamps share, else home", () => {
    const h = home({ ...LAMPS, "light.c": ["on", { area: "bed" }], "scene.x": ["unknown", { area: "bed", entity_id: ["light.a"] }], "scene.y": ["unknown", { entity_id: ["light.a", "light.b"] }], "scene.z": ["unknown", { entity_id: ["light.a", "light.c"] }] });
    expect(rooms(h).map((r) => [r.name, r.scenes.map((s) => s.entity)])).toEqual([["Living room", ["scene.y"]], ["Bedroom", ["scene.x"]], ["Home", ["scene.z"]]]);
  });
  it("leaves out what is hidden, unless it is named", () => {
    const h = home({ "scene.a": ["unknown", { hidden: true }], "scene.b": ["unknown", {}] });
    expect(first(h).scenes.map((s) => s.entity)).toEqual(["scene.b"]);
    expect(first(h, { include_entities: ["scene.a"] }).scenes.map((s) => s.entity)).toContain("scene.a");
  });
  it("keeps the order and the scripts of a chosen list", () => {
    const h = home({ "scene.b": ["unknown", {}], "scene.a": ["unknown", {}], "script.s": ["off", {}] });
    const r = first(h, { scenes: ["script.s", { entity: "scene.b", name: "Mine" }] });
    expect(r.scenes.map((s) => [s.entity, s.name, s.script])).toEqual([["script.s", "s", true], ["scene.b", "Mine", false]]);
    expect(first(h).scenes.map((s) => s.entity)).toEqual(["scene.a", "scene.b"]);
  });
  it("shows only the areas asked for, in their order", () => {
    const h = home({ "scene.a": ["unknown", { area: "living" }], "scene.b": ["unknown", { area: "bed" }], "scene.c": ["unknown"] });
    expect(rooms(h, { areas: ["bed", "living"] }).map((r) => r.key)).toEqual(["bed", "living"]);
  });
  it("drops the room's name in front of a scene's", () => {
    expect(first(home({ "scene.a": ["unknown", { area: "living", friendly_name: "Living room Relax" }] })).scenes[0].name).toBe("Relax");
  });
  it("finds a Hue scene's lamps through the group on its device, and reads its brightness", () => {
    const h = home({ ...LAMPS, "light.room": ["on", { device: "d", entity_id: ["light.a", "light.b"] }], "scene.hue": ["unknown", { device: "d", brightness: 57 }] });
    const s = rooms(h).flatMap((r) => r.scenes)[0];
    expect([s.lamps, s.listed, s.look?.brightness]).toEqual([["light.a", "light.b"], false, 57]);
  });
});

describe("the last scene", () => {
  const twice = (extra: Record<string, S> = {}) => home({ ...LAMPS, "scene.film": FILM, "scene.old": [at(-900), { entity_id: ["light.a"] }], ...extra });
  it("is the one started last, and the same while no lamp changes", () => {
    const h = twice();
    expect(lastScene(h, first(h))).toMatchObject({ scene: { entity: "scene.film" }, at: T0, same: true });
  });
  it("allows the lamps their transition and a moment", () => {
    const late = twice({ "light.a": ["on", { area: "living" }, 14] });
    expect(lastScene(late, first(late))?.same).toBe(false);
    expect(lastScene(late, first(late, { transition: 5 }))?.same).toBe(true);
  });
  it("does not judge a lamp that is gone, a scene without a list, or one that failed here", () => {
    const gone = twice({ "light.b": ["unavailable", { area: "living" }, 500] });
    expect(lastScene(gone, first(gone))?.same).toBe(true);
    const h = twice();
    expect(lastScene(h, first(h), new Map([["scene.film", T0]]))?.same).toBe(false);
    const hue = home({ "scene.hue": [at(0), {}] });
    expect(lastScene(hue, first(hue))?.same).toBeUndefined();
    const smart = home({ "scene.hue": [at(0), { is_active: true }] });
    expect(lastScene(smart, first(smart))?.same).toBe(true);
  });
  it("is none before the first start", () => {
    const h = home({ "scene.a": ["unknown"] });
    expect(lastScene(h, first(h))).toBeUndefined();
  });
});

describe("lamps that do not answer", () => {
  const h = home({ ...LAMPS, "light.b": ["unavailable", { area: "living" }], "scene.a": ["unknown", { entity_id: ["light.a", "light.b"] }], "scene.b": ["unknown", { entity_id: ["light.b"] }], "scene.c": ["unknown", { entity_id: ["light.b", "cover.x"] }] });
  it("are named, once if they miss everywhere", () => {
    const r = first(h, { areas: ["living"] });
    expect(lampsGone(h, r.scenes[0])).toEqual(["light.b"]);
    expect(goneEverywhere(h, r)).toEqual(["light.b"]);
  });
  it("make a scene dead only if nothing else is left", () => {
    const all = rooms(h).flatMap((r) => r.scenes);
    expect(all.map((s) => [s.entity, sceneDead(h, s)])).toEqual(expect.arrayContaining([["scene.a", false], ["scene.b", true], ["scene.c", false]]));
  });
});

describe("start and undo", () => {
  const h = home({ ...LAMPS, "light.gone": ["unavailable", { area: "living" }], "light.group": ["on", { area: "living", entity_id: ["light.a", "light.b"] }], "scene.film": [at(0), { entity_id: ["light.group", "light.gone", "cover.x"] }], "script.s": ["off"] });
  const s = first(h, { transition: 2 }).scenes[0];
  it("remembers lamps instead of groups, only what sets them, and none that is gone", () => {
    expect(lampsBefore(h, s)).toEqual({ "light.a": { state: "on", brightness: 200, color_mode: "hs", hs_color: [30, 80] }, "light.b": { state: "off" } });
    expect(s.others).toBe(true);
  });
  it("calls with the transition", () => {
    expect(startCall(s)).toEqual({ domain: "scene", service: "turn_on", data: { transition: 2 }, target: { entity_id: "scene.film" } });
    expect(undoCall(s, { "light.b": { state: "off" } })).toMatchObject({ service: "apply", data: { transition: 2, entities: { "light.b": { state: "off" } } } });
    expect(undoCall(s, {})).toBeUndefined();
    expect(startCall(rooms(h, { scenes: ["script.s"], transition: 2 })[0].scenes[0]).data).toEqual({});
  });
});

describe("colours", () => {
  it("reads a lamp in every notation", () => {
    expect(lampColor({ rgb_color: [255, 138, 60] })).toBe("#ff8a3c");
    expect(lampColor({ hs_color: [0, 100] })).toBe("#ff0000");
    expect(lampColor({ xy_color: [0.7, 0.3] })).toMatch(/^#ff0/);
    const warm = lampColor({ color_temp_kelvin: 2700 });
    expect(warm).toBe(lampColor({}));
    expect(lampColor({ color_temp: 1_000_000 / 2700 })).toBe(warm);
    expect(parseInt(warm.slice(5), 16)).toBeLessThan(120);
  });
  it("puts what is alike together, the strongest first, and averages the light", () => {
    const look = lookFromScene({
      "light.a": { state: "on", brightness: 100, hs_color: [30, 90] },
      "light.b": { state: "on", brightness: 60, hs_color: [38, 90] },
      "light.c": { state: "on", brightness: 120, hs_color: [240, 90] },
      "light.d": "off",
      "cover.x": "open",
    });
    expect(look?.colors?.length).toBe(2);
    expect(look?.colors?.[0]).toBe(lampColor({ hs_color: [30, 90] }));
    expect(look?.brightness).toBe(37);
  });
  it("knows a scene that switches off, and one without lamps", () => {
    expect(lookFromScene({ "light.a": { state: "off" }, "light.b": false })).toEqual({ brightness: 0 });
    expect(lookFromScene({ "switch.x": "on" })).toBeUndefined();
  });
  it("tones every colour down to the same lightness", () => {
    for (const c of ["#ff0000", "#0000ff", "#ffffff", "#102030"]) expect(Math.max(...[1, 3, 5].map((i) => parseInt(sceneTone(c).slice(i, i + 2), 16)))).toBe(240);
    expect(sceneTone("var(--primary-color)")).toBe("var(--primary-color)");
  });
});

describe("the shape", () => {
  it("has more rays the brighter the scene, and none it does not know", () => {
    expect([undefined, 0, 10, 50, 90].map((brightness) => sceneShape({ brightness }))).toEqual(["plain", "off", "dim", "mid", "bright"]);
  });
  it("keeps 96 corners inside the box, so one becomes the other", () => {
    for (const kind of ["off", "plain", "dim", "mid", "bright"] as const)
      for (const n of [1, 2, 3])
        for (const css of [...sceneLayers(kind, n), sceneRim(kind, n)]) {
          const v = [...css.matchAll(/-?[\d.]+/g)].map((m) => Number(m[0]));
          expect(v.length).toBe(192);
          expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
          expect(Math.max(...v)).toBeLessThanOrEqual(100);
        }
  });
  it("guesses an icon from the name", () => {
    expect([sceneIcon("Filmabend"), sceneIcon("Alles aus"), sceneIcon("Xyz")]).toEqual(["mdi:movie-open-outline", "mdi:power", "mdi:palette-outline"]);
  });
});
