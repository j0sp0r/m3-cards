import { TINT } from "./shared/tokens";
import { LitElement, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  M3ClimateCardMiniConfig,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  HvacMode,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_MODE_COLORS,
  DEFAULT_TEMP_STEP,
  DEFAULT_MINI_RADIUS,
  resolveCornerRadius,
  BUTTON_SHAPE_ON_RADIUS,
  MINI_ACTIVE_FILL_TINT,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { glassCardClass } from "./shared/glass-card";
import { miniTileStyles } from "./shared/mini-tile";
import { hassChangeMatters } from "./shared/should-update";
import { isBeingEdited, setCardHidden } from "./shared/card-hidden";
import { formatNumber } from "./shared/formatting";
import { renderMissingEntity } from "./shared/glass-card";
import { shouldAnimate } from "./shared/animation";
import { migrateAnimationsField } from "./shared/config-migration";
import { SetpointDraft, parseTarget } from "./shared/setpoint-draft";
import { activateOnKey } from "./shared/a11y";
import { tintOn, tintInk, foregroundOn, foregroundColor, resolveThemeColor, fillColor, inkOn } from "./shared/color-config";
import { TemplatedCard } from "./shared/templated-card";
import {
  readClimateTarget,
  boundMode,
  nudgeRange,
  setTargetRange,
  setTargetTemperature,
  type ClimateTarget,
  type TargetBound,
} from "./shared/climate-target";
import { openEntityDetail } from "./shared/entity-detail";
import { heats, pickEntity } from "./shared/stub-entity";

console.info(
  `%c M3-CLIMATE-CARD-MINI %c v${CARD_VERSION} `,
  "color: #222; background: #5dcaa5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #5dcaa5; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

@customElement("m3-climate-card-mini")
export class M3ClimateCardMini extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  /** Home Assistant sets these on the card, or on its wrapper, while the dashboard is edited. */
  @property({ type: Boolean }) public editMode = false;
  @property({ type: Boolean }) public preview = false;
  /** `unavailable_style: hidden` applies: the card is off the dashboard. Set in render. */
  private _away = false;

  @state() private _config?: M3ClimateCardMiniConfig;
  /** Bumped when a draft target moves: a draft is not a property. */
  @state() private _draftTick = 0;
  /** The typed field on the target is open. */
  @state() private _editing = false;
  private _editCancelled = false;
  private _draft = new SetpointDraft(this, () => {
    this._draftTick += 1;
  });

  // Which end of a band the minus/plus buttons move. A thermostat in
  // heat/cool holds two setpoints, and this tile has room for one pair of
  // buttons — so both numbers are printed and the buttons are aimed at the
  // one that is lit. Purely a view state: nothing is written to the config,
  // and a card that never sees a band never uses it.
  @state() private _bound: TargetBound = "low";

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-climate-card-mini-editor"));
    return document.createElement(
      "m3-climate-card-mini-editor",
    ) as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(
    hass: HomeAssistant,
  ): M3ClimateCardMiniConfig {
    const climateEntity = pickEntity(hass, { domains: ["climate"], prefer: [heats] });
    return {
      type: "custom:m3-climate-card-mini",
      entity: climateEntity,
      glass_background: true,
    };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, [
      this._config?.entity,
      this._config?.humidity_sensor,
    ]);
  }

  public setConfig(config: M3ClimateCardMiniConfig): void {
    if (!config.entity) {
      return this.askFor("entity");
    }
    this._config = migrateAnimationsField({
      glass_background: true,
      ...config,
    });
  }

  public getCardSize(): number {
    return 3;
  }

  public getGridOptions(): LovelaceGridOptions {
    return {
      columns: 6,
      rows: "auto",
      min_columns: 3,
      min_rows: 2,
    };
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

  private _resolveColor(value: string): string {
    return resolveThemeColor(value);
  }

  private _defaultIcon(hvacModes: string[]): string {
    const canHeat = hvacModes.includes("heat");
    const canCool = hvacModes.includes("cool") || hvacModes.includes("heat_cool");
    if (canHeat && !canCool) return "mdi:radiator";
    return "mdi:air-conditioner";
  }

  /**
   * The humidity for the status line, or undefined when there is none to show.
   *
   * Opt-in on purpose: a card that silently grew a third reading would be a
   * change to every existing dashboard that nobody asked for. Naming a sensor
   * is itself the request, so `humidity_sensor` implies `show_humidity` —
   * the flag on its own is for the thermostat that reports `current_humidity`.
   */
  private _readHumidity(attrs: Record<string, unknown>): number | undefined {
    const cfg = this._config;
    if (!cfg || (!cfg.humidity_sensor && cfg.show_humidity !== true)) return undefined;
    if (cfg.humidity_sensor) {
      const state = this.hass?.states[cfg.humidity_sensor];
      const value = state ? parseFloat(state.state) : Number.NaN;
      return Number.isFinite(value) ? value : undefined;
    }
    return typeof attrs.current_humidity === "number" ? attrs.current_humidity : undefined;
  }

  private _formatNumber(value: number, digits = 1): string {
    return formatNumber(this._language, value, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  /** A typed target, sent at once. */
  private _commitTyped(text: string, limits: { step: number; min: number; max: number }): void {
    this._editing = false;
    if (!this.hass || !this._config) return;
    const v = parseTarget(text, limits);
    if (v === undefined) return;
    const entity = this._config.entity;
    this._draft.set({ single: v }, () => setTargetTemperature(this.hass, entity, v), true);
  }

  protected updated(changed: PropertyValues): void {
    super.updated?.(changed);
    setCardHidden(this, this._away);
    if (changed.has("_editing") && this._editing) {
      const input = this.renderRoot.querySelector<HTMLInputElement>(".target-input");
      input?.focus();
      input?.select();
    }
  }

  private _fireMoreInfo(entityId?: string): void {
    openEntityDetail(this, entityId);
  }

  private _handlePowerToggle(unavailable: boolean): void {
    if (unavailable || !this.hass || !this._config) return;
    this.hass.callService("homeassistant", "toggle", {
      entity_id: this._config.entity,
    });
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
    const base = this._draft.get("single", currentTemp) ?? currentTemp;
    let next = base + direction * step;
    next = Math.min(max, Math.max(min, next));
    next = Number((Math.round(next / step) * step).toFixed(4));
    const entity = this._config.entity;
    this._draft.set({ single: next }, () => setTargetTemperature(this.hass, entity, next));
  }

  /**
   * Moves one end of a band.
   *
   * `nudgeRange` does the clamping, including keeping the two bounds a step
   * apart, and `setTargetRange` sends both of them — an omitted bound is read
   * by several integrations as permission to reset it.
   */
  private _handleRangeStep(
    direction: 1 | -1,
    range: { low?: number; high?: number },
    step: number,
    min: number,
    max: number,
    unavailable: boolean,
  ): void {
    if (unavailable || !this.hass || !this._config) return;
    const base = { low: this._draft.get("low", range.low), high: this._draft.get("high", range.high) };
    const next = nudgeRange(base, this._bound, direction * step, { step, min, max });
    if (!next) return;
    const entity = this._config.entity;
    this._draft.set({ low: next.low, high: next.high }, () => setTargetRange(this.hass, entity, next));
  }

  private _selectBound(bound: TargetBound): void {
    this._bound = bound;
  }

  /**
   * The ink and the well for one bound of a band.
   *
   * Both numbers carry their own colour at all times — that is what says which
   * end of the band each one is, and the pair is unreadable without it. The
   * selection is the fill: the lit bound sits in a well of its colour and is
   * measured against that well, the unlit one is coloured text measured
   * against the card. Neither changes size, so the eye is not pulled by the
   * selection alone.
   */
  private _boundPaint(bound: TargetBound): { ink: string; bg: string; on: string } {
    const color = this._modeColor(boundMode(bound));
    return {
      ink: foregroundColor(this, color),
      bg: tintOn(this, color, undefined, TINT.container),
      on: tintInk(this, color, undefined, TINT.container),
    };
  }

  /**
   * The bottom row: minus, the target, plus.
   *
   * A single setpoint gets the row this card has always had. A band gets both
   * numbers side by side in place of the one, because a tile this size has no
   * second pair of buttons to give each bound its own — tapping a number aims
   * the buttons at it instead.
   */
  private _renderStepper(
    target: ClimateTarget,
    limits: { step: number; min: number; max: number },
    unavailable: boolean,
    dimUnavailable: boolean,
  ) {
    const { step, min, max } = limits;
    const readout = (value: number | undefined) =>
      unavailable || value === undefined ? "–" : `${this._formatNumber(value)}°`;

    if (target.kind === "range") {
      const complete = target.low !== undefined && target.high !== undefined;
      const locked = dimUnavailable || !complete;
      const renderBound = (which: TargetBound, value: number | undefined) => {
        const selected = this._bound === which;
        const paint = this._boundPaint(which);
        return html`
          <button
            class="bound ${selected ? "selected" : ""}"
            style=${`--m3-bound-ink: ${paint.ink}; --m3-bound-bg: ${paint.bg}; --m3-bound-color: ${paint.on};`}
            ?disabled=${dimUnavailable}
            aria-pressed=${selected}
            aria-label=${this._t(
              which === "low" ? "target_temp_low" : "target_temp_high",
            )}
            @click=${() => this._selectBound(which)}
          >
            ${readout(value)}
          </button>
        `;
      };
      const minusR = this._draft.hold(() => this._handleRangeStep(-1, target, step, min, max, dimUnavailable));
      const plusR = this._draft.hold(() => this._handleRangeStep(1, target, step, min, max, dimUnavailable));
      return html`
        <div
          class="stepper-row range"
          role="group"
          aria-label=${this._t("target_temp_range")}
        >
          <button
            class="stepper-btn minus"
            ?disabled=${locked}
            @pointerdown=${minusR.down}
            @pointerup=${minusR.up}
            @pointerleave=${minusR.up}
            @pointercancel=${minusR.up}
            @click=${minusR.click}
            @contextmenu=${minusR.menu}
          >
            −
          </button>
          ${renderBound("low", this._draft.get("low", target.low))} ${renderBound("high", this._draft.get("high", target.high))}
          <button
            class="stepper-btn plus"
            ?disabled=${locked}
            @pointerdown=${plusR.down}
            @pointerup=${plusR.up}
            @pointerleave=${plusR.up}
            @pointercancel=${plusR.up}
            @click=${plusR.click}
            @contextmenu=${plusR.menu}
          >
            +
          </button>
        </div>
      `;
    }

    const targetTemp = this._draft.get("single", target.value);
    const tapTarget = () => {
      if (this._config?.target_tap_action !== "more_info" && !dimUnavailable && targetTemp !== undefined) {
        this._editCancelled = false;
        this._editing = true;
      } else this._fireMoreInfo(this._config?.entity);
    };
    const minusS = this._draft.hold(() => targetTemp !== undefined && this._handleStep(-1, targetTemp, step, min, max, dimUnavailable));
    const plusS = this._draft.hold(() => targetTemp !== undefined && this._handleStep(1, targetTemp, step, min, max, dimUnavailable));
    return html`
      <div class="stepper-row">
        <button
          class="stepper-btn minus"
          ?disabled=${dimUnavailable || targetTemp === undefined}
          @pointerdown=${minusS.down}
          @pointerup=${minusS.up}
          @pointerleave=${minusS.up}
          @pointercancel=${minusS.up}
          @click=${minusS.click}
          @contextmenu=${minusS.menu}
        >
          −
        </button>
        <div
          class="stepper-value"
          role="button"
          tabindex="0"
          aria-label=${this._t("target_temperature")}
          @click=${() => tapTarget()}
          @keydown=${activateOnKey(() => tapTarget())}
        >
          ${this._editing && targetTemp !== undefined
            ? html`<input
                class="target-input"
                type="text"
                inputmode="decimal"
                enterkeyhint="done"
                aria-label=${this._t("target_temperature")}
                .value=${this._formatNumber(targetTemp)}
                @click=${(e: Event) => e.stopPropagation()}
                @keydown=${(e: KeyboardEvent) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    (e.target as HTMLInputElement).blur();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    this._editCancelled = true;
                    this._editing = false;
                  }
                }}
                @blur=${(e: FocusEvent) => {
                  if (this._editCancelled) {
                    this._editCancelled = false;
                    return;
                  }
                  this._commitTyped((e.target as HTMLInputElement).value, { step, min, max });
                }}
              />°`
            : readout(targetTemp)}
        </div>
        <button
          class="stepper-btn plus"
          ?disabled=${dimUnavailable || targetTemp === undefined}
          @pointerdown=${plusS.down}
          @pointerup=${plusS.up}
          @pointerleave=${plusS.up}
          @pointercancel=${plusS.up}
          @click=${plusS.click}
          @contextmenu=${plusS.menu}
        >
          +
        </button>
      </div>
    `;
  }

  protected render() {
    this._away = false;
    if (!this._config || !this.hass) return nothing;

    const entity = this.hass.states[this._config.entity];

    if (!entity) {
      return renderMissingEntity(this._config.entity);
    }

    const attrs = entity.attributes ?? {};
    const unavailable =
      entity.state === "unavailable" || entity.state === "unknown";
    this._away = unavailable && this._config.unavailable_style === "hidden" && !isBeingEdited(this);
    if (this._away) return nothing;
    const dimUnavailable =
      unavailable && this._config.unavailable_style !== "normal";
    const currentMode = entity.state as HvacMode;
    const active = !unavailable && currentMode !== "off";
    const modeColor = this._modeColor(unavailable ? "off" : currentMode);
    const offColor = this._modeColor("off");

    const iconActiveColor = this._config.icon_active_color
      ? this._resolveColor(this._config.icon_active_color)
      : modeColor;
    const iconInactiveColor = this._config.icon_inactive_color
      ? this._resolveColor(this._config.icon_inactive_color)
      : offColor;
    const powerActiveColor = this._config.power_active_color
      ? this._resolveColor(this._config.power_active_color)
      : modeColor;
    const powerInactiveColor = this._config.power_inactive_color
      ? this._resolveColor(this._config.power_inactive_color)
      : offColor;
    const plusActiveColor = this._config.plus_active_color
      ? this._resolveColor(this._config.plus_active_color)
      : modeColor;
    const plusInactiveColor = this._config.plus_inactive_color
      ? this._resolveColor(this._config.plus_inactive_color)
      : offColor;
    const minusActiveColor = this._config.minus_active_color
      ? this._resolveColor(this._config.minus_active_color)
      : "var(--primary-text-color)";
    const minusInactiveColor = this._config.minus_inactive_color
      ? this._resolveColor(this._config.minus_inactive_color)
      : "var(--primary-text-color)";
    const plusColor = active ? plusActiveColor : plusInactiveColor;
    const minusColor = active ? minusActiveColor : minusInactiveColor;

    // Each of these glyphs sits in its own tinted well, so its colour is
    // measured against that well rather than against the card.
    const iconInactiveBg = tintOn(this, 
      iconInactiveColor,
      this._config.icon_inactive_opacity,
      TINT.low,
    );
    const iconActiveBg = tintOn(this, 
      iconActiveColor,
      this._config.icon_active_opacity,
      TINT.container,
    );
    const powerInactiveBg = tintOn(this, 
      powerInactiveColor,
      this._config.power_inactive_opacity,
      TINT.low,
    );
    // power_fill: solid — the button cards' solid icon well: the colour on
    // the button and dark ink on it, rather than a wash with a coloured glyph.
    const solidPower = this._config.power_fill === "solid";
    const powerActiveBg = solidPower
      ? fillColor(this, powerActiveColor)
      : tintOn(this, powerActiveColor, this._config.power_active_opacity, TINT.strong);
    const minusBg = tintOn(this, minusColor, this._config.minus_opacity, TINT.subtle);
    const plusBg = tintOn(this, plusColor, this._config.plus_opacity, TINT.container);

    const hvacModesRaw: string[] = Array.isArray(attrs.hvac_modes)
      ? attrs.hvac_modes
      : [];

    const name = this._config.name || attrs.friendly_name || this._config.entity;
    const icon = this._config.icon || this._defaultIcon(hvacModesRaw);

    const currentTemperature: number | undefined =
      typeof attrs.current_temperature === "number"
        ? attrs.current_temperature
        : undefined;
    const tempUnit = this.hass.config?.unit_system?.temperature ?? "°C";
    const modeLabel = unavailable
      ? this._t("unavailable")
      : (this._t(currentMode as TranslationKey) ?? currentMode);

    // Most thermostats carry no `current_humidity` at all — the ones here
    // that do are the exception — so the usual source is the room's own
    // sensor, named the same way the full card names it. Configuring one is
    // itself the request to show it; `show_humidity` alone covers the
    // thermostat that does report its own.
    const currentHumidity = this._readHumidity(attrs);
    const readings = [
      currentTemperature !== undefined
        ? `${this._formatNumber(currentTemperature)} ${tempUnit}`
        : undefined,
      currentHumidity !== undefined ? `${Math.round(currentHumidity)} %` : undefined,
    ].filter((part): part is string => !!part);
    // The mode goes last, so the line reads as "what it is, then what it is
    // doing" however many readings there turn out to be.
    const statusText = !unavailable && readings.length ? `${readings.join(" · ")} · ${modeLabel}` : modeLabel;

    // The attributes decide the shape of the target, not the mode: in
    // heat/cool a thermostat carries `target_temp_low` and `target_temp_high`
    // and no `temperature` at all, which this card used to read as "no target"
    // and print as a dash (issue #21).
    const target = readClimateTarget(attrs);
    const step = attrs.target_temp_step ?? DEFAULT_TEMP_STEP;
    const minTemp = attrs.min_temp ?? 7;
    const maxTemp = attrs.max_temp ?? 35;
    // As on the button cards beside it in a room: on, the corners tighten
    // (shape_by_state) and the card takes a wash of the mode's colour
    // (active_fill), like a lamp's brightness fill; off, it is left as it was.
    const radius = resolveCornerRadius(
      this._config.shape_by_state === true && active
        ? BUTTON_SHAPE_ON_RADIUS
        : (this._config.radius ?? DEFAULT_MINI_RADIUS),
      this._config.corners,
    );
    const fill = this._config.active_fill === true && active ? tintOn(this, modeColor, undefined, MINI_ACTIVE_FILL_TINT) : undefined;
    const animClass = shouldAnimate(this._config.animation) ? "" : "no-animations";

    return html`
      <ha-card
        style=${`--m3-mode-color: ${modeColor}; --m3-icon-active-color: ${foregroundOn(iconActiveColor, iconActiveBg, 3, this)}; --m3-icon-inactive-color: ${foregroundOn(iconInactiveColor, iconInactiveBg, 3, this)}; --m3-power-active-color: ${solidPower ? inkOn(powerActiveBg, this) : foregroundOn(powerActiveColor, powerActiveBg, 3, this)}; --m3-power-inactive-color: ${foregroundOn(powerInactiveColor, powerInactiveBg, 3, this)}; --m3-plus-color: ${plusColor}; --m3-minus-color: ${minusColor}; --m3-icon-inactive-bg: ${iconInactiveBg}; --m3-icon-active-bg: ${iconActiveBg}; --m3-power-inactive-bg: ${powerInactiveBg}; --m3-power-active-bg: ${powerActiveBg}; --m3-minus-bg: ${minusBg}; --m3-plus-bg: ${plusBg}; border-radius: ${radius};`}
        class=${dimUnavailable ? "unavailable" : ""}
      >
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)} ${animClass} ${fill ? "filled" : ""}"
          style=${`border-radius: ${radius};${fill ? ` background: ${fill};` : ""}`}
        >
          <div class="header">
            <div
              class="icon-swatch ${active ? "active" : ""}"
              m3-icon
              role="button"
              tabindex="0"
              aria-label=${name}
              @click=${() => this._fireMoreInfo(this._config?.entity)}
              @keydown=${activateOnKey(() =>
                this._fireMoreInfo(this._config?.entity),
              )}
            >
              <ha-icon icon=${icon}></ha-icon>
            </div>
            <div
              class="text-block m3-no-state"
              role="button"
              tabindex="0"
              aria-label=${name}
              @click=${() => this._fireMoreInfo(this._config?.entity)}
              @keydown=${activateOnKey(() =>
                this._fireMoreInfo(this._config?.entity),
              )}
            >
              <div class="name">${name}</div>
              <div class="status">${statusText}</div>
            </div>
            <button
              class="power-btn ${active ? "active" : ""} ${this._config.shape_by_state === true ? "shaped" : ""}"
              ?disabled=${dimUnavailable}
              aria-label=${this._t("common_power_toggle")}
              aria-pressed=${active ? "true" : "false"}
              @click=${() => this._handlePowerToggle(dimUnavailable)}
            >
              <ha-icon icon="mdi:power"></ha-icon>
            </button>
          </div>

          ${this._renderStepper(
            target,
            { step, min: minTemp, max: maxTemp },
            unavailable,
            dimUnavailable,
          )}
        </div>
      </ha-card>
    `;
  }

  static styles = miniTileStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-climate-card-mini": M3ClimateCardMini;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-climate-card-mini",
  name: "M3 Climate Card Mini",
  description:
    "A compact climate card for climate entities, two of them fit side by side on a narrow screen.",
  preview: true,
  documentationURL:
    "https://github.com/j0sp0r/m3-cards",
});
