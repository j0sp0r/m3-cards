import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import type { FanPresetConfig, HassEntity, HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3FanCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_FAN_RADIUS,
  FAN_CHIP_HEIGHT,
  FAN_FILTER_WARN,
  FAN_NARROW_PX,
  FAN_PM25_GOOD,
  FAN_PM25_MODERATE,
  FAN_PRESET_HEIGHT,
  FAN_PRESET_LONG_NAME,
  FAN_PRESET_PILLS_MAX,
  FAN_PRESET_RADIUS_ACTIVE,
  FAN_RAIL_GAP,
  FAN_RAIL_HEIGHT,
  FAN_ROTOR,
  FAN_ROTOR_SMALL,
  FAN_ROW_GAP,
  FAN_SETTLE_MS,
  FAN_THROTTLE_MS,
  FAN_TOGGLE_HEIGHT,
  FAN_TOGGLE_RADIUS_ACTIVE,
  FAN_TRACK_TINT,
  FAN_UNKNOWN_SPEED,
  resolveCornerRadius,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { shouldAnimate } from "./shared/animation";
import { CardFold } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import {
  buildCssVars,
  fillColor,
  foregroundColor,
  foregroundOn,
  inkOn,
  resolveCommonColors,
  resolveThemeColor,
  tintInk,
  tintOn,
} from "./shared/color-config";
import { CompactCard, compactButton, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { DragThrottle } from "./shared/drag-throttle";
import { closeDropdownMenu, openDropdownMenu } from "./shared/dropdown-menu";
import { openEntityDetail } from "./shared/entity-detail";
import {
  FAN_COARSE_STEPS,
  FanDraft,
  airLevel,
  fanLevel,
  fanPresetIcon,
  fanPresetKind,
  prettyPreset,
  readFan,
  snapFan,
  stepFan,
  type AirLevel,
  type FanReading,
  type FanValues,
} from "./shared/fan";
import { foldArrowStyles } from "./shared/fold-arrow";
import { foldLine, foldMark, foldedRowStyles } from "./shared/folded-row";
import { formatNumber } from "./shared/formatting";
import { glassCardClass, glassCardStyles, renderMissingEntity } from "./shared/glass-card";
import { loadEditor } from "./shared/load-editor";
import { springTransition } from "./shared/motion";
import { Rotor, rotorRate, rotorShape, rotorStyles } from "./shared/rotor";
import { hassChangeMatters } from "./shared/should-update";
import { SLIDER_TOUCH_ACTION, capturePointer, sliderPointer } from "./shared/slider-intent";
import { stateFill, stateRadius } from "./shared/state-shape";
import { pickEntity } from "./shared/stub-entity";
import { stopSwipe } from "./shared/swipe";
import { TemplatedCard } from "./shared/templated-card";
import { PALETTE, TINT, UNAVAILABLE_OPACITY } from "./shared/tokens";

console.info(
  `%c M3-FAN-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #6ba7dc; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #6ba7dc; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
const HALF = FAN_ROTOR / 2;
/** A press that moves less than this is a tap. */
const TAP_SLOP = 3;
const AIR_COLOR: Record<AirLevel, string> = { good: PALETTE.ok, moderate: PALETTE.solar, bad: PALETTE.heat };

interface Preset {
  preset: string;
  name: string;
  icon: string;
  active: boolean;
}

interface View {
  r: FanReading;
  on: boolean;
  /** Running, but the device names no speed. */
  unknown: boolean;
  /** Where the rotor stands on the rail, 0 to 1. */
  position: number;
  /** How fast it turns, 0 to 1. */
  speed: number;
  value: string;
}

/**
 * A fan or an air purifier. The rotor is the slider's handle: dragged, it sets
 * the speed, and it turns as fast as the device runs. What a device cannot do
 * is not drawn.
 */
@customElement("m3-fan-card")
export class M3FanCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3FanCardConfig;
  @state() private _narrow = false;
  @state() private _menuOpen = false;
  /** Under the finger: where it is (0 to 1), and the speed that means. */
  @state() private _drag?: { position: number; percentage: number; moved: boolean };

  @query(".rail") private _rail?: HTMLElement;

  private readonly _compact = new CompactCard(this, () => this._config);
  private readonly _fold = new CardFold(this, "m3-fan-folded");
  private readonly _rotor = new Rotor();
  private readonly _draft = new FanDraft(FAN_SETTLE_MS);
  private _draftTimer?: number;
  private _resize?: ResizeObserver;
  private _seen?: IntersectionObserver;
  /** Turns per second for the rotor on screen, set by render. */
  private _rate = 0;
  /** The speed before it was switched off, for the moment until the device answers. */
  private _lastPercentage?: number;
  private _press = { x: 0, grab: 0, onRotor: false };

  private readonly _throttle = new DragThrottle<number>((pct) => this._sendSpeed(pct), FAN_THROTTLE_MS);

  public static getStubConfig(hass: HomeAssistant): M3FanCardConfig {
    return {
      type: "custom:m3-fan-card",
      entity: pickEntity(hass, { domains: ["fan"], prefer: [(st) => readFan(st).canSpeed, (st) => st.state === "on"] }),
      glass_background: true,
    };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-fan-card-editor"));
    return document.createElement("m3-fan-card-editor") as unknown as LovelaceCardEditor;
  }

  public setConfig(config: M3FanCardConfig): void {
    if (!config?.entity) return this.askFor("entity");
    if (this._config && this._config.entity !== config.entity) {
      this._draft.clear();
      this._lastPercentage = undefined;
    }
    this._config = { glass_background: true, animation: "auto", ...config };
    this._fold.configure(config, config.entity);
  }

  public getCardSize(): number {
    return this._compact.masonrySize(this._fold.folded ? 1 : 4);
  }

  public getGridOptions(): LovelaceGridOptions {
    return this._compact.gridOptions({ columns: "full", rows: "auto", min_rows: 1 });
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const c = this._config;
    return hassChangeMatters(changed, this.hass, [c?.entity, c?.pm25_entity, c?.filter_entity, c?.temperature_entity]);
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) this._narrow = width < FAN_NARROW_PX;
    });
    this._resize.observe(this);
    this._seen = new IntersectionObserver((entries) => {
      this._rotor.paused = !(entries[entries.length - 1]?.isIntersecting ?? true);
    });
    this._seen.observe(this);
    // Back on the page: the rotor was let go, and nothing else may render.
    if (this.hasUpdated) this.requestUpdate();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._seen?.disconnect();
    this._rotor.detach();
    this._throttle.clear();
    window.clearTimeout(this._draftTimer);
    this._draft.clear();
    // A drag cut short by a view change must not stay under way (#226).
    this._drag = undefined;
    if (this._menuOpen) closeDropdownMenu();
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._fold.sync(this._reading.on);
    // Folded, the header's icon turns instead, if it is a fan.
    const folded = this._fold.folded && !this._compact.size;
    const glyph = folded && /^mdi:(ceiling-)?fan$/.test(this._icon) ? this.renderRoot.querySelector(".m3-icon-swatch ha-icon") : null;
    this._rotor.attach(this.renderRoot.querySelector(".rotor-spin") ?? glyph);
    this._rotor.to(this._rate, shouldAnimate(this._config?.animation));
  }

  // ---- Reading --------------------------------------------------------------

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _entity(): HassEntity | undefined {
    return this._config ? this.hass?.states[this._config.entity] : undefined;
  }

  private get _icon(): string {
    return this._config?.icon ?? this._entity?.attributes?.icon ?? "mdi:fan";
  }

  private get _reading(): FanReading {
    return this._draft.apply(readFan(this._entity), Date.now());
  }

  private get _accent(): string {
    return resolveThemeColor(this._config?.accent_color ?? "primary");
  }

  private _view(): View {
    const r = this._reading;
    if (this._drag && r.canSpeed) {
      const { percentage } = this._drag;
      const on = percentage > 0;
      const position = r.steps <= FAN_COARSE_STEPS ? fanLevel(percentage, r.steps) / r.steps : this._drag.position;
      return { r, on, unknown: false, position, speed: percentage / 100, value: on ? this._speedText(percentage, r.steps) : this._t("fan_off") };
    }
    const on = r.on && !r.unavailable;
    if (on && r.percentage !== undefined) this._lastPercentage = r.percentage;
    if (!r.canSpeed) {
      const position = this._drag ? this._drag.position : on ? 1 : 0;
      return { r, on, unknown: false, position, speed: on ? FAN_UNKNOWN_SPEED : 0, value: this._t(on ? "fan_on" : "fan_off") };
    }
    if (r.unavailable || !on) return { r, on: false, unknown: false, position: 0, speed: 0, value: r.unavailable ? "–" : this._t("fan_off") };
    if (r.percentage === undefined) return { r, on, unknown: true, position: 0.5, speed: FAN_UNKNOWN_SPEED, value: this._t("fan_speed_auto") };
    const position = r.steps <= FAN_COARSE_STEPS ? fanLevel(r.percentage, r.steps) / r.steps : r.percentage / 100;
    return { r, on, unknown: false, position, speed: position, value: this._speedText(r.percentage, r.steps) };
  }

  private _speedText(percentage: number, steps: number): string {
    return steps <= FAN_COARSE_STEPS
      ? this._t("fan_level").replace("{n}", String(fanLevel(percentage, steps)))
      : `${formatNumber(this._language, percentage, { maximumFractionDigits: 0 })} %`;
  }

  private _presetName(raw: string): string {
    const kind = fanPresetKind(raw);
    if (kind) return this._t(`fan_preset_${kind}` as TranslationKey);
    // The integration's own translation, where it brings one.
    const st = this._entity;
    const named = st ? this.hass?.formatEntityAttributeValue?.(st, "preset_mode", raw) : undefined;
    return named && named !== raw ? named : prettyPreset(raw);
  }

  private _presets(r: FanReading): Preset[] {
    const own = this._config?.presets?.filter((p) => p?.preset);
    const list: FanPresetConfig[] = own?.length ? own.filter((p) => r.presets.includes(p.preset)) : r.presets.map((preset) => ({ preset }));
    return list.map((p) => ({
      preset: p.preset,
      name: p.name || this._presetName(p.preset),
      icon: p.icon || fanPresetIcon(p.preset),
      active: r.on && r.preset === p.preset,
    }));
  }

  private _number(entityId: string | undefined): number | undefined {
    const n = parseFloat(this.hass?.states[entityId ?? ""]?.state ?? "");
    return Number.isFinite(n) ? n : undefined;
  }

  private get _air(): AirLevel | undefined {
    const pm = this._number(this._config?.pm25_entity);
    return pm === undefined ? undefined : airLevel(pm, this._config?.pm25_good ?? FAN_PM25_GOOD, this._config?.pm25_moderate ?? FAN_PM25_MODERATE);
  }

  // ---- Commands -------------------------------------------------------------

  private _call(service: string, data: Record<string, unknown>, expected: Partial<FanValues>): void {
    const entity_id = this._config?.entity;
    if (!entity_id || !this.hass || this._reading.unavailable) return;
    this._draft.set(expected, Date.now());
    window.clearTimeout(this._draftTimer);
    this._draftTimer = window.setTimeout(() => this.requestUpdate(), FAN_SETTLE_MS + 50);
    this.requestUpdate();
    // Refused: Home Assistant says why, and the card shows what is.
    Promise.resolve(this.hass.callService("fan", service, { entity_id, ...data })).catch(() => {
      this._draft.clear();
      this.requestUpdate();
    });
  }

  private _sendSpeed(percentage: number): void {
    if (percentage <= 0) return this._call("turn_off", {}, { on: false });
    // A speed of one's own ends an automatic mode; most devices agree.
    const expected = { on: true, percentage, preset: undefined };
    if (this._reading.on) this._call("set_percentage", { percentage }, expected);
    else this._call("turn_on", { percentage }, expected);
  }

  private readonly _toggle = (): void => {
    if (this._reading.on) this._call("turn_off", {}, { on: false });
    // Without a speed: the device knows its last one.
    else this._call("turn_on", {}, { on: true, ...(this._lastPercentage ? { percentage: this._lastPercentage } : {}) });
  };

  private _selectPreset(preset: string): void {
    const r = this._reading;
    if (r.on && r.preset === preset) return;
    this._call(r.on ? "set_preset_mode" : "turn_on", { preset_mode: preset }, { on: true, preset });
  }

  // ---- The rail -------------------------------------------------------------

  private _positionAt(clientX: number): number {
    const box = this._rail?.getBoundingClientRect();
    if (!box || box.width <= FAN_ROTOR) return 0;
    return Math.min(1, Math.max(0, (clientX - box.left - HALF) / (box.width - FAN_ROTOR)));
  }

  private readonly _pointer = sliderPointer({
    down: (e) => {
      if (!this._rail || this._reading.unavailable) return;
      e.preventDefault();
      capturePointer(this._rail, e);
      const view = this._view();
      const box = this._rail.getBoundingClientRect();
      const off = e.clientX - (box.left + HALF + view.position * (box.width - FAN_ROTOR));
      const onRotor = Math.abs(off) <= HALF;
      // Taken by its edge, the rotor stays where it is under the finger.
      this._press = { x: e.clientX, grab: onRotor ? off : 0, onRotor };
      this._drag = { position: view.position, percentage: view.on ? (view.r.percentage ?? 0) : 0, moved: false };
    },
    move: (e) => {
      if (!this._drag) return;
      if (!this._drag.moved && Math.abs(e.clientX - this._press.x) < TAP_SLOP) return;
      const r = this._reading;
      const position = this._positionAt(e.clientX - this._press.grab);
      const percentage = snapFan(position, r.steps);
      this._drag = { position, percentage, moved: true };
      // Off only on release: passing the left end on the way is not a wish.
      if (r.canSpeed && percentage > 0) this._throttle.call(percentage);
    },
    up: (e) => {
      const drag = this._drag;
      if (!drag) return;
      this._drag = undefined;
      const r = this._reading;
      if (!drag.moved) {
        if (!r.canSpeed || (!r.on && this._press.onRotor)) this._toggle();
        else if (!this._press.onRotor) this._sendSpeed(snapFan(this._positionAt(e.clientX), r.steps));
      } else if (!r.canSpeed) {
        if (drag.position > 0.5 !== r.on) this._toggle();
      } else this._throttle.flush(drag.percentage);
    },
  });

  private readonly _key = (e: KeyboardEvent): void => {
    const r = this._reading;
    if (r.unavailable) return;
    if (!r.canSpeed) {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      return this._toggle();
    }
    const now = r.on ? (r.percentage ?? 0) : 0;
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? 100 : { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key] !== undefined
        ? stepFan(now, e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1, r.steps)
        : undefined;
    if (next === undefined) return;
    e.preventDefault();
    if (next !== now || (r.on && r.percentage === undefined)) this._sendSpeed(next);
  };

  // ---- Render ---------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    if (!this._entity) return renderMissingEntity(cfg.entity);

    const view = this._view();
    const { r, on } = view;
    this._rate = rotorRate(on ? view.speed : 0, r.reverse);

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(stateRadius(cfg, on, DEFAULT_FAN_RADIUS), cfg.corners);
    const surface = stateFill(this, cfg, on, this._accent) || (cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "");
    const cssVars = this._colors(on, textColorCss, secondaryTextColorCss);
    const animate = shouldAnimate(cfg.animation);
    const name = cfg.name ?? this._entity.attributes?.friendly_name ?? cfg.entity;
    const preset = on && r.preset && r.presets.includes(r.preset) ? r.preset : undefined;
    const status = r.unavailable
      ? this._t("unavailable")
      : !on
        ? this._t("fan_off")
        : preset
          ? (this._presets(r).find((p) => p.preset === preset)?.name ?? this._presetName(preset))
          : this._t("fan_running");
    const air = this._air;
    const airText = air && !r.unavailable ? this._t(`fan_air_${air}` as TranslationKey) : undefined;

    const size = this._compact.size;
    if (size) return this._renderCompact(size, { view, name, status, cssVars, radius, surface, animate });

    const folded = this._fold.folded;
    const speed = folded && on && r.canSpeed && !view.unknown ? view.value : undefined;
    // Without speeds the rail is the switch, and a second one beside it is one too many.
    const power = r.canSpeed || folded;
    const label = this._t("common_power_toggle");
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${on ? "on" : ""} ${r.unavailable ? "unavailable" : ""} ${animate ? "" : "no-animations"} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
        >
          ${renderCardHeader({
            icon: this._icon,
            name,
            subtitle: foldLine(status, speed, airText),
            onClick: this._compact.opened ? this._compact.close : () => openEntityDetail(this, cfg.entity),
            mark: folded ? foldMark(this, on ? "running" : "off", this._accent) : undefined,
            right: this._fold.right(
              power
                ? html`<button
                    class="power"
                    aria-label=${label}
                    aria-pressed=${on ? "true" : "false"}
                    ?disabled=${r.unavailable}
                    @click=${(e: Event) => {
                      e.stopPropagation();
                      this._toggle();
                    }}
                    @keydown=${(e: Event) => e.stopPropagation()}
                  >
                    <ha-icon icon="mdi:power"></ha-icon>
                  </button>`
                : undefined,
              name,
            ),
          })}
          ${folded
            ? nothing
            : html`${this._renderRail(view, name)} ${this._renderPresets(r)} ${this._renderToggles(r, on)} ${this._renderChips(air)}`}
        </div>
      </ha-card>
    `;
  }

  private _colors(on: boolean, text: string, secondary: string): string {
    const accent = this._accent;
    const fill = fillColor(this, accent);
    const quietBg = tintOn(this, TEXT, undefined, TINT.subtle);
    const quiet = foregroundOn(secondary, quietBg, 4.5, this);
    const track = tintOn(this, TEXT, undefined, FAN_TRACK_TINT);
    const strongInk = tintInk(this, accent, undefined, TINT.strong);
    return buildCssVars({
      "m3p-text": text,
      "m3p-secondary-text": secondary,
      "m3p-icon-bg": on ? tintOn(this, accent, undefined, TINT.container) : quietBg,
      "m3p-icon-color": on ? tintInk(this, accent, undefined, TINT.container, 3) : quiet,
      "m3v-fill": fill,
      "m3v-fill-ink": inkOn(fill, this),
      "m3v-strong": tintOn(this, accent, undefined, TINT.strong),
      "m3v-strong-ink": strongInk,
      "m3v-tone": quietBg,
      "m3v-quiet": quiet,
      "m3v-track": track,
      "m3v-dot": foregroundOn("#888780", track, 3, this),
      "rotor-fill": on ? fill : tintOn(this, TEXT, undefined, TINT.strong),
      "rotor-ink": on ? inkOn(fill, this) : foregroundOn(secondary, tintOn(this, TEXT, undefined, TINT.strong), 3, this),
    });
  }

  private _renderRotor(speed: number, glyph = "mdi:fan"): TemplateResult {
    return html`<div class="rotor" aria-hidden="true">
      <div class="rotor-spin"><i style=${`clip-path: ${rotorShape(speed)};`}></i><ha-icon icon=${glyph}></ha-icon></div>
    </div>`;
  }

  private _renderRail(view: View, name: string): TemplateResult {
    const { r, on, unknown, position, value } = view;
    const coarse = r.canSpeed && r.steps <= FAN_COARSE_STEPS;
    const left = unknown || position >= 0.5;
    const following = this._drag?.moved === true && !coarse;
    const dots = coarse && !unknown ? Array.from({ length: r.steps + 1 }, (_, i) => i / r.steps) : [];
    return html`<div
      class="rail swiper ${unknown ? "unknown" : ""} ${following ? "following" : ""}"
      style=${`--p: ${position};`}
      role=${r.canSpeed ? "slider" : "switch"}
      tabindex=${r.unavailable ? -1 : 0}
      aria-label=${r.canSpeed ? `${name}, ${this._t("fan_speed")}` : name}
      aria-valuemin=${r.canSpeed ? 0 : nothing}
      aria-valuemax=${r.canSpeed ? 100 : nothing}
      aria-valuenow=${r.canSpeed ? Math.round(position * 100) : nothing}
      aria-valuetext=${r.canSpeed ? value : nothing}
      aria-checked=${r.canSpeed ? nothing : on ? "true" : "false"}
      aria-disabled=${r.unavailable ? "true" : "false"}
      @pointerdown=${this._pointer.down}
      @pointermove=${this._pointer.move}
      @pointerup=${this._pointer.up}
      @pointercancel=${this._pointer.cancel}
      @touchstart=${stopSwipe}
      @touchmove=${stopSwipe}
      @touchend=${stopSwipe}
      @mousedown=${stopSwipe}
      @mousemove=${stopSwipe}
      @mouseup=${stopSwipe}
      @keydown=${this._key}
    >
      <div class="fill"></div>
      <div class="rest"></div>
      ${dots.map((q) => {
        // None under the rotor, nor under the value.
        const hidden = Math.abs(q - position) * r.steps < 0.5 || (left ? q < 0.18 : q > 0.82);
        return html`<span class="dot ${q < position ? "in" : ""} ${hidden ? "hidden" : ""}" style=${`--q: ${q};`}></span>`;
      })}
      <span class="value left ${left ? "" : "hidden"}" aria-hidden="true">${value}</span>
      <span class="value right ${left ? "hidden" : ""}" aria-hidden="true">${value}</span>
      ${this._renderRotor(view.speed)}
    </div>`;
  }

  private _renderPresets(r: FanReading): TemplateResult | typeof nothing {
    const presets = this._presets(r);
    if (!presets.length) return nothing;
    const style = this._config?.preset_style ?? "auto";
    const menu =
      style === "dropdown" ||
      (style !== "pills" &&
        (presets.length > FAN_PRESET_PILLS_MAX || (this._narrow && presets.some((p) => p.name.length > FAN_PRESET_LONG_NAME))));
    if (menu) {
      const active = presets.find((p) => p.active);
      return html`<div class="buttons">
        <button
          class="toggle"
          aria-haspopup="menu"
          aria-expanded=${this._menuOpen ? "true" : "false"}
          ?disabled=${r.unavailable}
          @click=${(e: Event) => this._openPresets(e.currentTarget as HTMLElement, presets)}
        >
          <ha-icon icon=${active?.icon ?? "mdi:tune-variant"}></ha-icon>
          <span class="two"><small>${this._t("fan_preset")}</small><b>${active?.name ?? this._t("fan_preset_none")}</b></span>
          <ha-icon icon="mdi:menu-down"></ha-icon>
        </button>
      </div>`;
    }
    return html`<div class="buttons presets" role="group" aria-label=${this._t("fan_preset")}>
      ${presets.map(
        (p) => html`<button
          class="preset ${p.active ? "active" : ""}"
          aria-pressed=${p.active ? "true" : "false"}
          ?disabled=${r.unavailable}
          @click=${() => this._selectPreset(p.preset)}
        >
          <ha-icon icon=${p.icon}></ha-icon><span>${p.name}</span>
        </button>`,
      )}
    </div>`;
  }

  private _openPresets(anchor: HTMLElement, presets: Preset[]): void {
    this._menuOpen = true;
    openDropdownMenu({
      anchor,
      label: this._t("fan_preset"),
      items: presets.map((p) => ({ value: p.preset, label: p.name, icon: p.icon, selected: p.active })),
      onSelect: (preset) => this._selectPreset(preset),
      onClose: () => {
        this._menuOpen = false;
      },
    });
  }

  private _renderToggles(r: FanReading, on: boolean): TemplateResult | typeof nothing {
    const oscillate = r.canOscillate && this._config?.show_oscillate !== false;
    const direction = r.canDirection && this._config?.show_direction !== false;
    if (!oscillate && !direction) return nothing;
    return html`<div class="buttons">
      ${oscillate
        ? html`<button
            class="toggle ${r.oscillating && on ? "active" : ""}"
            aria-pressed=${r.oscillating ? "true" : "false"}
            ?disabled=${r.unavailable}
            @click=${() => this._call("oscillate", { oscillating: !r.oscillating }, { oscillating: !r.oscillating })}
          >
            <ha-icon icon="mdi:arrow-oscillating"></ha-icon>
            <span class="two"><small>${this._t("fan_oscillate")}</small><b>${this._t(r.oscillating ? "fan_on" : "fan_off")}</b></span>
          </button>`
        : nothing}
      ${direction
        ? html`<button
            class="toggle"
            ?disabled=${r.unavailable}
            @click=${() => this._call("set_direction", { direction: r.reverse ? "forward" : "reverse" }, { reverse: !r.reverse })}
          >
            <ha-icon class="direction ${r.reverse ? "reverse" : ""}" icon="mdi:rotate-right"></ha-icon>
            <span class="two"><small>${this._t("fan_direction")}</small><b>${this._t(r.reverse ? "fan_reverse" : "fan_forward")}</b></span>
          </button>`
        : nothing}
    </div>`;
  }

  private _renderChips(air: AirLevel | undefined): TemplateResult | typeof nothing {
    const cfg = this._config!;
    const chip = (entity: string | undefined, icon: string, label: string, color?: string, warn = false): TemplateResult | typeof nothing => {
      const st = this.hass?.states[entity ?? ""];
      if (!st || st.state === "unavailable" || st.state === "unknown") return nothing;
      const n = this._number(entity);
      const unit = (st.attributes?.unit_of_measurement as string | undefined) ?? "";
      const value =
        n === undefined
          ? (this.hass?.formatEntityState?.(st) ?? st.state)
          : `${formatNumber(this._language, n, { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ""}`;
      const vars = color
        ? buildCssVars({
            "m3v-chip-line": color,
            "m3v-chip-ink": warn ? tintInk(this, color, undefined, TINT.container) : foregroundColor(this, color),
            "m3v-chip-bg": warn ? tintOn(this, color, undefined, TINT.container) : undefined,
          })
        : nothing;
      return html`<button class="chip ${warn ? "warn" : ""}" style=${vars} @click=${() => openEntityDetail(this, entity)}>
        <ha-icon icon=${icon}></ha-icon><span>${label ? `${label} ` : ""}${value}</span>
      </button>`;
    };
    const left = this._number(cfg.filter_entity);
    const low = left !== undefined && left <= (cfg.filter_warn ?? FAN_FILTER_WARN);
    const chips = [
      chip(cfg.pm25_entity, "mdi:blur", this._t("fan_pm25"), air && AIR_COLOR[air]),
      chip(cfg.filter_entity, "mdi:air-filter", this._t("fan_filter"), low ? PALETTE.solar : undefined, low),
      chip(cfg.temperature_entity, "mdi:thermometer", ""),
    ].filter((c) => c !== nothing);
    return chips.length ? html`<div class="chips">${chips}</div>` : nothing;
  }

  /** `size`: the rotor in place of the icon, the speed large, a tap opens the card. */
  private _renderCompact(
    size: Exclude<CardSize, "full">,
    c: { view: View; name: string; status: string; cssVars: string; radius: string; surface: string; animate: boolean },
  ): TemplateResult {
    const { view } = c;
    const { r, on } = view;
    const cfg = this._config!;
    const figure = /^\d+ %$/.exec(view.value);
    const speed = on && r.canSpeed && !view.unknown ? view.value : undefined;
    const sub = size === "row" ? foldLine(c.status, speed) : c.name;
    return renderCompactCard({
      size,
      icon: this._icon,
      figure: this._renderRotor(on ? view.speed : 0),
      name: c.name,
      sub,
      big: figure ? { value: view.value.slice(0, -2), unit: "%" } : { value: r.unavailable ? c.status : view.value },
      short: r.unavailable ? c.status : view.value,
      trailing: compactButton({
        icon: "mdi:power",
        label: this._t("common_power_toggle"),
        on,
        disabled: r.unavailable,
        onTap: this._toggle,
      }),
      onTap: this._compact.open,
      expands: true,
      hostClass: r.unavailable ? "off" : "",
      cssVars:
        `${c.cssVars} --m3c-icon-bg: var(--m3p-icon-bg); --m3c-icon-ink: var(--m3p-icon-color); ` +
        `--m3c-value: ${on ? foregroundColor(this, this._accent) : "var(--m3v-quiet)"}; --m3c-text: var(--m3p-text); ` +
        `${cfg.secondary_text_color ? "--m3c-secondary: var(--m3p-secondary-text); " : ""}` +
        `--m3c-btn-bg: var(${on ? "--m3v-strong" : "--m3v-tone"}); --m3c-btn-ink: var(${on ? "--m3v-strong-ink" : "--m3v-quiet"});`,
      radius: c.radius,
      surface: c.surface,
      glass: cfg.glass_background,
      animate: c.animate,
    });
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    foldedRowStyles,
    rotorStyles,
    css`
      :host {
        display: block;
        height: 100%;
        -webkit-tap-highlight-color: transparent;
      }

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
        color: inherit;
        cursor: pointer;
      }

      button:disabled {
        cursor: default;
      }

      button:focus-visible,
      .rail:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      .unavailable .power,
      .unavailable .rail,
      .unavailable .buttons {
        opacity: ${UNAVAILABLE_OPACITY};
        pointer-events: none;
      }

      .power {
        position: relative;
        flex: none;
        width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 16px;
        background: var(--m3v-tone);
        color: var(--m3v-quiet);
        --mdc-icon-size: 20px;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .power::after {
        content: "";
        position: absolute;
        inset: -2px;
      }
      .on .power {
        border-radius: 50%;
        background: var(--m3v-strong);
        color: var(--m3v-strong-ink);
      }

      /* ---- the rail ---- */
      .rail {
        --rotor: ${FAN_ROTOR}px;
        --x: calc(${HALF}px + var(--p) * (100% - ${FAN_ROTOR}px));
        --edge: ${HALF + FAN_RAIL_GAP}px;
        position: relative;
        height: ${FAN_ROTOR}px;
        border-radius: ${HALF}px;
        cursor: pointer;
        touch-action: ${unsafeCSS(SLIDER_TOUCH_ACTION)};
        user-select: none;
        -webkit-user-select: none;
      }
      .fill,
      .rest {
        position: absolute;
        top: ${(FAN_ROTOR - FAN_RAIL_HEIGHT) / 2}px;
        height: ${FAN_RAIL_HEIGHT}px;
        transition:
          ${unsafeCSS(springTransition(["left", "right"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .fill {
        left: 0;
        right: calc(100% - var(--x) + var(--edge));
        border-radius: ${FAN_RAIL_HEIGHT / 2}px 8px 8px ${FAN_RAIL_HEIGHT / 2}px;
        background: var(--m3v-strong);
      }
      .rest {
        left: calc(var(--x) + var(--edge));
        right: 0;
        border-radius: 8px ${FAN_RAIL_HEIGHT / 2}px ${FAN_RAIL_HEIGHT / 2}px 8px;
        background: var(--m3v-track);
      }
      /* The device picks the speed itself: one bar without a cut, so the
         rotor in its middle does not read as half speed. */
      .unknown .fill {
        right: 0;
        border-radius: ${FAN_RAIL_HEIGHT / 2}px;
      }
      .unknown .rest {
        visibility: hidden;
      }
      .rail .rotor {
        position: absolute;
        top: 0;
        left: calc(var(--x) - ${HALF}px);
        transition: ${unsafeCSS(springTransition(["left"], "fast-spatial"))};
      }
      .following .fill,
      .following .rest,
      .following .rotor {
        transition: none;
      }

      .value {
        position: absolute;
        top: ${(FAN_ROTOR - FAN_RAIL_HEIGHT) / 2}px;
        line-height: ${FAN_RAIL_HEIGHT}px;
        max-width: calc(50% - 64px);
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: calc(18px * var(--m3-font-scale, 1));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        pointer-events: none;
        transition: ${unsafeCSS(springTransition(["opacity"], "default-effects"))};
      }
      .value.left {
        left: 20px;
        color: var(--m3v-strong-ink);
      }
      .value.right {
        right: 20px;
        color: var(--m3p-text);
      }

      .dot {
        position: absolute;
        top: ${HALF - 2}px;
        left: calc(${HALF - 2}px + var(--q) * (100% - ${FAN_ROTOR}px));
        width: 4px;
        height: 4px;
        border-radius: 2px;
        background: var(--m3v-dot);
        transition: ${unsafeCSS(springTransition(["opacity"], "default-effects"))};
      }
      .dot.in {
        background: var(--m3v-strong-ink);
      }
      .hidden {
        opacity: 0;
      }

      /* ---- presets, oscillation, direction ---- */
      .buttons {
        display: flex;
        gap: ${FAN_ROW_GAP}px;
      }
      .buttons button {
        flex: 1;
        min-width: 0;
        background: var(--m3v-tone);
        color: var(--m3p-text);
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .preset {
        height: ${FAN_PRESET_HEIGHT}px;
        border-radius: ${FAN_PRESET_HEIGHT / 2}px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        --mdc-icon-size: 18px;
      }
      .preset span {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: max(11px, calc(11px * (1 + var(--m3-font-scale, 1)) / 2));
        line-height: 1.25;
        font-weight: 600;
        letter-spacing: -0.02em;
      }
      .buttons .preset.active {
        border-radius: ${FAN_PRESET_RADIUS_ACTIVE}px;
        background: var(--m3v-fill);
        color: var(--m3v-fill-ink);
      }
      .buttons .toggle {
        height: ${FAN_TOGGLE_HEIGHT}px;
        padding: 0 16px;
        border-radius: ${FAN_TOGGLE_HEIGHT / 2}px;
        display: flex;
        align-items: center;
        gap: 12px;
        text-align: start;
        --mdc-icon-size: 20px;
      }
      .buttons .toggle.active {
        border-radius: ${FAN_TOGGLE_RADIUS_ACTIVE}px;
        background: var(--m3v-strong);
        color: var(--m3v-strong-ink);
      }
      .toggle ha-icon,
      .preset ha-icon,
      .power ha-icon,
      .chip ha-icon {
        display: flex;
        flex: none;
      }
      .two {
        flex: 1;
        min-width: 0;
        display: grid;
        line-height: 1.25;
      }
      .two small {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3v-quiet);
      }
      .toggle.active small {
        color: inherit;
      }
      .two b {
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
      }
      .two small,
      .two b {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .direction {
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .direction.reverse {
        transform: scaleX(-1);
      }

      /* ---- chips ---- */
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: ${FAN_ROW_GAP}px;
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: ${FAN_CHIP_HEIGHT}px;
        box-sizing: border-box;
        padding: 0 11px;
        border: 1px solid color-mix(in srgb, var(--m3v-chip-line, var(--primary-text-color)) 40%, transparent);
        border-radius: ${FAN_CHIP_HEIGHT / 2}px;
        background: var(--m3v-chip-bg, none);
        color: var(--m3v-chip-ink, var(--m3v-quiet));
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 16px;
      }
      .chip.warn {
        border-color: transparent;
      }
    `,
    compactCardStyles,
    css`
      .compact {
        --rotor: ${FAN_ROTOR_SMALL}px;
      }
      .compact.pill {
        --rotor: 36px;
      }
      ha-card.off .card-inner.compact {
        opacity: ${UNAVAILABLE_OPACITY};
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-fan-card": M3FanCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-fan-card",
  name: "M3 Fan Card",
  description:
    "A fan or an air purifier: the turning rotor is the slider's handle, with presets, oscillation, direction, fine dust and filter — only what the device can do.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
