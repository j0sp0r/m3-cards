import { describe, expect, it } from "vitest";
import type { HomeAssistant } from "../types";
import { alertCells, alertLeft, alertPeriod } from "./weather-alert-time";
import { alertNotifyParts } from "./weather-alert-notify";
import {
  alertKind, alertLoud, alertSources, calmCase, canHide, feedGone, hideAlert, isHidden, newAlertMemory, nextAlertChange, pruneHiddenAlerts, readAlerts, showAlert, splitAdvice, type WeatherAlert,
} from "./weather-alerts";

const NOW = new Date(2026, 6, 14, 17, 20).getTime();
const H = 3_600_000;
const iso = (h: number): string => new Date(NOW + h * H).toISOString();
type Attr = Record<string, unknown>;
interface W { name?: string; type?: number; level?: number; start?: number; end?: number; text?: string; advice?: string }
/** The attributes as core 2026.12 writes them. */
const dwd = (list: W[], more: Attr = {}): Attr => ({
  region_name: "Kreis Musterstadt", last_update: iso(-0.1), warning_count: list.length,
  ...Object.assign({}, ...list.map((w, i) => {
    const p = `warning_${i + 1}_`;
    return { [`${p}name`]: w.name ?? "STURMBÖEN", [`${p}type`]: w.type ?? 52, [`${p}level`]: w.level ?? 2, [`${p}headline`]: `Amtliche WARNUNG vor ${w.name ?? "STURMBÖEN"}`, [`${p}description`]: w.text ?? "Es treten Sturmböen auf.", [`${p}instruction`]: w.advice ?? null, [`${p}start`]: iso(w.start ?? -1), [`${p}end`]: iso(w.end ?? 2) };
  })), ...more,
});
const make = (states: Record<string, [string, Attr]>, platforms: Record<string, [string, string?]> = {}): HomeAssistant =>
  ({
    states: Object.fromEntries(Object.entries(states).map(([id, [state, attributes]]) => [id, { entity_id: id, state, attributes, last_changed: iso(-1), last_updated: iso(-1) }])),
    entities: Object.fromEntries(Object.entries(platforms).map(([id, [platform, device_id]]) => [id, { entity_id: id, platform, device_id }])),
  }) as unknown as HomeAssistant;
const DWD = { "sensor.a_now": ["dwd_weather_warnings", "d1"], "sensor.a_next": ["dwd_weather_warnings", "d1"] } as Record<string, [string, string]>;
const both = (now: W[], next: W[] = [], more: Attr = {}): HomeAssistant =>
  make({ "sensor.a_now": [String(Math.max(0, ...now.map((w) => w.level ?? 2))), dwd(now, more)], "sensor.a_next": [String(Math.max(0, ...next.map((w) => w.level ?? 2))), dwd(next, more)] }, DWD);
const MA = { language: "de-DE", event: "Orangene Gewitterwarnung", headline: "Gewitter", description: "Es blitzt.", awareness_level: "3; orange; Severe", awareness_type: "3; Thunderstorm", onset: iso(-1), expires: iso(3), severity: "Severe", friendly_name: "Musterstadt" };

describe("Deutscher Wetterdienst", () => {
  it("reads both sensors, named by either one, and the times decide", () => {
    const hass = both([{ name: "SCHWERES GEWITTER", level: 3, start: 1 }], [{ name: "HITZE", level: 1, start: -2, end: 9 }]);
    const r = readAlerts(hass, { entities: ["sensor.a_next"] }, NOW);
    expect(r.alerts.map((w) => [w.kind, w.level])).toEqual([["thunder", 3], ["heat", 1]]);
    expect(alertLoud(r.alerts[0], NOW)).toBe(false);
    expect(alertLoud(r.alerts[0], NOW + 1.5 * H)).toBe(true);
    expect(r.feeds).toHaveLength(1);
    expect(r.feeds[0]).toMatchObject({ source: "DWD", state: "ok", area: "Kreis Musterstadt" });
  });
  it("drops what has ended and what is a test", () => {
    expect(readAlerts(both([{ end: -0.1 }, { name: "TEST-WARNUNG" }]), {}, NOW).alerts).toEqual([]);
  });
  it("joins two of the same back to back", () => {
    const r = readAlerts(both([{ end: 2, text: "Erst" }], [{ start: 2.2, end: 6, text: "Dann" }]), {}, NOW);
    expect(r.alerts).toHaveLength(1);
    expect(r.alerts[0].end).toBe(NOW + 6 * H);
    expect(r.alerts[0].parts?.map((p) => p.text)).toEqual(["Erst", "Dann"]);
    expect(readAlerts(both([{ end: 2 }], [{ start: 3, end: 6 }]), {}, NOW).alerts).toHaveLength(2);
  });
  it("still tells of a warning it cannot read", () => {
    const hass = make({ "sensor.a_now": ["3", {}], "sensor.a_next": ["0", dwd([])] }, DWD);
    expect(readAlerts(hass, {}, NOW).alerts[0]).toMatchObject({ level: 3, unreadable: true });
    expect(canHide(readAlerts(hass, {}, NOW).alerts[0])).toBe(false);
  });
});

