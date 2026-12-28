import { TipInside } from "./shared/chart-fit";
import { TINT } from "./shared/tokens";
import { ExpandSheet, opensInSheet } from "./shared/expand-sheet";
import { LitElement, html, svg, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { uses12Hour } from "./shared/ha-time";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  DynamicTariffView,
  HaActionConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3DynamicTariffCardConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_DYNAMIC_TARIFF_BASE,
  DEFAULT_DYNAMIC_TARIFF_ICON,
  DEFAULT_DYNAMIC_TARIFF_RADIUS,
  DEFAULT_DYNAMIC_TARIFF_WINDOW,
  DYNAMIC_TARIFF_CHART_HEIGHT_PX,
  DYNAMIC_TARIFF_COLORS,
  DYNAMIC_TARIFF_SERVICE_REFRESH_MS,
  DYNAMIC_TARIFF_STRIP_SLOTS,
  DYNAMIC_TARIFF_TICK_MS,
  DYNAMIC_TARIFF_TILE_MIN_HEIGHT_PX,
  resolveCornerRadius,
  COMPACT_ROW_MIN_HEIGHT_PX,
  COMPACT_PILL_MIN_HEIGHT_PX,
} from "./const";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintOn } from "./shared/color-config";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { isReducedMotion, shouldAnimate } from "./shared/animation";
import { snapshotCard, playExpandMorph, type MorphSnapshot } from "./shared/expand-morph";
import { fontScaleOf } from "./shared/font-scale";
import { localize, type TranslationKey, localizeCount } from "./localize";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { navigateTo, runHaAction } from "./shared/actions";
import { activateOnKey } from "./shared/a11y";
import { formatNumber } from "./shared/formatting";
import { stopSwipe } from "./shared/swipe";
import { shapePath, fittedRadius, type ShapeName } from "./shared/shapes";
import {
  averagePrice,
  bestWindow,
  defaultDecimals,
  displayUnit,
  isSubHourly,
  levelOf,
  levelRunEnd,
  slotAt,
  slotsFromAttributes,
  mergeSlots,
  slotsFromResponse,
  toHourly,
  viewSlots,
  type LevelRule,
  type PriceLevel,
  type PriceSlot,
  type PriceWindow,
} from "./shared/dynamic-prices";

