import type { NotifyAutomationSpec } from "./notify-editor";
import { slotBounds, slotEntity, type ResolvedTask } from "./pet-tasks";

// The pet card's notifications: one Home Assistant automation per card, set
// up from the card itself (and from its editor, which shows the same panel).
//
// The automation is also where the settings live. A card config cannot be
// written from the dashboard, so the panel reads `variables.m3_settings` back
// from the automation and writes the whole automation again on save. The card
// config only names the automation.
//
// Everything the card works out in the browser — which slot's window is open,
// when a ring is due — is rebuilt here as Jinja over the same numbers, so a
// reminder fires at the moment the card turns amber. Template triggers with
// now() are evaluated once a minute and fire on the change to true, which
// gives "once per due" for free.

export interface PetNotifySettings {
  targets: string[];
  /** A feeding slot not done this many minutes after its time. */
  feeding_on: boolean;
  feeding_delay: number;
  /** Any other slot task (a walk). */
  slots_on: boolean;
  slots_delay: number;
  /** A ring task reaching its due mark. */
  ring_on: boolean;
  /** Interval tasks: due or overdue, and optionally a few days before; at a time of day. */
  interval_on: boolean;
  interval_time: string;
  interval_before: number;
  /** The food will run out within the card's low_threshold_days. */
  food_on: boolean;
  /** Tell everyone when something was done. */
  done_on: boolean;
  done_scope: "feeding" | "all";
  /** What is still open, at a time of day; nothing when all is done. */
  summary_on: boolean;
  summary_time: string;
  /** No reminders in this stretch; buttons and clearing still work. */
  quiet_on: boolean;
  quiet_from: string;
  quiet_to: string;
  /** A "Done" button on phone notifications. */
  actions_on: boolean;
}

export const DEFAULT_PET_NOTIFY: PetNotifySettings = {
  targets: [],
  feeding_on: true,
  feeding_delay: 60,
  slots_on: true,
  slots_delay: 30,
  ring_on: true,
  interval_on: true,
  interval_time: "09:00",
  interval_before: 0,
  food_on: true,
  done_on: false,
  done_scope: "feeding",
  summary_on: false,
  summary_time: "21:00",
  quiet_on: false,
  quiet_from: "22:00",
  quiet_to: "07:00",
  actions_on: true,
};

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

function hm(value: unknown, fallback: string): string {
  const s = String(value ?? "").slice(0, 5);
  return HM.test(s) ? s : fallback;
}

function int(value: unknown, fallback: number, min: number, max: number): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const bool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);

/** Settings read back from an automation, every field checked; unknown keys dropped. */
export function readPetNotifySettings(raw: unknown): PetNotifySettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_PET_NOTIFY;
  return {
    targets: Array.isArray(r.targets) ? r.targets.filter((t): t is string => typeof t === "string" && /^[a-z0-9_]+$/.test(t)) : [],
    feeding_on: bool(r.feeding_on, d.feeding_on),
    feeding_delay: int(r.feeding_delay, d.feeding_delay, 0, 720),
    slots_on: bool(r.slots_on, d.slots_on),
    slots_delay: int(r.slots_delay, d.slots_delay, 0, 720),
    ring_on: bool(r.ring_on, d.ring_on),
    interval_on: bool(r.interval_on, d.interval_on),
    interval_time: hm(r.interval_time, d.interval_time),
    interval_before: int(r.interval_before, d.interval_before, 0, 30),
    food_on: bool(r.food_on, d.food_on),
    done_on: bool(r.done_on, d.done_on),
    done_scope: r.done_scope === "all" ? "all" : "feeding",
    summary_on: bool(r.summary_on, d.summary_on),
    summary_time: hm(r.summary_time, d.summary_time),
    quiet_on: bool(r.quiet_on, d.quiet_on),
    quiet_from: hm(r.quiet_from, d.quiet_from),
    quiet_to: hm(r.quiet_to, d.quiet_to),
    actions_on: bool(r.actions_on, d.actions_on),
  };
}

/** Texts in the user's language; placeholders in braces are filled here. */
export interface PetNotifyTexts {
  alias: string; // {name}
  description: string;
  feed_due: string; // {slot} {time}
  slot_due: string; // {task} {slot} {time}
  ring_due: string; // {task} {due} {hours}
  ring_due_default: string;
  interval_today: string; // {task}
  interval_over: string; // {task} {days}
  interval_soon: string; // {task} {days}
  /** The same two for exactly one day. */
  interval_over_one: string;
  interval_soon_one: string;
  food_low: string; // {days} {amount}
  done_feed: string; // {time}
  done_task: string; // {task} {time}
  summary_open: string; // {list}
  summary_none: string;
  action_done: string;
  action_fed: string;
}