describe("Switzerland", () => {
  const wind = { event: "Wind", level: "orange", type: "wind", headline: "Wind warning", onset: iso(1), expires: iso(9), areas: ["Zürich"], upcoming: true, web: "https://example.org", description: "Gusts.", instruction: "Stay in." };
  const water = { identifier: "x1", title: "Drinking water contaminated", event: "Drinking water contamination", severity: "severe", published: iso(-1), areas: ["Zürich", "Uster"], link: "https://example.org", description: "Germs.", instructions: ["Boil tap water.", "Inform your neighbors."] };
  const swiss = (level: string, warnings: unknown[], on: boolean): HomeAssistant => {
    const hass = make(
      { "sensor.w": [level, { warnings }], "sensor.p": [level, { warnings }], "sensor.temp": ["8", {}], "binary_sensor.h": [on ? "on" : "off", on ? { alert_count: 1, alerts: [water] } : { alert_count: 0 }] },
      { "sensor.w": ["swiss_meteo"], "sensor.p": ["swiss_meteo"], "sensor.temp": ["swiss_meteo"], "binary_sensor.h": ["swiss_public_alerts"] },
    );
    const key = (id: string, translation_key: string) => Object.assign(hass.entities![id] as object, { translation_key });
    key("sensor.w", "warning_level"); key("sensor.p", "warning_level"); key("sensor.temp", "temperature"); key("binary_sensor.h", "home_affected");
    return hass;
  };
  it("finds the entity that lists the warnings, and none of the others", () => {
    expect(alertSources(swiss("none", [], false), {}).flatMap((g) => g.ids)).toEqual(["sensor.w", "sensor.p", "binary_sensor.h"]);
  });
  it("reads both, and one warning for two places once", () => {
    const { alerts } = readAlerts(swiss("none", [wind], true), {}, NOW);
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toMatchObject({ source: "Alertswiss", level: 3, of: 3, kind: "other", event: "Drinking water contamination", area: "Zürich, Uster", advice: "Boil tap water.\nInform your neighbors.", start: NOW - H });
    expect(alerts[1]).toMatchObject({ source: "MeteoSwiss", level: 2, of: 3, kind: "wind", start: NOW + H, end: NOW + 9 * H });
    expect(alerts[1].parts).toBeUndefined();
  });
  it("takes no list from Alertswiss for no alert, not for no answer", () => {
    const r = readAlerts(swiss("none", [], false), {}, NOW);
    expect(r.alerts).toEqual([]);
    expect(r.feeds.map((f) => f.state)).toEqual(["ok", "ok", "ok"]);
  });
  it("understands the kinds of the integration", () => expect(["high temperature", "snow ice", "forest fire"].map((x) => alertKind(x))).toEqual(["heat", "ice", "fire"]));
});

describe("a source that does not answer", () => {
  const gone = make({ "sensor.a_now": ["unavailable", {}], "sensor.a_next": ["unavailable", {}] }, DWD);
  it("is never the same as no warning, and keeps what was known", () => {
    const memory = newAlertMemory();
    readAlerts(both([{ end: 4 }]), {}, NOW, memory);
    const r = readAlerts(gone, {}, NOW, memory);
    expect(r.alerts).toHaveLength(1);
    expect(r.feeds[0].state).toBe("lost");
    expect(feedGone(r.feeds[0], NOW)).toBe(true);
    expect(readAlerts(gone, {}, NOW + 5 * H, memory).alerts).toEqual([]);
  });
  it("gets two minutes before a word is said", () => {
    const missing = make({}, {});
    const memory = newAlertMemory();
    const r = readAlerts(missing, { entities: ["sensor.x"] }, NOW, memory);
    expect(r.feeds[0].state).toBe("lost");
    expect(feedGone(r.feeds[0], NOW)).toBe(false);
    expect(nextAlertChange(r, {}, NOW)).toBe(NOW + 120_000);
    expect(feedGone(readAlerts(missing, { entities: ["sensor.x"] }, NOW + 121_000, memory).feeds[0], NOW + 121_000)).toBe(true);
  });
  it("is old once it has not been read for an hour", () => {
    const hass = both([], [], { last_update: iso(-1.5) });
    expect(readAlerts(hass, {}, NOW).feeds[0].state).toBe("stale");
    expect(readAlerts(hass, { stale_after: 120 }, NOW).feeds[0].state).toBe("ok");
  });
  it("counts one of the two sensors out as lost", () => {
    const hass = make({ "sensor.a_now": ["2", dwd([{}])], "sensor.a_next": ["unavailable", {}] }, DWD);
    const r = readAlerts(hass, {}, NOW);
    expect([r.feeds[0].state, r.alerts.length]).toEqual(["lost", 1]);
  });
});

