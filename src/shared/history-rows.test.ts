import { describe, expect, it, vi } from "vitest";
import type { HassEntity, HomeAssistant } from "../types";
import {
  bandLabel,
  bandSegments,
  drawnSegments,
  historyKind,
  momentMarks,
  segmentAt,
  withLiveState,
} from "./history-rows";
import { isQuietState } from "./detail-states";
import { subscribeStateHistory } from "./state-timeline";

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, last_changed = ""): HassEntity =>
  ({ entity_id, state, attributes, last_changed }) as unknown as HassEntity;

const BATTERY = [{ below: 20, color: "red" }, { below: 50, color: "orange", label: "Half" }, { color: "green" }];

describe("historyKind", () => {
  it("tells words, numbers and moments apart", () => {
    expect(historyKind(st("binary_sensor.door", "on"), undefined)).toBe("state");
    expect(historyKind(st("sensor.washer", "running"), undefined)).toBe("state");
    expect(historyKind(st("sensor.battery", "40", { unit_of_measurement: "%" }), undefined)).toBe("number");
    expect(historyKind(st("sensor.battery", "40", { unit_of_measurement: "%" }), BATTERY)).toBe("band");
    expect(historyKind(st("event.ding", "2026-12-24T10:00:00"), undefined)).toBe("moment");
    expect(historyKind(st("sensor.next", "2026-12-24T10:00:00", { device_class: "timestamp" }), undefined)).toBe("moment");
  });
});

describe("bands of a number", () => {
  it("joins readings that fall under the same rule", () => {
    const segs = ["60", "55", "45", "30", "unavailable", "10"].map((state, i) => ({ state, from: i, to: i + 1 }));
    expect(bandSegments(segs, BATTERY)).toEqual([
      { state: "2", from: 0, to: 2 },
      { state: "1", from: 2, to: 4 },
      { state: "unavailable", from: 4, to: 5 },
      { state: "0", from: 5, to: 6 },
    ]);
  });

  it("names a band by its label, else by its condition", () => {
    expect(bandLabel("0", BATTERY, "%")).toBe("< 20 %");
    expect(bandLabel("1", BATTERY, "%")).toBe("Half");
    expect(bandLabel("2", BATTERY, "%")).toBe("–");
    expect(bandLabel("-", BATTERY, "%")).toBe("–");
  });
});

describe("withLiveState", () => {
  const segs = [{ state: "off", from: 0, to: 60_000 }];
  it("adds a change the recorder has not written yet", () => {
    const now = 100_000;
    expect(withLiveState(segs, st("a.b", "on", {}, new Date(70_000).toISOString()), now)).toEqual([
      { state: "off", from: 0, to: 70_000 },
      { state: "on", from: 70_000, to: now },
    ]);
  });

  it("runs the last stretch on while nothing changed, and invents nothing where nothing is recorded", () => {
    expect(withLiveState(segs, st("a.b", "off", {}, new Date(0).toISOString()), 90_000)).toEqual([{ state: "off", from: 0, to: 90_000 }]);
    expect(withLiveState([], st("a.b", "on"), 90_000)).toEqual([]);
  });
});

describe("drawnSegments", () => {
  it("draws a quiet day as it was", () => {
    const segs = [
      { state: "off", from: 0, to: 50 },
      { state: "on", from: 50, to: 51 },
      { state: "off", from: 51, to: 200 },
    ];
    expect(drawnSegments(segs, 0, 100, 10, isQuietState)).toEqual([segs[0], segs[1], { state: "off", from: 51, to: 100 }]);
  });

  it("keeps a busy sensor to the slots, without losing a short opening", () => {
    const segs = Array.from({ length: 1000 }, (_, i) => ({ state: i % 2 ? "unknown" : "off", from: i, to: i + 1 }));
    segs[500] = { state: "on", from: 500, to: 501 };
    const out = drawnSegments(segs, 0, 1000, 100, isQuietState);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out.map((s) => s.state)).toEqual(["off", "on", "off"]);
    expect(out[1]).toEqual({ state: "on", from: 500, to: 510 });
    expect(out[2].to).toBeCloseTo(1000);
  });

  it("shows the state held longest where neither is quiet", () => {
    const segs = Array.from({ length: 100 }, (_, i) => ({ state: i % 2 ? "heating" : "cooling", from: i * 10 + (i % 2 ? -4 : 0), to: (i + 1) * 10 + (i % 2 ? 0 : -4) }));
    expect(drawnSegments(segs, 0, 1000, 50, isQuietState)).toEqual([{ state: "heating", from: 0, to: 1000 }]);
  });
});

