import { describe, expect, it } from "vitest";
import { anyRunning, cameraDoors, cameraEntities, cameraSensors, initialCamera, normalizeCameras, presetLabels } from "./camera-config";

describe("normalizeCameras", () => {
  it("takes the short forms", () => {
    expect(normalizeCameras({ type: "x", camera: "camera.door" })).toEqual([{ camera: "camera.door", id: "camera.door" }]);
    expect(normalizeCameras({ type: "x", cameras: ["camera.a", { camera: "camera.b", name: "B" }] }).map((c) => c.camera)).toEqual([
      "camera.a",
      "camera.b",
    ]);
  });
  it("drops repeats and entries with neither camera nor doorbell", () => {
    const out = normalizeCameras({ type: "x", cameras: ["camera.a", "camera.a", { name: "x" } as never] });
    expect(out.map((c) => c.camera)).toEqual(["camera.a"]);
  });
  it("takes a doorbell without a camera, named by its doorbell", () => {
    const out = normalizeCameras({ type: "x", cameras: [{ doorbell: "event.intercom_ding", name: "Hall" }] });
    expect(out).toEqual([{ doorbell: "event.intercom_ding", name: "Hall", id: "event.intercom_ding" }]);
  });
  it("fills in the card-wide door and actions, but keeps a camera's own", () => {
    const door = { tap_action: { action: "none" as const } };
    const own = { tap_action: { action: "toggle" as const } };
    const out = normalizeCameras({ type: "x", door_action: door, cameras: ["camera.a", { camera: "camera.b", door_action: own }] });
    expect(out[0].door_action).toBe(door);
    expect(out[1].door_action).toBe(own);
  });
});

describe("initialCamera / cameraEntities", () => {
  const cams = normalizeCameras({ type: "x", cameras: ["camera.a", { camera: "camera.b", doorbell: "event.ding", battery: "sensor.bat" }] });
  it("prefers default_camera when it is configured", () => {
    expect(initialCamera(cams, "camera.b")).toBe("camera.b");
    expect(initialCamera(cams, "camera.zzz")).toBe("camera.a");
    expect(initialCamera([], undefined)).toBeUndefined();
  });
  it("lists what a camera reads", () => {
    expect(cameraEntities(cams[1])).toEqual(["camera.b", "sensor.bat", "event.ding"]);
  });
  it("listens to a button's entity, also when the button is card-wide", () => {
    const [cam] = normalizeCameras({
      type: "x",
      cameras: ["camera.a"],
      actions: [{ icon: "mdi:power", tap_action: { action: "none" }, entity: "switch.cams" }],
    });
    expect(cameraEntities(cam)).toEqual(["camera.a", "switch.cams"]);
  });
  it("shows two readings at most and listens to them", () => {
    const [cam] = normalizeCameras({
      type: "x",
      cameras: [{ camera: "camera.kids", sensors: ["sensor.t", "", "sensor.h", "sensor.co2"] }],
    });
    expect(cameraSensors(cam)).toEqual(["sensor.t", "sensor.h"]);
    expect(cameraEntities(cam)).toEqual(["camera.kids", "sensor.t", "sensor.h"]);
  });
});

describe("presetLabels", () => {
  it("lifts a shared word out, so the buttons say only the number", () => {
    expect(presetLabels(["Aussichtspunkt 1", "Aussichtspunkt 2", "Aussichtspunkt 3"])).toEqual({
      prefix: "Aussichtspunkt",
      labels: ["1", "2", "3"],
    });
  });
  it("keeps names whole that share no whole word", () => {
    expect(presetLabels(["Sofa", "Sofa left"])).toEqual({ labels: ["Sofa", "Sofa left"] });
    expect(presetLabels(["Door", "Window"])).toEqual({ labels: ["Door", "Window"] });
    expect(presetLabels(["Only"])).toEqual({ labels: ["Only"] });
  });
});

describe("anyRunning", () => {
  const states = {
    "automation.on": { state: "on", attributes: { current: 1 } },
    "automation.idle": { state: "on", attributes: { current: 0 } },
    "script.going": { state: "on", attributes: {} },
    "script.done": { state: "off", attributes: {} },
  };
  it("counts an automation's runs and a script's state", () => {
    expect(anyRunning(states, "automation.on")).toBe(true);
    expect(anyRunning(states, ["automation.idle", "script.done"])).toBe(false);
    expect(anyRunning(states, ["automation.idle", "script.going"])).toBe(true);
    expect(anyRunning(states, undefined)).toBe(false);
    expect(anyRunning(states, "automation.missing")).toBe(false);
  });
});

describe("cameraDoors", () => {
  const gate = { tap_action: { action: "toggle" as const }, name: "Gate", feedback_entity: "binary_sensor.gate" };
  const wicket = { tap_action: { action: "toggle" as const }, name: "Wicket gate", feedback_entity: "lock.wicket" };
  it("reads one door or a list, each with its own key", () => {
    expect(cameraDoors({ camera: "camera.drive", door_action: gate }).map((d) => d.key)).toEqual(["camera.drive#0"]);
    const both = cameraDoors({ camera: "camera.drive", door_action: [gate, wicket] });
    expect(both.map((d) => [d.key, d.name])).toEqual([
      ["camera.drive#0", "Gate"],
      ["camera.drive#1", "Wicket gate"],
    ]);
    expect(cameraDoors({ camera: "camera.drive" })).toEqual([]);
  });
  it("watches every door's feedback entity", () => {
    const ents = cameraEntities({ camera: "camera.drive", door_action: [gate, wicket] });
    expect(ents).toContain("binary_sensor.gate");
    expect(ents).toContain("lock.wicket");
  });
});