describe("MeteoAlarm and lists", () => {
  const hass = (state: string, a: Attr): HomeAssistant => make({ "binary_sensor.m": [state, a] }, { "binary_sensor.m": ["meteoalarm"] });
  it("has three steps, yellow to red", () => {
    const l = (words: string): number | undefined => readAlerts(hass("on", { ...MA, awareness_level: words }), {}, NOW).alerts[0]?.level;
    expect([l("2; yellow; Moderate"), l("3; orange; Severe"), l("4; red; Extreme"), l("1; green; Minor")]).toEqual([1, 2, 3, undefined]);
    expect(readAlerts(hass("on", MA), {}, NOW).alerts[0]).toMatchObject({ of: 3, kind: "thunder", lang: "de-DE", area: "Musterstadt" });
  });
  it("is calm when off, and lost when unavailable", () => {
    expect(readAlerts(hass("off", {}), {}, NOW)).toMatchObject({ alerts: [], feeds: [{ state: "ok" }] });
    expect(readAlerts(hass("unavailable", {}), {}, NOW).feeds[0].state).toBe("lost");
  });
  it("is joined with the same warning from the DWD", () => {
    const h = both([{ name: "GEWITTER", level: 1, start: -1, end: 2, text: "Lang und breit erklärt, was kommt." }]);
    h.states["binary_sensor.m"] = { entity_id: "binary_sensor.m", state: "on", attributes: MA } as never;
    (h.entities as Record<string, unknown>)["binary_sensor.m"] = { entity_id: "binary_sensor.m", platform: "meteoalarm" };
    const r = readAlerts(h, {}, NOW);
    expect(r.alerts).toHaveLength(1);
    expect(r.alerts[0]).toMatchObject({ level: 2, of: 3, source: "DWD, MeteoAlarm" });
    expect(r.alerts[0].text).toMatch(/^Lang/);
  });
  it("takes a list in its own form, and only https links", () => {
    const h = make({ "sensor.t": ["1", { alerts: [{ event: "Flood", level: 9, of: 4, start: iso(1), url: "javascript:x" }, null, "x", { kind: "snow", url: "https://a.example/b" }] }] });
    const r = readAlerts(h, { entities: ["sensor.t"] }, NOW);
    expect(r.alerts.map((w) => [w.kind, w.level, w.url])).toEqual([["flood", 4, undefined], ["snow", 1, "https://a.example/b"]]);
  });
  it("finds supported integrations only, never by name", () => {
    const h = make({ "sensor.warnung": ["1", {}] }, { "sensor.warnung": ["template"], ...DWD });
    expect(alertSources(h, {}).map((g) => g.ids)).toEqual([["sensor.a_now", "sensor.a_next"]]);
  });
});

describe("which ones", () => {
  it("counts what is below the chosen level", () => {
    const r = readAlerts(both([{ level: 1 }, { name: "FROST", level: 3 }, { name: "NEBEL", level: 2 }]), { min_level: 2, kinds_exclude: ["fog"] }, NOW);
    expect(r.alerts.map((w) => w.kind)).toEqual(["frost"]);
    expect(r.below).toBe(2);
  });
  it("tells the kind from the words", () => {
    const t: [string, string][] = [["SCHWERES GEWITTER mit ORKANBÖEN", "thunder"], ["ORKANBÖEN", "storm"], ["WINDBÖEN", "wind"], ["ERGIEBIGER DAUERREGEN", "rain"], ["GLÄTTE", "ice"], ["LEICHTER SCHNEEFALL", "snow"], ["STARKE HITZE", "heat"], ["NEBEL", "fog"], ["1; Wind", "wind"], ["12; Flooding", "flood"], ["6; low-temperature", "frost"], ["8; forest-fire", "fire"], ["2; snow-ice", "ice"], ["Etwas", "other"]];
    for (const [w, k] of t) expect([w, alertKind(w)]).toEqual([w, k]);
  });
});