console.info(
  `%c M3-DYNAMIC-TARIFF-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #5dcaa5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #5dcaa5; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const DASH = "–";

/** Each level reads by shape, icon and word as well as colour. */
const LEVEL_SHAPE: Record<PriceLevel, ShapeName> = { cheap: "cookie", average: "squircle", expensive: "flower", negative: "scallop" };
const LEVEL_ICON: Record<PriceLevel, string> = {
  cheap: "mdi:arrow-down",
  average: "mdi:minus",
  expensive: "mdi:arrow-up",
  negative: "mdi:arrow-collapse-down",
};
const LEVEL_WORD: Record<PriceLevel, TranslationKey> = {
  cheap: "dt_level_cheap",
  average: "dt_level_average",
  expensive: "dt_level_expensive",
  negative: "dt_level_negative",
};
const LEVEL_NOW: Record<PriceLevel, TranslationKey> = {
  cheap: "dt_now_cheap",
  average: "dt_now_average",
  expensive: "dt_now_expensive",
  negative: "dt_now_negative",
};

/** What one view shows, worked out once per render. */
interface ViewModel {
  slots: PriceSlot[];
  levels: PriceLevel[];
  average?: number;
  now: number;
  cheapest?: PriceWindow;
  peak?: PriceWindow;
  lo: number;
  hi: number;
}

/**
 * Dynamic electricity prices (#170): the day's prices from Tibber, Nord Pool,
 * EPEX Spot, aWATTar and the like as a bar chart, the current price and its
 * level, the cheapest window ahead. A sibling of the tariff card.
 */
/** Whether a sensor's unit says its state is a price (a currency, per kWh), not a count. */
function statesAPrice(unit: unknown): boolean {
  return typeof unit === "string" && /\/|kwh|mwh|€|\$|£|¢|ct|eur|usd|gbp|chf|sek|nok|dkk|pln|czk|huf/i.test(unit);
}

@customElement("m3-dynamic-tariff-card")
export class M3DynamicTariffCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3DynamicTariffCardConfig;
  @state() private _view: DynamicTariffView = "today";
  protected readonly _tipInside = new TipInside(this, ".now-tag");
  /** The bar picked by a tap or a drag across the chart. */
  @state() private _sel?: number;
  @state() private _now = Date.now();
  @state() private _serviceSlots?: PriceSlot[];
  /** A compact layout opened into the full card (`expand_on_tap`). */
  @state() private _showFull = false;
  /** `expand_mode: sheet`: the full card in the bottom sheet instead (#179). */
  private readonly _expandSheet = new ExpandSheet(this, () => this._config);
  private _timer?: number;
  private _serviceTimer?: number;
  private _serviceKey?: string;
  private _dragging = false;

  public setConfig(config: M3DynamicTariffCardConfig): void {
    if (!config || (!config.entity && !config.service)) {
      return this.askFor("sensor");
    }
    if (config.default_view !== this._config?.default_view) this._view = config.default_view ?? "today";
    this._config = config;
    this._sel = undefined;
    this._serviceKey = undefined;
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-dynamic-tariff-card-editor"));
    return document.createElement("m3-dynamic-tariff-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3DynamicTariffCardConfig {
    const guess = hass
      ? Object.values(hass.states).find((s) => s.entity_id.startsWith("sensor.") && /\/kwh$/i.test(String(s.attributes.unit_of_measurement ?? "")) && (Array.isArray(s.attributes.today) || Array.isArray(s.attributes.raw_today)))
      : undefined;
    return { type: "custom:m3-dynamic-tariff-card", entity: guess?.entity_id ?? "", glass_background: true };
  }

  private get _layout(): "full" | "row" | "tile" | "pill" {
    const l = this._config?.layout;
    return l === "row" || l === "tile" || l === "pill" ? l : "full";
  }

  public getCardSize(): number {
    const l = this._layout;
    return l === "full" || this._showFull ? 6 : l === "tile" ? 3 : 1;
  }

  public getGridOptions(): LovelaceGridOptions {
    // The same whether folded or open, and always as tall as the content:
    // Home Assistant picks up a change of these only later, and a card that
    // opens into a fixed row count first stays that tall, then jumps.
    const l = this._layout;
    if (l === "tile") return { columns: 6, rows: "auto", min_columns: 4 };
    if (l === "pill") return { columns: 6, rows: "auto", min_columns: 3 };
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._timer = window.setInterval(() => (this._now = Date.now()), DYNAMIC_TARIFF_TICK_MS);
    this._serviceTimer = window.setInterval(() => {
      this._serviceKey = undefined;
      this._maybeFetch();
    }, DYNAMIC_TARIFF_SERVICE_REFRESH_MS);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._timer) window.clearInterval(this._timer);
    if (this._serviceTimer) window.clearInterval(this._serviceTimer);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (!changed.has("hass") || changed.size > 1) return true;
    const prev = changed.get("hass") as HomeAssistant | undefined;
    const hass = this.hass;
    if (!prev || !hass) return true;
    if (prev.locale !== hass.locale || prev.themes !== hass.themes || prev.language !== hass.language) return true;
    const id = this._config?.entity;
    return !!id && prev.states[id] !== hass.states[id];
  }

  private _morph?: MorphSnapshot;
  /** The chart the bars last grew in, so they grow once per appearance, not per update. */
  private _grownChart?: Element;

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated && changed.has("_showFull")) this._morph = snapshotCard(this.renderRoot);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._maybeFetch();
    const motion = shouldAnimate(this._config?.animation);
    if (this._morph) {
      void playExpandMorph(this.renderRoot, this._morph, motion);
      this._morph = undefined;
    }
    this._growBars(motion);
  }

  /** When a chart appears — on load, or as the card opens — its bars rise from the baseline, left to right. */
  private _growBars(motion: boolean): void {
    const chart = this.renderRoot.querySelector(".chart");
    if (!chart || chart === this._grownChart) return;
    const bars = Array.from(chart.querySelectorAll<HTMLElement>(".bar"));
    if (!bars.length) return;
    this._grownChart = chart;
    if (!motion) return;
    const step = Math.min(18, 360 / bars.length);
    bars.forEach((bar, i) => {
      if (typeof bar.animate !== "function") return;
      bar.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
        duration: 520,
        delay: 80 + i * step,
        easing: "cubic-bezier(0.05, 0.7, 0.1, 1)",
        fill: "backwards",
      });
    });
  }

  // ---- data ------------------------------------------------------------------

  /** With `service`, the prices come from its response, asked on load and every half hour. */
  private _maybeFetch(): void {
    const cfg = this._config;
    if (!this.hass || !cfg?.service) return;
    const key = JSON.stringify([cfg.service, cfg.service_data, cfg.entity]);
    if (key === this._serviceKey) return;
    this._serviceKey = key;
    void this._fetchService(cfg);
  }

  private async _fetchService(cfg: M3DynamicTariffCardConfig): Promise<void> {
    const [domain, service] = (cfg.service ?? "").split(".", 2);
    if (!domain || !service || !this.hass) return;
    try {
      const res = await this.hass.callWS<{ response?: unknown }>({
        type: "call_service",
        domain,
        service,
        service_data: cfg.service_data ?? {},
        return_response: true,
      });
      this._serviceSlots = slotsFromResponse(res?.response, Date.now(), { priceKey: cfg.price_key, startKey: cfg.start_key });
    } catch (e) {
      console.warn("m3-dynamic-tariff-card: price service failed", e);
      if (!this._serviceSlots) this._serviceSlots = [];
    }
  }

  /** Every slot known, from the sensor's attributes and the service. */
  private _slots(): PriceSlot[] {
    const cfg = this._config!;
    const st = cfg.entity ? this.hass?.states[cfg.entity] : undefined;
    const keys = {
      todayAttribute: cfg.today_attribute,
      tomorrowAttribute: cfg.tomorrow_attribute,
      priceKey: cfg.price_key,
      startKey: cfg.start_key,
    };
    const fromAttrs = slotsFromAttributes(st?.attributes, this._now, keys);
    // Some integrations keep tomorrow on a sensor of its own (#191). Its list
    // carries its own dates, so it merges by start time like any other.
    const tomorrowSt = cfg.tomorrow_entity ? this.hass?.states[cfg.tomorrow_entity] : undefined;
    const fromTomorrow = tomorrowSt ? slotsFromAttributes(tomorrowSt.attributes, this._now, keys) : [];
    const listed = fromTomorrow.length ? mergeSlots(fromAttrs, fromTomorrow) : fromAttrs;
    return this._serviceSlots?.length ? mergeSlots(listed, this._serviceSlots) : listed;
  }

  private _unit(): { factor: number; unit: string } {
    const cfg = this._config!;
    const st = cfg.entity ? this.hass?.states[cfg.entity] : undefined;
    return displayUnit(st?.attributes.unit_of_measurement as string | undefined, { factor: cfg.price_factor, unit: cfg.unit }, this._slots());
  }

  private _rule(factor: number): LevelRule {
    const cfg = this._config!;
    // Fixed thresholds are given in the shown unit; the slots are raw.
    return cfg.levels === "fixed"
      ? {
          mode: "fixed",
          cheapBelow: cfg.cheap_below !== undefined ? cfg.cheap_below / factor : undefined,
          expensiveAbove: cfg.expensive_above !== undefined ? cfg.expensive_above / factor : undefined,
        }
      : { mode: "relative", percent: cfg.level_percent };
  }

  private _model(all: PriceSlot[], view: DynamicTariffView, factor: number): ViewModel {
    const cfg = this._config!;
    const raw = viewSlots(all, view, this._now);
    // A day of quarter hours reads as 24 bars; the rolling view keeps them all.
    const slots = view !== "next_24h" && isSubHourly(raw) ? toHourly(raw) : raw;
    const average = averagePrice(slots);
    const rule = this._rule(factor);
    const levels = slots.map((s) => levelOf(s.price, average, rule));
    const hours = cfg.cheapest_window ?? DEFAULT_DYNAMIC_TARIFF_WINDOW;
    const from = view === "tomorrow" ? 0 : this._now;
    const cheapest = bestWindow(slots, hours, from, "cheapest");
    const peak = cfg.show_peak === false ? undefined : bestWindow(slots, hours, from, "dearest");
    const prices = slots.map((s) => s.price);
    const lo = Math.min(0, ...prices);
    const hi = Math.max(0, ...prices);
    return { slots, levels, average, now: slotAt(slots, this._now), cheapest, peak, lo, hi: hi === lo ? lo + 1 : hi };
  }

  // ---- formatting --------------------------------------------------------------

  private _num(raw: number | undefined, factor: number, decimals: number): string {
    if (raw === undefined || !Number.isFinite(raw)) return DASH;
    return formatNumber(this._language, raw * factor, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  private _clock(t: number): string {
    // The profile's 12/24 h choice, not the language's: "en" alone read 09:00 PM.
    return new Intl.DateTimeFormat(this._language, { hour: "2-digit", minute: "2-digit", hour12: uses12Hour(this.hass) }).format(new Date(t));
  }

  private _span(start: number, end: number): string {
    return `${this._clock(start)} – ${this._clock(end)}`;
  }

  private _levelColors(): Record<PriceLevel, string> {
    const cfg = this._config!;
    const own = (v: string | undefined, d: string) => (v ? resolveThemeColor(v) : d);
    return {
      cheap: own(cfg.cheap_color, DYNAMIC_TARIFF_COLORS.cheap),
      average: own(cfg.average_color, DYNAMIC_TARIFF_COLORS.average),
      expensive: own(cfg.expensive_color, DYNAMIC_TARIFF_COLORS.expensive),
      negative: own(cfg.negative_color, DYNAMIC_TARIFF_COLORS.negative),
    };
  }

  private _run(action: HaActionConfig | undefined): void {
    const entity = this._config?.entity;
    if (!this.hass || (!action && !entity)) return;
    runHaAction(this.hass, action, {
      entityId: entity,
      fireMoreInfo: (id) => openEntityDetail(this, id ?? entity),
      navigate: (path) => navigateTo(this, path),
      source: this,
    });
  }

  /** The level's badge: its shape with its arrow on top, solid, with dark or white ink. */
  private _badge(level: PriceLevel, size: number, colors: Record<PriceLevel, string>): TemplateResult {
    const fill = fillColor(this, colors[level]);
    const shape = LEVEL_SHAPE[level];
    const r = fittedRadius(size, shape, 1);
    return html`<span class="badge" style=${`width: ${size}px; height: ${size}px; color: ${inkOn(fill)};`}>
      ${shape === "squircle"
        ? html`<span class="badge-sq" style=${`background: ${fill}; border-radius: ${Math.round(size * 0.32)}px;`}></span>`
        : html`<svg viewBox=${`0 0 ${size} ${size}`} aria-hidden="true">${svg`<path d=${shapePath(shape, size / 2, size / 2, r)} fill=${fill}></path>`}</svg>`}
      <ha-icon icon=${LEVEL_ICON[level]} style=${`--mdc-icon-size: ${Math.round(size * 0.5)}px;`}></ha-icon>
    </span>`;
  }

  // ---- chart -------------------------------------------------------------------

  private _pick(e: PointerEvent, count: number): void {
    const el = e.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !count) return;
    const i = Math.max(0, Math.min(count - 1, Math.floor(((e.clientX - rect.left) / rect.width) * count)));
    this._sel = i;
  }

  private _axisLabels(m: ViewModel, view: DynamicTariffView): TemplateResult[] {
    const n = m.slots.length;
    if (!n) return [];
    const out: TemplateResult[] = [];
    const fmtH = { format: (d: Date) => String(d.getHours()).padStart(2, "0") };
    const fmtDay = new Intl.DateTimeFormat(this._language, { weekday: "short" });
    let lastHour = -1;
    m.slots.forEach((s, i) => {
      const d = new Date(s.start);
      if (d.getMinutes() !== 0 || d.getHours() === lastHour) return;
      lastHour = d.getHours();
      const h = d.getHours();
      const edge = i === 0 || i === n - 1;
      const every = view === "next_24h" ? h % 5 === 0 || h === 0 : h % 6 === 0;
      if (!every && !(view !== "next_24h" && h === 23)) return;
      if (view === "next_24h" && edge && h % 5 !== 0 && h !== 0) return;
      const midnight = view === "next_24h" && h === 0;
      out.push(html`<span class="ax ${midnight ? "day" : ""}" style=${`left: ${((i + 0.5) / n) * 100}%;`}>${midnight ? `${fmtDay.format(d)} ${fmtH.format(d)}` : fmtH.format(d)}</span>`);
    });
    return out;
  }

  private _renderChart(m: ViewModel, view: DynamicTariffView, factor: number, decimals: number, colors: Record<PriceLevel, string>): TemplateResult {
    const cfg = this._config!;
    const n = m.slots.length;
    const range = m.hi - m.lo;
    const base = (-m.lo / range) * 100;
    const pct = (v: number) => (Math.abs(v) / range) * 100;
    const dense = n > 30;
    // Where the "now" tag stands, if it does: the labels that share the top of
    // the chart make way for it rather than run into it.
    const nowShown = view !== "tomorrow" && m.now >= 0 && m.now < n && (this._sel === undefined || this._sel >= n);
    // Larger text reaches into the bars beside its own.
    const reach = fontScaleOf(this) > 1.1 ? 2 : 0;
    const nowIn = (w: PriceWindow) => nowShown && m.now >= w.index - reach && m.now < w.index + w.count + reach;
    const band = (w: PriceWindow | undefined, cls: string, label: string) =>
      w
        ? html`<div class="band ${cls}" style=${`left: ${(w.index / n) * 100}%; width: ${(w.count / n) * 100}%;`}>
            <span class="band-label ${nowIn(w) ? "hidden" : ""}">${cls === "cheap" ? html`<ha-icon icon="mdi:piggy-bank-outline"></ha-icon>` : nothing}${label}</span>
          </div>`
        : nothing;
    const hours = cfg.cheapest_window ?? DEFAULT_DYNAMIC_TARIFF_WINDOW;
    const sel = this._sel !== undefined && this._sel < n ? this._sel : undefined;
    const showAvg = cfg.show_average !== false && m.average !== undefined;
    return html`
      <div class="chart-wrap">
        <div
          class="chart swiper ${dense ? "dense" : ""} ${sel !== undefined ? "scrubbing" : ""}"
          style=${`height: ${DYNAMIC_TARIFF_CHART_HEIGHT_PX}px;`}
          role="img"
          aria-label=${`${this._t(view === "tomorrow" ? "dt_tomorrow" : view === "next_24h" ? "dt_next_24h" : "dt_today")}: ${m.slots
            .map((s, i) => `${this._clock(s.start)} ${this._num(s.price, factor, decimals)} ${this._t(LEVEL_WORD[m.levels[i]])}`)
            .join(", ")}`}
          @pointerdown=${(e: PointerEvent) => {
            stopSwipe(e);
            this._dragging = true;
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            const before = this._sel;
            this._pick(e, n);
            if (before === this._sel && e.pointerType !== "mouse") this._sel = undefined;
          }}
          @pointermove=${(e: PointerEvent) => this._dragging && this._pick(e, n)}
          @pointerup=${() => (this._dragging = false)}
          @pointercancel=${() => (this._dragging = false)}
          @touchstart=${stopSwipe}
          @touchmove=${stopSwipe}
          @mousedown=${stopSwipe}
        >
          ${hours > 0 ? band(m.cheapest, "cheap", localizeCount("unit_hours", hours, this._language)) : nothing}
          ${band(m.peak, "peak", this._t("dt_peak"))}
          ${m.lo < 0 ? html`<div class="zero" style=${`bottom: ${base}%;`}></div>` : nothing}
          ${showAvg
            ? html`<div class="avg ${nowShown && m.now >= n / 2 ? "start" : ""}" style=${`bottom: ${base + (m.average! / range) * 100}%;`}>
                <span>Ø ${this._num(m.average, factor, decimals)}</span>
              </div>`
            : nothing}
          ${m.slots.map((s, i) => {
            const level = m.levels[i];
            const past = view !== "tomorrow" && s.end <= this._now;
            const neg = s.price < 0;
            const h = Math.max(dense ? 1.5 : 3, pct(s.price));
            const pos = neg ? `bottom: ${base - h}%; height: ${h}%;` : `bottom: ${base}%; height: ${h}%;`;
            return html`<div class="col" style=${`left: ${(i / n) * 100}%; width: ${100 / n}%;`}>
              <div
                class="bar lv-${level} ${past ? "past" : ""} ${i === m.now && view !== "tomorrow" ? "now" : ""} ${sel === i ? "sel" : ""}"
                style=${`${pos} --bar: ${colors[level]}; transform-origin: ${neg ? "top" : "bottom"};`}
              ></div>
              ${i === m.now && view !== "tomorrow" && sel === undefined
                ? html`<span class="now-tag" style=${`bottom: calc(${neg ? base : base + h}% + 4px);`}>${this._t("dt_now_tag")}</span>`
                : nothing}
            </div>`;
          })}
          ${sel !== undefined ? this._renderTip(m, sel, factor, decimals, colors) : nothing}
        </div>
        <div class="axis">${this._axisLabels(m, view)}</div>
      </div>
    `;
  }

  private _renderTip(m: ViewModel, i: number, factor: number, decimals: number, colors: Record<PriceLevel, string>): TemplateResult {
    const s = m.slots[i];
    const level = m.levels[i];
    const n = m.slots.length;
    const diff = m.average ? Math.round(((s.price - m.average) / Math.abs(m.average)) * 100) : undefined;
    const prices = m.slots.map((x) => x.price);
    const extreme = s.price === Math.max(...prices) ? "dt_tip_dearest" : s.price === Math.min(...prices) ? "dt_tip_cheapest" : undefined;
    const { unit } = this._unit();
    const left = (i + 0.5) / n;
    return html`<div class="tip ${left > 0.5 ? "left" : ""}" style=${left > 0.5 ? `right: ${(1 - (i + 1) / n) * 100}%;` : `left: ${(i / n) * 100}%;`} role="status">
      <div class="tip-head">${this._span(s.start, s.end)}</div>
      <div class="tip-price">${this._num(s.price, factor, decimals)} ${unit}/kWh</div>
      <div class="tip-row"><ha-icon icon=${LEVEL_ICON[level]} style=${`color: ${colors[level]};`}></ha-icon>${this._t(LEVEL_WORD[level])}${diff !== undefined
        ? ` · ${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${Math.abs(diff)} % ${this._t("dt_vs_avg")}`
        : ""}</div>
      ${extreme ? html`<div class="tip-row"><ha-icon icon="mdi:trophy-outline"></ha-icon>${this._t(extreme)}</div>` : nothing}
    </div>`;
  }

  // ---- render ------------------------------------------------------------------

  protected render() {
    const cfg = this._config;
    const hass = this.hass;
    if (!cfg || !hass) return nothing;
    const all = this._slots();
    const { factor, unit } = this._unit();
    const decimals = cfg.decimals ?? defaultDecimals(all, factor);
    const colors = this._levelColors();
    const today = this._model(all, "today", factor);
    const hasTomorrow = viewSlots(all, "tomorrow", this._now).length > 0;
    const view: DynamicTariffView = this._view === "tomorrow" && !hasTomorrow ? "today" : this._view;
    const m = view === "today" ? today : this._model(all, view, factor);

    // The current price: the running slot where there is one, else the
    // sensor's state if it reads as a price. Not every price sensor's state is
    // the price — Frank Energie's counts the day's blocks, 96 (#191).
    const st = cfg.entity ? hass.states[cfg.entity] : undefined;
    const stateNum = st && statesAPrice(st.attributes.unit_of_measurement) ? parseFloat(st.state) : NaN;
    // From the slots as they come, not from the hourly bars: with quarter-hour
    // prices the hour's mean is not what a kWh costs now.
    const running = viewSlots(all, "today", this._now);
    const runningLevels = running.map((s) => levelOf(s.price, today.average, this._rule(factor)));
    const nowIdx = slotAt(running, this._now);
    const current = nowIdx >= 0 ? running[nowIdx].price : Number.isFinite(stateNum) ? stateNum : undefined;
    const level: PriceLevel | undefined = current !== undefined ? levelOf(current, today.average, this._rule(factor)) : undefined;

    const base = cfg.accent_color ? resolveThemeColor(cfg.accent_color) : DEFAULT_DYNAMIC_TARIFF_BASE;
    const levelColor = level ? colors[level] : base;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const iconWell = tintOn(this, base, undefined, TINT.container);
    const activeBg = tintOn(this, levelColor, undefined, TINT.low);
    const cheapChip = tintOn(this, colors.cheap, undefined, TINT.medium);
    const peakChip = tintOn(this, colors.expensive, undefined, TINT.medium);
    const cssVars = buildCssVars({
      "dt-text": textColorCss,
      "dt-secondary": secondaryTextColorCss,
      "dt-icon-bg": iconWell,
      "dt-icon-fg": foregroundOn(base, iconWell, 3, this),
      // The selected segment's label on the same well: text, 4.5.
      "dt-seg-fg": foregroundOn(base, iconWell, 4.5, this),
      "dt-hero": foregroundColor(this, levelColor),
      "dt-active-bg": activeBg,
      "dt-pill-bg": tintOn(this, levelColor, undefined, TINT.strong),
      "dt-pill-fg": foregroundOn(levelColor, tintOn(this, levelColor, undefined, TINT.strong), 4.5, this),
      "dt-cheap-bg": cheapChip,
      "dt-cheap-fg": foregroundOn(colors.cheap, cheapChip, 4.5, this),
      "dt-peak-bg": peakChip,
      "dt-peak-fg": foregroundOn(colors.expensive, peakChip, 4.5, this),
      "dt-band": tintOn(this, colors.cheap, undefined, TINT.low),
      "dt-band-fg": foregroundOn(colors.cheap, tintOn(this, colors.cheap, undefined, TINT.low), 4.5, this),
      "dt-peak-line": foregroundColor(this, colors.expensive),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_DYNAMIC_TARIFF_RADIUS, cfg.corners);
    const animate = shouldAnimate(cfg.animation) && !isReducedMotion();
    const name = cfg.name || this._t("dt_title");

    // How long the level holds, and what comes after it.
    const runEnd = nowIdx >= 0 ? levelRunEnd(running, runningLevels, nowIdx) : undefined;
    // The coming hour as a whole: with quarter hours its mean.
    const nextHour = new Date(this._now);
    nextHour.setMinutes(60, 0, 0);
    const nextSlots = all.filter((s) => s.end > nextHour.getTime() && s.start < nextHour.getTime() + 3_600_000);
    const nextPrice = averagePrice(nextSlots);
    const afterRun = runEnd !== undefined ? all.find((s) => s.start >= runEnd)?.price : undefined;
    const diff = current !== undefined && today.average ? Math.round(((current - today.average) / Math.abs(today.average)) * 100) : undefined;

    if (this._layout !== "full" && !this._showFull) {
      return this._renderCompact(this._layout, { name, current, level, runEnd, afterRun, factor, unit, decimals, colors, cssVars, radius, cardBackgroundCss, animate, all });
    }

    const hours = cfg.cheapest_window ?? DEFAULT_DYNAMIC_TARIFF_WINDOW;
    const dayLabel = this._t(view === "tomorrow" ? "dt_tomorrow" : view === "next_24h" ? "dt_next_24h" : "dt_today");
    const onHeader = () => (this._showFull ? (this._showFull = false) : this._run(cfg.tap_action));
    const usedLevels = (["cheap", "average", "expensive", "negative"] as PriceLevel[]).filter((l) => l !== "negative" || m.levels.includes("negative"));
    const tomorrowWindow = m.cheapest && view === "next_24h" && new Date(m.cheapest.start).getDate() !== new Date(this._now).getDate();

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._layout === "full" ? "" : "opened"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          <div class="header m3-no-state" role="button" tabindex="0" aria-expanded=${this._showFull ? "true" : nothing} @click=${onHeader} @keydown=${activateOnKey(onHeader)}>
            <div class="head-icon" m3-icon><ha-icon icon=${cfg.icon || DEFAULT_DYNAMIC_TARIFF_ICON}></ha-icon></div>
            <div class="head-text">
              <div class="title">${name}</div>
              <div class="subtitle">${dayLabel}${m.average !== undefined ? ` · Ø ${this._num(m.average, factor, decimals)} ${unit}/kWh` : ""}</div>
            </div>
            <div class="hero" aria-label=${`${this._num(current, factor, decimals)} ${unit}/kWh`}>
              ${this._num(current, factor, decimals)}<span class="hero-sym">${unit}</span>
            </div>
          </div>

          ${level
            ? html`<div class="active">
                ${this._badge(level, 40, colors)}
                <div class="active-text">
                  <div class="active-name">
                    ${this._t(LEVEL_NOW[level])}${runEnd !== undefined ? ` · ${this._t("dt_until").replace("{t}", this._clock(runEnd))}` : ""}
                  </div>
                  ${nextPrice !== undefined
                    ? html`<div class="active-sub">
                        ${this._t("dt_next").replace("{p}", `${this._num(nextPrice, factor, decimals)} ${unit}`)}${afterRun !== undefined && runEnd !== undefined && runEnd > (nextSlots[nextSlots.length - 1]?.end ?? 0)
                          ? ` · ${this._t("dt_then").replace("{p}", `${this._num(afterRun, factor, decimals)} ${unit}`)}`
                          : ""}
                      </div>`
                    : nothing}
                </div>
                ${diff !== undefined ? html`<div class="save-pill">${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${Math.abs(diff)} %</div>` : nothing}
              </div>`
            : nothing}

          <div class="seg-group" role="tablist">
            ${(["today", "tomorrow", "next_24h"] as DynamicTariffView[]).map((v) => {
              const disabled = v === "tomorrow" && !hasTomorrow;
              const on = v === view;
              return html`<button
                class="seg ${on ? "on" : ""}"
                role="tab"
                aria-label=${this._t(v === "tomorrow" ? "dt_tomorrow" : v === "next_24h" ? "dt_next_24h" : "dt_today")}
                aria-selected=${on ? "true" : "false"}
                ?disabled=${disabled}
                @click=${() => {
                  this._view = v;
                  this._sel = undefined;
                }}
              >
                ${on ? html`<ha-icon icon="mdi:check"></ha-icon>` : nothing}
                <span>${this._t(v === "tomorrow" ? "dt_tomorrow" : v === "next_24h" ? "dt_next_24h_short" : "dt_today")}</span>
                ${disabled ? html`<span class="seg-hint">${this._t("dt_from_13")}</span>` : nothing}
              </button>`;
            })}
          </div>

          ${m.slots.length === 0
            ? html`<div class="empty">${this._t("dt_no_data")}</div>`
            : html`
                ${this._renderChart(m, view, factor, decimals, colors)}
                ${cfg.show_legend === false
                  ? nothing
                  : html`<div class="legend">
                      ${usedLevels.map(
                        (l) => html`<span class="lg"><span class="lg-sw lv-${l}" style=${`--bar: ${colors[l]};`}></span><ha-icon icon=${LEVEL_ICON[l]}></ha-icon>${this._t(LEVEL_WORD[l])}</span>`,
                      )}
                    </div>`}
                <div class="chips">
                  ${hours > 0 && m.cheapest
                    ? html`<span class="chip cheap"><ha-icon icon="mdi:piggy-bank-outline"></ha-icon><b>${this._t("dt_cheapest").replace("{n}", String(hours))}</b>
                        ${tomorrowWindow ? `${this._t("dt_tomorrow_short")} ` : ""}${m.cheapest.start <= this._now ? this._t("dt_now_word") : this._clock(m.cheapest.start)} – ${this._clock(m.cheapest.end)}
                        · Ø ${this._num(m.cheapest.average, factor, decimals)}</span>`
                    : nothing}
                  ${m.peak && cfg.show_peak !== false
                    ? html`<span class="chip peak"><ha-icon icon="mdi:flash-alert-outline"></ha-icon><b>${this._t("dt_peak")}</b> ${this._span(m.peak.start, m.peak.end)}</span>`
                    : nothing}
                </div>
              `}
        </div>
      </ha-card>
    `;
  }

  /** `row` one line, `tile` a half-width square with the coming hours, `pill` a chip. */
  private _renderCompact(
    layout: "row" | "tile" | "pill",
    c: {
      name: string;
      current?: number;
      level?: PriceLevel;
      runEnd?: number;
      afterRun?: number;
      factor: number;
      unit: string;
      decimals: number;
      colors: Record<PriceLevel, string>;
      cssVars: string;
      radius: string;
      cardBackgroundCss?: string;
      animate: boolean;
      all: PriceSlot[];
    },
  ): TemplateResult {
    const cfg = this._config!;
    const price = `${this._num(c.current, c.factor, c.decimals)} ${c.unit}`;
    const word = c.level ? this._t(LEVEL_WORD[c.level]) : DASH;
    const until = c.runEnd !== undefined ? this._t("dt_level_until").replace("{level}", word).replace("{t}", this._clock(c.runEnd)) : word;
    const then = c.afterRun !== undefined ? ` · ${this._t("dt_then").replace("{p}", `${this._num(c.afterRun, c.factor, c.decimals)} ${c.unit}`)}` : "";
    const open = () => {
      if (cfg.expand_on_tap) {
        if (opensInSheet(cfg)) void this._expandSheet.open();
        else this._showFull = true;
        return;
      }
      this._run(cfg.tap_action);
    };
    const lvl = c.level ?? "average";
    // Cheap is the moment to act: its chip is filled. Expensive tints the card.
    const chipFill = fillColor(this, c.colors[lvl]);
    const chipTint = tintOn(this, c.colors[lvl], undefined, TINT.container);
    const chipStyle = lvl === "cheap" || lvl === "negative"
      ? `background: ${chipFill}; color: ${inkOn(chipFill)};`
      : `background: ${chipTint}; color: ${foregroundOn(c.colors[lvl], chipTint, 4.5, this)};`;
    const cardTint = lvl === "expensive" ? tintOn(this, c.colors.expensive, undefined, TINT.low) : c.cardBackgroundCss;
    const badge = this._badge(lvl, layout === "pill" ? 34 : 44, c.colors);
    let body: TemplateResult;
    if (layout === "row") {
      body = html`
        ${badge}
        <div class="c-text">
          <div class="c-name">${price}/kWh</div>
          <div class="c-sub">${until}${then}</div>
        </div>
        <span class="c-chip" style=${chipStyle}><ha-icon icon=${LEVEL_ICON[lvl]}></ha-icon>${word}</span>
      `;
    } else if (layout === "tile") {
      const upcoming = c.all.filter((s) => s.end > this._now);
      const strip = (isSubHourly(upcoming) ? toHourly(upcoming) : upcoming).slice(0, DYNAMIC_TARIFF_STRIP_SLOTS);
      const avg = averagePrice(viewSlots(c.all, "today", this._now));
      const rule = this._rule(c.factor);
      const max = Math.max(0.0001, ...strip.map((s) => Math.abs(s.price)));
      body = html`
        <div class="c-top">${badge}<span class="c-chip small" style=${chipStyle}>${word}</span></div>
        <div class="c-bottom">
          <div class="c-big"><span class="c-num">${this._num(c.current, c.factor, c.decimals)}</span><span class="c-unit">${c.unit}</span></div>
          <div class="c-sub">${c.runEnd !== undefined ? this._t("dt_until").replace("{t}", this._clock(c.runEnd)) : c.name}</div>
          <div class="strip">
            ${strip.map((s, i) => {
              const l = levelOf(s.price, avg, rule);
              return html`<span class="strip-bar lv-${l} ${i === 0 ? "now" : ""}" style=${`height: ${Math.max(18, (Math.abs(s.price) / max) * 100)}%; --bar: ${c.colors[l]};`}></span>`;
            })}
          </div>
        </div>
      `;
    } else {
      body = html`${badge}<span class="c-pill-label">${price}</span>`;
    }
    const shape = layout === "pill" ? "999px" : c.radius;
    return html`
      <ha-card class="compact-host ${layout}" style=${`${c.cssVars} border-radius: ${shape};`}>
        <div
          class="card-inner compact ${layout} ${glassCardClass(cfg.glass_background)} ${c.animate ? "" : "no-animations"}"
          style=${`border-radius: ${shape};${cardTint ? ` background: ${cardTint};` : ""}`}
          role="button"
          tabindex="0"
          aria-label=${`${c.name}: ${price}/kWh, ${until}`}
          aria-expanded=${cfg.expand_on_tap ? "false" : nothing}
          @click=${open}
          @keydown=${activateOnKey(open)}
        >
          ${body}
        </div>
      </ha-card>
    `;
  }

  static styles = [
    glassCardStyles,
    css`
      .card-inner {
        gap: var(--m3-card-gap, 12px);
      }
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .head-icon {
        flex: 0 0 auto;
        width: 44px;
        height: 44px;
        border-radius: 16px;
        display: grid;
        place-items: center;
        background: var(--m3-icon-background, var(--dt-icon-bg));
        color: var(--dt-icon-fg);
        --mdc-icon-size: 22px;
      }
      .head-text {
        flex: 1;
        min-width: 0;
      }
      .title {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.2;
        color: var(--dt-text, var(--primary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .subtitle {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        opacity: max(0.65, var(--m3-quiet-min, 0));
        color: var(--dt-secondary, var(--secondary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .hero {
        flex: 0 0 auto;
        font-size: calc(36px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        color: var(--dt-hero);
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
      }
      .hero-sym {
        font-size: calc(16px * var(--m3-font-scale, 1));
        margin-left: 2px;
      }
      .badge {
        position: relative;
        flex: 0 0 auto;
        display: grid;
        place-items: center;
      }
      .badge svg,
      .badge-sq {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }
      .badge ha-icon {
        position: relative;
      }
      .active {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 12px 10px 10px;
        border-radius: 16px;
        background: var(--dt-active-bg);
      }
      .active-text {
        flex: 1;
        min-width: 0;
      }
      .active-name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--dt-text, var(--primary-text-color));
      }
      .active-sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--dt-secondary, var(--secondary-text-color));
      }
      .save-pill {
        flex: 0 0 auto;
        height: 30px;
        padding: 0 12px;
        border-radius: 15px;
        display: flex;
        align-items: center;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        background: var(--dt-pill-bg);
        color: var(--dt-pill-fg);
      }
      /* Connected button group: the joints are tight, the ends round. */
      .seg-group {
        display: flex;
        gap: 2px;
      }
      .seg {
        flex: 1;
        min-width: 0;
        height: 40px;
        border: none;
        border-radius: 8px;
        padding: 0 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
        color: var(--dt-text, var(--primary-text-color));
        --mdc-icon-size: 18px;
        transition: border-radius 200ms cubic-bezier(0.2, 0, 0, 1), background 200ms;
      }
      .seg:first-child {
        border-radius: 20px 8px 8px 20px;
      }
      .seg:last-child {
        border-radius: 8px 20px 20px 8px;
      }
      .seg.on {
        border-radius: 20px;
        background: var(--dt-icon-bg);
        color: var(--dt-seg-fg, var(--dt-icon-fg));
      }
      .seg:disabled {
        cursor: default;
        opacity: 0.55;
      }
      .seg span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* Tomorrow before its prices arrive: the hint goes under the label, a
         third of a phone's width holds one word, not both side by side. */
      .seg:disabled {
        flex-direction: column;
        gap: 0;
        line-height: 1.15;
      }
      .seg-hint {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 400;
      }
      .chart-wrap {
        position: relative;
        padding-top: 18px;
      }
      .chart {
        position: relative;
        touch-action: pan-y;
        cursor: crosshair;
        user-select: none;
        -webkit-user-select: none;
      }
      .col {
        position: absolute;
        top: 0;
        bottom: 0;
      }
      .bar {
        position: absolute;
        left: 12%;
        right: 12%;
        border-radius: 999px;
        background: var(--bar);
        transition: height 400ms cubic-bezier(0.2, 0, 0, 1), bottom 400ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms;
      }
      .chart.dense .bar {
        left: 8%;
        right: 8%;
        border-radius: 2px;
      }
      .bar.lv-average,
      .lg-sw.lv-average {
        background: color-mix(in srgb, var(--bar) 72%, var(--ha-card-background, var(--card-background-color, #1c1c1c)));
      }
      .bar.lv-expensive,
      .lg-sw.lv-expensive,
      .strip-bar.lv-expensive {
        background: repeating-linear-gradient(135deg, var(--bar) 0 3px, color-mix(in srgb, var(--bar) 45%, transparent) 3px 6px);
      }
      .bar.past {
        opacity: 0.35;
      }
      .bar.now {
        outline: 2.5px solid var(--dt-text, var(--primary-text-color));
        outline-offset: 2px;
      }
      .chart.scrubbing .bar:not(.sel) {
        opacity: 0.3;
      }
      .bar.sel {
        outline: 2.5px solid var(--dt-text, var(--primary-text-color));
        outline-offset: 2px;
      }
      .now-tag {
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
        padding: 1px 7px;
        border-radius: 8px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 700;
        white-space: nowrap;
        background: var(--dt-text, var(--primary-text-color));
        color: var(--ha-card-background, var(--card-background-color, #1c1c1c));
        z-index: 1;
      }
      .band {
        position: absolute;
        top: -18px;
        bottom: 0;
        border-radius: 12px;
        transition:
          left 400ms cubic-bezier(0.2, 0, 0, 1),
          width 400ms cubic-bezier(0.2, 0, 0, 1);
      }
      .band.cheap {
        background: var(--dt-band);
      }
      .band.peak {
        border: 1.5px dashed var(--dt-peak-line);
        top: -18px;
      }
      .chip b {
        white-space: nowrap;
      }

      .band-label {
        position: absolute;
        top: 2px;
        left: 0;
        right: 0;
        text-align: center;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        white-space: nowrap;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 2px;
        color: var(--dt-band-fg);
        --mdc-icon-size: 13px;
      }
      /* "now" stands inside this window: the chips below name it anyway. */
      .band-label.hidden {
        display: none;
      }
      .avg.start span {
        right: auto;
        left: 0;
      }
      .band.peak .band-label {
        color: var(--dt-peak-line);
      }
      .avg,
      .zero {
        position: absolute;
        left: 0;
        right: 0;
        border-top: 1.5px dashed color-mix(in srgb, var(--primary-text-color) 40%, transparent);
        pointer-events: none;
        transition: bottom 400ms cubic-bezier(0.2, 0, 0, 1);
      }
      .zero {
        border-top-style: solid;
      }
      .avg span {
        position: absolute;
        right: 0;
        bottom: 2px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--dt-secondary, var(--secondary-text-color));
        background: color-mix(in srgb, var(--ha-card-background, var(--card-background-color, #1c1c1c)) 70%, transparent);
        padding: 0 4px;
        border-radius: 8px;
      }
      .axis {
        position: relative;
        height: 18px;
        margin-top: 6px;
      }
      .ax {
        position: absolute;
        transform: translateX(-50%);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--dt-secondary, var(--secondary-text-color));
        white-space: nowrap;
      }
      .ax.day {
        font-weight: 700;
        color: var(--dt-text, var(--primary-text-color));
      }
      .tip {
        position: absolute;
        top: -12px;
        z-index: 3;
        min-width: 170px;
        padding: 8px 10px;
        border-radius: 16px;
        background: var(--m3-inverse-surface, var(--m3-inv, #e6e1e5));
        color: var(--m3-inverse-on-surface, var(--m3-inv-ink, #313033));
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
        pointer-events: none;
        --mdc-icon-size: 15px;
        animation: dt-tip-in 160ms cubic-bezier(0.2, 0, 0, 1);
      }
      @keyframes dt-tip-in {
        from {
          opacity: 0;
          transform: translateY(4px) scale(0.96);
        }
      }
      .no-animations .tip {
        animation: none;
      }
      .tip-head {
        font-weight: 600;
      }
      .tip-price {
        font-size: calc(18px * var(--m3-font-scale, 1));
        font-weight: 700;
        margin: 2px 0;
      }
      .tip-row {
        display: flex;
        align-items: center;
        gap: 5px;
        white-space: nowrap;
      }
      .legend {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 16px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--dt-secondary, var(--secondary-text-color));
        --mdc-icon-size: 14px;
      }
      .lg {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .lg-sw {
        width: 16px;
        height: 10px;
        border-radius: 3px;
        background: var(--bar);
        margin-right: 2px;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .chips:empty {
        display: none;
      }
      .chip {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0 6px;
        min-height: 32px;
        padding: 4px 12px;
        box-sizing: border-box;
        border-radius: 16px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        --mdc-icon-size: 18px;
      }
      .chip.cheap {
        background: var(--dt-cheap-bg);
        color: var(--dt-cheap-fg);
      }
      .chip.peak {
        background: var(--dt-peak-bg);
        color: var(--dt-peak-fg);
      }
      .empty {
        padding: 24px 0;
        text-align: center;
        font-size: calc(14px * var(--m3-font-scale, 1));
        color: var(--dt-secondary, var(--secondary-text-color));
      }

      /* ---- compact layouts ---- */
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
        color: var(--dt-text, var(--primary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .c-sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: 1.2;
        color: var(--dt-secondary, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .c-chip {
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 36px;
        padding: 0 14px;
        border-radius: 18px;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 18px;
      }
      .c-chip.small {
        height: 28px;
        padding: 0 12px;
        font-size: calc(13px * var(--m3-font-scale, 1));
      }
      .card-inner.compact.tile {
        min-height: ${unsafeCSS(DYNAMIC_TARIFF_TILE_MIN_HEIGHT_PX)}px;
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
      .c-big {
        display: flex;
        align-items: baseline;
        gap: 4px;
        color: var(--dt-hero);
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
      .strip {
        display: flex;
        align-items: flex-end;
        gap: 3px;
        height: 26px;
        margin-top: 10px;
      }
      .strip-bar {
        flex: 1;
        border-radius: 4px;
        background: var(--bar);
      }
      .strip-bar.lv-average {
        background: color-mix(in srgb, var(--bar) 72%, var(--ha-card-background, var(--card-background-color, #1c1c1c)));
      }
      .strip-bar.now {
        outline: 2px solid var(--dt-text, var(--primary-text-color));
        outline-offset: 1px;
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
      .c-pill-label {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        color: var(--dt-hero);
      }
      .no-animations .bar,
      .no-animations .seg {
        transition: none;
      }
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .seg {
          background: var(--ha-card-background, var(--card-background-color));
        }
      }
      /* The full card in a narrow slot — a half column on a phone, or a
         compact card opened in place. */
      .card-inner:not(.compact) {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .head-icon,
        .save-pill,
        .seg ha-icon,
        .seg-hint {
          display: none;
        }
        .header {
          align-items: flex-start;
          gap: 8px;
        }
        .subtitle {
          white-space: normal;
        }
        .hero {
          font-size: calc(26px * (1 + var(--m3-font-scale, 1)) / 2);
        }
        .hero-sym {
          font-size: calc(13px * var(--m3-font-scale, 1));
        }
        .active {
          gap: 10px;
          padding: 10px;
        }
        .seg {
          padding: 0 2px;
          font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        }
        .legend {
          gap: 4px 10px;
        }
        /* The tooltip spans the chart: a 170px bubble beside a bar would
           leave the card. Inline left/right place it otherwise. */
        .tip {
          left: 0 !important;
          right: 0 !important;
          min-width: 0;
        }
        .chip {
          flex-wrap: wrap;
          column-gap: 6px;
          row-gap: 0;
          padding: 6px 10px;
        }
      }
      /* A compact row in a half column keeps its text and drops the chip. */
      .card-inner.compact.row {
        container-type: inline-size;
      }
      @container (max-width: 240px) {
        .card-inner.compact.row .c-chip {
          display: none;
        }
      }

      /* Half a phone's width: the bands keep their colour, the chips below
         name them; side by side their labels ran into each other. */
      @container (max-width: 260px) {
        .card-inner .band-label {
          display: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-dynamic-tariff-card": M3DynamicTariffCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-dynamic-tariff-card",
  name: "M3 Dynamic Tariff Card",
  description: "Hourly electricity prices from Tibber, Nord Pool, EPEX Spot or aWATTar: today and tomorrow, the current level and the cheapest window.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
