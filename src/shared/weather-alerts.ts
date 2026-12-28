import type { HassEntity, HomeAssistant } from "../types";

// Official weather warnings, brought to one form from what each integration
// gives. An adapter reads states and nothing else, and never gives up: what it
// cannot read still becomes a warning with its level. A source that does not
// answer is "unknown", never "no warning".

export type AlertKind = "wind" | "storm" | "thunder" | "rain" | "flood" | "snow" | "ice" | "frost" | "fog" | "heat" | "coast" | "avalanche" | "fire" | "other";
export type AlertLevel = 1 | 2 | 3 | 4;

export const ALERT_KINDS: AlertKind[] = ["wind", "storm", "thunder", "rain", "flood", "snow", "ice", "frost", "fog", "heat", "coast", "avalanche", "fire", "other"];

export const ALERT_ICONS: Record<AlertKind, string> = {
  wind: "mdi:weather-windy",
  storm: "mdi:weather-hurricane",
  thunder: "mdi:weather-lightning",
  rain: "mdi:weather-pouring",
  flood: "mdi:home-flood",
  snow: "mdi:weather-snowy-heavy",
  ice: "mdi:car-traction-control",
  frost: "mdi:snowflake-thermometer",
  fog: "mdi:weather-fog",
  heat: "mdi:sun-thermometer",
  coast: "mdi:waves",
  avalanche: "mdi:landslide-outline",
  fire: "mdi:pine-tree-fire",
  other: "mdi:alert-outline",
};

export interface AlertPart {
  start?: number;
  end?: number;
  text?: string;
}

export interface WeatherAlert {
  /** Stays the same while the warning is changed, as far as that can be told. */
  key: string;
  source: string;
  entity: string;
  kind: AlertKind;
  level: AlertLevel;
  /** How many levels the source has. */
  of: 3 | 4;
  /** The source's own words, untouched. */
  event?: string;
  headline?: string;
  text?: string;
  advice?: string;
  lang?: string;
  start?: number;
  end?: number;
  sent?: number;
  area?: string;
  url?: string;
  /** Two of the same in a row, shown as one. */
  parts?: AlertPart[];
  /** The source reports a warning whose details are missing. */
  unreadable?: boolean;
}

export interface AlertFeed {
  source: string;
  entity: string;
  area?: string;
  state: "ok" | "stale" | "lost";
  /** When the source last answered, where it says so. */
  checked?: number;
  alerts: WeatherAlert[];
  /** Names only its most severe warning. */
  partial?: boolean;
  /** Since when it does not answer. */
  lostSince?: number;
}

/** What a card keeps between readings: a source that drops out takes no warning with it. */
export interface AlertMemory {
  feeds: Map<string, AlertFeed>;
  lost: Map<string, number>;
}
export const newAlertMemory = (): AlertMemory => ({ feeds: new Map(), lost: new Map() });

/** A short gap is not worth a word. */
export const ALERT_LOST_AFTER_MS = 2 * 60_000;

export interface AlertSetup {
  /** Sensors of a supported integration, or with an `alerts` attribute. Found when left out. */
  entities?: string[];
  /** Nothing below counts. */
  min_level?: number;
  kinds_exclude?: AlertKind[];
  /** Minutes without an answer before the data counts as old. */
  stale_after?: number;
}

export const ALERT_STALE_MINUTES = 60;
const MINUTE = 60_000;
const DEAD = new Set(["unavailable", "unknown"]);

type Raw = Record<string, unknown>;
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const time = (v: unknown): number | undefined => {
  const t = typeof v === "string" ? Date.parse(v) : typeof v === "number" ? v * (v < 1e11 ? 1000 : 1) : NaN;
  return Number.isFinite(t) ? t : undefined;
};
const level = (v: unknown, top = 4): AlertLevel => Math.min(top, Math.max(1, Math.round(Number(v)) || 1)) as AlertLevel;
const link = (v: unknown): string | undefined => {
  const s = text(v);
  return s && /^https:\/\//i.test(s) ? s : undefined;
};

