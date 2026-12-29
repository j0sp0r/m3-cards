import { LitElement, html, svg, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import type { HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3AirQualityCardConfig } from "./types";
import {
  AIR_AMPLITUDE,
  AIR_CO2_TOO_LOW,
  AIR_GRAPH_HEIGHT,
  AIR_GRAPH_STEP,
  AIR_HOURS,
  AIR_LOBES,
  AIR_MAX_ROOMS,
  AIR_SHAPE,
  AIR_SHAPE_SLIM,
  AIR_SLIM,
  AIR_TILT,
  AIR_TURN,
  AIR_WIDE,
  AIR_WIDER,
  CARD_VERSION,
  DEFAULT_AIR_ICON,
  DEFAULT_AIR_RADIUS,
  resolveCornerRadius,
} from "./const";
import { localize, localizeCount, type TranslationKey } from "./localize";
import {
  airAdvice,
  airPlaces,
  byWorst,
  coAlarm,
  coLimits,
  coSilent,
  hourLevels,
  levelSince,
  readAirRoom,
  readOutside,
  uses112,
  type AirAdvice,
  type AirKind,
  type AirLevel,
  type AirMemory,
  type AirOutside,
  type AirPlace,
  type AirRoom,
  type AirValue,
  type AirVerb,
  type CoAlarm,
} from "./shared/air-quality";
import { shouldAnimate } from "./shared/animation";
import { moveBlocks, snapBlocks, type BlockShots } from "./shared/block-motion";
import { CardFold } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, tintInk, tintOn } from "./shared/color-config";
import { CompactCard, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { openEntityDetail } from "./shared/entity-detail";
import type { SeriesPoint } from "./shared/entity-history";
import { errorNotice } from "./shared/error-text";
import { foldArrowStyles } from "./shared/fold-arrow";
import { foldMark, foldedRowStyles } from "./shared/folded-row";
import { formatClock, formatNumber, formatSpanParts } from "./shared/formatting";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { loadEditor } from "./shared/load-editor";
import { springTransition } from "./shared/motion";
import { appendLive, curveRuns, graphScale, numericOf, stepMeans } from "./shared/multi-graph";
import { fetchTempSeries } from "./shared/multi-history";
import { lobedPath } from "./shared/shapes";
import { discoveryChangeMatters } from "./shared/should-update";
import { SLIDER_TOUCH_ACTION } from "./shared/slider-intent";
import { monotonePath } from "./shared/smooth-path";
import { showSnackbar } from "./shared/snackbar";
import { subscribeStateHistory, type StateSegment } from "./shared/state-timeline";
import { stopSwipe } from "./shared/swipe";
import { TemplatedCard } from "./shared/templated-card";
import { PALETTE, TINT } from "./shared/tokens";
import { VisibleTicker } from "./shared/visible-ticker";
import { lerpStep } from "./shared/wave";

console.info(
  `%c M3-AIR-QUALITY-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #81c784; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #81c784; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
/** By level: good, moderate, bad. */
const TONES = [PALETTE.ok, PALETTE.solar, PALETTE.heat] as const;
const HOUR = 3_600_000;
const DAY_HOURS = 24;
/** A mean over fewer days than this is not one to judge radon by. */
const RADON_MIN_DAYS = 2;
const RADON_DAYS = 7;

const ICONS: Record<AirVerb, string> = {
  good: "mdi:check",
  now: "mdi:window-open-variant",
  soon: "mdi:window-open-variant",
  short: "mdi:window-open-variant",
  later: "mdi:weather-sunny",
  often: "mdi:calendar-refresh-outline",
  keep_shut: "mdi:window-closed-variant",
  shut: "mdi:window-closed-variant",
  can_shut: "mdi:check",
  airing: "mdi:window-open-variant",
  better: "mdi:trending-down",
  wider: "mdi:window-open-variant",
  purify: "mdi:air-purifier",
  purifying: "mdi:air-purifier",
  source: "mdi:magnify",
  unrated: "mdi:counter",
  stale: "mdi:clock-alert-outline",
  none: "mdi:help",
};
const KIND_NAMES: Partial<Record<AirKind, string>> = {
  carbon_dioxide: "CO₂",
  pm1: "PM1",
  pm4: "PM4",
  pm10: "PM10",
  volatile_organic_compounds: "VOC",
  volatile_organic_compounds_parts: "VOC",
  nitrogen_dioxide: "NO₂",
  aqi: "AQI",
  carbon_monoxide: "CO",
};

interface Seen {
  hass?: HomeAssistant;
  config?: M3AirQualityCardConfig;
  at: number;
  rooms: AirRoom[];
  outside: AirOutside;
  alarm?: CoAlarm;
}

/**
 * The air of every room, and what to do about it. The worst reading of a room
 * decides. "Air the room" is said only where fresh air helps, and carbon
 * monoxide is danger, never comfort: it cannot be folded away.
 */
@customElement("m3-air-quality-card")
export class M3AirQualityCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3AirQualityCardConfig;
  /** The chosen room, by key; without one the worst is shown. */
  @state() private _sel?: string;
  @state() private _open = false;
  /** The chosen value of the opened room, by entity. */
  @state() private _val?: string;
  @state() private _all = false;
  @state() private _scrub?: number;
  @state() private _w = 0;
  /** Counts what the recorder has answered. */
  @state() private _reads = 0;
  @state() private _windows: Map<string, StateSegment[]> = new Map();

  private readonly _compact = new CompactCard(this, () => this._config);
  private readonly _fold = new CardFold(this, "m3-air-folded", () => this._calls);
  private readonly _clock = new VisibleTicker(this, () => this.requestUpdate());
  private readonly _motion = new VisibleTicker(this, () => this._frame());
  private readonly _memory: AirMemory = { levels: new Map(), means: new Map() };
  private readonly _past = new Map<string, SeriesPoint[]>();
  private readonly _asked = new Set<string>();
  private readonly _hours = new Map<string, (number | null)[]>();
  private readonly _amps = new Map<string, number>();
  private _hoursOf = "";
  private _radonOf = "";
  private _places: AirPlace[] = [];
  private _placesOf: unknown[] = [];
  private _order: string[] = [];
  private _seen?: Seen;
  private _moving = false;
  private _turn = 0;
  private _last = 0;
  private _shape = "";
  private _shots?: BlockShots;
  private _resize?: ResizeObserver;
  private _windowsOf = "";
  private _stopWindows?: () => void;

  public static getStubConfig(): M3AirQualityCardConfig {
    return { type: "custom:m3-air-quality-card", glass_background: true };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-air-quality-card-editor"));
    return document.createElement("m3-air-quality-card-editor") as unknown as LovelaceCardEditor;
  }

  public setConfig(config: M3AirQualityCardConfig): void {
    if (config.rooms !== undefined && !Array.isArray(config.rooms)) throw new Error(localize("config_air_rooms", this._language));
    this._config = { glass_background: true, animation: "auto", ...config };
    this._placesOf = [];
    this._memory.levels.clear();
    this._forgetPast();
    this._fold.configure(config, config.name ?? "");
  }

  public getCardSize(): number {
    return this._compact.masonrySize(this._fold.folded ? 1 : 6);
  }

  public getGridOptions(): LovelaceGridOptions {
    const options = this._compact.gridOptions({ columns: "full", rows: "auto", min_rows: 1 });
    return this._config?.size === "pill" ? { ...options, columns: 6 } : options;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const c = this._config;
    if (!c || !this.hass) return true;
    const before = changed.get("hass") as HomeAssistant | undefined;
    if (before && (before.entities !== this.hass.entities || before.areas !== this.hass.areas)) return true;
    return discoveryChangeMatters(changed, this.hass, [
      ...this._places.flatMap((p) => [...p.sensors.map((s) => s.entity), ...p.windows, ...p.detectors, p.purifier]),
      ...Object.values(c.outdoor ?? {}),
      c.collapse_state_entity,
    ]);
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize = new ResizeObserver(() => this._measure());
    this._resize.observe(this);
    this._clock.setCadence("minute");
    this._clock.connect();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._clock.disconnect();
    this._motion.disconnect();
    this._moving = false;
    this._forgetPast();
  }

  /** What was read has a gap from the moment nobody listens. */
  private _forgetPast(): void {
    this._past.clear();
    this._asked.clear();
    this._hours.clear();
    this._hoursOf = "";
    this._radonOf = "";
    this._stopWindows?.();
    this._stopWindows = undefined;
    this._windowsOf = "";
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hass || !this._config) return;
    if (changed.has("hass")) this._follow();
    const shape = this._shapeOf();
    this._shots = undefined;
    // Folding has its own movement.
    if (this._shape && this._shape !== shape && this._shape.split("|")[0] === this._folding) this._shots = snapBlocks(this, shouldAnimate(this._config.animation));
    this._shape = shape;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._measure();
    if (this._shots) moveBlocks(this, this._shots);
    this._shots = undefined;
    this._drive();
    if (!this.hass || !this._config || !this.isConnected) return;
    void this._readPast();
    void this._readDay();
    void this._readRadon();
    this._watchWindows();
  }

  private _measure(): void {
    const inner = this.renderRoot.querySelector<HTMLElement>(".card-inner:not(.compact)");
    if (!inner) return;
    const pad = getComputedStyle(inner);
    const w = Math.round(inner.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight));
    if (w > 0 && w !== this._w) this._w = w;
  }

  // ---- What Home Assistant knows ----------------------------------------------

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }

  private get _folding(): string {
    return `${this._fold.folded}${this._compact.size ?? ""}`;
  }

  private get _layout(): "rooms" | "list" | "day" {
    const l = this._config?.layout;
    return l === "list" || l === "day" ? l : "rooms";
  }

  private _read(): Seen {
    const [hass, config, now] = [this.hass, this._config, Date.now()];
    const seen = this._seen;
    if (seen && seen.hass === hass && seen.config === config && now - seen.at < 200) return seen;
    if (!hass || !config) return { at: now, rooms: [], outside: { values: {} } };
    // Who is where changes with the registries, or when an entity comes or goes.
    const of = [hass.entities, hass.devices, hass.areas, config, Object.keys(hass.states).length];
    if (!this._places.length || of.some((x, i) => x !== this._placesOf[i])) {
      this._placesOf = of;
      this._places = airPlaces(hass, config);
    }
    const rooms = this._places.map((p) => readAirRoom(hass, p, config, this._memory, now));
    const next: Seen = { hass, config, at: now, rooms, outside: readOutside(hass, config), alarm: coAlarm(hass, rooms, config) };
    this._seen = next;
    return next;
  }

  /** Rooms with something to breathe in; one that only holds a detector is not listed. */
  private get _rooms(): AirRoom[] {
    return this._read().rooms.filter((r) => r.values.length);
  }

  /** The worst first. While a room is open they stay where they are. */
  private get _sorted(): AirRoom[] {
    const rooms = this._rooms;
    if (this._open && this._order.length) return [...rooms].sort((a, b) => this._order.indexOf(a.key) - this._order.indexOf(b.key));
    const sorted = [...rooms].sort(byWorst);
    this._order = sorted.map((r) => r.key);
    return sorted;
  }

  private get _current(): AirRoom | undefined {
    return this._rooms.find((r) => r.key === this._sel) ?? this._sorted[0];
  }

  private get _calls(): boolean {
    const { alarm } = this._read();
    return !!alarm || this._rooms.some((r) => !!r.level);
  }

  private _advice(r: AirRoom): AirAdvice {
    const { outside } = this._read();
    return airAdvice(r, outside, this._config!, { steps: r.lead && this._past.get(r.lead.entity) });
  }

  // ---- The recorder ------------------------------------------------------------

  private get _span(): number {
    return ([6, 12, 24].includes(Number(this._config?.hours)) ? Number(this._config!.hours) : AIR_HOURS) * HOUR;
  }

  /** Every new state goes on the end of what was read. */
  private _follow(): void {
    const from = Date.now() - this._span - HOUR;
    for (const [id, steps] of this._past) {
      const st = this.hass!.states[id];
      if (!st) continue;
      const v = numericOf(st.state);
      const factor = this._factorOf(id);
      const next = appendLive(steps, Date.parse(st.last_updated), v === null ? null : v * factor);
      if (next === steps) continue;
      const first = next.length > 400 ? next.findIndex((p) => p.t >= from) : 0;
      this._past.set(id, first > 1 ? next.slice(first - 1) : next);
    }
  }

  private _factorOf(id: string): number {
    for (const r of this._read().rooms) for (const v of r.values) if (v.entity === id) return v.factor;
    return 1;
  }

  /** Only of rooms that are not good or have a window open, and of the opened one. */
  private async _readPast(): Promise<void> {
    if (this._fold.folded && !this._compact.size) return;
    const open = this._open && !this._compact.size ? this._current : undefined;
    const ids = this._rooms
      .flatMap((r) => (r === open ? r.values.filter((v) => v.value !== undefined).map((v) => v.entity) : r.lead && (r.level || r.openSince !== undefined) ? [r.lead.entity] : []))
      .filter((id) => !this._asked.has(id));
    if (!ids.length) return;
    ids.forEach((id) => this._asked.add(id));
    const hass = this.hass!;
    const series = await fetchTempSeries(hass, ids, this._span, 48 * HOUR);
    // Forgotten meanwhile: whoever asks next reads it again.
    if (!this.isConnected || ids.some((id) => !this._asked.has(id))) return;
    for (const id of ids) {
      const factor = this._factorOf(id);
      this._past.set(id, (series.get(id)?.steps ?? []).map((p) => ({ t: p.t, v: p.v === null ? null : p.v * factor })));
    }
    this._follow();
    this._reads++;
  }

  private async _readDay(): Promise<void> {
    if (this._layout !== "day" || this._fold.folded || this._compact.size) return;
    const ids = this._rooms.flatMap((r) => r.values.filter((v) => v.limits && v.kind !== "radon").map((v) => v.entity));
    const end = new Date().setMinutes(0, 0, 0) + HOUR;
    const key = `${end}:${ids.join()}`;
    if (!ids.length || key === this._hoursOf) return;
    this._hoursOf = key;
    const start = end - DAY_HOURS * HOUR;
    const now = Date.now();
    const series = await fetchTempSeries(this.hass!, ids, now - start, 0, now);
    if (this._hoursOf !== key) return;
    for (const id of ids) {
      const factor = this._factorOf(id);
      this._hours.set(id, stepMeans(series.get(id)?.steps ?? [], start, end, DAY_HOURS).map((v) => (v === null ? null : v * factor)));
    }
    this._reads++;
  }

  private async _readRadon(): Promise<void> {
    const ids = this._read().rooms.flatMap((r) => r.values.filter((v) => v.kind === "radon").map((v) => v.entity));
    const key = ids.length ? `${new Date().toDateString()}:${ids.join()}` : "";
    if (key === this._radonOf) return;
    this._radonOf = key;
    if (!ids.length) return;
    const now = Date.now();
    const days = RADON_DAYS * DAY_HOURS;
    const series = await fetchTempSeries(this.hass!, ids, days * HOUR, 48 * HOUR, now);
    if (this._radonOf !== key) return;
    for (const id of ids) {
      const hours = stepMeans(series.get(id)?.steps ?? [], now - days * HOUR, now, days).filter((v): v is number => v !== null);
      if (hours.length >= RADON_MIN_DAYS * DAY_HOURS) this._memory.means.set(id, (hours.reduce((a, b) => a + b, 0) / hours.length) * this._factorOf(id));
    }
    this._seen = undefined;
    this._reads++;
  }

  private _watchWindows(): void {
    const r = this._open && !this._fold.folded && !this._compact.size ? this._current : undefined;
    const key = r?.windows.length ? `${r.windows.join()}:${this._span}` : "";
    if (key === this._windowsOf) return;
    this._stopWindows?.();
    this._windowsOf = key;
    this._stopWindows = key ? subscribeStateHistory(this.hass!, r!.windows, this._span, (all) => (this._windows = all)) : undefined;
  }

  // ---- Words ----------------------------------------------------------------

  private _length(ms: number): string {
    return formatSpanParts(ms, this._language)[0].replace(/ /g, "\u00a0");
  }

  private _kind(kind: AirKind): string {
    if (kind === "pm25") return this._t("air_k_pm25");
    return KIND_NAMES[kind] ?? this._t(`air_k_${kind}` as TranslationKey);
  }

  /** As it reads in a sentence: "fine dust" rather than "PM2.5". */
  private _prose(kind: AirKind): string {
    return kind === "pm25" || kind === "pm10" ? this._t("air_dust") : this._kind(kind);
  }

  private _num(n: number, factor = 1): string {
    const shown = n / factor;
    const digits = (factor !== 1 && Math.abs(shown) < 10) || (Math.abs(shown) < 10 && shown % 1 !== 0) ? 1 : 0;
    return formatNumber(this._language, shown, { maximumFractionDigits: factor > 100 && shown < 1 ? 2 : digits });
  }

  /** In the sensor's own unit. */
  private _figure(v: AirValue, base = v.value): string {
    return base === undefined ? "–" : this._num(base, v.factor);
  }

  private _full(v: AirValue, base = v.value): string {
    return `${this._figure(v, base)}${v.unit && base !== undefined ? `\u202f${v.unit}` : ""}`;
  }

  private _state(kind: AirKind, level: AirLevel): string {
    if (kind === "voc_index" && level) return this._t("air_more_gases");
    return this._t(`air_is_${level}` as TranslationKey, { kind: this._prose(kind) });
  }

  private _verb(a: AirAdvice): string {
    return this._t(`air_v_${a.verb}` as TranslationKey);
  }

  /** A number stays with its unit. */
  private _why(r: AirRoom, a: AirAdvice): string {
    return this._reason(r, a).replace(/(\d) (?=\p{L})/gu, "$1\u00a0");
  }

  private _reason(r: AirRoom, a: AirAdvice): string {
    const kind = a.kind ? this._prose(a.kind) : "";
    const open = r.openSince === undefined ? "" : this._length(Math.max(60_000, Date.now() - r.openSince));
    switch (a.reason) {
      case "level": {
        const text = this._state(a.kind!, a.level!);
        const since = a.level && a.kind !== "radon" ? levelSince(this._past.get(r.lead!.entity), r.lead!.limits, a.level, Date.now()) : undefined;
        return since === undefined || Date.now() - since < 60_000 ? text : this._t("air_for", { text, t: this._length(Date.now() - since) });
      }
      case "highest":
        return this._t("air_r_highest", { kind: this._kind(a.kind!) });
      case "open_good":
      case "open":
        return this._t(`air_r_${a.reason}`, { t: open });
      case "falling":
      case "steady":
        return this._t(`air_r_${a.reason}`, { kind, t: open });
      case "falling_until":
        return this._t("air_r_falling_until", { kind, n: String(a.n) });
      case "more_outside":
      case "not_with_outside":
      case "same_outside":
        return this._t(`air_r_${a.reason}`, { kind, v: `${this._num(a.n!)}\u202fµg/m³` });
      case "dirty_outside":
        return this._t("air_r_dirty_outside", { kind, v: `${this._num(a.n!)}\u202fµg/m³` });
      case "temperature":
        return `${this._state(a.kind!, a.level!)}. ${this._t("air_r_temperature", { t: this._degrees(a.n!) })}`;
      case "no_outside":
        return `${this._state(a.kind!, a.level!)}. ${this._t("air_r_no_outside")}`;
      case "last_value":
        return this._t("air_r_last_value", { t: this._length(Date.now() - a.n!) });
      default:
        return this._t(`air_r_${a.reason}` as TranslationKey);
    }
  }

  /** A temperature in the unit this home reads. */
  private _degrees(celsius: number): string {
    const unit = this.hass?.config?.unit_system?.temperature ?? "°C";
    return `${formatNumber(this._language, unit.includes("F") ? (celsius * 9) / 5 + 32 : celsius, { maximumFractionDigits: 0 })}\u202f${unit}`;
  }

  private _line(folded = this._fold.folded): string {
    const { alarm, rooms: all } = this._read();
    const rooms = this._rooms;
    if (alarm) return this._t(alarm.severe ? "air_co_danger" : "air_co_raised");
    if (coSilent(this.hass!, all)) return this._t("air_co_silent");
    if (!rooms.length) return this._t(all.length ? "air_co_quiet" : "air_none");
    const worst = this._sorted[0];
    const bad = rooms.filter((r) => r.level).length;
    const mute = rooms.filter((r) => r.level === undefined).length;
    if (mute === rooms.length) return rooms.length === 1 ? worst.name : this._t(rooms.some((r) => r.values.some((v) => !v.trouble)) ? "air_v_unrated" : "air_no_values");
    if (folded) {
      const first = [...rooms].sort(byWorst)[0];
      return bad ? `${first.name}: ${this._verb(this._advice(first))}` : this._goodLine(rooms.length, mute);
    }
    if (rooms.length === 1) return worst.name;
    const text = bad ? this._t("air_some_bad", { n: String(bad), total: String(rooms.length) }) : this._goodLine(rooms.length, mute);
    return bad && mute ? `${text} · ${this._t("air_silent", { n: String(mute) })}` : text;
  }

  private _goodLine(rooms: number, mute: number): string {
    if (rooms === 1) return this._t("air_good");
    return mute ? `${localizeCount("air_n_good", rooms - mute, this._language)} · ${this._t("air_silent", { n: String(mute) })}` : this._t("air_all_good");
  }

  // ---- Acting -----------------------------------------------------------------

  private _pick(r: AirRoom): void {
    if (this._current?.key !== r.key) this._val = undefined;
    this._sel = r.key;
  }

  private _toggle(r: AirRoom): void {
    const same = this._open && this._current?.key === r.key;
    this._sel = r.key;
    this._val = undefined;
    this._open = !same;
  }

  /** A second tap on the chosen value opens its own page. */
  private _choose(v: AirValue, chosen: boolean): void {
    if (chosen) openEntityDetail(this, v.entity);
    else this._val = v.entity;
  }

  private async _purify(r: AirRoom): Promise<void> {
    try {
      await this.hass!.callService("homeassistant", r.purifying ? "turn_off" : "turn_on", {}, { entity_id: r.purifier! });
    } catch (e) {
      showSnackbar({ ...errorNotice(this._t("air_not_switched"), e, this._language), tone: "error" });
    }
  }

  // ---- The marks ---------------------------------------------------------------

  /** What decides which blocks there are and how tall they stand. */
  private _shapeOf(): string {
    const { alarm } = this._read();
    const cur = this._current;
    const fans = this._rooms.map((r) => (this._showsFan(r) ? 1 : 0)).join("");
    return [this._folding, this._layout, alarm ? (alarm.severe ? 2 : 1) : 0, this._open ? cur?.key : "", this._open ? this._val : "", this._all, fans, this._rooms.length, cur ? this._advice(cur).verb : "", this._open && !!this._past.get(this._shown(cur)?.entity ?? "")].join("|");
  }

  private _drive(): void {
    const animate = shouldAnimate(this._config?.animation);
    const moves = this._shapes(animate ? 0 : 1);
    const wanted = animate && moves;
    if (wanted === this._moving) return;
    this._moving = wanted;
    this._last = 0;
    this._motion.setCadence("frame");
    if (wanted) this._motion.connect();
    else this._motion.disconnect();
  }

  private _frame(): void {
    const now = performance.now();
    const dt = this._last ? Math.min(0.05, (now - this._last) / 1000) : 0;
    this._last = now;
    this._turn += AIR_TURN * dt;
    if (this._shapes(1 - Math.exp(-8 * dt))) return;
    this._moving = false;
    this._motion.disconnect();
  }

  /** Draws every mark, `step` of the way to its edge; true while one still moves. */
  private _shapes(step: number): boolean {
    let moves = false;
    for (const p of this.renderRoot.querySelectorAll<SVGPathElement>("path[data-mark]")) {
      const size = Number(p.dataset.size);
      const to = AIR_AMPLITUDE[Number(p.dataset.level)] ?? 0;
      const id = p.dataset.mark!;
      let amp = this._amps.get(id) ?? to;
      amp = Math.abs(amp - to) < 0.001 ? to : lerpStep(amp, to, step);
      this._amps.set(id, amp);
      const turns = p.hasAttribute("data-works") && to > 0;
      if (amp !== to || turns) moves = true;
      p.setAttribute("d", lobedPath(size / 2, size / 2, (size / 2 - 1) / (1 + amp), AIR_LOBES, amp, AIR_TILT + (turns ? this._turn : 0)));
    }
    return moves;
  }

  private _mark(r: AirRoom, a: AirAdvice, size: number, body: TemplateResult, cls = ""): TemplateResult {
    const level = r.level ?? "x";
    return html`<span class="mark ${cls} m-${level}" style=${`width: ${size}px; height: ${size}px`}>
      <svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><path data-mark=${cls + r.key} data-size=${size} data-level=${r.level ?? -1} ?data-works=${a.works === true}></path></svg>${body}
    </span>`;
  }

  /** The same edge, small: says the level without its colour. */
  private _sign(level: AirLevel | undefined): TemplateResult | typeof nothing {
    if (level === undefined) return nothing;
    const amp = AIR_AMPLITUDE[level];
    return html`<svg class="sign" viewBox="0 0 14 14" aria-hidden="true"><path class="s-${level}" d=${lobedPath(7, 7, 6.6 / (1 + amp), AIR_LOBES, amp, AIR_TILT)}></path></svg>`;
  }

  // ---- Render --------------------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const { alarm, rooms: all } = this._read();
    const rooms = this._rooms;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_AIR_RADIUS, cfg.corners);
    const worst = Math.max(-1, ...rooms.map((r) => r.level ?? -1));
    const tone = alarm ? TONES[alarm.severe ? 2 : 1] : worst > 0 ? TONES[worst] : undefined;
    const cssVars = this._colors(tone, textColorCss, secondaryTextColorCss);
    const animate = shouldAnimate(cfg.animation);
    const name = cfg.name || this._t("air_title");
    const icon = cfg.icon || DEFAULT_AIR_ICON;
    const surface = cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "";
    const size = this._compact.size;
    if (size) return this._renderCompact(size, { name, icon, cssVars, radius, surface, animate });

    const folded = this._fold.folded;
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner lay-${this._layout} ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._w >= AIR_WIDE ? "wide" : ""} ${this._slim ? "slim" : ""} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
        >
          ${renderCardHeader({
            icon,
            name,
            subtitle: this._line(),
            onClick: this._compact.opened ? () => this._compact.close() : undefined,
            mark: folded ? foldMark(this, tone ? "attention" : "off", tone) : undefined,
            right: this._fold.right(undefined, name),
          })}
          ${alarm ? this._renderAlarm(alarm) : nothing}
          ${folded
            ? nothing
            : !rooms.length
              ? html`<p class="hint">${this._t(all.length ? "air_co_note" : "air_empty")}</p>`
              : html`${this._layout === "list" ? this._renderList() : this._layout === "day" ? this._renderDays(!!alarm) : html`${alarm ? nothing : this._renderPanel()}${rooms.length > 1 ? this._renderTiles(!!alarm) : nothing}`}
                ${this._renderOutside()}`}
        </div>
      </ha-card>
    `;
  }

  private get _slim(): boolean {
    return this._w > 0 && this._w < AIR_SLIM;
  }

  private _colors(tone: string | undefined, text: string, secondary: string): string {
    const neutral = (percent: number): string => tintOn(this, TEXT, undefined, percent);
    const quiet = (on: string): string => foregroundOn(secondary, on, 4.5, this);
    const [subtle, low, medium, container] = [TINT.subtle, TINT.low, TINT.medium, TINT.container].map(neutral);
    const heat = fillColor(this, PALETTE.heat);
    const well = tone ? tintOn(this, tone, undefined, TINT.container) : low;
    const vars: Record<string, string> = {
      "m3p-text": text,
      "m3p-secondary-text": secondary,
      "m3p-icon-bg": well,
      "m3p-icon-color": tone ? tintInk(this, tone, undefined, TINT.container, 3) : quiet(low),
      "t-low": subtle,
      "t-mid": low,
      "t-ctl": medium,
      quiet: quiet(container),
      outline: foregroundOn(secondary, subtle, 3, this),
      heat,
      "heat-ink": inkOn(heat, this),
    };
    TONES.forEach((c, i) => {
      const fill = i ? fillColor(this, c) : tintOn(this, c, undefined, TINT.strong);
      const panel = tintOn(this, c, undefined, TINT.low);
      vars[`fill-${i}`] = fill;
      vars[`ink-${i}`] = i ? inkOn(fill, this) : tintInk(this, c, undefined, TINT.strong);
      vars[`panel-${i}`] = panel;
      vars[`panel-quiet-${i}`] = quiet(panel);
      vars[`sign-${i}`] = foregroundOn(c, low, 3, this);
      vars[`curve-${i}`] = foregroundOn(c, panel, 3, this);
    });
    return buildCssVars(vars);
  }

  private _renderAlarm({ room, value, severe }: CoAlarm): TemplateResult {
    const number = uses112(this.hass) ? "112" : this._t("air_emergency");
    return html`<div class="alarm ${severe ? "" : "soft"}" role="alert" data-k="alarm">
      <ha-icon icon="mdi:molecule-co"></ha-icon>
      <div><span>${this._t("air_co_title", { room: room.name })}</span><b>${value ? this._full(value) : this._t("air_co_detector")}</b></div>
      <p>${this._t(severe ? "air_co_do" : "air_co_do_soft", { number })}</p>
    </div>`;
  }

  // ---- one room large, the others as tiles

  private _renderPanel(): TemplateResult | typeof nothing {
    const r = this._current;
    if (!r) return nothing;
    const a = this._advice(r);
    const lead = r.lead;
    const text = lead ? this._figure(lead) : "";
    const can = r.values.some((v) => v.value !== undefined);
    const why = this._why(r, a);
    return html`<div class="panel p-${r.level ?? "x"}">
      <button
        class="panel-top m3-no-state"
        aria-expanded=${can ? String(this._open) : nothing}
        ?disabled=${!can}
        aria-label=${`${r.name}: ${this._verb(a)}. ${why}. ${lead ? `${this._kind(lead.kind)} ${this._full(lead)}` : ""}`}
        @click=${() => this._toggle(r)}
      >
        ${this._mark(
          { ...r, key: "" },
          a,
          this._slim ? AIR_SHAPE_SLIM : AIR_SHAPE,
          lead ? html`<span class="figure ${text.length > 5 ? "small" : ""}"><b>${text}</b><small>${lead.unit || this._kind(lead.kind)}</small></span>` : html`<ha-icon icon=${ICONS[a.verb]}></ha-icon>`,
          "large",
        )}
        <span class="say"><span class="who">${r.name}</span><span class="verb">${this._verb(a)}</span><span class="why">${why}</span></span>
        ${can ? html`<ha-icon class="more-arrow ${this._open ? "up" : ""}" icon="mdi:chevron-down"></ha-icon>` : nothing}
      </button>
      ${this._renderFan(r, "fan")} ${this._open && can ? this._renderDetail(r, "detail") : nothing}
    </div>`;
  }

  private _showsFan(r: AirRoom): boolean {
    if (!r.purifier || r.purifying === undefined) return false;
    return r.purifying || (!!r.level && (r.lead?.kind === "pm25" || r.lead?.kind === "pm10"));
  }

  private _renderFan(r: AirRoom, key: string): TemplateResult | typeof nothing {
    if (!this._showsFan(r)) return nothing;
    const st = this.hass!.states[r.purifier!];
    const name = st?.attributes?.friendly_name ?? this._t("air_purifier");
    const gone = !st || st.state === "unavailable" || st.state === "unknown";
    const act = this._t(r.purifying ? "air_turn_off" : "air_turn_on");
    return html`<div class="pair" data-k=${key}>
      <div class="info">
        <ha-icon icon=${r.purifying ? "mdi:fan" : "mdi:air-purifier"}></ha-icon>
        <span><b>${name}</b><small>${this._t(gone ? "air_unreachable" : r.purifying ? "air_running" : "air_off")}</small></span>
      </div>
      ${this._config!.read_only || gone ? nothing : html`<button aria-label=${`${name}: ${act}`} @click=${() => void this._purify(r)}>${act}</button>`}
    </div>`;
  }

  private _corners(i: number, n: number, cols: number, outer: number, inner: number): string {
    const rest = n % cols;
    const [y, x] = [Math.floor(i / cols), i % cols];
    const last = y === Math.ceil(n / cols) - 1;
    const end = x === cols - 1 || i === n - 1;
    const c = (out: boolean): string => `${out ? outer : inner}px`;
    return `grid-column: span ${i === n - 1 && rest ? cols - rest + 1 : 1}; --r: ${c(!y && !x)} ${c(!y && end)} ${c(last && end)} ${c(last && !x)}`;
  }

  private _renderTiles(alarm: boolean): TemplateResult {
    const rooms = this._rooms;
    const max = Math.max(2, this._config!.max_rooms ?? AIR_MAX_ROOMS);
    const more = rooms.length > max;
    const keep = new Set([...rooms].sort(byWorst).slice(0, max - 1).map((r) => r.key));
    if (this._sel) keep.add(this._sel);
    const shown = more && !this._all ? rooms.filter((r) => keep.has(r.key)) : rooms;
    const n = shown.length + (more ? 1 : 0);
    const cols = Math.min(n, this._w >= AIR_WIDER && (n === 4 || n > 6) ? 4 : this._w >= AIR_WIDE && n !== 4 ? 3 : 2);
    const hidden = rooms.filter((r) => !shown.includes(r));
    return html`<div class="tiles" data-k="tiles" style=${`grid-template-columns: repeat(${cols}, minmax(0, 1fr))`} role="group" aria-label=${this._t("air_rooms")}>
      ${repeat(
        shown,
        (r) => r.key,
        (r, i) => {
          const a = this._advice(r);
          const on = !alarm && this._current?.key === r.key;
          const read = r.lead ? `${this._full(r.lead)} ${this._kind(r.lead.kind)}` : this._verb(a);
          return html`<button class="room-tile ${on ? "on" : ""}" style=${this._corners(i, n, cols, 20, 8)} aria-pressed=${String(on)} aria-label=${`${r.name}: ${this._verb(a)}. ${read}`} @click=${() => this._pick(r)}>
            ${this._mark(r, a, this._slim ? 30 : 36, html`<ha-icon icon=${ICONS[a.verb]}></ha-icon>`)}
            <span class="two"><b>${r.name}</b><small>${read}</small></span>
          </button>`;
        },
      )}
      ${more
        ? html`<button class="room-tile more" style=${this._corners(n - 1, n, cols, 20, 8)} aria-expanded=${String(this._all)} @click=${() => (this._all = !this._all)}>
            ${this._all ? this._t("air_less") : this._t(hidden.every((r) => r.level === 0) ? "air_more_good" : "air_more", { n: String(hidden.length) })}
          </button>`
        : nothing}
    </div>`;
  }

  // ---- a row for each

  private _renderList(): TemplateResult {
    const rooms = this._sorted;
    const open = (r: AirRoom | undefined): boolean => !!r && this._open && this._current?.key === r.key;
    return html`<ul class="rows">
      ${repeat(
        rooms,
        (r) => r.key,
        (r, i) => {
          const a = this._advice(r);
          const on = open(r);
          const can = r.values.some((v) => v.value !== undefined);
          const why = this._why(r, a);
          return html`<li class="room-row ${on ? "on" : ""}" style=${this._ends(on || !i || open(rooms[i - 1]), on || i === rooms.length - 1 || open(rooms[i + 1]))}>
            <button class="row-top m3-no-state" aria-expanded=${can ? String(on) : nothing} ?disabled=${!can} aria-label=${`${r.name}: ${this._verb(a)}. ${why}. ${r.lead ? `${this._kind(r.lead.kind)} ${this._full(r.lead)}` : ""}`} @click=${() => this._toggle(r)}>
              ${this._mark(r, a, 40, html`<ha-icon icon=${ICONS[a.verb]}></ha-icon>`)}
              <span class="two"><b>${r.name}</b><small>${a.verb === "good" ? this._t("air_good") : html`<em>${this._verb(a)}</em> · ${why}`}</small></span>
              ${r.lead ? html`<span class="right"><b>${this._figure(r.lead)}</b><small>${[r.lead.unit, this._kind(r.lead.kind)].filter(Boolean).join(" ")}</small></span>` : nothing}
            </button>
            ${on ? html`${this._renderFan(r, `fan-${r.key}`)}${this._renderDetail(r, `detail-${r.key}`)}` : nothing}
          </li>`;
        },
      )}
    </ul>`;
  }

  private _ends(top: boolean, bottom: boolean): string {
    return `--rt: ${top ? 16 : 4}px; --rb: ${bottom ? 16 : 4}px`;
  }

  // ---- the last 24 hours of each

  private _renderDays(alarm: boolean): TemplateResult {
    const rooms = this._rooms;
    const worst = [...rooms].sort(byWorst)[0];
    const a = this._advice(worst);
    const open = (r: AirRoom | undefined): boolean => !!r && this._open && this._current?.key === r.key;
    const first = new Date().getHours() - DAY_HOURS + 1;
    return html`${alarm
        ? nothing
        : html`<div class="headline">
            <b>${worst.level ? `${worst.name}: ${this._verb(a)}` : a.verb === "good" ? this._t("air_nothing_to_do") : this._verb(a)}</b>
            <span>${worst.level || a.verb !== "good" ? this._why(worst, a) : this._t("air_good_everywhere")}</span>
          </div>`}
      <div class="days">
        <ul class="rows">
          ${repeat(
            rooms,
            (r) => r.key,
            (r, i) => {
              const on = open(r);
              const can = r.values.some((v) => v.value !== undefined);
              const hours = hourLevels(r, this._hours, DAY_HOURS);
              const read = r.lead ? `${this._full(r.lead)} ${this._kind(r.lead.kind)}` : this._verb(this._advice(r));
              const count = (level: AirLevel): string => String(hours.filter((h) => h === level).length);
              return html`<li class="room-row ${on ? "on" : ""}" style=${this._ends(on || !i || open(rooms[i - 1]), on || i === rooms.length - 1 || open(rooms[i + 1]))}>
                <button class="row-top day m3-no-state" aria-expanded=${can ? String(on) : nothing} ?disabled=${!can} aria-label=${`${r.name}: ${read}. ${this._t("air_day_label", { a: count(2), b: count(1) })}`} @click=${() => this._toggle(r)}>
                  <span class="day-head"><b>${r.name}</b><small>${read}</small></span>
                  <span class="bars" aria-hidden="true">${hours.map((h) => html`<i class="b-${h ?? "x"}"></i>`)}</span>
                </button>
                ${on ? html`${this._renderFan(r, `fan-${r.key}`)}${this._renderDetail(r, `detail-${r.key}`)}` : nothing}
              </li>`;
            },
          )}
        </ul>
        <div class="axis hours" aria-hidden="true">
          ${[0, 6, 12, 18].map((h) => {
            const i = (((h - first) % DAY_HOURS) + DAY_HOURS) % DAY_HOURS;
            return i > 21 || i < 1 ? nothing : html`<span style=${`left: calc(12px + (100% - 24px) * ${i / DAY_HOURS})`}>${formatClock(new Date(new Date().setHours(h, 0, 0, 0)).toISOString(), this._language)}</span>`;
          })}<span class="now">${this._t("air_now")}</span>
        </div>
      </div>`;
  }

  // ---- everything a room measures

  private _shown(r: AirRoom | undefined): AirValue | undefined {
    if (!r) return undefined;
    return r.values.find((v) => v.entity === this._val) ?? r.lead ?? r.values.find((v) => v.value !== undefined);
  }

  private _renderDetail(r: AirRoom, key: string): TemplateResult {
    const chosen = this._shown(r);
    const n = r.values.length;
    const cols = this._w >= AIR_WIDE ? Math.min(n, 6) : n === 4 ? 2 : Math.min(n, 3);
    return html`<div class="detail" data-k=${key}>
      ${keyed(
        r.key,
        html`<div class="cells" style=${`grid-template-columns: repeat(${cols}, minmax(0, 1fr))`} role="group" aria-label=${this._t("air_values")}>
          ${r.values.map((v, i) => {
            const on = v.entity === chosen?.entity;
            const ago = v.trouble === "stale" ? this._t("air_ago", { t: this._length(Date.now() - v.seen!) }) : "";
            const word = v.trouble === "gone" ? this._t("air_unreachable") : ago || (v.level === undefined ? "" : this._t(`air_l${v.level}` as TranslationKey));
            return html`<button
              class="cell ${on ? "on" : ""} ${v.trouble ? "old" : ""}"
              style=${this._corners(i, n, cols, 16, 4)}
              aria-pressed=${String(on)}
              ?disabled=${v.value === undefined}
              aria-label=${[this._kind(v.kind), this._full(v), word].filter(Boolean).join(", ")}
              @click=${() => this._choose(v, on)}
            >
              <span>${this._sign(v.level)}${this._kind(v.kind)}</span>
              <b>${this._figure(v)}${v.unit && v.value !== undefined ? html`<i>${v.unit}</i>` : nothing}</b>${ago ? html`<small>${ago}</small>` : nothing}
            </button>`;
          })}
        </div>`,
      )}
      ${chosen?.value === undefined ? nothing : this._renderGraph(r, chosen)}
    </div>`;
  }

  private _note(v: AirValue): string {
    const f = (n: number): string => this._num(n, v.factor);
    const { warn, alarm } = coLimits(this._config!);
    const limits =
      v.kind === "carbon_monoxide"
        ? this._t("air_co_limits", { a: this._num(warn), b: this._num(alarm) })
        : !v.limits
          ? ""
          : v.limits.bad === Infinity
            ? this._t("air_limit_one", { a: f(v.limits.good) })
            : this._t("air_limits", { a: f(v.limits.good), b: f(v.limits.bad) });
    const own = !!this._config!.thresholds?.[v.kind];
    const note =
      v.kind === "carbon_monoxide"
        ? "air_co_note"
        : v.kind === "voc_index"
          ? "air_note_index"
          : v.kind === "radon"
            ? "air_note_radon"
            : v.kind === "carbon_dioxide" && v.value! < AIR_CO2_TOO_LOW
              ? "air_note_low"
              : v.kind === "volatile_organic_compounds" || (v.kind === "volatile_organic_compounds_parts" && own)
                ? "air_note_voc"
                : !v.limits && v.kind !== "humidity"
                  ? "air_note_none"
                  : undefined;
    return [limits, note && this._t(note)].filter(Boolean).join(" ");
  }

  private _renderGraph(r: AirRoom, v: AirValue): TemplateResult {
    const note = this._note(v);
    const steps = this._past.get(v.entity);
    const now = Date.now();
    const t0 = now - this._span;
    const w = Math.max(100, this._w - 24);
    const n = Math.max(24, Math.round(w / AIR_GRAPH_STEP));
    const height = AIR_GRAPH_HEIGHT;
    const values = steps ? stepMeans(steps, t0, now, n) : [];
    if (steps && !v.trouble) values[n - 1] = v.value!;
    const known = values.filter((x): x is number => x !== null);
    if (!known.length)
      return html`<div class="graph-wrap"><div class="graph empty" style=${`height: ${height}px`}>${steps ? this._t("air_no_past") : nothing}</div>${note ? html`<p class="graph-note">${note}</p>` : nothing}</div>`;
    const [hi, lo] = [Math.max(...known), Math.min(...known)];
    const all = v.limits ? [v.limits.good, v.limits.bad].filter(Number.isFinite) : [];
    // A limit that is near is worth the room; one far off would flatten the curve.
    const near = all.filter((g) => g < hi * 1.25 && g > lo * 0.6);
    const scale = graphScale([[...near, Math.max(0, lo * 0.9), hi * 1.06 || 1]], height, 8)!;
    const x = (i: number): number => 2 + (i / (n - 1)) * (w - 8);
    const at = (t: number): number => 2 + ((t - t0) / (now - t0)) * (w - 8);
    const lines = all.filter((g) => g > scale.lo && g < scale.hi);
    const share = (g: number | undefined): number => (g === undefined || g === Infinity ? 0 : Math.min(1, Math.max(0, scale.y(g) / height)));
    const scrub = this._scrub === undefined ? undefined : Math.min(n - 1, this._scrub);
    let i = scrub ?? n - 1;
    if (scrub === undefined) while (i > 0 && values[i] === null) i--;
    const y = values[i] === null ? undefined : scale.y(values[i]!);
    const clock = (t: number): string => formatClock(new Date(t).toISOString(), this._language, t) ?? "";
    const when = clock(t0 + (i / (n - 1)) * (now - t0));
    const windows = r.windows.flatMap((id) => (this._windows.get(id) ?? []).filter((s) => s.state === "on" && s.to > t0)).map((s) => [Math.max(t0, s.from), Math.min(now, s.to)] as const);
    const every = this._span / 4;
    const midnight = new Date(t0).setHours(0, 0, 0, 0);
    const ticks: number[] = [];
    for (let t = midnight; t <= now; t += every) if (t > t0 && at(t) > 16 && at(t) < w - 50) ticks.push(t);
    const id = `air-${v.entity.replace(/\W/g, "-")}`;
    const [bad, good] = [share(v.limits?.bad), share(v.limits?.good)];
    return html`<div class="graph-wrap">
      <div
        class="swiper graph"
        style=${`height: ${height}px; touch-action: ${SLIDER_TOUCH_ACTION}`}
        tabindex="0"
        role="slider"
        aria-label=${this._t("air_past", { kind: this._kind(v.kind), n: String(this._span / HOUR) })}
        aria-valuemin="0"
        aria-valuemax=${n - 1}
        aria-valuenow=${i}
        aria-valuetext=${`${when}, ${values[i] === null ? this._t("air_no_value") : this._full(v, values[i]!)}`}
        @pointerdown=${this._point}
        @pointermove=${this._point}
        @pointerup=${this._unpoint}
        @pointerleave=${this._unpoint}
        @pointercancel=${this._unpoint}
        @blur=${this._unpoint}
        @keydown=${(e: KeyboardEvent) => {
          const by = { ArrowLeft: -4, ArrowRight: 4 }[e.key];
          if (!by) return;
          e.preventDefault();
          this._scrub = Math.min(n - 1, Math.max(0, i + by));
        }}
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        <svg width=${w} height=${height} viewBox="0 0 ${w} ${height}" aria-hidden="true">
          <defs>
            <linearGradient id=${id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2=${height}>
              ${v.limits
                ? svg`<stop offset="0" class="c-2"></stop><stop offset=${bad} class="c-2"></stop><stop offset=${bad} class="c-1"></stop><stop offset=${good} class="c-1"></stop><stop offset=${good} class="c-0"></stop><stop offset="1" class="c-0"></stop>`
                : svg`<stop class="c-x"></stop>`}
            </linearGradient>
          </defs>
          ${windows.map(([a, b]) => svg`<rect class="window" x=${at(a)} y="0" width=${Math.max(3, at(b) - at(a))} height=${height} rx="4"></rect>`)}
          ${lines.map((g) => svg`<line class="limit" x1="0" x2=${w} y1=${scale.y(g)} y2=${scale.y(g)}></line>`)}
          ${curveRuns(values, x, scale.y).map((run) => svg`<path d=${monotonePath(run)} fill="none" stroke=${`url(#${id})`} stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path>`)}
          ${scrub === undefined ? nothing : svg`<line class="cursor" x1=${x(i)} x2=${x(i)} y1="0" y2=${height}></line>`}
          ${y === undefined ? nothing : svg`<circle class="dot" cx=${x(i)} cy=${y} r="5"></circle>`}
        </svg>
        ${lines.map((g) => html`<span class="limit-label" style=${`top: ${scale.y(g) < 18 ? scale.y(g) + 1 : scale.y(g) - 15}px`}>${this._num(g, v.factor)}</span>`)}
        ${scrub !== undefined && y !== undefined ? html`<span class="tip" style=${`left: ${Math.min(w - 58, Math.max(58, x(i)))}px`}>${when} · ${this._full(v, values[i]!)}</span>` : nothing}
      </div>
      <div class="axis" aria-hidden="true">${ticks.map((t) => html`<span style=${`left: ${at(t)}px`}>${clock(t)}</span>`)}<span class="now">${this._t("air_now")}</span></div>
      ${note || windows.length
        ? html`<p class="graph-note">${note}${windows.length ? html` <span class="legend"><i></i>${this._t("air_window_open")}</span>` : nothing}</p>`
        : nothing}
    </div>`;
  }

  private _point = (e: PointerEvent): void => {
    if (e.type === "pointermove" && e.pointerType !== "mouse" && !e.buttons) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const n = Math.max(24, Math.round(Math.max(100, this._w - 24) / AIR_GRAPH_STEP));
    this._scrub = Math.min(n - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (n - 1))));
  };

  private _unpoint = (): void => {
    this._scrub = undefined;
  };

  // ---- outside

  private _renderOutside(): TemplateResult | typeof nothing {
    const o = this._config!.outdoor;
    if (!o || this._config!.show_outdoor === false) return nothing;
    const { outside } = this._read();
    const pollen = this.hass!.states[o.pollen ?? ""];
    const kinds = (["pm25", "pm10", "ozone", "nitrogen_dioxide"] as const).filter((k) => outside.values[k] !== undefined);
    const said = pollen && !["unavailable", "unknown", ""].includes(pollen.state) ? (this.hass!.formatEntityState?.(pollen) ?? pollen.state) : undefined;
    if (outside.temperature === undefined && !kinds.length && said === undefined) return nothing;
    return html`<div class="chips" data-k="outside" role="group" aria-label=${this._t("air_outside")}>
      <span class="chips-label">${this._t("air_outside")}</span>
      ${outside.temperature === undefined ? nothing : html`<span class="chip"><ha-icon icon="mdi:thermometer"></ha-icon>${this._degrees(outside.temperature)}</span>`}
      ${kinds.map((k) => {
        const l = readAirRoom(this.hass!, { key: k, name: "", sensors: [{ entity: o[k]!, kind: k }], windows: [], detectors: [] }, this._config!, this._memory).values[0];
        return html`<span class="chip">${this._sign(l.level)}${this._kind(k)} ${this._figure(l)}</span>`;
      })}
      ${said === undefined ? nothing : html`<span class="chip"><ha-icon icon="mdi:flower-pollen"></ha-icon>${said}</span>`}
    </div>`;
  }

  // ---- Compact ----------------------------------------------------------------------------

  private _renderCompact(size: Exclude<CardSize, "full">, c: { name: string; icon: string; cssVars: string; radius: string; surface: string; animate: boolean }): TemplateResult {
    const { alarm } = this._read();
    const worst = [...this._rooms].sort(byWorst)[0];
    const a = worst && this._advice(worst);
    const level: AirLevel | undefined = alarm ? (alarm.severe ? 2 : 1) : worst?.level;
    const lead = alarm ? alarm.value : worst?.lead;
    const px = size === "pill" ? 36 : 44;
    const icon = alarm ? "mdi:molecule-co" : a ? ICONS[a.verb] : c.icon;
    const figure = html`<span class="mark m-${level ?? "x"}" style=${`width: ${px}px; height: ${px}px`}>
      <svg viewBox="0 0 ${px} ${px}" aria-hidden="true"><path data-mark="compact" data-size=${px} data-level=${level ?? -1} ?data-works=${a?.works === true}></path></svg><ha-icon icon=${icon}></ha-icon>
    </span>`;
    const line = this._line(true);
    const calls = !!level;
    return renderCompactCard({
      size,
      icon,
      figure,
      name: c.name,
      sub: line,
      big: lead ? { value: this._figure(lead), unit: lead.unit || this._kind(lead.kind) } : { value: alarm ? this._t("air_co_detector") : a ? this._verb(a) : this._t("air_no_values") },
      short: alarm ? (lead ? `CO ${this._full(lead)}` : "CO") : calls ? worst.name : a ? this._t(worst.level === 0 ? "air_good" : "air_no_values") : this._t("air_none"),
      trailing: nothing,
      onTap: this._compact.open,
      expands: true,
      cssVars: `${c.cssVars} --m3c-icon-bg: var(--m3p-icon-bg); --m3c-icon-ink: var(--m3p-icon-color); --m3c-value: ${calls ? foregroundColor(this, TONES[level!]) : "var(--m3p-text)"}; --m3c-text: var(--m3p-text); ${this._config?.secondary_text_color ? "--m3c-secondary: var(--m3p-secondary-text); " : ""}`,
      radius: c.radius,
      surface: c.surface,
      glass: this._config?.glass_background,
      animate: c.animate,
    });
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    foldedRowStyles,
    compactCardStyles,
    css`
      ha-card {
        color: var(--m3p-text);
      }
      .card-inner:not(.compact) {
        gap: var(--m3-card-gap, 12px);
      }
      .card-inner:not(.compact) > * {
        flex: none;
        box-sizing: border-box;
      }
      .m3-icon-swatch {
        transition: ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      button {
        font: inherit;
        border: none;
        padding: 0;
        margin: 0;
        color: inherit;
        background: none;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      button:disabled {
        cursor: default;
      }
      button:focus-visible,
      .graph:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .no-animations *,
      .no-animations *::before {
        transition: none !important;
        animation: none !important;
      }
      .ghost {
        pointer-events: none;
      }
      .hint {
        margin: 0;
        padding: 0 4px 4px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(19px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }
      @keyframes air-in {
        from {
          opacity: 0;
        }
      }

      /* ---- carbon monoxide ---- */
      .alarm {
        display: grid;
        grid-template-columns: 40px minmax(0, 1fr);
        gap: 4px 12px;
        align-items: center;
        padding: 16px;
        border-radius: 20px;
        background: var(--heat);
        color: var(--heat-ink);
        --mdc-icon-size: 40px;
      }
      .alarm.soft {
        background: var(--fill-1);
        color: var(--ink-1);
      }
      .alarm span {
        display: block;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
      }
      .alarm b {
        display: block;
        font-size: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(34px * (1 + var(--m3-font-scale, 1)) / 2);
        font-variant-numeric: tabular-nums;
      }
      .alarm p {
        grid-column: 1 / -1;
        margin: 4px 0 0;
        font-size: calc(16px * var(--m3-font-scale, 1));
        line-height: calc(22px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
      }

      /* ---- the marks ---- */
      .mark {
        position: relative;
        flex: none;
        display: grid;
        place-items: center;
        --mdc-icon-size: 20px;
      }
      .mark svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        overflow: visible;
      }
      .mark > :not(svg) {
        position: relative;
      }
      .mark path {
        transition: ${unsafeCSS(springTransition(["fill"], "default-effects"))};
      }
      .m-0 {
        color: var(--ink-0);
      }
      .m-1 {
        color: var(--ink-1);
      }
      .m-2 {
        color: var(--ink-2);
      }
      .m-x {
        color: var(--quiet);
      }
      .m-0 path {
        fill: var(--fill-0);
      }
      .m-1 path {
        fill: var(--fill-1);
      }
      .m-2 path {
        fill: var(--fill-2);
      }
      .m-x path {
        fill: none;
        stroke: var(--outline);
        stroke-width: 2;
        stroke-dasharray: 4 4;
      }
      .large {
        --mdc-icon-size: 36px;
      }
      .figure {
        display: grid;
        justify-items: center;
      }
      .figure b {
        font-size: calc(26px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }
      .figure.small b {
        font-size: calc(21px * var(--m3-font-scale, 1));
        line-height: calc(24px * max(1, var(--m3-font-scale, 1)));
      }
      .figure small {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
      }
      .sign {
        flex: none;
        width: 14px;
        height: 14px;
      }
      .s-0 {
        fill: var(--sign-0);
      }
      .s-1 {
        fill: var(--sign-1);
      }
      .s-2 {
        fill: var(--sign-2);
      }

      /* ---- one room large ---- */
      .panel {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 12px;
        border-radius: 20px;
        background: var(--t-low);
        --q: var(--quiet);
        transition: ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .p-0 {
        background: var(--panel-0);
        --q: var(--panel-quiet-0);
      }
      .p-1 {
        background: var(--panel-1);
        --q: var(--panel-quiet-1);
      }
      .p-2 {
        background: var(--panel-2);
        --q: var(--panel-quiet-2);
      }
      .panel-top {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
        min-height: 108px;
        text-align: left;
        border-radius: 12px;
      }
      .say {
        flex: 1;
        min-width: 0;
        display: grid;
        gap: 2px;
      }
      .who {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--q);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
      }
      .verb {
        font-size: calc(24px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.01em;
        text-wrap: balance;
      }
      .why {
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        color: var(--q);
      }
      .more-arrow {
        align-self: flex-start;
        color: var(--q);
        margin-left: -8px;
        --mdc-icon-size: 20px;
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .more-arrow.up {
        transform: rotate(180deg);
      }
      .pair {
        display: flex;
        gap: 4px;
        height: 56px;
      }
      .info {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 0 14px;
        border-radius: 20px 8px 8px 20px;
        background: var(--t-ctl);
        --mdc-icon-size: 22px;
      }
      .info:last-child {
        border-radius: 20px;
      }
      .info span {
        min-width: 0;
      }
      .info b,
      .info small {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .info b {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
      }
      .info small {
        font-size: max(11px, calc(12px * (1 + var(--m3-font-scale, 1)) / 2));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
      }
      .pair button {
        flex: none;
        min-width: 88px;
        padding: 0 18px;
        border-radius: 8px 20px 20px 8px;
        background: var(--primary-text-color);
        color: var(--card-background-color);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .pair button:active {
        border-radius: 12px;
      }
      .tiles {
        display: grid;
        gap: 4px;
      }
      .room-tile {
        display: flex;
        align-items: center;
        gap: calc(10px - 14px * max(0, var(--m3-font-scale, 1) - 1));
        min-height: 60px;
        padding: 8px calc(10px - 14px * max(0, var(--m3-font-scale, 1) - 1));
        border-radius: var(--r);
        background: var(--t-low);
        text-align: left;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .room-tile.on {
        border-radius: ${60 / 2}px;
        background: var(--t-ctl);
      }
      .room-tile.more {
        justify-content: center;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--quiet);
      }
      .two {
        flex: 1;
        min-width: 0;
        display: grid;
        gap: 1px;
        text-align: left;
      }
      .two b {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .two small {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
        font-variant-numeric: tabular-nums;
        overflow: hidden;
        overflow-wrap: anywhere;
      }
      .slim .room-tile {
        gap: 6px;
        padding: 8px;
      }
      .slim .room-tile .mark {
        --mdc-icon-size: 17px;
      }
      .slim .cell {
        padding: 7px 6px 7px 8px;
      }
      .slim .cell span {
        gap: 4px;
      }
      .slim .panel-top {
        min-height: 92px;
        gap: 10px;
      }
      .slim .verb {
        font-size: calc(22px * var(--m3-font-scale, 1));
        line-height: calc(26px * max(1, var(--m3-font-scale, 1)));
      }
      .slim .figure b {
        font-size: calc(22px * var(--m3-font-scale, 1));
        line-height: calc(24px * max(1, var(--m3-font-scale, 1)));
      }
      .slim .figure.small b {
        font-size: calc(18px * var(--m3-font-scale, 1));
      }

      /* ---- values and their past ---- */
      .detail {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .cells {
        display: grid;
        gap: 3px;
        animation: air-in var(--m3-spring-default-effects-ms) var(--m3-spring-default-effects);
      }
      .cell {
        min-height: 56px;
        padding: 7px 10px;
        border-radius: var(--r);
        background: color-mix(in srgb, var(--primary-text-color) ${TINT.faint}%, transparent);
        text-align: left;
        display: grid;
        align-content: center;
        gap: 2px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .cell.on {
        background: color-mix(in srgb, var(--primary-text-color) ${TINT.medium}%, transparent);
        border-radius: 16px;
      }
      .cell span {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
      }
      .cell b {
        font-size: calc(16px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .cell i {
        font-style: normal;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 500;
        margin-left: 3px;
      }
      .cell small {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
      }
      .cell.old b {
        font-weight: 500;
      }
      .graph {
        position: relative;
        cursor: crosshair;
        border-radius: 8px;
      }
      .graph.empty {
        display: grid;
        place-items: center;
        cursor: default;
        font-size: calc(13px * var(--m3-font-scale, 1));
      }
      .graph svg {
        display: block;
      }
      .c-0 {
        stop-color: var(--curve-0);
      }
      .c-1 {
        stop-color: var(--curve-1);
      }
      .c-2 {
        stop-color: var(--curve-2);
      }
      .c-x {
        stop-color: var(--primary-text-color);
      }
      .window {
        fill: color-mix(in srgb, var(--primary-text-color) ${TINT.low}%, transparent);
      }
      .limit {
        stroke: var(--primary-text-color);
        stroke-opacity: 0.45;
        stroke-dasharray: 3 4;
      }
      .cursor {
        stroke: var(--primary-text-color);
        stroke-width: 1.5;
      }
      .dot {
        fill: var(--primary-text-color);
      }
      .limit-label {
        position: absolute;
        left: 2px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .tip {
        position: absolute;
        top: -6px;
        transform: translateX(-50%);
        height: 24px;
        border-radius: 12px;
        padding: 0 10px;
        display: grid;
        place-items: center;
        background: var(--primary-text-color);
        color: var(--card-background-color);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        white-space: nowrap;
        pointer-events: none;
        font-variant-numeric: tabular-nums;
      }
      .axis {
        position: relative;
        height: 16px;
        margin-top: 4px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        font-variant-numeric: tabular-nums;
      }
      .axis span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
      }
      .axis .now {
        right: 0;
        transform: none;
      }
      .graph-note {
        margin: 8px 0 0;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(17px * max(1, var(--m3-font-scale, 1)));
      }
      .legend {
        white-space: nowrap;
        margin-left: 4px;
      }
      .legend i {
        display: inline-block;
        width: 14px;
        height: 10px;
        border-radius: 4px;
        margin-right: 6px;
        background: color-mix(in srgb, var(--primary-text-color) ${TINT.strong}%, transparent);
      }

      /* ---- a row for each ---- */
      .rows {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .room-row {
        display: flex;
        flex-direction: column;
        background: var(--t-low);
        border-radius: var(--rt) var(--rt) var(--rb) var(--rb);
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .room-row.on {
        background: var(--t-mid);
      }
      .room-row .detail {
        padding: 4px 12px 12px;
      }
      .room-row .pair {
        margin: 4px 12px 8px;
      }
      .row-top {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: 64px;
        padding: 10px 12px;
        border-radius: inherit;
      }
      .row-top .two b {
        font-size: calc(15px * var(--m3-font-scale, 1));
      }
      .row-top em {
        font-style: normal;
        font-weight: 700;
        color: var(--m3p-text);
      }
      .row-top .two small {
        white-space: normal;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .right {
        flex: none;
        text-align: right;
      }
      .right b {
        display: block;
        font-size: calc(20px * var(--m3-font-scale, 1));
        line-height: calc(24px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .right small {
        display: block;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }

      /* ---- the day ---- */
      .headline {
        padding: 0 4px;
      }
      .headline b {
        display: block;
        font-size: calc(24px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(30px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.01em;
        overflow-wrap: anywhere;
      }
      .headline span {
        display: block;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }
      .row-top.day {
        display: grid;
        gap: 6px;
        padding: 9px 12px;
      }
      .day-head {
        display: flex;
        align-items: baseline;
        gap: 8px;
        text-align: left;
      }
      .day-head b {
        flex: 1;
        min-width: 0;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .day-head small {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--quiet);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .bars {
        display: grid;
        grid-template-columns: repeat(24, 1fr);
        gap: 2px;
        height: 28px;
        align-items: end;
      }
      .bars i {
        border-radius: 4px;
        height: 6px;
        background: var(--sign-0);
      }
      .bars .b-1 {
        height: 16px;
        background: var(--sign-1);
      }
      .bars .b-2 {
        height: 28px;
        background: var(--sign-2);
      }
      .bars .b-x {
        height: 2px;
        border-radius: 0;
        background: var(--outline);
      }
      .hours {
        color: var(--quiet);
      }
      .hours .now {
        right: 12px;
      }

      /* ---- outside ---- */
      .chips {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .chips-label {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--quiet);
        padding: 0 2px 0 4px;
      }
      .chip {
        height: 32px;
        border-radius: 16px;
        box-shadow: inset 0 0 0 1px var(--outline);
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 0 12px 0 9px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        --mdc-icon-size: 16px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-air-quality-card": M3AirQualityCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-air-quality-card",
  name: "M3 Air Quality Card",
  description:
    "The air of every room and what to do about it: air now, only briefly, or keep the window shut. Says whether an open window helps, warns of carbon monoxide, and shows each value with its past. As rooms, a list or a day.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
