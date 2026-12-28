import { TINT } from "./shared/tokens";
import { ExpandSheet, opensInSheet } from "./shared/expand-sheet";
import { springTransition } from "./shared/motion";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HaActionConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3SolarBatteryCardConfig,
  SolarBatteryChipConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_SOLAR_BATTERY_BATTERY_COLOR,
  DEFAULT_SOLAR_BATTERY_HOUSE_COLOR,
  DEFAULT_SOLAR_BATTERY_ICON,
  DEFAULT_SOLAR_BATTERY_KW_THRESHOLD,
  DEFAULT_SOLAR_BATTERY_RADIUS,
  DEFAULT_SOLAR_BATTERY_SOLAR_COLOR,
  SOLAR_BATTERY_BAR_HEIGHT,
  SOLAR_BATTERY_HEADER_ICON,
  SOLAR_BATTERY_HEADER_ICON_RADIUS,
  SOLAR_BATTERY_TILE_MIN_HEIGHT_PX,
  SOLAR_BATTERY_ICON_TINT,
  SOLAR_BATTERY_MPPT_HEIGHT,
  SOLAR_BATTERY_TILE_ICON,
  SOLAR_BATTERY_TILE_ICON_RADIUS,
  SOLAR_BATTERY_TILE_ICON_TINT,
  SOLAR_BATTERY_TILE_RADIUS,
  SOLAR_BATTERY_TILE_RADIUS_ACTIVE,
  SOLAR_BATTERY_TILE_TINT,
  STATUS_PILL_TINT,
  resolveCornerRadius,
  COMPACT_ROW_MIN_HEIGHT_PX,
  COMPACT_PILL_MIN_HEIGHT_PX,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { STANDARD_EASING, shouldAnimate } from "./shared/animation";
import { snapshotCard, playExpandMorph, type MorphSnapshot } from "./shared/expand-morph";
import {
  buildCssVars,
  fillColor,
  foregroundColor,
  foregroundOn,
  resolveCommonColors,
  resolveThemeColor,
  tintOn,
} from "./shared/color-config";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { hassChangeMatters } from "./shared/should-update";
import { activateOnKey } from "./shared/a11y";
import { openEntityDetail } from "./shared/entity-detail";
import { navigateTo, runHaAction } from "./shared/actions";
import { TemplatedCard } from "./shared/templated-card";
import { VisibleTicker } from "./shared/visible-ticker";
import { formatNumber, formatSpan } from "./shared/formatting";
import { chipStateText } from "./shared/info-chips";
import {
  batteryForecast,
  batteryNet,
  batteryPhase,
  clampPercent,
  combinePacks,
  formatPower,
  hasBatteryPower,
  idleThreshold,
  mpptReadings,
  peakMppt,
  readNumber,
  readPower,
  solarBatteryEntities,
  solarTotal,
  type BatteryForecast,
  type MpptReading,
  type SolarBatteryPhase,
} from "./shared/solar-battery";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { foldReading } from "./shared/folded-row";
import { iconWell } from "./shared/icon-well";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";

const EASING = unsafeCSS(STANDARD_EASING);

