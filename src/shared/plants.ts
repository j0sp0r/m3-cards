/**
 * The plant card's logic (#165): how thirsty a plant is, since when, and in
 * which order the list shows them.
 */

import type { HassEntity } from "../types";
import type { HistoryRow } from "./state-since";

export type PlantState = "ok" | "dry" | "overdue" | "wet" | "unknown";

/**
 * A plant's soil moisture in percent: a moisture sensor's state, or the
 * `moisture` attribute of a `plant.*` entity (the plant integration).
 */
export function moistureOf(st: HassEntity | undefined): number | undefined {
  if (!st) return undefined;
  const raw = st.entity_id.startsWith("plant.") ? st.attributes.moisture : st.state;
  const v = typeof raw === "number" ? raw : parseFloat(String(raw ?? ""));
  return Number.isFinite(v) ? v : undefined;
}

/**
 * When the moisture last went below `threshold` and stayed there, from the
 * recorder's rows (oldest first). Never above it in the window: the window's
 * start, as the earliest that is known. Rows without a number are skipped.
 */
export function drySince(rows: HistoryRow[], threshold: number, windowStart: number): number {
  let since: number | undefined;
  for (let i = rows.length - 1; i >= 0; i--) {
    const v = parseFloat(rows[i].s ?? "");
    if (!Number.isFinite(v)) continue;
    const at = (rows[i].lc ?? rows[i].lu ?? NaN) * 1000;
    if (v >= threshold) return since ?? (Number.isFinite(at) ? at : windowStart);
    if (Number.isFinite(at)) since = at;
  }
  // Dry for as long as there is history: since the first reading, which for
  // a sensor older than the window is the window's start.
  return since ?? windowStart;
}

export interface PlantStateInput {
  moisture?: number;
  threshold: number;
  /** Above this, too wet; only where one is set. */
  max?: number;
  /** When it went dry, where known. */
  drySince?: number;
  overdueAfterMs: number;
  now: number;
}

export function plantState(p: PlantStateInput): PlantState {
  if (p.moisture === undefined) return "unknown";
  if (p.moisture < p.threshold) {
    return p.drySince !== undefined && p.now - p.drySince >= p.overdueAfterMs ? "overdue" : "dry";
  }
  if (p.max !== undefined && p.moisture > p.max) return "wet";
  return "ok";
}

export type PlantSort = "thirst" | "name" | "area" | "moisture";

export interface SortablePlant {
  name: string;
  area?: string;
  moisture?: number;
  threshold: number;
  state: PlantState;
  drySince?: number;
}

const URGENCY: Record<PlantState, number> = { overdue: 0, dry: 1, wet: 2, ok: 3, unknown: 4 };

/**
 * `thirst`: overdue first (longest dry on top), then dry (furthest below its
 * minimum), too wet, fine (closest to its minimum first), unknown last.
 */
export function sortPlants<T extends SortablePlant>(plants: T[], mode: PlantSort, areaOrder?: (a?: string, b?: string) => number): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const margin = (p: T) => (p.moisture ?? Infinity) - p.threshold;
  const list = [...plants];
  if (mode === "name") return list.sort(byName);
  if (mode === "moisture") return list.sort((a, b) => (a.moisture ?? Infinity) - (b.moisture ?? Infinity) || byName(a, b));
  if (mode === "area") return list.sort((a, b) => (areaOrder ? areaOrder(a.area, b.area) : (a.area ?? "").localeCompare(b.area ?? "")) || byName(a, b));
  return list.sort((a, b) => {
    const u = URGENCY[a.state] - URGENCY[b.state];
    if (u) return u;
    if (a.state === "overdue") return (a.drySince ?? 0) - (b.drySince ?? 0) || byName(a, b);
    if (a.state === "wet") return margin(b) - margin(a) || byName(a, b);
    return margin(a) - margin(b) || byName(a, b);
  });
}

/** Whether a valve or switch is running: open, opening or on. */
export function isWatering(st: HassEntity | undefined): boolean {
  return !!st && (st.state === "on" || st.state === "open" || st.state === "opening");
}

/** The service that starts or stops watering with this entity. */
export function waterService(entityId: string, start: boolean): { domain: string; service: string } {
  const domain = entityId.split(".", 1)[0];
  if (domain === "valve") return { domain, service: start ? "open_valve" : "close_valve" };
  if (domain === "script" || domain === "scene" || domain === "button") return { domain, service: domain === "button" ? "press" : "turn_on" };
  return { domain, service: start ? "turn_on" : "turn_off" };
}

/**
 * Minutes left of a watering run, where the device says so: a duration
 * attribute ("0:04:30") or an end time. Bare numbers are left alone — some
 * integrations count seconds, others minutes.
 */
export function wateringMinutesLeft(st: HassEntity | undefined, now: number): number | undefined {
  if (!st) return undefined;
  const a = st.attributes;
  for (const key of ["remaining_time", "remaining", "time_remaining"]) {
    const v = a[key];
    if (typeof v === "string" && /^\d+:\d{2}:\d{2}$/.test(v)) {
      const [h, m, s] = v.split(":").map(Number);
      return Math.ceil((h * 3600 + m * 60 + s) / 60);
    }
  }
  const end = Date.parse(String(a.end_time ?? a.finishes_at ?? ""));
  return Number.isFinite(end) && end > now ? Math.ceil((end - now) / 60000) : undefined;
}
