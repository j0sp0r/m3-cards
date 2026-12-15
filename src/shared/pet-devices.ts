// The pet card's devices: a feeder, a self-cleaning litter box, a fountain.
//
// Each brand's integration names its entities its own way — PetKit's
// `select.<feeder>_manual_feed`, Litter-Robot's `vacuum.<box>_litter_box` and
// `sensor.<box>_waste_drawer`, Petlibro's `button.<feeder>_manual_feed` — so
// the card does not keep a list per model. It takes the entities of the device
// picked in the editor and sorts them by what they are: a camera, a status, a
// problem that is on, a fill level in %, a count for today, a button to press.
// Anything it sorts wrongly can be left out or added by hand.
//
// This module is that sorting, without the DOM.

import type { PetDeviceConfig, PetDeviceKind } from "../types";

export interface StateLike {
  entity_id?: string;
  state: string;
  attributes: Record<string, unknown>;
}

/** The parts of Home Assistant's entity registry display entry the card reads. */
export interface RegistryEntry {
  device_id?: string;
  entity_category?: string | null;
  hidden?: boolean;
}

export type PetDeviceActionKind = "feed_select" | "feed_button" | "clean" | "button";

export interface PetDeviceAction {
  entity: string;
  kind: PetDeviceActionKind;
  /** `feed_select`: the portions to choose from. */
  options?: string[];
}

export interface PetDevicePlan {
  kind: PetDeviceKind;
  entities: string[];
  camera?: string;
  status?: string;
  /** Problems that are on right now: a binary sensor, or an error sensor off its "no error". */
  problems: string[];
  /** Fill levels in %: food, waste drawer, litter, water. */
  levels: string[];
  /** Counts and amounts: dispensed today, visits. */
  stats: string[];
  actions: PetDeviceAction[];
  battery?: string;
}

/** What an error sensor says while all is well. */
const NO_ERROR = new Set(["", "none", "no_error", "noerror", "ok", "normal", "0", "false", "off", "unknown", "unavailable"]);

const PROBLEM_WORDS = /(error|fault|full|lack|empty|jam|block|stuck|low|missing|abnormal|warn)/i;
const FEED_WORDS = /(feed|dispense|snack|portion|futter)/i;
const CLEAN_WORDS = /(clean|cycle|scoop|empty_drawer)/i;
/** Buttons that undo, maintain or restart rather than do something for the animal. */
const SKIP_BUTTON = /(cancel|reset|restart|reboot|identify|calibrat|ota|update|pair)/i;

function objectId(id: string): string {
  return id.slice(id.indexOf(".") + 1);
}

/** The kind, from the entities when the config does not say. */
export function guessKind(ids: string[]): PetDeviceKind {
  const has = (re: RegExp) => ids.some((id) => re.test(objectId(id)));
  if (ids.some((id) => id.startsWith("vacuum.")) || has(/(litter|waste|purobot|toilet|scoop|pura_?max)/i)) return "litter_box";
  if (has(/(feed|dispens|food|bowl)/i)) return "feeder";
  if (has(/(fountain|water|pump|filter)/i)) return "fountain";
  return "other";
}

/** The device's entities: those registered to it, plus `entities`, less `exclude` and hidden ones. */
export function deviceEntities(
  cfg: PetDeviceConfig,
  states: Record<string, StateLike | undefined>,
  registry: Record<string, RegistryEntry | undefined> | undefined,
): string[] {
  const out = new Set<string>();
  if (cfg.device && registry) {
    for (const [id, entry] of Object.entries(registry)) {
      if (entry?.device_id === cfg.device && !entry.hidden && states[id]) out.add(id);
    }
  }
  for (const id of cfg.entities ?? []) if (states[id]) out.add(id);
  for (const id of cfg.exclude ?? []) out.delete(id);
  return [...out].sort();
}

function numeric(state: string | undefined): boolean {
  return state !== undefined && state.trim() !== "" && Number.isFinite(Number(state));
}

