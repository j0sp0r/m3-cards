import { RADIUS, TINT } from "./shared/tokens";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { CardFold } from "./shared/card-fold";
import { stateFill, stateRadius } from "./shared/state-shape";
import {
  LitElement,
  html,
  css,
  nothing,
  unsafeCSS,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { modeButtonsClass, modeButtonsStyles } from "./shared/mode-buttons";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  M3ClimateCardConfig,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  HvacMode,
  HassEntity,
  ClimateCardStyle,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_MODE_COLORS,
  MODE_ICONS,
  PRESET_ICONS,
  PRESET_ICON_FALLBACK,
  FAN_MODE_ICONS,
  FAN_MODE_ICON_FALLBACK,
  CLIMATE_FEATURE_FAN_MODE,
  WINDOW_OPEN_COLOR,
  DEFAULT_BATTERY_THRESHOLD,
  DEFAULT_TEMP_STEP,
  CLIMATE_BAND_ROW_GAP,
  CLIMATE_STEPPER_VALUE_MAX_PX,
  CLIMATE_STEPPER_VALUE_MIN_PX,
  CLIMATE_STEPPER_VALUE_CQI,
  CLIMATE_STEPPER_UNIT_EM,
  DEFAULT_CLIMATE_RADIUS,
  MODE_PILL_BORDER_PX,
  MODE_PILL_INK_TARGET,
  MODE_PILL_LINE_PERCENT,
  MODE_PILL_WASH_PERCENT,
  SETPOINT_LINE_PERCENT,
  SETPOINT_WASH_PERCENT,
  EXPRESSIVE_STEPPER_OUTER_RADIUS_PX,
  EXPRESSIVE_STEPPER_INNER_RADIUS_PX,
  EXPRESSIVE_SETPOINT_MIN_PX,
  EXPRESSIVE_STEPPER_HEIGHT_PX,
  EXPRESSIVE_STEPPER_GAP_PX,
  EXPRESSIVE_PILL_RADIUS_RESTING_PX,
  EXPRESSIVE_PILL_RADIUS_PRESSED_PX,
  EXPRESSIVE_PILL_MORPH_MS,
  resolveCornerRadius,
  CLIMATE_FRAMED_PADDING,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { glassCardStyles, glassCardClass } from "./shared/glass-card";
import {
  resolveActionGlow,
  renderActionGlow,
  actionGlowStyles,
} from "./shared/action-glow";
import {
  resolveSetpointSurface,
  setpointSurfaceStyles,
  heroTempStyles,
} from "./shared/climate-surface";
import { hassChangeMatters } from "./shared/should-update";
import { isBeingEdited, setCardHidden } from "./shared/card-hidden";
import { formatNumber } from "./shared/formatting";
import { renderMissingEntity } from "./shared/glass-card";
import { foregroundOn, tintOn, foregroundColor, resolveThemeColor, inkOn } from "./shared/color-config";
import { shouldAnimate } from "./shared/animation";
import { migrateAnimationsField } from "./shared/config-migration";
import { activateOnKey } from "./shared/a11y";
import { SetpointDraft, parseTarget } from "./shared/setpoint-draft";
import {
  SWING_AXES,
  currentSwingMode,
  swingModeIcon,
  swingModes,
  type SwingAxis,
} from "./shared/climate-swing";
import { openDropdownMenu, closeDropdownMenu } from "./shared/dropdown-menu";
import { TemplatedCard } from "./shared/templated-card";
import {
  nudgeRange,
  readClimateTarget,
  boundMode,
  setTargetRange,
  setTargetTemperature,
  type TargetBound,
} from "./shared/climate-target";
import { openEntityDetail } from "./shared/entity-detail";
import { heats, pickEntity } from "./shared/stub-entity";

console.info(
  `%c M3-CLIMATE-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #5dcaa5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #5dcaa5; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/** The per-render values both styles share — see `_resolveView`. */
type ClimateView = ReturnType<M3ClimateCard["_resolveView"]>;

/** One swing axis the card shows: its values and the current one. */
interface SwingRow {
  axis: SwingAxis;
  modes: string[];
  current?: string;
}

@customElement("m3-climate-card")
export class M3ClimateCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  /** Home Assistant sets these on the card, or on its wrapper, while the dashboard is edited. */
  @property({ type: Boolean }) public editMode = false;
  @property({ type: Boolean }) public preview = false;
  /** `unavailable_style: hidden` applies: the card is off the dashboard. Set in render. */
  private _away = false;

  @state() private _config?: M3ClimateCardConfig;
  @state() private _presetMenuOpen = false;
  @state() private _modeMenuOpen = false;
  @state() private _fanMenuOpen = false;
  /** The swing axis whose menu is open, for its button's aria-expanded. */
  @state() private _swingMenuOpen?: SwingAxis;
  /** Bumped when a draft target moves: a draft is not a property. */
  @state() private _draftTick = 0;
  /** The target being typed in ("single", "low", "high"), while its field is open. */
  @state() private _editing?: string;
  private _editCancelled = false;
  private _draft = new SetpointDraft(this, () => {
    this._draftTick += 1;
  });

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./editor"));
    return document.createElement(
      "m3-climate-card-editor",
    ) as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(
    hass: HomeAssistant,
  ): M3ClimateCardConfig {
    const climateEntity = pickEntity(hass, { domains: ["climate"], prefer: [heats] });
    return {
      type: "custom:m3-climate-card",
      entity: climateEntity,
      show_presets: true,
      show_sensors: true,
      glass_background: true,
    };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, [
      this._config?.entity,
      this._config?.temperature_sensor,
      this._config?.humidity_sensor,
      this._config?.window_sensor,
      this._config?.battery_sensor,
    ]);
  }

  /** collapsible: the header alone while folded. */
  private _fold = new CardFold(this, "m3-climate-folded");

  public setConfig(config: M3ClimateCardConfig): void {
    if (!config.entity) {
      return this.askFor("entity");
    }
    this._config = migrateAnimationsField({
      show_presets: true,
      show_sensors: true,
      glass_background: true,
      battery_threshold: DEFAULT_BATTERY_THRESHOLD,
      ...config,
    });
    this._fold.configure(config, config.entity);
  }

  public getCardSize(): number {
    return 4;
  }

  public getGridOptions(): LovelaceGridOptions {
    return {
      columns: 6,
      rows: "auto",
      min_columns: 6,
      // The expressive hero figure plus the setpoint row and the control row
      // no longer fit in three grid rows without clipping. `rows: "auto"`
      // still sizes the card to its content either way; this only stops a
      // manual resize below what fits.
      min_rows: this._style === "expressive" ? 4 : 3,
    };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    // The dropdown lives on document.body, so it would outlive a card removed
    // while its menu is open (view switch, editor preview).
    if (this._modeMenuOpen || this._presetMenuOpen || this._fanMenuOpen || this._swingMenuOpen)
      closeDropdownMenu();
  }

  private get _style(): ClimateCardStyle {
    return this._config?.style ?? "tiles";
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _modeColor(mode: string): string {
    const override = (
      this._config?.mode_colors as Record<string, string> | undefined
    )?.[mode];
    const resolved =
      override || DEFAULT_MODE_COLORS[mode as HvacMode] || DEFAULT_MODE_COLORS.off;
    return resolveThemeColor(resolved);
  }

  private _modeIcon(mode: string): string {
    return MODE_ICONS[mode as HvacMode] ?? "mdi:thermostat";
  }

  private _resolveColor(value: string): string {
    return resolveThemeColor(value);
  }

  private _defaultIcon(hvacModes: string[]): string {
    const canHeat = hvacModes.includes("heat");
    const canCool = hvacModes.includes("cool") || hvacModes.includes("heat_cool");
    if (canHeat && !canCool) return "mdi:radiator";
    return "mdi:air-conditioner";
  }

  private _formatNumber(value: number, digits = 1): string {
    return formatNumber(this._language, value, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  private _fireMoreInfo(entityId?: string): void {
    openEntityDetail(this, entityId);
  }

  private _selectMode(mode: string, unavailable: boolean): void {
    if (unavailable || !this.hass || !this._config) return;
    this.hass.callService("climate", "set_hvac_mode", {
      entity_id: this._config.entity,
      hvac_mode: mode,
    });
  }

  private _selectPreset(preset: string, unavailable: boolean): void {
    if (unavailable || !this.hass || !this._config) return;
    this.hass.callService("climate", "set_preset_mode", {
      entity_id: this._config.entity,
      preset_mode: preset,
    });
  }

  private _selectFanMode(fanMode: string, unavailable: boolean): void {
    if (unavailable || !this.hass || !this._config) return;
    this.hass.callService("climate", "set_fan_mode", {
      entity_id: this._config.entity,
      fan_mode: fanMode,
    });
  }

  private _selectSwingMode(axis: SwingAxis, mode: string, unavailable: boolean): void {
    if (unavailable || !this.hass || !this._config) return;
    const spec = SWING_AXES[axis];
    this.hass.callService("climate", spec.service, {
      entity_id: this._config.entity,
      [spec.field]: mode,
    });
  }

  // As with the fan: the values Home Assistant defines are translated, anything
  // an integration made up ("left", "swing", "3") is shown tidied up.
  private _swingModeLabel(axis: SwingAxis, mode?: string): string {
    if (!mode) return this._t(SWING_AXES[axis].titleKey);
    const key = `swing_mode_${mode.toLowerCase()}` as TranslationKey;
    const translated = this._t(key);
    if (translated !== key) return translated;
    return mode.charAt(0).toUpperCase() + mode.slice(1).replace(/_/g, " ");
  }

  private _openSwingMenu(event: Event, row: SwingRow, unavailable: boolean): void {
    if (unavailable || row.modes.length === 0) return;
    this._swingMenuOpen = row.axis;
    openDropdownMenu({
      anchor: event.currentTarget as HTMLElement,
      label: this._t(SWING_AXES[row.axis].titleKey),
      items: row.modes.map((mode) => ({
        value: mode,
        label: this._swingModeLabel(row.axis, mode),
        icon: swingModeIcon(mode) ?? SWING_AXES[row.axis].icon,
        selected: mode === row.current,
      })),
      onSelect: (mode) => this._selectSwingMode(row.axis, mode, unavailable),
      onClose: () => {
        this._swingMenuOpen = undefined;
      },
    });
  }

  private _fanModeIcon(fanMode?: string): string {
    if (!fanMode) return FAN_MODE_ICON_FALLBACK;
    return FAN_MODE_ICONS[fanMode.toLowerCase()] ?? FAN_MODE_ICON_FALLBACK;
  }

  /** Whether the mode has an icon of its own, or has to be shown by name. */
  private _fanModeHasIcon(fanMode: string): boolean {
    return fanMode.toLowerCase() in FAN_MODE_ICONS;
  }

  // The names HA defines are translated; anything an integration made up
  // ("turbo", "level_4", "3") is shown as it comes, tidied up.
  private _fanModeLabel(fanMode?: string): string {
    if (!fanMode) return this._t("fan_mode");
    const key = `fan_mode_${fanMode.toLowerCase()}` as TranslationKey;
    const translated = this._t(key);
    if (translated !== key) return translated;
    return fanMode.charAt(0).toUpperCase() + fanMode.slice(1).replace(/_/g, " ");
  }

  private _openFanMenu(
    event: Event,
    fanModes: string[],
    currentFanMode: string | undefined,
    unavailable: boolean,
  ): void {
    if (unavailable || fanModes.length === 0) return;
    this._fanMenuOpen = true;
    openDropdownMenu({
      anchor: event.currentTarget as HTMLElement,
      label: this._t("fan_mode"),
      items: fanModes.map((fanMode) => ({
        value: fanMode,
        label: this._fanModeLabel(fanMode),
        icon: this._fanModeIcon(fanMode),
        selected: fanMode === currentFanMode,
      })),
      onSelect: (fanMode) => this._selectFanMode(fanMode, unavailable),
      onClose: () => {
        this._fanMenuOpen = false;
      },
    });
  }

  // Style `expressive` collapses the mode row into one button. It opens a picker
  // when there is a real choice to make; with exactly two modes left (say only
  // "auto" and "off" after hiding "heat") a menu is ceremony for a binary
  // switch, so a tap flips straight to the other one.
  private _handleModeButtonClick(
    event: Event,
    hvacModes: string[],
    currentMode: string,
    statusText: string,
    unavailable: boolean,
  ): void {
    // A single mode has nothing to switch to — no menu, no no-op service call.
    if (unavailable || hvacModes.length < 2) return;
    if (hvacModes.length === 2) {
      const next = hvacModes.find((m) => m !== currentMode) ?? hvacModes[0];
      this._selectMode(next, unavailable);
      return;
    }
    this._modeMenuOpen = true;
    openDropdownMenu({
      anchor: event.currentTarget as HTMLElement,
      label: statusText,
      items: hvacModes.map((mode) => ({
        value: mode,
        label: this._t(mode as TranslationKey) ?? mode,
        icon: this._modeIcon(mode),
        selected: mode === currentMode,
      })),
      onSelect: (mode) => this._selectMode(mode, unavailable),
      onClose: () => {
        this._modeMenuOpen = false;
      },
    });
  }

  private _openPresetMenu(
    event: Event,
    presetModes: string[],
    currentPreset: string | undefined,
    unavailable: boolean,
  ): void {
    if (unavailable || presetModes.length === 0) return;
    this._presetMenuOpen = true;
    openDropdownMenu({
      anchor: event.currentTarget as HTMLElement,
      label: this._t("select_preset"),
      items: presetModes.map((preset) => ({
        value: preset,
        label: this._presetPillLabel(preset),
        icon: this._presetIcon(preset),
        selected: preset === currentPreset,
      })),
      onSelect: (preset) => this._selectPreset(preset, unavailable),
      onClose: () => {
        this._presetMenuOpen = false;
      },
    });
  }

  // Style `tiles` keeps its single preset button cycling through the list.
  private _cyclePreset(
    presetModes: string[],
    currentPreset: string | undefined,
    unavailable: boolean,
  ): void {
    if (unavailable || !this.hass || !this._config || presetModes.length === 0)
      return;
    const currentIndex = currentPreset ? presetModes.indexOf(currentPreset) : -1;
    const next = presetModes[(currentIndex + 1) % presetModes.length];
    this._selectPreset(next, unavailable);
  }

  private _handleStep(
    direction: 1 | -1,
    currentTemp: number,
    step: number,
    min: number,
    max: number,
    unavailable: boolean,
  ): void {
    if (unavailable || !this.hass || !this._config) return;
    // From the draft: a step taken before the thermostat confirmed the last
    // one goes on from there instead of repeating it.
    const base = this._draft.get("single", currentTemp) ?? currentTemp;
    let next = base + direction * step;
    next = Math.min(max, Math.max(min, next));
    next = Number((Math.round(next / step) * step).toFixed(4));
    const entity = this._config.entity;
    this._draft.set({ single: next }, () => setTargetTemperature(this.hass, entity, next));
  }

  /** A typed target: sent at once, a band's other bound kept a step away. */
  private _commitTyped(
    key: string,
    text: string,
    limits: { step: number; min: number; max: number },
    current: { value?: number; low?: number; high?: number },
  ): void {
    this._editing = undefined;
    if (!this.hass || !this._config) return;
    const v = parseTarget(text, limits);
    if (v === undefined) return;
    const entity = this._config.entity;
    if (key === "single") {
      this._draft.set({ single: v }, () => setTargetTemperature(this.hass, entity, v), true);
      return;
    }
    const low = this._draft.get("low", current.low);
    const high = this._draft.get("high", current.high);
    if (low === undefined || high === undefined) return;
    const range =
      key === "low"
        ? { low: Math.min(v, high - limits.step), high }
        : { low, high: Math.max(v, low + limits.step) };
    this._draft.set(range, () => setTargetRange(this.hass, entity, range), true);
  }

  /** Opens the typed field (the default), or the details with `more_info`. */
  private _tapTarget(key: string, disabled: boolean): void {
    if (this._config?.target_tap_action !== "more_info" && !disabled) {
      this._editCancelled = false;
      this._editing = key;
      return;
    }
    this._fireMoreInfo(this._config?.entity);
  }

  /** The typed field, in place of the reading. */
  private _renderTargetInput(label: string, value: number | undefined, onTyped: (text: string) => void) {
    return html`<input
      class="target-input"
      type="text"
      inputmode="decimal"
      enterkeyhint="done"
      aria-label=${label}
      .value=${value === undefined ? "" : this._formatNumber(value)}
      @click=${(e: Event) => e.stopPropagation()}
      @keydown=${(e: KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          this._editCancelled = true;
          this._editing = undefined;
        }
      }}
      @blur=${(e: FocusEvent) => {
        if (this._editCancelled) {
          this._editCancelled = false;
          return;
        }
        onTyped((e.target as HTMLInputElement).value);
      }}
    />`;
  }

  protected updated(changed: PropertyValues): void {
    super.updated?.(changed);
    setCardHidden(this, this._away);
    {
      const st = this._config ? this.hass?.states[this._config.entity]?.state : undefined;
      this._fold.sync(!!st && st !== "off" && st !== "unavailable" && st !== "unknown");
    }
    if (changed.has("_editing") && this._editing) {
      const input = this.renderRoot.querySelector<HTMLInputElement>(".target-input");
      input?.focus();
      input?.select();
    }
  }

  /**
   * Moves one bound of a band.
   *
   * The arithmetic is `nudgeRange`'s, not this card's: it is the part that
   * has to know that the two bounds may neither cross nor meet, and it is
   * shared with the mini card so both stop at the same place. The service
   * call sends both bounds even though one moved — see `setTargetRange`.
   */
  private _handleBandStep(
    bound: TargetBound,
    current: { low?: number; high?: number },
    direction: 1 | -1,
    limits: { step: number; min: number; max: number },
    unavailable: boolean,
  ): void {
    if (unavailable || !this.hass || !this._config) return;
    const base = { low: this._draft.get("low", current.low), high: this._draft.get("high", current.high) };
    const next = nudgeRange(base, bound, direction * limits.step, limits);
    if (!next) return;
    const entity = this._config.entity;
    this._draft.set({ low: next.low, high: next.high }, () => setTargetRange(this.hass, entity, next));
  }

  /**
   * One stepper row: minus, the reading with its label, plus.
   *
   * A single setpoint renders one of these and a band renders two, so the
   * band inherits the card's control vocabulary instead of introducing a
   * second one. `stepLabels` is only set for a band, where two identical
   * "+" buttons would otherwise be indistinguishable to a screen reader.
   *
   * `accent` is likewise only set for a band: it colours the reading so the
   * two rows are told apart at a glance rather than by reading their labels.
   * A row with nothing to show keeps the plain dash — a coloured "–" would
   * claim a setpoint that is not there.
   */
  private _renderStepper(opts: {
    value?: number;
    /** Announced to a screen reader; always set, never drawn on its own. */
    label: string;
    /** Drawn under the reading. Only a band sets one: its two rows need
     * telling apart. A single setpoint does not — "Zieltemperatur" under the
     * one number a thermostat has is the card repeating itself, and at a
     * narrow width it was the first thing to be cut off. `expressive` has
     * always left it out here; `tiles` now matches. */
    caption?: string;
    unit: string;
    blank: boolean;
    disabled: boolean;
    accent?: string;
    stepLabels?: { minus: string; plus: string };
    onStep: (direction: 1 | -1) => void;
    /** Which target this row is: "single", "low" or "high". */
    editKey: string;
    onTyped: (text: string) => void;
  }) {
    const { value, label, caption, unit, blank, disabled, accent, stepLabels, onStep, editKey, onTyped } = opts;
    const minus = this._draft.hold(() => onStep(-1));
    const plus = this._draft.hold(() => onStep(1));
    const editing = this._editing === editKey && !disabled;
    const missing = blank || value === undefined;
    // Number and unit are separate elements so the unit can ride smaller —
    // but they are one reading, which `white-space: nowrap` on .value keeps
    // together. The space lives inside the unit's span so it is set at the
    // unit's size and still copies out as "18,0 °C".
    const reading = missing ? "–" : this._formatNumber(value);
    const valueStyle = accent && !missing ? `color: ${accent};` : nothing;
    return html`
      <div class="stepper-row">
        <button
          class="stepper-btn minus"
          ?disabled=${disabled}
          aria-label=${stepLabels?.minus ?? `${label} −`}
          @pointerdown=${minus.down}
          @pointerup=${minus.up}
          @pointerleave=${minus.up}
          @pointercancel=${minus.up}
          @click=${minus.click}
          @contextmenu=${minus.menu}
        >
          −
        </button>
        <div
          class="stepper-display"
          role="button"
          tabindex="0"
          aria-label=${label}
          @click=${() => this._tapTarget(editKey, disabled || missing)}
          @keydown=${activateOnKey(() => this._tapTarget(editKey, disabled || missing))}
        >
          ${editing
            ? html`<div class="value" style=${valueStyle}>${this._renderTargetInput(label, value, onTyped)}<span class="unit"> ${unit}</span></div>`
            : html`<div class="value" style=${valueStyle}>${reading}${missing
                ? nothing
                : html`<span class="unit"> ${unit}</span>`}</div>`}
          ${caption ? html`<div class="label">${caption}</div>` : nothing}
        </div>
        <button
          class="stepper-btn plus"
          ?disabled=${disabled}
          aria-label=${stepLabels?.plus ?? `${label} +`}
          @pointerdown=${plus.down}
          @pointerup=${plus.up}
          @pointerleave=${plus.up}
          @pointercancel=${plus.up}
          @click=${plus.click}
          @contextmenu=${plus.menu}
        >
          +
        </button>
      </div>
    `;
  }

  /** Everything both styles read off `hass`, resolved once. The two render
   *  methods below are then pure markup — the only values they resolve for
   *  themselves are the ones whose defaults genuinely differ per style. */
  private _resolveView(entity: HassEntity) {
    const config = this._config!;
    const attrs = entity.attributes ?? {};
    const unavailable =
      entity.state === "unavailable" || entity.state === "unknown";
    const dimUnavailable = unavailable && config.unavailable_style !== "normal";
    const currentMode = entity.state as HvacMode;
    const modeColor = this._modeColor(unavailable ? "off" : currentMode);
    const offColor = this._modeColor("off");
    const active = !unavailable && currentMode !== "off";

    const iconActiveColor = config.icon_active_color
      ? this._resolveColor(config.icon_active_color)
      : "var(--primary-color)";
    const iconInactiveColor = config.icon_inactive_color
      ? this._resolveColor(config.icon_inactive_color)
      : "var(--primary-color)";
    const iconColor = active ? iconActiveColor : iconInactiveColor;

    const hvacModesRaw: string[] = Array.isArray(attrs.hvac_modes)
      ? attrs.hvac_modes
      : [];
    const hiddenModes = new Set(config.hidden_modes ?? []);
    const hvacModes = [
      ...hvacModesRaw.filter((m) => m === "off"),
      ...hvacModesRaw.filter((m) => m !== "off"),
    ].filter((m) => !hiddenModes.has(m));

    const name = config.name || attrs.friendly_name || config.entity;
    const icon = config.icon || this._defaultIcon(hvacModesRaw);
    const statusText = unavailable
      ? this._t("unavailable")
      : this._t(currentMode as TranslationKey) ?? currentMode;

    const windowEntity = config.window_sensor
      ? this.hass!.states[config.window_sensor]
      : undefined;
    const windowOpen = windowEntity?.state === "on";

    const batteryEntity = config.battery_sensor
      ? this.hass!.states[config.battery_sensor]
      : undefined;
    const batteryValue = batteryEntity ? parseFloat(batteryEntity.state) : NaN;
    const batteryThreshold =
      config.battery_threshold ?? DEFAULT_BATTERY_THRESHOLD;
    const batteryLow =
      !isNaN(batteryValue) && batteryValue <= batteryThreshold;

    const tempEntity = config.temperature_sensor
      ? this.hass!.states[config.temperature_sensor]
      : undefined;
    const currentTemperature =
      tempEntity !== undefined
        ? parseFloat(tempEntity.state)
        : typeof attrs.current_temperature === "number"
          ? attrs.current_temperature
          : undefined;

    const humidityEntity = config.humidity_sensor
      ? this.hass!.states[config.humidity_sensor]
      : undefined;
    const currentHumidity =
      humidityEntity !== undefined
        ? parseFloat(humidityEntity.state)
        : typeof attrs.current_humidity === "number"
          ? attrs.current_humidity
          : undefined;

    const tempUnit = this.hass!.config?.unit_system?.temperature ?? "°C";

    const presetModes: string[] = Array.isArray(attrs.preset_modes)
      ? attrs.preset_modes
      : [];

    // The fan speed (#53) is opt-in: an air conditioner's card should not
    // grow a row on update. It needs the entity to report its modes; the
    // feature bit is checked too, so an integration that lists modes it then
    // refuses does not get a row of dead buttons.
    const fanModes: string[] = Array.isArray(attrs.fan_modes)
      ? attrs.fan_modes.filter((m: unknown): m is string => typeof m === "string")
      : [];
    const fanSupported =
      fanModes.length > 0 &&
      ((attrs.supported_features ?? 0) & CLIMATE_FEATURE_FAN_MODE) !== 0;
    const showFanModes =
      config.show_fan_modes === true &&
      fanSupported &&
      (config.fan_modes_when !== "fan_only" ||
        unavailable ||
        currentMode === "fan_only");
    const currentFanMode =
      typeof attrs.fan_mode === "string" ? attrs.fan_mode : undefined;

    // Swing (Reddit), opt-in per axis like the fan speed: up/down and
    // left/right are separate settings in Home Assistant.
    const swingRows: SwingRow[] = (
      [
        ["vertical", config.show_swing_modes],
        ["horizontal", config.show_swing_horizontal_modes],
      ] as const
    )
      .filter(([, shown]) => shown === true)
      .map(([axis]) => ({ axis, modes: swingModes(attrs, axis), current: currentSwingMode(attrs, axis) }))
      .filter((row) => row.modes.length > 0);

    // In heat/cool a thermostat holds a band rather than one setpoint. The
    // attributes decide which it is — see shared/climate-target.ts.
    const target = readClimateTarget(attrs);
    const step: number = attrs.target_temp_step ?? DEFAULT_TEMP_STEP;
    const minTemp: number = attrs.min_temp ?? 7;
    const maxTemp: number = attrs.max_temp ?? 35;
    const limits = { step, min: minTemp, max: maxTemp };

    return {
      attrs,
      unavailable,
      dimUnavailable,
      currentMode,
      modeColor,
      offColor,
      active,
      iconColor,
      hvacModes,
      name,
      icon,
      statusText,
      windowOpen,
      batteryLow,
      batteryValue,
      currentTemperature,
      currentHumidity,
      tempUnit,
      presetModes,
      showPresets: config.show_presets !== false && presetModes.length > 0,
      showSensors: config.show_sensors !== false,
      presetStyle: config.preset_style ?? "chip",
      fanModes,
      showFanModes,
      currentFanMode,
      swingRows,
      tempInHeader: config.temperature_chip_placement === "header",
      target,
      step,
      minTemp,
      maxTemp,
      limits,
      radius: resolveCornerRadius(stateRadius(config, active, DEFAULT_CLIMATE_RADIUS), config.corners),
      fill: stateFill(this, config, active, modeColor),
      heightStyle: config.height ? `min-height: ${config.height}px;` : "",
      animClass: shouldAnimate(config.animation) ? "" : "no-animations",
    };
  }

  protected render() {
    this._away = false;
    if (!this._config || !this.hass) return nothing;

    const entity = this.hass.states[this._config.entity];

    if (!entity) {
      return renderMissingEntity(this._config.entity);
    }

    const unavailable =
      entity.state === "unavailable" || entity.state === "unknown";
    this._away = unavailable && this._config.unavailable_style === "hidden" && !isBeingEdited(this);
    if (this._away) return nothing;

    const view = this._resolveView(entity);
    return this._style === "expressive"
      ? this._renderExpressive(view)
      : this._renderTiles(view);
  }

  /** The header is the one part both styles draw identically. */
  private _renderHeader(v: ClimateView): TemplateResult {
    return html`
      <div
        class="header m3-no-state"
        role="button"
        tabindex="0"
        aria-label=${v.name}
        @click=${() => this._fireMoreInfo(this._config?.entity)}
        @keydown=${activateOnKey(() => this._fireMoreInfo(this._config?.entity))}
      >
        <div class="icon-container" m3-icon>
          <ha-icon icon=${v.icon}></ha-icon>
        </div>
        <div class="header-text">
          <div class="name">${v.name}</div>
          ${this._config?.show_header_status !== false
            ? html`<div class="status">${v.statusText}</div>`
            : nothing}
        </div>
        <div class="header-chips">
          ${v.windowOpen
            ? html`
                <div class="status-chip window-chip">
                  <ha-icon icon="mdi:window-open-variant"></ha-icon>
                  <span>${this._t("open")}</span>
                </div>
              `
            : nothing}
          ${v.tempInHeader && v.currentTemperature !== undefined
            ? html`
                <div class="status-chip">
                  <ha-icon icon="mdi:thermometer"></ha-icon>
                  <span
                    >${v.unavailable
                      ? "–"
                      : `${this._formatNumber(v.currentTemperature)} ${v.tempUnit}`}</span
                  >
                </div>
              `
            : nothing}
          ${v.batteryLow
            ? html`
                <div class="status-chip battery-chip">
                  <ha-icon icon="mdi:battery-alert"></ha-icon>
                  <span>${Math.round(v.batteryValue)}%</span>
                </div>
              `
            : nothing}
          ${this._fold.arrow(v.name) ?? nothing}
        </div>
      </div>
    `;
  }

  // ---- style: tiles ---------------------------------------------------------
  // The original layout, unchanged: every mode as its own pill, a sensor row,
  // and a −/target/+ stepper under it.
  private _renderTiles(v: ClimateView) {
    const config = this._config!;

    const plusActiveColor = config.plus_active_color
      ? this._resolveColor(config.plus_active_color)
      : v.modeColor;
    const plusInactiveColor = config.plus_inactive_color
      ? this._resolveColor(config.plus_inactive_color)
      : v.offColor;
    const plusColor = v.active ? plusActiveColor : plusInactiveColor;

    const minusActiveColor = config.minus_active_color
      ? this._resolveColor(config.minus_active_color)
      : "var(--primary-text-color)";
    const minusInactiveColor = config.minus_inactive_color
      ? this._resolveColor(config.minus_inactive_color)
      : "var(--primary-text-color)";
    const minusColor = v.active ? minusActiveColor : minusInactiveColor;

    return html`
      <ha-card
        style=${`--m3-mode-color: ${v.modeColor}; --m3-icon-color: ${v.iconColor}; --m3-icon-ink: ${foregroundOn(v.iconColor, tintOn(this, v.iconColor, config.icon_opacity, TINT.container), 3, this)}; --m3-plus-color: ${plusColor}; --m3-minus-color: ${minusColor}; --m3-icon-bg: ${tintOn(this, v.iconColor, config.icon_opacity, TINT.container)}; --m3-plus-bg: ${tintOn(this, plusColor, config.plus_opacity, TINT.container)}; --m3-minus-bg: ${tintOn(this, minusColor, config.minus_opacity, TINT.subtle)}; border-radius: ${v.radius};`}
        class=${v.dimUnavailable ? "unavailable" : ""}
      >
        <div
          class="card-inner style-tiles ${glassCardClass(config.glass_background)} ${v.animClass} ${this._fold.folded ? "folded" : ""}"
          style=${`border-radius: ${v.radius}; ${v.heightStyle}${v.fill}`}
        >
          ${this._renderHeader(v)}

          <div class="mode-row ${modeButtonsClass(config.mode_buttons)}">
            ${v.hvacModes.map((mode) => {
              const active = mode === v.currentMode && !v.unavailable;
              return html`
                <button
                  class="pill ${active ? "active" : ""}"
                  style=${`--pill-color: ${this._modeColor(mode)}; --pill-ink: ${inkOn(this._modeColor(mode), this)}; --pill-fg: ${foregroundColor(this, this._modeColor(mode), 3)};`}
                  ?disabled=${v.dimUnavailable}
                  aria-label=${this._t(mode as TranslationKey)}
                  title=${this._t(mode as TranslationKey)}
                  @click=${() => this._selectMode(mode, v.dimUnavailable)}
                >
                  <ha-icon icon=${this._modeIcon(mode)}></ha-icon>
                </button>
              `;
            })}
            ${v.showPresets && v.presetStyle === "pill"
              ? html`
                  <button
                    class="pill"
                    ?disabled=${v.dimUnavailable}
                    aria-label=${this._presetPillLabel(v.attrs.preset_mode)}
                    title=${this._presetPillLabel(v.attrs.preset_mode)}
                    @click=${() =>
                      this._cyclePreset(
                        v.presetModes,
                        v.attrs.preset_mode,
                        v.dimUnavailable,
                      )}
                  >
                    <ha-icon
                      icon=${this._presetIcon(v.attrs.preset_mode)}
                    ></ha-icon>
                  </button>
                `
              : nothing}
          </div>

          ${v.swingRows.length
            ? this._renderAirflowRow(v)
            : v.showFanModes
              ? this._renderFanRow(v)
              : nothing}

          ${v.showSensors &&
          ((v.currentTemperature !== undefined && !v.tempInHeader) ||
            v.currentHumidity !== undefined)
            ? html`
                <div class="info-row">
                  ${v.currentTemperature !== undefined && !v.tempInHeader
                    ? html`
                        <div class="sensor-chip">
                          <ha-icon icon="mdi:thermometer"></ha-icon>
                          <span
                            >${v.unavailable
                              ? "–"
                              : `${this._formatNumber(v.currentTemperature)} ${v.tempUnit}`}</span
                          >
                        </div>
                      `
                    : nothing}
                  ${v.currentHumidity !== undefined
                    ? html`
                        <div class="sensor-chip">
                          <ha-icon icon="mdi:water-percent"></ha-icon>
                          <span
                            >${v.unavailable
                              ? "–"
                              : `${this._formatNumber(v.currentHumidity, 0)} %`}</span
                          >
                        </div>
                      `
                    : nothing}
                </div>
              `
            : nothing}
          ${v.showPresets && v.presetStyle === "chip"
            ? html`
                <button
                  class="preset-chip"
                  ?disabled=${v.dimUnavailable}
                  @click=${() =>
                    this._cyclePreset(
                      v.presetModes,
                      v.attrs.preset_mode,
                      v.dimUnavailable,
                    )}
                >
                  ${this._presetLabel(v.attrs.preset_mode)}
                </button>
              `
            : nothing}

          ${v.target.kind === "range"
            ? this._renderBand(v.target, v.limits, v.tempUnit, v.unavailable, v.dimUnavailable)
            : (() => {
                const target = v.target;
                return this._renderStepper({
                  value: this._draft.get("single", target.value),
                  editKey: "single",
                  onTyped: (text: string) => this._commitTyped("single", text, v.limits, target),
                  label: this._t("target_temperature"),
                  unit: v.tempUnit,
                  blank: v.unavailable,
                  disabled: v.dimUnavailable || target.value === undefined,
                  onStep: (direction) =>
                    target.value !== undefined &&
                    this._handleStep(
                      direction,
                      target.value,
                      v.step,
                      v.minTemp,
                      v.maxTemp,
                      v.dimUnavailable,
                    ),
                });
              })()}
        </div>
      </ha-card>
    `;
  }

  /**
   * A band as two stepper rows: heat to, cool above.
   *
   * Not a two-handle slider. This card's target is a large reading with a
   * minus and a plus either side of it, docked to the bottom — a drag track
   * would be a second idiom for the same job, and on a six-column tile two
   * handles land close enough together to fight each other's touch targets.
   * Stacking the row the card already has says which bound is which in its
   * own label, and both bounds are adjusted exactly where one used to be.
   *
   * Either bound missing disables both rows: `nudgeRange` needs the pair to
   * keep them apart, and a half-known band is one the card must not move.
   *
   * Each row's reading is painted in its own end's colour — the heat and the
   * cool of the mode row above it, so a `mode_colors` override reaches here
   * too. See `boundMode` for which way round and why.
   */
  private _renderBand(
    target: { low?: number; high?: number },
    limits: { step: number; min: number; max: number },
    unit: string,
    unavailable: boolean,
    dimUnavailable: boolean,
  ) {
    const incomplete = target.low === undefined || target.high === undefined;
    const disabled = dimUnavailable || incomplete;
    const lowLabel = this._t("target_temp_low");
    const highLabel = this._t("target_temp_high");
    const boundAccent = (bound: TargetBound) =>
      foregroundColor(this, this._modeColor(boundMode(bound)));
    return html`
      <div
        class="stepper-band"
        role="group"
        aria-label=${this._t("target_temp_range")}
      >
        ${this._renderStepper({
          value: this._draft.get("low", target.low),
          editKey: "low",
          onTyped: (text: string) => this._commitTyped("low", text, limits, target),
          label: lowLabel,
          caption: lowLabel,
          unit,
          blank: unavailable,
          disabled,
          accent: boundAccent("low"),
          stepLabels: { minus: `${lowLabel} −`, plus: `${lowLabel} +` },
          onStep: (direction) =>
            this._handleBandStep("low", target, direction, limits, dimUnavailable),
        })}
        ${this._renderStepper({
          value: this._draft.get("high", target.high),
          editKey: "high",
          onTyped: (text: string) => this._commitTyped("high", text, limits, target),
          label: highLabel,
          caption: highLabel,
          unit,
          blank: unavailable,
          disabled,
          accent: boundAccent("high"),
          stepLabels: { minus: `${highLabel} −`, plus: `${highLabel} +` },
          onStep: (direction) =>
            this._handleBandStep("high", target, direction, limits, dimUnavailable),
        })}
      </div>
    `;
  }

  /**
   * Style `expressive` only: one connected setpoint control — round on the
   * outside, square on the inside — instead of `tiles`' two circular buttons
   * either side of a floating pill. A single setpoint renders one of these;
   * `_renderExpressiveBand` renders two, stacked, for a heat/cool band.
   */
  private _renderExpressiveSetpoint(opts: {
    value?: number;
    unit: string;
    blank: boolean;
    disabled: boolean;
    caption?: string;
    ariaLabel: string;
    stepLabels?: { minus: string; plus: string };
    minusColor: string;
    plusColor: string;
    /** A band bound's own heat/cool colour, in place of the card's mode colour. */
    accent?: string;
    onStep: (direction: 1 | -1) => void;
    editKey: string;
    onTyped: (text: string) => void;
  }) {
    const {
      value,
      unit,
      accent,
      blank,
      disabled,
      caption,
      ariaLabel,
      stepLabels,
      minusColor,
      plusColor,
      onStep,
      editKey,
      onTyped,
    } = opts;
    const minus = this._draft.hold(() => onStep(-1));
    const plus = this._draft.hold(() => onStep(1));
    const editing = this._editing === editKey && !disabled;
    // The unit as Home Assistant reports it, like `tiles` prints it — a bare
    // degree sign would hide whether the number is °C or °F.
    const missing = blank || value === undefined;
    const reading = missing ? "–" : `${this._formatNumber(value)} ${unit}`;
    // A missing bound keeps the card's own surface: a coloured dash would
    // claim a heat or cool target that isn't there.
    const surface =
      accent && !missing
        ? resolveSetpointSurface(this, accent, undefined, SETPOINT_WASH_PERCENT, SETPOINT_LINE_PERCENT)
        : undefined;
    return html`
      <div class="setpoint-row">
        <button
          class="stepper-btn minus"
          style=${`--m3-stepper-color: ${minusColor};`}
          ?disabled=${disabled}
          aria-label=${stepLabels?.minus ?? `${ariaLabel} −`}
          @pointerdown=${minus.down}
          @pointerup=${minus.up}
          @pointerleave=${minus.up}
          @pointercancel=${minus.up}
          @click=${minus.click}
          @contextmenu=${minus.menu}
        >
          <ha-icon icon="mdi:minus"></ha-icon>
        </button>
        <div
          class="setpoint setpoint-surface"
          style=${surface
            ? `--m3-setpoint-bg: ${surface.bg}; --m3-setpoint-ink: ${surface.ink}; --m3-setpoint-line: ${surface.line};`
            : nothing}
          role="button"
          tabindex="0"
          aria-label=${ariaLabel}
          @click=${() => this._tapTarget(editKey, disabled || missing)}
          @keydown=${activateOnKey(() => this._tapTarget(editKey, disabled || missing))}
        >
          ${editing
            ? html`<span class="value">${this._renderTargetInput(ariaLabel, value, onTyped)} ${unit}</span>`
            : html`<span class="value">${reading}</span>`}
          ${caption ? html`<span class="caption">${caption}</span>` : nothing}
        </div>
        <button
          class="stepper-btn plus"
          style=${`--m3-stepper-color: ${plusColor};`}
          ?disabled=${disabled}
          aria-label=${stepLabels?.plus ?? `${ariaLabel} +`}
          @pointerdown=${plus.down}
          @pointerup=${plus.up}
          @pointerleave=${plus.up}
          @pointercancel=${plus.up}
          @click=${plus.click}
          @contextmenu=${plus.menu}
        >
          <ha-icon icon="mdi:plus"></ha-icon>
        </button>
      </div>
    `;
  }

  /** Style `expressive` only: a band as two connected setpoint controls,
   *  stacked — the same idiom `_renderBand` uses for `tiles`, re-skinned.
   *  Each bound wears the colour of its end, as in `tiles` (see `boundMode`). */
  private _renderExpressiveBand(
    target: { low?: number; high?: number },
    limits: { step: number; min: number; max: number },
    unit: string,
    unavailable: boolean,
    dimUnavailable: boolean,
    minusColor: string,
    plusColor: string,
  ) {
    const incomplete = target.low === undefined || target.high === undefined;
    const disabled = dimUnavailable || incomplete;
    const lowLabel = this._t("target_temp_low");
    const highLabel = this._t("target_temp_high");
    return html`
      <div
        class="setpoint-band"
        role="group"
        aria-label=${this._t("target_temp_range")}
      >
        ${this._renderExpressiveSetpoint({
          value: this._draft.get("low", target.low),
          editKey: "low",
          onTyped: (text: string) => this._commitTyped("low", text, limits, target),
          unit,
          blank: unavailable,
          disabled,
          caption: lowLabel,
          ariaLabel: lowLabel,
          stepLabels: { minus: `${lowLabel} −`, plus: `${lowLabel} +` },
          minusColor,
          plusColor,
          accent: this._modeColor(boundMode("low")),
          onStep: (direction) =>
            this._handleBandStep("low", target, direction, limits, dimUnavailable),
        })}
        ${this._renderExpressiveSetpoint({
          value: this._draft.get("high", target.high),
          editKey: "high",
          onTyped: (text: string) => this._commitTyped("high", text, limits, target),
          unit,
          blank: unavailable,
          disabled,
          caption: highLabel,
          ariaLabel: highLabel,
          stepLabels: { minus: `${highLabel} −`, plus: `${highLabel} +` },
          minusColor,
          plusColor,
          accent: this._modeColor(boundMode("high")),
          onStep: (direction) =>
            this._handleBandStep("high", target, direction, limits, dimUnavailable),
        })}
      </div>
    `;
  }

  // ---- style: expressive -----------------------------------------------------
  // A Material 3 Expressive layout: the current
  // temperature becomes the card's one dominant, heavy figure; the setpoint
  // is a single connected control instead of a floating pill; the mode and
  // preset buttons morph their shape by state; and the heat/cool equipment
  // frame is the only saturated element on the card.
  private _renderExpressive(v: ClimateView) {
    const config = this._config!;

    // Both steppers default to plain theme ink here (tiles defaults the plus
    // to the mode accent). Next to the much larger, calmer temperature figure
    // a coloured ± ring read as the loudest thing on the card;
    // `plus_active_color` still brings the colour back explicitly.
    const plusColor = config.plus_active_color
      ? this._resolveColor(config.plus_active_color)
      : "var(--primary-text-color)";
    const minusColor = config.minus_active_color
      ? this._resolveColor(config.minus_active_color)
      : "var(--primary-text-color)";

    // The setpoint control and the mode button share one surface recipe
    // (shared/climate-surface.ts): the mode colour as a thin outline over a faint same-colour wash,
    // never a solid fill. `resolveSetpointSurface` measures that wash against
    // the actual theme surface and hands back an ink colour that stays legible
    // on it.
    const setpoint = resolveSetpointSurface(
      this,
      v.modeColor,
      undefined,
      SETPOINT_WASH_PERCENT,
      SETPOINT_LINE_PERCENT,
    );
    // The mode pill differs from the setpoint oval in one respect that is not
    // visible in the recipe: what it holds is a 13px label, not a numeral, so
    // its ink is corrected to 4.5 rather than the graphics floor of 3.
    const modePill = resolveSetpointSurface(
      this,
      v.modeColor,
      undefined,
      MODE_PILL_WASH_PERCENT,
      MODE_PILL_LINE_PERCENT,
      MODE_PILL_INK_TARGET,
    );

    // The dominant figure stays theme ink, not mode colour: the heat/cool
    // language is reserved for the setpoint and the equipment frame, so the
    // big number never turns amber just because the heating is switched on —
    // the setpoint control and the glow say that instead.
    const heroInk = "var(--primary-text-color)";
    const showControlLabels = config.show_control_labels !== false;
    const glow = resolveActionGlow(v.attrs, v.currentMode, v.unavailable);

    return html`
      <ha-card
        style=${`--m3-mode-color: ${v.modeColor}; --m3-icon-color: ${v.iconColor}; --m3-icon-ink: ${foregroundOn(v.iconColor, tintOn(this, v.iconColor, config.icon_opacity, TINT.subtle), 3, this)}; --m3-plus-color: ${plusColor}; --m3-minus-color: ${minusColor}; --m3-icon-bg: ${tintOn(this, v.iconColor, config.icon_opacity, TINT.subtle)}; --m3-plus-bg: ${tintOn(this, plusColor, config.plus_opacity, TINT.container)}; --m3-minus-bg: ${tintOn(this, minusColor, config.minus_opacity, TINT.subtle)}; --m3-setpoint-bg: ${setpoint.bg}; --m3-setpoint-ink: ${setpoint.ink}; --m3-setpoint-line: ${setpoint.line}; --m3-mode-pill-bg: ${modePill.bg}; --m3-mode-pill-ink: ${modePill.ink}; --m3-mode-pill-line: ${modePill.line}; --m3-hero-ink: ${heroInk}; border-radius: ${v.radius};`}
        class=${v.dimUnavailable ? "unavailable" : ""}
      >
        <div
          class="card-inner style-expressive ${glassCardClass(config.glass_background)} ${v.animClass} ${this._fold.folded ? "folded" : ""} ${config.show_action_glow === false ? "" : "framed"}"
          style=${`border-radius: ${v.radius}; ${v.heightStyle}${v.fill}`}
        >
          ${renderActionGlow(glow, config.show_action_glow, {
            heat: this._modeColor("heat"),
            cool: this._modeColor("cool"),
          })}
          ${this._renderHeader(v)}

          ${v.showSensors &&
          ((v.currentTemperature !== undefined && !v.tempInHeader) ||
            v.currentHumidity !== undefined)
            ? html`
                <div
                  class="hero ${v.currentTemperature === undefined ||
                  v.tempInHeader
                    ? "hum-only"
                    : ""}"
                >
                  ${v.currentHumidity !== undefined
                    ? html`
                        <div
                          class="hero-hum"
                          aria-label=${this._t("current_humidity")}
                        >
                          <ha-icon icon="mdi:water-outline"></ha-icon>
                          <span
                            >${v.unavailable
                              ? "–"
                              : `${this._formatNumber(v.currentHumidity, 0)} %`}</span
                          >
                        </div>
                      `
                    : nothing}
                  ${v.currentTemperature !== undefined && !v.tempInHeader
                    ? html`
                        <div
                          class="hero-temp m3-no-state"
                          role="button"
                          tabindex="0"
                          aria-label=${this._t("current_temperature")}
                          @click=${() => this._fireMoreInfo(this._config?.entity)}
                          @keydown=${activateOnKey(() =>
                            this._fireMoreInfo(this._config?.entity),
                          )}
                        >
                          <span class="value ${v.unavailable ? "none" : ""}"
                            >${v.unavailable
                              ? "–"
                              : this._formatNumber(v.currentTemperature)}</span
                          ><span class="unit">${v.tempUnit}</span>
                        </div>
                      `
                    : nothing}
                </div>
              `
            : nothing}

          ${v.target.kind === "range"
            ? this._renderExpressiveBand(
                v.target,
                v.limits,
                v.tempUnit,
                v.unavailable,
                v.dimUnavailable,
                minusColor,
                plusColor,
              )
            : (() => {
                const target = v.target;
                return this._renderExpressiveSetpoint({
                  value: this._draft.get("single", target.value),
                  editKey: "single",
                  onTyped: (text: string) => this._commitTyped("single", text, v.limits, target),
                  unit: v.tempUnit,
                  blank: v.unavailable,
                  disabled: v.dimUnavailable || target.value === undefined,
                  ariaLabel: this._t("target_temperature"),
                  minusColor,
                  plusColor,
                  onStep: (direction) =>
                    target.value !== undefined &&
                    this._handleStep(
                      direction,
                      target.value,
                      v.step,
                      v.minTemp,
                      v.maxTemp,
                      v.dimUnavailable,
                    ),
                });
              })()}

          <div class="control-row">
            ${v.hvacModes.length > 0
              ? html`
                  <button
                    class="mode-button setpoint-surface ${showControlLabels
                      ? ""
                      : "icon-only"}"
                    style="--m3-setpoint-bg: var(--m3-mode-pill-bg); --m3-setpoint-ink: var(--m3-mode-pill-ink); --m3-setpoint-line: var(--m3-mode-pill-line);"
                    ?disabled=${v.dimUnavailable}
                    aria-label=${v.statusText}
                    title=${v.statusText}
                    aria-haspopup=${v.hvacModes.length > 2 ? "listbox" : nothing}
                    aria-expanded=${v.hvacModes.length > 2
                      ? String(this._modeMenuOpen)
                      : nothing}
                    @click=${(event: Event) =>
                      this._handleModeButtonClick(
                        event,
                        v.hvacModes,
                        v.currentMode,
                        v.statusText,
                        v.dimUnavailable,
                      )}
                  >
                    <ha-icon icon=${this._modeIcon(v.currentMode)}></ha-icon>
                    ${showControlLabels
                      ? html`<span>${v.statusText}</span>`
                      : nothing}
                  </button>
                `
              : nothing}
            ${v.showPresets
              ? html`
                  <button
                    class="preset-button ${v.presetStyle === "pill" ||
                    !showControlLabels
                      ? "icon-only"
                      : ""}"
                    ?disabled=${v.dimUnavailable}
                    aria-label=${this._presetPillLabel(v.attrs.preset_mode)}
                    title=${this._presetPillLabel(v.attrs.preset_mode)}
                    aria-haspopup="listbox"
                    aria-expanded=${String(this._presetMenuOpen)}
                    @click=${(event: Event) =>
                      this._openPresetMenu(
                        event,
                        v.presetModes,
                        v.attrs.preset_mode,
                        v.dimUnavailable,
                      )}
                  >
                    ${v.presetStyle === "pill" || !showControlLabels
                      ? html`<ha-icon
                          icon=${this._presetIcon(v.attrs.preset_mode)}
                        ></ha-icon>`
                      : this._presetLabel(v.attrs.preset_mode)}
                  </button>
                `
              : nothing}
            ${v.showFanModes
              ? html`
                  <button
                    class="preset-button fan-button ${showControlLabels
                      ? ""
                      : "icon-only"}"
                    ?disabled=${v.dimUnavailable}
                    aria-label=${`${this._t("fan_mode")}: ${this._fanModeLabel(v.currentFanMode)}`}
                    title=${`${this._t("fan_mode")}: ${this._fanModeLabel(v.currentFanMode)}`}
                    aria-haspopup="listbox"
                    aria-expanded=${String(this._fanMenuOpen)}
                    @click=${(event: Event) =>
                      this._openFanMenu(
                        event,
                        v.fanModes,
                        v.currentFanMode,
                        v.dimUnavailable,
                      )}
                  >
                    ${this._renderFanButtonContent(v.currentFanMode, showControlLabels)}
                  </button>
                `
              : nothing}
            ${v.swingRows.map((row) => {
              const title = `${this._t(SWING_AXES[row.axis].titleKey)}: ${this._swingModeLabel(row.axis, row.current)}`;
              return html`
                <button
                  class="preset-button swing-button ${showControlLabels ? "" : "icon-only"} ${row.current === "off" ? "swing-off" : ""}"
                  ?disabled=${v.dimUnavailable}
                  aria-label=${title}
                  title=${title}
                  aria-haspopup="listbox"
                  aria-expanded=${String(this._swingMenuOpen === row.axis)}
                  @click=${(event: Event) => this._openSwingMenu(event, row, v.dimUnavailable)}
                >
                  <ha-icon icon=${SWING_AXES[row.axis].icon}></ha-icon>
                  ${showControlLabels ? html`<span>${this._swingModeLabel(row.axis, row.current)}</span>` : nothing}
                </button>
              `;
            })}
          </div>
        </div>
      </ha-card>
    `;
  }

  /**
   * The expressive fan button. Icon-only, a mode with no icon of its own
   * ("1", "2", "3") would show the plain fan — the same glyph as the mode
   * button beside it in fan-only mode — so a short name is shown instead.
   */
  private _renderFanButtonContent(
    fanMode: string | undefined,
    showLabel: boolean,
  ): TemplateResult {
    const label = this._fanModeLabel(fanMode);
    if (showLabel) {
      return html`<ha-icon icon=${this._fanModeIcon(fanMode)}></ha-icon
        ><span>${label}</span>`;
    }
    if (fanMode && !this._fanModeHasIcon(fanMode) && label.length <= 3) {
      return html`<span class="fan-short">${label}</span>`;
    }
    return html`<ha-icon icon=${this._fanModeIcon(fanMode)}></ha-icon>`;
  }

  /**
   * Style `tiles`: one pill per fan mode under the mode row, in the order the
   * entity lists them (integrations list them weakest first). The active one
   * takes the fan-only colour, as the fan is what it sets. A mode without a
   * known icon shows its name, so "turbo" or "3" still says what it is.
   */
  private _renderFanRow(v: ClimateView): TemplateResult {
    const color = this._modeColor("fan_only");
    return html`
      <div class="mode-row fan-row ${modeButtonsClass(this._config?.mode_buttons)}" role="group" aria-label=${this._t("fan_mode")}>
        ${v.fanModes.map((fanMode) => {
          const active = fanMode === v.currentFanMode && !v.unavailable;
          const label = this._fanModeLabel(fanMode);
          return html`
            <button
              class="pill fan-pill ${active ? "active" : ""}"
              style=${`--pill-color: ${color}; --pill-ink: ${inkOn(color, this)}; --pill-fg: ${foregroundColor(this, color, 3)};`}
              ?disabled=${v.dimUnavailable}
              aria-label=${label}
              aria-pressed=${String(active)}
              title=${label}
              @click=${() => this._selectFanMode(fanMode, v.dimUnavailable)}
            >
              ${this._fanModeHasIcon(fanMode)
                ? html`<ha-icon icon=${this._fanModeIcon(fanMode)}></ha-icon>`
                : html`<span class="fan-pill-label">${label}</span>`}
            </button>
          `;
        })}
      </div>
    `;
  }

  /**
   * Style `tiles` with swing: the fan speed and each swing axis share one row
   * of menu buttons — icon, current value, a small chevron — instead of a row
   * of pills each. Three rows of pills under the modes made the card a wall
   * of buttons; these are settings one changes now and then, so a menu is
   * enough. The fan's icon is its current speed; each swing button carries
   * its axis' arrow, so up/down and left/right cannot be confused. Without
   * swing the fan keeps its pill row, as before.
   */
  private _renderAirflowRow(v: ClimateView): TemplateResult {
    const color = this._modeColor("fan_only");
    const fan = v.showFanModes
      ? html`<button
          class="air-button ${v.currentFanMode && v.currentFanMode !== "off" ? "moving" : ""}"
          style=${`--pill-color: ${color}; --pill-ink: ${inkOn(color, this)}; --pill-fg: ${foregroundColor(this, color, 3)};`}
          ?disabled=${v.dimUnavailable}
          aria-label=${`${this._t("fan_mode")}: ${this._fanModeLabel(v.currentFanMode)}`}
          title=${`${this._t("fan_mode")}: ${this._fanModeLabel(v.currentFanMode)}`}
          aria-haspopup="listbox"
          aria-expanded=${String(this._fanMenuOpen)}
          @click=${(event: Event) => this._openFanMenu(event, v.fanModes, v.currentFanMode, v.dimUnavailable)}
        >
          <ha-icon icon=${this._fanModeIcon(v.currentFanMode)}></ha-icon>
          <span class="air-value">${this._fanModeLabel(v.currentFanMode)}</span>
          <ha-icon class="air-caret" icon="mdi:chevron-down"></ha-icon>
        </button>`
      : nothing;
    return html`
      <div class="air-row">
        ${fan}
        ${v.swingRows.map((row) => {
          const title = `${this._t(SWING_AXES[row.axis].titleKey)}: ${this._swingModeLabel(row.axis, row.current)}`;
          return html`<button
            class="air-button ${row.current && row.current !== "off" ? "moving" : ""}"
            style=${`--pill-color: ${color}; --pill-ink: ${inkOn(color, this)}; --pill-fg: ${foregroundColor(this, color, 3)};`}
            ?disabled=${v.dimUnavailable}
            aria-label=${title}
            title=${title}
            aria-haspopup="listbox"
            aria-expanded=${String(this._swingMenuOpen === row.axis)}
            @click=${(event: Event) => this._openSwingMenu(event, row, v.dimUnavailable)}
          >
            <ha-icon icon=${SWING_AXES[row.axis].icon}></ha-icon>
            <span class="air-value">${this._swingModeLabel(row.axis, row.current)}</span>
            <ha-icon class="air-caret" icon="mdi:chevron-down"></ha-icon>
          </button>`;
        })}
      </div>
    `;
  }

  private _presetLabel(currentPreset?: string): ReturnType<typeof html> {
    if (!currentPreset || currentPreset === "none") {
      return html`
        <ha-icon icon=${PRESET_ICON_FALLBACK}></ha-icon>
        <span>${this._t("select_preset")}</span>
      `;
    }
    const icon = PRESET_ICONS[currentPreset] ?? PRESET_ICON_FALLBACK;
    const label =
      currentPreset.charAt(0).toUpperCase() +
      currentPreset.slice(1).replace(/_/g, " ");
    return html`<ha-icon icon=${icon}></ha-icon>
      <span>${label}</span>`;
  }

  private _presetIcon(currentPreset?: string): string {
    if (!currentPreset || currentPreset === "none") return PRESET_ICON_FALLBACK;
    return PRESET_ICONS[currentPreset] ?? PRESET_ICON_FALLBACK;
  }

  private _presetPillLabel(currentPreset?: string): string {
    if (!currentPreset || currentPreset === "none")
      return this._t("select_preset");
    return (
      currentPreset.charAt(0).toUpperCase() +
      currentPreset.slice(1).replace(/_/g, " ")
    );
  }

  static styles = [
    cardFoldStyles,
    modeButtonsStyles,
    css`
      /* Folded (collapsible): only the header stays. */
      .card-inner.folded > :not(.header):not(.m3-header) {
        display: none;
      }

    ${glassCardStyles}

    ha-card {
      border-radius: 32px;
    }

    /* .card-inner's glass/solid background and border come from
       glassCardStyles. Only the layout this card differs on is set here. */
    .card-inner {
      gap: var(--m3-card-gap, 12px);
      border-radius: 32px;
    }

    ha-card.unavailable .mode-row,
    ha-card.unavailable .info-row,
    ha-card.unavailable .preset-chip,
    ha-card.unavailable .stepper-row {
      opacity: 0.4;
      pointer-events: none;
    }

    /* Header */
    .header {
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
    }

    .header:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
      border-radius: 8px;
    }

    /* The suite's header icon, 44px, so the header is as tall as every
       other card's. */
    .icon-container {
      flex-shrink: 0;
      width: 44px;
      height: 44px;
      border-radius: ${unsafeCSS(RADIUS.squircle44)}px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--m3-icon-background, var(--m3-icon-bg));
      color: var(--m3-icon-ink, var(--m3-icon-color));
    }

    .icon-container ha-icon {
      --mdc-icon-size: 24px;
    }

    .header-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .name {
      font-size: calc(18px * var(--m3-font-scale, 1));
      font-weight: 700;
      line-height: 1.2;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--primary-text-color);
    }

    .status {
      font-size: calc(13px * var(--m3-font-scale, 1));
      opacity: 0.7;
      color: var(--primary-text-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .header-chips {
      flex-shrink: 0;
      display: flex;
      gap: 6px;
    }

    .status-chip {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 12px;
      border-radius: 16px;
      font-size: calc(13px * var(--m3-font-scale, 1));
      font-weight: 600;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
      color: var(--primary-text-color);
    }

    .status-chip ha-icon {
      --mdc-icon-size: 16px;
    }

    .window-chip {
      background: color-mix(
        in srgb,
        var(--m3-window-color, ${unsafeCSS(WINDOW_OPEN_COLOR)}) 16%,
        transparent
      );
      color: var(--m3-window-color, ${unsafeCSS(WINDOW_OPEN_COLOR)});
    }

    .battery-chip {
      background: color-mix(in srgb, var(--error-color, #eb5757) 16%, var(--ha-card-background, var(--card-background-color)));
      color: var(--error-color, #eb5757);
    }

    /* Mode pills */
    .mode-row {
      display: flex;
      gap: 8px;
      container-type: inline-size;
    }

    .pill {
      flex: 1;
      /* Shrink below the icon's natural box: six modes in a half-width card
         otherwise ran off its right edge. */
      min-width: 0;
      height: 52px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 26px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
      color: var(--primary-text-color);
      cursor: pointer;
      padding: 0;
      transition: all 0.35s cubic-bezier(0.2, 0, 0, 1);
    }

    .pill:disabled {
      cursor: default;
    }

    .card-inner.no-animations .pill,
    .card-inner.no-animations .pill ha-icon,
    .card-inner.no-animations .stepper-btn {
      transition: none;
    }

    .card-inner.no-animations .stepper-btn:active {
      transform: none;
    }

    .pill ha-icon {
      --mdc-icon-size: 24px;
      transition: color 0.35s cubic-bezier(0.2, 0, 0, 1);
    }

    .pill.active {
      border-radius: 16px;
      background: var(--pill-color);
    }

    /* A half-width card: tighter gaps and icons, so every mode still fits. */
    @container (max-width: 260px) {
      .pill {
        height: 44px;
      }
      .mode-row:not(.fan-row) .pill ha-icon {
        --mdc-icon-size: 20px;
      }
    }
    .mode-row:not(.fan-row) {
      gap: clamp(4px, 2.5cqi, 8px);
    }

    /* The glyph on the filled pill: the house ink pair, so it reads on any
       mode colour in either theme (a darker shade of the fill did not). */
    .pill.active ha-icon {
      color: var(--pill-ink, color-mix(in srgb, var(--pill-color) 65%, black 35%));
    }

    /* Fan speeds: a lower row than the HVAC modes above it, the second
       decision rather than the first. */
    .fan-row .pill {
      height: 44px;
      min-width: 0;
    }

    .fan-row .pill.active {
      border-radius: 16px;
    }

    .fan-pill-label {
      font-size: calc(13px * var(--m3-font-scale, 1));
      font-weight: 600;
      padding: 0 6px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Airflow row (tiles with swing): fan and swing as menu buttons. */
    .air-row {
      display: flex;
      gap: 8px;
      container-type: inline-size;
    }

    /* Narrow (a phone, a half-width slot): the values keep the room, the
       chevrons go — the button still says it opens a menu by its look. */
    @container (max-width: 380px) {
      /* .air-row in front: the base .air-button rule comes later in the sheet. */
      .air-row .air-button {
        gap: 4px;
        padding: 0 8px;
      }
      .air-row .air-button .air-caret {
        display: none;
      }
    }

    /* Narrower still (a half-width card): the value goes under its icon
       rather than vanishing into an ellipsis, so the row still says what is set. */
    @container (max-width: 260px) {
      .air-row {
        gap: 6px;
      }
      .air-row .air-button {
        flex-direction: column;
        gap: 1px;
        padding: 0 4px;
        height: 48px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      }
      .air-row .air-button ha-icon {
        --mdc-icon-size: 18px;
      }
      .air-row .air-value {
        max-width: 100%;
      }
    }

    .air-button {
      flex: 1 1 0;
      min-width: 0;
      height: 44px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 0 10px 0 12px;
      border: none;
      border-radius: 16px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
      color: var(--primary-text-color);
      font: inherit;
      font-size: calc(13px * var(--m3-font-scale, 1));
      font-weight: 600;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background 200ms ease;
    }

    .air-button:hover:not([disabled]) {
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
    }

    .air-button[aria-expanded="true"] {
      background: color-mix(in srgb, var(--pill-color) 22%, transparent);
    }

    .air-button[disabled] {
      opacity: 0.5;
      cursor: default;
    }

    .air-button ha-icon {
      flex: 0 0 auto;
      --mdc-icon-size: 20px;
      opacity: 0.6;
    }

    /* The fan turning or the vanes swinging: the glyph takes the fan colour. */
    .air-button.moving ha-icon:not(.air-caret) {
      color: var(--pill-fg, var(--pill-color));
      opacity: 1;
    }

    .air-value {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .air-button .air-caret {
      --mdc-icon-size: 16px;
      opacity: 0.45;
    }

    /* Swing off: the axis button steps back, as the vanes stand still. */
    .style-expressive .swing-button.swing-off ha-icon {
      opacity: 0.55;
    }

    .style-expressive .fan-button .fan-short {
      font-size: calc(14px * var(--m3-font-scale, 1));
      font-weight: 700;
    }

    .fan-row .pill.active .fan-pill-label {
      color: color-mix(in srgb, var(--pill-color) 65%, black 35%);
    }

    /* Info row / sensor chips */
    .info-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
    }

    .sensor-chip {
      height: 36px;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 14px;
      border-radius: 18px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
      color: var(--primary-text-color);
      font-size: calc(13px * var(--m3-font-scale, 1));
      font-weight: 600;
      white-space: nowrap;
    }

    .sensor-chip ha-icon {
      --mdc-icon-size: 16px;
      opacity: 0.8;
    }

    /* Preset chip */
    .preset-chip {
      height: 48px;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border: none;
      border-radius: 24px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
      color: var(--primary-text-color);
      font-size: calc(14px * var(--m3-font-scale, 1));
      font-weight: 600;
      cursor: pointer;
      padding: 0 16px;
    }

    .preset-chip ha-icon {
      --mdc-icon-size: 20px;
    }

    /* Temperature stepper */
    .stepper-row {
      display: flex;
      height: 60px;
      flex-shrink: 0;
      gap: 2px;
      margin-top: auto;
    }

    /* A band is two of the same rows, stacked and held together by a gap
       tighter than the card's own, so the pair reads as one target. */
    .stepper-band {
      display: flex;
      flex-direction: column;
      gap: ${unsafeCSS(CLIMATE_BAND_ROW_GAP)}px;
      flex-shrink: 0;
      margin-top: auto;
    }

    .stepper-band .stepper-row {
      margin-top: 0;
    }

    .stepper-btn {
      flex: 1;
      border: none;
      font-size: calc(24px * (1 + var(--m3-font-scale, 1)) / 2);
      font-weight: 500;
      color: var(--primary-text-color);
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
    }

    .stepper-btn:active {
      transform: scale(0.88);
    }

    /* Held for a repeat: no text selection, no callout, no double-tap zoom. */
    .stepper-btn {
      touch-action: manipulation;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
    }

    /* The typed target: the reading itself, editable, with a line under it. */
    .target-input {
      width: 3.6ch;
      padding: 0;
      margin: 0;
      border: none;
      border-bottom: 2px solid var(--primary-color);
      border-radius: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      letter-spacing: inherit;
      text-align: center;
      outline: none;
    }

    .stepper-btn:disabled {
      cursor: default;
    }

    .stepper-btn.minus {
      border-radius: 30px 12px 12px 30px;
      background: var(--m3-minus-bg);
    }

    .stepper-btn.plus {
      border-radius: 12px 30px 30px 12px;
      background: var(--m3-plus-bg);
    }

    .stepper-display {
      flex: 1;
      min-width: 0;
      border-radius: 12px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-low, 4%), var(--ha-card-background, var(--card-background-color)));
      display: flex;
      flex-direction: column;
      align-content: center;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0 8px;
      /* The reading sizes itself against this box, not the viewport. Safe as
         a container because the width comes from the flex line above
         (flex: 1 / min-width: 0), never from the text inside. */
      container-type: inline-size;
    }

    .stepper-display:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }

    .stepper-display .value {
      /* The plain size first: a browser without container-query units keeps
         exactly what this card has always shown. */
      font-size: calc(${unsafeCSS(CLIMATE_STEPPER_VALUE_MAX_PX)}px * var(--m3-font-scale, 1));
      font-size: calc(clamp(
        ${unsafeCSS(CLIMATE_STEPPER_VALUE_MIN_PX)}px,
        ${unsafeCSS(CLIMATE_STEPPER_VALUE_CQI)}cqi,
        ${unsafeCSS(CLIMATE_STEPPER_VALUE_MAX_PX)}px
      ) * (1 + var(--m3-font-scale, 1)) / 2);
      font-weight: 700;
      color: var(--primary-text-color);
      line-height: 1.2;
      /* The one rule the whole thing is for: "18,0" and "°C" are one
         reading and never land on two lines. */
      white-space: nowrap;
    }

    .stepper-display .unit {
      font-size: ${unsafeCSS(CLIMATE_STEPPER_UNIT_EM)}em;
      font-weight: 500;
    }

    .stepper-display .label {
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      opacity: max(0.6, var(--m3-quiet-min, 0));
      color: var(--primary-text-color);
    }

    /* ---- style: expressive -------------------------------------------------
       Everything below only applies when the card is configured
       \`style: expressive\`; the rules above are the tiles style and stay untouched.
       The three imported fragments use class names (.action-glow,
       .setpoint-surface, .hero*) that the tiles markup never renders, so they
       need no scoping of their own. */
    ${actionGlowStyles}
    ${setpointSurfaceStyles}
    ${heroTempStyles}

    /* Tighter than the 12px tiles default: the hero block brings its own
       breathing room by absorbing the card's spare height (flex: 1), so the
       remaining rows can sit closer together and read as one stack under it. */
    .card-inner.style-expressive {
      gap: 8px;
    }

    /* A group card takes its children's frame and padding away so they read
       as one card (#80) — but the heat/cool glow is a frame this card draws
       itself, and without padding the icon, the name and the buttons sat on
       it. While the glow can show, the card keeps its own padding. */
    .card-inner.style-expressive.framed {
      padding: ${unsafeCSS(CLIMATE_FRAMED_PADDING)}px;
    }

    ha-card.unavailable .style-expressive .hero,
    ha-card.unavailable .style-expressive .preset-button,
    ha-card.unavailable .style-expressive .mode-button,
    ha-card.unavailable .style-expressive .setpoint-row {
      opacity: 0.4;
      pointer-events: none;
    }

    /* Quieter header: smaller icon tile, lighter name weight — the dominant
       temperature figure below is now the card's visual anchor, so the header
       should read as a caption line, not a second competing hero. */
    .style-expressive .header:focus-visible {
      outline-color: var(--primary-color);
    }

    .style-expressive .icon-container {
      width: 40px;
      height: 40px;
      border-radius: 16px;
    }

    .style-expressive .icon-container ha-icon {
      --mdc-icon-size: 20px;
    }

    .style-expressive .name {
      font-size: calc(16px * var(--m3-font-scale, 1));
      font-weight: 600;
    }

    /* Quieter than the tiles chips: the action-glow frame is this style's
       primary status signal, so header chips stay a supporting voice rather
       than competing blocks of colour. */
    .style-expressive .status-chip {
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), var(--ha-card-background, var(--card-background-color)));
    }

    /* Operating mode and comfort preset share one row. They are the card's
       two "what is it set to" controls and belong at the same level; stacked
       on separate rows they read as two unrelated decisions and cost the card
       an extra band of height. */
    .style-expressive .control-row {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 8px;
      flex-shrink: 0;
    }

    /* A half-width card: wrapped one per line, the mode, fan and vane buttons
       stacked into a tall column. Instead the mode keeps a line of its own and
       the airflow buttons share the next, each with its value under its icon. */
    .style-expressive .control-row:has(.fan-button, .swing-button) {
      container-type: inline-size;
    }

    /* With swing, mode + fan + one or two vane buttons: compact pills, so
       all four share one line on a phone-wide card rather than the fourth
       wrapping onto a line of its own. Only above the half-width layout
       below, which arranges them differently. */
    .style-expressive .control-row:has(.swing-button) {
      gap: 6px;
    }
    @container (min-width: 261px) {
      .style-expressive .control-row > button.preset-button:not(.icon-only),
      .style-expressive .control-row > button.mode-button:not(.icon-only) {
        padding: 0 11px;
        gap: 4px;
      }
    }
    @container (max-width: 260px) {
      .style-expressive .control-row .mode-button {
        flex: 1 0 100%;
      }
      .style-expressive .control-row .fan-button:not(.icon-only),
      .style-expressive .control-row .swing-button:not(.icon-only) {
        flex: 1 1 0;
        min-width: 0;
        width: auto;
        height: 48px;
        flex-direction: column;
        gap: 1px;
        padding: 0 4px;
        border-radius: 16px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      }
      .style-expressive .control-row .fan-button span,
      .style-expressive .control-row .swing-button span {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    /* Preset button — a neutral hairline pill. Deliberately colourless: the
       heat/cool language is reserved for the setpoint pill, the mode pill and
       the glow, so the comfort preset reads as the quiet secondary control it
       is. */
    .style-expressive .preset-button {
      height: 38px;
      width: fit-content;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border: 1px solid color-mix(in srgb, var(--primary-text-color) 14%, transparent);
      border-radius: ${unsafeCSS(EXPRESSIVE_PILL_RADIUS_RESTING_PX)}px;
      background: transparent;
      color: var(--primary-text-color);
      opacity: 0.75;
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      font-weight: 600;
      letter-spacing: 0.01em;
      cursor: pointer;
      padding: 0 14px;
      transition: border-radius ${unsafeCSS(EXPRESSIVE_PILL_MORPH_MS)}ms cubic-bezier(0.2, 0, 0, 1);
    }

    .style-expressive .preset-button:disabled {
      cursor: default;
    }

    /* Shape carries state — the Expressive idiom this style was missing
       most. There is no per-mode row of pills here (the mode/preset row
       collapsed into these two single buttons, each opening a picker), so
       the morph fires on press and while a button's own dropdown is open
       rather than on an "active" sibling. */
    .style-expressive .preset-button:active,
    .style-expressive .preset-button[aria-expanded="true"] {
      border-radius: ${unsafeCSS(EXPRESSIVE_PILL_RADIUS_PRESSED_PX)}px;
    }

    .style-expressive .preset-button ha-icon {
      --mdc-icon-size: 18px;
    }

    /* Icon-only: square the padding off so the pill becomes a circle rather
       than a stubby capsule with a glyph rattling around inside it. */
    .style-expressive .preset-button.icon-only,
    .style-expressive .mode-button.icon-only {
      min-width: 0;
      width: 38px;
      padding: 0;
      border-radius: 50%;
    }

    /* Setpoint row — the card's control line, redrawn as one connected
       segmented control (round on the outside, tight on the inside) instead
       of the previous two circular buttons floating either side of a pill.
       The value field takes the full width between them rather than sitting
       as a fixed-width island. */
    .style-expressive .setpoint-row {
      display: flex;
      align-items: stretch;
      justify-content: center;
      gap: ${unsafeCSS(EXPRESSIVE_STEPPER_GAP_PX)}px;
      flex-shrink: 0;
      padding: 2px 0;
      container-type: inline-size;
    }

    /* A half-width card: the field gives up its minimum and some padding, and
       the figure steps down a size, so the ± buttons stay inside the card. */
    @container (max-width: 240px) {
      .style-expressive .setpoint-row .setpoint {
        flex: 1 1 auto;
        min-width: 0;
        padding: 0 8px;
      }
      .style-expressive .setpoint-row .setpoint .value {
        font-size: calc(18px * var(--m3-font-scale, 1));
      }
      .style-expressive .setpoint-row .stepper-btn {
        width: 36px;
      }
    }

    .style-expressive .setpoint-band {
      display: flex;
      flex-direction: column;
      gap: ${unsafeCSS(CLIMATE_BAND_ROW_GAP)}px;
      flex-shrink: 0;
    }

    /* Same wash-tinted fill as the tiles style's ± buttons — visible fill is
       what makes the connected shape below actually read as one segmented
       control rather than two floating glyphs. One corner pair sits at the
       outer radius, the pair against the value field squares off — "round
       outside, tight inside" is the Expressive idiom for a segmented
       control. */
    .style-expressive .stepper-btn {
      flex: 0 0 auto;
      width: 40px;
      height: ${unsafeCSS(EXPRESSIVE_STEPPER_HEIGHT_PX)}px;
      border: none;
      padding: 0;
      line-height: 1;
      font-size: inherit;
      /* Dimmed on the ink, not with opacity: opacity would also wash out a
         background someone deliberately configured via plus_opacity. */
      color: color-mix(
        in srgb,
        var(--m3-stepper-color, var(--primary-text-color)) 72%,
        transparent
      );
      background: var(--m3-minus-bg);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition:
        color 0.2s ease,
        transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
    }

    .style-expressive .stepper-btn.minus {
      border-radius: ${unsafeCSS(EXPRESSIVE_STEPPER_OUTER_RADIUS_PX)}px
        ${unsafeCSS(EXPRESSIVE_STEPPER_INNER_RADIUS_PX)}px
        ${unsafeCSS(EXPRESSIVE_STEPPER_INNER_RADIUS_PX)}px
        ${unsafeCSS(EXPRESSIVE_STEPPER_OUTER_RADIUS_PX)}px;
    }

    .style-expressive .stepper-btn ha-icon {
      --mdc-icon-size: 22px;
    }

    .style-expressive .stepper-btn:hover {
      color: var(--m3-stepper-color, var(--primary-text-color));
    }

    .style-expressive .stepper-btn.plus {
      background: var(--m3-plus-bg);
      border-radius: ${unsafeCSS(EXPRESSIVE_STEPPER_INNER_RADIUS_PX)}px
        ${unsafeCSS(EXPRESSIVE_STEPPER_OUTER_RADIUS_PX)}px
        ${unsafeCSS(EXPRESSIVE_STEPPER_OUTER_RADIUS_PX)}px
        ${unsafeCSS(EXPRESSIVE_STEPPER_INNER_RADIUS_PX)}px;
    }

    .style-expressive .stepper-btn:active {
      transform: scale(0.88);
    }

    .style-expressive .stepper-btn:disabled {
      cursor: default;
      opacity: 0.35;
    }

    .card-inner.style-expressive.no-animations .stepper-btn {
      transition: none;
    }

    .card-inner.style-expressive.no-animations .stepper-btn:active {
      transform: none;
    }

    .card-inner.style-expressive.no-animations .mode-button,
    .card-inner.style-expressive.no-animations .preset-button {
      transition: none;
    }

    /* The setpoint field. Colour/outline/ink come from .setpoint-surface
       (shared/climate-surface.ts); only its shape and type live here. It is
       as wide as its value, with the ± buttons joined to either side — round
       outside, tight inside — and the three centred. Stretched over a
       full-width card it was a wide bar for four characters. In a narrow
       card it still shrinks. */
    .style-expressive .setpoint {
      flex: 0 1 auto;
      min-width: ${unsafeCSS(EXPRESSIVE_SETPOINT_MIN_PX)}px;
      height: ${unsafeCSS(EXPRESSIVE_STEPPER_HEIGHT_PX)}px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0;
      padding: 0 18px;
      border-radius: ${unsafeCSS(EXPRESSIVE_STEPPER_INNER_RADIUS_PX)}px;
      cursor: pointer;
    }

    .style-expressive .setpoint:focus-visible {
      outline: 2px solid var(--m3-setpoint-line, var(--primary-color));
      outline-offset: 3px;
    }

    .style-expressive .setpoint ha-icon {
      --mdc-icon-size: 17px;
      flex-shrink: 0;
      opacity: 0.85;
    }

    .style-expressive .setpoint .value {
      /* Tabular figures: the ± buttons change this value in place, and
         proportional digits make the field jump width on every press. (The
         hero figure above uses proportional lining figures instead — it
         changes rarely and the narrow "1" is part of the look.) */
      font-size: calc(21px * var(--m3-font-scale, 1));
      font-weight: 500;
      letter-spacing: -0.01em;
      line-height: 1;
      white-space: nowrap;
    }

    /* Only present on a band's two stacked rows, where a bare reading would
       leave the pair ambiguous about which bound is which. */
    .style-expressive .setpoint .caption {
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      font-weight: 600;
      letter-spacing: 0.02em;
      opacity: 0.7;
      white-space: nowrap;
    }

    /* Mode button — the current HVAC mode, in place of the tiles style's row
       of one pill per mode. Opens the shared dropdown when there is a real
       choice (more than two modes); with exactly two, tapping flips straight
       to the other one.

       It wears the same outline-and-wash language as the setpoint oval, at a
       lighter wash (MODE_PILL_WASH_PERCENT) and a smaller size, so it never
       outshouts the action-glow frame that reports whether the thermostat is
       *actually* running. Colour still tracks mode_colors. */
    .style-expressive .mode-button {
      height: 38px;
      width: fit-content;
      /* No min-width: it shares a row with the preset button, and a 132px
         floor pushed the pair to wrap on a narrow column. */
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border-width: ${unsafeCSS(MODE_PILL_BORDER_PX)}px;
      border-radius: ${unsafeCSS(EXPRESSIVE_PILL_RADIUS_RESTING_PX)}px;
      font-size: calc(13px * var(--m3-font-scale, 1));
      font-weight: 600;
      letter-spacing: 0.02em;
      cursor: pointer;
      padding: 0 18px;
      transition: border-radius ${unsafeCSS(EXPRESSIVE_PILL_MORPH_MS)}ms cubic-bezier(0.2, 0, 0, 1);
    }

    .style-expressive .mode-button:disabled {
      cursor: default;
    }

    /* Same morph as the preset button — see the comment there. */
    .style-expressive .mode-button:active,
    .style-expressive .mode-button[aria-expanded="true"] {
      border-radius: ${unsafeCSS(EXPRESSIVE_PILL_RADIUS_PRESSED_PX)}px;
    }

    .style-expressive .mode-button ha-icon {
      --mdc-icon-size: 18px;
    }

    /* Safari gained color-mix() in 16.2, and an iPod touch 7 or an iPad Air 2
       stops at iOS 15. A plain declaration before each mix cannot serve as the
       fallback: every one of them contains var(), which defers the check until
       after substitution, where failure yields unset rather than the previous
       declaration — the tint did not fade, the fill disappeared entirely. This
       block is the one those browsers alone can see; the tint is what it gives
       up. Backticks are not allowed in here: this is a css template literal. */
    @supports not (color: color-mix(in srgb, red 50%, blue)) {
      .status-chip {
        background: var(--ha-card-background, var(--card-background-color));
      }
      .battery-chip {
        background: var(--ha-card-background, var(--card-background-color));
      }
      .pill {
        background: var(--ha-card-background, var(--card-background-color));
      }
      .sensor-chip {
        background: var(--ha-card-background, var(--card-background-color));
      }
      .preset-chip {
        background: var(--ha-card-background, var(--card-background-color));
      }
      .stepper-btn {
        background: var(--ha-card-background, var(--card-background-color));
      }
      .stepper-display {
        background: var(--ha-card-background, var(--card-background-color));
      }
      .style-expressive .status-chip {
        background: var(--ha-card-background, var(--card-background-color));
      }
    }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-climate-card": M3ClimateCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-climate-card",
  name: "M3 Climate Card",
  description:
    "A climate card for climate entities: air conditioners and heating thermostats.",
  preview: true,
  documentationURL:
    "https://github.com/j0sp0r/m3-cards",
});
