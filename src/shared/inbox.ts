import type { HassEntity, HomeAssistant } from "../types";
import { numericState } from "./state-rules";

// What the inbox card shows: Home Assistant's own notifications, and entries
// from the card's rules that stand while their conditions hold.

export type InboxLevel = "critical" | "warning" | "info";

const RANK: Record<InboxLevel, number> = { critical: 0, warning: 1, info: 2 };

/** The conditions of a dashboard card's visibility, in the same words. */
export type InboxCondition =
  | { condition?: "state"; entity: string; state?: string | string[]; state_not?: string | string[] }
  | { condition: "numeric_state"; entity: string; above?: number | string; below?: number | string }
  | { condition: "and" | "or" | "not"; conditions: InboxCondition[] };

export interface InboxRuleBase {
  title: string;
  level?: InboxLevel;
  conditions?: InboxCondition[];
  /** Minutes the conditions have to hold first. */
  for?: number;
}

const DEAD = new Set(["unavailable", "unknown"]);
const list = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]).map(String);

type States = HomeAssistant["states"];

/** A limit may be a number or the entity that holds it, as in Home Assistant. */
function limit(states: States, v: number | string | undefined): number | undefined {
  if (v === undefined || v === "") return undefined;
  return typeof v === "number" ? v : numericState(states[v]?.state ?? v);
}

/**
 * Whether a condition holds. An entity that cannot be read meets none, not even
 * "is not": a sensor out of reach is no reason to say that a window is open.
 * Asked for by name ("unavailable"), it does.
 */
export function conditionHolds(c: InboxCondition, states: States): boolean {
  if (!c || typeof c !== "object") return false;
  if (c.condition === "and") return !!c.conditions?.length && c.conditions.every((x) => conditionHolds(x, states));
  if (c.condition === "or") return !!c.conditions?.some((x) => conditionHolds(x, states));
  if (c.condition === "not") {
    const inner = c.conditions ?? [];
    return inner.length > 0 && inner.every((x) => readable(x, states) && !conditionHolds(x, states));
  }
  if ("conditions" in c) return false;
  const st = states[c.entity];
  if (!st) return false;
  if (c.condition === "numeric_state") {
    const n = numericState(st.state);
    const above = limit(states, c.above);
    const below = limit(states, c.below);
    // A limit that cannot be read, or none at all: nothing to compare with.
    if (n === undefined || (above === undefined && below === undefined)) return false;
    if ((c.above !== undefined && c.above !== "" && above === undefined) || (c.below !== undefined && c.below !== "" && below === undefined)) return false;
    return (above === undefined || n > above) && (below === undefined || n < below);
  }
  const { state, state_not } = c as Extract<InboxCondition, { condition?: "state" }>;
  const is = list(state);
  const not = list(state_not);
  if (!is.length && !not.length) return false;
  if (is.length && !is.includes(st.state)) return false;
  if (not.length && (not.includes(st.state) || DEAD.has(st.state))) return false;
  return true;
}

function readable(c: InboxCondition, states: States): boolean {
  return conditionEntities([c]).every((id) => states[id] && !DEAD.has(states[id].state));
}

/** Every entity the conditions read, limits included. */
export function conditionEntities(conditions: InboxCondition[] | undefined): string[] {
  const out = new Set<string>();
  const walk = (c: InboxCondition): void => {
    if (!c || typeof c !== "object") return;
    if ("conditions" in c) (c.conditions ?? []).forEach(walk);
    else if ("entity" in c && c.entity) {
      out.add(c.entity);
      if (c.condition === "numeric_state")
        for (const v of [c.above, c.below]) if (typeof v === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(v)) out.add(v);
    }
  };
  (conditions ?? []).forEach(walk);
  return [...out];
}

export function ruleHolds(rule: InboxRuleBase, states: States): boolean {
  return !!rule.conditions?.length && rule.conditions.every((c) => conditionHolds(c, states));
}

/** When an entity took its state; not `sure` while the recorder is still being asked. */
export type ChangedAt = (st: HassEntity) => { at: number; sure: boolean };

const lastChanged: ChangedAt = (st) => ({ at: Date.parse(st.last_changed ?? ""), sure: true });

