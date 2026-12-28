import { describe, expect, it } from "vitest";
import { findUnifiEventId, matchUnifiEvent, parseUnifiEvent, unifiCameraFolder, unifiConsole, zonedTime, type MediaNode } from "./unifi-clips";

const ZONE = "Europe/Berlin";
const ROOT = "media-source://unifiprotect/nvr1";
const at = Date.UTC(2026, 11, 28, 19, 35, 1);
const node = (id: string, title: string): MediaNode => ({ title, media_content_id: `${ROOT}:event:${id}` });
const LIST = [
  node("ring", "12/28/26 20:35:00 0s Ring Event"),
  node("walk", "12/28/26 20:34:40 1m 3s Object Detection - Person, Vehicle"),
  node("old", "12/28/26 09:00:00 12s Motion Event"),
];
const parsed = LIST.map((n) => parseUnifiEvent(n, ZONE)!);

describe("unifiConsole", () => {
  it("knows a clip by event id, and nothing else", () => {
    expect(unifiConsole(`${ROOT}:event:{id}`)).toBe("nvr1");
    expect(unifiConsole("media-source://frigate/x:event:{id}")).toBeUndefined();
    expect(unifiConsole(`${ROOT}:browse:all`)).toBeUndefined();
  });
});

describe("zonedTime", () => {
  it("reads a wall clock in Home Assistant's zone, winter and summer", () => {
    expect(zonedTime(2026, 12, 28, 20, 35, 1, ZONE)).toBe(at);
    expect(zonedTime(2026, 7, 1, 20, 0, 0, ZONE)).toBe(Date.UTC(2026, 6, 1, 18));
  });
});

describe("parseUnifiEvent", () => {
  it("reads start, length and kind from the title", () => {
    expect(parsed[1]).toEqual({ id: "walk", start: at - 21_000, end: at + 42_000, kinds: ["person", "motion"] });
    expect(parseUnifiEvent(node("x", "something else"), ZONE)).toBeUndefined();
  });
});

describe("matchUnifiEvent", () => {
  it("takes the event that was running, of the same kind", () => {
    expect(matchUnifiEvent(parsed, { at, kind: "ring" })).toBe("ring");
    expect(matchUnifiEvent(parsed, { at: at + 30_000, kind: "person" })).toBe("walk");
  });
  it("never answers a ring with something else, or an event with one hours away", () => {
    expect(matchUnifiEvent(parsed, { at: at + 40_000, kind: "ring" })).toBeUndefined();
    expect(matchUnifiEvent(parsed, { at: at - 3_600_000, kind: "motion" })).toBeUndefined();
  });
});

describe("findUnifiEventId", () => {
  const root: MediaNode = {
    title: "Console",
    media_content_id: `${ROOT}:browse`,
    children: [
      { title: "All Cameras", media_content_id: `${ROOT}:browse:all` },
      { title: "Garden", media_content_id: `${ROOT}:browse:c1`, thumbnail: "/api/camera_proxy/camera.garden_high?width=640" },
      { title: "Front door", media_content_id: `${ROOT}:browse:c2`, thumbnail: "/api/camera_proxy/camera.front_high?width=640" },
    ],
  };
  it("finds the camera by its picture, else by its name", () => {
    expect(unifiCameraFolder(root, ["camera.front_high", "camera.front_low"], [])).toBe(`${ROOT}:browse:c2`);
    expect(unifiCameraFolder(root, ["camera.other"], ["Garden"])).toBe(`${ROOT}:browse:c1`);
    expect(unifiCameraFolder(root, ["camera.other"], ["Shed"])).toBeUndefined();
  });
  it("asks for the camera's events of the last day or week", async () => {
    const asked: string[] = [];
    const browse = async (id: string) => {
      asked.push(id);
      return id.endsWith(":browse") ? root : { title: "", media_content_id: id, children: LIST };
    };
    const p = { browse, console: "nvr1", event: { at, kind: "ring" as const }, entities: ["camera.front_high"], names: [], zone: ZONE };
    expect(await findUnifiEventId({ ...p, now: at + 60_000 })).toBe("ring");
    expect(asked[1]).toBe(`${ROOT}:browse:c2:all:recent:1`);
    await findUnifiEventId({ ...p, now: at + 3 * 86_400_000 });
    expect(asked[3]).toBe(`${ROOT}:browse:c2:all:recent:7`);
    expect(await findUnifiEventId({ ...p, entities: [], now: at })).toBeUndefined();
  });
});