export function planDevice(
  cfg: PetDeviceConfig,
  states: Record<string, StateLike | undefined>,
  registry: Record<string, RegistryEntry | undefined> | undefined,
): PetDevicePlan {
  const entities = deviceEntities(cfg, states, registry);
  const plan: PetDevicePlan = {
    kind: cfg.kind ?? guessKind(entities),
    entities,
    problems: [],
    levels: [],
    stats: [],
    actions: [],
  };
  const ranked: { id: string; rank: number }[] = [];
  for (const id of entities) {
    const st = states[id]!;
    const domain = id.slice(0, id.indexOf("."));
    const oid = objectId(id);
    const category = registry?.[id]?.entity_category ?? undefined;
    const dc = st.attributes.device_class as string | undefined;
    const unit = st.attributes.unit_of_measurement as string | undefined;

    if (domain === "camera" || domain === "image") {
      // A camera beats a still image; the first of each kind wins.
      if (!plan.camera || (domain === "camera" && plan.camera.startsWith("image."))) plan.camera = id;
      continue;
    }
    if (domain === "vacuum") {
      plan.status ??= id;
      plan.actions.push({ entity: id, kind: "clean" });
      continue;
    }
    if (domain === "binary_sensor") {
      // A problem only counts while it is on; anything else on/off says too little to show.
      if ((dc === "problem" || PROBLEM_WORDS.test(oid)) && st.state === "on") plan.problems.push(id);
      continue;
    }
    if (domain === "select" && FEED_WORDS.test(oid)) {
      const options = ((st.attributes.options as unknown[]) ?? []).filter(
        (o): o is string => typeof o === "string" && o.trim() !== "",
      );
      if (options.length) plan.actions.push({ entity: id, kind: "feed_select", options });
      continue;
    }
    if (domain === "button" || domain === "script") {
      if (SKIP_BUTTON.test(oid) || category === "config" || category === "diagnostic") continue;
      plan.actions.push({
        entity: id,
        kind: FEED_WORDS.test(oid) ? "feed_button" : CLEAN_WORDS.test(oid) ? "clean" : "button",
      });
      continue;
    }
    if (domain !== "sensor") continue;
    if (dc === "battery") {
      plan.battery ??= id;
      continue;
    }
    if (/(_error|_fault)$/.test(oid) || /error_?code|fault_?code/.test(oid)) {
      if (!NO_ERROR.has(st.state.trim().toLowerCase())) plan.problems.push(id);
      continue;
    }
    // Not diagnostic: PetKit files its status and today's counts there.
    if (category === "config") continue;
    if (
      !plan.status &&
      /(^|_)(status|state|work_?state)$/.test(oid) &&
      !/(battery|wifi|desiccant|filter|power)/.test(oid) &&
      !numeric(st.state)
    ) {
      plan.status = id;
      continue;
    }
    if (unit === "%" && dc !== "humidity" && dc !== "signal_strength" && !/(rssi|signal|wifi)/.test(oid)) {
      plan.levels.push(id);
      continue;
    }
    if (!numeric(st.state) || dc === "signal_strength" || /(rssi|signal|wifi|days_remaining)/.test(oid)) continue;
    // Today's counts and amounts first: what the animal did, not what was planned.
    const rank = /(times|used|visits|uses|count)/.test(oid)
      ? 0
      : /^.*_dispensed$/.test(oid) && !/(planned|manually)/.test(oid)
        ? 1
        : /(weight|duration)/.test(oid)
          ? 2
          : /(planned|manual)/.test(oid)
            ? 9
            : 5;
    ranked.push({ id, rank });
  }
  plan.stats = cfg.stats ?? ranked.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id)).slice(0, 2).map((r) => r.id);
  // The feeding first, then cleaning, then the rest.
  const order: Record<PetDeviceActionKind, number> = { feed_select: 0, feed_button: 1, clean: 2, button: 3 };
  plan.actions.sort((a, b) => order[a.kind] - order[b.kind]);
  return plan;
}

/** The task a device's main action ticks off by default: the feeding for a feeder, the litter for a litter box. */
export function defaultTickTask(kind: PetDeviceKind): string | undefined {
  return kind === "feeder" ? "feeding" : kind === "litter_box" ? "litter" : undefined;
}

/** A friendly name without the device's own name in front: "Food level", not "FRESH ELEMENT SOLO1 Food level". */
export function shortName(friendly: string | undefined, deviceName: string | undefined, fallback: string): string {
  const name = (friendly ?? "").trim();
  if (!name) return fallback;
  if (deviceName && name.toLowerCase().startsWith(deviceName.toLowerCase()) && name.length > deviceName.length) {
    return name.slice(deviceName.length).trim();
  }
  return name;
}
