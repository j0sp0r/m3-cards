import { describe, expect, it, vi } from "vitest";
import { canBackup, installSequence, selection, statusOf, updateRun, type RunItem } from "./update-run";
import type { HassEntity, HomeAssistant, UpdateGroup } from "../types";

const row = (entity: string, group: UpdateGroup, firmware = false) => ({ entity, group, firmware });
const item = (entity: string, group: UpdateGroup): RunItem => ({ entity, name: entity, group });
const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes }) as unknown as HassEntity;

describe("selection", () => {
  const rows = [row("update.core", "core"), row("update.os", "os"), row("update.a", "addon"), row("update.z", "remote", true)];

  it("ticks everything but firmware, and one restart per run", () => {
    expect([...selection(rows, new Map())]).toEqual(["update.core", "update.a"]);
  });
  it("follows the person's choice", () => {
    expect([...selection(rows, new Map([["update.a", false], ["update.z", true]]))]).toEqual(["update.core", "update.z"]);
  });
  it("takes the operating system instead of core when that was picked", () => {
    expect([...selection(rows, new Map([["update.os", true]]))]).toEqual(["update.os", "update.a"]);
  });
});

describe("installSequence", () => {
  const steps = installSequence([item("update.core", "core"), item("update.sup", "supervisor"), item("update.a", "addon")], new Set(["update.a"]));
  const calls = steps.filter((s) => s.action) as { target: { entity_id: string }; data: object; continue_on_error: boolean }[];

  it("installs what restarts Home Assistant last", () => {
    expect(calls.map((c) => c.target.entity_id)).toEqual(["update.a", "update.sup", "update.core"]);
  });
  it("goes on after a failure and waits for each to finish", () => {
    expect(calls.every((c) => c.continue_on_error)).toBe(true);
    expect(steps.filter((s) => s.wait_template)).toHaveLength(2);
  });
  it("asks for a backup only where it was wanted", () => {
    expect(calls.map((c) => c.data)).toEqual([{ backup: true }, {}, {}]);
  });
});

describe("statusOf", () => {
  it("reads the entity", () => {
    expect(statusOf(st("on"), false)).toBe("waiting");
    expect(statusOf(st("on", { in_progress: true }), false)).toBe("running");
    expect(statusOf(st("off"), false)).toBe("done");
    expect(statusOf(st("on"), true)).toBe("failed");
    expect(statusOf(st("unavailable"), true)).toBe("waiting");
  });
  it("knows the backup feature", () => {
    expect(canBackup(st("on", { supported_features: 29 }))).toBe(true);
    expect(canBackup(st("on", { supported_features: 5 }))).toBe(false);
  });
});

describe("a run", () => {
  const LOST = { type: "result", error: { code: 3 } };
  const lost = (e: unknown) => e === LOST;
  const hass = (states: Record<string, HassEntity>, callWS: () => Promise<unknown>) => ({ states, callWS, connected: true }) as unknown as HomeAssistant;

  it("names what was and was not installed", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    const end = vi.fn();
    const h = hass({ "update.a": st("off"), "update.b": st("on") }, async () => ({}));
    updateRun.start(h, [item("update.a", "addon"), item("update.b", "addon")], new Set(), lost, end);
    expect(updateRun.active).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(end).toHaveBeenCalledWith({ done: ["update.a"], failed: ["update.b"], error: undefined });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("goes on by the entities when the connection is lost", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    const end = vi.fn();
    const h = hass({ "update.a": st("on", { in_progress: true }) }, async () => Promise.reject(LOST));
    updateRun.start(h, [item("update.a", "core")], new Set(), lost, end);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(end).not.toHaveBeenCalled();
    updateRun.watch(hass({ "update.a": st("off") }, async () => ({})));
    expect(end).toHaveBeenCalledWith({ done: ["update.a"], failed: [], error: undefined });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
