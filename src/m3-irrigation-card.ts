import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { HassEntity, HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3IrrigationCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_IRRIGATION_ICON,
  DEFAULT_IRRIGATION_MOISTURE_LOW,
  DEFAULT_IRRIGATION_RADIUS,
  IRRIGATION_BUTTON_HEIGHT,
  IRRIGATION_WELL_SIZE,
  IRRIGATION_FORGET_MS,
  IRRIGATION_MAX_ZONES,
  IRRIGATION_MORE_MINUTES,
  IRRIGATION_PIPE_HEIGHT,
  IRRIGATION_ROW_HEIGHT,
  IRRIGATION_SLIM,
  IRRIGATION_STOP_HEIGHT,
  IRRIGATION_TILE_HEIGHT,
  IRRIGATION_WAVE,
  IRRIGATION_WIDE,
  IRRIGATION_WIDER,
  resolveCornerRadius,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { shouldAnimate } from "./shared/animation";
import { ArmGuard } from "./shared/arm-guard";
import { CardFold } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintInk, tintOn } from "./shared/color-config";
import { CompactCard, compactButton, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { openDropdownMenu } from "./shared/dropdown-menu";
import { openEntityDetail } from "./shared/entity-detail";
import { errorNotice } from "./shared/error-text";
import { foldArrowStyles } from "./shared/fold-arrow";
import { foldLine, foldMark, foldedRowStyles, midSentence } from "./shared/folded-row";
import { formatClock, formatNumber, formatSpan } from "./shared/formatting";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { HoldRepeat } from "./shared/hold-repeat";
import {
  RunMemory,
  canStart,
  flowTrouble,
  isRunning,
  lastClosed,
  nextAt,
  nextBegin,
  pauseUntil,
  runView,
  stepMinutes,
  zoneViews,
  type RunView,
  type ZoneView,
} from "./shared/irrigation";
import { RUN_SCRIPT, ZONE_DOMAINS, domainOf, guardId, maxMinutes, planId, rainSkip, runData, toDuration, usableZones } from "./shared/irrigation-automation";
import { loadEditor } from "./shared/load-editor";
import { spring, springTransition } from "./shared/motion";
import { parseWeek, type ScheduleWeek } from "./shared/schedule";
import { hassChangeMatters } from "./shared/should-update";
import { showSnackbar } from "./shared/snackbar";
import { pickEntities } from "./shared/stub-entity";
import { TemplatedCard } from "./shared/templated-card";
import { formatCountdown } from "./shared/timer-list";
import { PALETTE, TINT } from "./shared/tokens";
import { VisibleTicker } from "./shared/visible-ticker";
import { buildWavePath, lerpStep } from "./shared/wave";

console.info(
  `%c M3-IRRIGATION-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #9fd6bf; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #9fd6bf; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
const SECONDARY = "var(--secondary-text-color)";
const DAY_MS = 86_400_000;
/** How often a guard that is not there is looked for again. */
const SCAN_MS = 3000;
/** The gap between two zones of one run. */
const HANDOVER_MS = 90_000;

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const swallow = (e: Event): void => e.stopPropagation();

interface Shot {
  height: number;
  clone: HTMLElement;
  parent: Element;
  after: Element[];
}

interface Look {
  views: ZoneView[];
  run: RunView;
  trouble?: "leak" | "dry";
  stuck?: ZoneView;
  now: number;
}

/**
 * The zones of a garden: chosen, started and stopped. The card only starts
 * timers; what opens and closes the valves is in Home Assistant
 * (shared/irrigation-automation.ts), so water never depends on this page.
 */
@customElement("m3-irrigation-card")
export class M3IrrigationCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3IrrigationCardConfig;
  /** The chosen zones, in the order they were tapped. */
  @state() private _sel: string[] = [];
  /** Chosen through "all" (list). */
  @state() private _all = false;
  /** Minutes set for this start only. */
  @state() private _set: Record<string, number> = {};
  @state() private _expanded = false;
  /** Inner width. */
  @state() private _w = 0;
  @state() private _week?: ScheduleWeek;
  @state() private _last?: number;

  private readonly _compact = new CompactCard(this, () => this._config);
  private readonly _fold = new CardFold(this, "m3-irrigation-folded", () => this._look().run.running.length > 0);
  private readonly _hold = new HoldRepeat();
  private readonly _arm = new ArmGuard();
  private readonly _memory = new RunMemory();
  private readonly _clock = new VisibleTicker(this, () => this.requestUpdate());
  private readonly _waves = new VisibleTicker(this, () => this._frame());
  private _waving = false;
  private _resize?: ResizeObserver;
  private _forget = 0;
  private _guards = new Map<string, string>();
  private _scanned = -Infinity;
  private _done: ReadonlySet<string> = new Set();
  private _wasRunning = false;
  private _askedHistory = false;
  private _askedWeek = "";
  private _shape = "";
  private _shots?: Map<string, Shot>;
  private _amp = 0;
  private _phase = 0;
  private _seen?: { hass?: HomeAssistant; config?: M3IrrigationCardConfig; at: number; look: Look };

  public static getStubConfig(hass: HomeAssistant): M3IrrigationCardConfig {
    const valves = pickEntities(hass, { domains: ["valve"] }).slice(0, 4);
    return { type: "custom:m3-irrigation-card", zones: valves.map((entity) => ({ entity })), glass_background: true };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-irrigation-card-editor"));
    return document.createElement("m3-irrigation-card-editor") as unknown as LovelaceCardEditor;
  }

  public setConfig(config: M3IrrigationCardConfig): void {
    this._config = { glass_background: true, animation: "auto", ...config, zones: Array.isArray(config.zones) ? config.zones : [] };
    this._sel = this._sel.filter((id) => usableZones(this._config!.zones).some((z) => z.entity === id));
    this._guards = new Map();
    this._scanned = -Infinity;
    this._fold.configure(config, usableZones(config.zones)[0]?.entity ?? config.name ?? "");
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
    if (changed.has("hass")) this._findGuards();
    const zones = usableZones(c.zones);
    return hassChangeMatters(changed, this.hass, [
      ...zones.flatMap((z) => [z.entity, z.timer, z.moisture_entity, z.battery_entity, this._guards.get(z.entity)]),
      this._guards.get("plan"),
      c.plan_entity,
      c.pause_entity,
      c.winter_entity,
      c.rain_sensor,
      c.rain_entity,
      c.flow_entity,
      c.water_entity,
      c.main_valve,
      c.collapse_state_entity,
    ]);
  }

  /** The guards by their ids. All states are searched for that, so not on every update. */
  private _findGuards(): void {
    const c = this._config!;
    const wanted: [string, string][] = usableZones(c.zones).map((z) => [z.entity, guardId(z.entity)]);
    if (c.plan_entity) wanted.push(["plan", planId(c.plan_entity)]);
    const missing = wanted.filter(([key]) => !this.hass!.states[this._guards.get(key) ?? ""]);
    if (!missing.length || performance.now() - this._scanned < SCAN_MS) return;
    this._scanned = performance.now();
    const ids = new Map(missing.map(([key, id]) => [id, key]));
    for (const st of Object.values(this.hass!.states)) {
      const key = st.entity_id.startsWith("automation.") ? ids.get(String(st.attributes?.id)) : undefined;
      if (key) this._guards.set(key, st.entity_id);
    }
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize = new ResizeObserver(() => this._measure());
    this._resize.observe(this);
    this._clock.connect();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._clock.disconnect();
    this._waves.disconnect();
    this._waving = false;
    this._hold.stop();
    window.clearTimeout(this._forget);
    this._sel = [];
    this._all = false;
    this._set = {};
    this._askedHistory = false;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hass || !this._config) return;
    if (!this._guards.size) this._findGuards();
    const look = this._look();
    const { run, views } = look;
    this._done = this._memory.update(this.hass.states, views);
    // A zone that started, waits or went away is no choice any more.
    const free = this._sel.filter((id) => views.some((v) => v.id === id && canStart(v)));
    if (free.length !== this._sel.length) {
      this._sel = free;
      if (!free.length) this._all = false;
    }
    const busy = run.running.length > 0 || run.waiting.length > 0;
    this._clock.setCadence(busy ? "second" : "minute");
    if (this._wasRunning && !run.running.length) this._last = Date.now();
    this._wasRunning = run.running.length > 0;
    this._shots = undefined;
    const shape = this._shapeOf(look);
    const [fold, was] = [this._folding, this._shape];
    if (was && was !== shape && was.split("|")[0] === fold) this._shots = this._snap();
    this._shape = shape;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._measure();
    if (this._shots) this._move(this._shots);
    this._shots = undefined;
    if (!this.hass || !this._config || !this.isConnected) return;
    void this._askHistory();
    void this._askWeek();
    this._drive();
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

  private get _layout(): "tiles" | "list" | "line" {
    const l = this._config?.layout;
    return l === "list" || l === "line" ? l : "tiles";
  }

  private get _folding(): string {
    return `${this._fold.folded}${this._compact.size ?? ""}`;
  }

  /** The zones as they are; worked out once for each moment. */
  private _look(): Look {
    const now = Date.now();
    const seen = this._seen;
    if (seen && seen.hass === this.hass && seen.config === this._config && now - seen.at < 200) return seen.look;
    const c = this._config;
    const states = this.hass?.states ?? {};
    const views = c ? zoneViews(states, c, now, this._guards) : [];
    if (!this.hass?.services?.script?.[RUN_SCRIPT]) for (const v of views) if (v.phase === "closed") v.guarded = false;
    const look: Look = {
      views,
      run: runView(views),
      trouble: c?.flow_entity ? flowTrouble(states, views, c.flow_entity, c.leak_flow, now) : undefined,
      stuck: views.find((v) => v.phase === "stuck"),
      now,
    };
    this._seen = { hass: this.hass, config: c, at: now, look };
    return look;
  }

  private get _winter(): boolean {
    return this._st(this._config?.winter_entity)?.state === "on";
  }

  private _st(id: string | undefined): HassEntity | undefined {
    const st = id ? this.hass?.states[id] : undefined;
    return st && st.state !== "unavailable" && st.state !== "unknown" ? st : undefined;
  }

  /** Water in the last days, for "last watered": a valve's own state forgets it with a restart. */
  private async _askHistory(): Promise<void> {
    const ids = usableZones(this._config?.zones).map((z) => z.entity);
    if (this._askedHistory || !ids.length || !this.hass?.callWS) return;
    this._askedHistory = true;
    try {
      const history = await this.hass.callWS<Parameters<typeof lastClosed>[0]>({
        type: "history/history_during_period",
        start_time: new Date(Date.now() - 10 * DAY_MS).toISOString(),
        end_time: new Date().toISOString(),
        entity_ids: ids,
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      const last = lastClosed(history);
      if (last && last > (this._last ?? 0)) this._last = last;
    } catch {
      // Without the recorder the line just does not say it.
    }
  }

  private async _askWeek(): Promise<void> {
    const id = this._config?.plan_entity;
    const st = this._st(id);
    if (!id || !st || domainOf(id) !== "schedule") return;
    const key = `${id}:${st.last_updated}`;
    if (key === this._askedWeek) return;
    this._askedWeek = key;
    try {
      const res = await this.hass!.callWS<{ response?: Record<string, Record<string, unknown>> }>({
        type: "call_service",
        domain: "schedule",
        service: "get_schedule",
        target: { entity_id: id },
        return_response: true,
      });
      if (this._askedWeek === key) this._week = parseWeek(res?.response?.[id]);
    } catch {
      // `next_event` still says when it begins while it is off.
    }
  }

  private _next(now: number): number | undefined {
    const st = this._st(this._config?.plan_entity);
    const zone = this.hass?.config?.time_zone;
    if (!st) return undefined;
    if (domainOf(st.entity_id) !== "schedule") return nextAt(st, now, zone);
    if (this._week) return nextBegin(this._week, now, zone);
    const event = Date.parse(String(st.attributes?.next_event ?? ""));
    return st.state === "off" && event > now ? event : undefined;
  }

  // ---- Words ----------------------------------------------------------------

  private _name(v: ZoneView): string {
    return v.zone.name || this.hass?.states[v.id]?.attributes?.friendly_name || v.id;
  }

  private _mins(m: number): string {
    return formatSpan(m * 60_000, this._language);
  }

  private _about(seconds: number): string {
    return this._mins(Math.max(1, Math.ceil(seconds / 60)));
  }

  private _time(ms: number): string {
    return formatClock(new Date(ms).toISOString(), this._language, ms) ?? "";
  }

  /** "today 06:55", "tomorrow 06:00", "Thu 18:00". */
  private _when(ms: number, now = Date.now()): string {
    const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
    const days = Math.round((midnight(ms) - midnight(now)) / DAY_MS);
    const day =
      Math.abs(days) < 2
        ? new Intl.RelativeTimeFormat(this._language, { numeric: "auto" }).format(days, "day")
        : new Intl.DateTimeFormat(this._language, { weekday: "short", ...(Math.abs(days) > 6 ? { day: "numeric", month: "short" } : {}) }).format(ms).replace(/\.$/, "");
    return `${day} ${this._time(ms)}`;
  }

  private _phaseWord(v: ZoneView): string | undefined {
    if (v.phase === "opening") return this._t("irrigation_opening");
    if (v.phase === "closing") return this._t("irrigation_closing");
    if (v.phase === "stuck") return this._t("irrigation_stuck");
    return undefined;
  }

  /** The leading zone in a word or its time: the countdown, or what it does. */
  private _leadText(v: ZoneView, now: number): { text: string; word: boolean } {
    if (!isRunning(v)) return { text: this._t(now - v.since < HANDOVER_MS || this._done.size ? "irrigation_opening" : "irrigation_waiting"), word: true };
    const word = this._phaseWord(v);
    if (word) return { text: word, word: true };
    return v.left === undefined ? { text: this._t("irrigation_endless"), word: true } : { text: formatCountdown(v.left), word: false };
  }

  private _subtitle(look: Look, folded: boolean): string {
    const { run, now } = look;
    const lead = run.lead;
    if (!look.views.length) return this._t("irrigation_none");
    if (this._alarm(look)) return this._t("irrigation_alarm");
    if (this._winter && !lead) return this._t("irrigation_winter");
    if (lead) {
      if (folded) {
        const word = this._phaseWord(lead) ?? (isRunning(lead) && lead.left !== undefined ? this._t("irrigation_left", { t: this._about(lead.left) }) : this._leadText(lead, now).text);
        return foldLine(run.running.length > 1 ? this._t("irrigation_zones", { n: String(run.running.length) }) : this._name(lead), midSentence(word, this._language));
      }
      if (lead.phase === "closing" && !run.waiting.length) return this._t("irrigation_closing_line");
      if (run.left === undefined) return this._t("irrigation_runs");
      const end = this._t("irrigation_ends", { t: this._time(now + run.left * 1000) });
      const of = this._done.size + run.running.length + run.waiting.length;
      if (of < 2 || this._config?.parallel) return end;
      return foldLine(this._t("irrigation_zone_of", { n: String(this._done.size + Math.max(1, run.running.length)), of: String(of) }), midSentence(end, this._language));
    }
    if (folded) {
      const pause = this._pause(now);
      if (pause) return pause.until ? this._t("irrigation_pause_until", { t: this._when(pause.until, now) }) : this._t("irrigation_pause");
      const next = this._next(now);
      if (next) return this._skips(look) ? this._t("irrigation_skipped", { t: capital(this._when(next, now)) }) : foldLine(this._t("irrigation_next"), this._when(next, now));
    }
    return this._last ? foldLine(this._t("irrigation_closed"), this._t("irrigation_last", { t: this._when(this._last, now) })) : this._t("irrigation_closed");
  }

  /** Water that nobody asked for. */
  private _alarm(look: Look): "stuck" | "leak" | undefined {
    return look.stuck ? "stuck" : look.trouble === "leak" ? "leak" : undefined;
  }

  private _pause(now: number): { until?: number } | undefined {
    const st = this._st(this._config?.pause_entity);
    if (!st) return undefined;
    if (domainOf(st.entity_id) === "input_boolean") return st.state === "on" ? {} : undefined;
    const until = pauseUntil(st, now);
    return until ? { until } : undefined;
  }

  private get _planState(): "missing" | "off" | "on" {
    const st = this.hass?.states[this._guards.get("plan") ?? ""];
    return !st || st.state === "unavailable" ? "missing" : st.state === "on" ? "on" : "off";
  }

  /** Whether the plan would leave out its next run as things stand. */
  private _skips(_look: Look): string | undefined {
    const c = this._config!;
    if (this._planState !== "on") return undefined;
    if (this._st(c.rain_sensor)?.state === "on") return this._t("irrigation_rains");
    const st = this._st(c.rain_entity);
    return st && Number(st.state) >= rainSkip(c) ? this._t("irrigation_rain_expected", { mm: this._reading(st) }) : undefined;
  }

  private _reading(st: HassEntity, digits = 1): string {
    const n = Number(st.state);
    const unit = st.attributes?.unit_of_measurement;
    const text = Number.isFinite(n) && st.state !== "" ? formatNumber(this._language, n, { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : digits }) : st.state;
    return unit ? `${text} ${unit}` : text;
  }

  // ---- Choosing ---------------------------------------------------------------

  private _minutes(v: ZoneView): number {
    return canStart(v) ? (this._set[v.id] ?? v.minutes) : v.minutes;
  }

  private _touch(): void {
    window.clearTimeout(this._forget);
    this._forget = window.setTimeout(() => this._drop(), IRRIGATION_FORGET_MS);
  }

  private readonly _drop = (): void => {
    window.clearTimeout(this._forget);
    this._sel = [];
    this._all = false;
    this._set = {};
  };

  private _pick(v: ZoneView): void {
    if (this._config?.read_only) return openEntityDetail(this, v.id);
    if (!canStart(v) || this._look().trouble === "leak") return this._why(v);
    this._touch();
    // Start appears where "all" was; a double tap must not start water.
    if (!this._sel.length) this._arm.arm();
    const has = this._sel.includes(v.id);
    if (this._layout === "list") {
      this._sel = has && !this._all ? [] : [v.id];
      this._arm.arm();
    } else this._sel = has ? this._sel.filter((id) => id !== v.id) : [...this._sel, v.id];
    this._all = false;
  }

  private _pickAll(free: ZoneView[]): void {
    this._touch();
    this._arm.arm();
    this._sel = free.map((v) => v.id);
    this._all = true;
  }

  /** Why a zone cannot be chosen, and what to do about it. */
  private _why(v: ZoneView): void {
    const name = this._name(v);
    if (v.queue) {
      const timer = v.zone.timer!;
      return showSnackbar({
        message: this._t("irrigation_waits", { name }),
        action: { label: this._t("irrigation_remove"), onAction: () => void this._do("irrigation_not_changed", () => this._call("timer", "cancel", timer)) },
      });
    }
    if (isRunning(v) || v.phase === "gone") return openEntityDetail(this, v.id);
    if (!v.guarded) showSnackbar({ message: this._t("irrigation_unguarded_text", { name }), durationMs: 8000 });
  }

  private _nudge(id: string, dir: number): void {
    const v = this._look().views.find((x) => x.id === id);
    if (!v) return this._hold.stop();
    const next = stepMinutes(this._minutes(v), dir, maxMinutes(this._config!));
    if (next === this._minutes(v)) return this._hold.stop();
    this._set = { ...this._set, [id]: next };
    this._touch();
  }

  // ---- Doing --------------------------------------------------------------------

  private _call(domain: string, service: string, entity_id: string | string[], data: Record<string, unknown> = {}): Promise<unknown> {
    return Promise.resolve(this.hass!.callService(domain, service, data, { entity_id }));
  }

  private _shut(id: string): Promise<unknown> {
    if (!ZONE_DOMAINS.includes(domainOf(id))) return Promise.resolve();
    return domainOf(id) === "valve" ? this._call("valve", "close_valve", id) : this._call("homeassistant", "turn_off", id);
  }

  private async _do(failed: TranslationKey, run: () => Promise<unknown>, more?: { text?: string; again?: () => void }): Promise<boolean> {
    try {
      await run();
      return true;
    } catch (e) {
      const notice = errorNotice(this._t(failed), e, this._language);
      showSnackbar({
        ...notice,
        message: more?.text ? `${notice.message.replace(/\.$/, "")}. ${more.text}` : notice.message,
        tone: "error",
        ...(more?.again ? { action: { label: this._t("schedule_retry"), onAction: more.again } } : {}),
      });
      return false;
    }
  }

  private readonly _start = async (): Promise<void> => {
    const { views } = this._look();
    const chosen = this._sel.map((id) => views.find((v) => v.id === id)).filter((v): v is ZoneView => !!v && canStart(v));
    if (this._arm.tooSoon || !chosen.length || !this.hass) return;
    const data = runData(
      this._config!,
      chosen.map((v) => ({ zone: v.zone, minutes: this._minutes(v) })),
    );
    const focused = (this.renderRoot as ShadowRoot).activeElement?.classList.contains("start");
    const kept = { sel: this._sel, all: this._all, set: this._set };
    this._drop();
    const ok = await this._do("irrigation_not_started", () => Promise.resolve(this.hass!.callService("script", RUN_SCRIPT, data)));
    if (!ok) {
      this._sel = kept.sel;
      this._all = kept.all;
      this._set = kept.set;
      this._touch();
      return;
    }
    await this.updateComplete;
    // The button that was pressed is gone; the keyboard goes on at Stop.
    if (focused) this.renderRoot.querySelector<HTMLElement>(".stop")?.focus({ preventScroll: true });
  };

  /**
   * Both at once: the timers, so that no guard opens anything again, and the
   * valves themselves, in case a guard is switched off.
   */
  private readonly _stop = (e?: Event, all = false): void => {
    e?.stopPropagation();
    const { views, run } = this._look();
    const timers = views.filter((v) => ["active", "paused"].includes(this.hass?.states[v.zone.timer ?? ""]?.state ?? "")).map((v) => v.zone.timer!);
    const valves = (all ? views : run.running).map((v) => v.id);
    this._drop();
    void this._do(
      "irrigation_not_stopped",
      async () => {
        const results = await Promise.allSettled([...(timers.length ? [this._call("timer", "cancel", timers)] : []), ...valves.map((id) => this._shut(id))]);
        const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed) throw failed.reason;
      },
      { text: this._t("irrigation_still_flows"), again: () => this._stop(undefined, all) },
    );
  };

  private readonly _skip = (): void => {
    const timers = this._look()
      .run.running.map((v) => v.zone.timer)
      .filter((id): id is string => this.hass?.states[id ?? ""]?.state === "active");
    void this._do("irrigation_not_changed", () => this._call("timer", "finish", timers));
  };

  private _longer(v: ZoneView): void {
    if (v.left === undefined) return;
    // `timer.change` refuses to go past the length it was started with before
    // Home Assistant 2026; starting it again with what is left does the same.
    const seconds = Math.min(v.left + IRRIGATION_MORE_MINUTES * 60, maxMinutes(this._config!) * 60);
    void this._do("irrigation_not_changed", () => this._call("timer", "start", v.zone.timer!, { duration: toDuration(seconds) }));
  }

  private _pauseMenu(anchor: HTMLElement): void {
    const id = this._config!.pause_entity!;
    const now = Date.now();
    if (domainOf(id) === "input_boolean") return this._setPause(true);
    openDropdownMenu({
      anchor,
      label: this._t("irrigation_pause"),
      items: [2, 4, 7].map((days) => ({
        value: String(now + days * DAY_MS),
        label: `${formatSpan(days * DAY_MS, this._language)}, ${this._t("irrigation_until", { t: this._when(now + days * DAY_MS, now) })}`,
        icon: "mdi:umbrella-outline",
      })),
      onSelect: (value) => this._setPause(Number(value)),
    });
  }

  private _setPause(to: number | boolean): void {
    const id = this._config!.pause_entity!;
    void this._do("irrigation_not_changed", () =>
      typeof to === "boolean" && domainOf(id) === "input_boolean"
        ? this._call("input_boolean", to ? "turn_on" : "turn_off", id)
        : this._call("input_datetime", "set_datetime", id, { timestamp: Math.floor(Number(to || Date.now() - 60_000) / 1000) }),
    );
  }

  // ---- One movement --------------------------------------------------------------

  /** What decides which blocks there are and how tall they stand. */
  private _shapeOf(look: Look): string {
    const { run } = look;
    const lead = run.lead;
    return [
      this._folding,
      this._alarm(look),
      this._winter,
      run.running.map((v) => v.id).join(),
      run.waiting.length > 0,
      lead ? this._note(look, lead) : "",
      this._sel.length > 0,
      this._layout === "list" ? this._sel.join() + String(this._all) : "",
      this._expanded,
    ].join("|");
  }

  private _snap(): Map<string, Shot> | undefined {
    if (!shouldAnimate(this._config?.animation)) return undefined;
    const shots = new Map<string, Shot>();
    this.renderRoot.querySelectorAll(".ghost").forEach((el) => el.remove());
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>("[data-k]")) {
      const after: Element[] = [];
      for (let n = el.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
      shots.set(el.dataset.k!, { height: el.offsetHeight, clone: el.cloneNode(true) as HTMLElement, parent: el.parentElement!, after });
      el.getAnimations().forEach((a) => a.id === "irrigation" && a.cancel());
    }
    return shots;
  }

  /**
   * Every block that comes, goes or changes its height does so on one spring;
   * what is below it moves along in the flow. A block that goes leaves a copy
   * in front of its next sibling that is still there.
   */
  private _move(before: Map<string, Shot>): void {
    const now = [...this.renderRoot.querySelectorAll<HTMLElement>("[data-k]")];
    const keys = new Set(now.map((el) => el.dataset.k));
    const inner = this.renderRoot.querySelector(".card-inner");
    const gapOf = (el: Element): number => parseFloat(getComputedStyle(el).rowGap) || 0;
    if (!inner) return;
    const timing = spring("default-spatial", this);
    const play = (el: HTMLElement, frames: Keyframe[]): Animation => {
      const a = el.animate(frames, timing);
      a.id = "irrigation";
      return a;
    };
    for (const el of now) {
      const was = before.get(el.dataset.k!)?.height;
      const to = el.offsetHeight;
      if (was === undefined) {
        const gap = gapOf(el.parentElement!);
        play(el, [
          { height: "0px", minHeight: 0, marginTop: `${-gap}px`, paddingTop: 0, paddingBottom: 0, opacity: 0, overflow: "clip" },
          { opacity: 0.35, offset: 0.12 },
          { height: `${to}px`, minHeight: 0, marginTop: 0, opacity: 1, overflow: "clip" },
        ]);
      } else if (Math.abs(was - to) > 1)
        play(el, [
          { height: `${was}px`, minHeight: 0, overflow: "clip" },
          { height: `${to}px`, minHeight: 0, overflow: "clip" },
        ]);
    }
    for (const [key, { clone, parent, after, height }] of before) {
      if (keys.has(key) || !parent.isConnected) continue;
      const gap = gapOf(parent);
      clone.classList.add("ghost");
      clone.removeAttribute("data-k");
      clone.inert = true;
      clone.setAttribute("aria-hidden", "true");
      parent.insertBefore(clone, after.find((n) => n.parentElement === parent && !n.classList.contains("ghost")) ?? null);
      const drop = (): void => clone.remove();
      play(clone, [
        { height: `${height}px`, minHeight: 0, marginTop: 0, opacity: 1, overflow: "clip" },
        { opacity: 0, offset: 0.3 },
        { height: "0px", minHeight: 0, marginTop: `${-gap}px`, paddingTop: 0, paddingBottom: 0, opacity: 0, overflow: "clip" },
      ]).finished.then(drop, drop);
    }
  }

  // ---- The wave ---------------------------------------------------------------------

  private _flows(look = this._look()): boolean {
    return look.trouble !== "dry" && look.run.running.some((v) => v.phase === "open" && !v.lost);
  }

  /** The wave moves only while there is one to see. */
  private _drive(): void {
    const there = !!this.renderRoot.querySelector(".wv");
    const animate = shouldAnimate(this._config?.animation);
    if (!animate) this._amp = this._flows() ? IRRIGATION_WAVE.amplitude : 0;
    const wanted = there && animate;
    if (wanted !== this._waving) {
      this._waving = wanted;
      this._waves.setCadence("frame");
      if (wanted) this._waves.connect();
      else this._waves.disconnect();
    }
    if (there) this._draw();
    else this._amp = 0;
  }

  private _frame(): void {
    const flows = this._flows();
    this._amp = lerpStep(this._amp, flows ? IRRIGATION_WAVE.amplitude : 0, 0.12);
    if (!flows && this._amp < 0.05) return;
    this._phase += IRRIGATION_WAVE.speed;
    this._draw();
  }

  private _draw(): void {
    const { run } = this._look();
    const { height, length, gap } = IRRIGATION_WAVE;
    const mid = height / 2;
    for (const el of this.renderRoot.querySelectorAll<SVGElement>(".wv:not(.ghost .wv)")) {
      const v = run.running.find((x) => x.id === el.dataset.z) ?? run.lead;
      const w = el.clientWidth;
      const [on, rest] = [el.querySelector(".on"), el.querySelector(".tr")];
      if (!v || !w || !on || !rest) continue;
      const done = v.left === undefined ? 1 : Math.min(1, Math.max(0, 1 - v.left / (v.total || 1)));
      const x = v.left === undefined ? w - 3 : 6 + done * (w - 12);
      on.setAttribute("d", buildWavePath(3, Math.max(x - 3, 0.1), this._amp, length, -this._phase, mid));
      rest.setAttribute("d", v.left !== undefined && x + gap < w - 3 ? `M${x + gap},${mid}L${w - 3},${mid}` : "");
    }
  }

  // ---- Render --------------------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const look = this._look();
    const { views, run } = look;
    const alarm = this._alarm(look);
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_IRRIGATION_RADIUS, cfg.corners);
    const cssVars = this._colors(run.running.length > 0, !!alarm, textColorCss, secondaryTextColorCss);
    const animate = shouldAnimate(cfg.animation);
    const name = cfg.name || this._t("irrigation_title");
    const icon = cfg.icon || DEFAULT_IRRIGATION_ICON;
    const surface = cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "";
    const size = this._compact.size;
    if (size) return this._renderCompact(size, { look, name, icon, cssVars, radius, surface, animate });

    const folded = this._fold.folded;
    const list = this._layout === "list";
    const busy = !!run.lead;
    const stop = busy && !cfg.read_only && !alarm && (folded || list) ? this._renderStop(folded ? "small disc" : "small") : undefined;
    const lead = run.lead ?? views[0];
    const live = run.lead && isRunning(run.lead) ? foldLine(this._name(run.lead), this._t("irrigation_runs"), this._mins(run.lead.minutes)) : "";
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner lay-${this._layout} ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._w >= IRRIGATION_WIDE ? "wide" : ""} ${this._w && this._w < IRRIGATION_SLIM ? "slim" : ""} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
          @keydown=${this._key}
        >
          ${renderCardHeader({
            icon,
            name,
            subtitle: this._subtitle(look, folded),
            onClick: this._compact.opened ? this._close : lead ? () => openEntityDetail(this, lead.id) : undefined,
            mark: folded ? foldMark(this, alarm ? "attention" : busy ? "running" : "off", alarm ? PALETTE.heat : this._accent) : undefined,
            right: this._fold.right(stop, name),
          })}
          <span class="sr-only" aria-live="polite">${live}</span>
          ${alarm ? this._renderAlarm(look) : nothing}
          ${folded
            ? nothing
            : !views.length
              ? html`<p class="hint">${this._t("irrigation_empty")}</p>`
              : this._winter && !busy
                ? this._renderWinter()
                : html`
                    ${this._layout === "line" ? this._renderHero(look) : !list && busy && !look.stuck ? this._renderRun(look) : nothing}
                    ${list ? this._renderList(look) : this._layout === "line" ? this._renderPipe(look) : this._renderTiles(look)}
                    ${this._renderMoreZones(look)}
                    ${this._layout === "line" && !alarm ? this._renderActs(look, false) : nothing}
                    ${list ? nothing : this._renderDock(look)}
                    ${this._renderPlan(look)} ${this._renderChips()}
                  `}
        </div>
      </ha-card>
    `;
  }

  private readonly _close = (): void => {
    this._drop();
    this._compact.close();
  };

  private readonly _key = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !this._sel.length) return;
    e.stopPropagation();
    this._drop();
  };

  private get _accent(): string {
    return resolveThemeColor(this._config?.accent_color ?? "primary");
  }

  private _colors(on: boolean, alarm: boolean, text: string, secondary: string): string {
    const accent = this._accent;
    const tone = (percent: number, color = TEXT): string => tintOn(this, color, undefined, percent);
    const fill = fillColor(this, accent);
    const low = tone(TINT.low);
    const run = tone(TINT.medium, accent);
    const warn = tone(TINT.medium, PALETTE.solar);
    const heat = fillColor(this, PALETTE.heat);
    return buildCssVars({
      "m3p-text": text,
      "m3p-secondary-text": secondary,
      "m3p-icon-bg": alarm ? tone(TINT.container, PALETTE.heat) : on ? fill : low,
      "m3p-icon-color": alarm ? tintInk(this, PALETTE.heat, undefined, TINT.container, 3) : on ? inkOn(fill, this) : foregroundOn(secondary, low, 4.5, this),
      "t-low": tone(TINT.subtle),
      "t-mid": low,
      "t-ctl": tone(TINT.medium),
      "t-num": tone(TINT.container),
      fill,
      "fill-ink": inkOn(fill, this),
      run,
      "run-ink": tintInk(this, accent, undefined, TINT.medium),
      "run-quiet": foregroundOn(secondary, run, 4.5, this),
      strong: tone(TINT.strong, accent),
      "strong-ink": tintInk(this, accent, undefined, TINT.strong),
      "strong-quiet": foregroundOn(secondary, tone(TINT.strong, accent), 4.5, this),
      quiet: foregroundOn(secondary, low, 4.5, this),
      outline: foregroundOn(SECONDARY, tone(TINT.subtle), 3, this),
      warn,
      "warn-ink": tintInk(this, PALETTE.solar, undefined, TINT.medium),
      "warn-quiet": foregroundOn(secondary, warn, 4.5, this),
      "warn-line": foregroundOn(PALETTE.solar, warn, 3, this),
      "warn-strong": tone(TINT.strong, PALETTE.solar),
      "warn-strong-ink": tintInk(this, PALETTE.solar, undefined, TINT.strong),
      dry: foregroundOn(PALETTE.solar, low, 4.5, this),
      heat,
      "heat-ink": inkOn(heat, this),
    });
  }

  private _renderStop(cls: string): TemplateResult {
    return html`<button class="stop ${cls}" aria-label=${this._t("irrigation_stop_all")} @click=${this._stop} @keydown=${swallow}>
      <ha-icon icon="mdi:stop"></ha-icon>${cls.includes("disc") ? nothing : html`<span>${this._t("irrigation_stop")}</span>`}
    </button>`;
  }

  private _renderAlarm(look: Look): TemplateResult {
    const { stuck, now } = look;
    const main = this._config?.main_valve;
    const flow = this._st(this._config?.flow_entity);
    const since = stuck?.openSince ? Math.max(now - (Date.parse(this.hass!.states[stuck.zone.timer ?? ""]?.last_changed ?? "") || now), 60_000) : 0;
    return html`<div class="alarm" role="alert" data-k="alarm">
      <ha-icon icon="mdi:water-alert"></ha-icon>
      <div class="alarm-text">
        <b>${stuck ? this._t("irrigation_stuck_title", { name: this._name(stuck) }) : this._t("irrigation_leak_title")}</b>
        <span>${stuck ? this._t("irrigation_stuck_text", { t: this._mins(Math.floor(since / 60_000)) }).replace("..", ".") : flow ? this._reading(flow, 2) : ""}</span>
      </div>
      ${this._config?.read_only
        ? nothing
        : html`<button
            @click=${() => {
              if (!stuck && main) void this._do("irrigation_not_stopped", () => this._shut(main), { text: this._t("irrigation_still_flows") });
              else this._stop(undefined, true);
            }}
          >
            ${this._t(stuck ? "irrigation_close_again" : main ? "irrigation_close_main" : "irrigation_close_all")}
          </button>`}
    </div>`;
  }

  private _renderWinter(): TemplateResult {
    const id = this._config!.winter_entity!;
    return html`<div class="strip" data-k="winter">
      <div class="strip-info">
        <ha-icon icon="mdi:snowflake"></ha-icon>
        <div class="strip-text"><b>${this._t("irrigation_winter_title")}</b><span>${this._t("irrigation_winter_text")}</span></div>
      </div>
      ${this._config?.read_only
        ? nothing
        : html`<button class="strip-btn" @click=${() => void this._do("irrigation_not_changed", () => this._call("input_boolean", "turn_off", id))}>${this._t("irrigation_winter_end")}</button>`}
    </div>`;
  }

  // ---- What runs

  private _count(v: ZoneView, now: number): TemplateResult {
    const { text, word } = this._leadText(v, now);
    return html`<b class="count ${word ? "word" : ""}" role=${word ? nothing : "timer"} aria-label=${word ? nothing : this._t("irrigation_left", { t: this._about(v.left ?? 0) })}>${text}</b>`;
  }

  private _note(look: Look, v: ZoneView): string {
    if (!isRunning(v)) return "";
    if (v.lost) return this._t("irrigation_lost");
    if (v.late) return this._t("irrigation_late");
    if (v.phase !== "open") return "";
    if (v.left === undefined) return this._t("irrigation_endless_text", { t: this._time(v.openSince ?? look.now) });
    return look.trouble === "dry" ? this._t("irrigation_dry") : "";
  }

  private _wave(v: ZoneView): TemplateResult {
    return html`<svg class="wv" data-z=${v.id} aria-hidden="true"><path class="on" fill="none"></path><path class="tr" fill="none"></path></svg>`;
  }

  private _renderRun(look: Look): TemplateResult {
    const { run, now } = look;
    const v = run.lead!;
    const note = this._note(look, v);
    const acts = this._renderActs(look, true);
    const inline = !run.waiting.length && acts !== nothing;
    return html`<div class="run ${note ? "warn" : ""}" data-k="run">
      <div class="run-top">
        <div class="run-name">
          <span class="who">${run.running.length > 1 ? this._t("irrigation_zones", { n: String(run.running.length) }) : this._name(v)}</span>
          ${this._count(v, now)}
        </div>
        ${this._config?.read_only ? nothing : this._renderStop("big")}
      </div>
      ${inline ? nothing : this._wave(v)} ${note ? html`<p class="note">${note}</p>` : nothing} ${acts}
    </div>`;
  }

  private _renderActs(look: Look, inside: boolean): TemplateResult | typeof nothing {
    const { run } = look;
    const v = run.lead;
    if (!v || !isRunning(v) || this._config?.read_only || v.left === undefined || v.phase === "stuck") return nothing;
    const next = run.waiting[0];
    const busy = v.phase !== "open";
    const full = v.left > maxMinutes(this._config!) * 60 - 60;
    const add = this._mins(IRRIGATION_MORE_MINUTES);
    return html`<div class="acts" data-k=${inside ? nothing : "acts"}>
      ${!next && inside && this._layout === "tiles" ? this._wave(v) : nothing}
      <button class="act" ?disabled=${busy || full} aria-label=${this._t("irrigation_longer", { t: add })} @click=${() => this._longer(v)}>+${add}</button>
      ${next
        ? html`<button class="act grow" ?disabled=${busy} aria-label=${this._t("irrigation_skip", { name: this._name(next) })} @click=${this._skip}>
            <span>${this._t("irrigation_then", { name: this._name(next) })}</span><ha-icon icon="mdi:skip-next"></ha-icon>
          </button>`
        : nothing}
    </div>`;
  }

  // ---- A zone

  private _zoneClass(v: ZoneView): string {
    const at = this._sel.indexOf(v.id);
    return [
      at >= 0 ? "sel" : "",
      at >= 0 && this._sel.length > 1 && at === this._sel.length - 1 ? "cur" : "",
      v.queue ? "wait" : "",
      this._done.has(v.id) ? "done" : "",
      isRunning(v) ? "go" : "",
      v.phase === "stuck" ? "bad" : "",
      v.phase === "gone" || (!v.guarded && !isRunning(v)) ? "pale" : "",
    ].join(" ");
  }

  /** The icon's place also says where in the order a zone stands: its number, or a check. */
  private _well(v: ZoneView): TemplateResult {
    const at = this._sel.indexOf(v.id);
    const n = at >= 0 ? (this._sel.length > 1 ? at + 1 : 0) : v.queue;
    const icon = v.phase === "gone" ? "mdi:alert-circle-outline" : at >= 0 || (this._done.has(v.id) && !isRunning(v)) ? "mdi:check" : (v.zone.icon ?? DEFAULT_IRRIGATION_ICON);
    return html`<span class="well">${n ? html`<b>${n}</b>` : html`<ha-icon icon=${icon}></ha-icon>`}</span>`;
  }

  private _zoneSub(v: ZoneView): TemplateResult | string {
    if (v.phase === "gone") {
      const flat = v.battery === 0;
      return html`<ha-icon icon=${flat ? "mdi:battery-alert-variant-outline" : "mdi:wifi-off"}></ha-icon>${this._t(flat ? "irrigation_battery_empty" : "irrigation_gone")}`;
    }
    const word = this._phaseWord(v);
    if (word) return word;
    if (v.phase === "open") return v.left === undefined ? this._t("irrigation_endless") : this._t("irrigation_left", { t: this._about(v.left) });
    if (!v.guarded) return this._t("irrigation_unguarded");
    const low = v.moisture !== undefined && v.moisture < (Number(this._config?.moisture_low) || DEFAULT_IRRIGATION_MOISTURE_LOW);
    const percent = (n: number): string => `${formatNumber(this._language, n, { maximumFractionDigits: 0 })} %`;
    return html`${this._mins(this._minutes(v))}${v.moisture !== undefined ? html`<i class=${low ? "low" : ""}><ha-icon icon="mdi:water-percent"></ha-icon>${percent(v.moisture)}</i>` : nothing}${v.battery !== undefined && v.battery < 15
      ? html`<i class="low"><ha-icon icon="mdi:battery-10"></ha-icon>${percent(v.battery)}</i>`
      : nothing}`;
  }

  private _said(v: ZoneView): string {
    const at = this._sel.indexOf(v.id);
    return [
      this._name(v),
      v.phase === "gone" ? this._t("irrigation_gone") : (this._phaseWord(v)?.replace(/\s*…$/, "") ?? (v.phase === "open" ? this._t("irrigation_runs") : v.guarded ? this._mins(this._minutes(v)) : this._t("irrigation_unguarded"))),
      v.queue ? this._t("irrigation_waiting") : "",
      this._done.has(v.id) ? this._t("irrigation_done") : "",
      at >= 0 && this._sel.length > 1 ? this._t("irrigation_number", { n: String(at + 1) }) : "",
      v.moisture !== undefined ? this._t("irrigation_moisture", { n: String(Math.round(v.moisture)) }) : "",
    ]
      .filter(Boolean)
      .join(", ");
  }

  private _visible(views: ZoneView[]): ZoneView[] {
    if (this._expanded || views.length <= IRRIGATION_MAX_ZONES + 1) return views;
    // What runs, waits or is chosen is never hidden.
    return views.filter((v, i) => i < IRRIGATION_MAX_ZONES || isRunning(v) || v.queue || this._sel.includes(v.id));
  }

  private _renderMoreZones(look: Look): TemplateResult | typeof nothing {
    if (look.views.length <= IRRIGATION_MAX_ZONES + 1) return nothing;
    const over = look.views.length - this._visible(look.views).length;
    if (!over && !this._expanded) return nothing;
    return html`<button class="more ${this._expanded ? "open" : ""}" aria-expanded=${this._expanded ? "true" : "false"} @click=${() => (this._expanded = !this._expanded)}>
      <span>${this._expanded ? this._t("plant_show_less") : this._t("active_show_more", { n: String(over) })}</span><ha-icon icon="mdi:chevron-down"></ha-icon>
    </button>`;
  }

  // ---- Tiles

  private _renderTiles(look: Look): TemplateResult {
    const views = this._visible(look.views);
    const n = views.length;
    const cols = Math.min(n, this._w >= IRRIGATION_WIDER ? 4 : this._w >= IRRIGATION_WIDE && n !== 4 ? 3 : 2);
    const rest = n % cols;
    const rows = Math.ceil(n / cols);
    return html`<div class="tiles" data-k="tiles" style=${`grid-template-columns: repeat(${cols}, minmax(0, 1fr));`} role="group" aria-label=${this._t("irrigation_zones_label")}>
      ${repeat(
        views,
        (v) => v.id,
        (v, i) => {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const end = c === cols - 1 || i === n - 1;
          const px = (outer: boolean): string => (outer ? "20px" : "8px");
          const span = i === n - 1 && rest ? cols - rest + 1 : 1;
          return html`<button
            class="zone-tile ${this._zoneClass(v)}"
            style=${`grid-column: span ${span}; --r: ${px(!r && !c)} ${px(!r && end)} ${px(r === rows - 1 && end)} ${px(r === rows - 1 && !c)};`}
            aria-pressed=${this._sel.includes(v.id) ? "true" : "false"}
            aria-disabled=${canStart(v) ? nothing : "true"}
            aria-label=${this._said(v)}
            @click=${() => this._pick(v)}
          >
            ${this._well(v)}<span class="zone-text"><span class="zone-name">${this._name(v)}</span><span class="zone-sub">${this._zoneSub(v)}</span></span>
          </button>`;
        },
      )}
    </div>`;
  }

  // ---- Choosing how long, and starting

  private _renderStepper(v: ZoneView, plain: boolean): TemplateResult {
    const m = this._minutes(v);
    const max = maxMinutes(this._config!);
    const button = (dir: 1 | -1): TemplateResult => {
      const h = this._hold.hold(() => this._nudge(v.id, dir));
      return html`<button
        ?disabled=${dir < 0 ? m <= 1 : m >= max}
        aria-label=${this._t(dir < 0 ? "irrigation_shorter_zone" : "irrigation_longer_zone", { name: this._name(v) })}
        @pointerdown=${h.down}
        @pointerup=${h.up}
        @pointerleave=${h.up}
        @pointercancel=${h.up}
        @click=${h.click}
        @contextmenu=${h.menu}
      >
        <ha-icon icon=${dir < 0 ? "mdi:minus" : "mdi:plus"}></ha-icon>
      </button>`;
    };
    return html`<div class="stepper" role="group" aria-label=${this._t("irrigation_duration", { name: this._name(v) })}>
      ${button(-1)}
      <div class="value" aria-live="polite">${plain ? nothing : html`<small>${this._name(v)}</small>`}<b>${this._mins(m)}</b></div>
      ${button(1)}
    </div>`;
  }

  private _sum(views: ZoneView[]): number {
    const all = views.map((v) => this._minutes(v));
    return this._config?.parallel ? Math.max(0, ...all) : all.reduce((s, m) => s + m, 0);
  }

  private _renderStart(look: Look): TemplateResult {
    const chosen = look.views.filter((v) => this._sel.includes(v.id));
    const later = !!look.run.lead && !this._config?.parallel;
    const n = chosen.length;
    const sum = this._mins(this._sum(chosen));
    const who = n === 1 ? this._name(chosen[0]) : this._t("irrigation_zones", { n: String(n) });
    return html`<button class="start" aria-label=${this._t(later ? "irrigation_start_later" : "irrigation_start_now", { name: who, t: sum })} @click=${this._start}>
      <ha-icon icon=${later ? "mdi:playlist-plus" : "mdi:play"}></ha-icon>
      <span>${this._t(later ? "irrigation_after" : "irrigation_start")}${n > 1 ? html`<small>${sum}</small>` : nothing}</span>
    </button>`;
  }

  private _renderDock(look: Look): TemplateResult | typeof nothing {
    if (this._config?.read_only) return nothing;
    const free = look.trouble === "leak" ? [] : look.views.filter(canStart);
    const current = look.views.find((v) => v.id === this._sel[this._sel.length - 1]);
    if (current)
      return html`<div class="dock" data-k="dock">
        <button class="round" aria-label=${this._t("irrigation_unselect")} @click=${this._drop}><ha-icon icon="mdi:close"></ha-icon></button>
        ${this._renderStepper(current, this._sel.length === 1)}${this._renderStart(look)}
      </div>`;
    if (look.run.lead || free.length < 2) return nothing;
    return html`<div class="dock" data-k="dock">
      <button class="all" @click=${() => this._pickAll(free)}>
        <ha-icon icon="mdi:check-all"></ha-icon><span>${this._t("irrigation_all")}</span><small>${this._mins(this._sum(free))}</small>
      </button>
    </div>`;
  }

  // ---- A row for each zone

  private _renderList(look: Look): TemplateResult {
    const { run, now } = look;
    const views = this._visible(look.views);
    const free = look.trouble === "leak" ? [] : look.views.filter(canStart);
    const allRow = !this._config?.read_only && !run.lead && free.length > 1;
    const open = (v?: ZoneView): boolean => !!v && !this._all && this._sel.includes(v.id);
    const big = (v?: ZoneView): boolean => !!v && isRunning(v) && v.phase !== "stuck";
    const solo = (v?: ZoneView): boolean => !v || open(v) || big(v);
    const all = this._all && this._sel.length > 0;
    const row = (v: ZoneView, i: number): TemplateResult => {
      const [o, b] = [open(v), big(v)];
      const next = views[i + 1];
      const last = !next && !allRow;
      const note = b ? this._note(look, v) : "";
      const top = o || b || solo(views[i - 1]) ? 16 : 4;
      const bottom = o || b || last || (next ? solo(next) : all) ? 16 : 4;
      const can = canStart(v);
      return html`<li
        class="zone-row ${this._zoneClass(v)} ${o ? "open" : ""} ${b ? "big" : ""} ${note ? "warn" : ""} ${(o || b) && i ? "gap-top" : ""} ${(o || b) && !last ? "gap-bottom" : ""}"
        data-k=${`zone:${v.id}`}
        style=${`--rt: ${top}px; --rb: ${bottom}px;`}
      >
        <button class="row-head m3-no-state" aria-expanded=${can ? (o ? "true" : "false") : nothing} aria-disabled=${can ? nothing : "true"} aria-label=${this._said(v)} @click=${() => this._pick(v)}>
          ${this._well(v)}<span class="zone-text"><span class="zone-name">${this._name(v)}</span>${b ? nothing : html`<span class="zone-sub">${this._zoneSub(v)}</span>`}</span>
          ${b ? this._count(v, now) : can && !this._config?.read_only ? html`<ha-icon class="chev ${o ? "up" : ""}" icon="mdi:chevron-down"></ha-icon>` : nothing}
        </button>
        ${o ? html`<div class="inside"><div class="dock">${this._renderStepper(v, true)}${this._renderStart(look)}</div></div>` : nothing}
        ${b ? html`<div class="inside">${this._wave(v)}${note ? html`<p class="note">${note}</p>` : nothing}${v === run.lead ? this._renderActs(look, true) : nothing}</div>` : nothing}
      </li>`;
    };
    const sum = this._sum(free);
    return html`<ul class="rows">
      ${repeat(views, (v) => v.id, row)}
      ${allRow
        ? html`<li class="zone-row ${all ? "open gap-top" : ""}" data-k="zone:all" style=${`--rt: ${all || solo(views[views.length - 1]) ? 16 : 4}px; --rb: 16px;`}>
            <button class="row-head m3-no-state" aria-expanded=${all ? "true" : "false"} @click=${() => (all ? this._drop() : this._pickAll(free))}>
              <span class="well"><ha-icon icon="mdi:format-list-numbered"></ha-icon></span>
              <span class="zone-text"
                ><span class="zone-name">${this._t(this._config?.parallel ? "irrigation_all_at_once" : "irrigation_all_in_turn")}</span
                ><span class="zone-sub">${foldLine(this._t("irrigation_zones", { n: String(free.length) }), this._mins(sum), this._t("irrigation_until", { t: this._time(now + sum * 60_000) }))}</span></span
              >
              <ha-icon class="chev ${all ? "up" : ""}" icon="mdi:chevron-down"></ha-icon>
            </button>
            ${all ? html`<div class="inside"><div class="dock">${this._renderStart(look)}</div></div>` : nothing}
          </li>`
        : nothing}
    </ul>`;
  }

  // ---- The whole run as one line

  private _renderHero(look: Look): TemplateResult {
    const { run, views, now } = look;
    const v = run.lead;
    const chosen = views.filter((x) => this._sel.includes(x.id));
    const note = v ? this._note(look, v) : "";
    const zones = (n: number): string => this._t("irrigation_zones", { n: String(n) });
    const who = v ? (run.running.length > 1 ? zones(run.running.length) : this._name(v)) : chosen.length === 1 ? this._name(chosen[0]) : chosen.length ? zones(chosen.length) : this._t("irrigation_all_zones");
    return html`<div class="hero ${note ? "warn" : ""}" data-k="hero">
      <div class="run-name">
        <span class="who">${who}</span>
        ${v ? this._count(v, now) : html`<b class="count">${this._mins(this._sum(chosen.length ? chosen : views.filter((x) => x.phase !== "gone" && x.guarded)))}</b>`}
        ${note ? html`<p class="note">${note}</p>` : nothing}
      </div>
      ${v && !this._config?.read_only && !this._alarm(look) ? this._renderStop("big") : nothing}
    </div>`;
  }

  private _renderPipe(look: Look): TemplateResult {
    const views = this._visible(look.views);
    return html`<div class="pipe" data-k="pipe" role="group" aria-label=${this._t("irrigation_zones_label")}>
      ${repeat(
        views,
        (v) => v.id,
        (v, i) => {
          const at = this._sel.indexOf(v.id);
          const m = this._minutes(v);
          const done = v.left !== undefined && isRunning(v) ? Math.min(100, Math.max(0, (1 - v.left / (v.total || 1)) * 100)) : 0;
          const icon = v.phase === "gone" ? "mdi:alert-circle-outline" : this._done.has(v.id) && at < 0 ? "mdi:check" : (v.zone.icon ?? DEFAULT_IRRIGATION_ICON);
          return html`<button
            class="piece ${this._zoneClass(v)} ${i ? "" : "first"} ${i === views.length - 1 ? "last" : ""}"
            style=${`flex-grow: ${m};`}
            title=${this._name(v)}
            aria-pressed=${at >= 0 ? "true" : "false"}
            aria-disabled=${canStart(v) ? nothing : "true"}
            aria-label=${this._said(v)}
            @click=${() => this._pick(v)}
          >
            ${isRunning(v) ? html`<i class="fill" style=${`width: ${done}%;`}></i>` : nothing}
            <span class="piece-text"
              ><ha-icon icon=${icon}></ha-icon><small>${v.phase === "gone" || (!v.guarded && !isRunning(v)) ? "–" : at >= 0 && this._sel.length > 1 ? `${at + 1}.` : m}</small></span
            >
          </button>`;
        },
      )}
    </div>`;
  }

  // ---- The next run, and the readings

  private _renderPlan(look: Look): TemplateResult | typeof nothing {
    const c = this._config!;
    const { now, views } = look;
    const pause = this._pause(now);
    const next = this._next(now);
    if (!next && !pause && !c.pause_entity) return nothing;
    const skipped = next && this._skips(look);
    const ready = views.filter((v) => v.phase !== "gone" && v.guarded);
    const state = this._planState;
    let [icon, title, text] = ["mdi:calendar-clock", next ? capital(this._when(next, now)) : this._t("irrigation_no_next"), ""];
    if (pause) {
      icon = "mdi:umbrella-outline";
      title = pause.until ? this._t("irrigation_pause_until", { t: this._when(pause.until, now) }) : this._t("irrigation_pause");
      text = this._t("irrigation_pause_text");
    } else if (skipped) {
      icon = "mdi:weather-pouring";
      title = this._t("irrigation_skipped", { t: title });
      text = skipped;
    } else if (next)
      text = foldLine(
        this._t("irrigation_next"),
        state === "off" ? this._t("schedule_auto_off") : state === "missing" ? this._t("schedule_auto_missing") : `${ready.length === 1 ? this._t("irrigation_one_zone") : this._t("irrigation_zones", { n: String(ready.length) })}, ${this._mins(ready.reduce((s, v) => (c.parallel ? Math.max(s, this._own(v)) : s + this._own(v)), 0))}`,
      );
    return html`<div class="strip ${pause ? "on" : ""}" data-k="plan">
      <div class="strip-info">
        <ha-icon icon=${icon}></ha-icon>
        <div class="strip-text"><b>${title}</b>${text ? html`<span>${text}</span>` : nothing}</div>
      </div>
      ${c.read_only || !c.pause_entity
        ? nothing
        : pause
          ? html`<button class="strip-btn" @click=${() => this._setPause(false)}>${this._t("irrigation_pause_end")}</button>`
          : html`<button class="strip-btn icon" aria-haspopup="menu" aria-label=${this._t("irrigation_pause_start")} @click=${(e: Event) => this._pauseMenu(e.currentTarget as HTMLElement)}><ha-icon icon="mdi:umbrella-outline"></ha-icon></button>`}
    </div>`;
  }

  /** What the plan gives a zone, whatever is chosen or running now. */
  private _own(v: ZoneView): number {
    return Math.min(maxMinutes(this._config!), Math.max(1, Math.round(Number(v.zone.minutes)) || 10));
  }

  private _renderChips(): TemplateResult | typeof nothing {
    const c = this._config!;
    const chips = (
      [
        [c.rain_entity, "mdi:weather-rainy", "irrigation_rain"],
        [c.water_entity, "mdi:water-outline", "irrigation_today"],
        [c.flow_entity, "mdi:waves-arrow-right", undefined],
      ] as [string | undefined, string, TranslationKey | undefined][]
    )
      .map(([id, icon, key]) => ({ st: this._st(id), icon, key }))
      .filter((x) => x.st);
    if (!chips.length) return nothing;
    return html`<div class="chips" data-k="chips">
      ${chips.map(
        ({ st, icon, key }) => html`<button class="chip" @click=${() => openEntityDetail(this, st!.entity_id)}><ha-icon icon=${icon}></ha-icon>${key ? this._t(key, { v: this._reading(st!) }) : this._reading(st!)}</button>`,
      )}
    </div>`;
  }

  // ---- Compact ----------------------------------------------------------------------------

  private _renderCompact(
    size: Exclude<CardSize, "full">,
    c: { look: Look; name: string; icon: string; cssVars: string; radius: string; surface: string; animate: boolean },
  ): TemplateResult {
    const { look } = c;
    const { run, now } = look;
    const lead = run.lead;
    const alarm = !!this._alarm(look);
    const next = this._next(now);
    const text = lead ? this._leadText(lead, now) : undefined;
    const rest = next && !this._winter && !this._pause(now) && !this._skips(look) ? this._when(next, now) : this._t(this._winter ? "irrigation_winter" : this._pause(now) ? "irrigation_pause" : "irrigation_closed");
    const word = alarm ? this._t("irrigation_alarm") : (text?.text ?? capital(rest));
    const stop = lead && !this._config?.read_only ? compactButton({ icon: "mdi:stop", label: this._t("irrigation_stop_all"), on: true, onTap: () => this._stop() }) : undefined;
    return renderCompactCard({
      size,
      icon: c.icon,
      name: c.name,
      sub: size === "row" ? this._subtitle(look, true) : lead ? this._name(lead) : next && !this._winter ? this._t("irrigation_next") : c.name,
      big: { value: word, figure: !alarm && !!text && !text.word },
      short: lead && !alarm ? `${this._name(lead)} ${word}` : word,
      lead: size === "pill" ? stop : undefined,
      trailing: size === "pill" ? nothing : (stop ?? nothing),
      onTap: this._compact.open,
      expands: true,
      cssVars:
        `${c.cssVars} --m3c-icon-bg: var(--m3p-icon-bg); --m3c-icon-ink: var(--m3p-icon-color); --m3c-btn-bg: var(--strong); --m3c-btn-ink: var(--strong-ink); ` +
        `--m3c-value: ${alarm ? foregroundColor(this, PALETTE.heat) : lead ? foregroundColor(this, this._accent) : "var(--m3p-text)"}; --m3c-text: var(--m3p-text); ` +
        `${this._config?.secondary_text_color ? "--m3c-secondary: var(--m3p-secondary-text); " : ""}`,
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
    css`
      ha-card {
        color: var(--m3p-text);
      }
      .card-inner {
        gap: var(--m3-card-gap, 12px);
      }
      .card-inner > * {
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
        opacity: 0.4;
        cursor: default;
      }
      button:focus-visible {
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
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      .hint,
      .note {
        margin: 0;
        font-size: 13px;
        line-height: 18px;
      }
      .hint {
        padding: 0 4px 4px;
        color: var(--quiet);
      }

      /* ---- stop, and what runs ---- */
      .stop {
        position: relative;
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: ${IRRIGATION_STOP_HEIGHT}px;
        min-width: 112px;
        padding: 0 20px 0 16px;
        border-radius: ${IRRIGATION_STOP_HEIGHT / 2}px;
        background: var(--fill);
        color: var(--fill-ink);
        font-size: 16px;
        font-weight: 700;
        --mdc-icon-size: 24px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .stop:active {
        border-radius: 16px;
      }
      .stop.small {
        height: 44px;
        min-width: 0;
        padding: 0 16px 0 12px;
        border-radius: 22px;
        font-size: 14px;
        --mdc-icon-size: 20px;
      }
      .stop.disc {
        width: 44px;
        padding: 0;
      }
      .stop.small:active {
        border-radius: 12px;
      }
      .stop.small::after {
        content: "";
        position: absolute;
        inset: -2px;
      }
      .run {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 12px;
        padding: 12px;
        border-radius: 20px;
        background: var(--run);
      }
      .run-top,
      .hero {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .run-name {
        flex: 1;
        min-width: 0;
        padding-left: 4px;
      }
      .who {
        display: block;
        font-size: 14px;
        line-height: 18px;
        font-weight: 600;
        color: var(--quiet);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .run .who,
      .run .note {
        color: var(--run-quiet);
      }
      .count {
        display: block;
        font-size: 36px;
        line-height: 40px;
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .count.word {
        font-size: 22px;
        letter-spacing: 0;
        white-space: normal;
        line-height: 26px;
        min-height: 40px;
        display: flex;
        align-items: center;
      }
      .wv {
        display: block;
        width: 100%;
        height: ${IRRIGATION_WAVE.height}px;
        overflow: visible;
      }
      .wv path {
        stroke-width: ${IRRIGATION_WAVE.stroke};
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .wv .on {
        stroke: var(--fill);
      }
      .wv .tr {
        stroke: var(--strong);
      }
      .acts {
        display: flex;
        gap: 4px;
      }
      .act {
        height: ${IRRIGATION_BUTTON_HEIGHT}px;
        padding: 0 16px;
        border-radius: 8px;
        background: var(--strong);
        color: var(--strong-ink);
        font-size: 14px;
        font-weight: 600;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        --mdc-icon-size: 20px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .act:first-child {
        border-top-left-radius: 24px;
        border-bottom-left-radius: 24px;
      }
      .act:last-child {
        border-top-right-radius: 24px;
        border-bottom-right-radius: 24px;
      }
      .acts .wv {
        flex: 1;
        width: 0;
        align-self: center;
        margin-right: 12px;
      }
      .acts .wv + .act {
        border-radius: ${IRRIGATION_BUTTON_HEIGHT / 2}px;
      }
      .act:active,
      .acts .wv + .act:active {
        border-radius: 12px;
      }
      .act.grow {
        flex: 1;
        min-width: 0;
        justify-content: space-between;
      }
      .act span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .run.warn,
      .zone-row.big.warn {
        background: var(--warn);
      }
      .run.warn .who {
        color: var(--warn-quiet);
      }
      .warn .note {
        color: var(--warn-ink);
        font-weight: 600;
      }
      .warn .wv .on {
        stroke: var(--warn-line);
      }
      .warn .wv .tr {
        stroke: var(--warn-strong);
      }
      .run.warn .act,
      .zone-row.warn .act {
        background: var(--warn-strong);
        color: var(--warn-strong-ink);
      }

      .alarm {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px;
        padding: 16px;
        border-radius: 20px;
        background: var(--heat);
        color: var(--heat-ink);
        --mdc-icon-size: 32px;
      }
      .alarm-text {
        flex: 1;
        min-width: 0;
      }
      .alarm-text b {
        display: block;
        font-size: 16px;
        line-height: 20px;
      }
      .alarm-text span {
        display: block;
        margin-top: 2px;
        font-size: 13px;
        line-height: 18px;
      }
      .alarm button {
        flex: 1 0 100%;
        height: ${IRRIGATION_STOP_HEIGHT}px;
        border-radius: ${IRRIGATION_STOP_HEIGHT / 2}px;
        background: var(--heat-ink);
        color: var(--heat);
        font-size: 16px;
        font-weight: 700;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .alarm button:active {
        border-radius: 16px;
      }

      /* ---- a zone ---- */
      .well {
        flex: none;
        width: 36px;
        height: 36px;
        border-radius: 12px;
        display: grid;
        place-items: center;
        background: var(--t-mid);
        color: var(--quiet);
        --mdc-icon-size: 20px;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .well b {
        font-size: 16px;
        font-weight: 700;
        animation: number-in 300ms cubic-bezier(0.2, 0, 0, 1);
      }
      @keyframes number-in {
        from {
          transform: scale(0.3);
          opacity: 0;
        }
      }
      .wait .well,
      .done .well {
        background: var(--t-num);
        color: var(--m3p-text);
      }
      .sel .well {
        border-radius: ${IRRIGATION_WELL_SIZE / 2}px;
        background: var(--fill);
        color: var(--fill-ink);
      }
      .zone-text {
        flex: 1;
        min-width: 0;
        display: grid;
        gap: 1px;
        text-align: left;
      }
      .zone-name {
        font-size: 14px;
        line-height: 17px;
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .zone-sub {
        font-size: 12px;
        line-height: 16px;
        color: var(--quiet);
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        column-gap: 6px;
        font-variant-numeric: tabular-nums;
        --mdc-icon-size: 14px;
      }
      .zone-sub i {
        font-style: normal;
        display: inline-flex;
        align-items: center;
        gap: 1px;
        white-space: nowrap;
      }
      .zone-sub i.low {
        color: var(--dry);
        font-weight: 600;
      }
      .pale .well {
        background: none;
      }
      .pale .zone-name {
        color: var(--quiet);
      }

      /* ---- tiles ---- */
      .tiles {
        display: grid;
        gap: 4px;
      }
      .zone-tile {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        min-height: ${IRRIGATION_TILE_HEIGHT}px;
        padding: 8px 10px;
        border-radius: var(--r);
        background: var(--t-low);
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .zone-tile.sel {
        border-radius: ${IRRIGATION_TILE_HEIGHT / 2}px;
        background: var(--strong);
      }
      .zone-tile.sel .zone-sub {
        color: var(--strong-quiet);
      }
      .zone-tile.sel .zone-sub i.low {
        color: inherit;
      }
      .zone-tile.cur::before {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        border: 2px solid var(--fill);
        pointer-events: none;
      }
      .zone-tile.go {
        border-radius: ${IRRIGATION_TILE_HEIGHT / 2}px;
        background: var(--fill);
        color: var(--fill-ink);
      }
      .zone-tile.go .zone-sub {
        color: inherit;
      }
      .zone-tile.go .well {
        border-radius: ${IRRIGATION_WELL_SIZE / 2}px;
        background: color-mix(in srgb, currentColor 12%, transparent);
        color: inherit;
      }
      .zone-tile.bad,
      .piece.bad {
        background: var(--heat);
        color: var(--heat-ink);
      }

      /* ---- how long, and start ---- */
      .dock {
        display: flex;
        gap: 8px;
        height: ${IRRIGATION_BUTTON_HEIGHT}px;
      }
      .dock > * {
        animation: dock-in 200ms linear;
      }
      @keyframes dock-in {
        from {
          opacity: 0;
        }
      }
      .all,
      .more {
        height: ${IRRIGATION_BUTTON_HEIGHT}px;
        border-radius: ${IRRIGATION_BUTTON_HEIGHT / 2}px;
        background: var(--t-mid);
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 18px 0 16px;
        font-size: 14px;
        font-weight: 600;
        --mdc-icon-size: 20px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .all {
        flex: 1;
      }
      .all:active,
      .more:active,
      .round:active,
      .start:active {
        border-radius: 12px;
      }
      .all small {
        margin-left: auto;
        font-size: 13px;
        font-weight: 500;
        color: var(--quiet);
      }
      .more {
        justify-content: center;
        background: none;
        color: var(--quiet);
      }
      .more ha-icon {
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .more.open ha-icon {
        transform: rotate(180deg);
      }
      .round {
        flex: none;
        width: 48px;
        height: 48px;
        border-radius: ${IRRIGATION_BUTTON_HEIGHT / 2}px;
        display: grid;
        place-items: center;
        background: var(--t-ctl);
        --mdc-icon-size: 20px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .stepper {
        flex: 1 1 172px;
        min-width: 0;
        display: grid;
        grid-template-columns: 44px minmax(0, 1fr) 44px;
        gap: 3px;
      }
      .stepper > * {
        border-radius: 8px;
        background: var(--t-mid);
        display: grid;
        place-items: center;
        align-content: center;
        --mdc-icon-size: 20px;
        touch-action: manipulation;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .stepper > :first-child {
        border-radius: 24px 8px 8px 24px;
      }
      .stepper > :last-child {
        border-radius: 8px 24px 24px 8px;
      }
      .stepper > button:active {
        border-radius: 12px;
      }
      .value {
        overflow: hidden;
      }
      .value small {
        max-width: 100%;
        padding: 0 4px;
        box-sizing: border-box;
        font-size: 11px;
        line-height: 14px;
        color: var(--quiet);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .value b {
        font-size: 15px;
        line-height: 19px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .start {
        flex: 0 0 auto;
        min-width: 112px;
        padding: 0 14px 0 10px;
        height: ${IRRIGATION_BUTTON_HEIGHT}px;
        border-radius: ${IRRIGATION_BUTTON_HEIGHT / 2}px;
        background: var(--fill);
        color: var(--fill-ink);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: 15px;
        font-weight: 700;
        --mdc-icon-size: 22px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .start span {
        display: grid;
        text-align: left;
        line-height: 17px;
      }
      .start small {
        font-size: 11px;
        line-height: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .wide .start {
        min-width: 200px;
      }

      /* ---- the next run ---- */
      /* What is to come, and beside it the button: a button inside a pill
         looked like the handle of a slider. */
      .strip {
        display: flex;
        gap: 4px;
        min-height: 56px;
        --mdc-icon-size: 20px;
      }
      .strip-info {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 4px 14px;
        border-radius: 16px;
        background: var(--t-low);
      }
      .strip-info:not(:last-child) {
        border-radius: 16px 4px 4px 16px;
      }
      .strip-info > ha-icon {
        color: var(--quiet);
      }
      .strip-text {
        flex: 1;
        min-width: 0;
      }
      .strip-text b {
        display: block;
        font-size: 14px;
        line-height: 18px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .strip-text span {
        display: block;
        font-size: 12px;
        line-height: 16px;
        color: var(--quiet);
      }
      .strip.on .strip-info {
        background: var(--run);
      }
      .strip.on .strip-info > ha-icon,
      .strip.on .strip-text span {
        color: var(--run-quiet);
      }
      .strip-btn {
        flex: none;
        display: grid;
        place-items: center;
        padding: 0 16px;
        border-radius: 4px 16px 16px 4px;
        background: var(--t-mid);
        font-size: 14px;
        font-weight: 600;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .strip-btn.icon {
        width: 56px;
        padding: 0;
      }
      .strip-btn:active {
        border-radius: 16px;
      }
      .strip.on .strip-btn {
        background: var(--strong);
        color: var(--strong-ink);
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .chip {
        position: relative;
        height: 32px;
        border-radius: 16px;
        border: 1px solid var(--outline);
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 0 12px 0 9px;
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        --mdc-icon-size: 16px;
      }

      /* ---- rows ---- */
      .rows {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .zone-row {
        background: var(--t-low);
        border-radius: var(--rt) var(--rt) var(--rb) var(--rb);
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))},
          ${unsafeCSS(springTransition(["margin"], "default-spatial"))};
      }
      .zone-row.gap-top {
        margin-top: 5px;
      }
      .zone-row.gap-bottom {
        margin-bottom: 5px;
      }
      .zone-row.open {
        background: var(--t-mid);
      }
      .zone-row.open .stepper > * {
        background: var(--t-num);
      }
      .zone-row.big {
        background: var(--run);
      }
      .zone-row.bad {
        background: var(--heat);
        color: var(--heat-ink);
      }
      .zone-row.bad .zone-sub,
      .zone-row.bad .well {
        background: none;
        color: inherit;
      }
      /* The whole row answers a press on its head, and only once. */
      .zone-row:has(> .row-head:not([aria-disabled="true"]):active) {
        box-shadow: inset 0 0 0 100vmax color-mix(in srgb, currentColor 10%, transparent);
      }
      .row-head {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: ${IRRIGATION_ROW_HEIGHT}px;
        padding: 8px 12px;
        border-radius: inherit;
        --mdc-icon-size: 20px;
      }
      .row-head .zone-name {
        font-size: 15px;
        line-height: 18px;
      }
      .chev {
        color: var(--quiet);
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .chev.up {
        transform: rotate(180deg);
      }
      .zone-row.big .well {
        border-radius: ${IRRIGATION_WELL_SIZE / 2}px;
        background: var(--fill);
        color: var(--fill-ink);
      }
      .zone-row.big .count {
        font-size: 28px;
        line-height: 32px;
      }
      .zone-row.big .count.word {
        font-size: 16px;
        line-height: 20px;
        min-height: 0;
        max-width: 50%;
      }
      .inside {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 12px;
        padding: 4px 12px 12px;
      }
      .zone-row .start {
        flex: 1 1 130px;
        min-width: 0;
      }

      /* ---- one line ---- */
      .hero {
        min-height: 72px;
      }
      .hero .count {
        font-size: 45px;
        line-height: 50px;
      }
      .hero .count.word {
        font-size: 28px;
        line-height: 32px;
      }
      .hero.warn .note {
        color: var(--dry);
      }
      .pipe {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      .piece {
        position: relative;
        flex: 1 1 48px;
        min-width: 48px;
        height: ${IRRIGATION_PIPE_HEIGHT}px;
        border-radius: 8px;
        background: var(--t-mid);
        overflow: hidden;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))},
          ${unsafeCSS(springTransition(["flex-grow"], "default-spatial"))};
      }
      .piece.first {
        border-top-left-radius: 32px;
        border-bottom-left-radius: 32px;
      }
      .piece.last {
        border-top-right-radius: 32px;
        border-bottom-right-radius: 32px;
      }
      .piece.sel {
        border-radius: 32px;
        background: var(--strong);
        color: var(--strong-ink);
      }
      .piece.go:not(.bad) {
        background: var(--strong);
      }
      .piece.done:not(.sel) {
        background: var(--run);
        color: var(--run-ink);
      }
      .fill {
        position: absolute;
        inset: 0 auto 0 0;
        background: var(--fill);
        transition: width 1s linear;
      }
      .piece-text {
        position: relative;
        display: grid;
        justify-items: center;
        gap: 2px;
        --mdc-icon-size: 22px;
      }
      .piece-text small {
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .piece.go:not(.bad) .piece-text {
        width: max-content;
        margin: 0 auto;
        padding: 4px 8px;
        border-radius: 12px;
        background: var(--fill);
        color: var(--fill-ink);
      }
      .piece.pale .piece-text {
        color: var(--quiet);
      }

      /* ---- narrow ---- */
      .slim .start {
        min-width: 84px;
        padding: 0 10px;
      }
      .slim .start ha-icon {
        display: none;
      }
      .slim .start span {
        text-align: center;
      }
      .slim .dock {
        gap: 6px;
      }
      .slim .stop:not(.small) {
        min-width: 96px;
        padding: 0 14px 0 10px;
      }
      .slim .strip-info {
        padding: 4px 10px;
        gap: 8px;
      }
      .slim .strip-btn {
        padding: 0 12px;
      }
      .slim .zone-tile {
        gap: 6px;
      }
      .slim .zone-tile .well {
        width: 30px;
        height: 30px;
        --mdc-icon-size: 18px;
      }
      .slim .hero .count {
        font-size: 36px;
      }
      .slim .hero .count.word {
        font-size: 22px;
        line-height: 26px;
      }
    `,
    compactCardStyles,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-irrigation-card": M3IrrigationCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-irrigation-card",
  name: "M3 Irrigation Card",
  description:
    "Irrigation zones to start, stop and run one after another. Automations in Home Assistant close every valve on time, after a restart too. As tiles, a list or one line.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
