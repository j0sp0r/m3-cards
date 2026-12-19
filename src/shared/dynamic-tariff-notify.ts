// The dynamic tariff card's notification (#170): a Home Assistant automation
// that says when the cheapest hours begin — "The cheapest 3 h start now:
// 02:00–05:00, Ø 12.4 ct/kWh" — or a few minutes before. Every quarter hour it
// reads the prices the way the card does (the sensor's today/tomorrow lists,
// or a price service's response), finds the cheapest run of hours that has
// not ended yet, and lets the message through when that run is about to start.

import { TODAY_ATTRIBUTES, TOMORROW_ATTRIBUTES } from "./dynamic-prices";

export interface DynamicTariffNotifyInput {
  entity?: string;
  /** "tibber.get_prices" and the like; its response is read like the card reads it. */
  service?: string;
  serviceData?: Record<string, unknown>;
  todayAttribute?: string;
  tomorrowAttribute?: string;
  priceKey?: string;
  startKey?: string;
  /** Length of the window in hours. */
  hours: number;
  /** Minutes ahead; 0 at the start. */
  advance: number;
  /** The card's display factor (100 for €/kWh as ct). */
  factor: number;
  decimals: number;
  /** "ct" and the like. */
  unit: string;
  decimalComma: boolean;
  texts: {
    /** {n}, {von}, {bis}, {preis}. */
    now: string;
    /** {n}, {von}, {bis}, {preis}, {minuten}. */
    soon: string;
    custom?: string;
  };
}

export interface DynamicTariffNotifyParts {
  triggers: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  message: string;
  usable: boolean;
}

const START_KEYS = ["startsAt", "start", "start_time", "starts_at", "from", "time"];
const PRICE_KEYS = ["total", "price", "value", "price_per_kwh", "price_ct_per_kwh", "marketprice"];

