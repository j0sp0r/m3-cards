import { LitElement, html, css, nothing, svg, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type { HassEntity, HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3PetCardConfig, PetDeviceConfig } from "./types";
import { CARD_VERSION, DEFAULT_PET_RADIUS, PET_COLORS, PET_ERROR_COLOR, PET_SNACKBAR_MS, PET_WARN_COLOR, resolveCornerRadius } from "./const";
import { RADIUS, TINT } from "./shared/tokens";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintOn } from "./shared/color-config";
import { glassCardStyles, glassCardClass, glassBackground } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { petNames } from "./shared/pet-names";
import { VisibleTicker } from "./shared/visible-ticker";
import { runHaAction, navigateTo } from "./shared/actions";
import { showSnackbar } from "./shared/snackbar";
import { confirmDialogStyles, renderConfirmDialog, type ConfirmRequest } from "./shared/confirm-dialog";
import { syncDialogOpenState } from "./shared/popup-card";
import { formatTime, uses12Hour } from "./shared/ha-time";
import { TapHold } from "./shared/tap-hold";
import {
  PET_ICON,
  dayBase,
  feedingCount,
  gridLayout,
  intervalState,
  keptTimes,
  parseDoneState,
  parseHm,
  petEntities,
  petMood,
  petType,
  resolveTasks,
  ringState,
  slotEntity,
  slotStates,
  type IntervalState,
  type Mood,
  type PetText,
  type ResolvedSlot,
  type ResolvedTask,
  type RingState,
  type SlotState,
} from "./shared/pet-tasks";
import { afterFeeding, afterRefill, defaultRefill, formatAmount, reachDays, readNumber } from "./shared/pet-food";
import { localize, localizeConfigError, type TranslationKey, localizeCount } from "./localize";
import { SHAPE_PRESETS } from "./shared/shapes";
import { CardFold } from "./shared/card-fold";
import { foldArrowStyles } from "./shared/fold-arrow";
import { openDropdownMenu } from "./shared/dropdown-menu";
import { prettifyState } from "./shared/appliance";
import {
  defaultTickTask,
  deviceEntities,
  planDevice,
  shortName,
  type PetDeviceAction,
  type PetDevicePlan,
  type RegistryEntry,
} from "./shared/pet-devices";
import { errorNotice } from "./shared/error-text";

// Looking after a pet: today's feedings, the daily chores (litter, water, a
// walk), the occasional ones (a deep clean every six weeks) and, if wanted,
// how long the food lasts. Every task reads "when was this last done" from a
// helper — an input_datetime set to now when it is ticked off here, by an NFC
// tag or from a notification — so the card holds no state of its own and two
// cards for two animals never interfere.
//
// Everything is set in the card's editor, as on the other cards. The
// notifications live in the automation they configure (see pet/pet-panel.ts).

console.info(
  `%c M3-PET-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #b69df8; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #b69df8; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const DEVICE_ICON: Record<string, string> = {
  feeder: "mdi:bowl-mix-outline",
  litter_box: "mdi:toilet",
  fountain: "mdi:fountain",
  other: "mdi:devices",
};

// The ring is Material 3 Expressive's circular progress indicator, not a
// closed hairline: a wavy active arc, a flat track, and a gap between the two.
const RING_SIZE = 44;
const RING_STROKE = 4;
const RING_AMP = 1.3;
const RING_WAVES = 9;
const RING_R = (RING_SIZE - RING_STROKE) / 2 - RING_AMP;
/** The gap at each end between the active arc and the track, in radians. */
const RING_GAP = (3 + RING_STROKE) / RING_R;

/** A wavy arc from angle a0 to a1 (radians, 0 = 12 o'clock, clockwise). */
function wavyArc(a0: number, a1: number): string {
  const c = RING_SIZE / 2;
  const steps = Math.max(8, Math.ceil(((a1 - a0) / (2 * Math.PI)) * 120));
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const r = RING_R + RING_AMP * Math.sin(RING_WAVES * a);
    const x = c + r * Math.sin(a);
    const y = c - r * Math.cos(a);
    d += `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return d;
}

/** A flat arc from a0 to a1, for the track. */
function flatArc(a0: number, a1: number): string {
  const c = RING_SIZE / 2;
  const pt = (a: number) => `${(c + RING_R * Math.sin(a)).toFixed(2)} ${(c - RING_R * Math.cos(a)).toFixed(2)}`;
  if (a1 - a0 >= 2 * Math.PI - 1e-3) return `M${pt(0)}A${RING_R} ${RING_R} 0 1 1 ${pt(Math.PI)}A${RING_R} ${RING_R} 0 1 1 ${pt(0)}`;
  return `M${pt(a0)}A${RING_R} ${RING_R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)}`;
}

/** The two paths of the indicator for a share left, 0…1. */
function ringPaths(rest: number): { active?: string; track?: string } {
  const full = 2 * Math.PI;
  if (rest >= 0.995) return { active: wavyArc(0, full) + "Z" };
  if (rest <= 0.005) return { track: flatArc(0, full) };
  const sweep = Math.max(rest * full, 0.12);
  const trackFrom = sweep + RING_GAP;
  const trackTo = full - RING_GAP;
  return { active: wavyArc(0, sweep), track: trackTo > trackFrom ? flatArc(trackFrom, trackTo) : undefined };
}

/**
 * The cookie from Material 3 Expressive's shape set, as a clip-path polygon in
 * percent, so it fits a well of any size: what a done feeding turns into.
 */
const COOKIE_CLIP = (() => {
  const { lobes, amp } = SHAPE_PRESETS.cookie;
  const pts: string[] = [];
  for (let i = 0; i < 96; i++) {
    const t = (i / 96) * Math.PI * 2;
    const r = (50 * (1 + amp * Math.cos(lobes * t))) / (1 + amp);
    pts.push(`${(50 + r * Math.cos(t)).toFixed(2)}% ${(50 + r * Math.sin(t)).toFixed(2)}%`);
  }
  return `polygon(${pts.join(", ")})`;
})();

type ToneName = "accent" | "warn" | "error" | "neutral";

interface TaskView {
  task: ResolvedTask;
  slots?: SlotState[];
  ring?: RingState;
  interval?: IntervalState;
  /** The entity is there but unreadable. */
  unknown: boolean;
  /** No entity configured. */
  unlinked: boolean;
}

interface HistoryRow {
  s: string;
}

