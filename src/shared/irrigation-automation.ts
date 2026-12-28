// What closes the water: the automations behind m3-irrigation-card.
//
// The card never opens a valve. It starts a timer in Home Assistant, and an
// automation for each zone, its guard, keeps the valve open for as long as that
// timer runs and closed otherwise. So water stops on time without a dashboard,
// after a restart, and when a valve was opened by hand. The card's editor
// writes them; afterwards they are ordinary automations.

import type { HassEntity, HomeAssistant } from "../types";

export interface IrrigationZone {
  /** The valve: a `valve` or a `switch`. */
  entity: string;
  name?: string;
  icon?: string;
  /** How long it waters. @default 10 */
  minutes?: number;
  /** The plan multiplies the time by its state: 0.5 is half, 0 leaves the zone out (#238). In "%", 100 is the usual time. */
  factor_entity?: string;
  /** The timer helper its guard watches; the editor makes it. */
  timer?: string;
  moisture_entity?: string;
  battery_entity?: string;
  /** A `number` of the device that closes the valve by itself after so long. */
  device_limit_entity?: string;
}

export interface IrrigationPlan {
  zones: IrrigationZone[];
  max_minutes?: number;
  parallel?: boolean;
  plan_entity?: string;
  pause_entity?: string;
  winter_entity?: string;
  rain_sensor?: string;
  rain_entity?: string;
  rain_skip?: number;
}

export const ZONE_DOMAINS = ["valve", "switch", "input_boolean"];
export const FACTOR_DOMAINS = ["sensor", "input_number", "number"];
export const DEFAULT_ZONE_MINUTES = 10;
export const DEFAULT_MAX_MINUTES = 60;
/** The one script that starts a run; it is told everything, so all cards share it. */
export const RUN_SCRIPT = "m3_irrigation";

type Body = Record<string, unknown>;
type States = Record<string, HassEntity>;

export const domainOf = (id: string | undefined): string => (id ?? "").split(".")[0];
export const minutesOf = (z: IrrigationZone, max = DEFAULT_MAX_MINUTES): number => Math.min(max, Math.max(1, Math.round(Number(z.minutes)) || DEFAULT_ZONE_MINUTES));
export const maxMinutes = (c: { max_minutes?: number }): number => Math.max(1, Math.round(Number(c.max_minutes)) || DEFAULT_MAX_MINUTES);

const isId = (id: unknown, domains?: string[]): id is string => typeof id === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(id) && (!domains || domains.includes(domainOf(id)));

/**
 * Only what can be a valve, each once: a pasted card must not be able to switch
 * a lock, and whatever ends up in an automation is a template to Home
 * Assistant, so only plain entity ids pass.
 */
export const usableZones = (zones: unknown): IrrigationZone[] =>
  (Array.isArray(zones) ? (zones as IrrigationZone[]) : [])
    .filter((z, i, all) => isId(z?.entity, ZONE_DOMAINS) && all.findIndex((o) => o?.entity === z.entity) === i)
    .map((z) => ({ ...z, timer: isId(z.timer, ["timer"]) ? z.timer : undefined, device_limit_entity: isId(z.device_limit_entity, ["number", "input_number"]) ? z.device_limit_entity : undefined, factor_entity: isId(z.factor_entity, FACTOR_DOMAINS) ? z.factor_entity : undefined }));

/** What the plan gives a zone now, in whole minutes; 0: it is left out. `planZones` does the same in Home Assistant. */
export function planMinutes(states: States | undefined, z: IrrigationZone, max = DEFAULT_MAX_MINUTES): number {
  const base = minutesOf(z, max);
  const st = states?.[z.factor_entity ?? ""];
  const n = st && String(st.state).trim() !== "" ? Number(st.state) : NaN;
  // No answer is no reason to leave a garden dry.
  if (!Number.isFinite(n)) return base;
  const factor = st!.attributes?.unit_of_measurement === "%" ? n / 100 : n;
  return Math.min(max, Math.max(0, Math.floor(base * factor + 0.5)));
}

