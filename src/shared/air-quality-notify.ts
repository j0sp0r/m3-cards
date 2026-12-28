// The two automations behind the air quality card's messages: "air this room"
// after a quarter of an hour, and carbon monoxide at once.

import { AIR_KINDS, coLimits, type AirPlace, type AirKind, type AirSetup, airLimits, unitFactor } from "./air-quality";
import type { HomeAssistant } from "../types";

type Body = Record<string, unknown>;
const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;
/** Texts go into `variables`, where Home Assistant renders templates. */
const plain = (s: string): string => s.replace(/[{}%#]/g, "");
/** Slow, relative or without a limit: nothing to call someone for. */
const QUIET_KINDS = new Set<AirKind>(["radon", "voc_index", "humidity", "carbon_monoxide"]);

export interface AirNotifyTexts {
  /** `{room}`, `{kind}`, `{limit}`, `{min}` */
  message: string;
  kind: (kind: AirKind) => string;
  number: (n: number) => string;
}

/** Triggers, conditions and the message of "air this room"; undefined without a sensor to watch. */
export function airNotifyParts(
  hass: HomeAssistant,
  places: readonly AirPlace[],
  setup: AirSetup,
  o: { minutes: number; from?: string; to?: string; texts: AirNotifyTexts },
): { variables: Body; triggers: Body[]; conditions: Body[]; message: string } | undefined {
  const triggers: Body[] = [];
  const texts: Record<string, string> = {};
  const windows: Record<string, string[]> = {};
  const outside: Record<string, string> = {};
  for (const p of places)
    for (const s of p.sensors) {
      const unit = hass.states[s.entity]?.attributes?.unit_of_measurement;
      const factor = unitFactor(s.kind, unit);
      const limits = airLimits(s.kind, setup);
      if (QUIET_KINDS.has(s.kind) || !AIR_KINDS.includes(s.kind) || !factor || !limits || !Number.isFinite(limits.bad) || !ENTITY.test(s.entity)) continue;
      const id = `air_${triggers.length}`;
      const above = Math.round((limits.bad / factor) * 1000) / 1000;
      triggers.push({ trigger: "numeric_state", entity_id: s.entity, above, for: { minutes: o.minutes }, id });
      const fill: Record<string, string> = { room: p.name, kind: o.texts.kind(s.kind), limit: `${o.texts.number(above)}${unit ? ` ${unit}` : ""}`, min: String(o.minutes) };
      texts[id] = plain(o.texts.message.replace(/\{(\w+)\}/g, (all, k: string) => fill[k] ?? all));
      windows[id] = p.windows.filter((w) => ENTITY.test(w));
      const out = setup.outdoor?.[s.kind as "pm25"];
      if (out && ENTITY.test(out) && hass.states[out]?.attributes?.unit_of_measurement === unit) outside[id] = out;
    }
  if (!triggers.length) return undefined;
  const clock = /^\d{2}:\d{2}(:\d{2})?$/;
  const quiet = o.from && o.to && clock.test(o.from) && clock.test(o.to) && o.from !== o.to;
  return {
    variables: { texts, windows, outside },
    triggers,
    conditions: [
      ...(quiet ? [{ condition: "time", after: o.to, before: o.from }] : []),
      { condition: "template", value_template: "{{ windows[trigger.id] | select('is_state', 'on') | list | count == 0 }}" },
      // Airing would only let more of it in.
      { condition: "template", value_template: "{{ trigger.id not in outside or states(outside[trigger.id]) | float(0) < trigger.to_state.state | float(0) * 0.8 }}" },
    ],
    message: "{{ texts[trigger.id] }}",
  };
}

/** Carbon monoxide: no wait, no quiet hours, and once more when Home Assistant starts. */
export function coNotifyParts(
  hass: HomeAssistant,
  places: readonly AirPlace[],
  setup: AirSetup,
): { variables: Body; triggers: Body[]; conditions: Body[]; rooms: string } | undefined {
  const { alarm } = coLimits(setup);
  const watched: { id: string; name: string; limit?: number }[] = [];
  const triggers: Body[] = [];
  for (const p of places) {
    for (const id of p.detectors.filter((d) => ENTITY.test(d))) {
      watched.push({ id, name: plain(p.name) });
      triggers.push({ trigger: "state", entity_id: id, to: "on" });
    }
    for (const s of p.sensors) {
      const factor = unitFactor("carbon_monoxide", hass.states[s.entity]?.attributes?.unit_of_measurement);
      if (s.kind !== "carbon_monoxide" || !factor || !ENTITY.test(s.entity)) continue;
      const from = Math.round((alarm / factor) * 1000) / 1000;
      watched.push({ id: s.entity, name: plain(p.name), limit: from });
      // `above` leaves out the limit itself.
      triggers.push({ trigger: "numeric_state", entity_id: s.entity, above: Math.round((from - 0.001) * 1000) / 1000 });
    }
  }
  if (!watched.length) return undefined;
  const hit = "{% set ns = namespace(l=[]) %}{% for w in watched %}{% if is_state(w.id, 'on') or (w.limit is defined and states(w.id) | float(0) >= w.limit) %}{% set ns.l = ns.l + [w.name] %}{% endif %}{% endfor %}";
  return {
    variables: { watched },
    triggers: [...triggers, { trigger: "homeassistant", event: "start" }],
    conditions: [{ condition: "template", value_template: `${hit}{{ ns.l | count > 0 }}` }],
    rooms: `${hit}{{ ns.l | unique | join(', ') }}`,
  };
}

/** Through "do not disturb": iOS reads `push`, Android the channel. */
export const CRITICAL_DATA = { ttl: 0, priority: "high", channel: "alarm_stream", push: { "interruption-level": "critical", sound: { name: "default", critical: 1, volume: 1 } } };