console.info(
  `%c M3-SOLAR-BATTERY-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #81c784; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #81c784; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const DASH = "–";

type TileKey = "solar" | "battery" | "house";

interface FlowTile {
  key: TileKey;
  icon: string;
  color: string;
  watts: number | undefined;
  signed: boolean;
  label: string;
  dim: boolean;
  entity: string | undefined;
  action: HaActionConfig | undefined;
}

/**
 * A balcony solar battery with its own inverter — EcoFlow STREAM, Anker
 * SOLIX, Zendure and the like — mapped entirely by config, so no integration
 * is assumed. How full, charging or supplying, until when; where the power
 * goes (solar → battery → house) and what each solar input brings. Grid
 * import is left out on purpose: the power summary card shows that.
 */
@customElement("m3-solar-battery-card")
export class M3SolarBatteryCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3SolarBatteryCardConfig;
  @state() private _now = Date.now();
  /** The bar grows in from empty once, after the first paint. */
  @state() private _barReady = false;
  /** A compact layout opened into the full card by a tap (`expand_on_tap`). */
  @state() private _showFull = false;
  /** `expand_mode: sheet`: the full card in the bottom sheet instead (#179). */
  private readonly _expandSheet = new ExpandSheet(this, () => this._config);
  private readonly _ticker = new VisibleTicker(this, (now) => {
    this._now = now;
  });

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-solar-battery-card-editor"));
    return document.createElement("m3-solar-battery-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass: HomeAssistant): M3SolarBatteryCardConfig {
    const states = hass?.states ?? {};
    const soc =
      Object.keys(states).find(
        (e) => e.startsWith("sensor.") && states[e].attributes?.device_class === "battery" && /stream|solix|zendure|speicher|storage|home_battery|powerstream/i.test(e),
      ) ?? "";
    return { type: "custom:m3-solar-battery-card", soc };
  }

  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-solar-battery-folded", () => false);

  public setConfig(config: M3SolarBatteryCardConfig): void {
    this._fold.configure(config, foldKey(config) || String(config.soc));
    if (!config?.soc) return this.askFor("sensor");
    this._config = { glass_background: true, animation: "auto", ...config };
  }

  /** Only the full layout folds; the compact ones are small already. */
  private get _folded(): boolean {
    return this._layout === "full" && this._fold.folded;
  }

  private get _layout(): "full" | "row" | "tile" | "pill" {
    const l = this._config?.layout;
    return l === "row" || l === "tile" || l === "pill" ? l : "full";
  }

  public getCardSize(): number {
    return { full: 6, row: 1, tile: 3, pill: 1 }[this._layout];
  }

  public getGridOptions(): LovelaceGridOptions {
    switch (this._layout) {
      case "tile":
        return { columns: 6, rows: "auto", min_columns: 3 };
      case "pill":
        return { columns: 4, rows: "auto", min_columns: 3 };
      default:
        return { columns: 12, min_columns: 6, rows: "auto" };
    }
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._ticker.connect();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ticker.disconnect();
  }

  private _morph?: MorphSnapshot;

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated && changed.has("_showFull")) this._morph = snapshotCard(this.renderRoot);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this._morph) {
      void playExpandMorph(this.renderRoot, this._morph, shouldAnimate(this._config?.animation));
      this._morph = undefined;
    }
  }

  protected firstUpdated(): void {
    requestAnimationFrame(() => {
      this._barReady = true;
    });
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, [...solarBatteryEntities(this._config), this._config?.collapse_state_entity]);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _time(ms: number): string {
    const hour12 =
      this.hass?.locale?.time_format === "12" ? true : this.hass?.locale?.time_format === "24" ? false : undefined;
    return new Intl.DateTimeFormat(this._language, { hour: "2-digit", minute: "2-digit", hour12 }).format(ms);
  }

  private _num(value: number, decimals: number): string {
    return formatNumber(this._language, value, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  private get _kw(): number {
    const t = this._config?.kw_threshold;
    return typeof t === "number" && t > 0 ? t : DEFAULT_SOLAR_BATTERY_KW_THRESHOLD;
  }

  private _power(watts: number, signed = false): string {
    const p = formatPower(this._language, watts, this._kw, signed);
    return `${p.value} ${p.unit}`;
  }

  private _run(action: HaActionConfig | undefined, entity: string | undefined): void {
    if (!this.hass) return;
    if (!action && !entity) return;
    runHaAction(this.hass, action, {
      entityId: entity,
      fireMoreInfo: (id) => openEntityDetail(this, id ?? entity),
      navigate: (path) => navigateTo(this, path),
      source: this,
    });
  }

  // ---- render -----------------------------------------------------------------

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const states = this.hass.states;

    const idle = idleThreshold(cfg);
    const reserve = clampPercent(readNumber(states, cfg.reserve) ?? 0);
    const chargeLimit = clampPercent(readNumber(states, cfg.charge_limit) ?? 100);
    const mainSoc = readNumber(states, cfg.soc);
    const extras = (cfg.batteries ?? []).filter((b) => b && b.soc);
    const pack = combinePacks(
      { soc: mainSoc, capacity: cfg.capacity_kwh },
      extras.map((b) => ({ soc: readNumber(states, b.soc), capacity: b.capacity_kwh })),
    );
    const soc = pack.soc !== undefined ? clampPercent(pack.soc) : undefined;
    const net = batteryNet(cfg, states);
    const phase = batteryPhase(net, soc, chargeLimit, idle);
    // Neither a charge level nor a power reading: "Ready" would be a guess.
    this._unread = soc === undefined && net === undefined;
    const forecast =
      cfg.show_forecast === false
        ? undefined
        : batteryForecast({ phase, soc, capacityKwh: pack.capacity, net, reserve, chargeLimit, now: this._now });

    const solarColor = resolveThemeColor(cfg.solar_color ?? DEFAULT_SOLAR_BATTERY_SOLAR_COLOR);
    const batteryColor = resolveThemeColor(cfg.battery_color ?? DEFAULT_SOLAR_BATTERY_BATTERY_COLOR);
    const houseColor = resolveThemeColor(cfg.house_color ?? DEFAULT_SOLAR_BATTERY_HOUSE_COLOR);
    const neutral = "var(--secondary-text-color)";
    const statusColor =
      phase === "charging" || phase === "full" ? batteryColor : phase === "discharging" ? houseColor : neutral;

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_SOLAR_BATTERY_RADIUS, cfg.corners);
    const tint = cfg.flow_tint_opacity;
    const iconBg = tintOn(this, batteryColor, undefined, SOLAR_BATTERY_ICON_TINT);
    const pillBg = tintOn(this, statusColor, undefined, STATUS_PILL_TINT);
    const batteryFill = fillColor(this, batteryColor);
    const solarFill = fillColor(this, solarColor);
    const track = tintOn(this, "var(--primary-text-color)", undefined, TINT.subtle);

    const cssVars = buildCssVars({
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "sb-icon-bg": iconBg,
      "m3p-icon-bg": iconBg,
      "m3p-icon-color": foregroundOn(batteryColor, iconBg, 3, this),
      "sb-icon-ink": foregroundOn(batteryColor, iconBg, 3, this),
      "sb-pill-bg": pillBg,
      "sb-pill-ink": foregroundOn(statusColor, pillBg, 4.5, this),
      "sb-soc": foregroundColor(this, batteryColor),
      "sb-fill": batteryFill,
      "sb-solar-fill": solarFill,
      "sb-track": track,
      "sb-chip-bg": tintOn(this, "var(--primary-text-color)", undefined, TINT.faint),
      "sb-solar-dot": foregroundColor(this, solarColor),
      "sb-house-dot": foregroundColor(this, houseColor),
      "sb-battery-dot": foregroundColor(this, batteryColor),
      "sb-tile-solar-bg": tintOn(this, solarColor, tint, SOLAR_BATTERY_TILE_TINT),
      "sb-tile-battery-bg": tintOn(this, batteryColor, tint, SOLAR_BATTERY_TILE_TINT),
      "sb-tile-house-bg": tintOn(this, houseColor, tint, SOLAR_BATTERY_TILE_TINT),
    });

    const animate = shouldAnimate(cfg.animation);
    const name = cfg.name || this._t("sb_default_name");

    if (this._layout !== "full" && !this._showFull) {
      const stored = soc !== undefined && pack.capacity ? (soc / 100) * pack.capacity : undefined;
      return this._renderCompact(this._layout, { name, soc, stored, phase, net, cssVars, radius, cardBackgroundCss, animate });
    }

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._layout === "full" ? "" : "opened"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${this._renderHeader(name, phase, soc, net)}
          ${this._folded
            ? nothing
            : html`
          ${this._renderHero(soc, pack.capacity, phase, net, forecast)}
          ${cfg.show_bar === false ? nothing : this._renderBar(soc, reserve, chargeLimit, phase)}
          ${cfg.show_flow === false ? nothing : this._renderFlow(net, phase, idle, solarColor, batteryColor, houseColor)}
          ${cfg.show_mppt === false ? nothing : this._renderMppt()}
          ${this._renderExtras()}
          ${this._renderChips()}
              `}
        </div>
      </ha-card>
    `;
  }

  private _batteryIcon(soc: number | undefined, phase: SolarBatteryPhase): string {
    if (this._config?.icon) return this._config.icon;
    if (soc === undefined) return phase === "charging" ? "mdi:battery-charging" : DEFAULT_SOLAR_BATTERY_ICON;
    const step = Math.round(soc / 10) * 10;
    if (phase === "charging") return step >= 100 ? "mdi:battery-charging-100" : step <= 0 ? "mdi:battery-charging-outline" : `mdi:battery-charging-${step}`;
    if (step >= 100) return "mdi:battery";
    if (step <= 0) return "mdi:battery-outline";
    return `mdi:battery-${step}`;
  }

  /** Set by render: nothing about the battery could be read. */
  private _unread = false;

  private _phaseText(phase: SolarBatteryPhase): string {
    if (this._unread) return this._t("unavailable");
    return this._t(
      phase === "charging" ? "sb_charging" : phase === "discharging" ? "sb_supplying" : phase === "full" ? "sb_full" : "sb_ready",
    );
  }

  private _renderHeader(name: string, phase: SolarBatteryPhase, soc: number | undefined, net: number | undefined) {
    const cfg = this._config!;
    const modeState = cfg.mode ? this.hass!.states[cfg.mode] : undefined;
    const modeText =
      modeState && modeState.state !== "unavailable" && modeState.state !== "unknown"
        ? chipStateText(this.hass, this._language, modeState, modeState.state)
        : undefined;
    const capacity = this._config?.capacity_kwh;
    const totalCapacity =
      capacity && (cfg.batteries ?? []).length
        ? capacity + (cfg.batteries ?? []).reduce((sum, b) => sum + (b?.capacity_kwh ?? 0), 0)
        : capacity;
    const details = [modeText ?? (cfg.subtitle || undefined), totalCapacity ? `${this._num(totalCapacity, 2)} kWh` : undefined]
      .filter(Boolean)
      .join(" · ");
    // Folded, the charge level is the reading and the line below the name says
    // what the battery does, so nothing essential goes with the body.
    const folded = this._folded && soc !== undefined;
    const subtitle = folded ? this._statusText(phase, net) : details;
    const phaseText = this._phaseText(phase);
    const pillIcon = this._pillIcon(phase);
    // Opened from a compact layout, the header folds it back (#176).
    const onHeader = () => (this._showFull ? (this._showFull = false) : this._run(cfg.tap_action, cfg.soc));
    const pill = html`<span class="phase-pill phase-${phase}" role="status" aria-live="polite">
      <ha-icon icon=${pillIcon}></ha-icon>${phaseText}
    </span>`;
    if (this._folded)
      return renderCardHeader({
        icon: this._batteryIcon(soc, phase),
        name,
        subtitle,
        onClick: onHeader,
        right: this._fold.right(folded ? foldReading(String(Math.round(soc)), "%") : undefined, name),
      });
    return html`
      <div
        class="header m3-no-state"
        role="button"
        tabindex="0"
        aria-label=${name}
        @click=${onHeader}
        @keydown=${activateOnKey(onHeader)}
      >
        <div class="squircle" m3-icon data-fold-part="icon">
          <ha-icon icon=${this._batteryIcon(soc, phase)}></ha-icon>
        </div>
        <div class="text">
          <div class="title">${name}</div>
          ${subtitle ? html`<div class="subtitle">${subtitle}</div>` : nothing}
        </div>
        ${this._layout === "full" ? this._fold.right(pill, name) : pill}
      </div>
    `;
  }

  /** What the battery does, with the power when it moves: "Charging at 1.2 kW", "Ready". */
  private _statusText(phase: SolarBatteryPhase, net: number | undefined): string {
    const moving =
      net !== undefined && Math.abs(net) > idleThreshold(this._config!) && (phase === "charging" || phase === "discharging");
    return moving
      ? this._t(phase === "charging" ? "sb_charging_with" : "sb_discharging_with").replace("{power}", this._power(Math.abs(net!)))
      : this._phaseText(phase);
  }

  private _pillIcon(phase: SolarBatteryPhase): string {
    return phase === "charging"
      ? "mdi:lightning-bolt"
      : phase === "discharging"
        ? "mdi:home-lightning-bolt-outline"
        : phase === "full"
          ? "mdi:check"
          : "mdi:pause";
  }

  /**
   * The compact layouts (#176): how full and what it does. `row` one line,
   * `tile` a half-width square, `pill` a chip. A tap opens the full card with
   * `expand_on_tap`, else runs `tap_action` (the details of `soc`).
   */
  private _renderCompact(
    layout: "row" | "tile" | "pill",
    c: {
      name: string;
      soc: number | undefined;
      stored: number | undefined;
      phase: SolarBatteryPhase;
      net: number | undefined;
      cssVars: string;
      radius: string;
      cardBackgroundCss?: string;
      animate: boolean;
    },
  ): TemplateResult {
    const cfg = this._config!;
    const { name, soc, stored, phase, net } = c;
    const socText = soc === undefined ? DASH : `${Math.round(soc)} %`;
    const storedText = stored !== undefined ? `${this._num(stored, 2)} kWh` : undefined;
    const status = this._statusText(phase, net);
    const open = () => {
      if (cfg.expand_on_tap) {
        if (opensInSheet(cfg)) void this._expandSheet.open();
        else this._showFull = true;
        return;
      }
      this._run(cfg.tap_action, cfg.soc);
    };
    const icon = html`<div class="squircle c-icon" m3-icon><ha-icon icon=${this._batteryIcon(soc, phase)}></ha-icon></div>`;
    const pill = html`<span class="phase-pill phase-${phase}" role="status"><ha-icon icon=${this._pillIcon(phase)}></ha-icon>${status}</span>`;
    let body: TemplateResult;
    if (layout === "row") {
      body = html`
        ${icon}
        <div class="c-text">
          <div class="c-name">${name}</div>
          <div class="c-sub">${storedText ? `${socText} · ${storedText}` : socText}</div>
        </div>
        ${pill}
      `;
    } else if (layout === "tile") {
      body = html`
        <div class="c-top">${icon}<ha-icon class="c-phase phase-${phase}" icon=${this._pillIcon(phase)}></ha-icon></div>
        <div class="c-bottom">
          <div class="c-big">
            ${soc === undefined ? DASH : html`<span class="c-num">${Math.round(soc)}</span><span class="c-unit">%</span>`}
          </div>
          <div class="c-sub">${status}</div>
        </div>
      `;
    } else {
      body = html`${icon}<span class="c-pill-label">${socText}</span>`;
    }
    const pillShape = layout === "pill" ? "999px" : c.radius;
    return html`
      <ha-card class="compact-host ${layout}" style=${`${c.cssVars} border-radius: ${pillShape};`}>
        <div
          class="card-inner compact ${layout} ${glassCardClass(cfg.glass_background)} ${c.animate ? "" : "no-animations"}"
          style=${`border-radius: ${pillShape};${c.cardBackgroundCss ? ` background: ${c.cardBackgroundCss};` : ""}`}
          role="button"
          tabindex="0"
          aria-label=${`${name}: ${socText}, ${status}`}
          aria-expanded=${cfg.expand_on_tap ? "false" : nothing}
          @click=${open}
          @keydown=${activateOnKey(open)}
        >
          ${body}
        </div>
      </ha-card>
    `;
  }

  private _renderHero(
    soc: number | undefined,
    capacity: number | undefined,
    phase: SolarBatteryPhase,
    net: number | undefined,
    forecast: BatteryForecast | undefined,
  ) {
    const stored = soc !== undefined && capacity ? (soc / 100) * capacity : undefined;
    const idle = idleThreshold(this._config!);
    const moving = net !== undefined && Math.abs(net) > idle && (phase === "charging" || phase === "discharging");
    let forecastText: string | undefined;
    if (forecast) {
      if (forecast.beyond) forecastText = this._t(forecast.kind === "full" ? "sb_full_beyond" : "sb_lasts_beyond");
      else if (forecast.at !== undefined)
        forecastText = this._t(forecast.kind === "full" ? "sb_full_at" : "sb_lasts_until").replace("{time}", this._time(forecast.at));
    }
    const rateText = moving
      ? this._t(phase === "charging" ? "sb_charging_with" : "sb_discharging_with").replace("{power}", this._power(Math.abs(net!)))
      : undefined;
    return html`
      <div class="hero">
        <div class="soc-block">
          <div class="soc" data-fold-part="reading" aria-label=${soc === undefined ? DASH : `${Math.round(soc)} %`}>
            ${soc === undefined ? DASH : html`${Math.round(soc)}<span class="soc-unit">%</span>`}
          </div>
          ${stored !== undefined
            ? html`<div class="stored">${this._t("sb_stored").replace("{kwh}", this._num(stored, 2))}</div>`
            : nothing}
        </div>
        ${forecastText || rateText
          ? html`<div class="forecast">
              ${forecastText ? html`<div class="forecast-main">${forecastText}</div>` : nothing}
              ${rateText ? html`<div class="forecast-rate">${rateText}</div>` : nothing}
            </div>`
          : nothing}
      </div>
    `;
  }

  private _renderBar(soc: number | undefined, reserve: number, chargeLimit: number, phase: SolarBatteryPhase) {
    const width = soc === undefined || !this._barReady ? 0 : soc;
    const leftLabel = reserve > 0 ? this._t("sb_reserve").replace("{n}", this._num(reserve, 0)) : "0 %";
    const rightLabel = chargeLimit < 100 ? this._t("sb_limit").replace("{n}", this._num(chargeLimit, 0)) : "100 %";
    return html`
      <div class="bar-block">
        <div
          class="bar"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${soc === undefined ? nothing : Math.round(soc)}
          aria-label=${this._t("sb_soc_label")}
        >
          <div class="bar-fill ${phase === "charging" ? "striped" : ""}" style=${`width: ${width}%;`}></div>
          ${reserve > 0 ? html`<div class="marker" style=${`left: ${reserve}%;`}></div>` : nothing}
          ${chargeLimit < 100 ? html`<div class="marker" style=${`left: ${chargeLimit}%;`}></div>` : nothing}
        </div>
        <div class="bar-labels">
          <span class="bar-label" style=${reserve > 0 ? `left: ${reserve}%; transform: translateX(-${Math.min(50, reserve * 4)}%);` : "left: 0;"}>${leftLabel}</span>
          <span class="bar-label end" style=${chargeLimit < 100 ? `right: ${100 - chargeLimit}%; transform: translateX(${Math.min(50, (100 - chargeLimit) * 4)}%);` : "right: 0;"}>${rightLabel}</span>
        </div>
      </div>
    `;
  }

  private _renderFlow(
    net: number | undefined,
    phase: SolarBatteryPhase,
    idle: number,
    solarColor: string,
    batteryColor: string,
    houseColor: string,
  ) {
    const cfg = this._config!;
    const states = this.hass!.states;
    const readings = mpptReadings(cfg, states);
    const tiles: FlowTile[] = [];
    const hasSolar = !!cfg.solar_power || readings.length > 0;
    const solar = hasSolar ? solarTotal(cfg, states, readings) : undefined;
    if (hasSolar) {
      tiles.push({
        key: "solar",
        icon: "mdi:solar-power-variant",
        color: solarColor,
        watts: solar,
        signed: false,
        label: this._t("sb_solar"),
        dim: solar === undefined || solar <= idle,
        entity: cfg.solar_power ?? readings[0]?.entity,
        action: cfg.solar_tap_action,
      });
    }
    if (hasBatteryPower(cfg)) {
      tiles.push({
        key: "battery",
        icon: phase === "charging" ? "mdi:battery-charging" : "mdi:battery",
        color: batteryColor,
        watts: net,
        // Below the idle threshold a "+4 W" sign claims a direction that is not there.
        signed: phase === "charging" || phase === "discharging",
        label: this._t(phase === "charging" ? "sb_charge" : phase === "discharging" ? "sb_discharge" : "sb_idle"),
        dim: false,
        entity: cfg.battery_power ?? (phase === "discharging" ? cfg.discharge_power : cfg.charge_power) ?? cfg.charge_power ?? cfg.discharge_power,
        action: cfg.battery_tap_action,
      });
    }
    const output = cfg.output_power ? readPower(states, cfg.output_power) : undefined;
    if (cfg.output_power) {
      tiles.push({
        key: "house",
        icon: "mdi:home-lightning-bolt-outline",
        color: houseColor,
        watts: output,
        signed: false,
        label: this._t(output !== undefined && output < -idle ? "sb_from_house" : "sb_house"),
        dim: false,
        entity: cfg.output_power,
        action: cfg.output_tap_action,
      });
    }
    if (!tiles.length) return nothing;

    // A link carries power when its source side moves more than the idle
    // threshold: solar into the battery, the inverter into the house — or
    // back out of it, when a battery charges from the grid through its AC side.
    const link = (from: FlowTile, to: FlowTile): { dir: "fwd" | "back" | "none"; color: string } => {
      if (to.key === "house") {
        if (output === undefined) return { dir: "none", color: "" };
        if (output > idle) return { dir: "fwd", color: "var(--sb-house-dot)" };
        if (output < -idle) return { dir: "back", color: "var(--sb-house-dot)" };
        return { dir: "none", color: "" };
      }
      if (from.key === "solar" && to.key === "battery") {
        return solar !== undefined && solar > idle ? { dir: "fwd", color: "var(--sb-solar-dot)" } : { dir: "none", color: "" };
      }
      return { dir: "none", color: "" };
    };

    const flowLabel = tiles
      .map((t) => `${t.label} ${t.watts === undefined ? DASH : this._power(t.signed ? t.watts : Math.abs(t.watts), t.signed)}`)
      .join(", ");

    const parts: TemplateResult[] = [];
    tiles.forEach((tile, i) => {
      if (i > 0) {
        const l = link(tiles[i - 1], tile);
        parts.push(html`<div class="link ${l.dir}" style=${l.color ? `--sb-dot: ${l.color};` : ""} aria-hidden="true">
          ${l.dir === "none" ? html`<span class="dash"></span>` : html`<span class="dot"></span><span class="dot"></span><span class="dot"></span>`}
        </div>`);
      }
      parts.push(this._renderTile(tile));
    });

    return html`<div class="flow" role="group" aria-label=${`${this._t("sb_flow_label")}: ${flowLabel}`}>${parts}</div>`;
  }

  private _renderTile(tile: FlowTile) {
    const value =
      tile.watts === undefined
        ? undefined
        : formatPower(this._language, tile.signed ? tile.watts : Math.abs(tile.watts), this._kw, tile.signed);
    const iconBg = tintOn(this, tile.color, this._config?.flow_tint_opacity, SOLAR_BATTERY_TILE_ICON_TINT);
    const tileBg = tintOn(this, tile.color, this._config?.flow_tint_opacity, SOLAR_BATTERY_TILE_TINT);
    const run = () => this._run(tile.action, tile.entity);
    return html`
      <div
        class="flow-tile ${tile.dim ? "dim" : ""}"
        style=${`background: var(--sb-tile-${tile.key}-bg);`}
        role="button"
        tabindex="0"
        aria-label=${`${tile.label} ${value ? `${value.value} ${value.unit}` : DASH}`}
        @click=${run}
        @keydown=${activateOnKey(run)}
      >
        <div class="tile-icon" style=${`background: ${iconWell(iconBg)}; color: ${foregroundOn(tile.color, iconBg, 3, this)};`}>
          <ha-icon icon=${tile.icon}></ha-icon>
        </div>
        <div class="tile-value" style=${`color: ${foregroundOn(tile.color, tileBg, 4.5, this)};`}>
          ${value ? html`${value.value}<span class="tile-unit">${value.unit}</span>` : DASH}
        </div>
        <div class="tile-label">${tile.label}</div>
      </div>
    `;
  }

  private _renderMppt() {
    const cfg = this._config!;
    const readings = mpptReadings(cfg, this.hass!.states);
    if (!readings.length) return nothing;
    const noSun = readings.every((r) => r.watts === undefined || r.watts <= 0);
    if (noSun && cfg.hide_mppt_without_sun) return nothing;
    const peak = peakMppt(readings);
    const side = peak ? this._t("sb_peak").replace("{name}", peak.name).replace("{power}", this._power(peak.watts!)) : this._t("sb_no_sun");
    return html`
      <div class="section">
        <div class="section-head">
          <span class="section-title">${this._t("sb_inputs")}</span>
          <span class="section-side">${side}</span>
        </div>
        <div class="mppt">${readings.map((r, i) => this._renderColumn(r, cfg.mppt?.[i]?.tap_action))}</div>
      </div>
    `;
  }

  private _renderColumn(r: MpptReading, action: HaActionConfig | undefined) {
    const run = () => this._run(action, r.entity);
    const text = r.watts === undefined ? DASH : this._power(r.watts);
    return html`
      <div
        class="column m3-no-state"
        role="button"
        tabindex="0"
        aria-label=${`${r.name} ${text}`}
        @click=${run}
        @keydown=${activateOnKey(run)}
      >
        <div class="column-track">
          <div class="column-fill" style=${`height: ${this._barReady ? r.fill * 100 : 0}%;`}></div>
        </div>
        <div class="column-value">${text}</div>
        <div class="column-label">${r.name}</div>
      </div>
    `;
  }

  private _renderExtras() {
    const cfg = this._config!;
    const extras = (cfg.batteries ?? []).filter((b) => b && b.soc);
    if (!extras.length) return nothing;
    return html`
      <div class="section">
        <div class="section-head"><span class="section-title">${this._t("sb_batteries")}</span></div>
        <div class="extras">
          ${extras.map((b, i) => {
            const soc = readNumber(this.hass!.states, b.soc);
            const name = b.name ?? (this.hass!.states[b.soc]?.attributes?.friendly_name as string | undefined) ?? `${this._t("sb_battery")} ${i + 2}`;
            const run = () => this._run(b.tap_action, b.soc);
            return html`<div class="extra m3-no-state" role="button" tabindex="0" @click=${run} @keydown=${activateOnKey(run)}>
              <span class="extra-name">${name}</span>
              <div class="extra-bar"><div class="extra-fill" style=${`width: ${soc === undefined || !this._barReady ? 0 : clampPercent(soc)}%;`}></div></div>
              <span class="extra-value">${soc === undefined ? DASH : `${Math.round(soc)} %`}</span>
            </div>`;
          })}
        </div>
      </div>
    `;
  }

  private _chipText(chip: SolarBatteryChipConfig): string | undefined {
    if (chip.template !== undefined) return [chip.name, chip.template].filter(Boolean).join(" ");
    if (!chip.entity) return undefined;
    const st = this.hass!.states[chip.entity];
    const name = chip.name ?? (st?.attributes?.friendly_name as string | undefined);
    if (!st || st.state === "unavailable" || st.state === "unknown") return [name, DASH].filter(Boolean).join(" ");
    let value: string;
    const numeric = Number(st.state);
    const ownUnit = String(st.attributes?.unit_of_measurement ?? "").toLowerCase();
    const perMs: Record<string, number> = { d: 86_400_000, h: 3_600_000, min: 60_000, s: 1000 };
    if (Number.isFinite(numeric) && !chip.unit && perMs[ownUnit] !== undefined) {
      // "1 Tg. 8 Std." instead of "1.935 min": a remaining time reads as a span.
      value = numeric > 0 ? formatSpan(numeric * perMs[ownUnit], this._language) : `0 ${ownUnit}`;
    } else if (Number.isFinite(numeric)) {
      const decimals = Math.min(2, (st.state.split(".")[1] ?? "").length);
      const unit = chip.unit ?? (st.attributes?.unit_of_measurement as string | undefined);
      value = `${this._num(numeric, decimals)}${unit ? ` ${unit}` : ""}`;
    } else {
      value = chipStateText(this.hass, this._language, st, st.state) + (chip.unit ? ` ${chip.unit}` : "");
    }
    return [name, value].filter(Boolean).join(" ");
  }

  private _renderChips() {
    const chips = (this._config?.chips ?? []).filter((c) => c && (c.entity || c.template !== undefined));
    if (!chips.length) return nothing;
    return html`<div class="chips">
      ${chips.map((chip) => {
        const text = this._chipText(chip);
        if (!text) return nothing;
        const color = chip.color ? resolveThemeColor(chip.color) : undefined;
        const clickable = !!chip.entity || !!chip.tap_action;
        const run = () => this._run(chip.tap_action, chip.entity);
        return html`<span
          class="chip ${clickable ? "clickable" : ""}"
          role=${clickable ? "button" : nothing}
          tabindex=${clickable ? "0" : nothing}
          @click=${clickable ? run : nothing}
          @keydown=${clickable ? activateOnKey(run) : nothing}
        >
          ${chip.icon ? html`<ha-icon icon=${chip.icon} style=${color ? `color: ${foregroundColor(this, color)};` : ""}></ha-icon>` : nothing}
          <span>${text}</span>
        </span>`;
      })}
    </div>`;
  }

  static styles = [
    cardHeaderStyles,
    cardFoldStyles,
    glassCardStyles,
    css`
      /* ---- header ---- */
      /* The whole header answers a tap — icon, title, subtitle and the
         status pill — not only the icon. */
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        cursor: pointer;
        border-radius: ${unsafeCSS(SOLAR_BATTERY_HEADER_ICON_RADIUS)}px;
        outline: none;
      }

      .squircle {
        flex-shrink: 0;
        width: ${unsafeCSS(SOLAR_BATTERY_HEADER_ICON)}px;
        height: ${unsafeCSS(SOLAR_BATTERY_HEADER_ICON)}px;
        border-radius: ${unsafeCSS(SOLAR_BATTERY_HEADER_ICON_RADIUS)}px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--sb-icon-bg);
        color: var(--sb-icon-ink);
        --mdc-icon-size: 22px;
      }

      .header:focus-visible,
      .flow-tile:focus-visible,
      .column:focus-visible,
      .chip:focus-visible,
      .extra:focus-visible {
        outline: 2px solid var(--sb-soc);
        outline-offset: 2px;
      }

      .text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .title {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.2;
        color: var(--m3p-text, var(--primary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .subtitle {
        margin-top: 2px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        opacity: max(0.65, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* ---- compact layouts (#176) ---- */
      .card-inner.compact {
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .card-inner.compact:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: -2px;
      }
      .card-inner.compact.row {
        flex-direction: row;
        align-items: center;
        gap: 14px;
        box-sizing: border-box;
        min-height: ${unsafeCSS(COMPACT_ROW_MIN_HEIGHT_PX)}px;
      }
      .c-text {
        flex: 1;
        min-width: 0;
      }
      .c-name {
        font-size: calc(16px * var(--m3-font-scale, 1));
        line-height: 1.2;
        font-weight: 700;
        color: var(--m3p-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .c-sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: 1.2;
        color: var(--m3p-secondary-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .card-inner.compact.tile {
        min-height: ${unsafeCSS(SOLAR_BATTERY_TILE_MIN_HEIGHT_PX)}px;
        justify-content: space-between;
      }
      /* A compact layout keeps its own padding inside a group card, which
         zeroes --m3-group-padding: its rounded corner would clip the number
         and the strip at the edge. */
      .card-inner.compact.tile,
      .card-inner.compact.row,
      .card-inner.opened {
        padding: 12px;
      }
      .c-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
      }
      .c-phase {
        --mdc-icon-size: 22px;
        color: var(--sb-pill-ink);
      }
      .c-big {
        display: flex;
        align-items: baseline;
        gap: 4px;
        color: var(--sb-soc);
        line-height: 1.05;
      }
      .c-num {
        font-size: calc(36px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }
      .c-unit {
        font-size: calc(18px * var(--m3-font-scale, 1));
        font-weight: 600;
      }
      /* A compact tile keeps its own height too: beside a card that opens
         in the same grid row, it would otherwise grow with it. */
      ha-card.compact-host.tile {
        height: auto;
      }
      ha-card.compact-host.pill {
        width: fit-content;
        max-width: 100%;
        /* A pill keeps its own height when Home Assistant stretches the
           card to a taller neighbour in the same grid row. */
        height: auto;
      }
      .card-inner.compact.pill {
        box-sizing: border-box;
        min-height: ${unsafeCSS(COMPACT_PILL_MIN_HEIGHT_PX)}px;
        flex-direction: row;
        align-items: center;
        gap: 10px;
        padding: 6px 18px 6px 6px;
      }
      .card-inner.compact.pill .c-icon {
        width: 36px;
        height: 36px;
        border-radius: 18px;
        --mdc-icon-size: 20px;
      }
      .c-pill-label {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        color: var(--sb-soc);
      }

      .phase-pill {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 30px;
        padding: 0 12px;
        border-radius: 15px;
        background: var(--sb-pill-bg);
        color: var(--sb-pill-ink);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 15px;
        transition: background-color 300ms ${EASING}, color 300ms ${EASING};
      }

      /* ---- hero ---- */
      .hero {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px;
        min-width: 0;
      }

      .soc-block {
        min-width: 0;
      }

      .soc {
        font-size: calc(36px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        color: var(--sb-soc);
        letter-spacing: -0.02em;
      }

      .soc-unit {
        font-size: calc(16px * var(--m3-font-scale, 1));
        font-weight: 600;
        margin-left: 3px;
        letter-spacing: 0;
      }

      .stored {
        margin-top: 4px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .forecast {
        text-align: end;
        min-width: 0;
      }

      .forecast-main {
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--m3p-text, var(--primary-text-color));
      }

      .forecast-rate {
        margin-top: 2px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      /* ---- bar ---- */
      .bar {
        position: relative;
        height: ${unsafeCSS(SOLAR_BATTERY_BAR_HEIGHT)}px;
        border-radius: ${unsafeCSS(SOLAR_BATTERY_BAR_HEIGHT / 2)}px;
        background: var(--sb-track);
        overflow: hidden;
      }

      .bar-fill {
        position: absolute;
        inset: 0 auto 0 0;
        border-radius: inherit;
        background-color: var(--sb-fill);
        /* A reading: it must not overshoot (64 % never shows 70 % on the way). */
        transition: ${unsafeCSS(springTransition(["width"], "slow-effects"))};
      }

      .bar-fill.striped {
        background-image: repeating-linear-gradient(
          -45deg,
          rgba(255, 255, 255, 0.24) 0 8px,
          transparent 8px 16px
        );
        background-size: 22.63px 22.63px;
        animation: sb-stripes 900ms linear infinite;
      }

      @keyframes sb-stripes {
        to {
          background-position: 22.63px 0;
        }
      }

      .marker {
        position: absolute;
        top: 2px;
        bottom: 2px;
        width: 2px;
        margin-left: -1px;
        border-radius: 2px;
        background: #fff;
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25);
      }

      .bar-labels {
        position: relative;
        height: 14px;
        margin-top: 4px;
      }

      .bar-label {
        position: absolute;
        top: 0;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        white-space: nowrap;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      /* ---- flow ---- */
      .flow {
        display: flex;
        align-items: stretch;
        min-width: 0;
      }

      /* Not ".tile": the compact layout puts that class on ha-card and
         .card-inner too, and this padding pushed the tile layout 12px down
         beside a neighbour in the same row. */
      .flow-tile {
        flex: 1 1 0;
        min-width: 0;
        padding: 12px 10px;
        border-radius: ${unsafeCSS(SOLAR_BATTERY_TILE_RADIUS)}px;
        cursor: pointer;
        box-sizing: border-box;
        transition: border-radius 350ms ${EASING}, opacity 300ms ${EASING};
      }

      .flow-tile:active {
        border-radius: ${unsafeCSS(SOLAR_BATTERY_TILE_RADIUS_ACTIVE)}px;
      }

      .flow-tile.dim {
        opacity: 0.55;
      }

      .tile-icon {
        width: ${unsafeCSS(SOLAR_BATTERY_TILE_ICON)}px;
        height: ${unsafeCSS(SOLAR_BATTERY_TILE_ICON)}px;
        border-radius: ${unsafeCSS(SOLAR_BATTERY_TILE_ICON_RADIUS)}px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 8px;
        --mdc-icon-size: 15px;
      }

      .tile-value {
        font-size: calc(17px * var(--m3-font-scale, 1));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .tile-unit {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 500;
        margin-left: 2px;
      }

      .tile-label {
        margin-top: 2px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .link {
        flex: 0 0 14px;
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }

      .dash {
        width: 8px;
        height: 2px;
        border-radius: 1px;
        background: var(--m3p-secondary-text, var(--secondary-text-color));
        opacity: 0.4;
      }

      .dot {
        position: absolute;
        top: 50%;
        left: 0;
        width: 5px;
        height: 5px;
        margin-top: -2.5px;
        border-radius: 50%;
        background: var(--sb-dot);
        opacity: 0;
        animation: sb-dot 1500ms linear infinite;
      }

      .dot:nth-child(2) {
        animation-delay: 500ms;
      }

      .dot:nth-child(3) {
        animation-delay: 1000ms;
      }

      .link.back .dot {
        animation-name: sb-dot-back;
      }

      @keyframes sb-dot {
        0% {
          transform: translateX(0);
          opacity: 0;
        }
        20%,
        80% {
          opacity: 1;
        }
        100% {
          transform: translateX(9px);
          opacity: 0;
        }
      }

      @keyframes sb-dot-back {
        0% {
          transform: translateX(9px);
          opacity: 0;
        }
        20%,
        80% {
          opacity: 1;
        }
        100% {
          transform: translateX(0);
          opacity: 0;
        }
      }

      /* ---- sections ---- */
      .section {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .section-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }

      .section-title {
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 500;
        color: var(--m3p-text, var(--primary-text-color));
      }

      .section-side {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mppt {
        display: grid;
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
        gap: 8px;
      }

      .column {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        cursor: pointer;
        border-radius: 12px;
        min-width: 0;
      }

      .column-track {
        position: relative;
        width: 100%;
        height: ${unsafeCSS(SOLAR_BATTERY_MPPT_HEIGHT)}px;
        border-radius: 12px;
        background: var(--sb-track);
        overflow: hidden;
        margin-bottom: 4px;
      }

      .column-fill {
        position: absolute;
        left: 3px;
        right: 3px;
        bottom: 3px;
        max-height: calc(100% - 6px);
        border-radius: 8px;
        background: var(--sb-solar-fill);
        transition: ${unsafeCSS(springTransition(["height"], "slow-effects"))};
      }

      .column-value {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--m3p-text, var(--primary-text-color));
        white-space: nowrap;
      }

      .column-label {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
      }

      .extras {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .extra {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(60px, 1.4fr) auto;
        align-items: center;
        gap: 10px;
        cursor: pointer;
        border-radius: 8px;
      }

      .extra-name {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-text, var(--primary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .extra-bar {
        position: relative;
        height: 8px;
        border-radius: 4px;
        background: var(--sb-track);
        overflow: hidden;
      }

      .extra-fill {
        position: absolute;
        inset: 0 auto 0 0;
        border-radius: inherit;
        background: var(--sb-fill);
        transition: width 700ms ${EASING};
      }

      .extra-value {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--m3p-text, var(--primary-text-color));
        min-width: 40px;
        text-align: end;
      }

      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 28px;
        padding: 0 10px;
        border-radius: 14px;
        background: var(--sb-chip-bg);
        color: var(--m3p-text, var(--primary-text-color));
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        white-space: nowrap;
        --mdc-icon-size: 14px;
        transition: border-radius 300ms ${EASING};
      }

      .chip.clickable {
        cursor: pointer;
      }

      .chip.clickable:active {
        border-radius: 12px;
      }

      .no-animations .bar-fill,
      .no-animations .column-fill,
      .no-animations .extra-fill,
      .no-animations .flow-tile,
      .no-animations .phase-pill {
        transition: none;
      }

      .no-animations .bar-fill.striped,
      .no-animations .dot {
        animation: none;
      }

      .no-animations .dot {
        opacity: 0.8;
        transform: none;
        position: static;
        margin: 0 1px;
      }

      @media (prefers-reduced-motion: reduce) {
        .bar-fill,
        .column-fill,
        .extra-fill,
        .flow-tile,
        .phase-pill {
          transition: none;
        }
        .bar-fill.striped,
        .dot {
          animation: none;
        }
        .dot {
          opacity: 0.8;
          transform: none;
          position: static;
          margin: 0 1px;
        }
      }

      /* Half a phone's width. */
      .card-inner:not(.compact) {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner .header {
          flex-wrap: wrap;
          row-gap: 8px;
        }
        .card-inner .header .text {
          flex: 1 1 calc(100% - 56px);
        }
        .card-inner .hero {
          flex-wrap: wrap;
        }
        .card-inner .forecast {
          text-align: start;
          flex: 1 1 100%;
        }
        .card-inner .flow-tile {
          padding: 8px 6px;
        }
        .card-inner .tile-value {
          font-size: calc(13px * var(--m3-font-scale, 1));
        }
        .card-inner .tile-unit {
          display: block;
          margin-left: 0;
        }
        .card-inner .column-value {
          font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
          line-height: 1.15;
          white-space: normal;
        }
        /* At the ends of the bar rather than under their marks. */
        .card-inner .bar-label {
          left: 0 !important;
          transform: none !important;
        }
        .card-inner .bar-label.end {
          left: auto !important;
          right: 0 !important;
        }
      }
      /* The slim row keeps the state's icon and gives its words to the name. */
      .card-inner.compact.row {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner.compact.row .phase-pill {
          padding: 0 7px;
          gap: 0;
          font-size: 0;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-solar-battery-card": M3SolarBatteryCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-solar-battery-card",
  name: "M3 Solar Battery Card",
  description: "A balcony solar battery with its own inverter: charge, forecast, solar → battery → house flow and the solar inputs, mapped by config.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