/** The first that fits: "Schweres Gewitter mit Orkanböen" is a thunderstorm. */
const WORDS: [AlertKind, RegExp][] = [
  ["thunder", /gewitter|thunder/i],
  ["ice", /glätte|glatteis|eisregen|\bice|icing|freezing rain/i],
  ["snow", /schnee|snow|blizzard/i],
  ["flood", /hochwasser|überflut|flood/i],
  ["rain", /regen|rain/i],
  ["avalanche", /lawine|avalanche/i],
  ["fire", /waldbrand|fire/i],
  ["coast", /sturmflut|küste|coast|surge/i],
  ["fog", /nebel|\bfog/i],
  ["storm", /orkan|hurricane|tornado|extreme.*wind/i],
  ["wind", /böen|wind|sturm|storm|gale/i],
  ["frost", /frost|low[- ]temp|cold/i],
  ["heat", /hitze|wärme|heat|high[- ]temp|\buv/i],
  ["snow", /tauwetter|thaw/i],
];

export function alertKind(...words: (string | undefined)[]): AlertKind {
  for (const word of words) {
    if (!word) continue;
    const hit = WORDS.find(([, re]) => re.test(word));
    if (hit) return hit[0];
  }
  return "other";
}

// ---- Deutscher Wetterdienst ---------------------------------------------------

/**
 * Two sensors for one area. "Current" is not "in force now" but what the DWD
 * calls immediate, often hours ahead, so both are read and the times decide.
 */
export function readDwd(states: (HassEntity | undefined)[], entity: string): AlertFeed {
  const alerts: WeatherAlert[] = [];
  let checked: number | undefined;
  let area: string | undefined;
  let lost = false;
  for (const st of states) {
    if (!st || DEAD.has(st.state)) {
      lost = true;
      continue;
    }
    const a = st.attributes as Raw;
    area ??= text(a.region_name);
    const at = time(a.last_update);
    if (at !== undefined) checked = Math.min(checked ?? at, at);
    const base = { source: "DWD", entity: st.entity_id, of: 4 as const, area: text(a.region_name), lang: "de" };
    let top = 0;
    for (let i = 1; i <= (Number(a.warning_count) || 0); i++) {
      const event = text(a[`warning_${i}_name`]);
      if (event && /^test/i.test(event)) continue;
      const l = level(a[`warning_${i}_level`]);
      top = Math.max(top, l);
      const headline = text(a[`warning_${i}_headline`]);
      alerts.push({
        ...base,
        key: "",
        kind: alertKind(event, headline),
        level: l,
        event,
        headline,
        text: text(a[`warning_${i}_description`]),
        advice: text(a[`warning_${i}_instruction`]),
        start: time(a[`warning_${i}_start`]),
        end: time(a[`warning_${i}_end`]),
        ...(event || headline ? {} : { unreadable: true }),
      });
    }
    if (Number(st.state) > 0 && a.warning_count === undefined) alerts.push({ ...base, key: "", kind: "other", level: level(st.state), unreadable: true });
  }
  return { source: "DWD", entity, area, state: lost ? "lost" : "ok", checked, alerts };
}

// ---- MeteoAlarm --------------------------------------------------------------------

/** "3; orange; Severe". Its own scale has three steps with a warning: yellow, orange, red. */
export function readMeteoAlarm(st: HassEntity | undefined, entity: string): AlertFeed {
  const area = text(st?.attributes?.friendly_name);
  const feed: AlertFeed = { source: "MeteoAlarm", entity, area, state: "ok", alerts: [], partial: true };
  if (!st || DEAD.has(st.state)) return { ...feed, state: "lost" };
  if (st.state !== "on") return feed;
  const a = st.attributes as Raw;
  if (/^cancel/i.test(String(a.message_type ?? ""))) return feed;
  const words = String(a.awareness_level ?? "").toLowerCase();
  const severity = String(a.severity ?? "").toLowerCase();
  const l = /red/.test(words) ? 3 : /orange/.test(words) ? 2 : /yellow/.test(words) ? 1 : severity === "extreme" ? 3 : severity === "severe" ? 2 : 1;
  if (/green/.test(words)) return feed;
  const event = text(a.event);
  const headline = text(a.headline);
  feed.alerts.push({
    key: "",
    source: "MeteoAlarm",
    entity,
    of: 3,
    level: l,
    kind: alertKind(text(a.awareness_type), event, headline),
    event,
    headline,
    text: text(a.description),
    advice: text(a.instruction),
    lang: text(a.language),
    start: time(a.onset) ?? time(a.effective),
    end: time(a.expires),
    sent: time(a.sent),
    area,
    url: link(a.web),
    ...(event || headline || words ? {} : { unreadable: true }),
  });
  return feed;
}

