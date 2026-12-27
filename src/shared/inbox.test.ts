import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import {
  applyNotifications,
  conditionEntities,
  conditionHolds,
  inboxItems,
  isHidden,
  parseHidden,
  notificationText,
  plainText,
  ruleKeys,
  ruleSince,
  trackRules,
  type InboxCondition,
  type InboxRuleBase,
} from "./inbox";

const T = Date.parse("2026-12-27T12:00:00Z");
const states = (s: Record<string, string | [string, number]>): HomeAssistant["states"] =>
  Object.fromEntries(
    Object.entries(s).map(([id, v]) => {
      const [state, minutesAgo] = Array.isArray(v) ? v : [v, 10];
      return [id, { entity_id: id, state, attributes: {}, last_changed: new Date(T - minutesAgo * 60_000).toISOString(), last_updated: "" }];
    }),
  );

const rain: InboxRuleBase = {
  title: "Window open and it rains",
  level: "critical",
  conditions: [
    { entity: "binary_sensor.window", state: "on" },
    { entity: "binary_sensor.rain", state: "on" },
  ],
};

describe("conditions", () => {
  const holds = (c: InboxCondition, s: Record<string, string>) => conditionHolds(c, states(s));
  it("compares states and numbers", () => {
    expect(holds({ entity: "a.b", state: ["x", "y"] }, { "a.b": "y" })).toBe(true);
    expect(holds({ entity: "a.b", state_not: "x" }, { "a.b": "y" })).toBe(true);
    expect(holds({ condition: "numeric_state", entity: "a.b", above: 5, below: 8 }, { "a.b": "7,5" })).toBe(true);
    expect(holds({ condition: "numeric_state", entity: "a.b", above: 8 }, { "a.b": "8" })).toBe(false);
    expect(holds({ condition: "numeric_state", entity: "a.b", above: "c.d" }, { "a.b": "7", "c.d": "6" })).toBe(true);
  });
  it("an entity out of reach meets nothing but its own name", () => {
    expect(holds({ entity: "a.b", state_not: "off" }, { "a.b": "unavailable" })).toBe(false);
    expect(holds({ entity: "a.b", state: "unavailable" }, { "a.b": "unavailable" })).toBe(true);
    expect(holds({ condition: "not", conditions: [{ entity: "a.b", state: "off" }] }, { "a.b": "unknown" })).toBe(false);
    expect(holds({ condition: "numeric_state", entity: "a.b", above: "c.d" }, { "a.b": "7" })).toBe(false);
    expect(holds({ entity: "a.b", state: "on" }, {})).toBe(false);
  });
  it("an unfinished condition holds for nobody", () => {
    expect(holds({ entity: "a.b" }, { "a.b": "on" })).toBe(false);
    expect(holds({ condition: "and", conditions: [] }, {})).toBe(false);
    expect(holds({ condition: "numeric_state", entity: "a.b" }, { "a.b": "1" })).toBe(false);
  });
  it("nests, and names every entity", () => {
    const c: InboxCondition = { condition: "or", conditions: [{ entity: "a.b", state: "on" }, { condition: "numeric_state", entity: "c.d", above: "e.f" }] };
    expect(holds(c, { "a.b": "off", "c.d": "2", "e.f": "1" })).toBe(true);
    expect(conditionEntities([c])).toEqual(["a.b", "c.d", "e.f"]);
  });
});

describe("the list", () => {
  const base = { hidden: {}, seen: new Map<string, number>(), now: T };
  const note = (id: string, minutesAgo: number) => ({ notification_id: id, message: id, created_at: new Date(T - minutesAgo * 60_000).toISOString() });

  it("puts the urgent first, then the newest", () => {
    const s = states({ "binary_sensor.window": ["on", 60], "binary_sensor.rain": ["on", 5] });
    const { items } = inboxItems(s, { ...base, rules: [rain], notifications: { a: note("a", 30), b: note("b", 1) } });
    expect(items.map((i) => i.notification?.notification_id ?? "rule")).toEqual(["rule", "b", "a"]);
    // It has rained for five minutes: that is when the entry began.
    expect(items[0].at).toBe(T - 5 * 60_000);
  });

  it("waits for `for` and says when to look again", () => {
    const s = states({ "binary_sensor.window": ["on", 60], "binary_sensor.rain": ["on", 5] });
    const r = inboxItems(s, { ...base, rules: [{ ...rain, for: 15 }] });
    expect(r.items).toEqual([]);
    expect(r.next).toBe(T + 10 * 60_000);
    expect(inboxItems(s, { ...base, rules: [{ ...rain, for: 5 }] }).items).toHaveLength(1);
  });

  it("dates a measured value from when the card first saw it", () => {
    const hot: InboxRuleBase = { title: "Hot", for: 10, conditions: [{ condition: "numeric_state", entity: "sensor.t", above: 25 }] };
    const s = states({ "sensor.t": ["26", 0] });
    expect(ruleSince(hot, s).at).toBeUndefined();
    const seen = new Map([[ruleKeys([hot])[0], T - 11 * 60_000]]);
    expect(inboxItems(s, { ...base, seen, rules: [hot] }).items).toHaveLength(1);
  });
});