/** The zones with their time by the factor as it is when the plan begins. */
const planZones = (zones: IrrigationZone[], max: number): string => {
  const list = zones.filter((z) => z.timer).map((z) => ({ valve: z.entity, timer: z.timer, minutes: minutesOf(z, max), factor: z.factor_entity ?? "" }));
  return [
    "{% set ns = namespace(l=[]) %}",
    `{% for z in ${JSON.stringify(list)} %}`,
    "{% set n = states(z.factor) if z.factor else 1 %}",
    "{% set f = (n | float(1)) / (100 if z.factor and state_attr(z.factor, 'unit_of_measurement') == '%' else 1) if is_number(n) else 1 %}",
    `{% set m = [${max}, (z.minutes * f + 0.5) | int] | min %}`,
    "{% if m >= 1 %}{% set ns.l = ns.l + [{'valve': z.valve, 'timer': z.timer, 'duration': '%02d:%02d:00' | format(m // 60, m % 60)}] %}{% endif %}",
    "{% endfor %}{{ ns.l }}",
  ].join("");
};

/** From the valve's own id, never from the card: the card cannot name an automation. */
export const guardId = (valve: string): string => `m3_irrigation_${valve.replace(".", "_")}`;
export const planId = (plan: string): string => `m3_irrigation_plan_${plan.replace(".", "_")}`;

/** "HH:MM:SS", which goes past a day. */
export function toDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** The automation with this id, unless it is only left over in the registry. */
export function automationById(states: States | undefined, id: string): HassEntity | undefined {
  const st = Object.values(states ?? {}).find((s) => s.entity_id.startsWith("automation.") && s.attributes?.id === id);
  return st && st.state !== "unavailable" && st.state !== "unknown" ? st : undefined;
}

export const openCall = (valve: string): Body => ({ action: domainOf(valve) === "valve" ? "valve.open_valve" : "homeassistant.turn_on", target: { entity_id: valve }, continue_on_error: true });
export const closeCall = (valve: string): Body => ({ action: domainOf(valve) === "valve" ? "valve.close_valve" : "homeassistant.turn_off", target: { entity_id: valve }, continue_on_error: true });

/** A device's own limit, in its own unit: a little more than a run can last. */
function deviceLimit(hass: HomeAssistant | undefined, id: string, max: number): number {
  const a = hass?.states[id]?.attributes ?? {};
  const unit = String(a.unit_of_measurement ?? "min").toLowerCase();
  const minutes = max + 2;
  const value = /^s/.test(unit) ? minutes * 60 : /^h/.test(unit) ? Math.ceil(minutes / 6) / 10 : minutes;
  const top = Number(a.max);
  return Number.isFinite(top) ? Math.min(top, value) : value;
}

/** Closed for sure; "unavailable" is not. */
const SHUT = "states(valve) in ['off', 'closed']";
const FLOWS = "states(valve) in ['on', 'open', 'opening', 'closing']";

