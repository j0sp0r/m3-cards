import { describe, it, expect } from "vitest";
import { doorbellToCameraConfig, doorOpenAction } from "./doorbell-config";

describe("doorOpenAction", () => {
  it("presses a button, unlocks a lock, turns on a switch or script", () => {
    expect(doorOpenAction("button.front_door_open")?.perform_action).toBe("button.press");
    expect(doorOpenAction("lock.front_door")?.perform_action).toBe("lock.unlock");
    expect(doorOpenAction("switch.buzzer")?.perform_action).toBe("switch.turn_on");
    expect(doorOpenAction("script.open_gate")?.perform_action).toBe("script.turn_on");
    expect(doorOpenAction("button.x")?.target).toEqual({ entity_id: "button.x" });
  });
  it("knows no way to open a door through anything else", () => {
    expect(doorOpenAction("sensor.door")).toBeUndefined();
  });
});

describe("doorbellToCameraConfig", () => {
  it("becomes one camera-less entry with a slider by default", () => {
    const out = doorbellToCameraConfig({
      type: "custom:m3-doorbell-card",
      name: "Front door",
      icon: "mdi:door",
      doorbell: "event.front_ding",
      battery: "sensor.front_battery",
      events: ["event.front_unlock"],
      door: "button.front_open",
      show_events: false,
    });
    expect(out.type).toBe("custom:m3-camera-card");
    expect(out.show_events).toBe(false);
    expect(out.cameras).toEqual([
      {
        name: "Front door",
        icon: "mdi:door",
        doorbell: "event.front_ding",
        battery: "sensor.front_battery",
        events: ["event.front_unlock"],
        door_action: {
          style: "slide",
          tap_action: { action: "perform-action", perform_action: "button.press", target: { entity_id: "button.front_open" } },
        },
      },
    ]);
  });
  it("asks first on a button unless told not to, and a lock reports itself", () => {
    const button = doorbellToCameraConfig({ type: "x", door: "lock.front", door_style: "button", door_confirmation: false });
    const entry = (button.cameras as Array<{ door_action?: Record<string, unknown> }>)[0];
    expect(entry.door_action?.style).toBe("button");
    expect(entry.door_action?.confirmation).toBe(false);
    expect(entry.door_action?.feedback_entity).toBe("lock.front");
  });
  it("lets a door_action written out in full win over the short form", () => {
    const action = { tap_action: { action: "none" as const }, style: "button" as const };
    const out = doorbellToCameraConfig({ type: "x", door: "button.y", door_action: action });
    expect((out.cameras as Array<{ door_action?: unknown }>)[0].door_action).toBe(action);
  });
});