describe("putting a rule away", () => {
  const on = states({ "binary_sensor.window": ["on", 60], "binary_sensor.rain": ["on", 5] });
  const key = ruleKeys([rain])[0];

  it("lasts until it begins again", () => {
    const hidden = { [key]: { at: T, until: null } };
    expect(inboxItems(on, { hidden, seen: new Map(), now: T, rules: [rain] }).items).toEqual([]);
    // It stopped and began again while no card was open.
    expect(isHidden(hidden, key, { at: T + 1, sure: true }, T + 2)).toBe(false);
    // After a restart every state is dated anew, until the recorder has answered.
    expect(isHidden(hidden, key, { at: T + 1, sure: false }, T + 2)).toBe(true);
    // Nobody knows when a measured value began: a day at most.
    expect(isHidden(hidden, key, { sure: true }, T + 25 * 3_600_000)).toBe(false);
  });

  it("a snooze ends at its time", () => {
    const hidden = { [key]: { at: T, until: T + 1000 } };
    expect(inboxItems(on, { hidden, seen: new Map(), now: T, rules: [rain] }).next).toBe(T + 1000);
    expect(inboxItems(on, { hidden, seen: new Map(), now: T + 1000, rules: [rain] }).items).toHaveLength(1);
  });

  it("is forgotten when the rule ends, not when a sensor drops out", () => {
    const hidden = { [key]: { at: T, until: null } };
    const seen = new Map<string, number>();
    expect(trackRules([rain], on, seen, hidden, T)).toEqual([]);
    expect(seen.get(key)).toBe(T);
    expect(trackRules([rain], states({ "binary_sensor.window": "on", "binary_sensor.rain": "unavailable" }), seen, hidden, T)).toEqual([]);
    expect(seen.has(key)).toBe(true);
    expect(trackRules([rain], states({ "binary_sensor.window": "on", "binary_sensor.rain": "off" }), seen, hidden, T)).toEqual([key]);
    expect(seen.has(key)).toBe(false);
  });

  it("reads back only what is sound", () => {
    expect(parseHidden({ a: { at: 1, until: null }, b: { at: "x", until: 1 }, c: null })).toEqual({ a: { at: 1, until: null } });
    expect(parseHidden("x")).toEqual({});
  });
});

describe("Home Assistant's notifications", () => {
  it("follow its events", () => {
    const n = (id: string) => ({ notification_id: id, message: id });
    let all = applyNotifications({ old: n("old") }, { type: "current", notifications: { a: n("a") } });
    expect(Object.keys(all)).toEqual(["a"]);
    all = applyNotifications(all, { type: "added", notifications: { b: n("b") } });
    all = applyNotifications(all, { type: "removed", notifications: { a: n("a") } });
    expect(Object.keys(all)).toEqual(["b"]);
  });
});

describe("texts", () => {
  it("reads Markdown as one line", () => {
    expect(plainText("Two **new** devices.\n\n- [Look](/config) at `them`\n")).toBe("Two new devices. Look at them");
  });
  it("takes the first line where there is no title", () => {
    expect(notificationText({ notification_id: "x", message: "# Backup done\n4.2 GB" })).toEqual({ title: "Backup done", preview: "4.2 GB" });
    expect(notificationText({ notification_id: "x", title: "T", message: "M" })).toEqual({ title: "T", preview: "M" });
  });
  it("tells rules with the same conditions apart", () => {
    const keys = ruleKeys([rain, rain]);
    expect(keys[0]).not.toBe(keys[1]);
  });
  it("leaves out notifications by pattern", () => {
    const notifications = { a: { notification_id: "config_entry_discovery", message: "" }, b: { notification_id: "x", title: "Backup (1)", message: "" } };
    const run = (exclude: string[]) => inboxItems({}, { hidden: {}, seen: new Map(), now: T, notifications, exclude }).items.length;
    expect([run(["config_*"]), run(["backup (*"]), run(["config"]), run([])]).toEqual([1, 1, 2, 2]);
  });
});