/** The entities whose last change dates a rule; none if it cannot be dated. */
export function datingEntities(rule: InboxRuleBase): string[] {
  const out: string[] = [];
  for (const c of rule.conditions ?? []) {
    // A measured value changes all the time without crossing anything, and
    // where several states are allowed one may have followed the other.
    if (c.condition !== undefined && c.condition !== "state") return [];
    if (!("entity" in c)) return [];
    const { state } = c as Extract<InboxCondition, { condition?: "state" }>;
    if (list(state).length !== 1) return [];
    out.push(c.entity);
  }
  return out;
}

/** Since when a rule holds: the last of its entities to change. */
export function ruleSince(rule: InboxRuleBase, states: States, changedAt: ChangedAt = lastChanged): { at?: number; sure: boolean } {
  let latest: number | undefined;
  let sure = true;
  for (const id of datingEntities(rule)) {
    const st = states[id];
    const c = st && changedAt(st);
    if (!c || !Number.isFinite(c.at)) return { sure };
    latest = Math.max(latest ?? 0, c.at);
    sure &&= c.sure;
  }
  return { at: latest, sure };
}

/** Tells one rule from another across reloads, without asking for an id: by its conditions, as a title may be a template. */
export function ruleKeys(rules: readonly (InboxRuleBase | null | undefined)[] | undefined): string[] {
  const used = new Map<string, number>();
  return (rules ?? []).map((rule) => {
    const text = JSON.stringify(rule?.conditions ?? []);
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    const key = `r${h.toString(36)}`;
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    return n === 1 ? key : `${key}-${n}`;
  });
}

// ---- hidden rules ------------------------------------------------------------

/** Put away by this user: until the conditions end, or until a moment. */
export interface HiddenRule {
  at: number;
  until: number | null;
}
export type HiddenRules = Record<string, HiddenRule>;

export function parseHidden(raw: unknown): HiddenRules {
  const out: HiddenRules = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, v] of Object.entries(raw as Record<string, { at?: unknown; until?: unknown } | null>)) {
    if (typeof v?.at === "number" && (v.until === null || typeof v.until === "number")) out[key] = { at: v.at, until: v.until };
  }
  return out;
}

/** "Until it is over" ends after this long for a rule whose beginning is not known. */
const BLIND_HIDE_MS = 24 * 3_600_000;

/** A rule that began again after it was put away is news: it shows. */
export function isHidden(hidden: HiddenRules, key: string, since: { at?: number; sure: boolean }, now: number): boolean {
  const h = hidden[key];
  if (!h) return false;
  if (h.until !== null) return now < h.until;
  if (since.at === undefined) return now < h.at + BLIND_HIDE_MS;
  // A restart dates every state anew; wait for what the recorder says.
  return !since.sure || since.at <= h.at;
}

/** Leaves out what has run out or was forgotten long ago; the same object if there is nothing to leave out. */
export function pruneHidden(hidden: HiddenRules, now: number): HiddenRules {
  const keep = Object.entries(hidden).filter(([, h]) => (h.until === null ? now - h.at < 60 * 86_400_000 : h.until > now));
  return keep.length === Object.keys(hidden).length ? hidden : Object.fromEntries(keep);
}

// ---- the list ----------------------------------------------------------------

export interface HaNotification {
  notification_id: string;
  title?: string | null;
  message: string;
  created_at?: string;
}

export interface InboxItem<R extends InboxRuleBase = InboxRuleBase> {
  key: string;
  level: InboxLevel;
  /** When it came, if known. */
  at?: number;
  /** Exactly one of the two. */
  notification?: HaNotification;
  rule?: R;
}

/** A `persistent_notification/subscribe` event, applied to what there was. */
export function applyNotifications(
  before: Readonly<Record<string, HaNotification>>,
  event: { type?: string; notifications?: Record<string, HaNotification> },
): Record<string, HaNotification> {
  const got = event.notifications ?? {};
  if (event.type === "current") return { ...got };
  const out = { ...before };
  for (const [id, n] of Object.entries(got)) {
    if (event.type === "removed") delete out[id];
    else out[id] = n;
  }
  return out;
}

const time = (iso: string | undefined): number | undefined => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? t : undefined;
};

/** Most urgent first, then the newest; one without a time after those with one. */
export function sortInbox<T extends { level: InboxLevel; at?: number; key: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => RANK[a.level] - RANK[b.level] || (b.at ?? 0) - (a.at ?? 0) || (a.key < b.key ? -1 : 1));
}

