// What a schedule does: the automation that carries a plan over to devices.
//
// A schedule helper only says "on" or "off" and holds a value for the block
// that is running. m3-schedule-card's editor writes the automation that acts
// on it, one per schedule. It is an ordinary automation afterwards: it runs
// without a dashboard, and can be changed, switched off or deleted in Home
// Assistant.

import type { HassEntity, HomeAssistant } from "../types";

/** A plan and what hangs on it. */
export interface SchedulePlan {
  /** A `schedule` helper. */
  entity: string;
  /** On its button, with several plans in one card. */
  name?: string;
  control_entities?: string[];
  /** For the times that carry no value of their own. */
  control_value?: number;
  /** Outside the times: a temperature, or switched off. */
  control_rest?: number | "off";
  /** While one of these is open, nothing changes. */
  control_windows?: string[];
}

/** What can be told to go on and off, or to a temperature. */
export const CONTROL_DOMAINS = ["climate", "switch", "light", "fan", "humidifier", "valve", "input_boolean"];

type States = Record<string, HassEntity>;
type Step = Record<string, unknown>;

const domain = (id: string): string => id.split(".")[0];
export const thermostatsOf = (plan: SchedulePlan | undefined): string[] => (plan?.control_entities ?? []).filter((id) => domain(id) === "climate");

/**
 * The automation's id comes from the schedule's own entity id, never from the
 * card's configuration: a pasted card must not be able to name somebody's
 * automation. Two cards for one plan share it.
 */
export const planAutomationId = (entity: string): string => `m3_schedule_plan_${entity.replace(/^schedule\./, "")}`;

export function planAutomationState(states: States | undefined, entity: string): HassEntity | undefined {
  const id = planAutomationId(entity);
  const st = Object.values(states ?? {}).find((s) => s.entity_id.startsWith("automation.") && s.attributes?.id === id);
  // Deleted, but still in the registry.
  return st && st.state !== "unavailable" && st.state !== "unknown" ? st : undefined;
}

const fahrenheit = (hass: HomeAssistant | undefined): boolean => /F/.test(hass?.config?.unit_system?.temperature ?? "");
export const defaultInside = (hass: HomeAssistant | undefined): number => (fahrenheit(hass) ? 70 : 21);
export const defaultRest = (hass: HomeAssistant | undefined): number => (fahrenheit(hass) ? 64 : 18);

/** How far a value goes and in which steps: for a temperature what every thermostat on the plan can do. */
export function valueRange(hass: HomeAssistant | undefined, plan: SchedulePlan | undefined, key: string, step?: number): { min: number; max: number; step: number } {
  if (key !== "temperature") return { min: -Infinity, max: Infinity, step: step || 1 };
  const all = thermostatsOf(plan).map((id) => hass?.states[id]?.attributes ?? {});
  const read = (name: string): number[] => all.map((a) => Number(a[name] ?? NaN)).filter(Number.isFinite);
  const f = fahrenheit(hass);
  const low = Math.max(...read("min_temp"));
  const high = Math.min(...read("max_temp"));
  return {
    min: Number.isFinite(low) ? low : f ? 41 : 5,
    max: Number.isFinite(high) ? high : f ? 95 : 35,
    step: step || Math.max(f ? 1 : 0.5, ...read("target_temp_step")),
  };
}

/** One step from `v`, onto the grid and within the range. */
export function stepValue(v: number, dir: number, { min, max, step }: { min: number; max: number; step: number }): number {
  const at = v / step;
  const to = dir > 0 ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1;
  return Number(Math.min(max, Math.max(min, to * step)).toFixed(4));
}

/** The mode a thermostat is switched on in: heating if it can. */
function heatMode(st: HassEntity | undefined): string {
  const modes = (st?.attributes?.hvac_modes as string[] | undefined) ?? [];
  return ["heat", "heat_cool", "auto"].find((m) => modes.includes(m)) ?? modes.find((m) => m !== "off") ?? "heat";
}

/** The automation's body as Home Assistant's config API takes it. */
export function planAutomation(hass: HomeAssistant | undefined, plan: SchedulePlan, valueKey: string, words: { alias: string; description: string }): Record<string, unknown> {
  const climates = thermostatsOf(plan);
  const valves = (plan.control_entities ?? []).filter((id) => domain(id) === "valve");
  const others = (plan.control_entities ?? []).filter((id) => !climates.includes(id) && !valves.includes(id));
  const windows = climates.length ? (plan.control_windows ?? []) : [];
  const rest = plan.control_rest ?? defaultRest(hass);
  // One device that does not answer must not keep the others from switching.
  const call = (action: string, entity_id: string | string[], data?: Step): Step => ({ action, target: { entity_id }, ...(data ? { data } : {}), continue_on_error: true });
  const unlessOff = (id: string, then: Step): Step => ({
    if: [{ condition: "not", conditions: [{ condition: "state", entity_id: id, state: "off" }] }],
    then: [then],
  });
  const wanted = { temperature: "{{ wanted }}" };
  const during: Step[] = climates.flatMap((id) =>
    rest === "off"
      ? [call("climate.set_hvac_mode", id, { hvac_mode: heatMode(hass?.states[id]) }), call("climate.set_temperature", id, wanted)]
      : [unlessOff(id, call("climate.set_temperature", id, wanted))],
  );
  const outside: Step[] = climates.map((id) =>
    rest === "off" ? call("climate.set_hvac_mode", id, { hvac_mode: "off" }) : unlessOff(id, call("climate.set_temperature", id, { temperature: rest })),
  );
  if (others.length) {
    during.push(call("homeassistant.turn_on", others));
    outside.push(call("homeassistant.turn_off", others));
  }
  if (valves.length) {
    during.push(call("valve.open_valve", valves));
    outside.push(call("valve.close_valve", valves));
  }
  return {
    alias: words.alias,
    description: words.description,
    mode: "restart",
    variables: {
      plan: plan.entity,
      value_key: valueKey,
      inside: plan.control_value ?? defaultInside(hass),
      wanted: "{{ state_attr(plan, value_key) | float(inside) }}",
    },
    triggers: [
      { trigger: "state", entity_id: plan.entity, id: "plan" },
      // A switch missed while Home Assistant was down is made up for.
      { trigger: "homeassistant", event: "start", id: "start" },
      ...(windows.length ? [{ trigger: "state", entity_id: windows, from: "on", to: "off", id: "window" }] : []),
    ],
    conditions: [
      { condition: "state", entity_id: plan.entity, state: ["on", "off"] },
      // Every edit of the plan changes `next_event` too. Only a switch or
      // another value counts, or an edit would undo what was set by hand.
      {
        condition: "template",
        value_template:
          "{{ trigger.id != 'plan' or trigger.from_state is none or trigger.from_state.state != trigger.to_state.state or trigger.from_state.attributes.get(value_key) != trigger.to_state.attributes.get(value_key) }}",
      },
      ...(windows.length ? [{ condition: "not", conditions: [{ condition: "state", entity_id: windows, match: "any", state: "on" }] }] : []),
    ],
    actions: [{ if: [{ condition: "state", entity_id: plan.entity, state: "on" }], then: during, else: outside }],
  };
}

const canonical = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical((v as Step)[k])]),
        )
      : v;

/** Whether two automations do the same; what they are called does not matter. */
export function sameAutomation(a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined): boolean {
  const core = (x: Record<string, unknown> | undefined): string =>
    JSON.stringify(canonical(["mode", "variables", "triggers", "conditions", "actions"].map((k) => x?.[k] ?? null)));
  return core(a) === core(b);
}
