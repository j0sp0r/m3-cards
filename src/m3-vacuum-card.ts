import { LitElement, html, css, nothing, svg, unsafeCSS, type PropertyValues } from "lit";
import { ScrollReveal, easeAndReveal } from "./shared/scroll-reveal";
import { standing } from "./shared/leaving";
import { stateFill, stateRadius } from "./shared/state-shape";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HaActionConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3VacuumCardConfig,
  VacuumBlock,
  VacuumSecondaryAction,
} from "./types";
import {
  DEFAULT_VACUUM_ICON,
  DEFAULT_VACUUM_RADIUS,
  VACUUM_CHIP_GAP,
  VACUUM_CHIP_HEIGHT,
  VACUUM_CHIP_RADIUS,
  VACUUM_MAP_CHIP_RADIUS,
  VACUUM_MAP_HEIGHT,
  VACUUM_MEDIUM_MAP_HEIGHT,
  VACUUM_MAP_MAX_ZOOM,
  VACUUM_MAP_RADIUS,
  VACUUM_MAP_SAMPLE_PX,
  VACUUM_CLEAN_MODE_ICONS,
  VACUUM_MODE_ROW_HEIGHT,
  VACUUM_MODE_ROW_RADIUS,
  VACUUM_PICK_OPTION_HEIGHT,
  VACUUM_PICK_OPTION_RADIUS,
  VACUUM_PICK_SHEET_RADIUS,
  VACUUM_MAX_CHIPS,
  VACUUM_BATTERY_HEIGHT,
  VACUUM_BATTERY_LOW,
  VACUUM_BATTERY_OK,
  STATUS_PILL_TINT,
  VACUUM_BATTERY_RADIUS,
  VACUUM_ICON_TINT,
  VACUUM_OPTIMISTIC_MS,
  VACUUM_PENDING_OPACITY,
  VACUUM_PRIMARY_HEIGHT,
  VACUUM_PRIMARY_RADIUS,
  VACUUM_PRIMARY_RADIUS_PAUSED,
  VACUUM_ROOM_HEIGHT,
  VACUUM_ROOM_RADIUS,
  VACUUM_ROOM_RADIUS_ACTIVE,
  VACUUM_SECONDARY_RADIUS,
  VACUUM_SECONDARY_TINT,
  VACUUM_SECONDARY_WIDTH,
  CARD_VERSION,
  VACUUM_CAMERA_MAP_ACTIVE_MS,
  VACUUM_CAMERA_MAP_IDLE_MS,
  VACUUM_WAVE_AMPLITUDE,
  VACUUM_WAVE_AMPLITUDE_LERP,
  VACUUM_WAVE_GAP,
  VACUUM_WAVE_PHASE_SPEED,
  VACUUM_WAVE_STROKE,
  VACUUM_ROOM_ICON,
  VACUUM_SPLIT_MORE_WIDTH,
  VACUUM_SPLIT_RADIUS_INNER,
  VACUUM_SPLIT_RADIUS_OUTER,
  VACUUM_WAVE_SVG_HEIGHT,
  VACUUM_WAVE_WAVELENGTH,
} from "./const";
import { FrameClock, buildWavePath, lerpStep } from "./shared/wave";
import { VisibleTicker } from "./shared/visible-ticker";
import { localize, type TranslationKey, localizeConfigError } from "./localize";
import { formatNumber } from "./shared/formatting";
import { PanZoom, type PanZoomState, PAN_ZOOM_IDENTITY } from "./shared/pan-zoom";
import { contentInset, insetCss } from "./shared/image-crop";
import { acknowledgeReminder, reminderStates } from "./shared/vacuum-reminders";
import { stopSwipe } from "./shared/swipe";
import { activateOnKey } from "./shared/a11y";
import { RADIUS, TINT } from "./shared/tokens";
import { STANDARD_EASING, isReducedMotion, shouldAnimate } from "./shared/animation";
import { springTransition } from "./shared/motion";
import {
  renderLevelSlider,
  levelSliderStyles,
  type LevelStep,
} from "./shared/level-slider";
import { homePath, foldHides, readCollapsed, writeCollapsed, type CollapseTarget, foldOnIdle } from "./shared/collapse-state";
import { foldArrowStyles, renderFoldArrow } from "./shared/fold-arrow";
import { foldMark, foldReading } from "./shared/folded-row";
import {
  ChipRowController,
  chipButtonsStyles,
  renderChipButtons,
  chipConditionEntities,
} from "./shared/chip-buttons";
import { DetailCardController } from "./shared/detail-card";
import {
  popupCardStyles,
  renderPopupDialog,
  shouldCloseOnBackdropClick,
  syncDialogOpenState,
  type PopupCardHandle,
} from "./shared/popup-card";
import { runHaAction, isActionable } from "./shared/actions";
import { TapHoldGesture } from "./shared/gestures";
import { findStateRule } from "./shared/state-rules";
import { glassCardClass, glassCardStyles, renderMissingEntity } from "./shared/glass-card";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { foregroundOn, resolveCommonColors, resolveThemeColor, tintOn, inkOn, tintInk } from "./shared/color-config";
import { hassChangeMatters, listEntities } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import {
  OptimisticActivity,
  activityColor,
  activityIcon,
  discoverVacuum,
  fanSpeedKey,
  isVacuumError,
  optimisticActivity,
  primaryIntent,
  supportsFeature,
  resolveActivity,
  type DiscoveredVacuum,
  type VacuumActivity,
  vacuumProgress,
} from "./shared/vacuum";
import { openEntityDetail } from "./shared/entity-detail";
import { pickEntity } from "./shared/stub-entity";
import { opensInSheet, unfoldInSheet } from "./shared/expand-sheet";

/** The small actions beside Start, in the row and in the split button's menu. */
type SecondaryButton = Exclude<VacuumSecondaryAction, "rooms">;
const SECONDARY_SPEC: Record<SecondaryButton, { icon: string; key: TranslationKey }> = {
  return_to_base: { icon: "mdi:home-import-outline", key: "vacuum_return" },
  locate: { icon: "mdi:map-marker-radius-outline", key: "vacuum_locate" },
  stop: { icon: "mdi:stop", key: "vacuum_stop" },
};

/**
 * A Material 3 control surface for a robot vacuum.
 *
 * Built against the Roborock integration but not tied to it: everything
 * beyond `vacuum.start`/`pause`/`return_to_base`/`locate` and the entity's own
 * `fan_speed_list` is discovered on the device and simply left out when it is
 * not there, so a Valetudo or Dreame vacuum gets the header, the buttons and
 * the suction row and nothing it cannot support.
 *
 * The one thing worth knowing before reading further: **the integration polls
 * every 30 seconds and pushes nothing.** Every control on this card therefore
 * paints the state it just asked for and reconciles on the next poll — see
 * `OptimisticActivity` in shared/vacuum.ts. Without that, every button feels
 * broken for half a minute.
 */