export interface PetNotifyFood {
  entity: string;
  /** A number, or an input_number's id. */
  portion: number | string;
  /** Feedings a day; `perDayEntity` (a helper) wins when it reads as 1–3. */
  perDay: number;
  perDayEntity?: string;
  lowDays: number;
  unit: string;
  /** The notification's Fed button takes a portion off (input_number stock). */
  decrement: boolean;
}

export interface PetNotifyInput {
  id: string;
  title: string;
  /** HH:MM */
  dayStart: string;
  tasks: ResolvedTask[];
  food?: PetNotifyFood;
  settings: PetNotifySettings;
  texts: PetNotifyTexts;
  /** user id → name, for "Gefüttert um 07:10 · Alex". */
  users?: Record<string, string>;
  /** What the automation was built from; the panel compares it to say "set up again". */
  signature?: string;
}

export type PetAutomation = Omit<NotifyAutomationSpec, "variables"> & { variables: Record<string, unknown> };

/** Plain text for a message: no Jinja delimiters, no quotes that end a literal. */
export function safeText(text: string): string {
  return text.replace(/[{}%#]/g, "").replace(/["'\\]/g, "’").trim();
}

function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);
}

/** Text going inside a Jinja string literal: no quote may end it. */
const lit = (text: string) => text.replace(/['\\]/g, "’").replace(/[{}%#]/g, (c) => (c === "{" || c === "}" ? c : ""));
const q = (id: string) => `'${id.replace(/[^a-z0-9_.]/gi, "")}'`;
const writable = (id: string | undefined) => !!id && (id.startsWith("input_datetime.") || id.startsWith("input_button."));

/** Jinja: the start of today's day (b), and minutes since (t). */
function dayPrelude(dayStart: string): string {
  return (
    `{% set n = now() %}{% set b = today_at('${hm(dayStart, "00:00")}') %}` +
    `{% if n < b %}{% set b = b - timedelta(days=1) %}{% endif %}` +
    `{% set t = (n - b).total_seconds() / 60 %}`
  );
}

function portionExpr(food: PetNotifyFood): string {
  return typeof food.portion === "string" ? `(states(${q(food.portion)})|float(0))` : String(food.portion);
}

function perDayExpr(food: PetNotifyFood): string {
  return food.perDayEntity
    ? `([[(states(${q(food.perDayEntity)})[:1])|int(${food.perDay}), 1]|max, 3]|min)`
    : String(food.perDay);
}

interface SlotRef {
  task: ResolvedTask;
  index: number;
  entity: string;
  start: number;
  from: number;
  end: number;
}

function slotRefs(tasks: ResolvedTask[]): SlotRef[] {
  const out: SlotRef[] = [];
  for (const task of tasks) {
    if (task.type !== "slots") continue;
    const bounds = slotBounds(task.slots);
    task.slots.forEach((slot, index) => {
      const entity = slotEntity(task, slot);
      if (entity) out.push({ task, index, entity, start: bounds[index].start, from: slot.offset, end: bounds[index].end });
    });
  }
  return out;
}

/** Jinja: the slot's window holds no timestamp yet (the entity's last one is older). */
function slotOpen(ref: SlotRef): string {
  return `as_timestamp(states(${q(ref.entity)}), 0) < (b + timedelta(minutes=${ref.start})).timestamp()`;
}

const tagFor = (id: string, task: string) => `m3pet_${id}_${task}`.replace(/[^a-z0-9_]/gi, "_");
const actionFor = (id: string, n: number) => `M3PET_${id}_${n}`.toUpperCase();

export function petNotifyAutomation(input: PetNotifyInput): PetAutomation {
  const { id, settings: s, texts } = input;
  const title = safeText(input.title);
  const prelude = dayPrelude(input.dayStart);
  const mobile = s.targets.filter((x) => x.startsWith("mobile_app_"));
  const triggers: Record<string, unknown>[] = [];
  const reminders: Record<string, unknown>[] = [];
  const acts: Record<string, unknown>[] = [];

  const notify = (message: string, tag?: string, action?: { id: string; title: string }): Record<string, unknown>[] =>
    s.targets.map((target) => {
      const isMobile = target.startsWith("mobile_app_");
      const data: Record<string, unknown> = {};
      if (isMobile && tag) data.tag = tag;
      if (isMobile) data.group = `m3pet_${id}`;
      if (isMobile && action && s.actions_on) data.actions = [{ action: action.id, title: action.title }];
      return {
        action: `notify.${target}`,
        data: { title, message, ...(Object.keys(data).length ? { data } : {}) },
      };
    });

  const option = (triggerId: string, sequence: Record<string, unknown>[], extra?: string) => ({
    conditions: [{ condition: "template", value_template: `{{ tid == '${triggerId}'${extra ? ` and (${extra})` : ""} }}` }],
    sequence,
  });

  /** A Done/Fed button for `task`: what it does and the guard that keeps it from counting twice. */
  const addAct = (task: ResolvedTask, entity: string, guard?: string): { id: string; title: string } | undefined => {
    if (!s.actions_on || !mobile.length || !writable(entity)) return undefined;
    const actionId = actionFor(id, acts.length);
    const sequence: Record<string, unknown>[] = [];
    if (guard) sequence.push({ condition: "template", value_template: `${prelude}{{ ${guard} }}` });
    sequence.push(
      entity.startsWith("input_button.")
        ? { action: "input_button.press", target: { entity_id: entity } }
        : { action: "input_datetime.set_datetime", target: { entity_id: entity }, data: { timestamp: "{{ now().timestamp() }}" } },
    );
    const food = input.food;
    if (task.feeding && food?.decrement && food.entity.startsWith("input_number.")) {
      sequence.push({
        action: "input_number.set_value",
        target: { entity_id: food.entity },
        data: { value: `{{ [states(${q(food.entity)})|float(0) - ${portionExpr(food)}, 0]|max|round(3) }}` },
      });
    }
    triggers.push({ trigger: "event", event_type: "mobile_app_notification_action", event_data: { action: actionId }, id: `act_${acts.length}` });
    acts.push(option(`act_${acts.length}`, sequence));
    return { id: actionId, title: task.feeding ? texts.action_fed : texts.action_done };
  };

  // ---- slots: not done some minutes after their time
  for (const ref of slotRefs(input.tasks)) {
    const on = ref.task.feeding ? s.feeding_on : s.slots_on;
    if (!on) continue;
    const delay = ref.task.feeding ? s.feeding_delay : s.slots_delay;
    const due = Math.min(ref.from + delay, ref.end - 1);
    const triggerId = `slot_${triggers.length}`;
    triggers.push({
      trigger: "template",
      id: triggerId,
      value_template:
        `${prelude}{{ states(${q(ref.entity)}) != 'unavailable' and t >= ${due} and t < ${ref.end} and ${slotOpen(ref)} }}`,
    });
    const slot = ref.task.slots[ref.index];
    const values = { task: safeText(ref.task.name), slot: safeText(slot.name), time: slot.from.slice(0, 5) };
    const message = fill(ref.task.feeding ? texts.feed_due : texts.slot_due, values);
    const act = addAct(ref.task, ref.entity, slotOpen(ref));
    reminders.push(option(triggerId, notify(message, tagFor(id, ref.task.id), act)));
  }

  // ---- rings: at their due mark
  if (s.ring_on) {
    for (const task of input.tasks) {
      if (task.type !== "ring" || !task.entity) continue;
      const seconds = Math.round(task.intervalHours * 3600 * (1 - task.dueAt));
      const triggerId = `ring_${triggers.length}`;
      const last = `as_timestamp(states(${q(task.entity)}), none)`;
      triggers.push({
        trigger: "template",
        id: triggerId,
        value_template: `{% set l = ${last} %}{{ l is not none and (now().timestamp() - l) >= ${seconds} }}`,
      });
      const message = fill(texts.ring_due, {
        task: safeText(task.name),
        due: safeText(task.dueText || texts.ring_due_default),
        hours: `{{ ((now().timestamp() - (${last} or 0)) / 3600)|round|int }}`,
      });
      const act = addAct(task, task.entity);
      reminders.push(option(triggerId, notify(message, tagFor(id, task.id), act)));
    }
  }

  // ---- intervals: one message at a time of day
  const intervals = input.tasks.filter((t) => t.type === "interval" && t.entity);
  let intervalItems = "";
  if (s.interval_on && intervals.length) {
    triggers.push({ trigger: "time", at: `${s.interval_time}:00`, id: "interval" });
    intervalItems =
      "{% set ns = namespace(items=[]) %}{% set m = as_timestamp(today_at('00:00')) %}" +
      intervals
        .map((task) => {
          const name = safeText(task.name);
          const today = fill(lit(texts.interval_today), { task: name });
          const over = fill(lit(texts.interval_over), { task: name, days: "' ~ (-d) ~ '" });
          const overOne = fill(lit(texts.interval_over_one), { task: name, days: "1" });
          const soon = fill(lit(s.interval_before === 1 ? texts.interval_soon_one : texts.interval_soon), { task: name, days: "' ~ d ~ '" });
          return (
            `{% set l = as_timestamp(states(${q(task.entity!)}), none) %}{% if l is not none %}` +
            `{% set d = ((l + ${task.intervalDays} * 86400 - m) / 86400)|round(0, 'floor')|int %}` +
            `{% if d == 0 %}{% set ns.items = ns.items + ['${today}'] %}` +
            `{% elif d == -1 %}{% set ns.items = ns.items + ['${overOne}'] %}` +
            `{% elif d < 0 %}{% set ns.items = ns.items + ['${over}'] %}` +
            (s.interval_before > 0 ? `{% elif d == ${s.interval_before} %}{% set ns.items = ns.items + ['${soon}'] %}` : "") +
            `{% endif %}{% endif %}`
          );
        })
        .join("") +
      "{{ ns.items }}";
    reminders.push(
      option("interval", [
        { variables: { items: intervalItems } },
        { condition: "template", value_template: "{{ items|length > 0 }}" },
        ...notify("{{ items|join('\\n') }}", `m3pet_${id}_interval`),
      ]),
    );
  }

  // ---- food running low
  const food = input.food;
  if (s.food_on && food?.entity) {
    const reach = `(states(${q(food.entity)})|float(0)) / ([${portionExpr(food)}, 0.000001]|max * ${perDayExpr(food)})`;
    triggers.push({
      trigger: "template",
      id: "food",
      value_template: `{{ states(${q(food.entity)})|is_number and ${portionExpr(food)} > 0 and ${reach} < ${food.lowDays} }}`,
    });
    const message = fill(texts.food_low, {
      days: `{{ (${reach})|round|int }}`,
      amount: `{{ states(${q(food.entity)})|float(0)|round(1) }}${food.unit ? ` ${safeText(food.unit)}` : ""}`,
    });
    reminders.push(option("food", notify(message, `m3pet_${id}_food`)));
  }

  // ---- summary: what is still open
  const summaryItems = (): string => {
    const parts: string[] = [];
    for (const ref of slotRefs(input.tasks)) {
      const slot = ref.task.slots[ref.index];
      const name = ref.task.slots.length === 1 ? safeText(ref.task.name) : `${safeText(ref.task.name)} ${safeText(slot.name)}`;
      parts.push(`{% if t >= ${ref.from} and t < ${ref.end} and ${slotOpen(ref)} %}{% set ns.items = ns.items + ['${name}'] %}{% endif %}`);
    }
    for (const task of input.tasks) {
      if (!task.entity) continue;
      const last = `as_timestamp(states(${q(task.entity)}), none)`;
      if (task.type === "ring") {
        const seconds = Math.round(task.intervalHours * 3600 * (1 - task.dueAt));
        parts.push(`{% set l = ${last} %}{% if l is not none and (now().timestamp() - l) >= ${seconds} %}{% set ns.items = ns.items + ['${safeText(task.name)}'] %}{% endif %}`);
      } else if (task.type === "interval") {
        parts.push(
          `{% set l = ${last} %}{% if l is not none and ((l + ${task.intervalDays} * 86400 - as_timestamp(today_at('00:00'))) / 86400)|round(0, 'floor') <= 0 %}{% set ns.items = ns.items + ['${safeText(task.name)}'] %}{% endif %}`,
        );
      }
    }
    return `${prelude}{% set ns = namespace(items=[]) %}${parts.join("")}{{ ns.items }}`;
  };
  const [openBefore, openAfter = ""] = lit(texts.summary_open).split("{list}");
  const summaryMessage = `{{ '${lit(texts.summary_none)}' if not items else '${openBefore}' ~ items|join(', ') ~ '${openAfter}' }}`;
  if (s.summary_on) {
    triggers.push({ trigger: "time", at: `${s.summary_time}:00`, id: "summary" });
    reminders.push(
      option("summary", [
        { variables: { items: summaryItems() } },
        { condition: "template", value_template: "{{ items|length > 0 }}" },
        ...notify(summaryMessage, `m3pet_${id}_summary`),
      ]),
    );
  }

  // ---- done: clear the reminder on the phones, and tell the others
  const doneTasks = input.tasks.filter((task) => {
    const entities = task.type === "slots" ? task.slots.map((sl) => slotEntity(task, sl)) : [task.entity];
    return entities.some(Boolean);
  });
  const doneOptions: Record<string, unknown>[] = [];
  const users = Object.fromEntries(
    Object.entries(input.users ?? {}).map(([k, v]) => [k.replace(/[^a-z0-9]/gi, ""), safeText(v)]),
  );
  const usersLiteral = JSON.stringify(users).replace(/'/g, "’");
  for (const task of doneTasks) {
    const entities = [
      ...new Set((task.type === "slots" ? task.slots.map((sl) => slotEntity(task, sl)) : [task.entity]).filter((e): e is string => !!e)),
    ];
    const clear = mobile.length && (s.feeding_on || s.slots_on || s.ring_on) ? true : false;
    const tell = s.done_on && (s.done_scope === "all" || task.feeding);
    if (!clear && !tell) continue;
    const triggerId = `done_${task.id}`.replace(/[^a-z0-9_]/gi, "_");
    triggers.push({ trigger: "state", entity_id: entities, not_to: ["unavailable", "unknown"], id: triggerId });
    const sequence: Record<string, unknown>[] = [
      {
        condition: "template",
        value_template:
          "{{ trigger.from_state is not none and as_timestamp(trigger.to_state.state, 0) > as_timestamp(trigger.from_state.state, 0) }}",
      },
    ];
    if (clear) {
      for (const target of mobile) {
        sequence.push({ action: `notify.${target}`, data: { message: "clear_notification", data: { tag: tagFor(id, task.id) } } });
      }
    }
    if (tell) {
      const time = "{{ as_timestamp(trigger.to_state.state)|timestamp_custom('%H:%M') }}";
      const text = task.feeding ? fill(texts.done_feed, { time }) : fill(texts.done_task, { task: safeText(task.name), time });
      const who = `{% set u = (${usersLiteral}).get(trigger.to_state.context.user_id or '', '') %}{{ ' · ' ~ u if u else '' }}`;
      sequence.push(
        // A Rückgängig in the card takes the time back within seconds: wait, and only tell if it stuck.
        { delay: { seconds: 6 } },
        { condition: "template", value_template: "{{ states(trigger.entity_id) == trigger.to_state.state }}" },
        { condition: "template", value_template: "{{ not quiet }}" },
        ...notify(`${text}${who}`),
      );
    }
    doneOptions.push(option(triggerId, sequence));
  }

  const quiet = s.quiet_on
    ? `{% set f = today_at('${s.quiet_from}') %}{% set u = today_at('${s.quiet_to}') %}` +
      "{{ (now() >= f or now() < u) if f > u else (now() >= f and now() < u) }}"
    : "{{ false }}";

  const actions: Record<string, unknown>[] = [
    {
      variables: {
        tid: "{{ trigger.id if trigger is defined and trigger.id is defined else 'test' }}",
        quiet,
      },
    },
    {
      choose: [
        ...acts,
        ...doneOptions,
        // Quiet hours stop reminders only; a hand-run ("test") always sends.
        { conditions: [{ condition: "template", value_template: "{{ quiet and tid != 'test' }}" }], sequence: [{ stop: "quiet hours" }] },
        ...reminders,
        {
          conditions: [{ condition: "template", value_template: "{{ tid == 'test' }}" }],
          sequence: [{ variables: { items: summaryItems() } }, ...notify(summaryMessage)],
        },
      ],
    },
  ];

  return {
    id,
    alias: fill(texts.alias, { name: title }),
    description: texts.description,
    mode: "parallel",
    variables: { m3_settings: { ...s }, m3_signature: input.signature ?? "" },
    triggers,
    conditions: [],
    actions,
  };
}

/** Whether a task can be ticked from a notification: its helper can be set. */
export const notifyWritable = writable;