// ---- Switzerland (#235) --------------------------------------------------------------

const COLORS = ["yellow", "orange", "red"];
const SEVERITIES = ["minor", "moderate", "severe"];
const step = (names: string[], v: unknown): AlertLevel => (Math.max(0, names.indexOf(String(v ?? "").toLowerCase())) + 1) as AlertLevel;
const places = (v: unknown): string | undefined => (Array.isArray(v) ? text(v.filter((x) => text(x)).join(", ")) : text(v));
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === "object") : []);

/** MeteoSwiss, by the "Swiss Meteo" integration: what is in force and what is announced. */
export function readSwissMeteo(st: HassEntity | undefined, entity: string): AlertFeed {
  const feed: AlertFeed = { source: "MeteoSwiss", entity, state: "ok", alerts: [] };
  if (!st || DEAD.has(st.state) || !Array.isArray(st.attributes?.warnings)) return { ...feed, state: "lost" };
  feed.alerts = rows(st.attributes.warnings).map((w) => {
    const [event, headline] = [text(w.event), text(w.headline)];
    return {
      key: "",
      source: feed.source,
      entity,
      of: 3,
      level: step(COLORS, w.level),
      kind: alertKind(text(w.type)?.replace(/_/g, " "), event, headline),
      event,
      headline,
      text: text(w.description),
      advice: text(w.instruction),
      start: time(w.onset),
      end: time(w.expires),
      area: places(w.areas),
      url: link(w.web),
      ...(event || headline ? {} : { unreadable: true }),
    };
  });
  return feed;
}

/** Alertswiss, by the "Swiss Public Alerts" integration: not only weather, and without an end. */
export function readAlertswiss(st: HassEntity | undefined, entity: string): AlertFeed {
  const feed: AlertFeed = { source: "Alertswiss", entity, state: "ok", alerts: [] };
  if (!st || DEAD.has(st.state)) return { ...feed, state: "lost" };
  // Without an alert there is no list.
  const list = rows(st.attributes?.alerts);
  if (st.state === "on" && !list.length) list.push({});
  feed.alerts = list.map((w) => {
    const [event, title] = [text(w.event), text(w.title)];
    return {
      key: "",
      source: feed.source,
      entity,
      of: 3,
      level: step(SEVERITIES, w.severity),
      kind: alertKind(event, title),
      event: event ?? title,
      headline: title,
      text: text(w.description),
      advice: Array.isArray(w.instructions) ? text(w.instructions.filter((x) => text(x)).join("\n")) : text(w.instructions),
      start: time(w.published),
      sent: time(w.published),
      area: places(w.areas),
      url: link(w.link),
      ...(event || title ? {} : { unreadable: true }),
    };
  });
  return feed;
}

// ---- Anything else, through a template sensor ------------------------------------------

/** An entity whose `alerts` attribute is a list in the card's own form. */
export function readList(st: HassEntity | undefined, entity: string): AlertFeed {
  const a = (st?.attributes ?? {}) as Raw;
  const source = text(a.source) ?? text(a.friendly_name) ?? entity;
  const feed: AlertFeed = { source, entity, area: text(a.area), state: "ok", checked: time(a.last_update), alerts: [] };
  if (!st || DEAD.has(st.state) || !Array.isArray(a.alerts)) return { ...feed, state: "lost" };
  for (const x of a.alerts as unknown[]) {
    if (!x || typeof x !== "object") continue;
    const r = x as Raw;
    const event = text(r.event);
    const headline = text(r.headline);
    const of = Number(r.of) === 3 ? 3 : 4;
    feed.alerts.push({
      key: "",
      source,
      entity,
      of,
      level: level(r.level, of),
      kind: ALERT_KINDS.includes(r.kind as AlertKind) ? (r.kind as AlertKind) : alertKind(event, headline),
      event,
      headline,
      text: text(r.text),
      advice: text(r.advice),
      lang: text(r.lang),
      start: time(r.start),
      end: time(r.end),
      sent: time(r.sent),
      area: text(r.area) ?? feed.area,
      url: link(r.url),
    });
  }
  return feed;
}

// ---- Which entities ------------------------------------------------------------------------

