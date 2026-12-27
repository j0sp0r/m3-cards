// "Do not mow until …" and the winter break, for a mower that cannot do
// either by itself. A card must not be what keeps blades still, so its editor
// writes an automation: it switches the mower's plan off and sends it home,
// and switches the plan on again when the time is up, also when Home
// Assistant was down at that moment or the mower out of reach.

import type { HomeAssistant } from "../types";
import { domainOf } from "./irrigation-automation";
import { MOWER_DOMAINS, planReversed } from "./mower";

type Body = Record<string, unknown>;

export const mowerAutomationId = (mower: string): string => `m3_mower_${mower.replace(".", "_")}`;

/** Only plain ids get into an automation, where everything is a template. */
const isId = (id: unknown, domains: string[]): id is string => typeof id === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(id) && domains.includes(domainOf(id));

export interface MowerHold {
  mower?: string;
  plan?: string;
  until?: string;
  winter?: string;
}

/** "Nothing is owed": whoever switched the plan off by hand keeps it off. */
const NEVER = "1970-01-01 00:00:00";

export function mowerHoldAutomation(hass: HomeAssistant | undefined, h: MowerHold, words: { alias: string; description: string }): Body | undefined {
  const { mower, plan, until, winter } = h;
  if (!isId(mower, MOWER_DOMAINS) || !isId(plan, ["switch", "input_boolean"]) || !isId(until, ["input_datetime"])) return undefined;
  const cold = isId(winter, ["input_boolean"]) ? winter : undefined;
  const reversed = planReversed(hass, plan);
  const when = (value_template: string): Body => ({ condition: "template", value_template });
  const wait = "{{ is_state(winter, 'on') or as_timestamp(states(until), 0) > as_timestamp(now()) }}";
  const set = (datetime: string): Body => ({ action: "input_datetime.set_datetime", target: { entity_id: until }, data: { datetime } });
  // Asked again and again: a mower without radio must not keep its plan unnoticed.
  const turn = (on: boolean): Body => {
    const state = on !== reversed ? "on" : "off";
    return {
      repeat: {
        while: [when(`{{ repeat.index <= 20 and states(plan) != '${state}' }}`)],
        sequence: [
          { action: `homeassistant.turn_${state}`, target: { entity_id: plan }, continue_on_error: true },
          { wait_template: `{{ is_state(plan, '${state}') }}`, timeout: "00:00:30" },
        ],
      },
    };
  };
  return {
    alias: words.alias,
    description: words.description,
    mode: "restart",
    variables: { plan, until, winter: cold ?? "" },
    triggers: [
      { trigger: "state", entity_id: until, id: "set" },
      { trigger: "time", at: until, id: "end" },
      ...(cold
        ? [
            { trigger: "state", entity_id: cold, to: "on", id: "winter" },
            { trigger: "state", entity_id: cold, from: "on", to: "off", id: "spring" },
          ]
        : []),
      { trigger: "state", entity_id: plan, from: ["unavailable", "unknown"], id: "back" },
      { trigger: "homeassistant", event: "start", id: "start" },
    ],
    conditions: [],
    actions: [
      // Winter is over: from here on the plan is owed, even if the mower does not answer yet.
      ...(cold
        ? [
            {
              if: [{ condition: "trigger", id: "spring" }, when("{{ as_timestamp(states(until), 0) <= as_timestamp(now()) }}")],
              then: [set("{{ now().strftime('%Y-%m-%d %H:%M:%S') }}")],
            },
          ]
        : []),
      {
        choose: [
          {
            conditions: [when(wait)],
            sequence: [
              {
                if: [{ condition: "trigger", id: cold ? ["set", "winter"] : ["set"] }, when(`{{ states('${mower}') not in ['docked', 'returning', 'error', 'rain_delayed', 'unavailable'] }}`)],
                then: [{ action: domainOf(mower) === "vacuum" ? "vacuum.return_to_base" : "lawn_mower.dock", target: { entity_id: mower }, continue_on_error: true }],
              },
              turn(false),
            ],
          },
          {
            conditions: [when("{{ as_timestamp(states(until), 0) > 86400 }}")],
            sequence: [turn(true), { if: [{ condition: "state", entity_id: plan, state: reversed ? "off" : "on" }], then: [set(NEVER)] }],
          },
        ],
      },
    ],
  };
}