describe("hiding", () => {
  const w: WeatherAlert = { key: "a", source: "DWD", entity: "sensor.a", kind: "wind", level: 2, of: 4, start: NOW, end: NOW + 4 * H };
  it("lasts until the warning changes, and never covers level 3", () => {
    const h = hideAlert({}, w, NOW);
    expect(isHidden(h, { ...w, end: w.end! + 20 * 60_000 })).toBe(true);
    expect(isHidden(h, { ...w, end: w.end! + 40 * 60_000 })).toBe(false);
    expect(isHidden(h, { ...w, level: 3 })).toBe(false);
    expect(isHidden({ "sensor.a||wind": [{ level: 3, start: NOW, end: w.end }] }, { ...w, level: 3 })).toBe(false);
    expect(showAlert(h, w)).toEqual({});
    expect(pruneHiddenAlerts(h, NOW + 5 * H)).toEqual({});
  });
});

describe("words and cells", () => {
  const w = (start: number | undefined, end: number | undefined): WeatherAlert => ({ key: "a", source: "x", entity: "s", kind: "wind", level: 2, of: 4, start: start === undefined ? undefined : NOW + start * H, end: end === undefined ? undefined : NOW + end * H });
  it("says how long, in one unit", () => {
    expect(alertLeft(w(-1, 1 + 40 / 60), NOW, "de")).toBe("noch 1:40 Std.");
    expect(alertLeft(w(-1, 0.5), NOW, "de")).toMatch(/^noch 30\sMin\.$/);
    expect(alertLeft(w(4 + 40 / 60, 9), NOW, "de")).toBe("in 4:40 Std.");
    expect(alertLeft(w(-1, 72), NOW, "de")).toMatch(/^noch 3\sTage$/);
    expect(alertLeft(w(-1, undefined), NOW, "de")).toBe("Ende offen");
    expect(alertPeriod(w(-1, 1 + 40 / 60), NOW, "de")).toBe("bis 19:00");
    expect(alertPeriod(w(4 + 40 / 60, 6), NOW, "de")).toBe("22:00 bis 23:20");
  });
  it("splits advice, or leaves it whole", () => {
    expect(splitAdvice("Hinweis auf: umherfliegende leichte Gegenstände. \nHandlungsempfehlungen: \nlose Gegenstände sichern; z.B. Zelte und Abdeckungen befestigen")).toEqual({ danger: ["Umherfliegende leichte Gegenstände"], todo: ["Lose Gegenstände sichern", "Z.B. Zelte und Abdeckungen befestigen"] });
    expect(splitAdvice("Bleiben Sie im Haus; warten Sie.")).toEqual({ todo: [], danger: [], rest: "Bleiben Sie im Haus; warten Sie." });
  });
  it("writes capitals as one would", () => {
    expect(["SCHWERE STURMBÖEN", "GEWITTER MIT WINDBÖEN", "Sturm", "ERGIEBIGER DAUERREGEN"].map(calmCase)).toEqual(["Schwere Sturmböen", "Gewitter mit Windböen", "Sturm", "Ergiebiger Dauerregen"]);
  });
  it("draws at most 24 cells and one is now", () => {
    for (const [a, b] of [[-1, 1.7], [4, 16], [-30, 70], [-0.2, 0.1], [-2, undefined]] as [number, number | undefined][]) {
      const c = alertCells(w(a, b), NOW);
      const cells = c.days.flatMap((d) => d.cells);
      expect(cells.length).toBeLessThanOrEqual(24);
      expect(cells.filter((x) => x.now)).toHaveLength(1);
      expect(cells.some((x) => x.on)).toBe(true);
    }
  });
});

describe("the message", () => {
  it("listens to both sensors of a pair", () => {
    const p = alertNotifyParts(both([]), { entities: ["sensor.a_now"] }, 3)!;
    expect(p.triggers[0].entity_id).toEqual(["sensor.a_now", "sensor.a_next"]);
    expect(p.variables.beside).toEqual({ "sensor.a_now": ["sensor.a_next"], "sensor.a_next": ["sensor.a_now"] });
    expect(alertNotifyParts(make({}), {}, 3)).toBeUndefined();
  });
});