const platformOf = (hass: HomeAssistant, id: string): string | undefined => (hass.entities?.[id] as { platform?: string } | undefined)?.platform;
const deviceOf = (hass: HomeAssistant, id: string): string | undefined => (hass.entities?.[id] as { device_id?: string } | undefined)?.device_id;
const SUPPORTED = new Set(["dwd_weather_warnings", "meteoalarm"]);
/** These two have many entities; only the one with this translation key lists the warnings. */
const ONE_OF_MANY: Record<string, string> = { swiss_meteo: "warning_level", swiss_public_alerts: "home_affected" };

/** The sensors of supported integrations. Never by name: those are translated and renamed. */
export function findAlertEntities(hass: HomeAssistant): string[] {
  return Object.keys(hass.entities ?? {}).filter((id) => {
    const e = hass.entities![id] as { platform?: string; hidden?: boolean; translation_key?: string };
    if (!e?.platform || e.hidden) return false;
    return SUPPORTED.has(e.platform) || (!!e.translation_key && ONE_OF_MANY[e.platform] === e.translation_key);
  });
}

/** What is read as one: the two DWD sensors of an area, everything else alone. */
export function alertSources(hass: HomeAssistant, setup: AlertSetup): { platform?: string; ids: string[] }[] {
  const groups = new Map<string, { platform?: string; ids: string[] }>();
  const chosen = setup.entities?.length ? setup.entities : findAlertEntities(hass);
  const all = findAlertEntities(hass);
  for (const id of chosen) {
    const platform = platformOf(hass, id);
    const device = deviceOf(hass, id);
    if (platform === "dwd_weather_warnings" && device) {
      // One of the two is enough to name: half of the DWD would be a trap.
      if (!groups.has(device)) groups.set(device, { platform, ids: all.filter((x) => deviceOf(hass, x) === device && platformOf(hass, x) === platform) });
      const g = groups.get(device)!;
      if (!g.ids.includes(id)) g.ids.push(id);
    } else if (!groups.has(id)) groups.set(id, { platform, ids: [id] });
  }
  return [...groups.values()];
}

/** Every entity the warnings depend on. */
export function alertEntities(hass: HomeAssistant, setup: AlertSetup): string[] {
  return alertSources(hass, setup).flatMap((g) => g.ids);
}

function readFeed(hass: HomeAssistant, g: { platform?: string; ids: string[] }): AlertFeed {
  const states = g.ids.map((id) => hass.states[id]);
  const st = states[0];
  // Without the registry the attributes tell.
  if (g.platform === "dwd_weather_warnings" || (st && "warning_count" in (st.attributes ?? {}))) return readDwd(states, g.ids[0]);
  if (g.platform === "meteoalarm" || (st && "awareness_level" in (st.attributes ?? {}))) return readMeteoAlarm(st, g.ids[0]);
  if (g.platform === "swiss_meteo" || (st && !g.platform && Array.isArray(st.attributes?.warnings))) return readSwissMeteo(st, g.ids[0]);
  if (g.platform === "swiss_public_alerts" || (st && !g.platform && "alert_count" in (st.attributes ?? {}))) return readAlertswiss(st, g.ids[0]);
  return readList(st, g.ids[0]);
}

// ---- Together ----------------------------------------------------------------------------------

export const alertLive = (w: WeatherAlert, now: number): boolean => (w.start ?? 0) <= now && (w.end === undefined || w.end > now);
/** Only these fill their surface: something has to be done now. */
export const alertLoud = (w: WeatherAlert, now: number): boolean => w.level >= 3 && alertLive(w, now);

const sameThing = (a: WeatherAlert, b: WeatherAlert): boolean => a.source === b.source && a.area === b.area && a.kind === b.kind && a.event === b.event && a.level === b.level;

/** Two of the same back to back, which the DWD often sends, become one with two parts. */
function joinRows(list: WeatherAlert[]): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  for (const w of [...list].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))) {
    const i = out.findIndex((x) => !x.unreadable && sameThing(x, w) && x.end !== undefined && w.start !== undefined && w.start - x.end <= 30 * MINUTE);
    if (i < 0) {
      out.push(w);
      continue;
    }
    const x = out[i];
    const part = ({ start, end, text: t }: WeatherAlert): AlertPart => ({ start, end, text: t });
    const end = w.end === undefined ? undefined : Math.max(x.end!, w.end);
    out[i] = { ...x, end, parts: [...(x.parts ?? [part(x)]), part(w)] };
  }
  return out;
}