export interface InboxSources<R extends InboxRuleBase> {
  rules?: R[];
  notifications?: Readonly<Record<string, HaNotification>>;
  notificationLevel?: InboxLevel;
  hidden: HiddenRules;
  /** When the card first saw a rule hold, for those `ruleSince` cannot date. */
  seen: ReadonlyMap<string, number>;
  changedAt?: ChangedAt;
  /** Notifications to leave out: patterns for the id or the title, `*` for anything. */
  exclude?: string[];
  now: number;
}

export interface HiddenItem<R extends InboxRuleBase = InboxRuleBase> {
  key: string;
  rule: R;
  until: number | null;
}

/** The entries to show, those put away, and when to look again for a `for` or a snooze. */
export function inboxItems<R extends InboxRuleBase>(states: States, s: InboxSources<R>): { items: InboxItem<R>[]; hidden: HiddenItem<R>[]; next?: number } {
  const items: InboxItem<R>[] = [];
  const hidden: HiddenItem<R>[] = [];
  let next: number | undefined;
  const later = (t: number): void => {
    if (t > s.now) next = Math.min(next ?? Infinity, t);
  };
  const keys = ruleKeys(s.rules);
  (s.rules ?? []).forEach((rule, i) => {
    if (!rule || !ruleHolds(rule, states)) return;
    const key = keys[i];
    const since = ruleSince(rule, states, s.changedAt);
    const wait = (Number(rule.for) || 0) * 60_000;
    const due = wait ? (since.at ?? s.seen.get(key) ?? s.now) + wait : 0;
    if (due > s.now) return later(due);
    if (isHidden(s.hidden, key, since, s.now)) {
      const { until } = s.hidden[key];
      if (until !== null) later(until);
      hidden.push({ key, rule, until });
      return;
    }
    items.push({ key, level: rule.level ?? "warning", at: since.at, rule });
  });
  const skip = matcher(s.exclude);
  for (const n of Object.values(s.notifications ?? {})) {
    if (skip(n.notification_id) || (n.title && skip(n.title))) continue;
    items.push({ key: `n:${n.notification_id}`, level: s.notificationLevel ?? "info", at: time(n.created_at), notification: n });
  }
  return { items: sortInbox(items), hidden, next };
}

function matcher(patterns: string[] | undefined): (text: string) => boolean {
  const res = (patterns ?? [])
    .filter((p) => typeof p === "string" && p.trim())
    .map((p) => new RegExp(`^${p.trim().split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "is"));
  return (text) => res.some((re) => re.test(text));
}

/** Over for certain, rather than out of reach. */
export function ruleEnded(rule: InboxRuleBase, states: States): boolean {
  return !ruleHolds(rule, states) && (rule.conditions ?? []).every((c) => readable(c, states));
}

/** Notes when rules begin and end; returns the put-away ones that ended and may be forgotten. */
export function trackRules(rules: InboxRuleBase[] | undefined, states: States, seen: Map<string, number>, hidden: HiddenRules, now: number): string[] {
  const ended: string[] = [];
  const keys = ruleKeys(rules);
  (rules ?? []).forEach((rule, i) => {
    if (!rule) return;
    const key = keys[i];
    if (ruleHolds(rule, states)) {
      if (!seen.has(key)) seen.set(key, now);
    } else if (ruleEnded(rule, states)) {
      // Out of reach is not over: a restart must not bring back what was put away.
      seen.delete(key);
      if (hidden[key]) ended.push(key);
    }
  });
  return ended;
}

// ---- texts -------------------------------------------------------------------

/** Markdown as one plain line, for the preview. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```\w*\n?|~~~\w*\n?/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Title and preview of a notification; without a title its first line is one. */
export function notificationText(n: HaNotification): { title: string; preview: string } {
  const message = String(n.message ?? "");
  if (n.title) return { title: plainText(n.title), preview: plainText(message) };
  const lines = message.split("\n").filter((l) => plainText(l));
  return { title: plainText(lines[0] ?? "") || n.notification_id, preview: plainText(lines.slice(1).join("\n")) };
}

/** The next six o'clock in the morning. */
export function nextMorning(now: number): number {
  const d = new Date(now);
  d.setHours(6, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}