const jsList = (xs: string[]) => JSON.stringify(xs).replace(/"/g, "'");

/** Jinja that finds the cheapest window and renders it as a mapping. */
export function windowTemplate(input: DynamicTariffNotifyInput): string {
  const todayKeys = input.todayAttribute ? [input.todayAttribute, ...TODAY_ATTRIBUTES] : TODAY_ATTRIBUTES;
  const tomorrowKeys = input.tomorrowAttribute ? [input.tomorrowAttribute, ...TOMORROW_ATTRIBUTES] : TOMORROW_ATTRIBUTES;
  const startKeys = input.startKey ? [input.startKey, ...START_KEYS] : START_KEYS;
  const priceKeys = input.priceKey ? [input.priceKey, ...PRICE_KEYS] : PRICE_KEYS;
  const hours = Math.max(1, input.hours);
  const pick =
    "{% set ns = namespace(today=none, tomorrow=none, slots=[]) %}" +
    (input.service
      ? // The response's first list, up to two levels down (Tibber: prices → home → list).
        "{% set r = resp.response if resp is defined and resp.response is defined else (resp if resp is defined else {}) %}" +
        "{% if r is mapping %}{% for v in r.values() %}" +
        "{% if ns.today is none and v is iterable and v is not string and v is not mapping and v | count > 0 %}{% set ns.today = v %}{% endif %}" +
        "{% if ns.today is none and v is mapping %}{% for w in v.values() %}" +
        "{% if ns.today is none and w is iterable and w is not string and w is not mapping and w | count > 0 %}{% set ns.today = w %}{% endif %}" +
        "{% endfor %}{% endif %}{% endfor %}{% endif %}"
      : "") +
    (input.entity
      ? `{% set a = states['${input.entity}'].attributes if states['${input.entity}'] is defined else {} %}` +
        `{% for k in ${jsList(todayKeys)} %}{% set v = a.get(k) %}{% if ns.today is none and v is iterable and v is not string and v is not mapping and v | count > 0 %}{% set ns.today = v %}{% endif %}{% endfor %}` +
        `{% for k in ${jsList(tomorrowKeys)} %}{% set v = a.get(k) %}{% if ns.tomorrow is none and v is iterable and v is not string and v is not mapping and v | count > 0 %}{% set ns.tomorrow = v %}{% endif %}{% endfor %}`
      : "");
  const normalise =
    "{% set t0 = today_at('00:00') %}" +
    "{% for pair in [[ns.today, 0], [ns.tomorrow, 1]] %}{% set lst = pair[0] %}{% if lst %}{% for it in lst %}" +
    "{% set m = namespace(s=none, p=none) %}" +
    "{% if it is number %}{% set m.s = t0 + timedelta(days=pair[1], minutes=loop.index0 * (1440 // (lst | count))) %}{% set m.p = it %}" +
    `{% elif it is mapping %}{% for k in ${jsList(startKeys)} %}{% if m.s is none and it.get(k) is not none %}{% set v = it.get(k) %}{% set m.s = (as_datetime(v) if v is string else v) %}{% endif %}{% endfor %}` +
    `{% for k in ${jsList(priceKeys)} %}{% if m.p is none and it.get(k) is not none %}{% set m.p = it.get(k) | float(none) %}{% endif %}{% endfor %}{% endif %}` +
    "{% if m.s is not none and m.p is not none %}{% set ns.slots = ns.slots + [{'s': as_local(m.s), 'p': m.p}] %}{% endif %}" +
    "{% endfor %}{% endif %}{% endfor %}";
  const best =
    "{% set sl = ns.slots | sort(attribute='s') %}" +
    "{% set step = ((sl[1].s - sl[0].s).total_seconds() / 60) | int if sl | count > 1 else 60 %}" +
    "{% set step = step if step > 0 else 60 %}" +
    `{% set n = [((${hours} * 60) / step) | round(0) | int, 1] | max %}` +
    "{% set b = namespace(i=-1, avg=none) %}" +
    "{% for i in range(0, [sl | count - n + 1, 0] | max) %}" +
    "{% if sl[i].s + timedelta(minutes=step) > now() and (sl[i + n - 1].s - sl[i].s).total_seconds() / 60 <= (n - 1) * step + 1 %}" +
    "{% set avg = (sl[i:i + n] | map(attribute='p') | sum) / n %}" +
    "{% if b.avg is none or avg < b.avg %}{% set b.i = i %}{% set b.avg = avg %}{% endif %}{% endif %}{% endfor %}" +
    "{% if b.i < 0 %}{{ {'ok': false} }}{% else %}" +
    "{{ {'ok': true, 'start': sl[b.i].s.isoformat(), 'end': (sl[b.i + n - 1].s + timedelta(minutes=step)).isoformat(), 'avg': b.avg} }}{% endif %}";
  return pick + normalise + best;
}

export function dynamicTariffNotifyParts(input: DynamicTariffNotifyInput): DynamicTariffNotifyParts {
  const advance = Math.max(0, Math.round(input.advance || 0));
  const hours = Math.max(1, Math.round(input.hours || 0));
  const usable = !!(input.entity || input.service);
  const actions: Record<string, unknown>[] = [];
  if (input.service) {
    const [domain, service] = input.service.split(".", 2);
    actions.push({ action: `${domain}.${service}`, data: input.serviceData ?? {}, response_variable: "resp" });
  }
  const comma = input.decimalComma ? " | replace('.', ',')" : "";
  actions.push({
    variables: {
      win: windowTemplate({ ...input, hours }),
    },
  });
  actions.push({
    variables: {
      von: "{{ as_timestamp(win.start) | timestamp_custom('%H:%M') if win.ok else '' }}",
      bis: "{{ as_timestamp(win.end) | timestamp_custom('%H:%M') if win.ok else '' }}",
      preis: `{{ ('%.${Math.max(0, input.decimals)}f' | format(win.avg * ${input.factor}))${comma} if win.ok else '' }}`,
    },
  });
  // Every quarter hour: through when the window starts `advance` minutes from
  // now, give or take the tick. A hand-run skips this and sends the message.
  actions.push({
    condition: "template",
    value_template:
      "{% if trigger is not defined or trigger.idx is not defined %}{{ win.ok }}{% else %}" +
      `{% set m = (as_timestamp(win.start) - as_timestamp(now())) / 60 - ${advance} if win.ok else -99 %}` +
      "{{ win.ok and -2 < m <= 13 }}{% endif %}",
  });
  const tokens: Record<string, string> = {
    n: String(hours),
    von: "{{ von }}",
    bis: "{{ bis }}",
    preis: `{{ preis }} ${input.unit}/kWh`,
    minuten: String(advance),
  };
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (whole, k: string) => tokens[k] ?? whole);
  const message = input.texts.custom?.trim() ? fill(input.texts.custom) : fill(advance > 0 ? input.texts.soon : input.texts.now);
  return {
    triggers: [{ trigger: "time_pattern", minutes: "/15" }],
    actions,
    message,
    usable,
  };
}