/** The same warning from two sources: the same kind, and at least half of the shorter one in common. */
function joinSources(list: WeatherAlert[]): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  for (const w of list) {
    const i = out.findIndex((x) => {
      if (x.source === w.source || x.kind !== w.kind || x.kind === "other") return false;
      const [a0, a1, b0, b1] = [x.start ?? 0, x.end ?? Infinity, w.start ?? 0, w.end ?? Infinity];
      const shared = Math.min(a1, b1) - Math.max(a0, b0);
      const shorter = Math.min(a1 - a0, b1 - b0);
      return shared > 0 && (shorter === Infinity || shared >= shorter / 2);
    });
    if (i < 0) {
      out.push(w);
      continue;
    }
    const x = out[i];
    const rich = (w.text?.length ?? 0) + (w.advice?.length ?? 0) > (x.text?.length ?? 0) + (x.advice?.length ?? 0) ? w : x;
    const high = w.level > x.level ? w : x;
    out[i] = { ...rich, level: high.level, of: high.of, source: `${x.source}, ${w.source}` };
  }
  return out;
}

export interface AlertReading {
  feeds: AlertFeed[];
  /** Most severe first, then what is in force, then what begins first. */
  alerts: WeatherAlert[];
  /** Left out by `min_level` or `kinds_exclude`. */
  below: number;
}

/** Out long enough to say so. */
export const feedGone = (f: AlertFeed, now: number): boolean => f.state === "lost" && now - (f.lostSince ?? 0) >= ALERT_LOST_AFTER_MS;