export function guardAutomation(hass: HomeAssistant | undefined, plan: IrrigationPlan, zone: IrrigationZone, words: { alias: string; description: string }): Body {
  const valve = zone.entity;
  const clock = zone.timer ?? "";
  const max = maxMinutes(plan);
  const is = (entity_id: string, state: string | string[]): Body => ({ condition: "state", entity_id, state });
  const when = (value_template: string): Body => ({ condition: "template", value_template });
  return {
    alias: words.alias,
    description: words.description,
    mode: "restart",
    variables: { valve, clock, limit: toDuration(max * 60), queue: usableZones(plan.zones).map((z) => z.timer).filter(Boolean) },
    triggers: [
      // A waiting zone's timer is started and paused at once; this second keeps
      // its valve from opening for a moment.
      { trigger: "state", entity_id: clock, to: "active", for: "00:00:01", id: "clock" },
      { trigger: "state", entity_id: clock, from: "active", id: "clock" },
      { trigger: "state", entity_id: valve, from: ["off", "closed", "opening"], to: ["on", "open"], id: "hand" },
      { trigger: "state", entity_id: valve, from: ["on", "open", "closing"], to: ["off", "closed"], for: "00:00:05", id: "shut" },
      { trigger: "state", entity_id: valve, from: ["unavailable", "unknown"], id: "back" },
      { trigger: "homeassistant", event: "start", id: "start" },
    ],
    conditions: [],
    actions: [
      {
        choose: [
          // Closed at the valve: this zone is done.
          { conditions: [{ condition: "trigger", id: "shut" }, is(clock, "active")], sequence: [{ action: "timer.finish", target: { entity_id: clock } }, { stop: "" }] },
          {
            // Opened by hand. Right after a run it is a late report of the run
            // itself, and is closed instead.
            conditions: [{ condition: "trigger", id: "hand" }, is(clock, "idle"), when("{{ now() - states[clock].last_changed > timedelta(seconds=60) }}")],
            sequence: [{ action: "timer.start", target: { entity_id: clock }, data: { duration: "{{ limit }}" } }],
          },
        ],
      },
      {
        if: [is(clock, "active")],
        then: [
          {
            if: [when(`{{ not (states(valve) in ['on', 'open']) }}`)],
            then: [
              ...(zone.device_limit_entity
                ? [{ action: `${domainOf(zone.device_limit_entity)}.set_value`, target: { entity_id: zone.device_limit_entity }, data: { value: deviceLimit(hass, zone.device_limit_entity, max) }, continue_on_error: true }]
                : []),
              openCall(valve),
            ],
          },
        ],
        else: [
          {
            repeat: {
              while: [when(`{{ repeat.index <= 20 and not (${SHUT}) }}`)],
              sequence: [closeCall(valve), { wait_template: `{{ ${SHUT} }}`, timeout: "00:00:05" }],
            },
          },
          {
            if: [when("{{ queue | select('is_state', 'active') | list | count == 0 }}")],
            then: [
              {
                choose: [
                  {
                    // The next one, in the order they were put in line.
                    conditions: [
                      { condition: "trigger", id: "clock" },
                      when(`{{ state_attr(clock, 'last_transition') == 'finished' and ${SHUT} and queue | select('is_state', 'paused') | list | count > 0 }}`),
                    ],
                    sequence: [
                      {
                        action: "timer.start",
                        target: { entity_id: "{{ (expand(queue) | selectattr('state', 'eq', 'paused') | sort(attribute='last_changed') | first).entity_id }}" },
                      },
                    ],
                  },
                  {
                    // Ended while Home Assistant was down, or this valve does
                    // not close: nothing else is opened.
                    conditions: [when(`{{ trigger.id == 'start' or (trigger.id == 'clock' and state_attr(clock, 'last_transition') == 'finished' and not (${SHUT})) }}`)],
                    sequence: [{ action: "timer.cancel", target: { entity_id: "{{ queue }}" } }],
                  },
                ],
              },
            ],
          },
          // Still open after that: goes on trying, once a minute.
          {
            repeat: {
              while: [when(`{{ repeat.index <= 720 and ${FLOWS} }}`)],
              sequence: [closeCall(valve), { wait_template: `{{ ${SHUT} }}`, timeout: "00:01:00" }],
            },
          },
        ],
      },
    ],
  };
}