@customElement("m3-pet-card")
export class M3PetCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3PetCardConfig;
  @state() private _now = Date.now();
  @state() private _confirm?: ConfirmRequest;
  @state() private _foodEdit = false;
  @state() private _foodDraft = "";
  /** A key that just went done, for the spring. */
  @state() private _sprung?: string;
  /** Values seen today per shared entity, in order, history first. */
  @state() private _seen = new Map<string, (number | undefined)[]>();

  private _historyFor?: string;
  private _states = new Map<string, HassEntity | undefined>();
  private _springTimer?: number;
  private readonly _ticker = new VisibleTicker(this, (now) => this._onTick(now));
  /** A hold on the food row opens the editor; the click its release makes is not a tap. */
  private _heldAt = 0;
  private readonly _foodHold = new TapHold({
    onHold: () => {
      this._heldAt = Date.now();
      this._openFoodEdit();
    },
    hasHold: () => this._foodWritable,
  });

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-pet-card-editor"));
    return document.createElement("m3-pet-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3PetCardConfig {
    const states = Object.keys(hass?.states ?? {});
    const fed = states.find((id) => id.startsWith("input_datetime.") && /f(ue|ü)tter|feed|fed|futter/i.test(id));
    return { type: "custom:m3-pet-card", pet_type: "cat", ...(fed ? { feeding_entity: fed } : {}), glass_background: true };
  }

  /** collapsible: the header alone while folded, its mood line still saying what is open. */
  private _fold = new CardFold(this, "m3-pet-folded");

  public setConfig(config: M3PetCardConfig): void {
    if (!config) throw new Error("m3-pet-card: " + localizeConfigError("config_invalid", this.hass));
    this._config = { glass_background: true, ...config };
    this._historyFor = undefined;
    // No header, no chevron: the card cannot fold then.
    this._fold.configure(config.show_header === false ? { ...config, collapsible: false } : config, config.name ?? config.pet_type ?? "pet");
  }

  public getCardSize(): number {
    return 6;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._ticker.connect();
    this._ticker.setCadence("minute");
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ticker.disconnect();
    window.clearTimeout(this._springTimer);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private readonly _text: PetText = (key) => this._t(key);

  private _onTick(now: number): void {
    if (Math.floor(now / 60_000) !== Math.floor(this._now / 60_000)) this._now = now;
  }

  // ---- data -------------------------------------------------------------------

  private get _feedingsOverride(): number | undefined {
    const id = this._config?.feedings_entity;
    const st = id ? this.hass?.states[id] : undefined;
    if (!st || st.state === "unavailable" || st.state === "unknown") return undefined;
    return feedingCount(st.state);
  }

  private get _tasks(): ResolvedTask[] {
    return this._config ? resolveTasks(this._config, this._text, this._feedingsOverride) : [];
  }

  private get _dayStart(): number {
    return parseHm(this._config?.day_start) ?? 0;
  }

  /** Entities that several slots share: their whole day is needed, from the history. */
  private _sharedEntities(tasks: ResolvedTask[]): string[] {
    const count = new Map<string, number>();
    for (const task of tasks) {
      for (const slot of task.slots) {
        const id = slotEntity(task, slot);
        if (id) count.set(id, (count.get(id) ?? 0) + 1);
      }
    }
    return [...count].filter(([, n]) => n > 1).map(([id]) => id);
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (!this._config) return false;
    return hassChangeMatters(changed, this.hass, [...petEntities(this._config, this._tasks), ...this._deviceEntityIds()]);
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate?.(changed);
    if (!this.hass || !this._config) return;
    const tasks = this._tasks;
    const shared = this._sharedEntities(tasks);
    const base = dayBase(new Date(this._now), this._dayStart).getTime();
    const key = `${base}|${shared.join(",")}`;
    if (key !== this._historyFor) {
      this._historyFor = key;
      this._seen = new Map();
      this._states.clear();
      if (shared.length) void this._loadHistory(shared, base, key);
    }
    // Whatever arrives live goes onto the end of the day's values.
    let grew = false;
    const seen = new Map(this._seen);
    for (const id of shared) {
      const st = this.hass.states[id];
      if (this._states.get(id) === st) continue;
      this._states.set(id, st);
      seen.set(id, [...(seen.get(id) ?? []), parseDoneState(st?.state)]);
      grew = true;
    }
    if (grew) this._seen = seen;
  }

  private async _loadHistory(ids: string[], base: number, key: string): Promise<void> {
    try {
      const res = await this.hass!.callWS<Record<string, HistoryRow[]>>({
        type: "history/history_during_period",
        start_time: new Date(base).toISOString(),
        entity_ids: ids,
        minimal_response: true,
        no_attributes: true,
      });
      if (this._historyFor !== key) return;
      const seen = new Map(this._seen);
      for (const id of ids) {
        const past = (res[id] ?? []).map((row) => parseDoneState(row.s));
        seen.set(id, [...past, ...(seen.get(id) ?? [])]);
      }
      this._seen = seen;
    } catch {
      /* without history the current value still counts */
    }
  }

  private _stateOf(id: string | undefined): HassEntity | undefined {
    return id ? this.hass?.states[id] : undefined;
  }

  private _view(task: ResolvedTask, shared: Set<string>, base: Date): TaskView {
    const now = this._now;
    if (task.type === "slots") {
      const slots = slotStates(task.slots, base, now, (i) => {
        const id = slotEntity(task, task.slots[i]);
        const st = this._stateOf(id);
        if (!id || !st || st.state === "unavailable") return undefined;
        if (shared.has(id)) return keptTimes([...(this._seen.get(id) ?? []), parseDoneState(st.state)]);
        const t = parseDoneState(st.state);
        return t === undefined ? [] : [t];
      }).map((s, i) => (slotEntity(task, task.slots[i]) ? s : { ...s, status: "unlinked" as const }));
      return { task, slots, unknown: false, unlinked: slots.every((s) => s.status === "unlinked") };
    }
    const st = this._stateOf(task.entity);
    if (!task.entity) return { task, unknown: false, unlinked: true };
    if (!st || st.state === "unavailable") return { task, unknown: true, unlinked: false };
    const last = parseDoneState(st.state);
    if (task.type === "ring") return { task, ring: ringState(last, now, task.intervalHours, task.warnAt, task.dueAt), unknown: false, unlinked: false };
    return { task, interval: intervalState(last, now, task.intervalDays), unknown: false, unlinked: false };
  }

  // ---- formatting -----------------------------------------------------------------

  private _clock(ms: number): string {
    const d = new Date(ms);
    return formatTime(d.getHours(), d.getMinutes(), uses12Hour(this.hass), { am: this._t("clock_am"), pm: this._t("clock_pm") });
  }

  private _hm(value: string): string {
    const m = parseHm(value) ?? 0;
    return formatTime(Math.floor(m / 60), m % 60, uses12Hour(this.hass));
  }

  /** A duration in the ring's centre: "23 h", "40 min", "3 d". */
  private _short(ms: number): string {
    const min = Math.ceil(ms / 60e3);
    if (min < 60) return this._t("pet_short_min").replace("{n}", String(min));
    const h = Math.round(min / 60);
    if (h < 48) return this._t("pet_short_h").replace("{n}", String(h));
    return this._t("pet_short_d").replace("{n}", String(Math.round(h / 24)));
  }

  private _ago(ms: number): string {
    const rtf = new Intl.RelativeTimeFormat(this._language, { numeric: "auto", style: "short" });
    const min = Math.round(ms / 60_000);
    if (min < 60) return rtf.format(-Math.max(1, min), "minute");
    const h = Math.round(min / 60);
    if (h < 48) return rtf.format(-h, "hour");
    return rtf.format(-Math.round(h / 24), "day");
  }

  private _inDays(days: number): string {
    return new Intl.RelativeTimeFormat(this._language, { numeric: "auto" }).format(days, "day");
  }

  private _every(days: number): string {
    return days % 7 === 0 && days >= 14
      ? this._t("pet_every_weeks").replace("{n}", String(days / 7))
      : localizeCount("pet_every_days", days, this._language);
  }

  // ---- food --------------------------------------------------------------------------

  private get _portion(): number {
    const p = this._config?.food?.portion;
    const n = typeof p === "string" ? readNumber(this._stateOf(p)?.state) : readNumber(p);
    return n !== undefined && n > 0 ? n : 1;
  }

  private get _foodState(): HassEntity | undefined {
    return this._stateOf(this._config?.food?.entity);
  }

  private get _foodWritable(): boolean {
    return !!this._config?.food?.entity?.startsWith("input_number.") && !!this._foodState && this._foodState.state !== "unavailable";
  }

  private get _foodUnit(): string {
    const food = this._config?.food;
    const fromHelper = food?.unit_entity ? this._stateOf(food.unit_entity)?.state : undefined;
    const unit = fromHelper && fromHelper !== "unknown" && fromHelper !== "unavailable" ? fromHelper : food?.unit;
    return unit ?? String(this._foodState?.attributes.unit_of_measurement ?? "");
  }

  private _amount(value: number): string {
    return formatAmount(value, this._foodUnit || undefined, this._portion, this._language);
  }

  private async _setFood(value: number): Promise<void> {
    const id = this._config?.food?.entity;
    if (!this.hass || !id) return;
    await this.hass.callService("input_number", "set_value", { value }, { entity_id: id }, false);
  }

  private _perDay(tasks: ResolvedTask[]): number {
    return Math.max(1, tasks.find((t) => t.feeding)?.slots.length ?? 1);
  }

  // ---- ticking off ------------------------------------------------------------------

  private _writable(entity: string | undefined): boolean {
    return !!entity && (entity.startsWith("input_datetime.") || entity.startsWith("input_button."));
  }

  private _actionable(task: ResolvedTask, entity: string | undefined): boolean {
    return !!task.tap_action || this._writable(entity);
  }

  private _spring(key: string): void {
    this._sprung = key;
    window.clearTimeout(this._springTimer);
    this._springTimer = window.setTimeout(() => (this._sprung = undefined), 700);
  }

  private _ask(task: ResolvedTask, run: () => void): void {
    if (!task.confirm) {
      run();
      return;
    }
    this._confirm = {
      title: this._t("pet_confirm_title").replace("{task}", task.name),
      confirmLabel: this._t("pet_confirm_ok"),
      cancelLabel: this._t("pet_cancel"),
      icon: task.icon,
      destructive: false,
      onConfirm: run,
    };
  }

  private _tapSlot(task: ResolvedTask, slot: ResolvedSlot, st: SlotState, key: string): void {
    if (st.status === "done") {
      showSnackbar({ message: this._t("pet_snack_already").replace("{time}", this._clock(st.at!)), durationMs: PET_SNACKBAR_MS });
      return;
    }
    if (st.status === "missed" || st.status === "unknown" || st.status === "unlinked") return;
    if (this._now < st.window.start) {
      showSnackbar({ message: this._t("pet_snack_not_yet").replace("{time}", this._clock(st.window.start)), durationMs: PET_SNACKBAR_MS });
      return;
    }
    this._ask(task, () => void this._done(task, slotEntity(task, slot), key, true));
  }

  private _tapTask(view: TaskView, key: string): void {
    if (view.unknown || view.unlinked) return;
    this._ask(view.task, () => void this._done(view.task, view.task.entity, key, false));
  }

  /**
   * Marks a task done now: its own action if it has one, else the helper set to
   * now. A feeding slot takes a portion off the stock. Rückgängig puts both back,
   * but only what this card wrote itself — an action it does not know cannot be undone.
   */
  private async _done(task: ResolvedTask, entity: string | undefined, key: string, slot: boolean): Promise<void> {
    const hass = this.hass;
    if (!hass) return;
    const before = this._stateOf(entity)?.state;
    let undo: (() => Promise<void>) | undefined;
    try {
      if (task.tap_action) {
        runHaAction(hass, task.tap_action, {
          entityId: entity,
          fireMoreInfo: (id) => openEntityDetail(this, id),
          navigate: (path) => navigateTo(this, path),
          source: this,
        });
      } else if (entity?.startsWith("input_datetime.")) {
        await hass.callService("input_datetime", "set_datetime", { timestamp: Math.floor(Date.now() / 1000) }, { entity_id: entity }, false);
        const prev = before ? parseDoneState(before) : undefined;
        if (prev !== undefined) {
          undo = () => hass.callService("input_datetime", "set_datetime", { timestamp: Math.floor(prev / 1000) }, { entity_id: entity }, false);
        }
      } else if (entity?.startsWith("input_button.")) {
        await hass.callService("input_button", "press", {}, { entity_id: entity }, false);
      } else {
        return;
      }
    } catch (e) {
      this._failed(task.name, e);
      return;
    }
    this._spring(key);

    let message = task.feeding ? this._t("pet_snack_fed") : this._t("pet_snack_done").replace("{task}", task.name);
    const food = this._config?.food;
    const stock = readNumber(this._foodState?.state);
    if (slot && task.feeding && food && food.auto_decrement !== false && this._foodWritable && stock !== undefined) {
      const portion = this._portion;
      try {
        await this._setFood(afterFeeding(stock, portion));
        message = this._t("pet_snack_fed_food").replace("{amount}", this._amount(portion));
        const undoTime = undo;
        undo = async () => {
          await undoTime?.();
          await this._setFood(stock);
        };
      } catch (e) {
        // The feeding counts; only the stock stays as it was.
        this._failed(this._t("pet_food_label"), e);
        return;
      }
    }
    showSnackbar({
      message,
      durationMs: PET_SNACKBAR_MS,
      action: undo ? { label: this._t("pet_snack_undo"), onAction: () => void undo!().catch((e) => this._failed(this._t("pet_snack_undo"), e)) } : undefined,
    });
  }

  private get _justHeld(): boolean {
    return Date.now() - this._heldAt < 700;
  }

  private _failed(what: string, e: unknown): void {
    showSnackbar({ ...errorNotice(what, e, this._language), tone: "error", durationMs: PET_SNACKBAR_MS });
  }

  private _refill(): void {
    if (this._justHeld) return;
    const food = this._config?.food;
    const stock = readNumber(this._foodState?.state);
    if (!food || stock === undefined || !this._foodWritable) return;
    const amount = food.refill_amount && food.refill_amount > 0 ? food.refill_amount : defaultRefill(this._portion, this._perDay(this._tasks));
    const max = readNumber(this._foodState?.attributes.max);
    void this._setFood(afterRefill(stock, amount, max)).then(
      () =>
        showSnackbar({
          message: this._t("pet_snack_refilled").replace("{amount}", this._amount(amount)),
          durationMs: PET_SNACKBAR_MS,
          action: { label: this._t("pet_snack_undo"), onAction: () => void this._setFood(stock).catch((e) => this._failed(this._t("pet_snack_undo"), e)) },
        }),
      (e) => this._failed(this._t("pet_food_label"), e),
    );
  }

  private _buy(): void {
    if (this._justHeld) return;
    const action = this._config?.food?.buy_action;
    if (!this.hass || !action) return;
    runHaAction(this.hass, action, {
      fireMoreInfo: (id) => openEntityDetail(this, id),
      navigate: (path) => navigateTo(this, path),
      source: this,
    });
    showSnackbar({ message: this._t("pet_snack_buy"), durationMs: PET_SNACKBAR_MS });
  }

  private _openFoodEdit(): void {
    if (!this._foodWritable) return;
    this._foodDraft = String(readNumber(this._foodState?.state) ?? "");
    this._foodEdit = true;
  }

  private _saveFoodEdit(): void {
    const value = readNumber(this._foodDraft);
    const stock = readNumber(this._foodState?.state);
    this._foodEdit = false;
    if (value === undefined || value < 0) return;
    const max = readNumber(this._foodState?.attributes.max);
    void this._setFood(max !== undefined ? Math.min(max, value) : value).then(
      () =>
        showSnackbar({
          message: this._t("pet_snack_saved"),
          durationMs: PET_SNACKBAR_MS,
          action: stock !== undefined ? { label: this._t("pet_snack_undo"), onAction: () => void this._setFood(stock).catch((e) => this._failed(this._t("pet_snack_undo"), e)) } : undefined,
        }),
      (e) => this._failed(this._t("pet_food_label"), e),
    );
  }

  // ---- render --------------------------------------------------------------------------

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    syncDialogOpenState(this.renderRoot.querySelector<HTMLDialogElement>("dialog.m3-confirm"), !!this._confirm);
  }

  private _accent(): string {
    const cfg = this._config!;
    const c = cfg.color ?? "theme";
    if (c === "pet") return PET_COLORS[petType(cfg)];
    if (c === "theme") return "var(--primary-color)";
    return resolveThemeColor(c);
  }

  private _palette(accent: string): string {
    const tone = (name: string, color: string): Record<string, string> => {
      const solid = fillColor(this, color);
      const tile = tintOn(this, color, undefined, TINT.low);
      const well = tintOn(this, color, undefined, TINT.strong);
      return {
        [`pc-${name}`]: solid,
        [`pc-${name}-text`]: foregroundColor(this, color),
        [`pc-${name}-tile`]: tile,
        [`pc-${name}-tile-text`]: foregroundOn(color, tile, 4.5, this),
        [`pc-${name}-well`]: well,
        [`pc-${name}-well-ink`]: foregroundOn(color, well, 3, this),
        [`pc-${name}-ink`]: inkOn(solid, this),
      };
    };
    return buildCssVars({
      ...tone("accent", accent),
      ...tone("warn", PET_WARN_COLOR),
      ...tone("error", PET_ERROR_COLOR),
      "pc-accent-raw": accent,
    });
  }

  private _subtitle(mood: Mood, open: number): string {
    const pets = petNames(this._config?.pets);
    if (mood === "unknown") return this._t("unavailable");
    if (mood !== "happy") return localizeCount("pet_open", open, this._language);
    if (!pets.length) return this._t("pet_all_done");
    if (pets.length === 1) return this._t("pet_content_one").replace("{name}", pets[0]);
    const names = new Intl.ListFormat(this._language, { style: "long", type: "conjunction" }).format(pets);
    return this._t("pet_content_many").replace("{names}", names);
  }

  /** The next slot still to come today, for the header's right side. */
  private _next(views: TaskView[]): string | undefined {
    let best: { at: number; text: string } | undefined;
    for (const v of views) {
      v.slots?.forEach((s, i) => {
        if (s.status !== "upcoming") return;
        if (!best || s.window.from < best.at) {
          const slot = v.task.slots[i];
          const name = v.task.feeding ? slot.name : `${v.task.name} ${slot.name}`.trim();
          best = { at: s.window.from, text: `${name} · ${this._clock(s.window.from)}` };
        }
      });
    }
    return best?.text;
  }

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const tasks = this._tasks;
    const base = dayBase(new Date(this._now), this._dayStart);
    const shared = new Set(this._sharedEntities(tasks));
    const views = tasks.map((t) => this._view(t, shared, base));
    const { mood, open } = petMood({
      slots: views.flatMap((v) => v.slots?.map((s) => s.status) ?? []),
      rings: views.flatMap((v) => (v.ring ? [v.ring] : [])),
      intervals: views.flatMap((v) => (v.interval ? [v.interval] : [])),
    });
    const type = petType(cfg);
    const accent = this._accent();
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const moodTone: ToneName = mood === "happy" || mood === "unknown" ? "accent" : mood === "warn" ? "warn" : "error";
    const vars = buildCssVars({ "m3p-text": textColorCss, "m3p-secondary-text": secondaryTextColorCss });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_PET_RADIUS, cfg.corners);
    const feeding = views.find((v) => v.task.feeding)!;
    const slotViews = views.filter((v) => v.task.type === "slots" && !v.task.feeding);
    const layout = gridLayout(tasks);
    const viewOf = (t: ResolvedTask) => views.find((v) => v.task === t)!;
    const next = this._next(views);
    const name = cfg.name ?? this._t(`pet_default_name_${type}` as TranslationKey);

    return html`
      <ha-card style=${`${vars} ${this._palette(accent)} border-radius: ${radius};`} class="mood-${mood}">
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${cfg.show_header === false
            ? nothing
            : html`<div class="head tone-${moodTone}">
                ${renderCardHeader({
                  icon: cfg.icon ?? PET_ICON[type],
                  name,
                  subtitle: html`<span class="mood-text">${this._subtitle(mood, open)}</span>`,
                  right: html`<div class="head-right">
                    ${next ? html`<span class="next">${next}</span>` : nothing}
                    ${this._fold.arrow(name) ?? nothing}
                  </div>`,
                })}
              </div>`}
          ${this._fold.folded
            ? nothing
            : html`${this._renderSlotGroup(feeding, this._t("pet_feed_today"))} ${this._renderFood(tasks)}
          ${this._renderDevices(views)}
          ${slotViews.map((v) => this._renderSlotGroup(v, this._t("pet_task_today").replace("{task}", v.task.name)))}
          ${layout.tiles.length
            ? html`<div class="grid">
                ${layout.tiles.map((t, i) => {
                  // A last tile alone in its row spans it, so no cell stays empty.
                  const wide = i === layout.tiles.length - 1 && layout.tiles.length % 2 === 1;
                  return t.type === "ring" ? this._renderRing(viewOf(t), wide) : this._renderIntervalTile(viewOf(t), wide);
                })}
              </div>`
            : nothing}
          ${layout.rows.map((t) => this._renderIntervalRow(viewOf(t)))}`}
        </div>
        ${renderConfirmDialog({ request: this._confirm, host: this, onCancel: () => (this._confirm = undefined) })}
      </ha-card>
    `;
  }

  private _toneOfSlot(s: SlotState): ToneName {
    return s.status === "done" ? "accent" : s.status === "due" ? "warn" : s.status === "missed" ? "error" : "neutral";
  }

  private _renderSlotGroup(view: TaskView | undefined, title: string): TemplateResult | typeof nothing {
    if (!view?.slots?.length) return nothing;
    const n = view.slots.length;
    return html`<section class="group" aria-label=${title}>
      <div class="label">${title}</div>
      <div class="slots ${n === 1 ? "one" : n >= 4 ? "wrap" : n === 3 ? "compact" : ""}" style=${`--n: ${Math.min(n, 3)}`}>
        ${view.slots.map((s, i) => this._renderSlot(view.task, view.task.slots[i], s, n === 1))}
      </div>
    </section>`;
  }

  private _renderSlot(task: ResolvedTask, slot: ResolvedSlot, st: SlotState, single: boolean): TemplateResult {
    const key = `${task.id}:${slot.name}:${slot.from}`;
    const entity = slotEntity(task, slot);
    const tone = this._toneOfSlot(st);
    const name = single && task.feeding ? task.name : slot.name;
    const status =
      st.status === "done"
        ? this._t("pet_slot_at").replace("{time}", this._clock(st.at!))
        : st.status === "due"
          ? this._t("pet_slot_due")
          : st.status === "missed"
            ? this._t("pet_slot_missed")
            : st.status === "unlinked"
              ? this._t("pet_unlinked")
              : st.status === "unknown"
                ? "–"
                : this._t("pet_slot_from").replace("{time}", this._hm(slot.from));
    const dim = st.status === "unknown" || st.status === "unlinked";
    const disabled = dim || st.status === "missed" || (!this._actionable(task, entity) && st.status !== "done");
    return html`<button
      class="slot tone-${tone} ${st.status} ${dim ? "dim" : ""} ${this._sprung === key ? "sprung" : ""}"
      aria-disabled=${disabled ? "true" : "false"}
      aria-label=${`${task.feeding ? "" : `${task.name} `}${name}, ${status}`}
      @click=${() => (disabled ? undefined : this._tapSlot(task, slot, st, key))}
    >
      <span class="slot-well ${st.status === "done" ? "done" : ""}">
        <ha-icon icon=${st.status === "done" ? "mdi:check" : slot.icon}></ha-icon>
      </span>
      <span class="slot-text">
        <span class="slot-name">${name}</span>
        <span class="slot-status">${status}</span>
      </span>
    </button>`;
  }

  private _renderFood(tasks: ResolvedTask[]): TemplateResult | typeof nothing {
    const food = this._config?.food;
    if (!food?.entity) return nothing;
    const st = this._foodState;
    const stock = readNumber(st?.state);
    const perDay = this._perDay(tasks);
    const reach = reachDays(stock, this._portion, perDay);
    const low = reach !== undefined && reach < (food.low_threshold_days ?? 5);
    const reachText =
      reach === undefined
        ? ""
        : reach < 1
          ? this._t("pet_food_reach_less")
          : Math.round(reach) === 1
            ? this._t("pet_food_reach_one")
            : localizeCount("pet_food_reach", Math.floor(reach), this._language);
    const writable = this._foodWritable;
    if (this._foodEdit) {
      return html`<form
        class="food tone-neutral editing"
        @submit=${(e: Event) => {
          e.preventDefault();
          this._saveFoodEdit();
        }}
      >
        <label class="food-edit">
          <span class="food-edit-title"
            ><ha-icon icon="mdi:package-variant-closed"></ha-icon>${this._t("pet_food_edit")}</span
          >
          <span class="food-input">
            <input
              type="number"
              inputmode="decimal"
              min="0"
              step="any"
              .value=${this._foodDraft}
              @input=${(e: Event) => (this._foodDraft = (e.target as HTMLInputElement).value)}
            />
            ${this._foodUnit ? html`<span>${this._foodUnit}</span>` : nothing}
          </span>
        </label>
        <span class="food-edit-actions">
          <button type="button" class="chip" @click=${() => (this._foodEdit = false)}>${this._t("pet_cancel")}</button>
          <button type="submit" class="chip filled">${this._t("pet_food_set")}</button>
        </span>
      </form>`;
    }
    return html`<div
      class="food tone-${low ? "warn" : "neutral"} ${!st || st.state === "unavailable" ? "dim" : ""}"
      @pointerdown=${this._foodHold.down}
      @pointermove=${this._foodHold.move}
      @pointerup=${this._foodHold.up}
      @pointercancel=${this._foodHold.abandon}
    >
      <span class="food-icon"><ha-icon icon=${low ? "mdi:package-variant" : "mdi:package-variant-closed"}></ha-icon></span>
      <span class="food-text">
        <span class="food-amount">${stock === undefined ? "–" : this._amount(stock)}</span>
        <span class="food-reach">${reachText}</span>
      </span>
      <span class="food-actions">
      ${low && food.buy_action
          ? html`<button class="chip filled" @click=${() => this._buy()}>
              <ha-icon icon="mdi:cart-plus"></ha-icon><span>${this._t("pet_food_buy")}</span>
            </button>`
          : nothing}
        ${writable
          ? html`<button class="chip" @click=${() => this._refill()}>
                <ha-icon icon="mdi:plus"></ha-icon><span>${this._t("pet_food_refill")}</span>
              </button>
              <button class="icon-btn small m3-target" aria-label=${this._t("pet_food_edit")} title=${this._t("pet_food_edit")} @click=${() => this._openFoodEdit()}>
                <ha-icon icon="mdi:dots-horizontal"></ha-icon>
              </button>`
        : nothing}
      </span>
    </div>`;
  }

  // ---- devices: feeder, litter box, fountain ---------------------------------

  private get _registry(): Record<string, RegistryEntry | undefined> | undefined {
    return this.hass?.entities as Record<string, RegistryEntry | undefined> | undefined;
  }

  private _deviceEntityIds(): string[] {
    const hass = this.hass;
    if (!hass || !this._config?.devices?.length) return [];
    return this._config.devices.flatMap((d) => deviceEntities(d, hass.states, this._registry));
  }

  private _deviceName(cfg: PetDeviceConfig): string | undefined {
    if (cfg.name) return cfg.name;
    const dev = cfg.device
      ? (this.hass?.devices?.[cfg.device] as { name_by_user?: string | null; name?: string | null } | undefined)
      : undefined;
    return dev?.name_by_user || dev?.name || undefined;
  }

  /** Home Assistant's wording for a state, with its unit. */
  private _stateText(id: string): string {
    const st = this.hass?.states[id];
    if (!st) return "–";
    return this.hass?.formatEntityState?.(st) ?? prettifyState(st.state);
  }

  private _entityLabel(id: string, deviceName: string | undefined): string {
    const st = this.hass?.states[id];
    return shortName(st?.attributes.friendly_name as string | undefined, deviceName, id);
  }

  private _renderDevices(views: TaskView[]): TemplateResult | typeof nothing {
    const list = this._config?.devices ?? [];
    const hass = this.hass;
    if (!list.length || !hass) return nothing;
    return html`${list.map((cfg, i) => {
      const plan = planDevice(cfg, hass.states, this._registry);
      if (!plan.entities.length) return nothing;
      return this._renderDevice(cfg, plan, i, views);
    })}`;
  }

  private _renderDevice(cfg: PetDeviceConfig, plan: PetDevicePlan, index: number, views: TaskView[]): TemplateResult {
    const deviceName = this._deviceName(cfg);
    const name = deviceName ?? this._t(`pet_device_kind_${plan.kind}` as TranslationKey);
    const icon = cfg.icon ?? DEVICE_ICON[plan.kind];
    const meta = [
      plan.status ? this._stateText(plan.status) : undefined,
      ...plan.stats.map((id) => `${this._entityLabel(id, deviceName)} ${this._stateText(id)}`),
    ].filter(Boolean);
    const tone = plan.problems.length ? "error" : "neutral";
    const camera = cfg.show_camera !== false ? plan.camera : undefined;
    const picture = camera ? (this.hass?.states[camera]?.attributes.entity_picture as string | undefined) : undefined;
    return html`<section class="device tone-${tone}" aria-label=${name}>
      <div class="dev-row">
        <button class="dev-main" @click=${() => openEntityDetail(this, plan.status ?? plan.entities[0])}>
          <span class="dev-icon"><ha-icon icon=${icon}></ha-icon></span>
          <span class="dev-text">
            <span class="dev-name">${name}</span>
            ${meta.length ? html`<span class="dev-meta">${meta.join(" · ")}</span>` : nothing}
          </span>
        </button>
        ${camera
          ? html`<button
              class="dev-cam"
              aria-label=${this._entityLabel(camera, deviceName)}
              @click=${() => openEntityDetail(this, camera)}
            >
              ${picture ? html`<img src=${picture} alt="" loading="lazy" />` : html`<ha-icon icon="mdi:cctv"></ha-icon>`}
            </button>`
          : nothing}
      </div>
      ${plan.problems.length
        ? html`<div class="dev-problems">
            ${plan.problems.map(
              (id) => html`<span class="chip problem"
                ><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span
                  >${id.startsWith("binary_sensor.")
                    ? this._entityLabel(id, deviceName)
                    : `${this._entityLabel(id, deviceName)}: ${this._stateText(id)}`}</span
                ></span
              >`,
            )}
          </div>`
        : nothing}
      ${plan.levels.map((id) => {
        const v = Number(this.hass?.states[id]?.state);
        return html`<div class="dev-level">
          <span class="dev-level-name">${this._entityLabel(id, deviceName)}</span>
          ${this._pctBar(Number.isFinite(v) ? v / 100 : 0)}
          <span class="dev-level-value">${this._stateText(id)}</span>
        </div>`;
      })}
      ${plan.actions.length
        ? html`<div class="dev-actions">
            ${plan.actions.map((a, j) => this._renderDeviceAction(cfg, plan, a, j === 0, deviceName, `dev:${index}:${j}`, views))}
          </div>`
        : nothing}
    </section>`;
  }

  private _renderDeviceAction(
    cfg: PetDeviceConfig,
    plan: PetDevicePlan,
    action: PetDeviceAction,
    main: boolean,
    deviceName: string | undefined,
    key: string,
    views: TaskView[],
  ): TemplateResult {
    const feed = action.kind === "feed_select" || action.kind === "feed_button";
    const icon = feed ? "mdi:food-drumstick-outline" : action.kind === "clean" ? "mdi:broom" : "mdi:gesture-tap-button";
    const label = feed
      ? this._t("pet_device_feed")
      : action.kind === "clean" && action.entity.startsWith("vacuum.")
        ? this._t("pet_device_clean")
        : this._entityLabel(action.entity, deviceName);
    const portion = action.kind === "feed_select" && cfg.feed_portion && action.options?.includes(cfg.feed_portion) ? cfg.feed_portion : undefined;
    return html`<button
      class="chip ${main ? "filled" : ""} ${this._sprung === key ? "sprung" : ""}"
      @click=${(e: Event) => {
        const anchor = e.currentTarget as HTMLElement;
        if (action.kind === "feed_select" && !portion) {
          openDropdownMenu({
            anchor,
            label: this._t("pet_device_portion"),
            items: (action.options ?? []).map((o) => ({ value: o, label: o })),
            onSelect: (o) => void this._runDeviceAction(cfg, plan, action, o, label, key, views),
          });
          return;
        }
        void this._runDeviceAction(cfg, plan, action, portion, label, key, views);
      }}
    >
      <ha-icon icon=${icon}></ha-icon><span>${portion ? `${label} · ${portion}` : label}</span>
    </button>`;
  }

  private async _runDeviceAction(
    cfg: PetDeviceConfig,
    plan: PetDevicePlan,
    action: PetDeviceAction,
    option: string | undefined,
    label: string,
    key: string,
    views: TaskView[],
  ): Promise<void> {
    const hass = this.hass;
    if (!hass) return;
    const id = action.entity;
    const domain = id.slice(0, id.indexOf("."));
    try {
      if (domain === "select") await hass.callService("select", "select_option", { option }, { entity_id: id }, false);
      else if (domain === "vacuum") await hass.callService("vacuum", "start", {}, { entity_id: id }, false);
      else if (domain === "script") await hass.callService("script", "turn_on", {}, { entity_id: id }, false);
      else await hass.callService("button", "press", {}, { entity_id: id }, false);
    } catch (e) {
      this._failed(label, e);
      return;
    }
    this._spring(key);
    const feed = action.kind === "feed_select" || action.kind === "feed_button";
    // The feeding or the litter counts as done, as if it had been ticked here.
    const tickId = cfg.tick_task === false ? undefined : (cfg.tick_task ?? defaultTickTask(plan.kind));
    const main = feed || action.kind === "clean";
    const view = main && tickId ? views.find((v) => v.task.id === tickId) : undefined;
    if (view && !view.unlinked && !view.unknown) {
      if (view.task.type === "slots") {
        const i = view.slots?.findIndex((s) => s.status === "due") ?? -1;
        if (i >= 0) {
          await this._done(view.task, slotEntity(view.task, view.task.slots[i]), key, true);
          return;
        }
      } else {
        await this._done(view.task, view.task.entity, key, false);
        return;
      }
    }
    showSnackbar({
      message: feed
        ? option
          ? this._t("pet_device_fed_portion").replace("{portion}", option)
          : this._t("pet_device_fed")
        : this._t("pet_device_started").replace("{name}", label),
      durationMs: PET_SNACKBAR_MS,
    });
  }

  private _pctBar(p: number): TemplateResult {
    const w = p >= 1 ? 100 : Math.max(p > 0 ? 3 : 0, Math.max(0, p) * 100);
    return html`<span class="bar" aria-hidden="true"
      >${w > 0 ? html`<span class="bar-fill" style=${`width: ${w}%`}></span>` : nothing}${w < 100
        ? html`<span class="bar-track"></span>`
        : nothing}</span
    >`;
  }

  private _ringTone(r: RingState | undefined): ToneName {
    if (!r) return "neutral";
    return r.tone === "due" ? "error" : r.tone === "warn" ? "warn" : "accent";
  }

  private _renderRing(view: TaskView, wide = false): TemplateResult {
    const { task, ring } = view;
    const key = `ring:${task.id}`;
    const tone = view.unknown || view.unlinked ? "neutral" : this._ringTone(ring);
    const rest = ring?.rest ?? 0;
    const status = view.unlinked
      ? this._t("pet_unlinked")
      : view.unknown
        ? "–"
        : ring?.elapsed === undefined
          ? this._t("pet_never")
          : ring.tone === "due"
            ? task.dueText || this._t("pet_due")
            : this._ago(ring.elapsed);
    const disabled = view.unknown || view.unlinked || !this._actionable(task, task.entity);
    const ago = ring?.elapsed !== undefined ? this._t("pet_last_ago").replace("{ago}", this._ago(ring.elapsed)) : this._t("pet_never");
    // The ring empties over the interval; its centre says what that means: the
    // time left until the task is due, or a mark once it is.
    const left = ring && ring.elapsed !== undefined ? task.intervalHours * 3600e3 - ring.elapsed : undefined;
    const leftText = left !== undefined && left > 0 && ring?.tone !== "due" ? this._short(left) : undefined;
    const ringCenter = view.unknown || view.unlinked
      ? nothing
      : leftText
        ? html`<span class="ring-label">${leftText}</span>`
        : html`<span class="ring-label"><ha-icon icon="mdi:exclamation-thick"></ha-icon></span>`;
    const label = `${task.name}, ${ring?.tone === "due" ? `${ago}, ${status}` : leftText ? `${status}, ${this._t("pet_ring_left").replace("{t}", leftText)}` : status}`;
    return html`<button
      class="tile tone-${tone} ${wide ? "wide" : ""} ${view.unknown || view.unlinked ? "dim" : ""} ${this._sprung === key ? "sprung" : ""}"
      aria-disabled=${disabled ? "true" : "false"}
      aria-label=${label}
      @click=${() => (disabled ? undefined : this._tapTask(view, key))}
    >
      <span class="tile-top">
        <span class="well"><ha-icon icon=${task.icon}></ha-icon></span>
        <span class="ring">
        ${(() => {
          const p = ringPaths(view.unknown || view.unlinked ? 0 : rest);
          return svg`<svg viewBox="0 0 ${RING_SIZE} ${RING_SIZE}" width=${RING_SIZE} height=${RING_SIZE} aria-hidden="true">
            ${p.track ? svg`<path class="ring-track" d=${p.track}></path>` : nothing}
            ${p.active ? svg`<path class="ring-fill" d=${p.active}></path>` : nothing}
          </svg>`;
        })()}
        ${ringCenter}
        </span>
      </span>
      <span class="tile-bottom">
        <span class="tile-text">
          <span class="tile-name">${task.name}</span>
          <span class="tile-status">${status}</span>
        </span>
        ${this._check(ring?.tone === "due" || ring?.tone === "warn", disabled)}
      </span>
    </button>`;
  }

  private _intervalTone(r: IntervalState | undefined): ToneName {
    if (!r) return "neutral";
    return r.tone === "due" ? "error" : r.tone === "warn" ? "warn" : "accent";
  }

  private _intervalWhen(view: TaskView): string {
    const r = view.interval;
    if (view.unlinked) return this._t("pet_unlinked");
    if (view.unknown || !r) return "–";
    if (r.daysAgo === undefined) return this._t("pet_never");
    if (r.daysLeft < 0) return this._t("pet_overdue");
    if (r.daysLeft === 0) return this._t("pet_due_today");
    return this._inDays(r.daysLeft);
  }

  private _intervalMeta(view: TaskView): string {
    const r = view.interval;
    const parts = [view.task.description];
    if (r?.daysAgo !== undefined) parts.push(this._t("pet_last_ago").replace("{ago}", this._inDays(-r.daysAgo)));
    parts.push(this._every(view.task.intervalDays));
    return parts.filter(Boolean).join(" · ");
  }

  private _bar(view: TaskView): TemplateResult {
    const p = view.interval?.progress ?? 0;
    // Material 3 Expressive's linear indicator: the active part, a gap, the
    // track, and a stop dot where the track ends.
    const w = p >= 1 ? 100 : Math.max(p > 0 ? 3 : 0, p * 100);
    return html`<span class="bar" aria-hidden="true"
      >${w > 0 ? html`<span class="bar-fill" style=${`width: ${w}%`}></span>` : nothing}${w < 100
        ? html`<span class="bar-track"></span>`
        : nothing}</span
    >`;
  }

  /**
   * The mark that says "tap to tick off" without words: a round check in the
   * corner of every task. Filled when the task is due, a quiet tint otherwise;
   * it squares off under the finger and springs when ticked. The whole tile is
   * the button, so the mark itself stays out of the accessibility tree.
   */
  private _check(urgent: boolean, hidden: boolean): TemplateResult | typeof nothing {
    if (hidden) return nothing;
    return html`<span class="check ${urgent ? "urgent" : ""}" aria-hidden="true"><ha-icon icon="mdi:check"></ha-icon></span>`;
  }

  private _renderIntervalTile(view: TaskView, wide = false): TemplateResult {
    const { task } = view;
    const key = `int:${task.id}`;
    const tone = view.unknown || view.unlinked ? "neutral" : this._intervalTone(view.interval);
    const when = this._intervalWhen(view);
    const disabled = view.unknown || view.unlinked || !this._actionable(task, task.entity);
    return html`<button
      class="tile tone-${tone} ${wide ? "wide" : ""} ${view.unknown || view.unlinked ? "dim" : ""} ${this._sprung === key ? "sprung" : ""}"
      aria-disabled=${disabled ? "true" : "false"}
      aria-label=${`${task.name}, ${when}, ${this._intervalMeta(view)}`}
      @click=${() => (disabled ? undefined : this._tapTask(view, key))}
    >
      <span class="tile-top">
        <span class="well"><ha-icon icon=${task.icon}></ha-icon></span>
      </span>
      <span class="tile-bottom">
        <span class="tile-text">
          <span class="tile-name">${task.name}</span>
          <span class="tile-status">${when}</span>
          ${this._bar(view)}
        </span>
        ${this._check(tone === "warn" || tone === "error", disabled)}
      </span>
    </button>`;
  }

  private _renderIntervalRow(view: TaskView): TemplateResult {
    const { task } = view;
    const key = `int:${task.id}`;
    const tone = view.unknown || view.unlinked ? "neutral" : this._intervalTone(view.interval);
    const when = this._intervalWhen(view);
    const meta = this._intervalMeta(view);
    const disabled = view.unknown || view.unlinked || !this._actionable(task, task.entity);
    return html`<button
      class="row tone-${tone} ${view.unknown || view.unlinked ? "dim" : ""} ${this._sprung === key ? "sprung" : ""}"
      aria-disabled=${disabled ? "true" : "false"}
      aria-label=${`${task.name}, ${when}, ${meta}`}
      @click=${() => (disabled ? undefined : this._tapTask(view, key))}
    >
      <span class="well"><ha-icon icon=${task.icon}></ha-icon></span>
      <span class="row-body">
        <span class="row-head"><span class="row-name">${task.name}</span><span class="row-when">${when}</span></span>
        ${this._bar(view)}
        <span class="row-meta">${meta}</span>
      </span>
      ${this._check(tone === "warn" || tone === "error", disabled)}
    </button>`;
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    confirmDialogStyles,
    css`
      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
        --pc-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
      }

      .card-inner {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        padding: var(--m3-group-padding, 12px);
        container-type: inline-size;
      }

      /* The card's own tone over the glass, so the whole card carries the colour. */
      .card-inner.glass {
        background-image: linear-gradient(
          color-mix(in srgb, var(--pc-accent-raw) 5%, transparent),
          color-mix(in srgb, var(--pc-accent-raw) 5%, transparent)
        );
      }

      .tone-accent {
        --t: var(--pc-accent);
        --t-text: var(--pc-accent-text);
        --t-tile: var(--pc-accent-tile);
        --t-tile-text: var(--pc-accent-tile-text);
        --t-well: var(--pc-accent-well);
        --t-well-ink: var(--pc-accent-well-ink);
        --t-ink: var(--pc-accent-ink);
      }
      .tone-warn {
        --t: var(--pc-warn);
        --t-text: var(--pc-warn-text);
        --t-tile: var(--pc-warn-tile);
        --t-tile-text: var(--pc-warn-tile-text);
        --t-well: var(--pc-warn-well);
        --t-well-ink: var(--pc-warn-well-ink);
        --t-ink: var(--pc-warn-ink);
      }
      .tone-error {
        --t: var(--pc-error);
        --t-text: var(--pc-error-text);
        --t-tile: var(--pc-error-tile);
        --t-tile-text: var(--pc-error-tile-text);
        --t-well: var(--pc-error-well);
        --t-well-ink: var(--pc-error-well-ink);
        --t-ink: var(--pc-error-ink);
      }
      .tone-neutral {
        --t: var(--m3p-secondary-text, var(--secondary-text-color));
        --t-text: var(--m3p-secondary-text, var(--secondary-text-color));
        --t-tile: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 5%, ${glassBackground});
        --t-tile-text: var(--m3p-secondary-text, var(--secondary-text-color));
        --t-well: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 8%, transparent);
        --t-well-ink: var(--m3p-text, var(--primary-text-color));
        --t-ink: var(--m3p-text, var(--primary-text-color));
      }

      /* ---- header */
      .head {
        --m3p-icon-bg: var(--t-well);
        --m3p-icon-color: var(--t-well-ink);
      }
      .head .m3-icon-swatch {
        transition: background-color 0.3s ease, color 0.3s ease;
      }
      .mood-text {
        color: var(--t-text);
      }
      .head.tone-accent .mood-text {
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .mood-happy .head .m3-icon-swatch ha-icon {
        animation: wiggle 4s ease-in-out infinite;
        transform-origin: 50% 80%;
      }
      @keyframes wiggle {
        0%, 80%, 100% { transform: rotate(0); }
        84% { transform: rotate(-9deg); }
        88% { transform: rotate(8deg); }
        92% { transform: rotate(-5deg); }
        96% { transform: rotate(3deg); }
      }
      .head-right {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
        flex: none;
      }
      .next {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }

      button {
        font: inherit;
        color: inherit;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        border: none;
        text-align: left;
      }
      button[aria-disabled="true"] {
        cursor: default;
      }
      button:focus-visible,
      .food:focus-within {
        outline: 2px solid var(--pc-accent);
        outline-offset: 2px;
      }
      ha-icon {
        display: flex;
        width: var(--mdc-icon-size, 24px);
        height: var(--mdc-icon-size, 24px);
      }

      .icon-btn {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        background: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 8%, transparent);
        --mdc-icon-size: 20px;
        transition: border-radius 0.25s var(--pc-spring), background-color 0.2s ease;
      }
      .icon-btn.on {
        border-radius: 16px;
        background: var(--pc-accent);
        color: var(--pc-accent-ink);
      }
      .icon-btn.small {
        width: 32px;
        height: 32px;
        --mdc-icon-size: 18px;
        flex: none;
      }

      /* ---- groups */
      .group {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .label {
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 500;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        padding: 0 4px;
      }
      .slots {
        display: grid;
        grid-template-columns: repeat(var(--n), minmax(0, 1fr));
        gap: 8px;
      }
      .slots.wrap {
        grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      }
      .slots.compact .slot {
        gap: 8px;
        padding: 10px 8px;
      }
      .slots.compact .slot-well {
        width: 32px;
        height: 32px;
        --mdc-icon-size: 18px;
      }
      .slots.compact .slot-name {
        font-size: calc(14px * var(--m3-font-scale, 1));
      }
      .slots.compact .slot-status {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      }
      .slot {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        min-height: 64px;
        padding: 10px 12px;
        border-radius: ${RADIUS.row}px;
        background: var(--t-tile);
        transition: background-color 0.3s ease, transform 0.2s ease, opacity 0.2s ease;
      }
      .slot.upcoming {
        background: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 5%, ${glassBackground});
      }
      .slot:active:not([aria-disabled="true"]) {
        transform: scale(0.97);
      }
      .slot-well {
        flex: none;
        width: 40px;
        height: 40px;
        display: grid;
        place-items: center;
        border-radius: ${RADIUS.squircle32}px;
        background: var(--t-well);
        color: var(--t-well-ink);
        --mdc-icon-size: 20px;
        transition: border-radius 0.45s var(--pc-spring), background-color 0.3s ease, color 0.3s ease;
      }
      .slot-well.done {
        border-radius: 0;
        clip-path: ${unsafeCSS(COOKIE_CLIP)};
        background: var(--pc-accent);
        color: var(--pc-accent-ink);
      }
      .sprung .slot-well,
      .sprung .well {
        animation: pop 0.6s var(--pc-spring);
      }
      @keyframes pop {
        0% { transform: scale(0.6); }
        100% { transform: scale(1); }
      }
      .slot-text,
      .tile-text,
      .food-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .slot-name,
      .tile-name,
      .row-name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .slot-status,
      .tile-status {
        font-size: calc(13px * (1 + var(--m3-font-scale, 1)) / 2);
        color: var(--t-tile-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .slot.upcoming .slot-status {
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .dim {
        opacity: 0.5;
      }

      /* ---- food */
      .food {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 10px;
        min-height: 48px;
        padding: 6px 8px 6px 12px;
        border-radius: ${RADIUS.row}px;
        background: var(--t-tile);
        transition: background-color 0.3s ease;
        user-select: none;
        -webkit-user-select: none;
      }
      .food-icon {
        flex: none;
        color: var(--t-well-ink);
        --mdc-icon-size: 20px;
      }
      .food-text {
        flex: 1 1 110px;
      }
      .food-amount,
      .food-reach {
        white-space: nowrap;
      }
      .food-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-left: auto;
      }
      .food-amount {
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .food-reach {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--t-tile-text);
      }
      .food.editing {
        flex-direction: column;
        align-items: stretch;
        flex-wrap: nowrap;
        gap: 10px;
        padding: 12px;
      }
      .food-edit-title {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--m3p-text, var(--primary-text-color));
        --mdc-icon-size: 20px;
      }
      .food-edit-title ha-icon {
        color: var(--t-well-ink);
      }
      .food-edit-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
      }
      .food-edit {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 8px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        min-width: 0;
      }
      .food-input {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--m3p-text, var(--primary-text-color));
      }
      .food-input input {
        flex: 1;
        width: 100%;
        min-width: 0;
        height: 40px;
        padding: 0 10px;
        border-radius: 12px;
        border: 1px solid color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 25%, transparent);
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: calc(15px * var(--m3-font-scale, 1));
        appearance: textfield;
      }
      .food-input input::-webkit-inner-spin-button {
        display: none;
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex: none;
        height: 32px;
        padding: 0 12px;
        border-radius: ${RADIUS.chip}px;
        background: color-mix(in srgb, var(--t) 18%, transparent);
        color: var(--m3p-text, var(--primary-text-color));
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 16px;
      }
      .chip.filled {
        background: var(--pc-accent);
        color: var(--pc-accent-ink);
      }

      /* ---- devices */
      .device {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 10px 10px 10px 12px;
        border-radius: ${RADIUS.row}px;
        background: var(--t-tile);
      }
      .dev-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .dev-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0;
        background: none;
      }
      .dev-icon {
        flex: none;
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        border-radius: 12px;
        background: var(--t-well);
        color: var(--t-well-ink);
        --mdc-icon-size: 20px;
      }
      .device.tone-neutral .dev-icon {
        background: color-mix(in srgb, var(--pc-accent) 20%, transparent);
        color: var(--pc-accent-text);
      }
      .dev-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .dev-name {
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dev-meta {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--t-tile-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dev-cam {
        flex: none;
        display: grid;
        place-items: center;
        width: 72px;
        height: 48px;
        padding: 0;
        overflow: hidden;
        border-radius: 12px;
        background: var(--t-well);
        color: var(--t-well-ink);
      }
      .dev-cam img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .dev-problems,
      .dev-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .chip.problem {
        background: color-mix(in srgb, var(--pc-error) 18%, transparent);
        color: var(--pc-error-text);
      }
      .dev-level {
        display: grid;
        grid-template-columns: minmax(0, auto) 1fr auto;
        align-items: center;
        gap: 10px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        --t: var(--pc-accent);
      }
      .dev-level-name {
        color: var(--t-tile-text);
        white-space: nowrap;
      }
      .dev-level-value {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
      }
      .food.tone-warn .chip.filled {
        background: var(--pc-warn);
        color: var(--pc-warn-ink);
      }

      /* ---- tiles */
      .grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .tile {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 12px;
        aspect-ratio: 1 / 1;
        min-height: 128px;
        /* Square on a phone; in a wide column a square tile stood 300px tall.
           A definite width keeps it filling its cell when the height caps. */
        width: 100%;
        max-height: 184px;
        min-width: 0;
        padding: 14px;
        border-radius: ${RADIUS.row + 4}px;
        background: var(--t-tile);
        transition: background-color 0.3s ease, transform 0.2s ease;
      }
      .tile:active:not([aria-disabled="true"]),
      .row:active:not([aria-disabled="true"]) {
        transform: scale(0.98);
      }
      .tile.wide {
        grid-column: 1 / -1;
        aspect-ratio: auto;
        min-height: 0;
        flex-direction: row;
        align-items: center;
      }
      .tile.wide .tile-top {
        display: contents;
      }
      .tile.wide .tile-bottom {
        display: contents;
      }
      .tile.wide .tile-text {
        flex: 1;
        order: 1;
      }
      .tile.wide .ring {
        order: 2;
      }
      .tile.wide .check {
        order: 3;
      }
      .tile-bottom {
        display: flex;
        align-items: flex-end;
        gap: 8px;
        min-width: 0;
      }
      .tile-bottom .tile-text {
        flex: 1;
      }

      /* ---- the check: "tap to tick off", without the words */
      .check {
        flex: none;
        width: 36px;
        height: 36px;
        display: grid;
        place-items: center;
        border-radius: 12px;
        background: color-mix(in srgb, var(--t) 16%, transparent);
        color: var(--t);
        --mdc-icon-size: 20px;
        transition: border-radius 0.45s var(--pc-spring), background-color 0.3s ease, color 0.3s ease,
          transform 0.45s var(--pc-spring);
      }
      .check.urgent {
        background: var(--t);
        color: var(--t-ink);
      }
      .check.urgent {
        border-radius: 16px;
      }
      .tile:hover:not([aria-disabled="true"]) .check,
      .row:hover:not([aria-disabled="true"]) .check {
        border-radius: 8px;
      }
      .tile:active:not([aria-disabled="true"]) .check,
      .row:active:not([aria-disabled="true"]) .check {
        border-radius: 8px;
        transform: scale(0.92);
      }
      .sprung .check {
        background: var(--pc-accent);
        color: var(--pc-accent-ink);
        animation: pop 0.6s var(--pc-spring);
      }
      .tile-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
      }
      .well {
        flex: none;
        width: 44px;
        height: 44px;
        display: grid;
        place-items: center;
        border-radius: ${RADIUS.squircle44}px;
        background: var(--t-well);
        color: var(--t-well-ink);
        --mdc-icon-size: 22px;
        transition: background-color 0.3s ease, color 0.3s ease;
      }
      .ring {
        position: relative;
        flex: none;
        width: ${RING_SIZE}px;
        height: ${RING_SIZE}px;
      }
      .ring svg {
        display: block;
      }
      .ring-label {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        /* The ring keeps its 44px. */
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1) * 0.85));
        font-weight: 600;
        letter-spacing: -0.2px;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
        color: var(--t);
        --mdc-icon-size: 18px;
      }
      .ring-track {
        fill: none;
        stroke: color-mix(in srgb, var(--t) 22%, transparent);
        stroke-width: ${RING_STROKE}px;
        stroke-linecap: round;
      }
      .ring-fill {
        fill: none;
        stroke: var(--t);
        stroke-width: ${RING_STROKE}px;
        stroke-linecap: round;
        stroke-linejoin: round;
        transition: stroke 0.3s ease;
      }
      .tile .bar {
        margin-top: 6px;
      }

      /* ---- interval rows */
      .row {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 14px;
        border-radius: ${RADIUS.row}px;
        background: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 5%, ${glassBackground});
        transition: transform 0.2s ease;
      }
      .row.tone-error {
        background: var(--t-tile);
      }
      .row-body {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .row-head {
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .row-name {
        flex: 1;
      }
      .row-when {
        flex: none;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--t-text);
      }
      .row.tone-accent .row-when {
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .row-meta {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .bar {
        display: flex;
        gap: 4px;
        height: 6px;
      }
      .bar-fill {
        flex: none;
        display: block;
        height: 100%;
        border-radius: 3px;
        background: var(--t);
        transition: width 0.8s var(--pc-spring);
      }
      .bar-track {
        position: relative;
        flex: 1;
        min-width: 6px;
        border-radius: 3px;
        background: color-mix(in srgb, var(--t) 22%, transparent);
      }
      .bar-track::after {
        content: "";
        position: absolute;
        right: 1px;
        top: 50%;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--t);
        transform: translateY(-50%);
      }

      @media (prefers-reduced-motion: reduce) {
        .mood-happy .head .m3-icon-swatch ha-icon,
        .sprung .slot-well,
        .sprung .well,
        .sprung .check {
          animation: none;
        }
        .check {
          transition: none;
        }
        .slot,
        .slot-well,
        .tile,
        .row,
        .ring-fill,
        .bar-fill,
        .icon-btn,
        .food {
          transition: none;
        }
      }

      /* A half column: one feeding, one task per line, and a task's check
         beside its icon with the text on the line below. */
      @container (max-width: 260px) {
        .card-inner .slots,
        .card-inner .grid {
          grid-template-columns: minmax(0, 1fr);
        }
        .card-inner .slot {
          min-height: 56px;
        }
        .card-inner .tile:not(.wide) {
          aspect-ratio: auto;
          min-height: 0;
        }
        .card-inner .tile.wide,
        .card-inner .row {
          flex-wrap: wrap;
          justify-content: space-between;
          gap: 10px;
          padding: 12px;
        }
        .card-inner .tile.wide .tile-text,
        .card-inner .row-body {
          order: 4;
          flex: 1 1 100%;
        }
        .card-inner .row-head {
          flex-wrap: wrap;
          gap: 0 8px;
        }
        .card-inner .row-name {
          flex: 1 1 100%;
          white-space: normal;
        }
        .card-inner .food {
          padding: 8px 10px;
        }
        .card-inner .food-actions {
          flex: 1 1 100%;
          margin-left: 0;
          justify-content: space-between;
        }
        .card-inner .food-actions .chip {
          padding-inline: 10px;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-pet-card": M3PetCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-pet-card",
  name: "M3 Pet Card",
  description: "Looking after a cat, a dog or any pet: today's feedings, daily chores as rings, occasional ones as bars, the food stock and notifications set up in the card.",
  preview: true,
});
