// The series of a stacked energy card: what is configured, which unit they can
// be added up in, and what each one reads right now.

import type { EnergySeriesConfig, HassEntity, HomeAssistant, M3EnergyCardConfig } from "../types";
import { convertVolume, isEnergyUnit, isVolumeUnit, toBase } from "./energy-flow-units";

/** The configured series, bottom first. Empty for a card with a single entity, and for solar mode. */
export function energySeries(config: M3EnergyCardConfig | undefined): EnergySeriesConfig[] {
  if (!config || config.mode === "solar" || !Array.isArray(config.entities)) return [];
  return config.entities
    .map((e) => (typeof e === "string" ? { entity: e } : e))
    .filter((e) => !!e?.entity);
}

export interface StackUnit {
  /** The unit the sums are in; "" where no sensor reports one. */
  unit: string;
  /** Set for volumes: the unit every series is converted to. */
  volume?: string;
  /** The units found, when they cannot be added up. */
  conflict?: string[];
}

/** Energy adds up in kWh, volume in the first series' unit, anything else only when identical. */
export function stackUnit(hass: HomeAssistant, series: readonly EnergySeriesConfig[]): StackUnit {
  let volume: string | undefined;
  const units = new Set<string>();
  for (const { entity } of series) {
    const state = hass.states[entity];
    if (!state) continue;
    const own = state.attributes.unit_of_measurement as string | undefined;
    // An unavailable sensor may have dropped its unit; that is no conflict.
    if (!own && (state.state === "unavailable" || state.state === "unknown")) continue;
    if (isEnergyUnit(own)) units.add("kWh");
    else if (isVolumeUnit(own)) units.add((volume ??= own!));
    else units.add(own ?? "");
  }
  const [unit = "kWh", ...others] = units;
  return others.length ? { unit, conflict: [unit, ...others].map((u) => u || "–") } : { unit, volume };
}

/** A sensor's state in the stack's unit; undefined where there is nothing to read. */
export function liveSeriesValue(state: HassEntity | undefined, volume?: string): number | undefined {
  if (!state) return undefined;
  const raw = parseFloat(state.state);
  if (isNaN(raw)) return undefined;
  const own = state.attributes.unit_of_measurement as string | undefined;
  return convertVolume(toBase(raw, own, "energy"), own, volume);
}