export function readAlerts(hass: HomeAssistant, setup: AlertSetup, now: number, memory?: AlertMemory): AlertReading {
  const stale = Math.max(1, setup.stale_after ?? ALERT_STALE_MINUTES) * MINUTE;
  const feeds = alertSources(hass, setup).map((g) => {
    let f = readFeed(hass, g);
    if (f.state === "lost") {
      const down = g.ids.map((id) => hass.states[id]).find((st) => st && DEAD.has(st.state));
      const since = down ? Date.parse(down.last_changed) : NaN;
      const lostSince = Number.isFinite(since) ? since : (memory?.lost.get(f.entity) ?? now);
      memory?.lost.set(f.entity, lostSince);
      const was = memory?.feeds.get(f.entity);
      f = { ...f, lostSince, area: f.area ?? was?.area, checked: f.checked ?? was?.checked, alerts: f.alerts.length ? f.alerts : (was?.alerts.map((w) => ({ ...w })) ?? []) };
    } else {
      memory?.lost.delete(f.entity);
      memory?.feeds.set(f.entity, f);
    }
    return f.state === "ok" && f.checked !== undefined && now - f.checked > stale ? { ...f, state: "stale" as const } : f;
  });
  const live = feeds.flatMap((f) => f.alerts).filter((w) => w.end === undefined || w.end > now);
  // One warning for two places, home and where a person is, is still one.
  const same = (w: WeatherAlert): string => JSON.stringify([w.source, w.area, w.kind, w.event, w.level, w.start, w.end, w.text]);
  const once = live.filter((w, i) => w.unreadable || live.findIndex((x) => same(x) === same(w)) === i);
  const all = joinSources(joinRows(once));
  const wanted = all.filter((w) => w.level >= (setup.min_level ?? 1) && !setup.kinds_exclude?.includes(w.kind));
  const seen = new Map<string, number>();
  for (const w of [...wanted].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))) {
    const base = `${w.entity}|${w.area ?? ""}|${w.kind}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    w.key = `${base}|${n}`;
  }
  wanted.sort((a, b) => b.level - a.level || Number(alertLive(b, now)) - Number(alertLive(a, now)) || (a.start ?? 0) - (b.start ?? 0));
  return { feeds, alerts: wanted, below: all.length - wanted.length };
}

/** When something here changes without Home Assistant saying so. */
export function nextAlertChange(r: AlertReading, setup: AlertSetup, now: number): number | undefined {
  const stale = Math.max(1, setup.stale_after ?? ALERT_STALE_MINUTES) * MINUTE;
  const times = [...r.alerts.flatMap((w) => [w.start, w.end]), ...r.feeds.map((f) => (f.checked === undefined ? undefined : f.checked + stale + 1000)), ...r.feeds.map((f) => (f.lostSince === undefined ? undefined : f.lostSince + ALERT_LOST_AFTER_MS))];
  return times.reduce<number | undefined>((next, t) => (t !== undefined && t > now && (next === undefined || t < next) ? t : next), undefined);
}

// ---- What to do ----------------------------------------------------------------------------------

export interface AlertAdvice {
  todo: string[];
  danger: string[];
  /** What did not fit the pattern, as it came. */
  rest?: string;
}

const points = (s: string): string[] =>
  s
    .split(/;\s*/)
    .map((x) => x.trim().replace(/\.$/, ""))
    .filter(Boolean);
const upper = (x: string): string => x[0].toUpperCase() + x.slice(1);

/** "Gefahr durch: a; b. Handlungsempfehlungen: c; d". Without that pattern the text stays whole. */
export function splitAdvice(advice: string | undefined): AlertAdvice {
  if (!advice) return { todo: [], danger: [] };
  const m = /^(?:(?:Gefahr(?:en)? durch|Hinweis auf):\s*([\s\S]*?))?\s*Handlungsempfehlungen:\s*([\s\S]+)$/i.exec(advice);
  return m ? { danger: points(m[1] ?? "").map((x, i) => (i ? x : upper(x))), todo: points(m[2]).map(upper) } : { todo: [], danger: [], rest: advice };
}

const SMALL = new Set(["und", "mit", "von", "vor", "durch", "bei", "in", "im", "der", "die", "das", "oder", "and", "with", "of"]);
const ADJECTIVE = /^(schwere[srnm]?|starke[srnm]?|strenge[srnm]?|extreme[srnm]?|heftige[srnm]?|ergiebige[srnm]?|orkanartige[srnm]?|leichte[srnm]?|extrem|markante[srnm]?)$/;

/** "SCHWERE STURMBÖEN" as one would write it: "Schwere Sturmböen". */
export function calmCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i && (SMALL.has(w) || ADJECTIVE.test(w)) ? w : w.replace(/(^|[-/(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())))
    .join(" ");
}

// ---- Hidden by a person, until the warning changes ----------------------------------------------------

export interface HiddenAlert {
  level: number;
  start?: number;
  end?: number;
}
export type HiddenAlerts = Record<string, HiddenAlert[]>;

const hideKey = (w: WeatherAlert): string => `${w.entity}|${w.area ?? ""}|${w.kind}`;
const near = (a?: number, b?: number): boolean => (a === undefined || b === undefined ? a === b : Math.abs(a - b) <= 30 * MINUTE);
const matches = (h: HiddenAlert, w: WeatherAlert): boolean => h.level === w.level && near(h.start, w.start) && near(h.end, w.end);

/** Level 3 and 4 cannot be hidden, whatever was stored. */
export const canHide = (w: WeatherAlert): boolean => w.level < 3 && !w.unreadable;
export const isHidden = (hidden: HiddenAlerts, w: WeatherAlert): boolean => canHide(w) && !!hidden[hideKey(w)]?.some((h) => matches(h, w));

export function hideAlert(hidden: HiddenAlerts, w: WeatherAlert, now: number): HiddenAlerts {
  const k = hideKey(w);
  return pruneHiddenAlerts({ ...hidden, [k]: [...(hidden[k] ?? []).filter((h) => !matches(h, w)), { level: w.level, start: w.start, end: w.end }] }, now);
}

export function showAlert(hidden: HiddenAlerts, w: WeatherAlert): HiddenAlerts {
  const k = hideKey(w);
  const { [k]: list = [], ...rest } = hidden;
  const left = list.filter((h) => !matches(h, w));
  return left.length ? { ...rest, [k]: left } : rest;
}

/** What has ended is forgotten; one without an end after a month. */
export function pruneHiddenAlerts(hidden: HiddenAlerts, now: number): HiddenAlerts {
  const out: HiddenAlerts = {};
  for (const [k, list] of Object.entries(hidden ?? {})) {
    if (!Array.isArray(list)) continue;
    const left = list.filter((h) => h && (h.end ?? (h.start ?? now) + 30 * 86_400_000) > now);
    if (left.length) out[k] = left;
  }
  return out;
}
