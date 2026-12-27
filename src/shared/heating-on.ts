import type { HassEntity } from "../types";

/**
 * Whether an entity says that heat is being made right now.
 *
 * A thermostat's `hvac_action` is the truth where it has one: "heat" alone is
 * the mode it stays in all winter. Without one, a target above the reading is
 * the best guess. Anything else (a pump, a valve, a relay) heats while it is
 * on, open or above zero.
 */
export function heatingOn(st: HassEntity | undefined): boolean {
  const state = st?.state;
  if (!st || !state || state === "unavailable" || state === "unknown") return false;
  if (!st.entity_id.startsWith("climate.")) {
    if (["on", "open", "opening", "heat", "heating"].includes(state)) return true;
    return state.trim() !== "" && Number(state) > 0;
  }
  const { hvac_action: action, temperature: target, current_temperature: current } = st.attributes as Record<string, unknown>;
  if (typeof action === "string") return action === "heating" || action === "preheating";
  return (state === "heat" || state === "auto" || state === "heat_cool") && typeof target === "number" && typeof current === "number" && target > current;
}
