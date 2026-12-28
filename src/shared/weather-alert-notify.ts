import { alertSources, type AlertSetup } from "./weather-alerts";
import type { HomeAssistant } from "../types";

// The automation behind "tell me about severe warnings". It fires on every
// change of the sensors, because a second warning of the same level changes
// attributes only, and tells what is new against the state before.

type Body = Record<string, unknown>;
const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;

/** One list per state: what each source calls its warnings, in one form. */
const READ = [
  "{% set x = namespace(l=[]) %}",
  "{% if s and s.state not in ['unavailable', 'unknown'] %}{% set a = s.attributes %}",
  "{% if a.get('warning_count') is not none %}",
  "{% for i in range(1, a.warning_count | int(0) + 1) %}{% set p = 'warning_%d_' % i %}",
  "{% set x.l = x.l + [{'k': a.get(p ~ 'type', '') ~ '|' ~ a.get(p ~ 'level', 0), 'level': a.get(p ~ 'level', 0) | int(0), 'title': a.get(p ~ 'headline') or a.get(p ~ 'name') or '', 'start': a.get(p ~ 'start'), 'end': a.get(p ~ 'end')}] %}{% endfor %}",
  "{% elif a.get('warnings') is not none %}",
  "{% for w in a.warnings %}{% set x.l = x.l + [{'k': (w.get('type') or w.get('event') or '') ~ '|' ~ w.get('level', ''), 'level': {'orange': 2, 'red': 3}.get(w.get('level'), 1), 'title': w.get('headline') or w.get('event') or s.name, 'start': w.get('onset'), 'end': w.get('expires')}] %}{% endfor %}",
  "{% elif a.get('alerts') is not none %}",
  "{% for w in a.alerts %}{% set v = w.get('level') or {'moderate': 2, 'severe': 3}.get(w.get('severity'), 1) %}{% set x.l = x.l + [{'k': (w.get('identifier') or w.get('event') or w.get('kind') or '') ~ '|' ~ v, 'level': v | int(1), 'title': w.get('headline') or w.get('title') or w.get('event') or '', 'start': w.get('start') or w.get('published'), 'end': w.get('end')}] %}{% endfor %}",
  "{% elif s.state == 'on' %}{% set c = a.get('awareness_level', '') | lower %}",
  "{% set x.l = [{'k': a.get('awareness_type', '') ~ '|' ~ c, 'level': 3 if 'red' in c else 2 if 'orange' in c else 1, 'title': a.get('headline') or a.get('event') or s.name, 'start': a.get('onset'), 'end': a.get('expires')}] %}",
  "{% endif %}{% endif %}",
].join("");

/** Text that survives being read back as a list: no line breaks, and times as words. */
const CLOCK = "{% macro when(v) %}{% set t = v | as_datetime(none) if v else none %}{{ '' if t is none else (t | as_local).strftime('%d.%m. %H:%M' if (t | as_local).date() != now().date() else '%H:%M') }}{% endmacro %}";

export function alertNotifyParts(hass: HomeAssistant, setup: AlertSetup, from: number): { variables: Body; triggers: Body[]; conditions: Body[]; message: string; tag: string } | undefined {
  const groups = alertSources(hass, setup)
    .map((g) => g.ids.filter((id) => ENTITY.test(id)))
    .filter((g) => g.length);
  if (!groups.length) return undefined;
  const level = Math.min(4, Math.max(1, Math.round(from) || 3));
  // A warning that moves from one DWD sensor to the other is not new.
  const beside = Object.fromEntries(groups.filter((g) => g.length > 1).flatMap((g) => g.map((id) => [id, g.filter((x) => x !== id)])));
  const fresh = [
    CLOCK,
    "{% set all = namespace(l=[]) %}",
    "{% set known = namespace(k=[]) %}",
    `{% for s in [trigger.from_state] %}${READ}{% set known.k = known.k + (x.l | map(attribute='k') | list) %}{% endfor %}`,
    `{% for id in beside.get(trigger.entity_id, []) %}{% set s = states[id] %}${READ}{% set known.k = known.k + (x.l | map(attribute='k') | list) %}{% endfor %}`,
    `{% for s in [trigger.to_state] %}${READ}{% for w in x.l if w.level >= from_level and w.k not in known.k %}`,
    "{% set all.l = all.l + [{'title': w.title | replace('\\n', ' '), 'when': (when(w.start) ~ ' – ' ~ when(w.end)) | trim(' –'), 'tag': 'm3-weather-' ~ (w.k | slugify)}] %}{% endfor %}{% endfor %}",
    "{{ all.l }}",
  ].join("");
  return {
    variables: { from_level: level, beside, fresh },
    triggers: [{ trigger: "state", entity_id: groups.flat() }],
    conditions: [{ condition: "template", value_template: "{{ fresh | count > 0 }}" }],
    message: "{{ repeat.item.title }}{% if repeat.item.when %}. {{ repeat.item.when }}{% endif %}",
    tag: "{{ repeat.item.tag }}",
  };
}