/** Starts a run: the first zone now, the others waiting as paused timers. */
export function runScript(words: { alias: string; description: string }): Body {
  return {
    alias: words.alias,
    description: words.description,
    mode: "queued",
    max: 10,
    fields: {
      zones: { name: "zones", description: "[{valve, timer, duration}]", required: true, selector: { object: {} } },
      queue: { name: "queue", description: "All timers of the card", selector: { object: {} } },
      parallel: { name: "parallel", description: "All at once", selector: { boolean: {} } },
    },
    sequence: [
      {
        variables: {
          // A valve out of reach would keep the others waiting, and a zone that
          // runs or waits already must not be started over.
          run: "{% set ns = namespace(l=[]) %}{% for z in zones %}{% if is_state(z.timer, 'idle') and states(z.valve) not in ['unavailable', 'unknown'] %}{% set ns.l = ns.l + [z] %}{% endif %}{% endfor %}{{ ns.l }}",
          wait: "{{ not (parallel | default(false)) }}",
          busy: "{{ queue | default([]) | select('is_state', 'active') | list | count > 0 }}",
        },
      },
      {
        repeat: {
          for_each: "{{ run }}",
          sequence: [
            { action: "timer.start", target: { entity_id: "{{ repeat.item.timer }}" }, data: { duration: "{{ repeat.item.duration }}" } },
            {
              if: [{ condition: "template", value_template: "{{ wait and (busy or not repeat.first) }}" }],
              then: [{ action: "timer.pause", target: { entity_id: "{{ repeat.item.timer }}" } }],
            },
          ],
        },
      },
    ],
  };
}

/** What the script is told. */
export function runData(plan: IrrigationPlan, zones: { zone: IrrigationZone; minutes: number }[]): Body {
  return {
    zones: zones.filter(({ zone }) => zone.timer).map(({ zone, minutes }) => ({ valve: zone.entity, timer: zone.timer, duration: toDuration(minutes * 60) })),
    queue: usableZones(plan.zones).map((z) => z.timer).filter(Boolean),
    parallel: plan.parallel === true,
  };
}

/** When the plan begins, all zones run, unless rain, the pause or winter say no. */
export function planAutomationOf(plan: IrrigationPlan, words: { alias: string; description: string }): Body {
  const entity = isId(plan.plan_entity) ? plan.plan_entity : "";
  const max = maxMinutes(plan);
  const zones = usableZones(plan.zones);
  const data = runData(plan, zones.map((zone) => ({ zone, minutes: minutesOf(zone, max) })));
  if (zones.some((z) => z.factor_entity)) data.zones = planZones(zones, max);
  const conditions: Body[] = [];
  if (isId(plan.winter_entity)) conditions.push({ condition: "state", entity_id: plan.winter_entity, state: "off" });
  if (isId(plan.pause_entity, ["input_boolean"])) conditions.push({ condition: "state", entity_id: plan.pause_entity, state: "off" });
  else if (isId(plan.pause_entity))
    conditions.push({ condition: "template", value_template: `{{ now().timestamp() >= state_attr('${plan.pause_entity}', 'timestamp') | float(0) }}` });
  if (isId(plan.rain_sensor)) conditions.push({ condition: "not", conditions: [{ condition: "state", entity_id: plan.rain_sensor, state: "on" }] });
  if (isId(plan.rain_entity)) conditions.push({ condition: "template", value_template: `{{ states('${plan.rain_entity}') | float(0) < ${rainSkip(plan)} }}` });
  return {
    alias: words.alias,
    description: words.description,
    mode: "single",
    triggers: [domainOf(entity) === "schedule" ? { trigger: "state", entity_id: entity, from: "off", to: "on" } : { trigger: "time", at: entity }],
    conditions,
    actions: [{ action: `script.${RUN_SCRIPT}`, data }],
  };
}

export const rainSkip = (plan: { rain_skip?: number }): number => {
  const n = Number(plan.rain_skip);
  return Number.isFinite(n) && n > 0 ? n : 5;
};

/** Whether two bodies do the same; their names do not matter. */
export function sameBody(a: Body | null | undefined, b: Body | null | undefined): boolean {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, canonical((v as Body)[k])]),
          )
        : v;
  const core = (x: Body | null | undefined): string => JSON.stringify(canonical(["mode", "variables", "triggers", "conditions", "actions", "sequence"].map((k) => x?.[k] ?? null)));
  return core(a) === core(b);
}