console.info(
  `%c M3-VACUUM-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #5dcaa5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #5dcaa5; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

@customElement("m3-vacuum-card")
export class M3VacuumCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3VacuumCardConfig;
  private readonly _frameClock = new FrameClock();
  /** Bumped when the optimistic state expires, to force one more render. */
  @state() private _tick = 0;
  @state() private _fanPressed = false;

  // ---- the progress wave, as on the printer card -----------------------------
  // Out of Lit's reactive state on purpose: the frame loop writes one path
  // attribute rather than rendering the whole card, map and all, sixty times
  // a second. Only the measured width renders.
  @state() private _waveWidth = 0;
  private _waveObserver?: ResizeObserver;
  private _waveObserved?: Element;
  private _wavePhase = 0;
  private _waveAmplitude = VACUUM_WAVE_AMPLITUDE;
  /** Full height while cleaning, flat while paused. */
  private _waveTarget = VACUUM_WAVE_AMPLITUDE;
  private _waveDrawn = false;
  private _waveGeom?: { end: number; mid: number };
  private _waveTicker = new VisibleTicker(this, () => this._tickWave());
  private _waveTicking = false;
  /**
   * What the card last asked for, shown until the 30-second poll catches up.
   * Without it a drag snaps back to the old value a moment after releasing.
   */
  @state() private _fanOptimistic?: string;
  @state() private _selectOptimistic: Record<string, string> = {};
  /** The step under the finger on one of the sliders, not sent yet. */
  @state() private _slidePreview?: { id: string; value: string };
  @state() private _pressedSelect?: string;
  @state() private _folded = false;
  /** Areas picked for the next run. Cleared once it is sent. */
  @state() private _selectedRooms: string[] = [];
  /** `start_button: split`: the menu under the start button is open. */
  @state() private _startMenuOpen = false;
  /** What Start would have done when the menu opened; once that changes, it closes. */
  private _startMenuIntent?: string;
  /** The list the menu was opened with, for as long as it is folding away. */
  private _startMenuShown?: ReturnType<M3VacuumCard["_startMenu"]>;
  @state() private _pressedChip?: string;
  @state() private _popupOpen = false;
  @state() private _popupCardEl?: HTMLElement & PopupCardHandle;
  private _popupOpenedAt = 0;
  private readonly _popupCard = new DetailCardController();
  /** Only ever off identity inside the map dialog; the card's own map is flat. */
  @state() private _mapView: PanZoomState = { ...PAN_ZOOM_IDENTITY };
  @state() private _mapOpen = false;
  /** The select whose options are being picked, while the menu is open. */
  @state() private _picker?: { entityId: string; title: string; prefix: string };
  private _mapOpenedAt = 0;
  /** `object-view-box` cropping the map to its floor plan, and the src it is for. */
  @state() private _mapInset?: string;
  private _mapInsetFor?: string;
  private _mapPanZoom = this._makePanZoom(VACUUM_MAP_MAX_ZOOM);

  /** `map_max_zoom`: how far the enlarged map's pinch may go. */
  private _makePanZoom(max: number): PanZoom {
    return new PanZoom({
      max,
      onChange: (view) => {
        this._mapView = view;
      },
    });
  }
  private _chipGestures = new TapHoldGesture();
  /** Edge hints, smart widths and sliding labels on the free-button row,
   * shared with the chip-buttons card. */
  private _chipRow = new ChipRowController();
  private _selectTimers: Record<string, number> = {};
  /** The speed to return to when "mop only" is switched back off. */
  private _lastRealSpeed?: string;

  private _optimistic = this._makeOptimistic(VACUUM_OPTIMISTIC_MS);
  private _optimisticMs = VACUUM_OPTIMISTIC_MS;
  private _maxZoom = VACUUM_MAP_MAX_ZOOM;

  /** `optimistic_timeout`: how long a tapped state waits for the integration. */
  private _makeOptimistic(ms: number): OptimisticActivity {
    return new OptimisticActivity(ms, () => {
      this._tick++;
    });
  }
  private _discovered?: DiscoveredVacuum;
  private _discoveredFor?: string;
  private _fanSettle?: number;
  /** Refetch key and timer for a camera map, which has no timestamp state. */
  @state() private _mapFrame = 0;
  private _mapTimer?: number;
  private _mapTimerMs = 0;

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-vacuum-card-editor"));
    return document.createElement("m3-vacuum-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass: HomeAssistant): M3VacuumCardConfig {
    const entity = pickEntity(hass, { domains: ["vacuum"] });
    return { type: "custom:m3-vacuum-card", entity };
  }

  public setConfig(config: M3VacuumCardConfig): void {
    if (!config.entity) return this.askFor("entity");
    if (!config.entity.startsWith("vacuum.")) {
      throw new Error("m3-vacuum-card: " + localizeConfigError("config_vacuum_entity_required", this.hass));
    }
    this._config = config;
    // A different vacuum means a different device; drop what was found for the
    // old one rather than mixing two robots' entities.
    this._discovered = undefined;
    this._discoveredFor = undefined;
    this._optimistic.clear();
    const ms = config.optimistic_timeout && config.optimistic_timeout > 0 ? config.optimistic_timeout : VACUUM_OPTIMISTIC_MS;
    if (ms !== this._optimisticMs) {
      this._optimisticMs = ms;
      this._optimistic = this._makeOptimistic(ms);
    }
    const zoom = config.map_max_zoom && config.map_max_zoom >= 1 ? config.map_max_zoom : VACUUM_MAP_MAX_ZOOM;
    if (zoom !== this._maxZoom) {
      this._maxZoom = zoom;
      this._mapPanZoom = this._makePanZoom(zoom);
    }
    this._folded = config.collapsible ? readCollapsed(this.hass, this._foldTarget) : false;
  }

  public getCardSize(): number {
    return 5;
  }

  public getGridOptions(): LovelaceGridOptions {
    const layout = this._config?.layout;
    if (layout === "tile") return { columns: 6, rows: 3, min_columns: 4, min_rows: 2 };
    if (layout === "compact") return { columns: 6, rows: "auto", min_columns: 4 };
    if (layout === "row") return { columns: 12, rows: "auto", min_columns: 6 };
    if (layout === "medium") return { columns: 12, rows: "auto", min_columns: 6 };
    return { columns: 12, min_columns: 6, min_rows: 4 };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._chipRow.disconnect();
    this._optimistic.clear();
    this._popupCard.reset();
    if (this._fanSettle) clearTimeout(this._fanSettle);
    this._stopMapTimer();
    this._setWaveTicking(false);
    this._waveObserver?.disconnect();
    this._waveObserved = undefined;
    for (const t of Object.values(this._selectTimers)) clearTimeout(t);
    this._selectTimers = {};
    // The guesses go with their timers, or a card shown again keeps them for good.
    this._selectOptimistic = {};
    this._fanOptimistic = undefined;
    this._fanSettle = undefined;
    this._slidePreview = undefined;
    this._closeStartMenu();
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hass || !this._config) return;
    if (changed.has("hass")) this._dropConfirmedGuesses();
    // Whatever takes the menu's ground away closes it: a run that starts, a
    // vacuum that drops out, rooms picked on the card, the card folding up.
    if (this._startMenuOpen) {
      const { activity } = this._activity();
      const supported = this.hass.states[this._config.entity]?.attributes?.supported_features as number | undefined;
      if (activity === "unavailable" || this._folded || this._selectedRooms.length || primaryIntent(activity, supported) !== this._startMenuIntent) {
        this._closeStartMenu();
      }
    }
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, this._watched());
  }

  /**
   * Every entity the card reads, in one place, for `shouldUpdate`.
   *
   * Under-declaring here is the documented hazard of `hassChangeMatters`: what
   * is missing simply stops reacting. This list was short enough to hide it —
   * the vacuum entity itself changes on every poll, so everything else looked
   * like it was updating when it was only riding along thirty seconds late.
   * The map, which gets a new picture every few seconds while the robot is
   * out, and a reminder's counter, which nothing else touches, were the two
   * that showed.
   */
  private _watched(): (string | undefined)[] {
    const d = this._entities();
    return [
      this._config?.entity,
      this._entity("map_entity", "map"),
      d?.progress,
      d?.area,
      d?.time,
      d?.status,
      d?.currentRoom,
      d?.vacuumError,
      d?.dockError,
      d?.mopDryingRemaining,
      d?.lastCleanEnd,
      d?.mopMode,
      d?.mopIntensity,
      d?.cleaningMode,
      d?.emptyMode,
      d?.selectedMap,
      ...Object.values(d?.binary ?? {}),
      ...Object.values(d?.switches ?? {}),
      ...Object.values(d?.totals ?? {}),
      ...(this._config?.reminders ?? []).map((r) => r.counter_entity),
      ...listEntities(this._config?.buttons),
      ...chipConditionEntities(this._config?.buttons),
    ];
  }

  private get _foldTarget(): CollapseTarget {
    return {
      entity: this._config?.collapse_state_entity,
      // Keyed on the vacuum, so two cards for the same robot on one view share
      // a fold — which is what someone expects when they collapse one.
      storageKey: `m3-vacuum-folded:${homePath(this)}:${this._config?.entity ?? ""}`,
      defaultCollapsed: this._config?.default_collapsed,
      memory: this._config?.collapse_memory,
      always: opensInSheet(this._config),
    };
  }

  private _wasBusy?: boolean;

  private _toggleFold = (e: Event): void => {
    e.stopPropagation();
    if (unfoldInSheet(this)) return;
    // Measured before the change, so the card can ease from it once the
    // folded or opened layout has rendered.
    const inner = this.renderRoot.querySelector(".card-inner") as HTMLElement | null;
    const before = inner?.offsetHeight ?? 0;
    const stood = standing(inner);
    this._folded = !this._folded;
    writeCollapsed(this.hass, this._foldTarget, this._folded);
    const opening = !this._folded;
    void this.updateComplete.then(() =>
      easeAndReveal(this._reveal, inner, before, opening, {
        animate: shouldAnimate(this._config?.animation),
        before: stood,
        scroll: this._config?.scroll_on_expand === true,
        duration: this._config?.scroll_duration,
      }),
    );
  };

  private _reveal = new ScrollReveal(this);

  protected updated(): void {
    this._chipRow.sync(this.renderRoot);
    this._syncWave();
    this._syncMapTimer();
    this._maybeSyncPopupCard();
    if (this._popupCardEl && this.hass) this._popupCardEl.hass = this.hass;
    // Two dialogs live in this shadow root — the configured popup and the
    // enlarged map. Each is addressed by its own selector; a bare
    // `querySelector("dialog")` would find whichever the render put first and
    // then open the wrong one.
    syncDialogOpenState(
      this.renderRoot?.querySelector("dialog:not(.map-dialog)") as HTMLDialogElement | null,
      this._popupOpen,
    );
    syncDialogOpenState(
      this.renderRoot?.querySelector("dialog.map-dialog") as HTMLDialogElement | null,
      this._mapOpen,
    );
    syncDialogOpenState(
      this.renderRoot?.querySelector("dialog.pick-dialog") as HTMLDialogElement | null,
      this._picker !== undefined,
    );
    if (!this._config?.collapsible) return;
    // An entity-backed fold can be changed from another dashboard or by an
    // automation, so it is re-read rather than only written on a tap.
    const wanted = readCollapsed(this.hass, this._foldTarget);
    if (wanted !== this._folded) this._folded = wanted;
    {
      const { activity } = this._activity();
      const busy = activity === "cleaning" || activity === "returning";
      if (foldOnIdle(this._config?.fold_when_idle, this._wasBusy, busy, this._folded)) {
        this._folded = true;
        writeCollapsed(this.hass, this._foldTarget, true);
      }
      this._wasBusy = busy;
    }
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private get _t() {
    return (key: TranslationKey): string => localize(key, this._language);
  }

  /**
   * Companion entities, cached per vacuum. The walk is over the whole entity
   * registry, so doing it on every `hass` tick would be wasteful — and the
   * result only changes when the device's entities do, which is a restart.
   */
  private _entities(): DiscoveredVacuum | undefined {
    const entity = this._config?.entity;
    if (!entity || !this.hass) return undefined;
    if (this._discoveredFor !== entity || !this._discovered) {
      this._discovered = discoverVacuum(this.hass, entity);
      this._discoveredFor = entity;
    }
    return this._discovered;
  }

  /** An explicit override always wins over what was found on the device. */
  private _entity(
    override: keyof M3VacuumCardConfig,
    found: keyof DiscoveredVacuum,
  ): string | undefined {
    const explicit = this._config?.[override];
    if (typeof explicit === "string" && explicit) return explicit;
    const value = this._entities()?.[found];
    return typeof value === "string" ? value : undefined;
  }

  // ---- actions --------------------------------------------------------------

  /** `undo` takes back what was painted ahead of a call that then fails. */
  private _call(service: string, data: Record<string, unknown> = {}, undo?: () => void): void {
    this.hass?.callService("vacuum", service, { entity_id: this._config!.entity, ...data })?.catch(() => {
      // Home Assistant has said why; the card goes back to what is true.
      undo?.();
      this.requestUpdate();
    });
  }

  private readonly _undoActivity = (): void => this._optimistic.clear();

  /**
   * Runs a command and paints its outcome immediately.
   *
   * The order matters: the optimistic state is set *before* the service call,
   * so the button has already changed by the time the websocket round-trip
   * starts. Setting it afterwards would put a frame of the old state on screen.
   */
  private _command(intent: "start" | "pause" | "resume" | "return" | "stop"): void {
    const current = this._activity().activity;
    this._optimistic.set(optimisticActivity(intent, current));
    this.requestUpdate();
    switch (intent) {
      case "start":
      case "resume":
        this._call("start", {}, this._undoActivity);
        break;
      case "pause":
        this._call("pause", {}, this._undoActivity);
        break;
      case "return":
        this._call("return_to_base", {}, this._undoActivity);
        break;
      case "stop":
        this._call("stop", {}, this._undoActivity);
        break;
    }
  }

  /**
   * Sets the speed and shows it at once. The poll is 30 seconds away, and a
   * slider that springs back to where it was is worse than no slider.
   */
  private _setFanSpeed(speed: string): void {
    this._fanOptimistic = speed;
    if (this._fanSettle) clearTimeout(this._fanSettle);
    this._fanSettle = setTimeout(() => {
      this._fanOptimistic = undefined;
      this._fanSettle = undefined;
    }, VACUUM_OPTIMISTIC_MS) as unknown as number;
    this._call("set_fan_speed", { fan_speed: speed }, () => {
      this._fanOptimistic = undefined;
    });
  }

  private _fireMoreInfo(entityId: string | undefined): void {
    openEntityDetail(this, entityId);
  }

  // ---- state ----------------------------------------------------------------

  private _activity(): { activity: VacuumActivity; pending: boolean; actual: VacuumActivity } {
    const state = this.hass?.states[this._config!.entity];
    const actual = resolveActivity(state?.state);
    const resolved = this._optimistic.resolve(actual);
    return { ...resolved, actual };
  }

  /**
   * The status line's text. The integration's own `status` sensor is preferred
   * when it exists — it says "Emptying dustbin" where the vacuum entity only
   * says "docked" — and the generic state is the fallback for everything else.
   */
  private _statusText(activity: VacuumActivity, pending: boolean): string {
    // A configured rule wins over everything, including the status sensor:
    // it is the only way a brand this card has never seen gets a line a
    // person can read, and the only way to override one it got wrong.
    const rule = this._stateRule();
    if (rule?.label && !pending) return rule.label;

    if (pending) {
      // Mid-command the status sensor still describes the old state, so the
      // generic label is the honest one to show.
      return this._t(`vacuum_${activity}` as TranslationKey);
    }
    const statusEntity = this._entity("status_entity", "status");
    const statusRaw = statusEntity ? this.hass?.states[statusEntity]?.state : undefined;
    if (statusRaw && statusRaw !== "unknown" && statusRaw !== "unavailable") {
      const localised = this.hass?.formatEntityState?.(this.hass.states[statusEntity!]);
      if (localised) return localised;
    }
    return this._t(`vacuum_${activity}` as TranslationKey);
  }

  private _stateRule() {
    const raw = this.hass?.states[this._config!.entity]?.state ?? "";
    return findStateRule(this._config?.states, raw, undefined);
  }

  private _battery(): { level?: number; charging: boolean } {
    const state = this.hass?.states[this._config!.entity];
    // `battery_level` on the vacuum entity was deprecated in favour of a
    // separate sensor, so both are read and whichever exists wins.
    const attr = state?.attributes.battery_level;
    let level = typeof attr === "number" ? attr : undefined;
    if (level === undefined) {
      const found = Object.keys(this.hass?.states ?? {}).find(
        (e) =>
          e.startsWith("sensor.") &&
          this.hass!.states[e].attributes.device_class === "battery" &&
          (this.hass!.entities as Record<string, { device_id?: string | null }> | undefined)?.[e]
            ?.device_id === this._entities()?.deviceId,
      );
      const value = found ? parseFloat(this.hass!.states[found].state) : NaN;
      if (!isNaN(value)) level = value;
    }
    const chargingEntity = this._entities()?.binary.charging;
    const charging =
      (chargingEntity ? this.hass?.states[chargingEntity]?.state === "on" : false) ||
      this._activity().activity === "docked";
    return { level, charging };
  }

  private _batteryColor(level: number | undefined): string {
    if (level === undefined) return "var(--secondary-text-color)";
    if (level > VACUUM_BATTERY_OK) return activityColor("docked");
    if (level > VACUUM_BATTERY_LOW) return activityColor("paused");
    return activityColor("error");
  }

  /**
   * The battery pill as every status pill is drawn: tinted from the card's
   * accent while the battery is fine, so it matches the appliance cards'
   * pills beside it; from the warning colour once it runs low, because then
   * the colour is the message.
   */
  private _batteryPillStyle(level: number): string {
    const base = level > VACUUM_BATTERY_OK ? this._accent(this._activity().activity) : this._batteryColor(level);
    const bg = tintOn(this, base, undefined, STATUS_PILL_TINT);
    return `background: ${bg}; color: ${foregroundOn(base, bg, 4.5, this)};`;
  }

  private _batteryIcon(level: number | undefined, charging: boolean): string {
    if (charging) return "mdi:battery-charging";
    if (level === undefined) return "mdi:battery-unknown";
    const step = Math.max(0, Math.min(10, Math.round(level / 10))) * 10;
    return step >= 100 ? "mdi:battery" : step <= 0 ? "mdi:battery-outline" : `mdi:battery-${step}`;
  }

  // ---- render ---------------------------------------------------------------

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const state = this.hass.states[this._config.entity];
    if (!state) return renderMissingEntity(this._config.entity);

    const { activity, pending } = this._activity();
    const unavailable = activity === "unavailable";
    const colors = resolveCommonColors(this._config);
    // A configured accent pins the card to one colour; without one the state
    // is the colour, which is the whole point of the header.
    const accent = this._accent(activity);
    const busy = activity === "cleaning" || activity === "returning";
    const radius = `${stateRadius(this._config, busy, DEFAULT_VACUUM_RADIUS)}px`;
    const fill = stateFill(this, this._config, busy, accent);
    // The state and the battery never fold. Start/Pause folds only when
    // `collapse_blocks` names `controls` — a card folded to its header then
    // looks like every other folded card. Of what is below, the fold hides
    // whatever the list names, and everything when it names nothing.
    const folded = !!this._config.collapsible && this._folded;
    const foldable = this._config.collapse_blocks;
    const hidden = (block: VacuumBlock): boolean => foldHides(block, folded, foldable);
    // Cleared before the block draws, so a folded or finished bar leaves no
    // geometry behind for the frame loop to keep moving.
    this._waveGeom = undefined;

    const cardStyle = (() => {
      const iconBg = tintOn(this, accent, this._config!.accent_opacity, VACUUM_ICON_TINT);
      return (
        `--m3v-accent: ${accent}; --m3v-accent-fg: ${tintInk(this, accent, undefined, TINT.low)}; --m3v-icon-bg: ${iconBg}; ` +
        `--m3p-icon-bg: ${iconBg}; --m3p-icon-color: ${foregroundOn(accent, iconBg, 3, this)}; ` +
        `--m3v-ink: ${inkOn(accent, this)}; border-radius: ${radius};`
      );
    })();
    const innerStyle = `border-radius: ${radius};${
      fill || (colors.cardBackgroundCss ? ` background: ${colors.cardBackgroundCss};` : "")
    }`;
    const layout = this._config.layout;
    if (layout === "row" || layout === "tile" || layout === "medium" || layout === "compact") {
      return html`
        <ha-card class="layout-${layout} ${unavailable ? "unavailable" : activity === "error" ? "errored" : ""}" style=${cardStyle}>
          <div class="card-inner ${glassCardClass(this._config.glass_background)}" style=${innerStyle}>
            ${layout === "row"
              ? this._renderRowLayout(activity, pending)
              : layout === "tile"
                ? this._renderTileLayout(activity, pending)
                : layout === "compact"
                  ? this._renderCompactLayout(activity, pending)
                  : this._renderMediumLayout(activity, pending)}
          </div>
        </ha-card>
        ${this._renderPopup()} ${this._renderMapDialog()}
      `;
    }

    return html`
      <ha-card
        class=${unavailable ? "unavailable" : activity === "error" ? "errored" : ""}
        style=${(() => {
          const iconBg = tintOn(this, accent, this._config!.accent_opacity, VACUUM_ICON_TINT);
          // The shared header reads --m3p-icon-*, so the state colour is
          // handed over in the suite's own variables rather than in ours.
          return (
            `--m3v-accent: ${accent}; --m3v-accent-fg: ${tintInk(this, accent, undefined, TINT.low)}; --m3v-icon-bg: ${iconBg}; ` +
            `--m3p-icon-bg: ${iconBg}; --m3p-icon-color: ${foregroundOn(accent, iconBg, 3, this)}; ` +
            `--m3v-ink: ${inkOn(accent, this)}; border-radius: ${radius};`
          );
        })()}
      >
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)}"
          style=${`border-radius: ${radius};${
            fill || (colors.cardBackgroundCss ? ` background: ${colors.cardBackgroundCss};` : "")
          }`}
        >
          ${this._renderHeader(activity, pending)}
          ${hidden("progress") ? nothing : this._renderProgress(activity)}
          ${folded && foldable?.includes("controls") ? nothing : this._renderPrimaryRow(activity, pending)}
          ${hidden("map") ? nothing : this._renderMap()}
          ${hidden("rooms") ? nothing : this._renderRooms(unavailable)}
          ${hidden("fan_speed")
            ? nothing
            : this._renderFanSpeed(
                state.attributes.fan_speed_list as string[] | undefined,
                state.attributes.fan_speed as string | undefined,
                unavailable,
              )}
          ${hidden("mop")
            ? nothing
            : html`
                ${this._renderSelectScale(
                  "mop_intensity_entity",
                  "mopIntensity",
                  "vacuum_mop_intensity",
                  "vacuum_mop_",
                  this._config.show_mop_intensity,
                  unavailable,
                )}
                ${this._renderSelectScale(
                  "mop_mode_entity",
                  "mopMode",
                  "vacuum_mop_mode",
                  "vacuum_route_",
                  this._config.show_mop_mode ?? false,
                  unavailable,
                )}
              `}
          ${hidden("buttons") ? nothing : this._renderButtons(unavailable)}
          ${hidden("chips") ? nothing : this._renderChips()}
          <!-- Last, on purpose. It is the one control you set before sending
               the machine out and then leave alone, so it belongs under the
               things read at a glance rather than between two sliders that are
               nudged far more often. -->
          ${hidden("cleaning_mode") ? nothing : this._renderCleaningMode(unavailable)}
        </div>
      </ha-card>
      ${this._renderPopup()}
      ${this._renderMapDialog()}
      ${this._renderPickerDialog()}
    `;
  }

  // ---- compact layouts (#105 follow-up) ------------------------------------
  //
  // Three sizes from one card, as the waste card has: a row, a half-width
  // tile and a medium card with a small map. Each keeps the one action that
  // matters now in a large round button — start at the dock, pause while
  // cleaning, stop on the way home — and leaves the rest to the details.

  /** The battery level to show, or undefined where show_battery hides it. */
  private _shownBattery(): { level?: number; charging: boolean } {
    const battery = this._battery();
    const show = this._config!.show_battery ?? "always";
    // "not_full" goes by the number the pill would show, and ignores charging:
    // most robots keep reporting "charging" on the dock at 100 % (#105).
    const full = battery.level !== undefined && Math.round(battery.level) >= 100;
    const hide = show === "never" || (show === "not_full" && full);
    return { level: hide ? undefined : battery.level, charging: battery.charging };
  }

  private _batteryPill() {
    const { level, charging } = this._shownBattery();
    if (level === undefined) return nothing;
    return html`<div class="battery" style=${this._batteryPillStyle(level)} aria-label=${`${this._t("vacuum_battery")} ${Math.round(level)} %`}>
      <ha-icon icon=${this._batteryIcon(level, charging)}></ha-icon><span>${Math.round(level)} %</span>
    </div>`;
  }

  /** Start, pause, stop or resume as one round button; rounded square while busy. */
  private _roundPrimary(activity: VacuumActivity, pending: boolean) {
    const supported = this.hass!.states[this._config!.entity]?.attributes?.supported_features as number | undefined;
    // On the way home the one button stops it: a compact card has no second
    // row to put "Stop" in, and a dead button would leave nothing to press.
    const intent = activity === "returning" && supportsFeature(supported, "STOP") ? "stop" : primaryIntent(activity, supported);
    const label =
      intent === "pause" ? this._t("vacuum_pause") : intent === "stop" ? this._t("vacuum_stop") : intent === "resume" ? this._t("vacuum_resume") : this._t("vacuum_start");
    const icon = intent === "pause" ? "mdi:pause" : intent === "stop" ? "mdi:stop" : "mdi:play";
    const busy = activity === "cleaning" || activity === "returning";
    return html`<button
      class="round-primary ${busy ? "busy" : ""} ${pending ? "pending" : ""}"
      aria-label=${label}
      title=${label}
      ?disabled=${activity === "unavailable" || intent === "none"}
      @click=${(e: Event) => {
        e.stopPropagation();
        if (intent === "pause") this._command("pause");
        else if (intent === "stop") this._command("stop");
        else if (intent === "resume") this._command("resume");
        else this._command("start");
      }}
    >
      <ha-icon icon=${icon}></ha-icon>
    </button>`;
  }

  private _icon(activity: VacuumActivity): string {
    return this._config!.icon ?? this._stateRule()?.icon ?? activityIcon(activity) ?? DEFAULT_VACUUM_ICON;
  }

  private _name(): string {
    const cfg = this._config!;
    return cfg.name ?? (this.hass!.states[cfg.entity]?.attributes.friendly_name as string | undefined) ?? cfg.entity;
  }

  private _renderRowLayout(activity: VacuumActivity, pending: boolean) {
    return renderCardHeader({
      icon: this._icon(activity),
      name: this._name(),
      subtitle: this._statusText(activity, pending),
      onClick: () => this._headerTap(),
      right: html`<div class="row-trailing">${this._batteryPill()}${this._roundPrimary(activity, pending)}</div>`,
    });
  }

  private _renderTileLayout(activity: VacuumActivity, pending: boolean) {
    return html`
      <div class="tile" role="button" tabindex="0" @click=${() => this._headerTap()} @keydown=${activateOnKey(() => this._headerTap())}>
        <div class="tile-top">
          <div class="tile-well" m3-icon><ha-icon icon=${this._icon(activity)}></ha-icon></div>
          ${this._batteryPill()}
        </div>
        <div class="tile-bottom">
          <div class="tile-text">
            <div class="tile-name">${this._name()}</div>
            <div class="tile-status">${this._statusText(activity, pending)}</div>
          </div>
          ${this._roundPrimary(activity, pending)}
        </div>
      </div>
    `;
  }

  /**
   * Half width and short: the header, then start/pause, stop and home as a
   * connected button group (M3 Expressive) — outer corners round, inner ones
   * tight, the pressed button widening and rounding out. The battery leads
   * the status line, where it fits beside a half-width name.
   */
  private _renderCompactLayout(activity: VacuumActivity, pending: boolean) {
    const supported = this.hass!.states[this._config!.entity]?.attributes?.supported_features as number | undefined;
    const unavailable = activity === "unavailable";
    const intent = primaryIntent(activity, supported);
    const primaryLabel =
      intent === "pause" ? this._t("vacuum_pause") : intent === "resume" ? this._t("vacuum_resume") : this._t("vacuum_start");
    const primaryIcon = intent === "pause" ? "mdi:pause" : "mdi:play";
    const docked = activity === "docked";
    const { level } = this._shownBattery();
    const status = this._statusText(activity, pending);
    const busy = activity === "cleaning" || activity === "returning";
    const button = (cls: string, icon: string, label: string, disabled: boolean, run: () => void) => html`<button
      class="group-btn ${cls}"
      aria-label=${label}
      title=${label}
      ?disabled=${disabled}
      @click=${(e: Event) => {
        e.stopPropagation();
        run();
      }}
    >
      <ha-icon icon=${icon}></ha-icon>
    </button>`;
    return html`
      ${renderCardHeader({
        icon: this._icon(activity),
        name: this._name(),
        // The level first: it is short and always fits, where a long status
        // ("Wird geladen") would push it out of a half-width line as "10…".
        subtitle: level === undefined ? status : `${Math.round(level)} % · ${status}`,
        onClick: () => this._headerTap(),
      })}
      <div class="button-group ${pending ? "pending" : ""}" role="group">
        ${button(`main ${busy ? "busy" : ""}`, primaryIcon, primaryLabel, unavailable || intent === "none", () => {
          if (intent === "pause") this._command("pause");
          else if (intent === "resume") this._command("resume");
          else this._command("start");
        })}
        ${supportsFeature(supported, "STOP")
          ? button("", "mdi:stop", this._t("vacuum_stop"), unavailable || docked, () => this._command("stop"))
          : nothing}
        ${supportsFeature(supported, "RETURN_HOME")
          ? button("", "mdi:home-import-outline", this._t("vacuum_return"), unavailable || docked || activity === "returning", () => this._command("return"))
          : nothing}
      </div>
    `;
  }

  private _renderMediumLayout(activity: VacuumActivity, pending: boolean) {
    const supported = this.hass!.states[this._config!.entity]?.attributes?.supported_features as number | undefined;
    const home = activity !== "docked" && this._secondarySupported("return_to_base", supported);
    const map = this._renderMap(VACUUM_MEDIUM_MAP_HEIGHT);
    return html`
      ${this._renderHeader(activity, pending)}
      <div class="medium-body ${map === nothing ? "no-map" : ""}">
        ${map}
        <div class="medium-actions">
          ${this._roundPrimary(activity, pending)}
          ${home ? this._renderSecondary("return_to_base", activity === "unavailable") : nothing}
        </div>
      </div>
    `;
  }

  /**
   * The suite's own header, not a private one.
   *
   * Seventeen other cards draw this shape through `renderCardHeader`, and a
   * vacuum has no reason to be the eighteenth with its own 46px swatch two
   * pixels off everyone else's. The state colour arrives through the same
   * `--m3p-icon-*` variables every other card sets, and the battery chip and
   * the fold arrow go in its trailing slot.
   */
  private _renderHeader(activity: VacuumActivity, pending: boolean) {
    const cfg = this._config!;
    const state = this.hass!.states[cfg.entity];
    const name = cfg.name ?? state.attributes.friendly_name ?? cfg.entity;
    // show_battery (#105): "never", or "not_full" — hidden at 100 %.
    const { level, charging } = this._shownBattery();

    const folded = cfg.collapsible === true && this._folded;
    const accent = this._accent(activity);
    const trailing = html`
      ${level === undefined
        ? nothing
        : folded && level > VACUUM_BATTERY_LOW
          ? foldReading(String(Math.round(level)), "%")
          : html`
              <div
                class="battery"
                style=${this._batteryPillStyle(level)}
                aria-label=${`${this._t("vacuum_battery")} ${Math.round(level)} %`}
              >
                <ha-icon icon=${this._batteryIcon(level, charging)}></ha-icon>
                <span>${Math.round(level)} %</span>
              </div>
            `}
      ${cfg.collapsible
        ? renderFoldArrow({ folded: this._folded, host: this, label: name, onToggle: this._toggleFold })
        : nothing}
    `;

    return renderCardHeader({
      icon: cfg.icon ?? this._stateRule()?.icon ?? activityIcon(activity) ?? DEFAULT_VACUUM_ICON,
      name,
      subtitle: this._statusText(activity, pending),
      mark: !cfg.collapsible
        ? undefined
        : activity === "unavailable"
          ? foldMark(this, "off")
          : activity === "error"
            ? foldMark(this, "attention", accent)
            : activity === "cleaning" || activity === "returning"
              ? foldMark(this, "running", accent)
              : undefined,
      onClick: () => this._headerTap(),
      right: trailing,
    });
  }

  private _renderPrimaryRow(activity: VacuumActivity, pending: boolean) {
    const cfg = this._config!;
    const unavailable = activity === "unavailable";
    const supported = this.hass!.states[cfg.entity]?.attributes?.supported_features as
      | number
      | undefined;
    const intent = primaryIntent(activity, supported);
    const roomCount = this._selectedRooms.length;
    if (roomCount > 0) {
      const roomLabel =
        roomCount === 1
          ? this._t("vacuum_clean_one_room")
          : this._t("vacuum_clean_rooms").replace("{n}", String(roomCount));
      return html`
        <div class="primary-row">
          <button
            class="primary"
            style=${`border-radius: ${VACUUM_PRIMARY_RADIUS}px;`}
            ?disabled=${unavailable}
            @click=${() => this._cleanRooms()}
          >
            <ha-icon icon="mdi:play"></ha-icon>
            <span>${roomLabel}</span>
          </button>
          <button
            class="secondary"
            aria-label=${this._t("vacuum_rooms_none")}
            title=${this._t("vacuum_rooms_none")}
            @click=${() => {
              this._selectedRooms = [];
            }}
          >
            <ha-icon icon="mdi:close"></ha-icon>
          </button>
        </div>
      `;
    }

    const label =
      intent === "pause"
        ? this._t("vacuum_pause")
        : intent === "stop"
          ? this._t("vacuum_stop")
          : intent === "resume"
            ? this._t("vacuum_resume")
            : this._t("vacuum_start");
    const icon =
      intent === "pause" ? "mdi:pause" : intent === "stop" ? "mdi:stop" : "mdi:play";

    // Paused morphs rounder: the shape carries the state, so the button still
    // reads as "held" at a glance from across the room.
    const radius = activity === "paused" ? VACUUM_PRIMARY_RADIUS_PAUSED : VACUUM_PRIMARY_RADIUS;
    const secondary = (cfg.secondary_actions ?? (["return_to_base", "locate"] as VacuumSecondaryAction[]))
      .filter((action): action is SecondaryButton => action !== "rooms" && this._secondarySupported(action, supported))
      .slice(0, 2);
    // Split only when the arrow has something to offer: a menu that opens on
    // nothing is a button with nothing behind it.
    const offered = cfg.start_button === "split" ? this._startMenu(intent, supported, secondary.slice(1)) : [];
    const split = offered.length > 0;
    // The fold closes over the list it opened with: a run started from the
    // menu shortens the list at once, and the card would jump by the rest.
    const open = this._startMenuOpen && !unavailable;
    if (open || !this._startMenuShown) this._startMenuShown = offered;
    const menu = this._startMenuShown;
    const shape = !split
      ? `${radius}px`
      : activity === "paused"
        ? `${VACUUM_SPLIT_RADIUS_OUTER}px`
        : `${VACUUM_SPLIT_RADIUS_OUTER}px ${VACUUM_SPLIT_RADIUS_INNER}px ${VACUUM_SPLIT_RADIUS_INNER}px ${VACUUM_SPLIT_RADIUS_OUTER}px`;

    const start = html`
      <button
        class="primary ${pending ? "pending" : ""}"
        style=${`border-radius: ${shape};`}
        ?disabled=${unavailable || intent === "none"}
        @click=${() => {
          if (intent === "pause") this._command("pause");
          else if (intent === "stop") this._command("stop");
          else if (intent === "resume") this._command("resume");
          else this._command("start");
        }}
      >
        <ha-icon icon=${icon}></ha-icon>
        <span>${label}</span>
      </button>
    `;
    if (!split) {
      return html`
        <div class="primary-row">
          ${start} ${secondary.map((action) => this._renderSecondary(action, unavailable))}
        </div>
      `;
    }

    return html`
      <div class="start-block">
        <div class="primary-row">
          <div class="split">
            ${start}
            <button
              class="split-more ${open ? "open" : ""} ${pending ? "pending" : ""}"
              ?disabled=${unavailable}
              aria-expanded=${String(open)}
              aria-label=${this._t("vacuum_start_menu")}
              title=${this._t("vacuum_start_menu")}
              @click=${() => {
                if (this._startMenuOpen) this._closeStartMenu();
                else this._openStartMenu(intent);
              }}
            >
              <ha-icon icon="mdi:chevron-down"></ha-icon>
            </button>
          </div>
          ${secondary.slice(0, 1).map((action) => this._renderSecondary(action, unavailable))}
        </div>
        <div class="start-fold ${open ? "open" : ""}" ?inert=${!open}>
          <div class="start-fold-inner">
            <div class="start-menu" role="group" aria-label=${this._t("vacuum_start_menu")}>
              ${menu.map(
                (item) => html`
                  <button
                    class="start-item"
                    @click=${() => {
                      this._closeStartMenu(true);
                      item.run();
                    }}
                  >
                    <ha-icon icon=${item.icon}></ha-icon>
                    <span>${item.label}</span>
                  </button>
                `,
              )}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private _openStartMenu(intent: string): void {
    this._startMenuOpen = true;
    this._startMenuIntent = intent;
    document.addEventListener("click", this._onOutsideStartMenu, true);
    document.addEventListener("keydown", this._onStartMenuKey);
  }

  /** `focus`: back to the arrow, when the focus is inside the menu that goes. */
  private _closeStartMenu(focus = false): void {
    if (!this._startMenuOpen) return;
    if (focus && this.shadowRoot?.activeElement?.closest(".start-fold")) {
      this.renderRoot.querySelector<HTMLElement>(".split-more")?.focus();
    }
    this._startMenuOpen = false;
    this._stopStartMenu();
  }

  private _stopStartMenu(): void {
    document.removeEventListener("click", this._onOutsideStartMenu, true);
    document.removeEventListener("keydown", this._onStartMenuKey);
  }

  private _onOutsideStartMenu = (e: Event): void => {
    const block = this.renderRoot.querySelector(".start-block");
    if (!block || !e.composedPath().includes(block)) this._closeStartMenu();
  };

  private _onStartMenuKey = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    this._closeStartMenu(true);
  };

  /**
   * What the arrow beside Start offers: the configured rooms, one tap each;
   * a start in one of the cleaning modes that is not set; and the secondary
   * actions the row no longer shows. The whole home and the modes only where
   * a tap starts a new run — mid-run they would pause or resume the old one.
   */
  private _startMenu(
    intent: ReturnType<typeof primaryIntent>,
    supported: number | undefined,
    actions: SecondaryButton[],
  ): { icon: string; label: string; run: () => void }[] {
    const items: { icon: string; label: string; run: () => void }[] = [];
    const rooms = this._knownRooms(supported);
    if (rooms.length) {
      if (intent === "start") {
        items.push({
          icon: "mdi:home-outline",
          label: this._t("vacuum_whole_home"),
          run: () => this._command("start"),
        });
      }
      for (const room of rooms) {
        items.push({ icon: room.icon ?? VACUUM_ROOM_ICON, label: room.name, run: () => this._cleanAreas([room.id]) });
      }
    }
    const modeEntity = this._entity("cleaning_mode_entity", "cleaningMode");
    const mode = modeEntity ? this.hass!.states[modeEntity] : undefined;
    if (intent === "start" && modeEntity && mode) {
      const current = this._selectOptimistic[modeEntity] ?? mode.state;
      for (const option of (mode.attributes.options as string[] | undefined) ?? []) {
        if (option === current || !(option in VACUUM_CLEAN_MODE_ICONS) || option === "custom") continue;
        items.push({
          icon: VACUUM_CLEAN_MODE_ICONS[option],
          label: this._optionLabel("vacuum_clean_", option),
          run: () => void this._startInMode(modeEntity, option),
        });
      }
    }
    for (const action of actions) {
      const { icon, key } = SECONDARY_SPEC[action];
      items.push({ icon, label: this._t(key), run: () => this._runSecondary(action) });
    }
    return items;
  }

  /** Sets the cleaning mode, then starts — not before the vacuum has taken it. */
  private async _startInMode(entityId: string, option: string): Promise<void> {
    try {
      await this._selectOption(entityId, option);
    } catch {
      // Home Assistant has said why; starting in the old mode is not what was asked.
      return;
    }
    this._command("start");
  }

  /** A control the entity has not declared is not drawn at all — a dead
   *  button is worse than a missing one. */
  private _secondarySupported(action: VacuumSecondaryAction, supported?: number): boolean {
    switch (action) {
      case "return_to_base":
        return supportsFeature(supported, "RETURN_HOME");
      case "locate":
        return supportsFeature(supported, "LOCATE");
      case "stop":
        return supportsFeature(supported, "STOP");
      default:
        return true;
    }
  }

  private _renderSecondary(action: VacuumSecondaryAction, unavailable: boolean) {
    if (action === "rooms") return nothing;
    const { icon, key } = SECONDARY_SPEC[action];
    return html`
      <button
        class="secondary"
        ?disabled=${unavailable}
        aria-label=${this._t(key)}
        title=${this._t(key)}
        @click=${() => this._runSecondary(action)}
      >
        <ha-icon icon=${icon}></ha-icon>
      </button>
    `;
  }

  private _runSecondary(action: VacuumSecondaryAction): void {
    if (action === "return_to_base") this._command("return");
    else if (action === "stop") this._command("stop");
    else this._call("locate");
  }

  /**
   * Suction, as an ordered scale rather than a row of buttons.
   *
   * `off` and `custom` are deliberately not on it. `off` is not a quieter
   * setting, it is "do not vacuum at all" — a different decision, so it gets
   * its own leading toggle. `custom` is defined in the Roborock app and has no
   * place between two steps; it is shown when it is what the vacuum is doing
   * and dragging simply leaves it.
   */
  private _renderFanSpeed(
    list: string[] | undefined,
    current: string | undefined,
    unavailable: boolean,
  ) {
    if (this._config?.show_fan_speed === false) return nothing;
    const supported = this.hass?.states[this._config!.entity]?.attributes?.supported_features as
      | number
      | undefined;
    if (!supportsFeature(supported, "FAN_SPEED")) return nothing;
    if (!list || list.length < 2) return nothing;

    const scale = list.filter((s) => s !== "off" && s !== "custom");
    if (scale.length < 2) return nothing;

    const shown = (this._slidePreview?.id === "fan" ? this._slidePreview.value : undefined) ?? this._fanOptimistic ?? current;
    if (shown && shown !== "off" && shown !== "custom") this._lastRealSpeed = shown;

    // `_optionLabel` rather than a bare lookup: localize() answers with the key
    // it was given when there is no translation, so a speed the suite has no
    // word for printed "vacuum_fan_quiet" on the card instead of "quiet".
    const steps: LevelStep[] = scale.map((speed) => {
      const key = fanSpeedKey(speed);
      return { value: speed, label: key ? this._optionLabel("vacuum_fan_", key) : speed };
    });

    const hasOff = list.includes("off");
    const isOff = shown === "off";

    return html`
      <div class="fan-row">
        ${hasOff
          ? html`
              <button
                class="mop-only ${isOff ? "active" : ""}"
                ?disabled=${unavailable}
                aria-pressed=${isOff ? "true" : "false"}
                aria-label=${this._t("vacuum_fan_off")}
                title=${this._t("vacuum_fan_off")}
                @click=${() =>
                  this._setFanSpeed(isOff ? (this._lastRealSpeed ?? scale[0]) : "off")}
              >
                <ha-icon icon=${isOff ? "mdi:fan-off" : "mdi:fan"}></ha-icon>
              </button>
            `
          : nothing}
        <div class="fan-slider">
          ${renderLevelSlider({
            steps,
            current: isOff ? undefined : shown,
            label: this._t("vacuum_fan_speed"),
            offScaleLabel: isOff
              ? this._t("vacuum_fan_off")
              : shown === "custom"
                ? this._t("vacuum_fan_custom")
                : undefined,
            disabled: unavailable,
            pressed: this._fanPressed,
            setPressed: (p) => {
              this._fanPressed = p;
            },
            onPreview: (value) => {
              this._slidePreview = value === undefined ? undefined : { id: "fan", value };
            },
            onChange: (value) => this._setFanSpeed(value),
          })}
        </div>
      </div>
    `;
  }

  // ---- progress -------------------------------------------------------------

  /**
   * Only while a run is on — cleaning or paused in the middle of one. Docked,
   * there is no job to measure, and a bar at zero says nothing.
   */
  private _renderProgress(activity: VacuumActivity) {
    const cfg = this._config!;
    if (cfg.show_progress !== true) return nothing;
    if (activity !== "cleaning" && activity !== "paused") return nothing;
    const area = this._numeric(this._entity("area_entity", "area"));
    const progress = vacuumProgress(
      this._numeric(this._entity("progress_entity", "progress")),
      area,
      cfg.progress_area,
    );
    if (!progress) return nothing;

    // Flat while paused: the shape says "stopped" before the words do.
    this._waveTarget = activity === "paused" ? 0 : VACUUM_WAVE_AMPLITUDE;
    if (!this._waveDrawn || isReducedMotion()) this._waveAmplitude = this._waveTarget;

    const width = this._waveWidth;
    const height = VACUUM_WAVE_SVG_HEIGHT;
    const mid = height / 2;
    const gapHalf = VACUUM_WAVE_GAP / 2;
    const filledX = progress.value * width;
    const end = Math.max(0, filledX - gapHalf);
    const trackStart = Math.min(width, filledX + gapHalf);
    const drawWave = width > 0 && end > 1;
    this._waveGeom = drawWave ? { end, mid } : undefined;
    if (width > 0) this._waveDrawn = true;

    const percent = `${progress.estimated ? "~" : ""}${Math.round(progress.value * 100)} %`;
    // Estimated, the figures it comes from are said too, so a run of two
    // rooms that stops at a third of the bar is not a mystery.
    const basis =
      progress.estimated && area !== undefined
        ? `${formatNumber(this._language, area, { maximumFractionDigits: 1 })} / ${formatNumber(
            this._language,
            cfg.progress_area!,
            { maximumFractionDigits: 1 },
          )} m²`
        : "";

    return html`
      <div class="progress">
        <div class="wave-box">
          ${width > 0
            ? html`<svg class="wave" viewBox=${`0 0 ${width} ${height}`} width=${width} height=${height} aria-hidden="true">
                ${trackStart < width - 1
                  ? svg`<line class="wave-rest" x1=${trackStart} y1=${mid} x2=${width} y2=${mid}></line>`
                  : nothing}
                ${drawWave
                  ? svg`<path class="wave-fill" d=${buildWavePath(0, end, this._waveAmplitude, VACUUM_WAVE_WAVELENGTH, this._wavePhase, mid)}></path>`
                  : nothing}
              </svg>`
            : nothing}
        </div>
        <div class="progress-caption">
          <span>${basis}</span>
          <span class="progress-value">${percent}</span>
        </div>
      </div>
    `;
  }

  /** Starts the frame loop while there is something to move, and stops it after. */
  private _syncWave(): void {
    const box = this.renderRoot.querySelector(".wave-box");
    if (box && box !== this._waveObserved) {
      this._waveObserver ??= new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect.width ?? 0;
        if (w && Math.abs(w - this._waveWidth) > 0.5) this._waveWidth = w;
      });
      if (this._waveObserved) this._waveObserver.unobserve(this._waveObserved);
      this._waveObserver.observe(box);
      this._waveObserved = box;
      const w = box.getBoundingClientRect().width;
      if (w && Math.abs(w - this._waveWidth) > 0.5) this._waveWidth = w;
    } else if (!box && this._waveObserved) {
      this._waveObserver?.unobserve(this._waveObserved);
      this._waveObserved = undefined;
      this._waveDrawn = false;
    }
    const easing = Math.abs(this._waveAmplitude - this._waveTarget) > 0.01;
    this._setWaveTicking(
      !!this._waveGeom &&
        shouldAnimate(this._config?.animation) &&
        !isReducedMotion() &&
        (this._waveTarget > 0 || easing),
    );
  }

  private _setWaveTicking(on: boolean): void {
    if (on === this._waveTicking) return;
    this._waveTicking = on;
    if (on) {
      this._waveTicker.setCadence("frame");
      this._waveTicker.connect();
    } else {
      this._waveTicker.disconnect();
    }
  }

  private _tickWave(): void {
    const geom = this._waveGeom;
    if (!geom) {
      this._setWaveTicking(false);
      return;
    }
    let changed = false;
    const frames = this._frameClock.frames();
    const delta = this._waveTarget - this._waveAmplitude;
    if (Math.abs(delta) > 0.01) {
      this._waveAmplitude = lerpStep(this._waveAmplitude, this._waveTarget, VACUUM_WAVE_AMPLITUDE_LERP, frames);
      changed = true;
    } else if (this._waveAmplitude !== this._waveTarget) {
      this._waveAmplitude = this._waveTarget;
      changed = true;
    }
    if (this._waveTarget > 0) {
      this._wavePhase -= VACUUM_WAVE_PHASE_SPEED * frames;
      changed = true;
    }
    if (!changed) {
      this._setWaveTicking(false);
      return;
    }
    this.renderRoot
      .querySelector(".wave-fill")
      ?.setAttribute(
        "d",
        buildWavePath(0, geom.end, this._waveAmplitude, VACUUM_WAVE_WAVELENGTH, this._wavePhase, geom.mid),
      );
  }

  // ---- map ------------------------------------------------------------------

  /**
   * The live map, as it sits on the card: a picture, a chip, and the magnifier
   * that opens the version you can work. Nothing here takes a gesture — see
   * `_renderMapDialog` for why.
   */
  private _renderMap(height?: number) {
    if (this._config?.show_map === false) return nothing;
    const source = this._mapSource();
    if (!source) return nothing;

    const area = this._numeric(this._entity("area_entity", "area"));
    const minutes = this._numeric(this._entity("time_entity", "time"));
    const parts: string[] = [];
    if (area !== undefined && area > 0) parts.push(`${formatNumber(this._language, area, { maximumFractionDigits: 1 })} m²`);
    if (minutes !== undefined && minutes >= 1) {
      parts.push(`${formatNumber(this._language, minutes, { maximumFractionDigits: 0 })} min`);
    }

    // A picture that reacts to nothing should not claim to be a button, or
    // offer a pointer cursor and a focus ring for a tap that does nothing.
    const action = this._config?.map_tap_action;
    const tappable = action ? isActionable(action) : this._config?.map_zoom !== false;

    return html`
      <div
        class="map ${tappable ? "tappable" : ""}"
        style=${`--m3v-map-height: ${height ?? this._config?.map_height ?? VACUUM_MAP_HEIGHT}px;`}
        role=${tappable ? "button" : "img"}
        tabindex=${tappable ? 0 : -1}
        aria-label=${this._t("vacuum_map")}
        @keydown=${tappable ? activateOnKey(() => this._mapTapped()) : nothing}
        @click=${tappable ? () => this._mapTapped() : nothing}
      >
        <img
          src=${source.src}
          style=${this._mapInset ? `object-view-box: ${this._mapInset};` : nothing}
          alt=""
          @load=${this._measureMap}
        />
        ${parts.length
          ? html`<div class="map-chip">${parts.join(" · ")}</div>`
          : nothing}
        ${this._config?.map_zoom === false
          ? nothing
          : html`
              <button
                class="map-btn map-zoom m3-target"
                aria-label=${this._t("vacuum_map_zoom")}
                title=${this._t("vacuum_map_zoom")}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  this._openMap();
                }}
              >
                <ha-icon icon="mdi:magnify-plus-outline"></ha-icon>
              </button>
            `}
      </div>
    `;
  }

  /**
   * The map at full size, and the only place the picture zooms.
   *
   * WHY THE CARD'S OWN MAP NO LONGER PINCHES
   *
   * Pinch and drag need `touch-action: none` on the element, and that also
   * swallows the vertical swipe that scrolls the dashboard. On a phone the map
   * is most of the card's height, so scrolling past it meant hunting for the
   * few pixels beside it — and the picture shifting under the thumb on every
   * try. The gestures moved in here, where the picture is the only thing on
   * screen and there is nothing behind it to scroll. A tap on the card's map
   * still opens more-info, as it always did.
   */
  private _renderMapDialog() {
    if (!this._mapOpen) return nothing;
    const source = this._mapSource();
    if (!source) return nothing;
    const view = this._mapView;

    return html`
      <dialog
        class="map-dialog"
        @close=${() => this._closeMap()}
        @click=${(e: Event) => {
          if (shouldCloseOnBackdropClick(e, this._mapOpenedAt)) this._closeMap();
        }}
      >
        <div
          class="swiper map-stage ${view.scale > 1.001 ? "zoomed" : ""}"
          @dblclick=${() => this._mapPanZoom.toggle()}
          @pointerdown=${this._mapPanZoom.onPointerDown}
          @pointermove=${this._mapPanZoom.onPointerMove}
          @pointerup=${this._mapPanZoom.onPointerUp}
          @pointercancel=${this._mapPanZoom.onPointerUp}
          @wheel=${this._mapPanZoom.onWheel}
          @touchstart=${stopSwipe}
          @touchmove=${stopSwipe}
          @touchend=${stopSwipe}
          @mousedown=${stopSwipe}
          @mousemove=${stopSwipe}
          @mouseup=${stopSwipe}
        >
          <img
            style=${`transform: translate(${view.x}px, ${view.y}px) scale(${view.scale});` +
            (this._mapInset ? ` object-view-box: ${this._mapInset};` : "")}
            src=${source.src}
            alt=""
            draggable="false"
          />
        </div>
        <div class="map-actions">
          ${view.scale > 1.001
            ? html`
                <button
                  class="map-btn m3-target"
                  aria-label=${this._t("vacuum_map_reset")}
                  title=${this._t("vacuum_map_reset")}
                  @click=${() => this._mapPanZoom.reset()}
                >
                  <ha-icon icon="mdi:magnify-minus-outline"></ha-icon>
                </button>
              `
            : nothing}
          <button
            class="map-btn m3-target"
            aria-label=${this._t("dialog_close")}
            title=${this._t("dialog_close")}
            @click=${() => this._closeMap()}
          >
            <ha-icon icon="mdi:close"></ha-icon>
          </button>
        </div>
      </dialog>
    `;
  }

  /**
   * The picture's URL, cache-keyed on the entity's own state.
   *
   * No refresh timer, deliberately. An `image` entity's *state* is the
   * timestamp of the picture behind it, so keying the URL on that state makes
   * the browser refetch exactly when there is something new and never
   * otherwise — which beats the 30-second poll the integration does anyway,
   * and costs nothing while the card is off screen.
   */
  private _mapSource(): { entityId: string; src: string } | undefined {
    const entityId = this._entity("map_entity", "map");
    if (!entityId) return undefined;
    const state = this.hass?.states[entityId];
    const picture = state?.attributes.entity_picture as string | undefined;
    if (!picture) return undefined;
    // An image entity's state is its picture's timestamp; a camera's is
    // `idle`, so a camera map is keyed on the card's own refetch counter.
    const key = entityId.startsWith("camera.") ? `f=${this._mapFrame}` : `s=${state!.state}`;
    return { entityId, src: `${picture}${picture.includes("?") ? "&" : "?"}${key}` };
  }

  /** Runs the camera map's refetch timer at the pace the robot's activity calls for. */
  private _syncMapTimer(): void {
    const entityId = this._config?.show_map === false ? undefined : this._entity("map_entity", "map");
    const camera = !!entityId?.startsWith("camera.") && this.isConnected;
    const ms = !camera
      ? 0
      : this._activity().activity === "docked"
        ? VACUUM_CAMERA_MAP_IDLE_MS
        : VACUUM_CAMERA_MAP_ACTIVE_MS;
    if (ms === this._mapTimerMs) return;
    this._stopMapTimer();
    this._mapTimerMs = ms;
    if (ms) this._mapTimer = window.setInterval(() => this._mapFrame++, ms);
  }

  private _stopMapTimer(): void {
    if (this._mapTimer) clearInterval(this._mapTimer);
    this._mapTimer = undefined;
    this._mapTimerMs = 0;
  }

  /**
   * Crops the map to its floor plan.
   *
   * A Roborock map is a picture of the robot's whole coordinate space, and a
   * flat takes up a corner of it. `object-fit: contain` then fits the empty
   * margin as carefully as the rooms, which is why the plan arrives as a stamp
   * in the middle of a 360px box with air on every side. Measuring where the
   * content actually is and handing that to `object-view-box` lets the same
   * box show the same plan several times larger, with no layout change at all.
   *
   * It runs on the picture's `load`, once per src, against a downscaled copy —
   * a few hundred pixels are plenty to find an edge, and a full-size readback
   * of a map that changes every few seconds during a run would not be. The
   * image comes from Home Assistant's own origin, so the canvas is not tainted
   * and `getImageData` is allowed; if a future proxy changes that, the throw is
   * caught and the map simply stays as it was.
   */
  private _measureMap = (e: Event): void => {
    if (this._config?.map_fit === "picture") return;
    const img = e.currentTarget as HTMLImageElement;
    const src = img.currentSrc || img.src;
    if (!src || this._mapInsetFor === src) return;
    if (!img.naturalWidth || !img.naturalHeight) return;
    if (!CSS.supports?.("object-view-box", "inset(1% 1% 1% 1%)")) return;
    this._mapInsetFor = src;
    try {
      const width = Math.min(VACUUM_MAP_SAMPLE_PX, img.naturalWidth);
      const height = Math.max(1, Math.round((width / img.naturalWidth) * img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, width, height);
      const found = contentInset(ctx.getImageData(0, 0, width, height).data, width, height);
      this._mapInset = found ? insetCss(found) : undefined;
    } catch {
      // A tainted canvas, or a picture that never decoded. Either way the
      // uncropped map is a working map.
      this._mapInset = undefined;
    }
  };

  private _openMap(): void {
    this._mapPanZoom.reset();
    this._mapOpen = true;
    this._mapOpenedAt = Date.now();
  }

  private _closeMap(): void {
    this._mapOpen = false;
    // Reset on the way out rather than on the way in, so the picture is never
    // briefly drawn at the last gesture's scale while the dialog appears.
    this._mapPanZoom.reset();
  }

  /**
   * The map's own tap.
   *
   * It used to open more-info on the image entity, and that was worth having
   * only while the map could be pinched in place: more-info on an `image` is
   * the same picture again with a history graph under it, which answers no
   * question anybody had about a floor plan. So a plain tap now does what the
   * magnifier does. `map_tap_action` overrides it — `{ action: "none" }`
   * makes the map inert, and more-info is still available by asking for it.
   */
  private _mapTapped(): void {
    const action = this._config?.map_tap_action;
    if (!action) {
      if (this._config?.map_zoom !== false) this._openMap();
      return;
    }
    if (!isActionable(action) || !this.hass) return;
    runHaAction(this.hass, action, {
      source: this,
      entityId: this._entity("map_entity", "map") ?? this._config!.entity,
      openPopup: () => this._openPopup(),
      fireMoreInfo: (id) => this._fireMoreInfo(id),
      navigate: (path) => {
        window.history.pushState(null, "", path);
        this.dispatchEvent(
          new CustomEvent("location-changed", {
            bubbles: true,
            composed: true,
            detail: { replace: false },
          }),
        );
      },
    });
  }

  private _numeric(entityId: string | undefined): number | undefined {
    if (!entityId) return undefined;
    const value = parseFloat(this.hass?.states[entityId]?.state ?? "");
    return isNaN(value) ? undefined : value;
  }

  // ---- rooms ------------------------------------------------------------------

  /**
   * The areas the vacuum can be sent to.
   *
   * Configured rather than discovered, and that is not laziness: the mapping
   * from a map's segments onto Home Assistant areas lives inside the
   * integration and is not readable from a card, so offering every area in the
   * house would put "Garden" and "Terrace" next to "Kitchen" with no way to
   * tell which of them the robot can reach. `vacuum.clean_area` takes area ids
   * directly, so the list is exactly what the editor's area picker produces.
   */
  private _renderRooms(unavailable: boolean) {
    if (this._config?.show_rooms === false) return nothing;
    const supported = this.hass?.states[this._config!.entity]?.attributes?.supported_features as
      | number
      | undefined;
    const known = this._knownRooms(supported);
    if (!known.length) return nothing;

    return html`
      <div class="rooms">
        ${known.map(({ id, name }) => {
          const chosen = this._selectedRooms.includes(id);
          return html`
            <button
              class="room ${chosen ? "chosen" : ""}"
              ?disabled=${unavailable}
              aria-pressed=${chosen ? "true" : "false"}
              @click=${() => this._toggleRoom(id)}
            >
              ${name}
            </button>
          `;
        })}
      </div>
    `;
  }

  /** The configured `rooms` Home Assistant knows, if the vacuum can be sent to areas at all. */
  private _knownRooms(supported: number | undefined): { id: string; name: string; icon?: string }[] {
    if (!supportsFeature(supported, "CLEAN_AREA")) return [];
    // `hass.areas` is typed as an opaque record — the frontend's own registry
    // entry carries more than this card needs, so only name and icon are read.
    const areas = (this.hass?.areas ?? {}) as Record<string, { name?: string; icon?: string | null }>;
    return (this._config?.rooms ?? [])
      .filter((id) => areas[id])
      .map((id) => ({ id, name: areas[id].name ?? id, icon: areas[id].icon ?? undefined }));
  }

  private _toggleRoom(areaId: string): void {
    this._selectedRooms = this._selectedRooms.includes(areaId)
      ? this._selectedRooms.filter((id) => id !== areaId)
      : [...this._selectedRooms, areaId];
  }

  /**
   * Sends the picked areas. The order they were tapped in is the order that
   * goes out — the service takes a reorderable list, so it is treated as
   * meaningful rather than sorted behind the user's back.
   */
  private _cleanRooms(): void {
    if (!this._selectedRooms.length) return;
    this._cleanAreas([...this._selectedRooms]);
    this._selectedRooms = [];
  }

  private _cleanAreas(areas: string[]): void {
    this._optimistic.set(optimisticActivity("start", this._activity().activity));
    this._call("clean_area", { cleaning_area_id: areas }, this._undoActivity);
    this.requestUpdate();
  }

  // ---- select-backed scales ---------------------------------------------------

  /**
   * A `select` entity drawn as the same Expressive scale as suction.
   *
   * Mop intensity and mop route are both ordered lists, which is what the
   * slider is for. `custom` is the one option that is not on the scale — it is
   * whatever was configured in the vendor's app — so it is shown when active
   * and skipped when choosing.
   */
  private _renderSelectScale(
    override: keyof M3VacuumCardConfig,
    found: keyof DiscoveredVacuum,
    labelKey: TranslationKey,
    prefix: string,
    show: boolean | undefined,
    unavailable: boolean,
  ) {
    if (show === false) return nothing;
    const entityId = this._entity(override, found);
    if (!entityId) return nothing;
    const state = this.hass?.states[entityId];
    const options = state?.attributes.options as string[] | undefined;
    if (!options || options.length < 2) return nothing;

    const scale = options.filter((o) => o !== "custom" && o !== "unknown");
    if (scale.length < 2) return nothing;
    const current = (this._slidePreview?.id === entityId ? this._slidePreview.value : undefined) ?? this._selectOptimistic[entityId] ?? state!.state;
    const label = (value: string) => {
      const key = `${prefix}${value}` as TranslationKey;
      const text = this._t(key);
      // localize() hands back the key itself when it has no translation, which
      // is the signal to show the integration's own word instead.
      return text === key ? value : text;
    };

    return html`
      <div class="scale-row">
        ${renderLevelSlider({
          steps: scale.map((value) => ({ value, label: label(value) })),
          current: scale.includes(current) ? current : undefined,
          label: this._t(labelKey),
          offScaleLabel: label(current),
          disabled: unavailable,
          pressed: this._pressedSelect === entityId,
          setPressed: (p) => {
            this._pressedSelect = p ? entityId : undefined;
          },
          onPreview: (value) => {
            this._slidePreview = value === undefined ? undefined : { id: entityId, value };
          },
          onChange: (value) => this._pickOption(entityId, value),
        })}
      </div>
    `;
  }

  /**
   * What the next run will do: vacuum, mop, or both.
   *
   * A menu, not a scale, and that is the whole point of it being separate from
   * the two rows below. Mop intensity and route are three strengths of one
   * thing, so a slider reads them correctly; vacuum / mop / both are three
   * different jobs, and sliding from "vacuum" to "mop" through "both" says
   * something about them that is not true. The vacuum's own app asks this
   * question with a menu too.
   *
   * It only sets what the machine will do next — nothing here starts anything.
   * Starting stays with the one button that says Start.
   */
  private _renderCleaningMode(unavailable: boolean) {
    if (this._config?.show_cleaning_mode === false) return nothing;
    const entityId = this._entity("cleaning_mode_entity", "cleaningMode");
    if (!entityId) return nothing;
    const state = this.hass?.states[entityId];
    const options = state?.attributes.options as string[] | undefined;
    if (!options || options.length < 2) return nothing;
    const current = this._selectOptimistic[entityId] ?? state!.state;

    return html`
      <button
        class="mode-row"
        ?disabled=${unavailable}
        aria-haspopup="dialog"
        @click=${() =>
          (this._picker = {
            entityId,
            title: this._t("vacuum_cleaning_mode"),
            prefix: "vacuum_clean_",
          })}
      >
        <ha-icon icon=${VACUUM_CLEAN_MODE_ICONS[current] ?? "mdi:tune-variant"}></ha-icon>
        <span class="mode-label">${this._t("vacuum_cleaning_mode")}</span>
        <span class="mode-value">${this._optionLabel("vacuum_clean_", current)}</span>
        <ha-icon class="mode-chevron" icon="mdi:chevron-right"></ha-icon>
      </button>
    `;
  }

  /**
   * The card's accent: a configured colour, then a matching state rule, then
   * the activity's own colour.
   *
   * Lifted out of render() because a modal dialog needs it too — one painted in
   * the top layer sits outside `ha-card`, so the variables set inline there do
   * not reach it and it has to be given the colour directly.
   */
  private _accent(activity: VacuumActivity): string {
    if (this._config?.accent_color) return resolveThemeColor(this._config.accent_color);
    const ruleColor = this._stateRule()?.color;
    return ruleColor ? resolveThemeColor(ruleColor) : activityColor(activity);
  }

  /** An option's word: the suite's translation, or the integration's own. */
  private _optionLabel(prefix: string, value: string): string {
    const key = `${prefix}${value}` as TranslationKey;
    const text = this._t(key);
    // localize() hands back the key itself when it has no translation, which is
    // the signal to show whatever the integration called it.
    return text === key ? value : text;
  }

  private _renderPickerDialog() {
    const picker = this._picker;
    if (!picker) return nothing;
    const state = this.hass?.states[picker.entityId];
    const options = (state?.attributes.options as string[] | undefined) ?? [];
    const current = this._selectOptimistic[picker.entityId] ?? state?.state;

    return html`
      <dialog
        class="pick-dialog"
        @close=${() => {
          this._picker = undefined;
        }}
        @click=${(e: Event) => {
          if (e.target === e.currentTarget) this._picker = undefined;
        }}
      >
        <div
          class="pick-sheet"
          style=${(() => {
            const accent = this._accent(this._activity().activity);
            return `--m3v-accent: ${accent}; --m3v-accent-fg: ${tintInk(this, accent, undefined, TINT.low)}; --m3v-ink: ${inkOn(accent, this)};`;
          })()}
        >
          <h2 class="pick-title">${picker.title}</h2>
          ${options.map(
            (option) => html`
              <button
                class="pick-option ${option === current ? "current" : ""}"
                @click=${() => {
                  this._pickOption(picker.entityId, option);
                  this._picker = undefined;
                }}
              >
                <ha-icon
                  icon=${VACUUM_CLEAN_MODE_ICONS[option] ?? "mdi:circle-medium"}
                ></ha-icon>
                <span>${this._optionLabel(picker.prefix, option)}</span>
                ${option === current
                  ? html`<ha-icon class="pick-tick" icon="mdi:check"></ha-icon>`
                  : nothing}
              </button>
            `,
          )}
        </div>
      </dialog>
    `;
  }

  /** Rejects when Home Assistant refuses, for a caller with a next step. */
  private async _selectOption(entityId: string, option: string): Promise<void> {
    this._selectOptimistic = { ...this._selectOptimistic, [entityId]: option };
    clearTimeout(this._selectTimers[entityId]);
    this._selectTimers[entityId] = setTimeout(() => this._dropSelectGuess(entityId), VACUUM_OPTIMISTIC_MS) as unknown as number;
    try {
      await this.hass?.callService("select", "select_option", { entity_id: entityId, option });
    } catch (err) {
      this._dropSelectGuess(entityId);
      throw err;
    }
  }

  /** The same for a tap with nothing after it: Home Assistant has said why. */
  private _pickOption(entityId: string, option: string): void {
    this._selectOption(entityId, option).catch(() => undefined);
  }

  private _dropSelectGuess(entityId: string): void {
    clearTimeout(this._selectTimers[entityId]);
    delete this._selectTimers[entityId];
    const next = { ...this._selectOptimistic };
    delete next[entityId];
    this._selectOptimistic = next;
  }

  /** A guess the device has confirmed goes: held on, it would hide the next change made elsewhere. */
  private _dropConfirmedGuesses(): void {
    for (const [id, option] of Object.entries(this._selectOptimistic)) {
      if (this.hass?.states[id]?.state === option) this._dropSelectGuess(id);
    }
    if (this._fanOptimistic !== undefined && this.hass?.states[this._config!.entity]?.attributes.fan_speed === this._fanOptimistic) {
      clearTimeout(this._fanSettle);
      this._fanSettle = undefined;
      this._fanOptimistic = undefined;
    }
  }

  // ---- free buttons -----------------------------------------------------------

  /**
   * Buttons the config names, for whatever the integration exposes that this
   * card cannot know about — app routines, a script, a scene.
   *
   * These are the suite's chip buttons, not a private copy: they arrive with
   * the theme's own state colours, hold and double-tap actions, the scrolling
   * row with its edge fades, and the swipe shield. A vacuum from another brand
   * is then a config change rather than a code one.
   */
  private _renderButtons(unavailable: boolean) {
    const buttons = this._config?.buttons;
    if (!buttons?.length || !this.hass) return nothing;
    return html`
      <div class="free-buttons ${unavailable ? "dimmed" : ""}">
        ${renderChipButtons(
          this,
          this.hass,
          {
            buttons,
            wrap: this._config?.buttons_wrap ?? true,
            stretch: this._config?.buttons_stretch,
            justify: this._config?.buttons_justify,
          },
          {
            pressedKey: this._pressedChip,
            gestures: this._chipGestures,
            onPressChange: (key) => {
              this._pressedChip = key;
            },
          },
        )}
      </div>
    `;
  }

  // ---- popup ------------------------------------------------------------------

  private _openPopup(): void {
    if (!this._config?.popup) {
      this._fireMoreInfo(this._config?.entity);
      return;
    }
    this._popupOpenedAt = Date.now();
    this._popupOpen = true;
  }

  private _closePopup(): void {
    this._popupOpen = false;
    this._popupCardEl = undefined;
    this._popupCard.reset();
  }

  // createCardElement() is async, so the build runs from updated() and
  // render() stays synchronous.
  private _maybeSyncPopupCard(): void {
    const popup = this._config?.popup;
    if (!this._popupOpen || !popup || !this.hass) {
      this._popupCard.reset();
      return;
    }
    this._popupCard.sync({
      skeleton: popup.content,
      tokens: { entity_id: this._config?.entity, name: this._config?.name },
      hass: this.hass,
      onChange: (el) => {
        this._popupCardEl = el;
      },
    });
  }

  private _renderPopup() {
    const popup = this._config?.popup;
    if (!this._popupOpen || !popup) return nothing;
    const name =
      this._config?.name ??
      this.hass?.states[this._config!.entity]?.attributes.friendly_name ??
      this._config!.entity;
    return renderPopupDialog({
      content: this._popupCardEl,
      title: popup.title ?? name,
      size: popup.size,
      onClose: () => this._closePopup(),
      onBackdropClick: (e) => {
        if (shouldCloseOnBackdropClick(e, this._popupOpenedAt)) this._closePopup();
      },
      closeLabel: this._t("dialog_close"),
    });
  }

  /**
   * The header's tap. A configured popup takes it, so the common case needs
   * no `tap_action`; an explicit one still wins, and more-info stays the
   * fallback it has always been.
   */
  private _headerTap(): void {
    const action =
      this._config?.tap_action ??
      (this._config?.popup ? ({ action: "popup" } as HaActionConfig) : undefined);
    if (!action) {
      this._fireMoreInfo(this._config?.entity);
      return;
    }
    if (!isActionable(action) || !this.hass) return;
    runHaAction(this.hass, action, {
      source: this,
      entityId: this._config!.entity,
      openPopup: () => this._openPopup(),
      fireMoreInfo: (id) => this._fireMoreInfo(id),
      navigate: (path) => {
        window.history.pushState(null, "", path);
        this.dispatchEvent(
          new CustomEvent("location-changed", {
            bubbles: true,
            composed: true,
            detail: { replace: false },
          }),
        );
      },
    });
  }

  // ---- station chips ----------------------------------------------------------

  /**
   * Only what is worth saying. A full clean-water tank and an attached mop are
   * the normal case and say nothing; an empty tank, a full waste tank or a
   * dock error are what the row exists for.
   *
   * Errors are never collapsed into the "+n" overflow — they are the reason
   * someone looks at the card at all.
   */
  private _renderChips() {
    if (this._config?.show_station_chips === false) return nothing;
    const d = this._entities();
    if (!d) return nothing;

    type Chip = {
      icon: string;
      text: string;
      tone: "error" | "warn" | "plain";
      /** Present only when tapping it does something — ticking a reminder off. */
      onTap?: () => void;
    };
    const chips: Chip[] = [];
    const on = (id: string | undefined) =>
      id ? this.hass?.states[id]?.state === "on" : false;

    // Errors first, and always shown.
    const dockError = this._enumState(d.dockError);
    if (dockError) {
      chips.push({
        icon: "mdi:home-alert-outline",
        text: `${this._t("vacuum_dock_error")}: ${dockError}`,
        tone: "error",
      });
    }
    const vacError = this._enumState(d.vacuumError);
    if (vacError) {
      chips.push({
        icon: "mdi:alert-circle-outline",
        text: `${this._t("vacuum_vacuum_error")}: ${vacError}`,
        tone: "error",
      });
    }

    // Only the due ones, and never collapsed away: a reminder that is not due
    // is not news, and one that is competes with an error for attention only
    // when there is genuinely something to do.
    const reminders = reminderStates(this.hass, this._config?.reminders, {
      runs: d.totals.total_count,
      hours: d.totals.total_time,
    }).filter((r) => r.due);
    for (const reminder of reminders) {
      chips.push({
        icon: reminder.config.icon ?? "mdi:calendar-refresh-outline",
        text: reminder.config.name,
        tone: "warn",
        onTap: reminder.acknowledgeable ? () => acknowledgeReminder(this.hass, reminder) : undefined,
      });
    }

    if (on(d.binary.clean_water_box)) {
      // The sensor is `clean_box_empty` — "on" is the bad news, not the good.
      chips.push({
        icon: "mdi:water-alert-outline",
        text: this._t("vacuum_chip_clean_water_empty"),
        tone: "warn",
      });
    }
    if (on(d.binary.dirty_water_box)) {
      chips.push({
        icon: "mdi:delete-alert-outline",
        text: this._t("vacuum_chip_dirty_water_full"),
        tone: "warn",
      });
    }
    if (on(d.binary.water_shortage)) {
      chips.push({
        icon: "mdi:water-off-outline",
        text: this._t("vacuum_chip_water_shortage"),
        tone: "warn",
      });
    }
    if (on(d.binary.mop_drying)) {
      chips.push({
        icon: "mdi:weather-windy",
        text: this._t("vacuum_chip_mop_drying"),
        tone: "plain",
      });
    }
    if (on(d.binary.mop_attached)) {
      chips.push({
        // Not the empty rounded square it used to be: on a chip that square read
        // as an unticked checkbox, which invites exactly the tap this chip
        // cannot take.
        icon: "mdi:water-outline",
        text: this._t("vacuum_chip_mop_attached"),
        tone: "plain",
      });
    }

    if (!chips.length) return nothing;
    const max = this._config?.max_chips ?? VACUUM_MAX_CHIPS;
    // Errors and due reminders are both "something needs doing", so neither is
    // pushed into the overflow to make room for a chip saying the mop is on.
    const urgent = chips.filter((c) => c.tone === "error" || !!c.onTap || reminders.some((r) => r.config.name === c.text));
    const rest = chips.filter((c) => !urgent.includes(c));
    const shown = [...urgent, ...rest].slice(0, Math.max(urgent.length, max));
    const hidden = chips.length - shown.length;

    return html`
      <div
        class="chips"
        style=${`--m3v-warn-ink: ${tintInk(this, "#f0a24a", undefined, TINT.low)}; --m3v-error-ink: ${tintInk(this, "#e57368", undefined, TINT.low)};`}
      >
        ${shown.map(
          (c) =>
            c.onTap
              ? html`
                  <button class="chip ${c.tone} tappable" @click=${c.onTap}>
                    <ha-icon icon=${c.icon}></ha-icon>
                    <span>${c.text}</span>
                    <ha-icon class="chip-check" icon="mdi:check"></ha-icon>
                  </button>
                `
              : html`
                  <span class="chip ${c.tone}">
                    <ha-icon icon=${c.icon}></ha-icon>
                    <span>${c.text}</span>
                  </span>
                `,
        )}
        ${hidden > 0
          ? html`<span class="chip plain"
              >${this._t("vacuum_chip_more").replace("{n}", String(hidden))}</span
            >`
          : nothing}
      </div>
    `;
  }

  /** An enum sensor's state, localised, or nothing when it reads as fine. */
  private _enumState(entityId: string | undefined): string | undefined {
    if (!entityId) return undefined;
    const state = this.hass?.states[entityId];
    if (!state || !isVacuumError(state.state)) return undefined;
    return this.hass?.formatEntityState?.(state) ?? state.state;
  }

  static styles = [
    glassCardStyles,
    levelSliderStyles,
    foldArrowStyles,
    
    cardHeaderStyles,
    chipButtonsStyles,
    popupCardStyles,
    css`
      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
        overflow: hidden;
      }

      ha-card.unavailable .card-inner {
        /* Grey, never red: a Roborock drops off the network briefly all the
           time, and painting that as an error trains the user to ignore red. */
        opacity: 0.4;
      }

      ha-card.errored {
        outline: 2px solid var(--m3v-accent);
        outline-offset: -2px;
      }

      .progress {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      /* Measured, not stretched: the SVG is drawn at this box's real width. */
      .wave-box {
        height: ${unsafeCSS(VACUUM_WAVE_SVG_HEIGHT)}px;
      }

      .wave {
        display: block;
        overflow: visible;
      }

      .wave-fill,
      .wave-rest {
        fill: none;
        stroke-width: ${unsafeCSS(VACUUM_WAVE_STROKE)};
        stroke-linecap: round;
        vector-effect: non-scaling-stroke;
      }

      .wave-fill {
        stroke: var(--m3v-accent);
      }

      .wave-rest {
        stroke: color-mix(in srgb, var(--m3p-text, currentColor) 12%, transparent);
      }

      .progress-caption {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-variant-numeric: tabular-nums;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .progress-value {
        white-space: nowrap;
      }

      .card-inner {
        /* Half a row wide (two vacuums side by side, #105) the controls
           step down instead of squeezing Start into a sliver. */
        container-type: inline-size;
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        /* The suite's card padding, so a folded card stands as tall as the
           appliance and printer cards beside it. */
        padding: var(--m3-group-padding, 12px);
        box-sizing: border-box;
        height: 100%;
      }







      .battery {
        flex: 0 0 auto;
        height: ${unsafeCSS(VACUUM_BATTERY_HEIGHT)}px;
        border-radius: ${unsafeCSS(VACUUM_BATTERY_RADIUS)}px;
        padding: 0 10px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: color-mix(in srgb, currentColor 14%, transparent);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 700;
        --mdc-icon-size: 15px;
      }

      /* ---- compact layouts --------------------------------------------- */

      /* Idle: a wide pill whose ends are true half circles (radius = half
         the height) — elliptical corners read as an egg. Busy: a squarer tile. */
      .round-primary {
        flex: 0 0 auto;
        width: 68px;
        height: 56px;
        border: none;
        border-radius: 28px;
        display: grid;
        place-items: center;
        cursor: pointer;
        color: var(--m3v-ink);
        background: var(--m3v-accent);
        --mdc-icon-size: 26px;
        transition:
          border-radius 0.35s ${unsafeCSS(STANDARD_EASING)},
          background 0.25s ${unsafeCSS(STANDARD_EASING)},
          opacity 0.2s linear;
      }
      /* Busy: a rounded square, so "running" reads at a glance. */
      .round-primary.busy {
        border-radius: 16px;
      }
      .round-primary.pending {
        opacity: ${unsafeCSS(VACUUM_PENDING_OPACITY)};
      }
      .round-primary:disabled {
        opacity: 0.4;
        cursor: default;
      }

      .row-trailing {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .layout-row .m3-header {
        min-height: 56px;
      }
      @container (max-width: 300px) {
        .layout-row .battery ha-icon {
          display: none;
        }
      }
      @container (max-width: 240px) {
        .layout-row .battery {
          display: none;
        }
      }

      .tile {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 12px;
        height: 100%;
        min-height: 140px;
        cursor: pointer;
        outline: none;
      }
      .tile:focus-visible {
        outline: 2px solid var(--m3v-accent);
        outline-offset: 4px;
        border-radius: 16px;
      }
      .tile-top,
      .tile-bottom {
        display: flex;
        justify-content: space-between;
        gap: 8px;
      }
      .tile-top {
        align-items: flex-start;
      }
      .tile-bottom {
        align-items: flex-end;
      }
      .tile-well {
        width: 44px;
        height: 44px;
        border-radius: ${unsafeCSS(RADIUS.squircle44)}px;
        display: grid;
        place-items: center;
        background: var(--m3v-icon-bg);
        color: var(--m3v-accent-fg, var(--m3v-accent));
        --mdc-icon-size: 24px;
      }
      /* The tile has room beside its well for the whole pill, icon included,
         which the narrow full card drops. */
      .layout-tile .card-inner .battery ha-icon {
        display: inline-flex;
      }
      .tile-text {
        min-width: 0;
      }
      .tile-name {
        font-size: calc(16px * var(--m3-font-scale, 1));
        font-weight: 600;
        line-height: 1.2;
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow-wrap: anywhere;
      }
      .tile-status {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      /* The compact layout's connected button group: 2px apart, the group's
         outer corners full, the inner ones tight; a press widens the button
         and rounds it out, as M3 Expressive's button groups do. */
      .button-group {
        display: flex;
        gap: 2px;
      }
      .button-group.pending {
        opacity: ${unsafeCSS(VACUUM_PENDING_OPACITY)};
      }
      .group-btn {
        flex: 1 1 0;
        min-width: 0;
        height: 48px;
        border: none;
        border-radius: 8px;
        display: grid;
        place-items: center;
        background: color-mix(in srgb, var(--m3v-accent) ${unsafeCSS(VACUUM_SECONDARY_TINT)}%, transparent);
        color: var(--m3v-accent-fg, var(--m3v-accent));
        cursor: pointer;
        --mdc-icon-size: 22px;
        transition:
          flex-grow 0.3s ${unsafeCSS(STANDARD_EASING)},
          border-radius 0.3s ${unsafeCSS(STANDARD_EASING)},
          background 0.3s ${unsafeCSS(STANDARD_EASING)};
      }
      .group-btn:first-child {
        border-radius: 24px 8px 8px 24px;
      }
      .group-btn:last-child {
        border-radius: 8px 24px 24px 8px;
      }
      .group-btn:only-child {
        border-radius: 20px;
      }
      /* Not ".primary": that is the full card's large button, and its size
         would come along. */
      .group-btn.main {
        background: var(--m3v-accent);
        color: var(--m3v-ink);
      }
      /* Busy: the primary squares off all round, so "running" reads at a
         glance, as the large button does. */
      .group-btn.main.busy {
        border-radius: 12px;
      }
      .group-btn:not(:disabled):active {
        flex-grow: 2.2;
        border-radius: 20px;
      }
      /* Disabled as M3 has it: the container stays, the icon fades — a
         group with holes in it reads as broken, not as "not now". */
      .group-btn:disabled {
        cursor: default;
      }
      .group-btn:disabled ha-icon {
        opacity: 0.38;
      }
      .group-btn.main:disabled {
        opacity: 0.5;
      }
      /* Half width is what this layout is for, so the header keeps its well
         where the narrow full card gives it up. */
      .layout-compact .card-inner .m3-header .m3-icon-swatch {
        display: flex;
      }
      .card-inner.no-animations .group-btn {
        transition: none;
      }

      .medium-body {
        display: flex;
        gap: 12px;
        align-items: stretch;
      }
      .medium-body .map {
        flex: 1;
        min-width: 0;
      }
      .medium-body.no-map {
        justify-content: flex-end;
      }
      .medium-actions {
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        gap: 12px;
      }
      .medium-actions .secondary {
        width: 68px;
        height: 56px;
        border-radius: 28px;
      }

      @container (max-width: 340px) {
        .primary-row .secondary,
        .primary-row .split-more {
          width: 44px;
        }
        .card-inner .primary-row {
          gap: 6px;
        }
        .card-inner .battery ha-icon {
          display: none;
        }
      }
      @container (max-width: 250px) {
        /* Only the icon: a word in 60 pixels would be cut anyway. */
        .primary-row .primary span {
          display: none;
        }
        /* The header's well goes, so the name and the status keep their
           words beside the battery instead of "Dob…" and "Wird …". */
        .card-inner .m3-header .m3-icon-swatch {
          display: none;
        }
        .card-inner .battery {
          padding: 0 8px;
        }
        /* The value says what it is; the label would push it off the row. */
        .card-inner .mode-row .mode-label {
          display: none;
        }
        .card-inner .mode-row .mode-value {
          flex: 1;
          text-align: left;
          white-space: normal;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          line-height: 1.25;
          margin: 6px 0;
        }
        .card-inner .mode-row .mode-chevron {
          display: none;
        }
      }

      .primary-row {
        display: flex;
        align-items: stretch;
        gap: 8px;
      }

      .primary {
        flex: 1;
        min-width: 0;
        height: ${unsafeCSS(VACUUM_PRIMARY_HEIGHT)}px;
        border: none;
        background: var(--m3v-accent);
        color: var(--m3v-ink);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-family: inherit;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        cursor: pointer;
        --mdc-icon-size: 20px;
        /* Radius is the state signal, so it gets the longer, softer curve;
           colour follows it rather than leading. */
        transition:
          border-radius 0.35s ${unsafeCSS(STANDARD_EASING)},
          background 0.25s ${unsafeCSS(STANDARD_EASING)},
          opacity 0.2s linear;
      }

      /* Showing something the vacuum has not confirmed yet. Dimmed, not
         disabled: tapping again should still work if the first one was lost. */
      .primary.pending,
      .split-more.pending {
        opacity: ${unsafeCSS(VACUUM_PENDING_OPACITY)};
      }

      .primary:disabled,
      .secondary:disabled {
        cursor: default;
        opacity: 0.4;
      }

      .secondary {
        flex: 0 0 auto;
        width: ${unsafeCSS(VACUUM_SECONDARY_WIDTH)}px;
        height: ${unsafeCSS(VACUUM_PRIMARY_HEIGHT)}px;
        border: none;
        border-radius: ${unsafeCSS(VACUUM_SECONDARY_RADIUS)}px;
        background: color-mix(
          in srgb,
          var(--m3v-accent) ${unsafeCSS(VACUUM_SECONDARY_TINT)}%,
          transparent
        );
        color: var(--m3v-accent-fg, var(--m3v-accent));
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        --mdc-icon-size: 22px;
        transition: background 0.25s ${unsafeCSS(STANDARD_EASING)};
      }

      /* start_button: split — Start and its arrow as one button in two parts. */
      .split {
        flex: 1;
        min-width: 0;
        display: flex;
        gap: 3px;
      }

      .split-more {
        flex: 0 0 auto;
        width: ${unsafeCSS(VACUUM_SPLIT_MORE_WIDTH)}px;
        height: ${unsafeCSS(VACUUM_PRIMARY_HEIGHT)}px;
        border: none;
        border-radius: ${unsafeCSS(VACUUM_SPLIT_RADIUS_INNER)}px ${unsafeCSS(VACUUM_SPLIT_RADIUS_OUTER)}px
          ${unsafeCSS(VACUUM_SPLIT_RADIUS_OUTER)}px ${unsafeCSS(VACUUM_SPLIT_RADIUS_INNER)}px;
        background: var(--m3v-accent);
        color: var(--m3v-ink);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 24px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }

      /* Open: the arrow turns, and its half rounds off into a circle. */
      .split-more.open {
        border-radius: ${unsafeCSS(VACUUM_SPLIT_RADIUS_OUTER)}px;
      }

      .split-more ha-icon {
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }

      .split-more.open ha-icon {
        transform: rotate(180deg);
      }

      .split-more:disabled {
        cursor: default;
        opacity: 0.4;
      }

      .start-fold {
        display: grid;
        grid-template-rows: 0fr;
        transition: ${unsafeCSS(springTransition(["grid-template-rows"], "default-spatial"))};
      }

      .start-fold.open {
        grid-template-rows: 1fr;
      }

      .start-fold-inner {
        min-height: 0;
        overflow: hidden;
      }

      .start-menu {
        display: grid;
        gap: 3px;
        padding-top: 8px;
      }

      .start-item {
        min-width: 0;
        height: 48px;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 0 16px;
        border: none;
        border-radius: 8px;
        background: color-mix(in srgb, var(--m3v-accent) ${unsafeCSS(VACUUM_SECONDARY_TINT)}%, transparent);
        color: var(--m3p-text, var(--primary-text-color));
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        text-align: start;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }

      .start-item:first-child {
        border-start-start-radius: 20px;
        border-start-end-radius: 20px;
      }

      .start-item:last-child {
        border-end-start-radius: 20px;
        border-end-end-radius: 20px;
      }

      .start-item ha-icon {
        color: var(--m3v-accent-fg, var(--m3v-accent));
      }

      .start-item span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .fan-row {
        display: flex;
        align-items: flex-end;
        gap: 8px;
      }

      .fan-slider {
        flex: 1;
        min-width: 0;
        --level-accent: var(--m3v-accent);
        --level-accent-fg: var(--m3v-accent-fg, var(--m3v-accent));
        --level-ink: var(--m3v-ink);
      }

      /* "Mop only" is a mode, not a quieter setting, so it sits beside the
         scale rather than on it. */
      .mop-only {
        flex: 0 0 auto;
        width: 40px;
        height: 40px;
        margin-bottom: 2px;
        border: none;
        border-radius: 20px;
        background: color-mix(in srgb, var(--m3p-text, currentColor) 7%, transparent);
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        --mdc-icon-size: 20px;
        transition:
          border-radius 0.35s ${unsafeCSS(STANDARD_EASING)},
          background 0.25s ${unsafeCSS(STANDARD_EASING)};
      }

      .mop-only.active {
        border-radius: 12px;
        background: color-mix(in srgb, var(--m3v-accent) 16%, transparent);
        color: var(--m3v-accent-fg, var(--m3v-accent));
      }

      .map {
        position: relative;
        border-radius: ${unsafeCSS(VACUUM_MAP_RADIUS)}px;
        overflow: hidden;
        /* A faint ground so a map with transparent edges does not float on
           whatever the card background happens to be. */
        background: color-mix(in srgb, var(--m3p-text, currentColor) 5%, transparent);
        line-height: 0;
      }

      .map.tappable {
        cursor: pointer;
      }

      .map:focus-visible {
        outline: 2px solid var(--m3v-accent);
        outline-offset: 2px;
      }

      .map img {
        display: block;
        width: 100%;
        /* Never taller than the card is wide: at half a row a fixed height
           made a narrow, towering frame round a wide floor plan. */
        height: min(var(--m3v-map-height, ${unsafeCSS(VACUUM_MAP_HEIGHT)}px), 100cqw);
        /* contain, never cover: cropping a floor plan hides rooms, and the
           whole point of the picture is where the vacuum has been. A Roborock
           map brings wide transparent margins of its own, which is what the
           magnifier is for. */
        object-fit: contain;
      }

      .map-btn {
        width: 34px;
        height: 34px;
        border: none;
        border-radius: 17px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        --mdc-icon-size: 20px;
        color: var(--m3p-text, var(--primary-text-color));
        background: color-mix(in srgb, var(--ha-card-background, var(--card-background-color)) 74%, transparent);
        backdrop-filter: blur(6px);
      }

      .map-zoom {
        position: absolute;
        bottom: 8px;
        right: 8px;
      }

      /* ---- cleaning mode -------------------------------------------------- */

      .mode-row {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        min-height: ${unsafeCSS(VACUUM_MODE_ROW_HEIGHT)}px;
        padding: 0 14px;
        box-sizing: border-box;
        border: none;
        border-radius: ${unsafeCSS(VACUUM_MODE_ROW_RADIUS)}px;
        cursor: pointer;
        font-family: inherit;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-text, var(--primary-text-color));
        background: color-mix(in srgb, var(--m3p-text, currentColor) 6%, transparent);
        --mdc-icon-size: 20px;
        transition: border-radius ${unsafeCSS(STANDARD_EASING)};
      }

      .mode-row:active {
        border-radius: ${unsafeCSS(Math.round(VACUUM_MODE_ROW_RADIUS / 2))}px;
      }

      .mode-row[disabled] {
        opacity: ${unsafeCSS(VACUUM_PENDING_OPACITY)};
        cursor: default;
      }

      .mode-label {
        flex: 1;
        min-width: 0;
        text-align: left;
        opacity: 0.7;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .mode-value {
        min-width: 0;
        text-align: right;
        font-weight: 600;
        color: var(--m3v-accent-fg, var(--m3v-accent));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .mode-chevron {
        opacity: 0.5;
        --mdc-icon-size: 18px;
      }

      /* ---- the option menu ------------------------------------------------ */

      dialog.pick-dialog {
        border: none;
        padding: 0;
        background: transparent;
        max-width: min(420px, 92vw);
        width: 100%;
      }

      dialog.pick-dialog::backdrop {
        background: rgba(0, 0, 0, 0.55);
        backdrop-filter: blur(2px);
      }

      .pick-sheet {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 18px;
        border-radius: ${unsafeCSS(VACUUM_PICK_SHEET_RADIUS)}px;
        background: var(--ha-card-background, var(--card-background-color));
        color: var(--primary-text-color);
      }

      .pick-title {
        margin: 2px 4px 8px;
        font-size: calc(17px * var(--m3-font-scale, 1));
        font-weight: 700;
      }

      .pick-option {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: ${unsafeCSS(VACUUM_PICK_OPTION_HEIGHT)}px;
        padding: 0 14px;
        border: none;
        border-radius: ${unsafeCSS(VACUUM_PICK_OPTION_RADIUS)}px;
        cursor: pointer;
        font-family: inherit;
        font-size: calc(15px * var(--m3-font-scale, 1));
        text-align: left;
        color: inherit;
        background: color-mix(in srgb, currentColor 6%, transparent);
        --mdc-icon-size: 22px;
      }

      .pick-option span {
        flex: 1;
      }

      /* The one in force is filled, the rest are quiet — the same rule the
         chips follow, so "this is the state" never reads as "press this". */
      .pick-option.current {
        background: var(--m3v-accent);
        color: var(--m3v-ink);
        font-weight: 700;
      }

      /* ---- the enlarged map ---------------------------------------------- */

      dialog.map-dialog {
        max-width: 96vw;
        width: 96vw;
        max-height: 94dvh;
        border: none;
        padding: 0;
        background: transparent;
        overflow: visible;
      }

      /* Only here does the picture take the gestures, and only here may the
         browser be stopped from panning the page underneath. */
      .map-stage {
        position: relative;
        overflow: hidden;
        border-radius: ${unsafeCSS(VACUUM_MAP_RADIUS)}px;
        background: color-mix(in srgb, var(--ha-card-background, var(--card-background-color)) 92%, transparent);
        line-height: 0;
        touch-action: none;
      }

      .map-stage.zoomed {
        cursor: grab;
      }

      .map-stage img {
        display: block;
        width: 100%;
        height: min(78dvh, 78vw);
        object-fit: contain;
        transform-origin: center;
        will-change: transform;
      }

      .map-actions {
        position: absolute;
        top: 8px;
        right: 8px;
        display: flex;
        gap: 8px;
      }

      .map-chip {
        position: absolute;
        top: 8px;
        right: 8px;
        border-radius: ${unsafeCSS(VACUUM_MAP_CHIP_RADIUS)}px;
        padding: 3px 8px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        line-height: 1.4;
        color: var(--m3p-text, var(--primary-text-color));
        background: color-mix(in srgb, var(--ha-card-background, var(--card-background-color)) 74%, transparent);
        backdrop-filter: blur(6px);
      }

      .scale-row {
        --level-accent: var(--m3v-accent);
        --level-accent-fg: var(--m3v-accent-fg, var(--m3v-accent));
        --level-ink: var(--m3v-ink);
      }

      .rooms {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .room {
        height: ${unsafeCSS(VACUUM_ROOM_HEIGHT)}px;
        border: none;
        border-radius: ${unsafeCSS(VACUUM_ROOM_RADIUS)}px;
        padding: 0 14px;
        background: color-mix(in srgb, var(--m3p-text, currentColor) 7%, transparent);
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        font-family: inherit;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        cursor: pointer;
        transition:
          border-radius 0.35s ${unsafeCSS(STANDARD_EASING)},
          background 0.25s ${unsafeCSS(STANDARD_EASING)};
      }

      .room.chosen {
        border-radius: ${unsafeCSS(VACUUM_ROOM_RADIUS_ACTIVE)}px;
        background: var(--m3v-accent);
        color: var(--m3v-ink);
      }

      .room:disabled {
        cursor: default;
        opacity: 0.4;
      }

      /* Air between the scales above and the rows of buttons and chips below:
         two dense pill rows straight under a slider read as one crowded block. */
      .free-buttons {
        margin-top: 4px;
      }

      .free-buttons.dimmed {
        opacity: 0.4;
        pointer-events: none;
      }

      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: ${unsafeCSS(VACUUM_CHIP_GAP)}px;
        margin-top: 4px;
      }

      /* Filled means it can be pressed; outlined means it is telling you
         something. The free buttons above are filled pills, and these chips used
         to be filled pills four pixels shorter — nobody could tell which of the
         two rows did anything. A status chip now has a rim and no fill, in its
         own colour, and only a chip that takes a tap is filled. */
      .chip {
        box-sizing: border-box;
        height: ${unsafeCSS(VACUUM_CHIP_HEIGHT)}px;
        border-radius: ${unsafeCSS(VACUUM_CHIP_RADIUS)}px;
        padding: 0 12px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        --mdc-icon-size: 15px;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        background: transparent;
        border: 1px solid color-mix(in srgb, currentColor 30%, transparent);
      }

      .chip.warn {
        color: var(--m3v-warn-ink, #f0a24a);
        background: color-mix(in srgb, #f0a24a 6%, transparent);
      }

      /* A reminder that can be ticked off is a button, so it looks like one. */
      .chip.tappable {
        border-color: transparent;
        background: color-mix(in srgb, currentColor 14%, transparent);
        font-family: inherit;
        font-weight: 600;
        cursor: pointer;
      }

      .chip-check {
        --mdc-icon-size: 14px;
        opacity: 0.7;
      }

      /* Never collapsed into the overflow, and never quiet — but still a rim,
         not a fill: an error is information, not something to press. */
      .chip.error {
        color: var(--m3v-error-ink, #e57368);
        background: color-mix(in srgb, #e57368 8%, transparent);
        border-color: color-mix(in srgb, #e57368 45%, transparent);
      }


      @media (prefers-reduced-motion: reduce) {
        .primary,
        .fan,
        .icon-swatch,
        .status,
        .secondary {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-vacuum-card": M3VacuumCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-vacuum-card",
  name: "M3 Vacuum Card",
  description:
    "A Material 3 control surface for a robot vacuum: state, battery, start/pause and suction, with every companion entity discovered on the device. Built for Roborock, usable with any vacuum entity.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
