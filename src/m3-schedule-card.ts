import { LitElement, html, css, nothing, svg, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { HassEntity, HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3ScheduleCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_SCHEDULE_ICON,
  DEFAULT_SCHEDULE_RADIUS,
  DEFAULT_SCHEDULE_STEP,
  DEFAULT_SCHEDULE_VALUE_KEY,
  SCHEDULE_BUBBLE_HEIGHT,
  SCHEDULE_BUTTON_HEIGHT,
  SCHEDULE_DAY_HEIGHT,
  SCHEDULE_GRIP_IN,
  SCHEDULE_GRIP_OUT,
  SCHEDULE_HIT_SLOP,
  SCHEDULE_LANE_GAP,
  SCHEDULE_LANE_HEIGHT,
  SCHEDULE_LANE_LABEL,
  SCHEDULE_MIN_CHOSEN,
  SCHEDULE_RAIL_HEIGHT,
  SCHEDULE_RAIL_INSET,
  SCHEDULE_RING,
  SCHEDULE_RING_BAND,
  SCHEDULE_RING_GRIP,
  SCHEDULE_RING_MID,
  SCHEDULE_ROW_GAP,
  SCHEDULE_SAVED_MS,
  SCHEDULE_SAVE_MS,
  resolveCornerRadius,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { shouldAnimate } from "./shared/animation";
import { CardFold } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintInk, tintOn } from "./shared/color-config";
import { CompactCard, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { openEntityDetail } from "./shared/entity-detail";
import { errorReason } from "./shared/error-text";
import { foldArrowStyles } from "./shared/fold-arrow";
import { foldLine, foldMark, foldReading, foldedRowStyles } from "./shared/folded-row";
import { formatNumber } from "./shared/formatting";
import { glassCardClass, glassCardStyles, renderMissingEntity } from "./shared/glass-card";
import { formatTime, uses12Hour } from "./shared/ha-time";
import { HoldRepeat } from "./shared/hold-repeat";
import { loadEditor } from "./shared/load-editor";
import { spring, springTransition } from "./shared/motion";
import {
  DAY_S,
  HOUR_S,
  SCHEDULE_DAYS,
  ScheduleDraft,
  copyWeek,
  daySig,
  dayRuns,
  gaps,
  groupDays,
  groupTimes,
  parseClock,
  parseWeek,
  sameWeek,
  scheduleNow,
  schedulePayload,
  zonedNow,
  type ScheduleBlock,
  type ScheduleEnd,
  type ScheduleItem,
  type ScheduleWeek,
} from "./shared/schedule";
import { defaultInside, planAutomationState, stepValue, thermostatsOf, valueRange, type SchedulePlan } from "./shared/schedule-automation";
import { miniArc, ringPoint, ringSector, turnOf } from "./shared/schedule-ring";
import { hassChangeMatters } from "./shared/should-update";
import { SLIDER_TOUCH_ACTION, SliderIntent, capturePointer } from "./shared/slider-intent";
import { showSnackbar } from "./shared/snackbar";
import { pickEntity } from "./shared/stub-entity";
import { stopSwipe } from "./shared/swipe";
import { TemplatedCard } from "./shared/templated-card";
import { TINT, UNAVAILABLE_OPACITY } from "./shared/tokens";
import { VisibleTicker } from "./shared/visible-ticker";
import { weekStart } from "./shared/week-start";

console.info(
  `%c M3-SCHEDULE-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #9fd6bf; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #9fd6bf; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
const SECONDARY = "var(--secondary-text-color)";
/** A mouse press that moves less than this is a click. */
const TAP_SLOP = 3;
const RING_PX = (2 * Math.PI * SCHEDULE_RING_MID) / DAY_S;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const plansOf = (c: M3ScheduleCardConfig): SchedulePlan[] => [
  { entity: c.entity, name: c.plan_name, control_entities: c.control_entities, control_value: c.control_value, control_rest: c.control_rest, control_windows: c.control_windows },
  ...(Array.isArray(c.plans) ? c.plans.filter((p) => p?.entity) : []),
];

interface Hit {
  b: ScheduleBlock;
  part: ScheduleEnd | "m";
}
interface Press {
  x: number;
  rel: number;
  hit?: Hit;
  mouse: boolean;
  moved: boolean;
}
type Subscribe = (cb: (events: { change_type: string; schedule_id: string; item: ScheduleItem }[]) => void, msg: object) => Promise<() => void>;

/** One row before or after a change, for the movement between the two. */
interface RowShot {
  row: HTMLElement;
  rail: HTMLElement;
  head: HTMLElement | null;
  open: boolean;
  height: number;
  margin: string;
  box: { x: number; y: number; w: number; h: number };
  headY: number;
  parts: { clone: HTMLElement; x: number; y: number; w: number }[];
}

/**
 * A schedule helper for the week: seen at a glance, changed by dragging, by
 * step or by typing. Alike days share a row and are changed together.
 */
@customElement("m3-schedule-card")
export class M3ScheduleCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3ScheduleCardConfig;
  /** Which of the plans is shown. */
  @state() private _at = 0;
  /** The plan as Home Assistant has it; missing until it has said so. */
  @state() private _saved?: ScheduleWeek;
  @state() private _now = { day: 0, at: 0 };
  @state() private _typing = false;
  /** The days to copy to are laid open (week). */
  @state() private _copying = false;
  @state() private _said = false;
  /** Width of the rail an open row has. */
  @state() private _railW = 0;

  @query(".day-row.open .rail") private _rail?: HTMLElement;

  private readonly _compact = new CompactCard(this, () => this._config);
  private _moves: Animation[] = [];
  private readonly _fold = new CardFold(this, "m3-schedule-folded", () => false);
  private readonly _draft = new ScheduleDraft();
  private readonly _hold = new HoldRepeat();
  private readonly _ticker = new VisibleTicker(this, () => this._tick());
  private readonly _intent = new SliderIntent();
  private _resize?: ResizeObserver;
  private _press?: Press;
  private _turn?: { at: number; sum: number; part: ScheduleEnd | "m" };
  private _blocked = false;

  /** The stored item, or undefined for a plan that only YAML can change. */
  private _item?: ScheduleItem;
  private _source?: string;
  private _connection?: unknown;
  /** One subscription brings every schedule there is; switching plans needs no new one. */
  private _feed?: { connection: unknown; items: Map<string, ScheduleItem>; stop?: () => void };
  private _ids = new Map<string, string>();
  private _pending?: ScheduleItem;
  private _writing?: ScheduleWeek;
  private _saveTimer = 0;
  private _saidTimer = 0;

  public static getStubConfig(hass: HomeAssistant): M3ScheduleCardConfig {
    return { type: "custom:m3-schedule-card", entity: pickEntity(hass, { domains: ["schedule"] }), glass_background: true };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-schedule-card-editor"));
    return document.createElement("m3-schedule-card-editor") as unknown as LovelaceCardEditor;
  }

  public setConfig(config: M3ScheduleCardConfig): void {
    if (!config?.entity) return this.askFor("entity");
    const before = this._config && this._plan.entity;
    const plans = plansOf(config);
    const at = Math.min(this._at, plans.length - 1);
    if (before && before !== plans[at].entity) this._leave();
    this._at = at;
    if (this._config && this._config.layout !== config.layout) this._draft.openDays(undefined);
    this._config = { glass_background: true, animation: "auto", ...config };
    this._draft.step = clamp(Number(config.step) || DEFAULT_SCHEDULE_STEP, 1, 240) * 60;
    this._fold.configure(config, config.entity);
    this._load();
  }

  public getCardSize(): number {
    return this._compact.masonrySize(this._fold.folded ? 1 : this._layout === "grouped" ? 5 : 8);
  }

  public getGridOptions(): LovelaceGridOptions {
    const options = this._compact.gridOptions({ columns: "full", rows: "auto", min_rows: 1 });
    // "On until 22:00" does not fit the four columns a pill has elsewhere.
    return this._config?.size === "pill" ? { ...options, columns: 6 } : options;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const c = this._config;
    if (!c) return true;
    // `_plan` is new already when the plan was switched, which renders anyway.
    const automation = this._plan.control_entities?.length ? planAutomationState(this.hass?.states, this._plan.entity)?.entity_id : undefined;
    const old = changed.get("hass") as HomeAssistant | undefined;
    if (old && this._plan.control_entities?.length && !automation !== !planAutomationState(old.states, this._plan.entity)) return true;
    return hassChangeMatters(changed, this.hass, [...this._plans.map((p) => p.entity), automation, c.collapse_state_entity]);
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize = new ResizeObserver(() => this._measure());
    this._resize.observe(this);
    this._ticker.connect();
    document.addEventListener("visibilitychange", this._onHidden);
    this._load();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    // A drag cut short by a view change must not stay under way.
    this._draft.cancel();
    this._press = undefined;
    this._turn = undefined;
    this._hold.stop();
    this._flush();
    this._release();
    this._feed?.stop?.();
    this._feed = undefined;
    this._draft.openDays(undefined);
    this._typing = this._copying = this._said = false;
    this._resize?.disconnect();
    this._ticker.disconnect();
    document.removeEventListener("visibilitychange", this._onHidden);
    window.clearTimeout(this._saidTimer);
  }

  private readonly _onHidden = (): void => {
    if (document.hidden) this._flush();
  };

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has("hass")) {
      this._load();
      if (!changed.get("hass")) this._tick();
    }
    // The ring always shows a day.
    if (this._layout === "ring" && this._saved && !this._draft.open) this._draft.openDays([this._now.day], this._now.day, this._now.at);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._measure();
  }

  private _measure(): void {
    const box = this.renderRoot.querySelector<HTMLElement>(".rows");
    const w = box ? box.clientWidth - 24 - 2 * SCHEDULE_RAIL_INSET : 0;
    if (w > 0 && w !== this._railW) this._railW = w;
  }

  private _tick(): void {
    const now = zonedNow(Date.now(), this.hass?.config?.time_zone);
    if (now.day !== this._now.day || Math.floor(now.at / 60) !== Math.floor(this._now.at / 60)) this._now = now;
  }

  // ---- The plan, from Home Assistant and back -------------------------------

  private get _plans(): SchedulePlan[] {
    return plansOf(this._config!);
  }
  private get _plan(): SchedulePlan {
    return this._plans[this._at] ?? this._plans[0];
  }

  private _show(at: number): void {
    if (at === this._at) return;
    if (this._config?.save === "confirm" && this._dirty) return showSnackbar({ message: this._t("schedule_unsaved") });
    this._leave();
    this._at = at;
    this._load();
  }

  /** Away from the plan on show: what was changed is saved, the rest is let go. */
  private _leave(): void {
    this._draft.cancel();
    this._press = this._turn = undefined;
    this._flush();
    window.clearTimeout(this._saveTimer);
    this._release();
    this._item = undefined;
    this._saved = undefined;
    this._writing = undefined;
    this._typing = this._copying = this._said = false;
    this._draft.openDays(undefined);
    this._draft.load(parseWeek(undefined));
  }

  /** Follows the stored plan; one from YAML is asked for whenever its entity changes. */
  private _load(): void {
    const { hass, _config: cfg } = this;
    const st = this._entity;
    if (!hass || !cfg || !st || !this.isConnected) return;
    const { entity } = this._plan;
    const connection = (hass as unknown as { connection?: { subscribeMessage?: Subscribe } }).connection;
    const stored = st.attributes?.editable !== false && !!connection?.subscribeMessage;
    const source = stored ? `stored:${entity}` : `yaml:${entity}:${st.last_updated}`;
    if (source === this._source && connection === this._connection) return;
    this._release();
    this._source = source;
    this._connection = connection;
    const current = (): boolean => this._source === source && this._connection === connection;
    if (!stored) return void this._ask(current);
    // Known already: a switch of plans shows the other one at once.
    const known = this._feed?.connection === connection ? this._feed?.items.get(this._ids.get(entity) ?? "") : undefined;
    if (known) return this._incoming(known);
    const follow = async (): Promise<void> => {
      await Promise.all(
        this._plans.map(async (p) => {
          if (this._ids.has(p.entity)) return;
          const entry = await hass.callWS<{ unique_id?: string }>({ type: "config/entity_registry/get", entity_id: p.entity }).catch(() => undefined);
          if (entry?.unique_id) this._ids.set(p.entity, entry.unique_id);
        }),
      );
      if (!current()) return;
      const id = this._ids.get(entity);
      if (!id) return this._ask(current);
      await this._listen(connection!);
      if (!current()) return;
      const item = this._feed?.items.get(id);
      if (item && !this._item) this._incoming(item);
      else
        window.setTimeout(() => {
          if (current() && !this._item) void this._ask(current);
        }, 1000);
    };
    follow().catch(() => this._ask(current));
  }

  private async _listen(connection: { subscribeMessage?: Subscribe }): Promise<void> {
    if (this._feed?.connection === connection) return;
    this._feed?.stop?.();
    const feed: NonNullable<typeof this._feed> = (this._feed = { connection, items: new Map() });
    try {
      const stop = await connection.subscribeMessage!(
        (events) => {
          if (this._feed !== feed) return;
          for (const e of events ?? []) {
            const shown = e.schedule_id === this._ids.get(this._plan.entity) && !!this._source?.startsWith("stored:");
            if (e.change_type === "removed") {
              feed.items.delete(e.schedule_id);
              if (shown) this._item = undefined;
            } else {
              feed.items.set(e.schedule_id, e.item);
              if (shown) this._incoming(e.item);
            }
          }
        },
        { type: "schedule/subscribe" },
      );
      // The card may have gone in the meantime.
      if (this._feed === feed) feed.stop = stop;
      else stop();
    } catch (e) {
      if (this._feed === feed) this._feed = undefined;
      throw e;
    }
  }

  /** The plan through the service: read-only, but it knows YAML's too. */
  private async _ask(current: () => boolean): Promise<void> {
    const entity = this._config && this._plan.entity;
    if (!this.hass || !entity || !current()) return;
    try {
      const res = await this.hass.callWS<{ response?: Record<string, Record<string, unknown>> }>({
        type: "call_service",
        domain: "schedule",
        service: "get_schedule",
        target: { entity_id: entity },
        return_response: true,
      });
      if (!current()) return;
      const week = parseWeek(res?.response?.[entity]);
      this._item = undefined;
      this._saved = week;
      this._draft.load(week);
      this.requestUpdate();
    } catch {
      // The header still says on or off, and until when.
    }
  }

  private _release(): void {
    this._source = undefined;
    this._connection = undefined;
    this._pending = undefined;
  }

  private _incoming(item: ScheduleItem): void {
    // Under the finger nothing moves by itself.
    if (this._draft.drag) {
      this._pending = item;
      return;
    }
    const week = parseWeek(item);
    this._item = item;
    const was = this._saved;
    if (!was) {
      this._saved = week;
      this._draft.load(week);
      return;
    }
    if (sameWeek(week, was)) return this.requestUpdate();
    this._saved = week;
    // Our own change, back from Home Assistant.
    if (this._writing && sameWeek(week, this._writing)) return;
    void this._ease(() => {
      const { mine } = this._draft.merge(was, week);
      this._typing = false;
      if (this._dirty) this._arm();
      if (!mine) return;
      showSnackbar({
        message: this._t("schedule_conflict"),
        action: {
          label: this._t("schedule_take_mine"),
          onAction: () => {
            this._draft.mark();
            this._draft.take(mine);
            this._changed();
          },
        },
      });
    });
  }

  private get _dirty(): boolean {
    return !!this._saved && !sameWeek(this._draft.week, this._saved);
  }

  /** Something was changed: say so, and save it once it has settled. */
  private _changed(): void {
    this._said = false;
    this._arm();
    this.requestUpdate();
  }

  private _arm(): void {
    window.clearTimeout(this._saveTimer);
    if (this._config?.save !== "confirm") this._saveTimer = window.setTimeout(() => this._flush(), SCHEDULE_SAVE_MS);
  }

  /** Saves what is there now. With a button only the button does. */
  private _flush(asked = false): void {
    window.clearTimeout(this._saveTimer);
    if (!this._editable || this._draft.drag || !this._dirty) return;
    if (this._config?.save === "confirm" && !asked) return;
    // One write at a time; the next one goes out with the answer.
    if (!this._writing) void this._write();
  }

  private async _write(): Promise<void> {
    const { hass, _item: item, _saved: was } = this;
    if (!hass || !item || !was) return;
    const week = copyWeek(this._draft.week);
    this._writing = week;
    // Another plan is on show by now: its own state is none of this answer's business.
    const left = (): boolean => this._writing !== week;
    try {
      const answer = await hass.callWS<ScheduleItem | null>(schedulePayload(item, was, week));
      if (left()) return;
      if (answer?.id) this._item = answer;
      this._saved = week;
      this._writing = undefined;
      if (this._dirty) return this._arm();
      this._said = true;
      window.clearTimeout(this._saidTimer);
      this._saidTimer = window.setTimeout(() => (this._said = false), SCHEDULE_SAVED_MS);
    } catch (why) {
      const failed = {
        title: this._t("schedule_failed"),
        message: `${errorReason(why, this._language).replace(/[^.!?。]$/, "$&.")} ${this._t("schedule_failed_text")}`.trim(),
        tone: "error" as const,
      };
      if (left()) return showSnackbar(failed);
      this._draft.cancel();
      this._press = undefined;
      const mine = copyWeek(this._draft.week);
      // As far as anyone knows the old times apply: show them.
      void this._ease(() => this._draft.load(this._saved ?? was));
      showSnackbar({
        ...failed,
        action: {
          label: this._t("schedule_retry"),
          onAction: () => {
            this._draft.take(Object.fromEntries(mine.map((d, i) => [i, d])));
            this._changed();
            this._flush(true);
          },
        },
      });
    } finally {
      if (!left()) this._writing = undefined;
    }
  }

  private _discard(): void {
    void this._ease(() => this._draft.load(this._saved!));
  }

  // ---- Reading --------------------------------------------------------------

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), localize(key, this._language));
  }

  private get _entity(): HassEntity | undefined {
    return this._config ? this.hass?.states[this._plan.entity] : undefined;
  }

  private get _layout(): "grouped" | "week" | "ring" {
    const l = this._config?.layout;
    return l === "week" || l === "ring" ? l : "grouped";
  }

  private get _dead(): boolean {
    const s = this._entity?.state ?? "unavailable";
    return s === "unavailable" || s === "unknown";
  }

  private get _editable(): boolean {
    return !!this._item && !this._dead && this._config?.read_only !== true && this.hass?.user?.is_admin !== false;
  }

  /** Why there is nothing to change here, if that needs saying. */
  private get _reason(): string {
    if (this._config?.read_only || this._dead) return "";
    if (this._entity?.attributes?.editable === false) return this._t("schedule_yaml");
    return this.hass?.user?.is_admin === false ? this._t("schedule_admin") : "";
  }

  private get _accent(): string {
    return resolveThemeColor(this._config?.accent_color ?? "primary");
  }

  /** The days from the first of the week on, 0 = Monday. */
  private get _order(): number[] {
    const own = SCHEDULE_DAYS.indexOf(this._config?.first_weekday as (typeof SCHEDULE_DAYS)[number]);
    const first = own >= 0 ? own : (weekStart(this.hass, this._language) + 6) % 7;
    return SCHEDULE_DAYS.map((_, i) => (i + first) % 7);
  }

  // ---- Words ----------------------------------------------------------------

  private _day(d: number, style: "short" | "long" = "short"): string {
    // The 5th of January 2026 is a Monday.
    const name = new Intl.DateTimeFormat(this._language, { weekday: style, timeZone: "UTC" }).format(Date.UTC(2026, 0, 5 + d)).replace(/\.$/, "");
    // Some languages have no short form that would fit a button.
    return style === "short" && name.length > 4 ? name.slice(0, 3) : name;
  }

  private _days(days: number[], long = false): string {
    if (days.length === 7) return this._t("schedule_every_day");
    if (days.length === 1) return capital(this._day(days[0], long ? "long" : "short"));
    return dayRuns(days, this._order)
      .map((r) => (r.length > 2 ? `${capital(this._day(r[0]))}–${capital(this._day(r[r.length - 1]))}` : r.map((d) => capital(this._day(d))).join(", ")))
      .join(", ");
  }

  private _time(s: number): string {
    const twelve = uses12Hour(this.hass);
    const sec = s % 60 ? `:${String(s % 60).padStart(2, "0")}` : "";
    if (!twelve) return formatTime(Math.floor(s / 3600), Math.floor((s % 3600) / 60), false) + sec;
    return formatTime(Math.floor(s / 3600) % 24, Math.floor((s % 3600) / 60), true, { am: this._t("clock_am"), pm: this._t("clock_pm") }).replace(" ", `${sec} `);
  }

  private _span(f: number, t: number): string {
    if (f === 0 && t === DAY_S) return this._t("schedule_all_day");
    const a = this._time(f);
    const b = this._time(t);
    const half = / \S+$/.exec(a)?.[0];
    return half && b.endsWith(half) ? `${a.slice(0, -half.length)}–${b}` : `${a}–${b}`;
  }

  /** The same, for reading aloud. */
  private _spoken(f: number, t: number): string {
    return f === 0 && t === DAY_S ? this._t("schedule_all_day") : this._t("schedule_from_to", { a: this._time(f), b: this._time(t) });
  }

  private _value(data: Record<string, unknown> | undefined): string {
    const key = this._config?.value_key || DEFAULT_SCHEDULE_VALUE_KEY;
    const raw = data?.[key];
    if (raw === undefined || raw === null || raw === "" || typeof raw === "object") return "";
    if (typeof raw === "boolean") return this._t(raw ? "schedule_on" : "schedule_off");
    const n = typeof raw === "number" ? raw : Number(raw);
    const unit = this._config?.value_unit ?? (key === "temperature" ? this.hass?.config?.unit_system?.temperature : undefined);
    const text = Number.isFinite(n) ? formatNumber(this._language, n, { maximumFractionDigits: 2 }) : String(raw);
    return unit ? `${text} ${unit}` : text;
  }

  private _status(): { on: boolean; line: string; short: string; value: string; none?: boolean } {
    const st = this._entity;
    if (this._dead) return { on: false, line: this._t("unavailable"), short: this._t("unavailable"), value: "" };
    const on = st?.state === "on";
    const { day, at } = this._now;
    const plan = this._saved && scheduleNow(this._saved, day, at);
    let when: string | undefined;
    let value = on ? this._value(st?.attributes) : "";
    if (plan && plan.on === on) {
      if (plan.block) value = this._value(plan.block.data);
      if (!plan.next) {
        const line = this._t(on ? "schedule_always" : "schedule_none");
        return { on, line, short: on ? line : this._t("schedule_none_short"), value, none: !on };
      }
      const { days, at: then } = plan.next;
      const clock = this._time(then);
      when = days === 0 || (days === 1 && on && then <= DAY_S / 2) ? clock : days === 1 ? `${this._t("schedule_tomorrow")} ${clock}` : `${this._day((day + days) % 7)} ${clock}`;
    } else {
      // The plan is not there yet, or the state is a moment behind it.
      const next = Date.parse(String(st?.attributes?.next_event ?? ""));
      if (Number.isFinite(next)) {
        const then = zonedNow(next, this.hass?.config?.time_zone);
        const clock = this._time(Math.floor(then.at / 60) * 60);
        when = then.day === day && next - Date.now() < DAY_S * 1000 ? clock : `${this._day(then.day)} ${clock}`;
      }
    }
    if (!when) return { on, line: this._t(on ? "schedule_on" : "schedule_off"), short: this._t(on ? "schedule_on" : "schedule_off"), value };
    return {
      on,
      line: this._t(on ? "schedule_on_until" : "schedule_off_until", { t: when }),
      short: this._t(on ? "schedule_on_until" : "schedule_from", { t: when }),
      value,
    };
  }

  // ---- Opening and closing --------------------------------------------------

  /**
   * Runs a change that opens, closes or resizes rows, as one movement: the row
   * grows, the rail glides to its new place and height, what comes in fades
   * in, what goes fades out where it stood.
   *
   * No height here may also have a CSS transition: the new sizes are measured
   * right after the render, and a transition would still report the old ones.
   */
  private async _ease(change: () => void): Promise<void> {
    const before = new Map(this._rowShots().map((s) => [s.row.dataset.k, s]));
    change();
    this.requestUpdate();
    await this.updateComplete;
    if (!before.size || !shouldAnimate(this._config?.animation)) return;
    // Taken up where a running one stands, but measured without it.
    for (const a of this._moves) a.cancel();
    this._moves = [];
    this.renderRoot.querySelectorAll(".gone").forEach((el) => el.remove());
    const after = this._rowShots();
    const shrinks = after.some((s) => (before.get(s.row.dataset.k)?.height ?? 0) - s.height > 1);
    // One spring for every row: a day that closes while another one opens must
    // not run ahead of it. A shrinking row may not overshoot, it would be cut.
    const move = spring(shrinks ? "slow-effects" : "default-spatial", this);
    const fade = spring("default-effects", this);
    const play = (el: Element | null | undefined, from: Keyframe, to: Keyframe, timing: KeyframeAnimationOptions): void => {
      if (el) this._moves.push(el.animate([from, to], timing));
    };
    for (const now of after) {
      const { row, rail, head } = now;
      const was = before.get(row.dataset.k);
      if (!was) {
        play(row, { opacity: 0 }, { opacity: 1 }, fade);
        continue;
      }
      const turned = was.open !== now.open;
      if (Math.abs(was.height - now.height) > 1)
        play(row, { height: `${was.height}px`, overflow: "clip" }, { height: `${now.height}px`, overflow: "clip" }, move);
      const [a, b] = [was.box, now.box];
      if ([a.x - b.x, a.y - b.y, a.w - b.w, a.h - b.h].some((d) => Math.abs(d) > 0.5))
        play(
          rail,
          { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)`, width: `${a.w}px`, height: `${a.h}px` },
          { transform: "none", width: `${b.w}px`, height: `${b.h}px` },
          move,
        );
      if (!turned) continue;
      if (was.margin !== now.margin) play(row, { margin: was.margin }, { margin: now.margin }, move);
      const dy = was.headY - now.headY;
      if (Math.abs(dy) > 0.5) play(head?.querySelector(".days-name"), { transform: `translateY(${dy}px)` }, { transform: "none" }, move);
      play(head?.querySelector(".times"), { opacity: 0 }, { opacity: 1 }, fade);
      for (const gone of was.parts) {
        const { clone, x, y, w } = gone;
        Object.assign(clone.style, { position: "absolute", margin: "0", left: `${x}px`, top: `${y}px`, width: `${w}px`, pointerEvents: "none", animation: "none" });
        clone.inert = true;
        clone.classList.add("gone");
        row.append(clone);
        const out = clone.animate([{ opacity: 1 }, { opacity: 0 }], { ...spring("fast-effects", this), fill: "forwards" });
        const drop = (): void => clone.remove();
        void out.finished.then(drop, drop);
        this._moves.push(out);
      }
    }
  }

  /** Where every row and its parts are, in the card's own pixels. */
  private _rowShots(): RowShot[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>(".day-row")].map((row) => {
      const r = row.getBoundingClientRect();
      // Screen pixels and the card's own differ in a zoomed dashboard.
      const zoom = r.width / row.offsetWidth || 1;
      const place = (el: Element): { x: number; y: number; w: number; h: number } => {
        const p = el.getBoundingClientRect();
        return { x: (p.left - r.left) / zoom, y: (p.top - r.top) / zoom, w: p.width / zoom, h: p.height / zoom };
      };
      const rail = row.querySelector<HTMLElement>(":scope > .rail")!;
      const head = row.querySelector<HTMLElement>(":scope > .head");
      const name = head?.querySelector(".days-name");
      const open = row.classList.contains("open");
      const at = name && place(name);
      return {
        row,
        rail,
        head,
        open,
        height: r.height / zoom,
        margin: getComputedStyle(row).margin,
        box: place(rail),
        headY: at ? at.y + at.h / 2 : 0,
        parts: open
          ? [...row.querySelectorAll<HTMLElement>(":scope > .days:not(.gone), :scope > .under:not(.gone)")].map((el) => {
              const { x, y, w } = place(el);
              return { clone: el.cloneNode(true) as HTMLElement, x, y, w };
            })
          : [],
      };
    });
  }

  private _openRow(days?: number[]): void {
    if (this._dead) return;
    this._flush();
    void this._ease(() => {
      this._draft.openDays(days, this._now.day, this._now.at);
      this._typing = this._copying = false;
    });
  }

  private _first(): void {
    void this._ease(() => {
      this._draft.openDays(this._layout === "grouped" ? this._order : (this._draft.open ?? [this._now.day]));
      this._draft.add(6 * HOUR_S, 8 * HOUR_S);
      this._changed();
    });
  }

  // ---- Changing -------------------------------------------------------------

  private _snackUndo(message: string): void {
    const depth = this._draft.undoDepth;
    showSnackbar({ message, action: { label: this._t("avail_undo"), onAction: () => this._back(depth) } });
  }

  private _back(depth?: number): void {
    void this._ease(() => {
      this._typing = false;
      if (this._draft.back(depth)) this._changed();
    });
  }

  private _add(f?: number, t?: number): void {
    const { day, at } = this._now;
    this._typing = false;
    if (this._draft.add(f, t, this._draft.open?.includes(day) ? at : undefined)) this._changed();
  }

  private _remove(): void {
    const b = this._draft.remove();
    if (!b) return;
    this._typing = false;
    this._changed();
    this._snackUndo(this._t("schedule_deleted", { t: this._span(b.f, b.t) }));
  }

  private _nudge(dir: number): void {
    this._typing = false;
    if (this._draft.nudge(dir)) this._changed();
    else this._hold.stop();
  }

  private _toggleDay(d: number): void {
    void this._ease(() => {
      const result = this._draft.toggleDay(d, this._layout === "grouped", this._order);
      if (result === "none") return;
      this._typing = false;
      this._changed();
      if (result === "copied") this._snackUndo(this._t("schedule_copied", { day: capital(this._day(d, "long")) }));
    });
  }

  private async _type(): Promise<void> {
    this._typing = true;
    await this.updateComplete;
    const input = this.renderRoot.querySelector<HTMLInputElement>(".seg input");
    input?.focus();
    try {
      input?.showPicker?.();
    } catch {
      // The keyboard still works.
    }
  }

  private _typed(raw: string): void {
    if (!this._typing) return;
    this._typing = false;
    const v = parseClock(raw);
    if (v === undefined) return;
    void this._ease(() => {
      const result = this._draft.type(v);
      if (result === "none") return;
      this._changed();
      const b = this._draft.sel;
      if (result === "midnight") this._snackUndo(this._t("schedule_over_midnight"));
      else if (result === "limit" && b) showSnackbar({ message: this._t("schedule_limit", { t: this._time(b[this._draft.end]) }) });
    });
  }

  // ---- Finger, mouse, keys --------------------------------------------------

  /** Where a block stands on the open rail, in px. A chosen short one is drawn wider, so its two handles stay apart. */
  private _place(b: ScheduleBlock, chosen: boolean): { a: number; z: number } {
    const k = this._railW / DAY_S;
    const a = b.f * k;
    const z = b.t * k;
    if (!chosen || z - a >= SCHEDULE_MIN_CHOSEN) return { a, z };
    const half = SCHEDULE_MIN_CHOSEN / 2;
    const c = clamp((a + z) / 2, half, this._railW - half);
    return { a: c - half, z: c + half };
  }

  private _hit(x: number): Hit | undefined {
    const s = this._draft.sel;
    if (s) {
      const { a, z } = this._place(s, true);
      const inside = Math.min(SCHEDULE_GRIP_IN, (z - a) / 3);
      if (x > a - SCHEDULE_GRIP_OUT && x < a + inside) return { b: s, part: "f" };
      if (x > z - inside && x < z + SCHEDULE_GRIP_OUT) return { b: s, part: "t" };
      if (x >= a && x <= z) return { b: s, part: "m" };
    }
    let best: Hit | undefined;
    let near = SCHEDULE_HIT_SLOP;
    for (const b of this._draft.list) {
      if (b === s) continue;
      const { a, z } = this._place(b, false);
      const d = x < a ? a - x : x > z ? x - z : 0;
      if (d >= near) continue;
      near = d;
      best = { b, part: "m" };
    }
    return best;
  }

  private readonly _down = (e: PointerEvent): void => {
    if (e.button > 0 || !this._rail) return;
    const rel = e.clientX - this._rail.getBoundingClientRect().left - SCHEDULE_RAIL_INSET;
    const mouse = this._intent.down(e);
    this._press = { x: e.clientX, rel, hit: this._hit(rel), mouse, moved: false };
    if (mouse) capturePointer(this._rail, e);
  };

  private readonly _move = (e: PointerEvent): void => {
    const p = this._press;
    if (!p) return;
    const m = this._intent.move(e);
    if (m === "none") return;
    if (!this._draft.drag) {
      if (p.mouse && Math.abs(e.clientX - p.x) < TAP_SLOP) return;
      p.moved = true;
      if (!p.hit) return;
      // The pixels that decided it was a drag do not count.
      if (!p.mouse) p.x = e.clientX;
      capturePointer(this._rail, e);
      this._start(p.hit);
    }
    this._dragBy((e.clientX - p.x) * (DAY_S / this._railW));
  };

  private readonly _up = (e: PointerEvent): void => {
    const u = this._intent.up(e);
    const p = this._press;
    this._press = undefined;
    if (this._draft.drag) this._drop();
    else if (u !== "none" && p && !p.moved) this._tap(p.hit, (p.rel / this._railW) * DAY_S);
  };

  private readonly _cancel = (e: PointerEvent): void => {
    this._intent.cancel(e);
    this._press = undefined;
    this._turn = undefined;
    this._draft.cancel();
    this._afterDrag();
  };

  private _start(hit: Hit): void {
    window.clearTimeout(this._saveTimer);
    this._typing = false;
    this._blocked = false;
    this._draft.start(hit.b, hit.part);
  }

  private _dragBy(by: number): void {
    const blocked = this._draft.dragTo(by);
    if (blocked && !this._blocked) this.dispatchEvent(new CustomEvent("haptic", { detail: "light", bubbles: true, composed: true }));
    this._blocked = blocked;
    this.requestUpdate();
  }

  private _drop(): void {
    if (this._draft.drop()) this._changed();
    this._afterDrag();
  }

  /** What had to wait for the finger to lift. */
  private _afterDrag(): void {
    const item = this._pending;
    this._pending = undefined;
    if (item) this._incoming(item);
    if (this._dirty) this._arm();
    this.requestUpdate();
  }

  private _tap(hit: Hit | undefined, at: number): void {
    const d = this._draft;
    this._typing = false;
    if (hit) {
      if (hit.b.id === d.selId && hit.part !== "m") d.end = hit.part;
      d.selId = hit.b.id;
      d.ghost = undefined;
    } else if (d.ghost && at > d.ghost.f - HOUR_S && at < d.ghost.t + HOUR_S) {
      return this._add(d.ghost.f, d.ghost.t);
    } else {
      // Offered first: one stray tap must not switch the heating on.
      const gap = gaps(d.list).find(([a, b]) => at >= a && at <= b);
      if (!gap) return;
      const f = clamp(Math.floor(at / HOUR_S) * HOUR_S, gap[0], Math.max(gap[0], gap[1] - HOUR_S));
      d.ghost = { f, t: Math.min(f + HOUR_S, gap[1]) };
    }
    this.requestUpdate();
  }

  private _key(e: KeyboardEvent, end?: ScheduleEnd): void {
    const d = this._draft;
    const big = e.shiftKey || e.key.startsWith("Page");
    const dir = ({ ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1 } as Record<string, number>)[e.key];
    let changed = false;
    if (dir) {
      if (!end) changed = d.shift(dir * (big ? HOUR_S : d.step));
      else if (!big) changed = d.nudge(dir, end);
      else if (d.sel) {
        d.end = end;
        d.mark(`${d.selId}${end}`);
        changed = d.setEnd(end, d.sel[end] + dir * HOUR_S);
      }
    } else if (end && (e.key === "Home" || e.key === "End")) {
      d.end = end;
      d.mark();
      changed = d.setEnd(end, e.key === "Home" ? 0 : DAY_S);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      this._remove();
      void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".block.sel, .grip.mid")?.focus());
    } else if (e.key === "Enter" && end) {
      d.end = end;
      void this._type();
    } else return;
    e.preventDefault();
    e.stopPropagation();
    if (changed) this._changed();
    else this.requestUpdate();
  }

  // ---- Render ---------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    if (!this._entity && this._plans.length < 2) return renderMissingEntity(cfg.entity);

    const status = this._status();
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_SCHEDULE_RADIUS, cfg.corners);
    const cssVars = this._colors(status.on, textColorCss, secondaryTextColorCss);
    const animate = shouldAnimate(cfg.animation);
    const { entity } = this._plan;
    const name = cfg.name ?? this._entity?.attributes?.friendly_name ?? entity;
    const icon = cfg.icon ?? this._entity?.attributes?.icon ?? DEFAULT_SCHEDULE_ICON;
    const surface = cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "";

    const size = this._compact.size;
    if (size) return this._renderCompact(size, { status, name, icon, cssVars, radius, surface, animate });

    const folded = this._fold.folded;
    const undo =
      !folded && this._draft.undoDepth && this._draft.open
        ? html`<button
            class="undo"
            aria-label=${this._t("schedule_undo")}
            title=${this._t("schedule_undo")}
            @click=${(e: Event) => {
              e.stopPropagation();
              this._back();
            }}
            @keydown=${(e: Event) => e.stopPropagation()}
          >
            <ha-icon icon="mdi:undo"></ha-icon>
          </button>`
        : undefined;
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner lay-${this._layout} ${glassCardClass(cfg.glass_background)} ${this._dead ? "dead" : ""} ${this._draft.drag ? "held" : ""} ${uses12Hour(this.hass) ? "h12" : ""} ${animate ? "" : "no-animations"} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
        >
          ${renderCardHeader({
            icon,
            name,
            subtitle: this._said && !folded ? this._t("schedule_saved") : folded ? status.line : foldLine(status.line, status.value),
            onClick: this._compact.opened ? this._closeCompact : () => openEntityDetail(this, entity),
            mark: folded ? foldMark(this, status.on ? "running" : "off", this._accent) : undefined,
            right: this._fold.right(folded && status.value ? foldReading(status.value) : undo, name),
          })}
          ${folded || this._plans.length < 2 ? nothing : this._renderPlans()}
          ${folded || !this._saved ? nothing : this._renderPlan()}
          ${folded ? nothing : this._renderLink()}
        </div>
      </ha-card>
    `;
  }

  private readonly _closeCompact = (): void => {
    this._flush();
    this._draft.openDays(undefined);
    this._compact.close();
  };

  private _colors(on: boolean, text: string, secondary: string): string {
    const accent = this._accent;
    const tone = (percent: number, color = TEXT): string => tintOn(this, color, undefined, percent);
    const fill = fillColor(this, accent);
    const low = tone(TINT.low);
    return buildCssVars({
      "m3p-text": text,
      "m3p-secondary-text": secondary,
      "m3p-icon-bg": on ? tone(TINT.container, accent) : low,
      "m3p-icon-color": on ? tintInk(this, accent, undefined, TINT.container, 3) : foregroundOn(secondary, low, 4.5, this),
      "t-row": tone(TINT.subtle),
      "t-open": low,
      "t-ctl": tone(TINT.container),
      "t-track": tone(TINT.medium),
      "t-line": tone(TINT.strong),
      fill,
      "fill-ink": inkOn(fill, this),
      accent: foregroundOn(accent, low, 4.5, this),
      strong: tone(TINT.strong, accent),
      "strong-ink": tintInk(this, accent, undefined, TINT.strong),
      quiet: foregroundOn(secondary, low, 4.5, this),
      warn: foregroundOn("var(--warning-color, #ffa600)", low, 4.5, this),
      outline: foregroundOn(SECONDARY, low, 3, this),
    });
  }

  private _planName(p: SchedulePlan): string {
    const only = p.control_entities?.length === 1 ? this.hass?.states[p.control_entities[0]]?.attributes?.friendly_name : undefined;
    return p.name || only || this.hass?.states[p.entity]?.attributes?.friendly_name || p.entity;
  }

  /** One button for each plan; a dot says that its time is running. */
  private _renderPlans(): TemplateResult {
    return html`<div class="plans swiper" role="tablist" aria-label=${this._t("schedule_plans")}>
      ${this._plans.map((p, i) => {
        const on = i === this._at;
        return html`<button
          class="plan-tab ${on ? "on" : ""} ${this.hass?.states[p.entity]?.state === "on" ? "runs" : ""}"
          role="tab"
          aria-selected=${on ? "true" : "false"}
          @click=${(e: Event) => {
            this._show(i);
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: shouldAnimate(this._config?.animation) ? "smooth" : "auto" });
          }}
        >
          ${this._planName(p)}
        </button>`;
      })}
    </div>`;
  }

  /** What the plan switches, and whether it really does. */
  private _renderLink(): TemplateResult | typeof nothing {
    const plan = this._plan;
    const ids = plan.control_entities ?? [];
    if (!ids.length) return nothing;
    const automation = planAutomationState(this.hass?.states, plan.entity);
    const names = ids.map((id) => this.hass?.states[id]?.attributes?.friendly_name ?? id);
    const text = this._t("schedule_controls", { names: names.length > 2 ? `${names[0]} +${names.length - 1}` : names.join(", ") });
    const trouble = !automation ? this._t("schedule_auto_missing") : automation.state === "off" ? this._t("schedule_auto_off") : "";
    const inner = html`<ha-icon icon=${trouble ? "mdi:link-variant-off" : "mdi:link-variant"}></ha-icon><span>${foldLine(trouble, text)}</span>`;
    return automation
      ? html`<button class="link m3-no-state ${trouble ? "trouble" : ""}" @click=${() => openEntityDetail(this, automation.entity_id)}>${inner}</button>`
      : html`<div class="link trouble">${inner}</div>`;
  }

  /** The value of the chosen time, if there is a number to change. */
  private _amount(): { key: string; label: string; text: string; v: number; range: ReturnType<typeof valueRange> } | undefined {
    const { sel, week } = this._draft;
    if (!sel) return undefined;
    const key = this._config?.value_key || DEFAULT_SCHEDULE_VALUE_KEY;
    const number = (raw: unknown): number | undefined => (raw !== null && raw !== "" && typeof raw !== "boolean" && Number.isFinite(Number(raw)) ? Number(raw) : undefined);
    const raw = sel.data?.[key];
    const heats = key === "temperature" && thermostatsOf(this._plan).length > 0;
    // Words stay as they are; without any number in the plan there is nothing to offer.
    if (raw !== undefined && number(raw) === undefined) return undefined;
    const like = week.flat().find((b) => number(b.data?.[key]) !== undefined)?.data?.[key];
    if (raw === undefined && !heats && like === undefined) return undefined;
    const v = number(raw) ?? (heats ? (this._plan.control_value ?? defaultInside(this.hass)) : Number(like));
    return {
      key,
      v,
      label: key === "temperature" ? this._t("schedule_temperature") : capital(key.replace(/_/g, " ")),
      text: raw === undefined && !heats ? "–" : this._value({ [key]: v }),
      range: valueRange(this.hass, this._plan, key, Number(this._config?.value_step) || undefined),
    };
  }

  private _nudgeValue(dir: number): void {
    const a = this._amount();
    this._typing = false;
    if (a && this._draft.setValue(a.key, stepValue(a.v, dir, a.range))) this._changed();
    else this._hold.stop();
  }

  private _renderAmount(): TemplateResult | typeof nothing {
    const a = this._amount();
    if (!a) return nothing;
    const button = (dir: 1 | -1): TemplateResult => {
      const h = this._hold.hold(() => this._nudgeValue(dir));
      return html`<button
        ?disabled=${stepValue(a.v, dir, a.range) === a.v}
        aria-label=${this._t(dir < 0 ? "schedule_value_less" : "schedule_value_more", { name: a.label })}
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
    return html`<div class="stepper amount" role="group" aria-label=${a.label}>
      ${button(-1)}
      <div class="seg" role="status"><small>${a.label}</small><b>${a.text}</b></div>
      ${button(1)}
    </div>`;
  }

  private _renderPlan(): TemplateResult {
    const { week, open } = this._draft;
    const empty = week.every((d) => !d.length);
    const edit = this._editable;
    const rows = this._layout === "grouped" ? groupDays(week, this._order, open) : this._order.map((d) => [d]);
    return html`
      ${this._layout === "ring"
        ? this._renderRing()
        : html`<div class="plan">
            ${this._layout === "week" ? this._renderAxis("top") : nothing}
            <ul class="rows">
              ${repeat(
                rows,
                (r) => r[0],
                (r, i) => this._renderRow(r, rows[i - 1], rows[i + 1]),
              )}
            </ul>
          </div>`}
      ${empty && edit && !open
        ? html`<button class="act wide" @click=${() => this._first()}><ha-icon icon="mdi:plus"></ha-icon>${this._t("schedule_first")}</button>`
        : nothing}
      ${this._config?.save === "confirm" && this._dirty
        ? html`<div class="acts">
            <button class="act" @click=${() => this._discard()}>${this._t("schedule_discard")}</button>
            <button
              class="act go"
              @click=${() => {
                this._flush(true);
                this._draft.clearUndo();
                this.requestUpdate();
              }}
            >
              ${this._t("schedule_save")}
            </button>
          </div>`
        : nothing}
    `;
  }

  private _renderAxis(cls = ""): TemplateResult {
    const twelve = uses12Hour(this.hass);
    return html`<div class="axis ${cls}" aria-hidden="true">
      ${[0, 6, 12, 18, 24].map((h) => html`<span style=${`left: ${(h / 24) * 100}%;`}>${twelve ? this._time((h % 24) * HOUR_S).replace(":00", "") : h}</span>`)}
    </div>`;
  }

  private _times(days: number[]): string[] {
    return groupTimes(this._draft.week, days).map((b) => this._span(b.f, b.t));
  }

  private _summary(days: number[], today: boolean): string {
    const all = this._times(days);
    if (!all.length) return this._t("schedule_off");
    const text = all.join(", ");
    const room = this._railW - this._days(days, true).length * 8.5 - (today ? 50 : 0);
    return all.length === 1 || !this._railW || text.length * 6.9 < room ? text : this._t("schedule_times", { n: String(all.length) });
  }

  private _hours(list: ScheduleBlock[]): string {
    const h = list.reduce((s, b) => s + b.t - b.f, 0) / HOUR_S;
    return h ? this._t("schedule_hours", { n: formatNumber(this._language, h, { maximumFractionDigits: 2 }) }) : this._t("schedule_off");
  }

  private _renderRow(days: number[], prev?: number[], next?: number[]): TemplateResult {
    const { week, open: openDays, selId, sel, ghost, drag, freshId, end } = this._draft;
    const d = days[0];
    const isOpen = (r?: number[]): boolean => !!r && !!openDays && r[0] === openDays[0];
    const open = isOpen(days);
    const edit = open && this._editable;
    const today = days.includes(this._now.day);
    const lane = this._layout === "week" && !open;
    const list = week[d];
    const pct = (s: number): string => `${((s / DAY_S) * 100).toFixed(3)}%`;
    // A lane is wider than an open rail: no padding of its own, but the day beside it.
    const px = (lane ? this._railW + 24 - SCHEDULE_LANE_LABEL : this._railW) / DAY_S;
    const spoken = groupTimes(week, days).map((b) => this._spoken(b.f, b.t)).join(", ") || this._t("schedule_off");
    const label = `${this._days(days, true)}${today ? `, ${this._t("schedule_today")}` : ""}: ${spoken}`;
    const yesterday = week[(d + 6) % 7];
    const joinsLeft = yesterday[yesterday.length - 1]?.t === DAY_S;
    const joinsRight = week[(d + 1) % 7][0]?.f === 0;
    const round = (solo: boolean): string => (open || solo ? "16px" : "4px");
    return html`<li
      class="day-row ${open ? "open" : ""} ${today ? "today" : ""} ${open && prev ? "gap-top" : ""} ${open && next ? "gap-bottom" : ""}"
      data-k=${d}
      style=${`--rt: ${round(!prev || isOpen(prev))}; --rb: ${round(!next || isOpen(next))};`}
    >
      <button class="head m3-no-state" aria-expanded=${open ? "true" : "false"} aria-label=${label} ?disabled=${this._dead} @click=${() => this._openRow(open ? undefined : days)}>
        <span class="days-name">${lane ? capital(this._day(d)) : this._days(days, true)}${today && !lane ? html`<small>${this._t("schedule_today")}</small>` : nothing}</span>
        ${lane ? nothing : html`<span class="times">${open ? this._hours(list) : this._summary(days, today)}</span>`}
        ${open ? html`<ha-icon icon="mdi:chevron-up"></ha-icon>` : nothing}
      </button>
      ${edit && this._layout === "grouped" ? this._renderDays() : nothing}
      <div
        class="rail ${edit ? "edit swiper" : ""}"
        @pointerdown=${edit ? this._down : nothing}
        @pointermove=${edit ? this._move : nothing}
        @pointerup=${edit ? this._up : nothing}
        @pointercancel=${edit ? this._cancel : nothing}
        @touchstart=${edit ? stopSwipe : nothing}
        @touchmove=${edit ? stopSwipe : nothing}
        @touchend=${edit ? stopSwipe : nothing}
        @mousedown=${edit ? stopSwipe : nothing}
        @mousemove=${edit ? stopSwipe : nothing}
        @mouseup=${edit ? stopSwipe : nothing}
      >
        <div class="time-line">
          ${[25, 50, 75].map((x) => html`<i class="tick" style=${`left: ${x}%;`}></i>`)}
          ${repeat(
            list,
            (b) => b.id,
            (b) => {
              const chosen = edit && b.id === selId;
              const value = this._value(b.data);
              const at = this._place(b, chosen);
              const width = open ? at.z - at.a - (chosen ? 12 : 0) : (b.t - b.f) * px;
              const cls = `block ${chosen ? "sel" : ""} ${b.id === freshId ? "fresh" : ""} ${!chosen && b.t === DAY_S && b.f > 0 && joinsRight ? "to-right" : ""} ${!chosen && b.f === 0 && b.t < DAY_S && joinsLeft ? "to-left" : ""}`;
              const style = edit
                ? `left: ${at.a + (chosen ? 6 : 0)}px; width: ${Math.max(3, width)}px;`
                : `left: ${pct(b.f)}; width: max(4px, ${pct(b.t - b.f)});`;
              const text = (open || lane) && value && width > value.length * 7 + 8 ? value : nothing;
              if (!edit) return html`<div class=${cls} style=${style}>${text}</div>`;
              return html`<div
                class=${cls}
                style=${style}
                role="button"
                tabindex="0"
                aria-pressed=${chosen ? "true" : "false"}
                aria-label=${foldLine(this._spoken(b.f, b.t), value)}
                @focus=${(e: Event) => {
                  if (!(e.target as Element).matches(":focus-visible") || this._draft.selId === b.id) return;
                  this._draft.selId = b.id;
                  this.requestUpdate();
                }}
                @click=${(e: MouseEvent) => {
                  // The rail answers the finger; this one is a screen reader's.
                  if (e.detail) return;
                  this._draft.selId = b.id;
                  this.requestUpdate();
                }}
                @keydown=${(e: KeyboardEvent) => this._key(e)}
              >
                ${text}
              </div>`;
            },
          )}
          ${edit && ghost
            ? html`<div class="ghost" style=${`left: ${clamp(((ghost.f + ghost.t) / 2) * px - 22, 0, Math.max(0, this._railW - 44))}px;`}><ha-icon icon="mdi:plus"></ha-icon></div>`
            : nothing}
          ${today ? html`<i class="now" style=${`left: ${pct(this._now.at)};`}></i>` : nothing}
          ${edit && sel
            ? (["f", "t"] as const).map(
                (q) => html`<div
                  class="handle ${q === end ? "current" : ""}"
                  style=${`left: ${this._place(sel, true)[q === "f" ? "a" : "z"]}px;`}
                  role="slider"
                  tabindex="0"
                  aria-label=${this._t(q === "f" ? "schedule_start" : "schedule_end")}
                  aria-valuemin="0"
                  aria-valuemax="1440"
                  aria-valuenow=${Math.round(sel[q] / 60)}
                  aria-valuetext=${this._time(sel[q])}
                  @keydown=${(e: KeyboardEvent) => this._key(e, q)}
                ></div>`,
              )
            : nothing}
        </div>
        ${edit && drag ? this._renderBubble() : nothing}
      </div>
      ${open
        ? html`<div class="under">
            ${this._renderAxis()} ${edit ? this._renderControls() : this._renderList(list)}
          </div>`
        : nothing}
    </li>`;
  }

  private _renderBubble(): TemplateResult {
    const { b, part } = this._draft.drag!;
    const text = part === "m" ? this._span(b.f, b.t) : this._time(b[part]);
    const { a, z } = this._place(b, true);
    const x = SCHEDULE_RAIL_INSET + (part === "f" ? a : part === "t" ? z : (a + z) / 2);
    const half = (text.length * 11 + 34) / 2;
    return html`<div class="bubble" style=${`left: ${clamp(x, half, this._railW + 2 * SCHEDULE_RAIL_INSET - half)}px;`}>${text}</div>`;
  }

  /** Which days the times apply to, or which ones they are copied to. */
  private _renderDays(): TemplateResult {
    const { open = [], week, list } = this._draft;
    const join = this._layout === "grouped";
    return html`<div class="days" role="group" aria-label=${this._t(join ? "schedule_applies" : "schedule_copy")}>
      ${this._order.map((d) => {
        const on = join ? open.includes(d) : daySig(week[d]) === daySig(list);
        const fixed = join ? open.length === 1 && open[0] === d : open[0] === d;
        return html`<button
          class="day ${on ? "on" : ""} ${d === this._now.day ? "today" : ""}"
          aria-pressed=${on ? "true" : "false"}
          aria-disabled=${fixed ? "true" : "false"}
          aria-label=${this._day(d, "long")}
          @click=${() => this._toggleDay(d)}
        >
          ${capital(this._day(d))}
        </button>`;
      })}
    </div>`;
  }

  private _renderControls(): TemplateResult {
    const { sel, end, list, step } = this._draft;
    const minutes = String(Math.round(step / 60));
    const free = gaps(list).length > 0;
    const amount = this._renderAmount();
    // What is no number is only shown.
    const value = sel && amount === nothing ? this._value(sel.data) : "";
    const endName = this._t(end === "f" ? "schedule_start" : "schedule_end");
    const [lo, hi] = sel ? this._draft.limits(end) : [0, 0];
    const stepper = (dir: 1 | -1): TemplateResult => {
      const h = this._hold.hold(() => this._nudge(dir));
      return html`<button
        ?disabled=${dir < 0 ? sel![end] <= lo : sel![end] >= hi}
        aria-label=${this._t(dir < 0 ? "schedule_earlier" : "schedule_later", { name: endName, n: minutes })}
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
    const segment = (q: ScheduleEnd): TemplateResult => {
      const name = this._t(q === "f" ? "schedule_start" : "schedule_end");
      const current = q === end;
      const time = this._time(sel![q]);
      if (current && this._typing)
        return html`<div class="seg current">
          <small>${name}</small>
          <input
            type="time"
            aria-label=${name}
            .value=${formatTime(Math.floor(sel![q] / 3600) % 24, Math.floor((sel![q] % 3600) / 60), false)}
            @keydown=${(e: KeyboardEvent) => {
              e.stopPropagation();
              if (e.key === "Enter") (e.target as HTMLElement).blur();
              if (e.key === "Escape") this._typing = false;
            }}
            @blur=${(e: Event) => this._typed((e.target as HTMLInputElement).value)}
          />
        </div>`;
      return html`<button
        class="seg ${current ? "current" : ""}"
        aria-pressed=${current ? "true" : "false"}
        aria-label=${foldLine(`${name} ${time}`, current ? this._t("schedule_type") : "")}
        @click=${() => {
          if (current) return void this._type();
          this._draft.end = q;
          this._typing = false;
          this.requestUpdate();
        }}
      >
        <small>${name}</small><b>${time}${current ? html`<ha-icon icon="mdi:pencil-outline"></ha-icon>` : nothing}</b>
      </button>`;
    };
    return html`<div class="controls ${sel ? "" : "bare"} ${amount === nothing ? "" : "has-amount"}">
      ${this._layout !== "grouped" && this._copying ? this._renderDays() : nothing}
      ${sel
        ? html`<div class="stepper" role="group" aria-label=${this._t("schedule_change")}>${stepper(-1)}${segment("f")}${segment("t")}${stepper(1)}</div>`
        : nothing}
      ${amount}
      <div class="acts">
        ${sel
          ? html`<button class="act icon" aria-label=${this._t("schedule_delete")} title=${this._t("schedule_delete")} @click=${() => this._remove()}>
              <ha-icon icon="mdi:delete-outline"></ha-icon>
            </button>`
          : nothing}
        ${this._layout !== "grouped"
          ? html`<button
              class="act icon ${this._copying ? "on" : ""}"
              aria-expanded=${this._copying ? "true" : "false"}
              aria-label=${this._t("schedule_copy")}
              title=${this._t("schedule_copy")}
              @click=${() => void this._ease(() => (this._copying = !this._copying))}
            >
              <ha-icon icon="mdi:content-copy"></ha-icon>
            </button>`
          : nothing}
        <button class="act" ?disabled=${!free} @click=${() => this._add()}>
          ${free ? html`<ha-icon icon="mdi:plus"></ha-icon><span>${this._t("schedule_add")}</span>` : html`<span>${this._t("schedule_full")}</span>`}
        </button>
        ${value && this._layout !== "ring"
          ? html`<span class="value"
              >${(this._config?.value_key || DEFAULT_SCHEDULE_VALUE_KEY) === "temperature" ? html`<ha-icon icon="mdi:thermometer"></ha-icon>` : nothing}${value}</span
            >`
          : nothing}
      </div>
      <div class="aloud" role="status">${sel ? this._spoken(sel.f, sel.t) : ""}</div>
    </div>`;
  }

  private _renderList(list: ScheduleBlock[]): TemplateResult {
    const reason = this._reason;
    return html`<ul class="list">
        ${list.length ? list.map((b) => html`<li>${this._span(b.f, b.t)}<span>${this._value(b.data)}</span></li>`) : html`<li>${this._t("schedule_off")}</li>`}
      </ul>
      ${reason ? html`<p class="note">${reason}</p>` : nothing}`;
  }

  // ---- One day as a ring ----------------------------------------------------

  private _ringTurn(e: { clientX: number; clientY: number }): { at: number; far: number } {
    const r = this.renderRoot.querySelector(".ring")!.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2;
    const y = e.clientY - r.top - r.height / 2;
    return { at: turnOf(x, y), far: (Math.hypot(x, y) / r.width) * SCHEDULE_RING };
  }

  private _renderRing(): TemplateResult | typeof nothing {
    const { open, week, list, sel, end, ghost, drag } = this._draft;
    if (!open) return nothing;
    const d = open[0];
    const edit = this._editable;
    const M = SCHEDULE_RING_MID;
    const P = (s: number, r: number): string => ringPoint(s, r).map((v) => v.toFixed(1)).join(" ");
    // A short block's handles are drawn apart, and its grips further still.
    const g = sel && edit ? this._ringGrips(sel) : undefined;
    const today = d === this._now.day;
    return html`<div class="minis" role="tablist" aria-label=${this._t("schedule_day")}>
        ${this._order.map(
          (x) => html`<button
            class="mini ${x === d ? "on" : ""} ${x === this._now.day ? "today" : ""}"
            role="tab"
            aria-selected=${x === d ? "true" : "false"}
            aria-label=${`${this._day(x, "long")}: ${this._times([x]).join(", ") || this._t("schedule_off")}`}
            ?disabled=${this._dead}
            @click=${() => {
              if (x !== d) this._openRow([x]);
            }}
          >
            <svg viewBox="0 0 34 34" aria-hidden="true">
              <circle class="mini-track" cx="17" cy="17" r="13"></circle>
              ${week[x].map((b) => svg`<path class="mini-arc" d=${miniArc(b.f, b.t)}></path>`)}
            </svg>
            ${capital(this._day(x))}
          </button>`,
        )}
      </div>
      <div class="ring">
        <svg
          viewBox="0 0 ${SCHEDULE_RING} ${SCHEDULE_RING}"
          aria-hidden="true"
          @click=${(e: MouseEvent) => {
            const { at, far } = this._ringTurn(e);
            if (!edit || far < M - SCHEDULE_RING_BAND * 0.75) return;
            const slop = SCHEDULE_HIT_SLOP * 60;
            const b = list.find((q) => at >= q.f && at <= q.t) ?? list.find((q) => at >= q.f - slop && at <= q.t + slop);
            this._tap(b && { b, part: "m" }, at);
          }}
        >
          <circle class="ring-hit" cx=${SCHEDULE_RING / 2} cy=${SCHEDULE_RING / 2} r=${M}></circle>
          <circle class="ring-track" cx=${SCHEDULE_RING / 2} cy=${SCHEDULE_RING / 2} r=${M}></circle>
          ${[0, 6, 12, 18].map((h) => {
            const [x, y] = ringPoint(h * HOUR_S, M - 31);
            return svg`<text class="ring-hour" x=${x} y=${y}>${h}</text>`;
          })}
          ${list.map((b) => {
            const [x, y] = ringPoint((b.f + b.t) / 2, M);
            const value = this._value(b.data).replace(/ (°)[CF]$/, "$1");
            return svg`<path class="ring-block" d=${ringSector(b.f, b.t)}></path>${
              value && (b.t - b.f) * RING_PX > value.length * 8 + 30 ? svg`<text class="ring-value" x=${x} y=${y}>${value}</text>` : nothing
            }`;
          })}
          ${ghost ? svg`<path class="ring-ghost" d=${`M${P(ghost.f, M)}A${M} ${M} 0 0 1 ${P(ghost.t, M)}`}></path>` : nothing}
          ${today
            ? svg`<path class="ring-now-cut" d=${`M${P(this._now.at, M - 20)}L${P(this._now.at, M + 20)}`}></path><path class="ring-now" d=${`M${P(this._now.at, M - 20)}L${P(this._now.at, M + 20)}`}></path>`
            : nothing}
          ${g
            ? (["f", "t"] as const).map((q) => svg`<path class="ring-handle ${q === end ? "current" : ""}" d=${`M${P(g[q], M - (q === end ? 26 : 22))}L${P(g[q], M + (q === end ? 26 : 22))}`}></path>`)
            : nothing}
        </svg>
        ${g ? [this._renderGrip("m", g.mid), this._renderGrip("f", g.gripF), this._renderGrip("t", g.gripT)] : nothing}
        <div class="middle">
          <span>${capital(this._day(d, "long"))}</span>
          <b>${sel && edit ? (drag && drag.part !== "m" ? this._time(sel[drag.part]) : this._span(sel.f, sel.t)) : this._hours(list)}</b>
          ${sel && edit && this._value(sel.data) ? html`<span>${this._value(sel.data)}</span>` : nothing}
        </div>
      </div>
      ${edit ? this._renderControls() : html`<div class="under">${this._renderList(list)}</div>`}
`;
  }

  private _ringGrips(b: ScheduleBlock): { f: number; t: number; gripF: number; gripT: number; mid: number } {
    const length = (b.t - b.f) * RING_PX;
    const mid = (b.f + b.t) / 2;
    const half = Math.max(length, 14) / 2 / RING_PX;
    const far = Math.max(length / 2, SCHEDULE_RING_GRIP) / RING_PX;
    return { f: mid - half, t: mid + half, gripF: mid - far, gripT: mid + far, mid };
  }

  private _gripDown(e: PointerEvent, part: ScheduleEnd | "m"): void {
    if (e.button > 0) return;
    capturePointer(e.currentTarget as Element, e);
    this._turn = { at: this._ringTurn(e).at, sum: 0, part };
  }

  private readonly _gripMove = (e: PointerEvent): void => {
    const turn = this._turn;
    if (!turn) return;
    const now = this._ringTurn(e).at;
    // The short way round, also across midnight.
    let by = now - turn.at;
    if (by > DAY_S / 2) by -= DAY_S;
    if (by < -DAY_S / 2) by += DAY_S;
    turn.sum += by;
    turn.at = now;
    if (!this._draft.drag) {
      if (Math.abs(turn.sum) * RING_PX < TAP_SLOP || !this._draft.sel) return;
      this._start({ b: this._draft.sel, part: turn.part });
    }
    this._dragBy(turn.sum);
  };

  private readonly _gripUp = (): void => {
    const turn = this._turn;
    this._turn = undefined;
    if (this._draft.drag) this._drop();
    else if (turn && turn.part !== "m") {
      this._draft.end = turn.part;
      this.requestUpdate();
    }
  };

  private _renderGrip(part: ScheduleEnd | "m", at: number): TemplateResult {
    const sel = this._draft.sel!;
    const [x, y] = ringPoint(at, SCHEDULE_RING_MID);
    const slider = part !== "m";
    return html`<div
      class="grip swiper ${slider ? "" : "mid"}"
      style=${`left: ${x}px; top: ${y}px;`}
      role=${slider ? "slider" : "button"}
      tabindex="0"
      aria-label=${part === "f" ? this._t("schedule_start") : part === "t" ? this._t("schedule_end") : this._t("schedule_move", { t: this._spoken(sel.f, sel.t) })}
      aria-valuemin=${slider ? 0 : nothing}
      aria-valuemax=${slider ? 1440 : nothing}
      aria-valuenow=${slider ? Math.round(sel[part] / 60) : nothing}
      aria-valuetext=${slider ? this._time(sel[part]) : nothing}
      @keydown=${(e: KeyboardEvent) => this._key(e, slider ? part : undefined)}
      @pointerdown=${(e: PointerEvent) => this._gripDown(e, part)}
      @pointermove=${this._gripMove}
      @pointerup=${this._gripUp}
      @pointercancel=${this._cancel}
      @touchstart=${stopSwipe}
      @touchmove=${stopSwipe}
      @touchend=${stopSwipe}
      @mousedown=${stopSwipe}
      @mousemove=${stopSwipe}
      @mouseup=${stopSwipe}
    ></div>`;
  }

  // ---- Compact --------------------------------------------------------------

  private _renderCompact(
    size: Exclude<CardSize, "full">,
    c: { status: ReturnType<M3ScheduleCard["_status"]>; name: string; icon: string; cssVars: string; radius: string; surface: string; animate: boolean },
  ): TemplateResult {
    const { on, line, short, value, none } = c.status;
    const word = this._dead ? line : this._t(none ? "schedule_none_short" : on ? "schedule_on" : "schedule_off");
    return renderCompactCard({
      size,
      icon: c.icon,
      name: c.name,
      sub: size === "row" ? line : c.name,
      big: { value: size === "tile" && on && value ? value : word },
      short,
      trailing: size === "row" && value ? foldReading(value) : nothing,
      onTap: this._compact.open,
      expands: true,
      hostClass: this._dead ? "off" : "",
      cssVars:
        `${c.cssVars} --m3c-icon-bg: var(--m3p-icon-bg); --m3c-icon-ink: var(--m3p-icon-color); ` +
        `--m3c-value: ${on ? foregroundColor(this, this._accent) : "var(--quiet)"}; --m3c-text: var(--m3p-text); ` +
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
      .block:focus-visible,
      .handle:focus-visible,
      .grip:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .no-animations *,
      .no-animations *::before {
        transition: none !important;
        animation: none !important;
      }
      .dead .plan,
      .dead .minis,
      .dead .ring,
      .dead .under {
        opacity: ${UNAVAILABLE_OPACITY};
        pointer-events: none;
      }

      .undo {
        position: relative;
        flex: none;
        width: 44px;
        height: 44px;
        border-radius: 22px;
        display: grid;
        place-items: center;
        background: var(--t-row);
        --mdc-icon-size: 20px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .undo:active {
        border-radius: 12px;
      }
      .undo::after {
        content: "";
        position: absolute;
        inset: -2px;
      }

      /* ---- the rows ---- */
      .plan {
        display: flex;
        flex-direction: column;
        gap: 8px;
        container-type: inline-size;
      }
      .rows,
      .list {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .rows {
        display: flex;
        flex-direction: column;
        gap: ${SCHEDULE_ROW_GAP}px;
      }
      .day-row {
        position: relative;
        box-sizing: border-box;
        padding: 10px 12px;
        background: var(--t-row);
        border-radius: var(--rt) var(--rt) var(--rb) var(--rb);
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .day-row.open {
        --t-track: var(--t-ctl);
        background: var(--t-open);
      }
      .day-row.gap-top {
        margin-top: 5px;
      }
      .day-row.gap-bottom {
        margin-bottom: 5px;
      }
      .head {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        height: 20px;
        text-align: start;
        --mdc-icon-size: 20px;
      }
      /* The whole row opens it. */
      .day-row:not(.open) .head::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: var(--rt) var(--rt) var(--rb) var(--rb);
        z-index: 3;
      }
      .day-row:not(.open) .head:active::after {
        background: color-mix(in srgb, currentColor 6%, transparent);
      }
      .day-row:not(.open) .head:focus-visible {
        outline: none;
      }
      .day-row:not(.open) .head:focus-visible::after {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
        border-radius: 12px;
      }
      .open .head {
        position: relative;
        height: 40px;
        margin: -6px 0 2px;
      }
      .open .head::after {
        content: "";
        position: absolute;
        inset: -4px 0;
      }
      .head ha-icon {
        color: var(--quiet);
      }
      .days-name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
      }
      .days-name small {
        margin-inline-start: 6px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--accent);
      }
      .times {
        flex: 1;
        min-width: 0;
        text-align: end;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--quiet);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* ---- the rail ---- */
      .rail {
        position: relative;
        height: 16px;
        margin-top: 8px;
        border-radius: 8px;
        background: var(--t-track);
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .open .rail {
        height: ${SCHEDULE_RAIL_HEIGHT}px;
        border-radius: 16px;
      }
      .rail.edit {
        touch-action: ${unsafeCSS(SLIDER_TOUCH_ACTION)};
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
      }
      /* The finger holds the rail itself: a block that is drawn anew under it
         would let go of it. */
      .time-line {
        position: absolute;
        inset: 0 ${SCHEDULE_RAIL_INSET}px;
        pointer-events: none;
      }
      .tick {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 1px;
        background: var(--t-line);
      }
      .block {
        position: absolute;
        top: 0;
        bottom: 0;
        display: grid;
        place-items: center;
        overflow: hidden;
        border-radius: 8px;
        background: var(--fill);
        color: var(--fill-ink);
        box-shadow: 0 0 0 1.5px var(--t-row);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        transition: ${unsafeCSS(springTransition(["left", "width", "border-radius", "top", "bottom"], "fast-spatial"))};
      }
      .open .block {
        top: 6px;
        bottom: 6px;
        border-radius: 12px;
      }
      .open .block.sel {
        top: 0;
        bottom: 0;
        border-radius: 8px;
        box-shadow: none;
      }
      .block.to-right {
        border-top-right-radius: 0;
        border-bottom-right-radius: 0;
      }
      .block.to-left {
        border-top-left-radius: 0;
        border-bottom-left-radius: 0;
      }
      .block.fresh {
        animation: pop var(--m3-spring-default-spatial-ms) var(--m3-spring-default-spatial);
      }
      @keyframes pop {
        from {
          transform: scaleX(0.3);
          opacity: 0;
        }
      }
      .handle {
        position: absolute;
        top: -4px;
        bottom: -4px;
        width: 4px;
        margin-left: -2px;
        border-radius: 2px;
        background: var(--accent);
        transition: ${unsafeCSS(springTransition(["left", "width", "margin", "top", "bottom"], "fast-spatial"))};
      }
      .handle.current {
        top: -8px;
        bottom: -8px;
      }
      .held .handle.current {
        width: 2px;
        margin-left: -1px;
      }
      .ghost {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 44px;
        box-sizing: border-box;
        display: grid;
        place-items: center;
        border: 2px dashed var(--accent);
        border-radius: 12px;
        color: var(--accent);
        --mdc-icon-size: 20px;
        animation: pop var(--m3-spring-fast-spatial-ms) var(--m3-spring-fast-spatial);
      }
      .now {
        position: absolute;
        top: -4px;
        bottom: -2px;
        width: 2px;
        margin-left: -1px;
        border-radius: 2px;
        background: var(--m3p-text);
        box-shadow: 0 0 0 2px var(--t-row);
      }
      .now::before {
        content: "";
        position: absolute;
        left: -3px;
        top: -3px;
        width: 8px;
        height: 8px;
        border-radius: 4px;
        background: inherit;
      }
      .open .now {
        top: -6px;
        bottom: 0;
      }
      .bubble {
        position: absolute;
        bottom: calc(100% + 14px);
        transform: translateX(-50%);
        height: ${SCHEDULE_BUBBLE_HEIGHT}px;
        padding: 0 16px;
        border-radius: ${SCHEDULE_BUBBLE_HEIGHT / 2}px;
        display: grid;
        place-items: center;
        background: var(--primary-text-color);
        color: var(--card-background-color);
        font-size: calc(20px * var(--m3-font-scale, 1));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        z-index: 5;
        pointer-events: none;
        animation: rise var(--m3-spring-fast-spatial-ms) var(--m3-spring-fast-spatial);
      }
      @keyframes rise {
        from {
          transform: translateX(-50%) translateY(16px) scale(0.6);
          opacity: 0;
        }
      }
      .axis {
        position: relative;
        height: 14px;
        margin: 8px ${SCHEDULE_RAIL_INSET}px 0;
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
      .axis span:first-child {
        transform: none;
      }
      .axis span:last-child {
        transform: translateX(-100%);
      }

      /* ---- under the rail ---- */
      .under,
      .day-row > .days {
        animation: appear var(--m3-spring-default-effects-ms) var(--m3-spring-default-effects);
      }
      @keyframes appear {
        from {
          opacity: 0;
        }
      }
      .days {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 3px;
        margin-bottom: 12px;
      }
      .day {
        position: relative;
        min-width: 0;
        height: ${SCHEDULE_DAY_HEIGHT}px;
        border-radius: 8px;
        background: var(--t-ctl);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .day.on {
        border-radius: ${SCHEDULE_DAY_HEIGHT / 2}px;
        background: var(--strong);
        color: var(--strong-ink);
      }
      .day:active,
      .day.on:active {
        border-radius: 12px;
      }
      .day::after {
        content: "";
        position: absolute;
        inset: -4px -1.5px;
      }
      .day[aria-disabled="true"] {
        cursor: default;
      }
      .day.today::before {
        content: "";
        position: absolute;
        left: calc(50% - 2px);
        bottom: 5px;
        width: 4px;
        height: 4px;
        border-radius: 2px;
        background: currentColor;
      }
      .controls {
        position: relative;
        display: grid;
        gap: 8px;
        margin-top: 12px;
      }
      .controls .days {
        margin: 0;
      }
      .stepper {
        display: grid;
        grid-template-columns: ${SCHEDULE_BUTTON_HEIGHT}px minmax(0, 1fr) minmax(0, 1fr) ${SCHEDULE_BUTTON_HEIGHT}px;
        gap: ${SCHEDULE_LANE_GAP}px;
        height: ${SCHEDULE_BUTTON_HEIGHT}px;
      }
      .stepper > * {
        min-width: 0;
        display: grid;
        place-items: center;
        align-content: center;
        border-radius: 8px;
        background: var(--t-ctl);
        --mdc-icon-size: 20px;
        touch-action: manipulation;
        user-select: none;
        -webkit-user-select: none;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .stepper > :first-child {
        border-radius: ${SCHEDULE_BUTTON_HEIGHT / 2}px 8px 8px ${SCHEDULE_BUTTON_HEIGHT / 2}px;
      }
      .stepper > :last-child {
        border-radius: 8px ${SCHEDULE_BUTTON_HEIGHT / 2}px ${SCHEDULE_BUTTON_HEIGHT / 2}px 8px;
      }
      .stepper.amount {
        grid-template-columns: ${SCHEDULE_BUTTON_HEIGHT}px minmax(0, 1fr) ${SCHEDULE_BUTTON_HEIGHT}px;
      }
      .stepper > button:active {
        border-radius: 12px;
      }
      .stepper > button:disabled,
      .act:disabled {
        opacity: ${UNAVAILABLE_OPACITY};
      }
      .seg.current {
        background: var(--strong);
        color: var(--strong-ink);
      }
      .seg small {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
        font-weight: 500;
      }
      .seg b {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: calc(17px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        --mdc-icon-size: 13px;
      }
      .h12 .seg b {
        font-size: calc(15px * var(--m3-font-scale, 1));
      }
      .seg input {
        box-sizing: border-box;
        width: 100%;
        height: 22px;
        padding: 0;
        border: 0;
        outline: 0;
        background: none;
        color: inherit;
        font: inherit;
        font-size: calc(17px * var(--m3-font-scale, 1));
        font-weight: 700;
        text-align: center;
      }
      .seg input::-webkit-calendar-picker-indicator {
        display: none;
      }
      .acts {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .act {
        flex: 1;
        min-width: 0;
        height: ${SCHEDULE_BUTTON_HEIGHT}px;
        padding: 0 12px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        border-radius: ${SCHEDULE_BUTTON_HEIGHT / 2}px;
        background: var(--t-ctl);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 20px;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .act span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .act:active {
        border-radius: 12px;
      }
      .act.icon {
        flex: 0 0 ${SCHEDULE_BUTTON_HEIGHT}px;
        padding: 0;
      }
      .act.wide {
        flex: none;
      }
      .act.on {
        background: var(--strong);
        color: var(--strong-ink);
      }
      .act.go {
        background: var(--fill);
        color: var(--fill-ink);
      }
      .value {
        flex: none;
        height: 36px;
        box-sizing: border-box;
        padding: 0 12px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 1px solid var(--outline);
        border-radius: 18px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 16px;
      }
      .aloud {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      .list {
        margin-top: 10px;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(24px * max(1, var(--m3-font-scale, 1)));
        font-variant-numeric: tabular-nums;
      }
      .list span {
        margin-inline-start: 8px;
        color: var(--quiet);
      }
      .note {
        margin: 10px 0 0;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: 1.4;
        color: var(--quiet);
      }
      @container (min-width: 476px) {
        .open .controls:not(.bare) {
          grid-template-columns: 1fr 1fr;
        }
        .open .controls .days,
        .open .controls.has-amount .acts {
          grid-column: 1 / -1;
        }
      }
      @container (max-width: 286px) {
        .seg.current b ha-icon {
          display: none;
        }
        .h12 .seg b {
          font-size: calc(14px * var(--m3-font-scale, 1));
        }
      }

      /* ---- several plans, and what they switch ---- */
      .plans {
        display: flex;
        gap: 3px;
        overflow-x: auto;
        scrollbar-width: none;
        border-radius: ${SCHEDULE_DAY_HEIGHT / 2}px;
      }
      .plans::-webkit-scrollbar {
        display: none;
      }
      .plan-tab {
        flex: 1 0 auto;
        height: ${SCHEDULE_DAY_HEIGHT}px;
        padding: 0 16px;
        border-radius: 8px;
        background: var(--t-ctl);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .plan-tab.on {
        border-radius: ${SCHEDULE_DAY_HEIGHT / 2}px;
        background: var(--strong);
        color: var(--strong-ink);
      }
      .plan-tab:active {
        border-radius: 12px;
      }
      .plan-tab.runs::before {
        content: "";
        display: inline-block;
        width: 6px;
        height: 6px;
        margin-inline-end: 7px;
        border-radius: 3px;
        vertical-align: 1px;
        background: var(--accent);
      }
      .plan-tab.on.runs::before {
        background: currentColor;
      }
      .link {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        padding: 0 4px;
        text-align: start;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
        --mdc-icon-size: 16px;
      }
      .link::after {
        content: "";
        position: absolute;
        inset: -8px 0;
      }
      .link span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .link.trouble {
        color: var(--warn);
      }

      /* ---- seven lanes ---- */
      .lay-week .rows {
        gap: ${SCHEDULE_LANE_GAP}px;
      }
      .lay-week .day-row:not(.open) {
        padding: 0;
        background: none;
      }
      .lay-week .day-row:not(.open) .head {
        position: absolute;
        inset: 0 auto 0 0;
        width: ${SCHEDULE_LANE_LABEL}px;
        height: ${SCHEDULE_LANE_HEIGHT}px;
      }
      .lay-week .day-row:not(.open) .head::after {
        inset: -2px auto -2px 0;
        width: 100cqw;
      }
      .lay-week .day-row:not(.open) .days-name {
        font-size: calc(13px * var(--m3-font-scale, 1));
      }
      .lay-week .day-row.today:not(.open) .days-name {
        color: var(--accent);
        font-weight: 700;
      }
      .lay-week .day-row:not(.open) .rail {
        height: ${SCHEDULE_LANE_HEIGHT}px;
        margin: 0 0 0 ${SCHEDULE_LANE_LABEL}px;
        border-radius: var(--rt) var(--rt) var(--rb) var(--rb);
      }
      .lay-week .day-row:not(.open) .block {
        top: 4px;
        bottom: 4px;
      }
      .lay-week .day-row.open {
        --t-track: var(--t-ctl);
        margin: 4px 0;
      }
      .axis.top {
        margin: 0 ${SCHEDULE_RAIL_INSET}px -4px ${SCHEDULE_LANE_LABEL + SCHEDULE_RAIL_INSET}px;
      }

      /* ---- the ring ---- */
      .minis {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
      }
      .mini {
        min-width: 0;
        height: 64px;
        display: grid;
        justify-items: center;
        align-content: center;
        gap: 4px;
        border-radius: 16px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--quiet);
        transition: ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .mini.on {
        background: var(--t-open);
        color: var(--m3p-text);
      }
      .mini.today:not(.on) {
        color: var(--accent);
      }
      .mini svg {
        width: 34px;
        height: 34px;
      }
      .mini-track,
      .mini-arc {
        fill: none;
        stroke: var(--t-track);
        stroke-width: 7;
      }
      .mini.on .mini-track {
        stroke: var(--t-line);
      }
      .mini .mini-arc {
        stroke: var(--fill);
      }
      .ring {
        position: relative;
        width: ${SCHEDULE_RING}px;
        height: ${SCHEDULE_RING}px;
        align-self: center;
      }
      .ring svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        overflow: visible;
      }
      .ring-track {
        fill: none;
        stroke: var(--t-track);
        stroke-width: ${SCHEDULE_RING_BAND};
        pointer-events: none;
      }
      .ring-hit {
        fill: none;
        stroke: transparent;
        stroke-width: 48;
        pointer-events: stroke;
        cursor: pointer;
      }
      .ring-block {
        fill: var(--fill);
        stroke: var(--fill);
        stroke-width: 10;
        stroke-linejoin: round;
        cursor: pointer;
      }
      .ring-handle {
        stroke: var(--accent);
        stroke-width: 4;
        stroke-linecap: round;
      }
      .ring-handle.current {
        stroke-width: 5;
      }
      .ring-now,
      .ring-now-cut {
        stroke: var(--m3p-text);
        stroke-width: 3;
        stroke-linecap: round;
      }
      .ring-now-cut {
        stroke: var(--t-row);
        stroke-width: 7;
      }
      .ring-hour,
      .ring-value {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        fill: var(--quiet);
        text-anchor: middle;
        dominant-baseline: central;
        pointer-events: none;
      }
      .ring-value {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        fill: var(--fill-ink);
      }
      .ring-ghost {
        fill: none;
        stroke: var(--accent);
        stroke-width: 30;
        stroke-dasharray: 4 4;
        pointer-events: none;
      }
      .grip {
        position: absolute;
        width: ${SCHEDULE_RING_GRIP}px;
        height: ${SCHEDULE_RING_GRIP}px;
        margin: -${SCHEDULE_RING_GRIP / 2}px;
        border-radius: 50%;
        touch-action: none;
        cursor: grab;
      }
      .middle {
        position: absolute;
        inset: 64px;
        display: grid;
        place-content: center;
        justify-items: center;
        gap: 2px;
        text-align: center;
        pointer-events: none;
      }
      .middle b {
        font-size: calc(22px * (1 + var(--m3-font-scale, 1)) / 2);
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .h12 .middle b {
        font-size: calc(16px * var(--m3-font-scale, 1));
      }
      .middle span {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--quiet);
      }
      .card-inner > .controls {
        margin-top: 0;
      }
    `,
    compactCardStyles,
    css`
      ha-card.off .card-inner.compact {
        opacity: ${UNAVAILABLE_OPACITY};
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-schedule-card": M3ScheduleCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-schedule-card",
  name: "M3 Schedule Card",
  description:
    "A schedule helper for the week: alike days in one row, times dragged, stepped or typed, saved by itself with an undo — or as seven lanes, or a 24-hour ring.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
