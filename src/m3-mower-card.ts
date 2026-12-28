import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import type { HassEntity, HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3MowerCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_MOWER_ICON,
  DEFAULT_MOWER_RADIUS,
  IRRIGATION_WAVE as WAVE,
  MOWER_BUTTON_HEIGHT,
  MOWER_FIELD_HEIGHT,
  MOWER_FORGET_MS,
  MOWER_HOME_WIDTH,
  MOWER_LANE,
  MOWER_LOCK_MORE_MS,
  MOWER_LOCK_MS,
  MOWER_MARK,
  MOWER_MARK_SMALL,
  MOWER_MAX_PATCHES,
  MOWER_ROUND_S,
  MOWER_ROW_HEIGHT,
  MOWER_SLIM,
  MOWER_SWAY,
  MOWER_TILE_HEIGHT,
  MOWER_WIDE,
  resolveCornerRadius,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { shouldAnimate } from "./shared/animation";
import { ARM_GUARD_MS } from "./shared/arm-guard";
import { moveBlocks, snapBlocks, type BlockShots } from "./shared/block-motion";
import { CardFold } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintInk, tintOn } from "./shared/color-config";
import { CompactCard, compactButton, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { openDropdownMenu } from "./shared/dropdown-menu";
import { openEntityDetail } from "./shared/entity-detail";
import { errorNotice } from "./shared/error-text";
import { foldArrowStyles } from "./shared/fold-arrow";
import { foldLine, foldMark, foldedRowStyles, midSentence } from "./shared/folded-row";
import { formatClock, formatNumber, formatSpan, formatWhen } from "./shared/formatting";
import { glassCardClass, glassCardStyles, renderMissingEntity } from "./shared/glass-card";
import { fetchCalendarEvents } from "./shared/ha-calendar";
import { HoldRepeat } from "./shared/hold-repeat";
import { chipStateText } from "./shared/info-chips";
import { domainOf } from "./shared/irrigation-automation";
import { loadEditor } from "./shared/load-editor";
import { springTransition } from "./shared/motion";
import {
  DEFAULT_BLADE_HOURS,
  DEFAULT_START_HOURS,
  MOWER_ANSWER_MS,
  MOWER_DOMAINS,
  dayFrame,
  discoverMower,
  endOfToday,
  hoursOfDay,
  lastReport,
  mowerAnswered,
  mowerCall,
  mowerMoves,
  mowerOffers,
  mowerOut,
  mowerView,
  mownSpans,
  planReversed,
  weekSpans,
  type HourBlock,
  type MowerCommand,
  type MowerPart,
  type MowerView,
  type MowerZoneView,
} from "./shared/mower";
import { mowerAutomationId } from "./shared/mower-automation";
import { parseWeek, zonedNow } from "./shared/schedule";
import { hassChangeMatters } from "./shared/should-update";
import { showSnackbar } from "./shared/snackbar";
import { subscribeStateHistory, type StateSegment } from "./shared/state-timeline";
import { pickEntity } from "./shared/stub-entity";
import { TemplatedCard } from "./shared/templated-card";
import { PALETTE, TINT } from "./shared/tokens";
import { VisibleTicker } from "./shared/visible-ticker";
import { FrameClock, buildWavePath, lerpStep } from "./shared/wave";

console.info(
  `%c M3-MOWER-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #a9d18e; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #a9d18e; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
const DAY_MS = 86_400_000;
const HISTORY_MS = 36 * 3_600_000;
/** How often what the registry does not announce is looked for again. */
const SCAN_MS = 3000;
const FIND_MS = 30_000;

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const swallow = (e: Event): void => e.stopPropagation();

/** What is being asked before it is done; each of them can set the mower off, except "blades". */
type Question = "start" | "confirm" | "lift" | "plan" | "spring" | "blades";

const NAMES: Record<MowerCommand, TranslationKey> = {
  start: "mower_start",
  pause: "mower_pause",
  stop: "mower_stop",
  dock: "mower_dock_command",
  confirm: "mower_confirm_command",
};
const ICONS: Record<MowerCommand, string> = {
  start: "mdi:play",
  pause: "mdi:pause",
  stop: "mdi:stop",
  dock: "mdi:home-import-outline",
  confirm: "mdi:check",
};

/**
 * A robot mower. Starting takes two steps and stopping one, "mowing" stands
 * until the mower itself says something else, and an error leaves no way to
 * start: it has blades, and someone may be kneeling beside it.
 */
@customElement("m3-mower-card")
export class M3MowerCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3MowerCardConfig;
  private readonly _frameClock = new FrameClock();
  @state() private _ask?: Question;
  /** Chosen zones, by key. */
  @state() private _sel: string[] = [];
  @state() private _hours?: number;
  /** Sent and not answered yet; `lost`: it will not be. */
  @state() private _sent?: { what: MowerCommand; at: number; lost?: boolean };
  /** Inner width. */
  @state() private _w = 0;
  @state() private _segments: StateSegment[] = [];
  @state() private _plan?: { from: number; to: number }[];

  private readonly _compact = new CompactCard(this, () => this._config);
  private readonly _fold = new CardFold(this, "m3-mower-folded", () => mowerMoves(this._view()?.phase ?? "gone"));
  private readonly _hold = new HoldRepeat();
  private readonly _clock = new VisibleTicker(this, () => this.requestUpdate());
  private readonly _motion = new VisibleTicker(this, () => this._frame());
  private _moving = false;
  private _resize?: ResizeObserver;
  private _armed = -Infinity;
  private _locked = -Infinity;
  private _forget = 0;
  private _answer = 0;
  private _was?: MowerView["phase"];
  private _found: Partial<Record<MowerPart, string>> = {};
  private _foundAt = -Infinity;
  private _registry?: unknown;
  private _guard?: string;
  private _guardAt = -Infinity;
  private _history?: () => void;
  private _historyOf = "";
  private _askedPlan = "";
  private _shape = "";
  private _shots?: BlockShots;
  private _amp = 0;
  private _phase = 0;
  private _time = 0;
  private _last = 0;
  private _pos?: { x: number; y: number };
  private _seen?: { hass?: HomeAssistant; config?: M3MowerCardConfig; at: number; view?: MowerView };

  public static getStubConfig(hass: HomeAssistant): M3MowerCardConfig {
    return { type: "custom:m3-mower-card", entity: pickEntity(hass, { domains: ["lawn_mower"] }), glass_background: true };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-mower-card-editor"));
    return document.createElement("m3-mower-card-editor") as unknown as LovelaceCardEditor;
  }

  public setConfig(config: M3MowerCardConfig): void {
    if (config.entity && !MOWER_DOMAINS.includes(domainOf(config.entity))) throw new Error(localize("config_mower_entity", this._language));
    const other = config.entity !== this._config?.entity;
    this._config = { glass_background: true, animation: "auto", ...config };
    this._foundAt = -Infinity;
    this._guard = undefined;
    this._guardAt = -Infinity;
    this._askedPlan = "";
    if (other) {
      this._sent = undefined;
      this._was = undefined;
      this._pos = undefined;
      this._segments = [];
      this._drop();
    }
    this._fold.configure(config, config.entity ?? "");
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
    if (changed.has("hass")) this._find();
    return hassChangeMatters(changed, this.hass, [
      c.entity,
      ...Object.values(this._found),
      c.battery_entity,
      c.charging_entity,
      c.error_entity,
      c.next_start_entity,
      c.progress_entity,
      c.left_entity,
      c.area_entity,
      c.zone_entity,
      c.schedule_switch,
      c.confirm_entity,
      c.blade_entity,
      c.blade_reset_entity,
      c.height_entity,
      c.plan_entity,
      c.pause_entity,
      c.winter_entity,
      c.picture_entity,
      c.collapse_state_entity,
      this._guard,
      ...(Array.isArray(c.chips) ? c.chips : []),
      ...(Array.isArray(c.zones) ? c.zones.flatMap((z) => [z?.progress_entity, z?.area_entity]) : []),
    ]);
  }

  /** The rest of the device, and the automation that holds the plan back. */
  private _find(): void {
    const hass = this.hass!;
    const now = performance.now();
    if (this._registry !== hass.entities || now - this._foundAt > FIND_MS) {
      this._registry = hass.entities;
      this._foundAt = now;
      this._found = discoverMower(hass, this._config?.entity);
    }
    if (!this._config?.pause_entity || hass.states[this._guard ?? ""] || now - this._guardAt < SCAN_MS) return;
    this._guardAt = now;
    const id = mowerAutomationId(this._config.entity ?? "");
    this._guard = Object.values(hass.states).find((s) => s.entity_id.startsWith("automation.") && s.attributes?.id === id)?.entity_id;
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize = new ResizeObserver(() => {
      this._measure();
      // The loop rests while the mower stands, so a new width has to wake it.
      if (this.hass && this._config && this.hasUpdated) this._drive();
    });
    this._resize.observe(this);
    this._clock.connect();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._clock.disconnect();
    this._motion.disconnect();
    this._moving = false;
    this._hold.stop();
    this._history?.();
    this._history = undefined;
    this._historyOf = "";
    window.clearTimeout(this._answer);
    this._drop();
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hass || !this._config) return;
    if (this._foundAt === -Infinity) this._find();
    const view = this._view();
    const phase = view?.phase;
    if (view && phase !== this._was) {
      const stands = phase === "paused" || phase === "idle";
      // Whoever stopped it: the button that lets it go on is where a hurried finger is.
      if (this._was && stands && (mowerMoves(this._was) || this._was === "error")) this._locked = performance.now();
      if (this._was && this._ask && this._ask !== "blades") this._drop();
      this._was = phase;
    }
    if (view && this._sent && mowerAnswered(this._sent.what, view)) {
      window.clearTimeout(this._answer);
      this._sent = undefined;
    }
    const camera = domainOf(this._config.picture_entity) === "camera" && !!phase && mowerMoves(phase);
    this._clock.setCadence(camera ? "ten-seconds" : "minute");
    this._shots = undefined;
    const shape = view ? this._shapeOf(view) : "";
    if (this._shape && this._shape !== shape && this._shape.split("|")[0] === this._folding) this._shots = snapBlocks(this, shouldAnimate(this._config.animation));
    if (this._shape.split("|")[0] !== this._folding) this._pos = undefined;
    this._shape = shape;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._measure();
    if (this._shots) moveBlocks(this, this._shots);
    this._shots = undefined;
    if (!this.hass || !this._config || !this.isConnected) return;
    this._watchHistory();
    void this._askPlan();
    this._drive();
  }

  private _measure(): void {
    const inner = this.renderRoot.querySelector<HTMLElement>(".card-inner:not(.compact)");
    if (!inner) return;
    const pad = getComputedStyle(inner);
    const w = Math.round(inner.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight));
    if (w > 0 && w !== this._w) {
      this._w = w;
      this._pos = undefined;
    }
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

  /** `day` needs a plan Home Assistant can read; without one the lawn says more. */
  private get _layout(): "lawn" | "figure" | "day" {
    const l = this._config?.layout;
    return l === "figure" ? l : l === "day" && this._planEntity ? l : "lawn";
  }

  private get _planEntity(): string | undefined {
    const id = this._config?.plan_entity || this._found.plan_entity;
    return ["calendar", "schedule"].includes(domainOf(id)) ? id : undefined;
  }

  private get _zone(): string | undefined {
    return this.hass?.config?.time_zone;
  }

  private _view(): MowerView | undefined {
    const now = Date.now();
    const seen = this._seen;
    if (seen && seen.hass === this.hass && seen.config === this._config && now - seen.at < 200) return seen.view;
    const view = this.hass && this._config ? mowerView(this.hass, this._config, this._found, now) : undefined;
    this._seen = { hass: this.hass, config: this._config, at: now, view };
    return view;
  }

  private _st(id: string | undefined): HassEntity | undefined {
    const st = id ? this.hass?.states[id] : undefined;
    return st && st.state !== "unavailable" && st.state !== "unknown" ? st : undefined;
  }

  /** The recorder: what it last reported before it went silent, and what it mowed today. */
  private _watchHistory(): void {
    const v = this._view();
    const id = v && !this._fold.folded && (v.phase === "gone" || this._layout === "day") ? v.id : "";
    if (id === this._historyOf) return;
    this._history?.();
    this._historyOf = id;
    this._history = id ? subscribeStateHistory(this.hass!, [id], HISTORY_MS, (all) => (this._segments = all.get(id) ?? [])) : undefined;
  }

  private async _askPlan(): Promise<void> {
    const id = this._layout === "day" ? this._planEntity : undefined;
    const st = this._st(id);
    if (!id || !st) return;
    const now = Date.now();
    const key = `${id}:${st.last_updated}:${new Date(now).getDate()}`;
    if (key === this._askedPlan) return;
    this._askedPlan = key;
    try {
      let spans: { from: number; to: number }[];
      if (domainOf(id) === "calendar") {
        const start = now - zonedNow(now, this._zone).at * 1000;
        const { events } = await fetchCalendarEvents(this.hass!, [id], new Date(start), new Date(start + 2 * DAY_MS));
        spans = events.map((e) => ({ from: e.start.getTime(), to: e.end.getTime() }));
      } else {
        const res = await this.hass!.callWS<{ response?: Record<string, Record<string, unknown>> }>({
          type: "call_service",
          domain: "schedule",
          service: "get_schedule",
          target: { entity_id: id },
          return_response: true,
        });
        spans = weekSpans(parseWeek(res?.response?.[id]), now, this._zone);
      }
      if (this._askedPlan === key) this._plan = spans;
    } catch {
      this._plan = undefined;
    }
  }

  // ---- Words ----------------------------------------------------------------

  private _clockTime(ms: number): string {
    return formatClock(new Date(ms).toISOString(), this._language, ms) ?? "";
  }

  private _when(ms: number): string {
    return formatWhen(ms, Date.now(), this._language);
  }

  /** A clock time today, with its day before that. */
  private _since(ms: number): string {
    return new Date(ms).toDateString() === new Date(Date.now()).toDateString() ? this._clockTime(ms) : this._when(ms);
  }

  private _mins(m: number): string {
    return formatSpan(Math.max(1, m) * 60_000, this._language);
  }

  private _percent(n: number): string {
    return `${formatNumber(this._language, n, { maximumFractionDigits: 0 })} %`;
  }

  private _word(v: MowerView): string {
    if (this._ask === "start") return this._t(v.rain ? "mower_sure_rain" : "mower_sure");
    const raw: Record<string, TranslationKey> = { edgecut: "mower_edge", starting: "mower_starting" };
    const words: Record<MowerView["phase"], TranslationKey> = {
      docked: v.rain ? "mower_waits" : v.winter ? "mower_winter" : v.charging ? "mower_charging" : "mower_ready",
      mowing: raw[v.raw] ?? "mower_mowing",
      paused: "mower_paused",
      idle: "mower_idle",
      returning: "mower_returning",
      error: "mower_help",
      gone: "irrigation_gone",
      unknown: "mower_unknown",
    };
    return this._t(words[v.phase]);
  }

  /** One line under the name: where it is and for how long. */
  private _line(v: MowerView): string {
    const now = Date.now();
    if (this._sent && !this._sent.lost) return this._t("mower_waiting", { what: this._t(NAMES[this._sent.what]) });
    if (v.assumed) return this._t("mower_assumed");
    switch (v.phase) {
      case "docked":
        if (v.rain) return v.rain.minutes ? this._t("mower_rain_left", { t: this._mins(v.rain.minutes) }) : this._t("mower_rain");
        if (v.winter) return this._t("mower_until_spring");
        return foldLine(this._t("mower_docked"), v.fullAt ? this._t("mower_full", { t: this._clockTime(v.fullAt) }) : "");
      case "mowing": {
        const zone = v.zones.find((z) => z.now)?.name;
        const slim = this._w > 0 && this._w < MOWER_SLIM;
        const rest = v.left ? this._t("mower_left", { t: this._mins(v.left) }) : this._t("mower_since", { t: this._since(v.since) });
        return capital(foldLine(slim && this._layout === "lawn" ? "" : zone, slim && zone && this._layout !== "lawn" ? "" : rest));
      }
      case "paused":
      case "idle":
        return this._t("mower_stands", { t: this._since(v.since) });
      case "returning":
        return this._t(v.battery !== undefined && v.battery < 20 ? "mower_low" : "mower_heading");
      case "error":
        return this._t("mower_help");
      case "gone": {
        const last = lastReport(this._segments);
        if (!last || now - last.at > HISTORY_MS) return this._t("mower_silent");
        const place: Partial<Record<MowerView["phase"], TranslationKey>> = { docked: "mower_docked", mowing: "mower_mowing", returning: "mower_returning", error: "mower_help" };
        return this._t("mower_last", { t: this._since(last.at), s: midSentence(this._t(place[last.phase] ?? "mower_on_lawn"), this._language) ?? "" });
      }
      default:
        return this._t("mower_no_report");
    }
  }

  private _foldLine(v: MowerView): string {
    if (this._sent && !this._sent.lost) return this._line(v);
    if (v.phase === "mowing") return foldLine(this._word(v), v.progress !== undefined ? this._t("mower_done_percent", { n: this._percent(v.progress) }) : "");
    if (v.phase !== "docked" || v.winter) return this._word(v);
    if (v.rain) return this._line(v);
    if (v.hold) return v.hold.until ? this._t("mower_held", { t: this._when(v.hold.until) }) : this._t("mower_parked");
    if (v.next && v.plan !== "off") return this._t("mower_fold_next", { t: this._when(v.next) });
    return this._word(v);
  }

  private _errorText(): string {
    const st = this._st(this._config?.error_entity || this._found.error_entity);
    if (!st || /^(no_?error|none|ok|normal|0|)$/i.test(st.state.trim())) return this._t("mower_error");
    return this.hass?.formatEntityState?.(st) ?? st.state;
  }

  private _reading(st: HassEntity): string {
    return chipStateText(this.hass, this._language, st, st.state);
  }

  // ---- Asking twice ---------------------------------------------------------------

  private _touch(): void {
    window.clearTimeout(this._forget);
    this._forget = window.setTimeout(() => this._drop(), MOWER_FORGET_MS);
  }

  private readonly _drop = (): void => {
    window.clearTimeout(this._forget);
    this._ask = undefined;
    this._sel = [];
  };

  private _question(what: Question, zones: string[] = []): void {
    const now = performance.now();
    if (what === "start" && now - this._locked < MOWER_LOCK_MS) {
      this._locked = Math.max(this._locked, now - MOWER_LOCK_MS + MOWER_LOCK_MORE_MS);
      return;
    }
    this._armed = now;
    this._touch();
    this._ask = what;
    this._sel = zones;
    this._focus(".cancel");
  }

  /** The button that was pressed is gone; the keyboard goes on at the next one. */
  private _focus(selector: string): void {
    const active = (this.renderRoot as ShadowRoot).activeElement;
    if (!active) return;
    void this.updateComplete.then(() => {
      if (!active.isConnected) this.renderRoot.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
    });
  }

  /** The answer. Too early, and it starts over: a tap that repeats is not a yes. */
  private _yes(run: () => void): void {
    const now = performance.now();
    if (now - this._armed < ARM_GUARD_MS) {
      this._armed = now;
      return;
    }
    run();
  }

  private _pick(v: MowerView, z: MowerZoneView): void {
    if (this._config?.read_only || mowerMoves(v.phase) || !mowerOffers(v).includes("start")) return;
    if (this._ask !== "start") return this._question("start", [z.key]);
    this._touch();
    const has = this._sel.includes(z.key);
    this._sel = has ? this._sel.filter((k) => k !== z.key) : v.multi ? [...this._sel, z.key] : [z.key];
    this._armed = performance.now();
    if (!this._sel.length) this._drop();
  }

  // ---- Doing --------------------------------------------------------------------------

  private _call(domain: string, service: string, entity_id: string, data: Record<string, unknown> = {}): Promise<unknown> {
    return Promise.resolve(this.hass!.callService(domain, service, data, { entity_id }));
  }

  private async _do(failed: TranslationKey, run: () => Promise<unknown>, more = ""): Promise<boolean> {
    try {
      await run();
      return true;
    } catch (e) {
      const notice = errorNotice(this._t(failed), e, this._language);
      showSnackbar({ ...notice, message: more ? `${notice.message.replace(/\.$/, "")}. ${more}` : notice.message, tone: "error" });
      return false;
    }
  }

  /** Sends a command. The card goes on showing what the mower reports, never what it was told. */
  private async _send(what: MowerCommand): Promise<void> {
    const v = this._view();
    const c = this._config;
    if (!v || !c || !this.hass) return;
    const chosen = v.zones.filter((z) => this._sel.includes(z.key));
    const confirm = c.confirm_entity || this._found.confirm_entity;
    const call =
      what === "confirm"
        ? confirm
          ? { domain: domainOf(confirm), service: "press", data: {}, target: { entity_id: confirm } }
          : undefined
        : mowerCall(v, what, what === "start" && chosen.length < v.zones.length ? chosen : [], this._length);
    this._drop();
    if (!call) return;
    const sent = { what, at: Date.now() };
    this._sent = sent;
    window.clearTimeout(this._answer);
    this._answer = window.setTimeout(() => {
      if (this._sent === sent) this._sent = { ...sent, lost: true };
    }, MOWER_ANSWER_MS);
    this._focus(".main");
    const failed: Record<MowerCommand, TranslationKey> = { start: "mower_not_started", pause: "mower_not_stopped", stop: "mower_not_stopped", dock: "mower_not_home", confirm: "irrigation_not_changed" };
    const goesOn = (what === "pause" || what === "stop") && v.phase !== "unknown";
    const ok = await this._do(failed[what], () => Promise.resolve(this.hass!.callService(call.domain, call.service, call.data, call.target as { entity_id?: string })), goesOn ? this._t("mower_still") : "");
    if (!ok && this._sent === sent) {
      window.clearTimeout(this._answer);
      this._sent = undefined;
    }
  }

  private get _length(): number {
    return Math.min(12, Math.max(1, Math.round(this._hours ?? (Number(this._config?.start_hours) || DEFAULT_START_HOURS))));
  }

  private get _switch(): string | undefined {
    return this._config?.schedule_switch || this._found.schedule_switch;
  }

  /** Whether "do not mow" would really be kept. */
  private _holds(v: MowerView): boolean {
    return v.holds === "mower" || (v.holds === "helper" && this.hass?.states[this._guard ?? ""]?.state === "on");
  }

  private _holdMenu(v: MowerView, anchor: HTMLElement): void {
    const now = Date.now();
    const winter = this._config?.winter_entity && v.holds === "helper";
    openDropdownMenu({
      anchor,
      label: this._t("mower_hold"),
      items: [
        { value: String(endOfToday(now, this._zone)), label: this._t("mower_today"), icon: "mdi:sleep" },
        ...[2, 7].map((days) => ({
          value: String(now + days * DAY_MS),
          label: `${formatSpan(days * DAY_MS, this._language)}, ${this._t("irrigation_until", { t: this._when(now + days * DAY_MS) })}`,
          icon: "mdi:sleep",
        })),
        ...(winter ? [{ value: "winter", label: this._t("mower_winter"), icon: "mdi:snowflake" }] : []),
      ],
      onSelect: (value) => {
        if (value === "winter") return void this._do("irrigation_not_changed", () => this._call("input_boolean", "turn_on", this._config!.winter_entity!));
        const until = Number(value);
        if (v.holds === "helper") return void this._do("irrigation_not_changed", () => this._call("input_datetime", "set_datetime", this._config!.pause_entity!, { timestamp: Math.floor(until / 1000) }));
        const minutes = Math.max(1, Math.round((until - Date.now()) / 60_000));
        void this._do("irrigation_not_changed", () =>
          this._call("husqvarna_automower", "override_schedule", v.id, { duration: { days: Math.floor(minutes / 1440), hours: Math.floor((minutes % 1440) / 60), minutes: minutes % 60 }, override_mode: "park" }),
        );
      },
    });
  }

  private _lift(v: MowerView): void {
    this._drop();
    void this._do("irrigation_not_changed", () =>
      v.holds === "helper" ? this._call("input_datetime", "set_datetime", this._config!.pause_entity!, { timestamp: Math.floor(Date.now() / 1000) - 60 }) : this._call("lawn_mower", "start_mowing", v.id),
    );
  }

  private _planOn(): void {
    const id = this._switch!;
    this._drop();
    void this._do("irrigation_not_changed", () => this._call("homeassistant", planReversed(this.hass, id) ? "turn_off" : "turn_on", id));
  }

  // ---- The mower and the wave -------------------------------------------------------------

  /** What decides which blocks there are and how tall they stand. */
  private _shapeOf(v: MowerView): string {
    return [this._folding, v.phase, this._ask ?? "", this._sent?.lost, v.winter, v.hold?.state, v.plan, !!v.blades, !!v.next, v.rain !== undefined, this._layout, v.phase === "gone" && this._silent].join("|");
  }

  /** It went silent on the lawn: it may still be driving. */
  private get _silent(): boolean {
    return ["mowing", "returning"].includes(lastReport(this._segments)?.phase ?? "");
  }

  private _drive(): void {
    const v = this._view();
    const animate = shouldAnimate(this._config?.animation);
    const there = !!this.renderRoot.querySelector(".field .mark, .wv");
    const wanted = there && animate;
    if (!animate) this._amp = v?.phase === "mowing" ? WAVE.amplitude : 0;
    if (!there) this._pos = undefined;
    if (wanted !== this._moving) {
      this._moving = wanted;
      this._last = 0;
      this._motion.setCadence("frame");
      if (wanted) this._motion.connect();
      else this._motion.disconnect();
    }
    this._place(v, !animate);
    this._draw(v);
  }

  private _frame(): void {
    const v = this._view();
    const now = performance.now();
    if (v?.phase === "mowing") this._time += this._last ? Math.min(0.05, (now - this._last) / 1000) : 0;
    this._last = now;
    const flows = v?.phase === "mowing";
    const frames = this._frameClock.frames(now);
    const there = this._place(v, false, frames);
    this._amp = lerpStep(this._amp, flows ? WAVE.amplitude : 0, 0.12, frames);
    if (!flows && this._amp < 0.05) {
      if (this._amp) {
        this._amp = 0;
        this._draw(v);
      }
      // In its dock or stopped, and drawn there: nothing moves until the next update.
      if (there) {
        this._moving = false;
        this._motion.disconnect();
      }
      return;
    }
    this._phase += WAVE.speed * frames;
    this._draw(v);
  }

  /**
   * Puts the mower where it is known to be: in its dock, in the lane its
   * progress has reached, on the way home. It moves only while the mower says
   * that it does. Says whether it has arrived.
   */
  private _place(v: MowerView | undefined, still: boolean, frames = 0): boolean {
    const field = this.renderRoot.querySelector<HTMLElement>(".field:not(.ghost .field)");
    const mark = field?.querySelector<HTMLElement>(".mark");
    if (!v || !field || !mark) return true;
    const middle = MOWER_FIELD_HEIGHT / 2;
    const driving = v.phase === "mowing" || v.phase === "returning" || v.phase === "docked";
    let [x, y] = [MOWER_HOME_WIDTH / 2, middle];
    if (v.phase !== "docked") {
      const now = field.querySelectorAll<HTMLElement>(".patch.now .lane-strip");
      const lanes = now.length ? now : field.querySelectorAll<HTMLElement>(".lane-strip");
      if (!lanes.length) return true;
      const p = Math.min(0.999, Math.max(0, (v.progress ?? 50) / 100));
      const lane = v.phase === "returning" ? field.querySelector<HTMLElement>(".lane-strip")! : lanes[Math.floor(p * lanes.length + 0.001)];
      const [f, r] = [field.getBoundingClientRect(), lane.getBoundingClientRect()];
      // Rects are scaled where the page is; the field's own width is not.
      const scale = f.width ? field.offsetWidth / f.width : 1;
      x = Math.min(field.offsetWidth - MOWER_MARK / 2 - 2, Math.max(MOWER_HOME_WIDTH + 4 + MOWER_MARK / 2, (r.left - f.left + r.width / 2) * scale));
      if (v.phase === "mowing" && !still) y = middle - Math.cos((this._time * 2 * Math.PI) / MOWER_ROUND_S) * MOWER_SWAY;
    }
    if (!this._pos || still) this._pos = { x, y: driving ? y : (this._pos?.y ?? y) };
    else if (frames) {
      this._pos.x = lerpStep(this._pos.x, x, 0.07, frames);
      if (driving) this._pos.y = lerpStep(this._pos.y, y, 0.12, frames);
    }
    const there = Math.abs(this._pos.x - x) < 0.1 && (!driving || Math.abs(this._pos.y - y) < 0.1);
    mark.style.transform = `translate(${this._pos.x.toFixed(1)}px, ${this._pos.y.toFixed(1)}px)`;
    return there;
  }

  private _draw(v: MowerView | undefined): void {
    const el = this.renderRoot.querySelector<SVGElement>(".wv:not(.ghost .wv, .ghost)");
    const w = el?.clientWidth;
    const [on, rest] = [el?.querySelector(".on"), el?.querySelector(".tr")];
    if (!v || !w || !on || !rest) return;
    const mid = WAVE.height / 2;
    const x = v.progress === undefined ? w - 3 : 6 + (v.progress / 100) * (w - 12);
    on.setAttribute("d", buildWavePath(3, Math.max(x - 3, 0.1), this._amp, WAVE.length, -this._phase, mid));
    rest.setAttribute("d", v.progress !== undefined && x + WAVE.gap < w - 3 ? `M${x + WAVE.gap},${mid}L${w - 3},${mid}` : "");
  }

  // ---- Render --------------------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    if (cfg.entity && !this.hass.states[cfg.entity]) return renderMissingEntity(cfg.entity);
    const v = this._view();
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_MOWER_RADIUS, cfg.corners);
    const cssVars = this._colors(v, textColorCss, secondaryTextColorCss);
    const animate = shouldAnimate(cfg.animation);
    const name = cfg.name || this.hass.states[cfg.entity ?? ""]?.attributes?.friendly_name || this._t("mower_title");
    const icon = v?.phase === "error" ? "mdi:alert" : cfg.icon || DEFAULT_MOWER_ICON;
    const surface = cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "";
    const size = this._compact.size;
    if (size) return this._renderCompact(size, { v, name, icon, cssVars, radius, surface, animate });

    const folded = this._fold.folded;
    const moves = !!v && mowerMoves(v.phase);
    const slim = this._w > 0 && this._w < MOWER_SLIM;
    const stop = v && folded && moves && !cfg.read_only ? mowerOffers(v).find((o) => o === "pause" || o === "stop") : undefined;
    const right = stop ? this._renderDisc(stop) : v && !(folded && slim) ? this._renderBattery(v) : undefined;
    const said = v ? foldLine(this._word(v), v.phase === "mowing" && v.progress !== undefined ? "" : "", v.phase === "error" ? this._errorText() : "") : "";
    const wintered = !!v?.winter && v.phase === "docked";
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner lay-${this._layout} ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._w >= MOWER_WIDE ? "wide" : ""} ${slim ? "slim" : ""} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
          @keydown=${this._key}
        >
          ${renderCardHeader({
            icon,
            name,
            subtitle: v ? (folded ? this._foldLine(v) : this._line(v)) : this._t("mower_none"),
            onClick: this._compact.opened ? this._close : v ? () => openEntityDetail(this, v.id) : undefined,
            mark: folded && v ? foldMark(this, v.phase === "error" ? "attention" : moves && v.phase !== "unknown" ? "running" : "off", v.phase === "error" ? PALETTE.heat : this._accent) : undefined,
            right: this._fold.right(right, name),
          })}
          <span class="sr-only" aria-live="polite">${said}</span>
          ${v?.phase === "error" ? this._renderAlert(v) : v && this._sent?.lost ? this._renderLost(v) : nothing}
          ${folded
            ? nothing
            : !v
              ? html`<p class="hint">${this._t("mower_empty")}</p>`
              : html`${wintered ? nothing : this._renderPanel(v)} ${this._renderRows(v, wintered)} ${wintered ? nothing : html`${this._renderPicture(v)} ${this._renderChips()}`}`}
        </div>
      </ha-card>
    `;
  }

  private readonly _close = (): void => {
    this._drop();
    this._compact.close();
  };

  private readonly _key = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !this._ask) return;
    e.stopPropagation();
    this._drop();
    this._focus(".main");
  };

  private get _accent(): string {
    return resolveThemeColor(this._config?.accent_color ?? "primary");
  }

  private _colors(v: MowerView | undefined, text: string, secondary: string): string {
    const accent = this._accent;
    const tone = (percent: number, color = TEXT): string => tintOn(this, color, undefined, percent);
    const quiet = (on: string): string => foregroundOn(secondary, on, 4.5, this);
    const fill = fillColor(this, accent);
    const heat = fillColor(this, PALETTE.heat);
    const amber = fillColor(this, PALETTE.solar);
    const low = tone(TINT.low);
    const run = tone(TINT.medium, accent);
    const strong = tone(TINT.strong, accent);
    const warn = tone(TINT.medium, PALETTE.solar);
    const warnStrong = tone(TINT.strong, PALETTE.solar);
    const warnStrongInk = tintInk(this, PALETTE.solar, undefined, TINT.strong);
    const phase = v?.phase;
    const [well, ink] =
      phase === "error"
        ? [heat, inkOn(heat, this)]
        : phase === "paused" || phase === "idle"
          ? [warnStrong, warnStrongInk]
          : phase === "mowing" || phase === "returning"
            ? [fill, inkOn(fill, this)]
            : [low, quiet(low)];
    return buildCssVars({
      "m3p-text": text,
      "m3p-secondary-text": secondary,
      "m3p-icon-bg": well,
      "m3p-icon-color": ink,
      "t-low": tone(TINT.subtle),
      "t-mid": low,
      "t-ctl": tone(TINT.medium),
      "t-rest": tone(TINT.strong),
      fill,
      "fill-ink": inkOn(fill, this),
      run,
      "run-quiet": quiet(run),
      stripe: tone(TINT.container, accent),
      strong,
      "strong-ink": tintInk(this, accent, undefined, TINT.strong),
      "strong-quiet": quiet(strong),
      quiet: quiet(low),
      outline: foregroundOn(secondary, tone(TINT.subtle), 3, this),
      warn,
      "warn-ink": tintInk(this, PALETTE.solar, undefined, TINT.medium),
      "warn-quiet": quiet(warn),
      "warn-line": foregroundOn(PALETTE.solar, warn, 3, this),
      "warn-strong": warnStrong,
      "warn-strong-ink": warnStrongInk,
      amber,
      "amber-ink": inkOn(amber, this),
      heat,
      "heat-ink": inkOn(heat, this),
    });
  }

  private _renderBattery(v: MowerView): TemplateResult | undefined {
    if (v.battery === undefined || v.phase === "gone") return undefined;
    const low = v.battery < 20 && !v.charging;
    const icon = v.charging ? "mdi:battery-charging" : low ? "mdi:battery-alert-variant-outline" : v.battery < 70 ? "mdi:battery-50" : "mdi:battery";
    return html`<span class="battery ${low ? "low" : ""}" role="img" aria-label=${this._t("mower_battery", { n: this._percent(v.battery) })}><ha-icon icon=${icon}></ha-icon>${this._percent(v.battery)}</span>`;
  }

  private _renderDisc(what: "pause" | "stop"): TemplateResult {
    return html`<button
      class="disc ${this._sent?.what === what && !this._sent.lost ? "sent" : ""}"
      aria-label=${this._t("mower_stop_label")}
      @click=${(e: Event) => {
        e.stopPropagation();
        void this._send(what);
      }}
      @keydown=${swallow}
    >
      <ha-icon icon=${ICONS[what]}></ha-icon>
    </button>`;
  }

  // ---- Something is wrong

  private _renderAlert(v: MowerView): TemplateResult {
    const sure = this._ask === "confirm";
    const confirm = !this._config?.read_only && this._st(this._config?.confirm_entity || this._found.confirm_entity);
    // A button that was never pressed is "unknown", and there all the same.
    const there = confirm || (!this._config?.read_only && this.hass?.states[this._config?.confirm_entity || this._found.confirm_entity || ""]?.state === "unknown");
    return html`<div class="alert" role="alert" data-k="alert">
      <ha-icon icon="mdi:alert"></ha-icon>
      <div class="alert-text">
        <b>${this._errorText()}</b>
        <span>${sure ? this._t("mower_hands") : this._t("mower_error_since", { t: this._since(v.since) })}</span>
      </div>
      ${there
        ? sure
          ? html`<div class="alert-acts two">
              <button class="cancel" @click=${this._drop}>${this._t("mower_cancel")}</button><button @click=${() => this._yes(() => void this._send("confirm"))}>${this._t("mower_confirm")}</button>
            </div>`
          : html`<div class="alert-acts"><button class="main" @click=${() => this._question("confirm")}>${this._t("mower_fixed")}</button></div>`
        : nothing}
    </div>`;
  }

  private _renderLost(v: MowerView): TemplateResult {
    const { what } = this._sent!;
    const stop = what === "pause" || what === "stop";
    return html`<div class="alert" role="alert" data-k="lost">
      <ha-icon icon="mdi:access-point-off"></ha-icon>
      <div class="alert-text"><b>${this._t("mower_no_answer", { what: this._t(NAMES[what]) })}</b><span>${this._t(stop ? "mower_no_answer_stop" : "mower_no_answer_text")}</span></div>
      ${stop && mowerMoves(v.phase)
        ? nothing
        : html`<div class="alert-acts"><button @click=${() => (this._sent = undefined)}>${this._t("mower_understood")}</button></div>`}
    </div>`;
  }

  private _renderBox(v: MowerView): TemplateResult | typeof nothing {
    let key: TranslationKey | undefined;
    if (v.phase === "gone") key = this._silent ? "mower_silent_box" : undefined;
    else if (mowerMoves(v.phase) && !v.can.pause && !v.can.stop && !this._config?.read_only) key = v.can.dock ? "mower_no_pause" : "mower_no_stop";
    return key ? html`<div class="note-box" data-k="box"><ha-icon icon="mdi:hand-back-right"></ha-icon><span>${this._t(key)}</span></div>` : nothing;
  }

  // ---- The buttons

  private _renderButton(what: MowerCommand, main: boolean, v: MowerView): TemplateResult {
    const text = what === "start" ? this._t(mowerOut(v.phase) ? "mower_resume" : "mower_start") : what === "dock" ? this._t("mower_dock") : this._t(NAMES[what]);
    const sent = this._sent?.what === what && !this._sent.lost;
    return html`<button class="${main ? "main" : "side"} ${sent ? "sent" : ""}" data-a=${what} @click=${() => (what === "start" ? this._question("start", v.zones.map((z) => z.key)) : void this._send(what))}>
      <ha-icon icon=${ICONS[what]}></ha-icon><span>${text}</span>
    </button>`;
  }

  private _renderSure(v: MowerView): TemplateResult {
    const chosen = v.zones.filter((z) => this._sel.includes(z.key));
    const part = chosen.length > 0 && chosen.length < v.zones.length;
    const what = !part ? "" : chosen.length === 1 ? chosen[0].name : this._t("irrigation_zones", { n: String(chosen.length) });
    // A length only where the mower keeps it itself.
    const timed = v.timed && (!part || chosen[0].zone.work_area_id !== undefined);
    const hours = formatSpan(this._length * 3_600_000, this._language);
    const wide = this._w >= MOWER_WIDE;
    const go = html`<button class="main go" aria-label=${[this._t("mower_go"), what, timed ? hours : ""].filter(Boolean).join(", ")} @click=${() => this._yes(() => void this._send("start"))}>
      <ha-icon icon="mdi:play"></ha-icon><span>${this._t(timed && !wide ? "mower_go_short" : "mower_go")}${what ? html`<small>${what}</small>` : nothing}</span>
    </button>`;
    if (!timed) return html`<button class="half cancel" @click=${this._drop}>${this._t("mower_cancel")}</button>${go}`;
    const step = (dir: 1 | -1): TemplateResult => {
      const h = this._hold.hold(() => {
        const was = this._length;
        this._hours = Math.min(12, Math.max(1, was + dir));
        if (this._hours === was) this._hold.stop();
        this._touch();
      });
      return html`<button
        ?disabled=${dir < 0 ? this._length <= 1 : this._length >= 12}
        aria-label=${this._t(dir < 0 ? "mower_shorter" : "mower_longer")}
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
    return html`<button class="close cancel" aria-label=${this._t("mower_cancel")} @click=${this._drop}><ha-icon icon="mdi:close"></ha-icon></button>
      <div class="length" role="group" aria-label=${this._t("mower_duration")}>${step(-1)}<div class="value" aria-live="polite">${hours}</div>${step(1)}</div>
      ${go}`;
  }

  private _renderBar(v: MowerView): TemplateResult | typeof nothing {
    if (this._config?.read_only) return nothing;
    if (this._ask === "start") return html`<div class="bar" data-k="bar">${keyed("sure", html`${this._renderSure(v)}`)}</div>`;
    const offers = mowerOffers(v);
    if (!offers.length) return nothing;
    return html`<div class="bar" data-k="bar">${keyed("bar", html`${repeat(offers, (o) => o, (o, i) => this._renderButton(o, !i, v))}`)}</div>`;
  }

  // ---- The panel in the middle

  private _renderPanel(v: MowerView): TemplateResult {
    const l = this._layout;
    const tiles = v.zones.length > 0 && (l === "figure" || v.zones.length > MOWER_MAX_PATCHES || (l === "day" && this._ask === "start"));
    return html`
      ${l === "figure" ? (v.phase === "error" ? nothing : this._renderFigure(v)) : l === "day" ? this._renderDay(v) : this._renderLawn(v)}
      ${tiles ? this._renderTiles(v) : nothing} ${l === "figure" ? nothing : this._renderBar(v)} ${this._renderBox(v)}
    `;
  }

  /** Progress counts while it is out, and in the dock for as long as it charges in between. */
  private _shown(v: MowerView): number | undefined {
    if (v.progress === undefined || v.phase === "error") return undefined;
    return mowerOut(v.phase) || (v.charging && v.progress > 0 && v.progress < 100) ? v.progress : undefined;
  }

  private _renderSay(v: MowerView): TemplateResult {
    const word = this._word(v);
    const p = this._ask ? undefined : this._shown(v);
    const area = this._st(this._config?.area_entity || this._found.area_entity);
    const slim = this._w > 0 && this._w < MOWER_SLIM;
    return html`<div class="say">
      <b class=${word.length > 15 ? "long" : ""}>${word}</b>
      ${p === undefined ? nothing : html`<span>${this._percent(p)}${area && !slim ? html`<small>${this._reading(area)}</small>` : nothing}</span>`}
    </div>`;
  }

  private _markClass(v: MowerView): string {
    if (v.phase === "error") return "bad";
    if (v.phase === "paused" || v.phase === "idle") return "halt";
    return mowerMoves(v.phase) ? "go" : v.charging ? "" : "calm";
  }

  private _renderMark(v: MowerView): TemplateResult {
    return html`<div class="mark ${this._markClass(v)}"><ha-icon icon=${v.phase === "error" ? "mdi:alert" : DEFAULT_MOWER_ICON}></ha-icon></div>`;
  }

  private _zoneSaid(z: MowerZoneView): string {
    return [z.name, z.progress === undefined ? "" : this._t("mower_mown", { n: this._percent(z.progress) })].filter(Boolean).join(", ");
  }

  // ---- The lawn: mown lanes are striped, the mower stands where it is known to be

  private _renderLawn(v: MowerView): TemplateResult {
    const patches = v.zones.length <= MOWER_MAX_PATCHES ? v.zones : [];
    const lost = v.phase === "gone" || v.phase === "unknown";
    const home = v.phase === "docked";
    const total = Math.max(4, Math.round((Math.max(this._w, 240) - 24 - MOWER_HOME_WIDTH - 4) / MOWER_LANE));
    const known = patches.length ? patches.some((z) => z.progress !== undefined) : v.progress !== undefined;
    const lanes = (p: number | undefined, n: number, show: boolean): TemplateResult =>
      html`<span class="lanes ${!known && mowerOut(v.phase) ? "any" : ""}"
        >${Array.from({ length: n }, (_, i) => html`<i class="lane-strip ${show && p !== undefined && i < Math.floor((p / 100) * n + 0.001) ? "mown" : ""}"></i>`)}</span
      >`;
    const sizes = patches.map((z) => Math.max(1, Number(z.zone.size) || 1));
    const sum = sizes.reduce((s, n) => s + n, 0);
    // No zone so narrow that its name has no place.
    const shares = sizes.map((s) => Math.max(s / sum, 0.18));
    const all = shares.reduce((s, n) => s + n, 0);
    const pickable = !this._config?.read_only && mowerOffers(v).includes("start");
    return html`<div class="panel ${lost ? "lost" : ""}" data-k="panel">
      ${v.phase === "error" ? nothing : this._renderSay(v)}
      <div class="field">
        <div class="home ${v.phase === "returning" ? "next" : ""}" role="img" aria-label=${this._t("mower_station")}>
          ${home && v.battery !== undefined ? html`<i style=${`height: ${v.battery}%;`}></i>` : nothing} ${home ? nothing : html`<ha-icon icon="mdi:home-lightning-bolt-outline"></ha-icon>`}
        </div>
        <div class="lawn" role=${patches.length ? "group" : "img"} aria-label=${patches.length ? this._t("irrigation_zones_label") : this._t("mower_lawn")}>
          ${patches.length
            ? patches.map(
                (z, i) =>
                  html`<button
                    class="patch m3-no-state ${this._sel.includes(z.key) ? "sel" : ""} ${z.now ? "now" : ""}"
                    style=${`flex: ${shares[i] / all} 1 0;`}
                    aria-pressed=${this._sel.includes(z.key) ? "true" : "false"}
                    aria-disabled=${pickable ? nothing : "true"}
                    aria-label=${this._zoneSaid(z)}
                    @click=${() => this._pick(v, z)}
                  >
                    ${lanes(z.progress, Math.max(2, Math.round((total * shares[i]) / all)), true)}<span class="patch-name">${z.name}</span>
                  </button>`,
              )
            : html`<div class="patch now" style="flex: 1;">${lanes(v.progress, total, this._shown(v) !== undefined || v.phase === "error")}</div>`}
        </div>
        ${lost ? nothing : this._renderMark(v)}
      </div>
    </div>`;
  }

  // ---- One large figure and the button beside it

  private _renderFigure(v: MowerView): TemplateResult {
    const word = this._word(v);
    const p = this._ask === "start" ? undefined : this._shown(v);
    const area = this._st(this._config?.area_entity || this._found.area_entity);
    const [first, ...rest] = this._config?.read_only ? [] : mowerOffers(v);
    const asks = this._ask === "start";
    const halt = v.phase === "paused" || v.phase === "idle";
    return html`<div class="panel ${asks ? "" : v.phase === "mowing" || v.phase === "returning" ? "live" : halt ? "halt" : ""}" data-k="panel">
      <div class="figure">
        <div>
          ${p === undefined
            ? html`<b class="number ${word.length > 12 ? "long" : "word"}">${word}</b>`
            : html`<span class="who">${foldLine(word, area ? this._reading(area) : "")}</span><b class="number">${this._percent(p)}</b>`}
        </div>
        ${first && !asks ? html`<button class="main big ${this._sent?.what === first && !this._sent.lost ? "sent" : ""}" data-a=${first} @click=${() => (first === "start" ? this._question("start", v.zones.map((z) => z.key)) : void this._send(first))}>
              <ha-icon icon=${ICONS[first]}></ha-icon><span>${first === "start" ? this._t(mowerOut(v.phase) ? "mower_resume" : "mower_start") : first === "dock" ? this._t("mower_dock") : this._t(NAMES[first])}</span>
            </button>`
          : nothing}
      </div>
      ${mowerOut(v.phase) && !asks && v.phase !== "error" ? html`<svg class="wv" data-k="wave" aria-hidden="true"><path class="on" fill="none"></path><path class="tr" fill="none"></path></svg>` : nothing}
      ${asks
        ? html`<div class="bar" data-k="sure">${this._renderSure(v)}</div>`
        : rest.length
          ? html`<div class="bar" data-k="rest">${rest.map((o) => this._renderButton(o, false, v))}</div>`
          : nothing}
    </div>`;
  }

  private _renderTiles(v: MowerView): TemplateResult {
    const zones = v.zones;
    const n = zones.length;
    const cols = Math.min(this._w >= MOWER_WIDE ? 3 : 2, n);
    const rest = n % cols;
    const rows = Math.ceil(n / cols);
    const pickable = !this._config?.read_only && mowerOffers(v).includes("start");
    const px = (outer: boolean): string => (outer ? "20px" : "8px");
    return html`<div class="tiles" data-k="tiles" style=${`grid-template-columns: repeat(${cols}, minmax(0, 1fr));`} role="group" aria-label=${this._t("irrigation_zones_label")}>
      ${zones.map((z, i) => {
        const [r, c] = [Math.floor(i / cols), i % cols];
        const end = c === cols - 1 || i === n - 1;
        const sel = this._sel.includes(z.key);
        return html`<button
          class="zone-tile ${sel ? "sel" : ""} ${z.now ? "now" : ""}"
          style=${`grid-column: span ${i === n - 1 && rest ? cols - rest + 1 : 1}; --r: ${px(!r && !c)} ${px(!r && end)} ${px(r === rows - 1 && end)} ${px(r === rows - 1 && !c)};`}
          aria-pressed=${sel ? "true" : "false"}
          aria-disabled=${pickable ? nothing : "true"}
          aria-label=${this._zoneSaid(z)}
          @click=${() => this._pick(v, z)}
        >
          <span class="well"><ha-icon icon=${sel ? "mdi:check" : (z.zone.icon ?? "mdi:grass")}></ha-icon></span>
          <span class="zone-text"
            ><span class="zone-name">${z.name}</span>${z.progress === undefined ? nothing : html`<span class="zone-sub">${this._t("mower_mown", { n: this._percent(z.progress) })}</span>`}</span
          >
        </button>`;
      })}
    </div>`;
  }

  // ---- Today and tomorrow: planned light, mown strong

  private _renderDay(v: MowerView): TemplateResult {
    const now = Date.now();
    const at = zonedNow(now, this._zone).at / 3600;
    const spans = this._plan ?? [];
    const days = [0, 1].map((d) => hoursOfDay(spans, d, now, this._zone));
    const mown = hoursOfDay(mownSpans(this._segments), 0, now, this._zone);
    const { from, to, step } = dayFrame([...days.flat(), ...mown], at);
    const pc = (h: number): number => Math.min(100, Math.max(0, ((h - from) / (to - from)) * 100));
    const midnight = now - at * 3_600_000;
    const clock = (h: number): string => this._clockTime(midnight + h * 3_600_000);
    const off = !!v.hold || v.plan === "off" || !!v.rain;
    const bars = (list: HourBlock[], cls: string, label = false): TemplateResult[] =>
      list.map(([a, b]) => html`<i class="span ${cls}" style=${`left: ${pc(a)}%; width: ${pc(b) - pc(a)}%;`}>${label && this._w > 300 && pc(b) - pc(a) > 16 ? clock(a) : nothing}</i>`);
    const said = (d: number, list: HourBlock[]): string =>
      this._t("mower_planned", { d: this._day(d), t: list.length ? list.map(([a, b]) => `${clock(a)}–${clock(b)}`).join(", ") : "–" });
    const hour = new Intl.DateTimeFormat(this._language, { hour: "numeric", timeZone: "UTC" });
    const short = (h: number): string => (/\d\s?[AP]M/i.test(clock(13)) ? hour.format(Date.UTC(2020, 0, 1, h)) : String(h));
    return html`<div class="panel" data-k="panel">
      ${v.phase === "error" ? nothing : this._renderSay(v)}
      <div class="days">
        <span>${this._day(0)}</span>
        <div class="band" role="img" aria-label=${said(0, days[0])}>
          ${bars(days[0], off ? "off" : "")} ${bars(mown, "real")}
          <div class="now-line" style=${`left: ${pc(at)}%;`}></div>
          ${v.phase === "gone" ? nothing : html`<div class="now-mark" style=${`left: ${pc(at)}%;`}>${this._renderMark(v)}</div>`}
        </div>
        <span>${this._day(1)}</span>
        <div class="band" role="img" aria-label=${said(1, days[1])}>${bars(days[1], off ? "off" : "", true)}</div>
        <span></span>
        <div class="axis" aria-hidden="true">
          ${Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + 1 + i * step)
            .filter((h) => h < to)
            .map((h) => html`<span style=${`left: ${pc(h)}%;`}>${short(h)}</span>`)}
        </div>
      </div>
    </div>`;
  }

  private _day(d: number): string {
    return capital(new Intl.RelativeTimeFormat(this._language, { numeric: "auto" }).format(d, "day"));
  }

  // ---- Rows: the next start, blades, cutting height. A button beside its row, never inside

  private _renderRow(key: string, icon: string, title: string, text: string, buttons: TemplateResult | typeof nothing, cls = ""): TemplateResult {
    return html`${keyed(
      key + (this._ask ?? ""),
      html`<div class="info-row ${cls}" data-r=${key}>
        <div class="info"><ha-icon icon=${icon}></ha-icon><div><b>${title}</b>${text ? html`<span>${text}</span>` : nothing}</div></div>
        ${this._config?.read_only ? nothing : buttons}
      </div>`,
    )}`;
  }

  private _yesNo(run: () => void): TemplateResult {
    return html`<button class="cancel" @click=${this._drop}>${this._t("mower_no")}</button><button class="yes" @click=${() => this._yes(run)}>${this._t("mower_yes")}</button>`;
  }

  private _renderRows(v: MowerView, wintered: boolean): TemplateResult | typeof nothing {
    const c = this._config!;
    const ask = this._ask;
    const rows: TemplateResult[] = [];
    const may = this._t("mower_may");
    const button = (key: TranslationKey, q: Question): TemplateResult => html`<button @click=${() => this._question(q)}>${this._t(key)}</button>`;
    if (v.winter)
      rows.push(
        ask === "spring"
          ? this._renderRow(
              "winter",
              "mdi:snowflake",
              this._t("mower_winter_sure"),
              may,
              this._yesNo(() => {
                this._drop();
                void this._do("irrigation_not_changed", () => this._call("input_boolean", "turn_off", c.winter_entity!));
              }),
              "on",
            )
          : this._renderRow("winter", "mdi:snowflake", this._t("mower_wintered"), this._t(v.plan === "on" ? "mower_held_against" : "mower_winter_text"), button("mower_winter_end", "spring"), "on"),
      );
    else if (v.hold)
      rows.push(
        ask === "lift"
          ? this._renderRow("plan", "mdi:sleep", this._t("mower_lift_sure"), may, this._yesNo(() => this._lift(v)), "on")
          : this._renderRow(
              "plan",
              "mdi:sleep",
              v.hold.until ? this._t("mower_held", { t: this._when(v.hold.until) }) : this._t("mower_parked"),
              this._t(!this._holds(v) ? "mower_held_missing" : v.hold.state === "set" ? "mower_held_text" : v.hold.state === "setting" ? "mower_held_setting" : "mower_held_against"),
              button("mower_lift", "lift"),
              "on",
            ),
      );
    else if (v.plan === "off")
      rows.push(
        ask === "plan"
          ? this._renderRow("plan", "mdi:calendar-check", this._t("mower_plan_sure"), may, this._yesNo(() => this._planOn()))
          : this._renderRow("plan", "mdi:calendar-blank-outline", this._t("mower_plan_off"), this._t("mower_plan_off_text"), button("mower_plan_on", "plan")),
      );
    else if (v.next || this._holds(v))
      rows.push(
        this._renderRow(
          "plan",
          "mdi:calendar-clock",
          v.next ? capital(this._when(v.next)) : this._t("mower_by_plan"),
          v.next ? this._t("mower_next") : "",
          this._holds(v)
            ? html`<button class="square" aria-haspopup="menu" aria-label=${this._t("mower_hold")} @click=${(e: Event) => this._holdMenu(v, e.currentTarget as HTMLElement)}><ha-icon icon="mdi:sleep"></ha-icon></button>`
            : nothing,
        ),
      );
    if (v.blades && !wintered) {
      const reset = c.blade_reset_entity || this._found.blade_reset_entity;
      const text = v.blades.hours !== undefined ? this._t("mower_blades_text", { n: String(v.blades.hours), m: String(Number(c.blade_hours) || DEFAULT_BLADE_HOURS) }) : this._t("mower_blades_left", { n: this._percent(v.blades.percent ?? 0) });
      rows.push(
        ask === "blades" && reset
          ? this._renderRow(
              "blades",
              "mdi:saw-blade",
              this._t("mower_blades_sure"),
              this._t("mower_blades_zero"),
              this._yesNo(() => {
                this._drop();
                void this._do("irrigation_not_changed", () => this._call(domainOf(reset), "press", reset));
              }),
              "warn",
            )
          : this._renderRow("blades", "mdi:saw-blade", this._t("mower_blades"), text, reset ? button("mower_done", "blades") : nothing, "warn"),
      );
    }
    const height = c.show_height && !wintered ? this._st(c.height_entity || this._found.height_entity) : undefined;
    if (height) {
      const a = height.attributes;
      const n = Number(height.state);
      const [min, max, by] = [Number(a.min), Number(a.max), Number(a.step) || 1];
      const unit = a.unit_of_measurement as string | undefined;
      const text = unit ? this._reading(height) : this._t("mower_level", { n: formatNumber(this._language, n) });
      const set = (to: number): void => void this._do("irrigation_not_changed", () => this._call(domainOf(height.entity_id), "set_value", height.entity_id, { value: Math.round(to * 1000) / 1000 }));
      rows.push(
        this._renderRow(
          "height",
          "mdi:arrow-expand-vertical",
          text,
          this._t("mower_height"),
          html`<button class="square" ?disabled=${n <= min} aria-label=${this._t("mower_lower")} @click=${() => set(Math.max(min, n - by))}><ha-icon icon="mdi:minus"></ha-icon></button
            ><button class="square" ?disabled=${n >= max} aria-label=${this._t("mower_higher")} @click=${() => set(Math.min(max, n + by))}><ha-icon icon="mdi:plus"></ha-icon></button>`,
        ),
      );
    }
    return rows.length ? html`<div class="info-rows" data-k="rows">${rows}</div>` : nothing;
  }

  private _renderPicture(v: MowerView): TemplateResult | typeof nothing {
    const id = this._config?.picture_entity;
    const st = this._st(id);
    const src = st?.attributes?.entity_picture as string | undefined;
    if (!st || !src) return nothing;
    // An image's state is the time of its picture; a camera is asked again, more often while the mower moves.
    const key = domainOf(id) === "camera" ? `f=${Math.floor(Date.now() / (mowerMoves(v.phase) ? 10_000 : 60_000))}` : `s=${encodeURIComponent(st.state)}`;
    return html`<button class="picture" data-k="picture" aria-label=${this._t("mower_picture")} @click=${() => openEntityDetail(this, id!)}><img src=${`${src}${src.includes("?") ? "&" : "?"}${key}`} alt="" /></button>`;
  }

  private _renderChips(): TemplateResult | typeof nothing {
    const list = (Array.isArray(this._config?.chips) ? this._config!.chips! : []).map((id) => this._st(id)).filter((s): s is HassEntity => !!s);
    if (!list.length) return nothing;
    return html`<div class="chips" data-k="chips">
      ${list.map(
        (st) =>
          html`<button class="chip" aria-label=${`${st.attributes?.friendly_name ?? st.entity_id}, ${this._reading(st)}`} @click=${() => openEntityDetail(this, st.entity_id)}>
            <ha-state-icon .hass=${this.hass} .stateObj=${st}></ha-state-icon>${this._reading(st)}
          </button>`,
      )}
    </div>`;
  }

  // ---- Compact ----------------------------------------------------------------------------

  private _renderCompact(
    size: Exclude<CardSize, "full">,
    c: { v?: MowerView; name: string; icon: string; cssVars: string; radius: string; surface: string; animate: boolean },
  ): TemplateResult {
    const { v } = c;
    const bad = v?.phase === "error";
    const moves = !!v && mowerMoves(v.phase);
    const waits = !!this._sent && !this._sent.lost;
    const next = v?.phase === "docked" && v.next && !v.winter && !v.hold && v.plan !== "off" && !v.rain ? v.next : undefined;
    const word = v ? this._word(v) : this._t("mower_none");
    const p = v?.phase === "mowing" ? v.progress : undefined;
    const what = v && moves && !this._config?.read_only ? mowerOffers(v).find((o) => o === "pause" || o === "stop") : undefined;
    const stop = what ? compactButton({ icon: ICONS[what], label: this._t("mower_stop_label"), on: true, onTap: () => void this._send(what) }) : undefined;
    const big = bad ? this._t("mower_help") : next ? capital(this._when(next)) : word;
    return renderCompactCard({
      size,
      icon: c.icon,
      name: c.name,
      sub: bad ? this._errorText() : !v ? word : size === "row" ? (this._sent?.lost ? this._t("mower_no_answer", { what: this._t(NAMES[this._sent.what]) }) : this._foldLine(v)) : waits ? this._line(v) : next ? this._t("mower_next") : p !== undefined ? word : this._line(v),
      big: p !== undefined ? { value: formatNumber(this._language, p, { maximumFractionDigits: 0 }), unit: "%", figure: true } : { value: big },
      short: bad ? this._errorText() : p !== undefined ? `${word} ${this._percent(p)}` : big,
      lead: size === "pill" ? stop : undefined,
      trailing: size === "pill" ? nothing : (stop ?? nothing),
      onTap: this._compact.open,
      expands: true,
      cssVars:
        `${c.cssVars} --m3c-icon-bg: var(--m3p-icon-bg); --m3c-icon-ink: var(--m3p-icon-color); --m3c-btn-bg: var(--strong); --m3c-btn-ink: var(--strong-ink); ` +
        `--m3c-value: ${bad ? foregroundColor(this, PALETTE.heat) : moves ? foregroundColor(this, this._accent) : "var(--m3p-text)"}; --m3c-text: var(--m3p-text); ` +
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
      button[aria-disabled="true"] {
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
      .hint {
        margin: 0;
        padding: 0 4px 4px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }
      @keyframes mower-in {
        from {
          opacity: 0;
        }
      }
      @keyframes mower-beat {
        to {
          opacity: 0.35;
        }
      }
      .sent ha-icon {
        animation: mower-beat 1.2s ease-in-out infinite alternate;
      }

      /* ---- in the header ---- */
      .battery {
        flex: none;
        height: 32px;
        border-radius: 16px;
        padding: 0 12px 0 8px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: var(--t-mid);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        --mdc-icon-size: 18px;
      }
      .battery ha-icon {
        color: var(--quiet);
      }
      .battery.low {
        background: var(--warn-strong);
        color: var(--warn-strong-ink);
      }
      .battery.low ha-icon {
        color: inherit;
      }
      .disc {
        position: relative;
        flex: none;
        width: 44px;
        height: 44px;
        border-radius: 22px;
        display: grid;
        place-items: center;
        background: var(--fill);
        color: var(--fill-ink);
        --mdc-icon-size: 22px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .disc:active {
        border-radius: 12px;
      }
      .disc::after {
        content: "";
        position: absolute;
        inset: -2px;
      }

      /* ---- something is wrong ---- */
      .alert {
        display: grid;
        grid-template-columns: 32px minmax(0, 1fr);
        align-items: start;
        gap: 12px;
        padding: 16px;
        border-radius: 20px;
        background: var(--heat);
        color: var(--heat-ink);
        --mdc-icon-size: 32px;
      }
      .alert-text b {
        display: block;
        font-size: calc(18px * var(--m3-font-scale, 1));
        line-height: calc(22px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .alert-text span {
        display: block;
        margin-top: 4px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
      }
      .alert-acts {
        grid-column: 1 / -1;
        display: flex;
        gap: 4px;
      }
      .alert-acts button {
        flex: 1;
        height: ${MOWER_BUTTON_HEIGHT}px;
        border-radius: ${MOWER_BUTTON_HEIGHT / 2}px;
        background: var(--heat-ink);
        color: var(--heat);
        font-size: calc(16px * var(--m3-font-scale, 1));
        font-weight: 700;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .alert-acts.two .cancel {
        border-radius: ${MOWER_BUTTON_HEIGHT / 2}px 8px 8px ${MOWER_BUTTON_HEIGHT / 2}px;
        background: none;
        color: inherit;
        box-shadow: inset 0 0 0 2px currentColor;
      }
      .alert-acts.two :last-child {
        border-radius: 8px ${MOWER_BUTTON_HEIGHT / 2}px ${MOWER_BUTTON_HEIGHT / 2}px 8px;
      }
      .alert-acts button:active {
        border-radius: 16px;
      }
      .alert button:focus-visible {
        outline-color: var(--heat-ink);
      }
      .note-box {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 20px;
        background: var(--warn);
        color: var(--warn-ink);
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        --mdc-icon-size: 20px;
      }

      /* ---- the panel ---- */
      .panel {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 10px;
        padding: 12px;
        border-radius: 20px;
        background: var(--t-low);
        transition: ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .say {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 32px;
        padding: 0 2px;
      }
      .say b {
        flex: 1;
        min-width: 0;
        font-size: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(32px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.01em;
        overflow-wrap: anywhere;
      }
      .say b.long {
        font-size: calc(22px * var(--m3-font-scale, 1));
        line-height: calc(26px * max(1, var(--m3-font-scale, 1)));
        letter-spacing: 0;
      }
      .say span {
        font-size: calc(22px * var(--m3-font-scale, 1));
        line-height: calc(32px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .say small {
        margin-left: 6px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 500;
        color: var(--quiet);
      }

      /* ---- one group of buttons, tight inner corners ---- */
      .bar {
        display: flex;
        gap: 4px;
        height: ${MOWER_BUTTON_HEIGHT}px;
      }
      .bar button,
      .main.big {
        height: ${MOWER_BUTTON_HEIGHT}px;
        min-width: 0;
        border-radius: 8px;
        padding: 0 16px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        white-space: nowrap;
        background: var(--t-ctl);
        --mdc-icon-size: 22px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))}, ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .bar > * {
        animation: mower-in var(--m3-spring-default-effects-ms, 200ms) ease-out;
      }
      .bar > :first-child {
        border-top-left-radius: ${MOWER_BUTTON_HEIGHT / 2}px;
        border-bottom-left-radius: ${MOWER_BUTTON_HEIGHT / 2}px;
      }
      .bar > :last-child {
        border-top-right-radius: ${MOWER_BUTTON_HEIGHT / 2}px;
        border-bottom-right-radius: ${MOWER_BUTTON_HEIGHT / 2}px;
      }
      .bar .main,
      .main.big {
        background: var(--fill);
        color: var(--fill-ink);
        font-size: calc(16px * var(--m3-font-scale, 1));
        --mdc-icon-size: 24px;
      }
      .bar .main,
      .bar .half {
        flex: 1 1 0;
      }
      .bar .close {
        flex: none;
        width: ${MOWER_BUTTON_HEIGHT}px;
        padding: 0;
      }
      .bar button:active,
      .main.big:active {
        border-radius: 16px;
      }
      .bar span,
      .main.big span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .bar .main span {
        display: grid;
        text-align: left;
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
      }
      .bar small {
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(13px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
      }
      .length {
        flex: 1 0 auto;
        display: grid;
        grid-template-columns: 44px minmax(max-content, 1fr) 44px;
        gap: 4px;
      }
      .length button {
        padding: 0;
        background: var(--t-mid);
      }
      .value {
        display: grid;
        place-items: center;
        padding: 0 6px;
        border-radius: 8px;
        background: var(--t-mid);
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .slim .bar button {
        padding: 0 12px;
      }
      .slim .bar .side ha-icon,
      .slim .bar .go ha-icon {
        display: none;
      }
      .slim .bar .length button,
      .slim .bar .close {
        padding: 0;
      }
      .slim .bar .close {
        width: 48px;
      }
      .slim .bar .length {
        grid-template-columns: 40px minmax(max-content, 1fr) 40px;
      }
      .slim .bar .length ~ .main {
        flex: 0 0 auto;
        padding: 0 14px;
      }

      /* ---- the lawn ---- */
      .field {
        position: relative;
        display: flex;
        gap: 4px;
      }
      .home {
        position: relative;
        flex: 0 0 ${MOWER_HOME_WIDTH}px;
        height: ${MOWER_FIELD_HEIGHT}px;
        border-radius: 16px 8px 8px 16px;
        background: var(--t-mid);
        overflow: hidden;
        display: grid;
        place-items: center;
        color: var(--quiet);
        --mdc-icon-size: 24px;
      }
      .home i {
        position: absolute;
        inset: auto 0 0;
        background: var(--strong);
        transition: ${unsafeCSS(springTransition(["height"], "default-effects"))};
      }
      .home.next {
        box-shadow: inset 0 0 0 2px var(--fill);
      }
      .lawn {
        flex: 1;
        min-width: 0;
        display: flex;
        gap: 6px;
      }
      .patch {
        min-width: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 4px;
        align-content: start;
        text-align: left;
        border-radius: 8px;
      }
      .lanes {
        position: relative;
        height: ${MOWER_FIELD_HEIGHT}px;
        display: flex;
        gap: 2px;
        border-radius: 8px;
        overflow: hidden;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .lanes::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;
      }
      .patch:last-child .lanes {
        border-radius: 8px 16px 16px 8px;
      }
      .patch.sel .lanes {
        border-radius: 28px;
      }
      .patch.sel .lanes::after {
        box-shadow: inset 0 0 0 3px var(--fill);
      }
      button.patch:not([aria-disabled="true"]):active .lanes {
        border-radius: 20px;
      }
      .lane-strip {
        flex: 1;
        background: var(--t-mid);
        transition: ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .lanes.any .lane-strip {
        background: var(--run);
      }
      .lane-strip.mown {
        background: var(--strong);
      }
      .lane-strip.mown:nth-child(even) {
        background: var(--stripe);
      }
      .patch-name {
        padding: 0 2px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(15px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--quiet);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .patch.now .patch-name,
      .patch.sel .patch-name {
        color: inherit;
      }
      .lost .lane-strip,
      .lost .home {
        opacity: 0.55;
      }
      .mark {
        position: absolute;
        left: 0;
        top: 0;
        width: ${MOWER_MARK}px;
        height: ${MOWER_MARK}px;
        margin: ${-MOWER_MARK / 2}px 0 0 ${-MOWER_MARK / 2}px;
        border-radius: 12px;
        display: grid;
        place-items: center;
        background: var(--fill);
        color: var(--fill-ink);
        pointer-events: none;
        --mdc-icon-size: 24px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "default-spatial"))}, ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .mark.go {
        border-radius: ${MOWER_MARK / 2}px;
      }
      .mark.halt {
        background: var(--amber);
        color: var(--amber-ink);
      }
      .mark.bad {
        background: var(--heat);
        color: var(--heat-ink);
      }
      .mark.calm {
        background: var(--t-rest);
        color: var(--m3p-text);
      }

      /* ---- one large figure ---- */
      .figure {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 58px;
      }
      .figure > div {
        flex: 1;
        min-width: 0;
        padding-left: 4px;
      }
      .who {
        display: block;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--quiet);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .number {
        display: block;
        font-size: calc(36px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(40px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .number.word {
        font-size: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        letter-spacing: 0;
      }
      .number.long {
        font-size: calc(20px * var(--m3-font-scale, 1));
        line-height: calc(24px * max(1, var(--m3-font-scale, 1)));
        letter-spacing: 0;
        white-space: normal;
      }
      .main.big {
        flex: none;
        min-width: 116px;
        padding: 0 20px 0 16px;
        border-radius: ${MOWER_BUTTON_HEIGHT / 2}px;
      }
      .slim .main.big {
        min-width: 100px;
        padding: 0 14px 0 10px;
      }
      .panel.live {
        background: var(--run);
      }
      .live .who {
        color: var(--run-quiet);
      }
      .panel.halt {
        background: var(--warn);
      }
      .halt .who {
        color: var(--warn-quiet);
      }
      .lay-figure .bar .side {
        flex: 1;
      }
      .live .bar .side {
        background: var(--strong);
        color: var(--strong-ink);
      }
      .halt .bar .side {
        background: var(--warn-strong);
        color: var(--warn-strong-ink);
      }
      .wv {
        display: block;
        width: 100%;
        height: ${WAVE.height}px;
        overflow: visible;
      }
      .wv path {
        stroke-width: ${WAVE.stroke};
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .wv .on {
        stroke: var(--fill);
      }
      .wv .tr {
        stroke: var(--strong);
      }
      .halt .wv .on {
        stroke: var(--warn-line);
      }
      .halt .wv .tr {
        stroke: var(--warn-strong);
      }

      /* ---- zones as tiles ---- */
      .tiles {
        display: grid;
        gap: 4px;
      }
      .zone-tile {
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: ${MOWER_TILE_HEIGHT}px;
        padding: 8px 10px;
        border-radius: var(--r);
        background: var(--t-low);
        text-align: left;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))}, ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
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
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))}, ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .zone-text {
        flex: 1;
        min-width: 0;
      }
      .zone-name {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(17px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .zone-sub {
        display: block;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
        font-variant-numeric: tabular-nums;
      }
      .zone-tile.sel {
        border-radius: ${MOWER_TILE_HEIGHT / 2}px;
        background: var(--strong);
      }
      .zone-tile.sel .zone-sub {
        color: var(--strong-quiet);
      }
      .sel .well {
        border-radius: 50%;
        background: var(--fill);
        color: var(--fill-ink);
      }
      .zone-tile.now {
        border-radius: ${MOWER_TILE_HEIGHT / 2}px;
        background: var(--fill);
        color: var(--fill-ink);
      }
      .now .well {
        border-radius: 50%;
        background: color-mix(in srgb, var(--fill-ink) 12%, transparent);
        color: inherit;
      }
      .zone-tile.now .zone-sub {
        color: inherit;
      }

      /* ---- today and tomorrow ---- */
      .days {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: 4px 8px;
        align-items: center;
      }
      .days > span {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--quiet);
      }
      .band {
        position: relative;
        height: 40px;
        border-radius: 12px;
        background: var(--t-mid);
      }
      .span {
        position: absolute;
        top: 0;
        bottom: 0;
        box-sizing: border-box;
        display: grid;
        align-items: center;
        padding-left: 8px;
        border-radius: 12px;
        background: var(--t-rest);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-style: normal;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
      }
      .span.off {
        background: var(--t-ctl);
      }
      .span.real {
        padding: 0;
        border-radius: 8px;
        background: var(--fill);
      }
      .now-line {
        position: absolute;
        top: -4px;
        bottom: -4px;
        width: 3px;
        margin-left: -1.5px;
        background: var(--m3p-text);
      }
      .now-mark {
        position: absolute;
        top: 50%;
      }
      .now-mark .mark {
        width: ${MOWER_MARK_SMALL}px;
        height: ${MOWER_MARK_SMALL}px;
        margin: ${-MOWER_MARK_SMALL / 2}px 0 0 ${-MOWER_MARK_SMALL / 2}px;
        box-shadow: 0 0 0 3px var(--t-mid);
        --mdc-icon-size: 20px;
      }
      .now-mark .mark.go {
        border-radius: ${MOWER_MARK_SMALL / 2}px;
      }
      .axis {
        position: relative;
        height: 14px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
        font-variant-numeric: tabular-nums;
      }
      .axis span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
      }

      /* ---- rows ---- */
      .info-rows {
        display: grid;
        gap: 4px;
      }
      .info-row {
        display: flex;
        gap: 4px;
        animation: mower-in var(--m3-spring-default-effects-ms, 200ms) ease-out;
      }
      .info {
        flex: 1;
        min-width: 0;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: ${MOWER_ROW_HEIGHT}px;
        padding: 6px 12px 6px 14px;
        border-radius: 8px;
        background: var(--t-low);
        --mdc-icon-size: 20px;
      }
      .info > ha-icon {
        flex: none;
        color: var(--quiet);
      }
      .info > div {
        min-width: 0;
      }
      .info b {
        display: block;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      .info span {
        display: block;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }
      .info-row button {
        flex: none;
        min-width: ${MOWER_ROW_HEIGHT}px;
        padding: 0 14px;
        display: inline-grid;
        place-items: center;
        border-radius: 8px;
        background: var(--t-ctl);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 20px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .info-row button.square {
        width: ${MOWER_ROW_HEIGHT}px;
        padding: 0;
      }
      .info-row button.yes {
        background: var(--fill);
        color: var(--fill-ink);
      }
      .info-row:first-child > :first-child {
        border-top-left-radius: 20px;
      }
      .info-row:first-child > :last-child {
        border-top-right-radius: 20px;
      }
      .info-row:last-child > :first-child {
        border-bottom-left-radius: 20px;
      }
      .info-row:last-child > :last-child {
        border-bottom-right-radius: 20px;
      }
      .info-row button:active {
        border-radius: 20px;
      }
      .info-row.on .info {
        background: var(--run);
      }
      .info-row.on .info > ha-icon,
      .info-row.on .info span {
        color: var(--run-quiet);
      }
      .info-row.on button:not(.yes) {
        background: var(--strong);
        color: var(--strong-ink);
      }
      .info-row.warn .info {
        background: var(--warn);
      }
      .info-row.warn .info > ha-icon,
      .info-row.warn .info span {
        color: var(--warn-ink);
      }
      .info-row.warn button:not(.yes) {
        background: var(--warn-strong);
        color: var(--warn-strong-ink);
      }
      .picture {
        display: block;
        width: 100%;
        border-radius: 20px;
        overflow: hidden;
        background: var(--t-low);
      }
      .picture img {
        display: block;
        width: 100%;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .chip {
        position: relative;
        height: 32px;
        padding: 0 12px 0 10px;
        border-radius: 16px;
        box-shadow: inset 0 0 0 1px var(--outline);
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        --mdc-icon-size: 16px;
      }
      .chip::after {
        content: "";
        position: absolute;
        inset: -4px 0;
      }
    `,
    compactCardStyles,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-mower-card": M3MowerCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-mower-card",
  name: "M3 Mower Card",
  description:
    "A robot mower: where it is, how far it has got and when it starts next. Starting asks first, a pause is one tap, and it can be kept from mowing for days or the winter. As a lawn, one large figure or a day.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