describe("moments and the stretch at a time", () => {
  it("marks each time inside the window, not the one it opened with", () => {
    const segs = [
      { state: "a", from: 0, to: 40 },
      { state: "unavailable", from: 40, to: 50 },
      { state: "b", from: 50, to: 98 },
      { state: "c", from: 98, to: 100 },
    ];
    expect(momentMarks(segs, 0, 100, 5)).toEqual([
      { state: "b", from: 50, to: 55 },
      { state: "c", from: 95, to: 100 },
    ]);
  });

  it("finds the stretch at a time", () => {
    const segs = [{ state: "off", from: 0, to: 10 }, { state: "on", from: 10, to: 20 }];
    expect(segmentAt(segs, 10)?.state).toBe("on");
    expect(segmentAt(segs, 20)).toBeUndefined();
  });
});

describe("subscribeStateHistory", () => {
  it("asks once for every entity and keeps the window moving", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000_000);
    const unsub = vi.fn();
    let push: (msg: unknown) => void = () => undefined;
    const subscribeMessage = vi.fn((cb: (msg: unknown) => void) => {
      push = cb;
      return Promise.resolve(unsub);
    });
    const seen: Map<string, unknown[]>[] = [];
    const stop = subscribeStateHistory({ connection: { subscribeMessage } } as unknown as HomeAssistant, ["a.x", "a.y"], 100_000, (m) => seen.push(m));
    expect(subscribeMessage).toHaveBeenCalledTimes(1);
    expect(subscribeMessage.mock.calls[0][1 as never]).toMatchObject({ type: "history/stream", entity_ids: ["a.x", "a.y"] });
    push({ states: { "a.x": [{ s: "off", lu: 999_900 }, { s: "on", lu: 999_950 }] } });
    expect(seen[0].get("a.x")).toEqual([
      { state: "off", from: 999_900_000, to: 999_950_000 },
      { state: "on", from: 999_950_000, to: 1_000_000_000 },
    ]);
    // Nothing recorded for the second: an empty list, not a wait.
    expect(seen[0].get("a.y")).toEqual([]);
    // Two minutes on, the first change has left the window.
    vi.setSystemTime(1_000_120_000);
    push({ states: { "a.x": [{ s: "off", lu: 1_000_100 }] } });
    expect(seen[1].get("a.x")).toEqual([
      { state: "on", from: 1_000_020_000, to: 1_000_100_000 },
      { state: "off", from: 1_000_100_000, to: 1_000_120_000 },
    ]);
    await Promise.resolve();
    stop();
    expect(unsub).toHaveBeenCalled();
    push({ states: { "a.x": [{ s: "on", lu: 1_000_110 }] } });
    expect(seen.length).toBe(2);
    vi.useRealTimers();
  });

  it("reads once where there is no stream, and says so where there is no recorder", async () => {
    const seen: Map<string, unknown[]>[] = [];
    const callWS = vi.fn(() => Promise.reject(new Error("no recorder")));
    subscribeStateHistory({ callWS } as unknown as HomeAssistant, ["a.x"], 1000, (m) => seen.push(m));
    await new Promise((r) => setTimeout(r, 0));
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(seen[0].get("a.x")).toEqual([]);
  });
});
