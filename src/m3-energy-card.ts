import { AxisLabels, TipInside } from "./shared/chart-fit";
import { isEnergyUnit, toBase } from "./shared/energy-flow-units";
import { TINT } from "./shared/tokens";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { foldNumber, foldReading } from "./shared/folded-row";
import { LitElement, html, css, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  HassEntity,
  M3EnergyCardConfig,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_ENERGY_RADIUS,
  DEFAULT_ENERGY_ACCENT,
  DEFAULT_ENERGY_DAYS,
  DEFAULT_ENERGY_HOURS,
  DEFAULT_ENERGY_MONTHS,
  DEFAULT_SOLAR_ICON,
  DEFAULT_ENERGY_ICON,
  ENERGY_ICON_BY_DEVICE_CLASS,
  ENERGY_BAR_TINT_PERCENT,
  ENERGY_SOLAR_BAR_TINT_PERCENT,
  ENERGY_FORECAST_OUTLINE_OPACITY,
  ENERGY_PROJECTION_OUTLINE_OPACITY,
  ENERGY_MONTH_COMPARISON_BETTER_COLOR,
  ENERGY_MONTH_COMPARISON_WORSE_COLOR,
  ENERGY_SOLAR_LABEL_STEP,
  ENERGY_SOLAR_COMPARISON_DAYS,
  ENERGY_REFRESH_MS,
  ENERGY_REFRESH_HOUR_MS,
  ENERGY_REFRESH_MONTH_MS,
  ENERGY_DENSE_BAR_THRESHOLD,
  ENERGY_MONTH_BAR_MAX_HEIGHT,
  ENERGY_MONTH_BAR_MIN_HEIGHT,
  ENERGY_MONTH_BAR_GAP,
  ENERGY_MONTH_BAR_RADIUS,
  resolveCornerRadius,
  NEW_CARD_ACCENT,
  ENERGY_Y_AXIS_CHAR_PX,
  ENERGY_Y_AXIS_UNIT_CHAR_PX,
  ENERGY_Y_AXIS_UNIT_RISE_PX,
  ENERGY_Y_AXIS_GAP_PX,
  MULTI_GRAPH_PALETTE_TONAL,
  ENERGY_STACK_SEGMENT_MIN_HEIGHT,
  ENERGY_STACK_SEGMENT_GAP,
  ENERGY_STACK_TINT_PERCENT,
  ENERGY_BUBBLE_MS,
  ENERGY_STACK_BUBBLE_MS,
} from "./const";
import { niceTicks } from "./shared/smooth-path";
import { resolveThemeColor, buildCssVars, resolveCommonColors, tintOn, tintInk, foregroundOn, fillColor, foregroundVars } from "./shared/color-config";
import { glassCardStyles, glassCardClass, renderMissingEntity } from "./shared/glass-card";
import { activateOnKey } from "./shared/a11y";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import {
  fetchEnergyDays,
  fetchEnergyHours,
  fetchEnergyMonths,
  fetchMonthToDateSum,
  fetchSolarDayHours,
  fetchSolarPastDays,
  fetchCurrentPeriodChangeSum,
  currentPeriodStart,
  mapWhHoursToLocalKwh,
  localHourKey,
  type StatisticType,
} from "./shared/ha-statistics";
import { energySeries, stackUnit, liveSeriesValue } from "./shared/energy-stack";
import { getSolarEntities, fetchSolarForecast } from "./shared/ha-energy";
import { shouldAnimate } from "./shared/animation";
import { localize, localizeCount, type TranslationKey } from "./localize";
import { formatNumber } from "./shared/formatting";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { hasClass, pickEntity } from "./shared/stub-entity";

console.info(
  `%c M3-ENERGY-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #81c784; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #81c784; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const BAR_MAX_HEIGHT = 90;
const BAR_MIN_HEIGHT = 8;

interface BarValue {
  label: string;
  value: number;
  isCurrent: boolean;
  showLabel: boolean;
  // Solar mode only: this hour's forecast (kWh), and whether the hour is
  // still ahead of "now" (pure forecast, no actual data yet).
  forecastValue?: number;
  isFuture?: boolean;
  // Stacked cards only: one value per series, bottom first. `value` is their sum.
  segments?: number[];
}

/** What was fetched for one series of a stacked card. */
interface SeriesData {
  /** Completed days, hours or months, oldest first. */
  past: number[];
  /** Month mode: the running month up to midnight, plus today for "change". */
  monthSoFar: number;
  realMonthCount: number;
  /** "change" in day/hour mode: the running day or hour. */
  periodChange: number;
}

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
const seriesKey = (entity: string, statisticType: StatisticType): string => `${entity}|${statisticType}`;

@customElement("m3-energy-card")
export class M3EnergyCard extends TemplatedCard(LitElement) implements LovelaceCard {
  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-energy-folded", () => false);
  protected readonly _axisLabels = new AxisLabels(this, ".labels-row", ".day-label");
  protected readonly _tipInside = new TipInside(this, ".value-bubble");

  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3EnergyCardConfig;
  @state() private _dayValues: number[] = [];
  @state() private _loading = true;
  @state() private _revealed = false;
  @state() private _staggerActive = false;
  @state() private _activeBarIndex?: number;
  @state() private _solarActualByHour: Map<string, number> = new Map();
  @state() private _solarPastDays: number[] = [];
  @state() private _solarForecastByHour?: Map<string, number>;
  @state() private _solarCurrentHourValue = 0;
  @state() private _noEnergyDashboard = false;
  @state() private _monthCompletedValues: number[] = [];
  @state() private _monthCurrentValue = 0;
  @state() private _monthRealCount = 0;
  // For `statistic_type: change` in day/hour mode: what the running day or
  // hour has consumed so far, from short-term statistics. Undefined for
  // periodically-resetting ("state"-type) counters, whose live state already
  // is that value.
  @state() private _currentPeriodChange?: number;
  @state() private _seriesData: Map<string, SeriesData> = new Map();

  private _refreshTimer?: number;
  private _stackMonthCurrent = 0;
  private _refreshBucket?: string;
  private _lastFetchKey?: string;
  private _fetchInFlight = false;
  /** Asked for again while an answer was under way. */
  private _fetchAgain = false;

  private _fetchDone(): void {
    this._fetchInFlight = false;
    if (!this._fetchAgain) return;
    this._fetchAgain = false;
    void this._fetchData();
  }
  private _hasLoadedOnce = false;
  private _bubbleTimer?: number;

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-energy-card-editor"));
    return document.createElement(
      "m3-energy-card-editor",
    ) as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass: HomeAssistant): M3EnergyCardConfig {
    return {
      type: "custom:m3-energy-card",
      entity: pickEntity(hass, {
        domains: ["sensor"],
        test: hasClass("energy"),
        prefer: [(_st, id) => /solar|daily/.test(id)],
      }),
      glass_background: true,
      accent_color: NEW_CARD_ACCENT,
    };
  }

  public setConfig(config: M3EnergyCardConfig): void {
    this._fold.configure(config, foldKey(config));
    const mode = config.mode ?? "consumption";
    const usesEnergyDashboard = mode === "solar" && config.source === "energy";
    if (!config.entity && !usesEnergyDashboard && !energySeries(config).length) {
      return this.askFor("sensor");
    }
    this._config = {
      glass_background: true,
      animation: "auto",
      // Solar-dashboard sensors are almost always lifetime-cumulative
      // (state_class: total_increasing, never reset), so "change" is the
      // right per-hour delta there. Month mode needs "change" too: even a
      // *_daily-resetting counter sensor's "state" statistic at month
      // granularity is just whatever the daily value happened to be on the
      // last day of the month (a few kWh), not the month's total — "change"
      // correctly accumulates across all the daily resets within the month.
      // Day/hour mode's *_daily/*_hourly counters reset at exactly that
      // granularity, where "state" (last raw value of the period) is right.
      statistic_type: mode === "solar" || config.period === "month" ? "change" : "state",
      mode: "consumption",
      source: "entity",
      full_day: false,
      show_legend: true,
      period: "day",
      days: DEFAULT_ENERGY_DAYS,
      hours: DEFAULT_ENERGY_HOURS,
      months: DEFAULT_ENERGY_MONTHS,
      show_values: false,
      show_projection: true,
      show_comparison: true,
      show_average: true,
      higher_is_better: false,
      ...config,
    };
  }

  public getCardSize(): number {
    return 3;
  }

  public getGridOptions(): LovelaceGridOptions {
    return {
      columns: "full",
      rows: "auto",
      min_rows: 3,
    };
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _ensureRefreshTimer(): void {
    const period = this._config?.period ?? "day";
    const mode = this._config?.mode ?? "consumption";
    const bucket = `${mode}:${period}`;
    if (this._refreshTimer !== undefined && this._refreshBucket === bucket) return;
    if (this._refreshTimer !== undefined) {
      window.clearInterval(this._refreshTimer);
    }
    this._refreshBucket = bucket;
    const ms =
      period === "month"
        ? ENERGY_REFRESH_MONTH_MS
        : period === "hour" || mode === "solar"
          ? ENERGY_REFRESH_HOUR_MS
          : ENERGY_REFRESH_MS;
    this._refreshTimer = window.setInterval(() => {
      this._lastFetchKey = undefined;
      this._maybeFetch();
    }, ms);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._refreshTimer !== undefined) {
      window.clearInterval(this._refreshTimer);
      this._refreshTimer = undefined;
    }
    if (this._bubbleTimer !== undefined) {
      window.clearTimeout(this._bubbleTimer);
      this._bubbleTimer = undefined;
      this._activeBarIndex = undefined;
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._ensureRefreshTimer();
    this._maybeFetch();
  }

  private _maybeFetch(): void {
    if (!this.hass || !this._config) return;
    const mode = this._config.mode ?? "consumption";
    if (mode === "solar") {
      const key = `solar|${this._config.entity}|${this._config.source}|${this._config.forecast_entity}|${this._config.statistic_type}`;
      if (key === this._lastFetchKey) return;
      this._lastFetchKey = key;
      this._fetchData();
      return;
    }
    const series = energySeries(this._config);
    if (!this._config.entity && !series.length) return;
    const period = this._config.period ?? "day";
    const span =
      period === "hour" ? this._config.hours : period === "month" ? this._config.months : this._config.days;
    const what = series.length
      ? JSON.stringify([series.map((s) => [s.entity, s.statistic_type]), stackUnit(this.hass, series).volume])
      : this._config.entity;
    const key = `${what}|${period}|${span}|${this._config.statistic_type}`;
    if (key === this._lastFetchKey) return;
    this._lastFetchKey = key;
    this._fetchData();
  }

  private async _fetchData(): Promise<void> {
    if (!this.hass || !this._config) return;
    if (this._fetchInFlight) {
      this._fetchAgain = true;
      return;
    }
    const mode = this._config.mode ?? "consumption";
    if (mode === "solar") {
      await this._fetchSolarData();
      return;
    }
    if (energySeries(this._config).length) {
      await this._fetchStackData();
      return;
    }
    if (!this._config.entity) return;
    const period = this._config.period ?? "day";
    if (period === "month") {
      await this._fetchMonthData();
      return;
    }
    this._fetchInFlight = true;
    const entity = this._config.entity;
    const statisticType = this._config.statistic_type ?? "state";
    const barCount =
      period === "hour"
        ? (this._config.hours ?? DEFAULT_ENERGY_HOURS)
        : (this._config.days ?? DEFAULT_ENERGY_DAYS);
    try {
      const result =
        period === "hour"
          ? await fetchEnergyHours(this.hass, entity, barCount, statisticType)
          : await fetchEnergyDays(this.hass, entity, barCount, statisticType);
      this._dayValues = result.values;
      this._currentPeriodChange =
        statisticType === "change"
          ? await fetchCurrentPeriodChangeSum(
              this.hass,
              [entity],
              currentPeriodStart(period),
            )
          : undefined;
    } catch (e) {
      console.error("m3-energy-card: failed to load energy data", e);
    } finally {
      this._loading = false;
      this._fetchDone();
      this._markLoadedOnce(barCount);
    }
  }

  // The single-entity fetches, once per series. A series that fails stays
  // empty rather than taking the others with it.
  private async _fetchStackData(): Promise<void> {
    if (!this.hass || !this._config || this._fetchInFlight) return;
    this._fetchInFlight = true;
    const hass = this.hass;
    const config = this._config;
    const period = config.period ?? "day";
    const series = energySeries(config);
    const { volume } = stackUnit(hass, series);
    const count =
      period === "month"
        ? (config.months ?? DEFAULT_ENERGY_MONTHS)
        : period === "hour"
          ? (config.hours ?? DEFAULT_ENERGY_HOURS)
          : (config.days ?? DEFAULT_ENERGY_DAYS);
    try {
      const entries = await Promise.all(
        series.map(async (s): Promise<[string, SeriesData]> => {
          const type = s.statistic_type ?? config.statistic_type ?? "state";
          const data: SeriesData = { past: [], monthSoFar: 0, realMonthCount: 0, periodChange: 0 };
          try {
            if (period === "month") {
              const months = await fetchEnergyMonths(hass, s.entity, count, type, volume);
              data.past = months.values;
              data.realMonthCount = months.realMonthCount;
              data.monthSoFar = await fetchMonthToDateSum(hass, s.entity, type, volume);
              if (type === "change") {
                data.monthSoFar += await fetchCurrentPeriodChangeSum(hass, [s.entity], currentPeriodStart("day"), "hour", volume);
              }
            } else {
              const fetch = period === "hour" ? fetchEnergyHours : fetchEnergyDays;
              data.past = (await fetch(hass, s.entity, count, type, volume)).values;
              if (type === "change") {
                data.periodChange = await fetchCurrentPeriodChangeSum(hass, [s.entity], currentPeriodStart(period), "5minute", volume);
              }
            }
          } catch (e) {
            console.error(`m3-energy-card: failed to load ${s.entity}`, e);
            // A failed refresh keeps what was there, as a single-entity card does.
            const before = this._seriesData.get(seriesKey(s.entity, type));
            if (before) return [seriesKey(s.entity, type), before];
          }
          data.past = data.past.map((v) => Math.max(0, v));
          return [seriesKey(s.entity, type), data];
        }),
      );
      this._seriesData = new Map(entries);
      if (period === "month") {
        const length = Math.max(0, ...entries.map(([, d]) => d.past.length));
        this._monthCompletedValues = Array.from({ length }, (_, i) => sum(entries.map(([, d]) => d.past[i] ?? 0)));
        // The longest history, so a newer sensor does not shorten the average.
        this._monthRealCount = Math.max(0, ...entries.map(([, d]) => d.realMonthCount));
      }
    } finally {
      this._loading = false;
      this._fetchDone();
      this._markLoadedOnce(count);
    }
  }

  private _seriesDataFor(index: number): SeriesData | undefined {
    const s = energySeries(this._config)[index];
    return this._seriesData.get(seriesKey(s.entity, s.statistic_type ?? this._config!.statistic_type ?? "state"));
  }

  // Each series' share of the running period. A sensor that cannot be read
  // keeps what statistics already hold for the period; with nothing known it is
  // `undefined`: nothing in the bar, a dash in the legend.
  private _currentSegments(): (number | undefined)[] {
    const config = this._config!;
    const series = energySeries(config);
    const { volume } = stackUnit(this.hass!, series);
    return series.map((s, i) => {
      const live = liveSeriesValue(this.hass!.states[s.entity], volume);
      const change = (s.statistic_type ?? config.statistic_type ?? "state") === "change";
      const data = this._seriesDataFor(i);
      const month = config.period === "month";
      const fetched = month ? (data?.monthSoFar ?? 0) : change ? (data?.periodChange ?? 0) : 0;
      if (live === undefined) return fetched > 0 ? fetched : undefined;
      // A lifetime meter's live state is its total, not a share of this period.
      return Math.max(0, change ? fetched : fetched + live);
    });
  }

  // Splits each bar into its series; the bars' own values are already the sums
  // for the month, and are set here for days and hours.
  private _stackBars(bars: BarValue[]): BarValue[] {
    const series = energySeries(this._config);
    const current = this._currentSegments();
    return bars.map((bar, i) => {
      const segments = series.map((_, s) => (bar.isCurrent ? (current[s] ?? 0) : (this._seriesDataFor(s)?.past[i] ?? 0)));
      const value = sum(segments);
      return {
        ...bar,
        segments,
        value,
        forecastValue: bar.forecastValue !== undefined ? this._monthProjection(value) : undefined,
      };
    });
  }

  private _seriesName(index: number): string {
    const s = energySeries(this._config)[index];
    return s.name || String(this.hass?.states[s.entity]?.attributes.friendly_name ?? s.entity);
  }

  private _seriesColor(index: number): string {
    return resolveThemeColor(
      energySeries(this._config)[index].color ?? MULTI_GRAPH_PALETTE_TONAL[index % MULTI_GRAPH_PALETTE_TONAL.length],
    );
  }

  private async _fetchMonthData(): Promise<void> {
    if (!this.hass || !this._config?.entity || this._fetchInFlight) return;
    this._fetchInFlight = true;
    const entity = this._config.entity;
    const statisticType = this._config.statistic_type ?? "state";
    const months = this._config.months ?? DEFAULT_ENERGY_MONTHS;
    try {
      const result = await fetchEnergyMonths(this.hass, entity, months, statisticType);
      // Always render the full 12-month axis (zero-filled for months
      // without statistics, e.g. before the entity existed) — same
      // treatment as a newly added power entity gets, rather than hiding
      // months or blocking the whole chart.
      this._monthCompletedValues = result.values;
      this._monthRealCount = result.realMonthCount;

      // Month-to-date (full completed days of this month) at day
      // granularity, same reset-double-counting-avoidance reasoning as
      // fetchEnergyMonths — plus today's own still-running contribution,
      // added the same way "today" is computed everywhere else in this
      // card (live state for periodically-resetting counters, a
      // fine-grained current-period sum for lifetime ones). Computed
      // unconditionally: the still-running month is real data independent
      // of whether any past months have statistics yet.
      const monthToDate = await fetchMonthToDateSum(this.hass, entity, statisticType);
      if (statisticType === "change") {
        const todayMidnight = new Date();
        todayMidnight.setHours(0, 0, 0, 0);
        const todaySoFar = await fetchCurrentPeriodChangeSum(
          this.hass,
          [entity],
          todayMidnight,
          "hour",
        );
        this._monthCurrentValue = monthToDate + todaySoFar;
      } else {
        this._monthCurrentValue = monthToDate + this._liveValueInKwh(this.hass.states[entity]);
      }
    } catch (e) {
      console.error("m3-energy-card: failed to load monthly energy data", e);
    } finally {
      this._loading = false;
      this._fetchDone();
      this._markLoadedOnce(months);
    }
  }

  private async _fetchSolarData(): Promise<void> {
    if (!this.hass || !this._config || this._fetchInFlight) return;
    this._fetchInFlight = true;
    const config = this._config;
    const statisticType = config.statistic_type ?? "change";
    let entityIds: string[];
    let forecastConfigEntryIds: string[] = [];
    try {
      if (config.source === "energy") {
        const solar = await getSolarEntities(this.hass);
        entityIds = solar?.from ?? [];
        forecastConfigEntryIds = solar?.forecastConfigEntryIds ?? [];
        this._noEnergyDashboard = !solar;
      } else {
        entityIds = config.entity ? [config.entity] : [];
        this._noEnergyDashboard = false;
      }
      this._solarActualByHour = await fetchSolarDayHours(this.hass, entityIds, statisticType);
      this._solarPastDays = await fetchSolarPastDays(
        this.hass,
        entityIds,
        ENERGY_SOLAR_COMPARISON_DAYS,
        statisticType,
      );

      // For "change"-type (lifetime-cumulative) counters, the live entity
      // state is the all-time total, not "this hour so far" — compute that
      // delta from short-term statistics instead. Periodically-resetting
      // ("state"-type) counters can be read live directly (see render()).
      if (statisticType === "change") {
        const currentHourStart = new Date();
        currentHourStart.setMinutes(0, 0, 0);
        this._solarCurrentHourValue = await fetchCurrentPeriodChangeSum(
          this.hass,
          entityIds,
          currentHourStart,
        );
      } else {
        this._solarCurrentHourValue = this._sumLiveStates(entityIds);
      }

      let forecast: Map<string, number> | undefined;
      if (forecastConfigEntryIds.length > 0) {
        forecast = await fetchSolarForecast(this.hass, forecastConfigEntryIds);
      }
      if (!forecast && config.forecast_entity) {
        const whHours = this.hass.states[config.forecast_entity]?.attributes?.wh_hours as
          | Record<string, number>
          | undefined;
        if (whHours) forecast = mapWhHoursToLocalKwh(whHours);
      }
      this._solarForecastByHour = forecast;
    } catch (e) {
      console.error("m3-energy-card: failed to load solar data", e);
    } finally {
      this._loading = false;
      this._fetchDone();
      this._markLoadedOnce(24);
    }
  }

  private _markLoadedOnce(barCount: number): void {
    if (this._hasLoadedOnce) return;
    this._hasLoadedOnce = true;
    if (shouldAnimate(this._config?.animation)) {
      this._staggerActive = true;
      requestAnimationFrame(() => {
        this._revealed = true;
        const totalDelay = (barCount + 1) * 30 + 400;
        window.setTimeout(() => {
          this._staggerActive = false;
        }, totalDelay);
      });
    } else {
      this._revealed = true;
    }
  }

  private _handleBarTap(index: number): void {
    if (this._bubbleTimer !== undefined) {
      window.clearTimeout(this._bubbleTimer);
      this._bubbleTimer = undefined;
    }
    if (this._activeBarIndex === index) {
      this._activeBarIndex = undefined;
      return;
    }
    this._activeBarIndex = index;
    this._bubbleTimer = window.setTimeout(() => {
      this._activeBarIndex = undefined;
      this._bubbleTimer = undefined;
    }, energySeries(this._config).length ? ENERGY_STACK_BUBBLE_MS : ENERGY_BUBBLE_MS);
  }

  // Whether hour-axis labels should render in 12h (AM/PM) or 24h notation,
  // honoring the user's HA time-format preference before falling back to
  // what the resolved locale would use by default.
  private _use12Hour(): boolean {
    const timeFormat = this.hass?.locale?.time_format;
    if (timeFormat === "12") return true;
    if (timeFormat === "24") return false;
    try {
      return !!new Intl.DateTimeFormat(this._language, { hour: "numeric" }).resolvedOptions()
        .hour12;
    } catch {
      return false;
    }
  }

  // Reads a live entity state as kWh, normalizing Wh/MWh-native sensors
  // (common among solar inverters/smart plugs) so summing across mixed
  // sources — and comparing against kWh-converted statistics/forecast data
  // — lines up.
  private _liveValueInKwh(entity: HassEntity | undefined): number {
    if (!entity) return 0;
    const raw = parseFloat(entity.state);
    if (entity.state === "unavailable" || entity.state === "unknown" || isNaN(raw)) return 0;
    return toBase(raw, entity.attributes.unit_of_measurement as string | undefined, "energy");
  }

  // The running day's or hour's value. A periodically-resetting counter's
  // live state is exactly that; a lifetime counter's ("change") live state is
  // the all-time total, so its running period comes from short-term
  // statistics instead — the same split month and solar mode already make.
  private _currentValue(entity: HassEntity): number {
    if ((this._config?.statistic_type ?? "state") === "change") {
      return this._currentPeriodChange ?? 0;
    }
    return this._liveValueInKwh(entity);
  }

  private _buildBars(currentValue: number): BarValue[] {
    const config = this._config!;
    const period = config.period ?? "day";
    let bars: BarValue[];

    if (period === "hour") {
      const hours = config.hours ?? DEFAULT_ENERGY_HOURS;
      const formatter = new Intl.DateTimeFormat(this._language, {
        hour: "numeric",
        minute: "2-digit",
        hour12: this._use12Hour(),
      });
      const currentHourStart = new Date();
      currentHourStart.setMinutes(0, 0, 0);
      bars = [];
      for (let i = hours; i >= 1; i--) {
        const d = new Date(currentHourStart);
        d.setHours(d.getHours() - i);
        const value = this._dayValues[hours - i] ?? 0;
        bars.push({ label: formatter.format(d), value, isCurrent: false, showLabel: true });
      }
      bars.push({
        label: this._t("energy_hour_now"),
        value: currentValue,
        isCurrent: true,
        showLabel: true,
      });
    } else {
      const days = config.days ?? DEFAULT_ENERGY_DAYS;
      const formatter = new Intl.DateTimeFormat(this._language, { weekday: "short" });
      const todayMidnight = new Date();
      todayMidnight.setHours(0, 0, 0, 0);
      bars = [];
      for (let i = days; i >= 1; i--) {
        const d = new Date(todayMidnight);
        d.setDate(d.getDate() - i);
        const value = this._dayValues[days - i] ?? 0;
        bars.push({ label: formatter.format(d), value, isCurrent: false, showLabel: true });
      }
      bars.push({
        label: this._t("energy_weekday_today"),
        value: currentValue,
        isCurrent: true,
        showLabel: true,
      });
    }

    if (bars.length > ENERGY_DENSE_BAR_THRESHOLD) {
      const lastIndex = bars.length - 1;
      bars = bars.map((b, i) => ({ ...b, showLabel: (lastIndex - i) % 2 === 0 }));
    }
    return bars;
  }

  // Straight-line projection for the still-running current month: what the
  // month's total would be if the rest of it continues at the same average
  // daily rate seen so far.
  private _monthProjection(soFar: number = this._monthCurrentValue): number {
    const now = new Date();
    const elapsedDays = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    if (elapsedDays <= 0) return soFar;
    return (soFar / elapsedDays) * daysInMonth;
  }

  private _buildMonthBars(): BarValue[] {
    const config = this._config!;
    const formatter = new Intl.DateTimeFormat(this._language, { month: "short" });
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    // fetchEnergyMonths always returns a full months-1-length array
    // (zero-filled for months predating the entity), so this naturally
    // covers the whole configured axis.
    const pastCount = this._monthCompletedValues.length;

    let bars: BarValue[] = [];
    for (let i = pastCount; i >= 1; i--) {
      const d = new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth() - i, 1);
      const value = this._monthCompletedValues[pastCount - i];
      bars.push({ label: formatter.format(d), value, isCurrent: false, showLabel: true });
    }
    bars.push({
      label: formatter.format(currentMonthStart),
      value: this._monthCurrentValue,
      isCurrent: true,
      showLabel: true,
      forecastValue: config.show_projection !== false ? this._monthProjection() : undefined,
    });

    if (bars.length > ENERGY_DENSE_BAR_THRESHOLD) {
      const lastIndex = bars.length - 1;
      bars = bars.map((b, i) => ({ ...b, showLabel: (lastIndex - i) % 2 === 0 }));
    }
    return bars;
  }

  private _sumLiveStates(entityIds: string[]): number {
    if (!this.hass) return 0;
    let total = 0;
    for (const id of entityIds) {
      total += this._liveValueInKwh(this.hass.states[id]);
    }
    return total;
  }

  // Builds today's hourly bars for solar mode: actual generation (live for
  // the running hour, statistics for completed hours) plus, where available,
  // a forecast overlay — trimmed to the first..last hour with any
  // generation or forecast (unless `full_day` forces the full 0-24 range),
  // always including the current hour even if it's zero.
  // Solar mode's trimmed range is often wider than the fixed-hours mode (a
  // full sunrise-to-sunset span), so the "HH:MM" labels used there don't fit
  // these narrower columns. Asking Intl for `hour: "numeric"` alone doesn't
  // help — some locales (e.g. German) pad that out to "15 Uhr", longer than
  // "15:00". Format normally, then strip the always-":00" minutes instead.
  private _formatHourShort(date: Date): string {
    const formatter = new Intl.DateTimeFormat(this._language, {
      hour: "numeric",
      minute: "2-digit",
      hour12: this._use12Hour(),
    });
    return formatter.format(date).replace(":00", "").trim();
  }

  private _buildSolarBars(): { bars: BarValue[]; hasForecast: boolean } {
    const config = this._config!;
    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);
    const currentHourStart = new Date();
    currentHourStart.setMinutes(0, 0, 0);
    const currentHourIndex = currentHourStart.getHours();
    const liveCurrentValue = this._solarCurrentHourValue;

    const hasForecast = !!this._solarForecastByHour && this._solarForecastByHour.size > 0;

    const hourEntries: { hourIndex: number; date: Date; actual: number; forecast?: number }[] =
      [];
    for (let h = 0; h < 24; h++) {
      const d = new Date(todayMidnight);
      d.setHours(h);
      const key = localHourKey(d);
      const actual = h === currentHourIndex ? liveCurrentValue : (this._solarActualByHour.get(key) ?? 0);
      const forecast = this._solarForecastByHour?.get(key);
      hourEntries.push({ hourIndex: h, date: d, actual, forecast });
    }

    let startIdx = 0;
    let endIdx = 23;
    if (!config.full_day) {
      const nonZero = hourEntries.filter((e) => e.actual > 0 || (e.forecast ?? 0) > 0);
      if (nonZero.length > 0) {
        startIdx = nonZero[0].hourIndex;
        endIdx = nonZero[nonZero.length - 1].hourIndex;
      } else {
        startIdx = currentHourIndex;
        endIdx = currentHourIndex;
      }
    }
    startIdx = Math.min(startIdx, currentHourIndex);
    endIdx = Math.max(endIdx, currentHourIndex);

    let bars: BarValue[] = hourEntries.slice(startIdx, endIdx + 1).map((e) => {
      const isCurrent = e.hourIndex === currentHourIndex;
      const isFuture = e.hourIndex > currentHourIndex;
      return {
        label: isCurrent ? this._t("energy_hour_now") : this._formatHourShort(e.date),
        value: isFuture ? 0 : e.actual,
        isCurrent,
        isFuture,
        forecastValue: e.forecast,
        showLabel: isCurrent || e.hourIndex % ENERGY_SOLAR_LABEL_STEP === 0,
      };
    });

    if (bars.length > ENERGY_DENSE_BAR_THRESHOLD * 2) {
      // Extremely wide (full_day) ranges: thin further to every 4th hour.
      bars = bars.map((b, i) => {
        const hourIndex = startIdx + i;
        return { ...b, showLabel: b.isCurrent || hourIndex % 4 === 0 };
      });
    }

    return { bars, hasForecast };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    // The bars come from fetched statistics, not from states, and the fetch is
    // driven by config rather than by hass ticks. Only two entities are read
    // live: the one the card is pointed at, and the solar forecast attribute.
    return hassChangeMatters(changed, this.hass, [
      ...energySeries(this._config).map((s) => s.entity),
      this._config?.entity,
      this._config?.forecast_entity,
    ]);
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;

    const mode = this._config.mode ?? "consumption";
    const usesEnergyDashboard = mode === "solar" && this._config.source === "energy";
    const series = energySeries(this._config);
    const stacked = series.length > 0;
    const entity = usesEnergyDashboard || stacked
      ? undefined
      : this.hass.states[this._config.entity ?? ""];

    if (stacked && !series.some((s) => this.hass!.states[s.entity])) {
      return renderMissingEntity(series[0].entity);
    }
    if (!usesEnergyDashboard && !stacked && !entity) {
      return renderMissingEntity(this._config.entity ?? "");
    }
    const stack = stacked ? stackUnit(this.hass, series) : undefined;
    if (stack?.conflict) {
      return html`
        <ha-card>
          <div class="card-inner glass">
            <div class="missing-entity">${this._t("energy_units_differ").replace("{units}", stack.conflict.join(", "))}</div>
          </div>
        </ha-card>
      `;
    }
    if (usesEnergyDashboard && this._noEnergyDashboard) {
      return html`
        <ha-card>
          <div class="card-inner glass">
            <div class="missing-entity">${this._t("gauge_no_energy_dashboard")}</div>
          </div>
        </ha-card>
      `;
    }
    // The icon of a stack follows a device class all its sensors share.
    const classes = new Set(series.map((s) => this.hass!.states[s.entity]?.attributes.device_class ?? ""));
    const deviceClass = stacked
      ? classes.size === 1
        ? [...classes][0]
        : ""
      : (entity?.attributes.device_class ?? "");
    const name =
      this._config.name ||
      (stacked ? series.map((_, i) => this._seriesName(i)).join(" + ") : undefined) ||
      entity?.attributes.friendly_name ||
      (mode === "solar" ? this._t("energy_solar_default_name") : this._config.entity);
    const icon =
      this._config.icon ||
      (mode === "solar"
        ? DEFAULT_SOLAR_ICON
        : (ENERGY_ICON_BY_DEVICE_CLASS[deviceClass ?? ""] ??
          DEFAULT_ENERGY_ICON));
    const period = this._config.period ?? "day";
    const subtitle =
      this._config.subtitle ||
      (mode === "solar"
        ? this._t("energy_subtitle_solar")
        : period === "hour"
          ? this._t("energy_subtitle_hours").replace(
              "{hours}",
              String(this._config.hours ?? DEFAULT_ENERGY_HOURS),
            )
          : period === "month"
            ? this._t("energy_subtitle_months").replace(
                "{months}",
                String(this._config.months ?? DEFAULT_ENERGY_MONTHS),
              )
            : localizeCount("energy_subtitle_days", this._config.days ?? DEFAULT_ENERGY_DAYS, this._language, {
                days: this._config.days ?? DEFAULT_ENERGY_DAYS,
              }));

    const accentColor = this._config.accent_color
      ? resolveThemeColor(this._config.accent_color)
      : DEFAULT_ENERGY_ACCENT;
    const tintPercent = mode === "solar" ? ENERGY_SOLAR_BAR_TINT_PERCENT : ENERGY_BAR_TINT_PERCENT;
    const tintColorCss = this._config.bar_tint_color
      ? resolveThemeColor(this._config.bar_tint_color)
      : tintOn(this, accentColor, this._config.accent_opacity, tintPercent);
    // The highlighted bar is a bare fill, so it needs the solid-fill rule
    // rather than the tint one — otherwise it lands below its own neighbours
    // in a light theme.
    const currentBarCss = fillColor(this, accentColor);
    const outlineOpacity =
      period === "month" ? ENERGY_PROJECTION_OUTLINE_OPACITY : ENERGY_FORECAST_OUTLINE_OPACITY;
    const outlineColorCss = tintOn(this, accentColor, this._config.accent_opacity, outlineOpacity);
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(
      this._config,
    );

    const radius = resolveCornerRadius(
      this._config.radius ?? DEFAULT_ENERGY_RADIUS,
      this._config.corners,
    );

    let values: BarValue[];
    let hasForecast = false;
    if (mode === "solar") {
      const solarBars = this._buildSolarBars();
      values = solarBars.bars;
      hasForecast = solarBars.hasForecast;
    } else if (period === "month") {
      values = this._buildMonthBars();
    } else {
      values = this._buildBars(stacked ? 0 : this._currentValue(entity!));
    }
    if (stacked) {
      values = this._stackBars(values);
      // The month comparison reads the running month from here; not reactive
      // on purpose, this is derived while rendering.
      if (period === "month") this._stackMonthCurrent = values[values.length - 1].value;
    }

    const geometry =
      period === "month"
        ? {
            maxHeight: ENERGY_MONTH_BAR_MAX_HEIGHT,
            minHeight: ENERGY_MONTH_BAR_MIN_HEIGHT,
            gap: ENERGY_MONTH_BAR_GAP,
            radius: ENERGY_MONTH_BAR_RADIUS,
          }
        : { maxHeight: BAR_MAX_HEIGHT, minHeight: BAR_MIN_HEIGHT, gap: 6, radius: 9 };

    // Everything is read in kWh, whatever the meter counts in; the label too.
    const own = entity?.attributes.unit_of_measurement as string | undefined;
    const unit = this._config?.unit || (stack ? stack.unit : own && !isEnergyUnit(own) ? own : "kWh");
    const barExtent = (v: BarValue): number =>
      v.isFuture
        ? (v.forecastValue ?? 0)
        : v.isCurrent
          ? Math.max(v.value, v.forecastValue ?? 0)
          : v.value;
    // Floor is only to avoid dividing by zero when every bar is 0 — must stay
    // far below any real value. A literal "1" here silently caps the scale
    // for entities whose typical values are well under 1 (e.g. kWh per hour
    // for a small solar setup), making every bar render at a fraction of the
    // available height regardless of how tall it should actually be.
    const maxValue = Math.max(0.001, ...values.map(barExtent));
    // The optional y-axis: round values at the heights the bars use for
    // them, which start from the bars' minimum height rather than from 0.
    // Nothing to scale (every bar 0) gets no axis; ticks finer than the
    // number format would print the same label twice, so those go too.
    const rawTicks =
      this._config.y_axis === true && maxValue > 0.001 ? [0, ...niceTicks(0, maxValue, 3).filter((t) => t > 0)] : [];
    const yTicks = rawTicks.filter((t, i) => i === 0 || this._formatNumber(t) !== this._formatNumber(rawTicks[i - 1]));
    const tickBottom = (t: number) => (t === 0 ? 0 : geometry.minHeight + (geometry.maxHeight - geometry.minHeight) * (t / maxValue));
    const tickLabels = yTicks.length > 1 ? yTicks.map((t) => this._formatNumber(t)) : [];
    if (tickLabels.length === 0) yTicks.length = 0;
    // Wide enough for the longest number, so the bars start at one place;
    // the unit sits small above the top number rather than widening it.
    const yAxisWidth = yTicks.length
      ? Math.max(...tickLabels.map((l) => l.length * ENERGY_Y_AXIS_CHAR_PX), String(unit).length * ENERGY_Y_AXIS_UNIT_CHAR_PX) + ENERGY_Y_AXIS_GAP_PX
      : 0;
    const showValueRow =
      mode === "solar" || period === "month"
        ? false
        : period === "hour"
          ? values.length <= ENERGY_DENSE_BAR_THRESHOLD
          : !!this._config.show_values && values.length <= ENERGY_DENSE_BAR_THRESHOLD;

    const currentValue =
      mode === "solar"
        ? values.reduce((sum, v) => sum + (v.isFuture ? 0 : v.value), 0)
        : (values[values.length - 1]?.value ?? 0);
    const forecastDayTotal =
      mode === "solar" && hasForecast
        ? values.reduce((sum, v) => sum + Math.max(v.value, v.forecastValue ?? 0), 0)
        : undefined;

    // Divide by the count of months actually backed by statistics, not the
    // full configured window — otherwise a recently added entity's average
    // stays diluted by zero-filled pre-existence months for up to a year.
    const monthAverage =
      period === "month" && this._monthRealCount > 0
        ? this._monthCompletedValues.reduce((a, b) => a + b, 0) / this._monthRealCount
        : undefined;

    const betterColor = this._config.comparison_better_color
      ? resolveThemeColor(this._config.comparison_better_color)
      : ENERGY_MONTH_COMPARISON_BETTER_COLOR;
    const worseColor = this._config.comparison_worse_color
      ? resolveThemeColor(this._config.comparison_worse_color)
      : ENERGY_MONTH_COMPARISON_WORSE_COLOR;

    const monthComparison = (() => {
      if (period !== "month" || this._config.show_comparison === false) return undefined;
      const previousMonth = this._monthCompletedValues[this._monthCompletedValues.length - 1];
      if (!previousMonth) return undefined;
      const soFar = stacked ? this._stackMonthCurrent : this._monthCurrentValue;
      const compareValue = this._config.show_projection !== false ? this._monthProjection(soFar) : soFar;
      const percent = ((compareValue - previousMonth) / previousMonth) * 100;
      const higherIsBetter = mode === "solar" || !!this._config.higher_is_better;
      const isMore = percent > 0;
      const isBetter = higherIsBetter ? isMore : !isMore;
      const prevMonthDate = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
      const prevMonthName = new Intl.DateTimeFormat(this._language, { month: "short" }).format(
        prevMonthDate,
      );
      return {
        percent: Math.round(Math.abs(percent)),
        isMore,
        color: isBetter ? betterColor : worseColor,
        prevMonthName,
      };
    })();

    // Same "vs previous period" + "N-period average" pattern as month mode,
    // one level down: vs yesterday, and the average of the past
    // ENERGY_SOLAR_COMPARISON_DAYS days (today itself isn't included in
    // either — it's still running).
    const solarAverage =
      mode === "solar" && this._solarPastDays.length > 0
        ? this._solarPastDays.reduce((a, b) => a + b, 0) / this._solarPastDays.length
        : undefined;

    const solarComparison = (() => {
      if (mode !== "solar" || this._config.show_comparison === false) return undefined;
      const yesterday = this._solarPastDays[this._solarPastDays.length - 1];
      if (!yesterday) return undefined;
      // Without a forecast half a day would be held against a whole one: at
      // noon every day read "50 % below yesterday".
      const dayOver = this.hass?.states["sun.sun"]?.state === "below_horizon" && new Date().getHours() >= 12;
      if (forecastDayTotal === undefined && !dayOver) return undefined;
      const compareValue = forecastDayTotal ?? currentValue;
      const percent = ((compareValue - yesterday) / yesterday) * 100;
      const isMore = percent > 0;
      return {
        percent: Math.round(Math.abs(percent)),
        isMore,
        color: isMore ? betterColor : worseColor,
      };
    })();

    // month/solar comparison+average are mutually exclusive (a card is
    // either in month-bar mode or solar-day mode, never both) — unify them
    // into one shape so the markup below doesn't need to branch twice.
    const activeComparison = monthComparison
      ? {
          ...monthComparison,
          moreKey: "energy_month_chip_more" as TranslationKey,
          lessKey: "energy_month_chip_less" as TranslationKey,
          monthName: monthComparison.prevMonthName as string | undefined,
        }
      : solarComparison
        ? {
            ...solarComparison,
            moreKey: "energy_solar_chip_more" as TranslationKey,
            lessKey: "energy_solar_chip_less" as TranslationKey,
            monthName: undefined as string | undefined,
          }
        : undefined;
    const activeAverage = monthAverage ?? solarAverage;

    const currentMonthName =
      period === "month"
        ? new Intl.DateTimeFormat(this._language, { month: "long" }).format(new Date())
        : "";

    // The glyph sits on this well, not on the card, so its contrast has to be
    // measured against the well.
    const iconWellCss = tintOn(this, accentColor, this._config.accent_opacity, TINT.container);
    const cssVars = buildCssVars({
      "m3p-accent": accentColor,
      "m3p-icon-color": foregroundOn(accentColor, iconWellCss, 3, this),
      "m3p-icon-bg": iconWellCss,
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "bar-max-height": `${geometry.maxHeight}px`,
      "bar-gap": `${geometry.gap}px`,
      "bar-count": String(values.length),
      "bar-radius": `${geometry.radius}px`,
      // Fills keep the accent; these twins carry it where it is text.
      ...foregroundVars(this, {
        "m3p-accent": accentColor,
      }),
    });

    // Folded, the line says what the figure beside it covers.
    const foldedLine =
      mode === "solar" && forecastDayTotal !== undefined
        ? this._t("energy_solar_expected").replace("{value}", foldNumber(forecastDayTotal, this._language)).replace("{unit}", unit)
        : mode !== "solar" && period === "month"
          ? currentMonthName.charAt(0).toLocaleUpperCase(this._language) + currentMonthName.slice(1)
          : this._t(mode !== "solar" && period === "hour" ? "fold_this_hour" : "waste_today");

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)} ${shouldAnimate(this._config?.animation) ? "" : "no-animations"} ${yAxisWidth ? "with-y" : ""}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}${yAxisWidth ? ` --y-axis-w: ${yAxisWidth}px;` : ""}`}
        >
          ${renderCardHeader({
            icon,
            name,
            subtitle: this._fold.folded ? foldedLine : subtitle,
            // A stacked card has no one sensor to open; its legend does that.
            onClick: !stacked && this._config.entity
              ? () => openEntityDetail(this, this._config!.entity!)
              : undefined,
            right: this._fold.right(this._fold.folded ? foldReading(foldNumber(currentValue, this._language), unit) : html`
              <div class="current-value">
                <div class="current-number" data-fold-part="reading">${this._formatNumber(currentValue)}</div>
                <div class="current-unit">
                  ${mode === "solar"
                    ? forecastDayTotal !== undefined
                      ? this._t("energy_solar_expected")
                          .replace("{value}", this._formatNumber(forecastDayTotal))
                          .replace("{unit}", unit)
                      : `${unit} ${this._t("energy_today_suffix")}`
                    : period === "month"
                      ? `${unit} ${this._t("energy_month_suffix").replace("{month}", currentMonthName)}`
                      : html`
                          ${unit}
                          ${period === "hour"
                            ? this._t("energy_hour_suffix")
                            : this._t("energy_today_suffix")}
                        `}
                </div>
              </div>
            `, String(name)),
          })}
          ${this._fold.folded
            ? nothing
            : html`

          ${stacked && this._config.show_legend !== false ? this._renderSeriesLegend(unit) : nothing}

          ${activeComparison || activeAverage !== undefined
            ? html`
                <div class="comparison-row">
                  ${activeComparison
                    ? html`
                        <div
                          class="comparison-chip"
                          style=${`color: ${tintInk(this, activeComparison.color, this._config.comparison_tint_opacity, TINT.medium)}; background: ${tintOn(this, activeComparison.color, this._config.comparison_tint_opacity, TINT.medium)};`}
                        >
                          <ha-icon
                            icon=${activeComparison.isMore ? "mdi:arrow-up" : "mdi:arrow-down"}
                          ></ha-icon>
                          <span>
                            ${this._t(
                              activeComparison.isMore ? activeComparison.moreKey : activeComparison.lessKey,
                            )
                              .replace("{value}", String(activeComparison.percent))
                              .replace("{month}", activeComparison.monthName ?? "")}
                          </span>
                        </div>
                      `
                    : nothing}
                  ${activeAverage !== undefined
                    ? html`
                        <div class="comparison-chip neutral">
                          <span
                            >${this._t("energy_month_chip_average")
                              .replace("{value}", this._formatNumber(activeAverage))
                              .replace("{unit}", unit)}</span
                          >
                        </div>
                      `
                    : nothing}
                </div>
              `
            : nothing}

          ${showValueRow
            ? html`
                <div class="values-row">
                  ${values.map(
                    (v) => html`
                      <div class="bar-value ${v.isCurrent ? "current" : ""}">
                        ${this._formatNumber(v.value)}
                      </div>
                    `,
                  )}
                </div>
              `
            : nothing}

          <div class="bars-row ${this._loading ? "loading" : ""}">
            ${yTicks.map(
              (t, i) => html`
                <div class="y-line" style=${`bottom: ${tickBottom(t).toFixed(1)}px;`}></div>
                <div class="y-label" style=${`bottom: ${tickBottom(t).toFixed(1)}px;`}>${tickLabels[i]}</div>
              `,
            )}
            ${yTicks.length
              ? html`<div class="y-label y-unit" style=${`bottom: ${(tickBottom(yTicks[yTicks.length - 1]) + ENERGY_Y_AXIS_UNIT_RISE_PX).toFixed(1)}px;`}>${unit}</div>`
              : nothing}
            ${period === "month" && this._config.show_average !== false && monthAverage !== undefined
              ? html`
                  <div
                    class="average-line"
                    style=${`bottom: ${((monthAverage / maxValue) * geometry.maxHeight).toFixed(1)}px;`}
                  ></div>
                `
              : nothing}
            ${values.map((v, i) => {
              const targetHeight =
                geometry.minHeight + (geometry.maxHeight - geometry.minHeight) * (v.value / maxValue);
              const heightPx = this._revealed ? targetHeight : geometry.minHeight;
              const growDelay = this._staggerActive ? i * 30 : 0;
              const active = this._activeBarIndex === i;

              const remainder =
                v.forecastValue !== undefined ? Math.max(0, v.forecastValue - v.value) : 0;
              // Floor forecast-only bars at the same minHeight as actual bars —
              // otherwise a small (but non-zero) forecast rounds down to a few
              // px tall, which with the bar's border-radius reads as a dot
              // instead of a bar (hard to tell it's "some forecast" at a glance).
              const remainderHeight = Math.max(
                geometry.minHeight,
                geometry.maxHeight * (remainder / maxValue),
              );
              const remainderHeightPx = this._revealed && remainder > 0 ? remainderHeight : 0;

              const bubbleValue = v.isFuture ? (v.forecastValue ?? 0) : v.value;
              const barLabel = v.segments
                ? `${v.label}: ${[
                    ...v.segments.map((s, k) => `${this._seriesName(k)} ${this._formatNumber(s)} ${unit}`),
                    `${this._t("energy_total")} ${this._formatNumber(v.value)} ${unit}`,
                  ].join(", ")}`
                : `${this._formatNumber(bubbleValue)} ${unit}`;

              return html`
                <div
                  class="bar-col m3-no-state"
                  role="button"
                  tabindex="0"
                  aria-label=${barLabel}
                  @keydown=${activateOnKey(() => this._handleBarTap(i))}
                >
                  ${active
                    ? v.segments
                      ? this._renderBreakdown(v, unit)
                      : html`
                          <div class="value-bubble">${this._formatNumber(bubbleValue)} ${unit}</div>
                        `
                    : nothing}
                  ${remainder > 0
                    ? html`
                        <div
                          class="bar-outline"
                          style=${`height: ${remainderHeightPx.toFixed(1)}px; border-color: ${outlineColorCss}; --grow-delay: ${growDelay}ms;`}
                          @click=${() => this._handleBarTap(i)}
                        ></div>
                      `
                    : nothing}
                  ${v.isFuture
                    ? nothing
                    : v.segments
                      ? this._renderStackBar(v, i, heightPx, growDelay, geometry.maxHeight)
                      : html`
                        <div
                          class="bar ${v.isCurrent ? "current" : ""} ${active ? "active" : ""}"
                          style=${`height: ${heightPx.toFixed(1)}px; background: ${v.isCurrent ? currentBarCss : tintColorCss}; --grow-delay: ${growDelay}ms;`}
                          @click=${() => this._handleBarTap(i)}
                        ></div>
                      `}
                </div>
              `;
            })}
          </div>

          <div class="labels-row">
            ${values.map(
              (v) => html`
                <div class="day-label ${v.isCurrent ? "current" : ""}">
                  ${v.showLabel ? v.label : ""}
                </div>
              `,
            )}
          </div>

          ${mode === "solar" && hasForecast && this._config.show_legend !== false
            ? html`
                <div class="legend">
                  <div class="legend-chip">
                    <span class="legend-swatch solid"></span>
                    <span>${this._t("energy_legend_generated")}</span>
                  </div>
                  <div class="legend-chip">
                    <span class="legend-swatch outline" style=${`border-color: ${outlineColorCss};`}></span>
                    <span>${this._t("energy_legend_forecast")}</span>
                  </div>
                </div>
              `
            : nothing}
              `}
        </div>
      </ha-card>
    `;
  }

  private _renderStackBar(v: BarValue, index: number, heightPx: number, growDelay: number, maxHeight: number) {
    const shown = v.segments!.filter((s) => s > 0).length;
    // Tall enough for every part to show, however small its share.
    const floor = shown * ENERGY_STACK_SEGMENT_MIN_HEIGHT + Math.max(0, shown - 1) * ENERGY_STACK_SEGMENT_GAP;
    const height = this._revealed ? Math.min(maxHeight, Math.max(heightPx, floor)) : heightPx;
    return html`
      <div
        class="bar stack ${v.isCurrent ? "current" : ""} ${this._activeBarIndex === index ? "active" : ""} ${shown ? "" : "empty"}"
        style=${`height: ${height.toFixed(1)}px; --grow-delay: ${growDelay}ms;`}
        @click=${() => this._handleBarTap(index)}
      >
        ${v.segments!.map((s, k) => {
          if (s <= 0) return nothing;
          const color = this._seriesColor(k);
          // The same rule as a single bar: solid while running, tinted once past.
          const fill = v.isCurrent ? fillColor(this, color) : tintOn(this, color, undefined, ENERGY_STACK_TINT_PERCENT);
          return html`<div class="segment" style=${`flex-grow: ${(s / v.value).toFixed(4)}; background: ${fill};`}></div>`;
        })}
      </div>
    `;
  }

  // Listed top to bottom in the order the bar is stacked. It sits over its own
  // column rather than above it, so a long list stays inside the card.
  private _renderBreakdown(v: BarValue, unit: string) {
    return html`
      <div class="value-bubble breakdown">
        ${v.segments!.map((_, k) => k).reverse().map(
          (k) => html`
            <div class="breakdown-row">
              <span class="series-swatch" style=${`background: ${fillColor(this, this._seriesColor(k))};`}></span>
              <span class="series-name">${this._seriesName(k)}</span>
              <span>${this._formatNumber(v.segments![k])}</span>
            </div>
          `,
        )}
        <div class="breakdown-row total">
          <span class="series-name">${this._t("energy_total")}</span>
          <span>${this._formatNumber(v.value)} ${unit}</span>
        </div>
      </div>
    `;
  }

  private _renderSeriesLegend(unit: string) {
    const current = this._currentSegments();
    return html`
      <div class="series-legend">
        ${energySeries(this._config).map((s, i) => {
          const value = current[i] === undefined ? "–" : this._formatNumber(current[i]!);
          const open = () => this.hass?.states[s.entity] && openEntityDetail(this, s.entity);
          return html`
            <div
              class="series-item m3-no-state"
              role="button"
              tabindex="0"
              aria-label=${`${this._seriesName(i)}: ${value} ${unit}`}
              @click=${open}
              @keydown=${activateOnKey(open)}
            >
              <span class="series-swatch" style=${`background: ${fillColor(this, this._seriesColor(i))};`}></span>
              <span class="series-name">${this._seriesName(i)}</span>
              <span class="series-value">${value}</span>
            </div>
          `;
        })}
      </div>
    `;
  }

  private _formatNumber(value: number): string {
    return formatNumber(this._language, value, { maximumFractionDigits: 2 });
  }

  static styles = [
    cardFoldStyles,
    glassCardStyles,
    cardHeaderStyles,
    css`
      .current-value {
        flex-shrink: 0;
        text-align: right;
      }

      .current-number {
        font-size: calc(22px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.1;
        color: var(--m3p-accent-fg, var(--m3p-accent));
      }

      .current-unit {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.65, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text);
      }

      .values-row {
        display: flex;
        gap: var(--bar-gap, 6px);
        margin-bottom: 2px;
      }

      .bar-value {
        flex: 1;
        min-width: 0;
        text-align: center;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1) * 0.85));
        color: var(--m3p-text);
        opacity: max(0.55, var(--m3-quiet-min, 0));
        letter-spacing: -0.02em;
        white-space: nowrap;
      }

      .bar-value.current {
        font-weight: 700;
        opacity: 1;
        color: var(--m3p-accent-fg, var(--m3p-accent));
      }

      /* The optional y-axis takes a column on the left of every bar row, so
         values, bars and labels stay above one another. */
      .with-y .values-row,
      .with-y .bars-row,
      .with-y .labels-row {
        padding-left: var(--y-axis-w);
      }
      .with-y .average-line {
        left: var(--y-axis-w);
      }
      .y-line {
        position: absolute;
        left: var(--y-axis-w);
        right: 0;
        border-top: 1px dashed color-mix(in srgb, var(--primary-text-color) 14%, transparent);
        pointer-events: none;
      }
      .y-label {
        position: absolute;
        left: 0;
        width: calc(var(--y-axis-w) - ${ENERGY_Y_AXIS_GAP_PX}px);
        transform: translateY(50%);
        text-align: right;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: 1;
        white-space: nowrap;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        font-variant-numeric: tabular-nums;
        pointer-events: none;
      }
      .y-unit {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: 0.8;
      }

      .bars-row {
        position: relative;
        display: flex;
        align-items: flex-end;
        gap: var(--bar-gap, 6px);
        height: var(--bar-max-height, 90px);
        transition: opacity 0.3s ease;
      }

      .bars-row.loading {
        opacity: 0.35;
      }

      .average-line {
        position: absolute;
        left: 0;
        right: 0;
        border-top: 1.5px dashed color-mix(in srgb, var(--primary-text-color) 28%, var(--ha-card-background, var(--card-background-color)));
        pointer-events: none;
      }

      .comparison-row {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }

      .comparison-chip {
        display: flex;
        align-items: center;
        gap: 5px;
        height: 28px;
        padding: 0 10px;
        border-radius: 14px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
      }

      .comparison-chip.neutral {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-secondary-text);
      }

      .comparison-chip ha-icon {
        --mdc-icon-size: 14px;
      }

      .bar-col {
        flex: 1;
        min-width: 0;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        align-items: stretch;
        position: relative;
      }

      .bar-col:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
        border-radius: 4px;
      }

      .bar {
        border-radius: var(--bar-radius, 9px);
        min-height: 8px;
        transition:
          height 0.35s cubic-bezier(0.2, 0, 0, 1) var(--grow-delay, 0ms),
          border-radius 0.2s cubic-bezier(0.2, 0, 0, 1),
          filter 0.2s cubic-bezier(0.2, 0, 0, 1);
        cursor: pointer;
      }

      .bar.active {
        border-radius: calc(var(--bar-radius, 9px) - 3px);
        filter: brightness(1.3);
      }

      .card-inner.no-animations .bar,
      .card-inner.no-animations .bar-outline {
        transition: none;
      }

      .bar-outline {
        box-sizing: border-box;
        /* Deliberately smaller than the solid bar's radius: at the short
           heights forecast-only bars are usually rendered at, a 9px radius
           rounds the whole shape into a circle/pill, which reads as a dot
           rather than a bar and hides how tall (i.e. how much forecast) it
           actually is. */
        border-radius: 4px;
        border: 1.5px dashed transparent;
        min-height: 0;
        background: transparent;
        cursor: pointer;
        transition: height 0.35s cubic-bezier(0.2, 0, 0, 1) var(--grow-delay, 0ms);
      }

      .bar.stack {
        display: flex;
        flex-direction: column-reverse;
        gap: ${ENERGY_STACK_SEGMENT_GAP}px;
        overflow: hidden;
      }
      .bar.stack.empty {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 10%), transparent);
      }
      .segment {
        flex-basis: 0;
        flex-shrink: 1;
        min-height: ${ENERGY_STACK_SEGMENT_MIN_HEIGHT}px;
      }

      .series-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 14px;
        margin-bottom: 8px;
      }
      .series-item,
      .breakdown-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .series-item {
        max-width: 100%;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text);
        cursor: pointer;
      }
      .series-item:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
        border-radius: 4px;
      }
      .series-swatch {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        flex-shrink: 0;
      }
      .series-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .series-value {
        font-weight: 700;
        color: var(--m3p-text);
      }
      .value-bubble.breakdown {
        bottom: 0;
        max-width: 75cqi;
      }
      .breakdown-row .series-name {
        flex: 1;
      }
      .breakdown-row.total {
        justify-content: space-between;
        gap: 12px;
        font-weight: 700;
      }

      .value-bubble {
        position: absolute;
        bottom: calc(100% + 6px);
        left: 50%;
        transform: translateX(-50%);
        white-space: nowrap;
        padding: 3px 8px;
        border-radius: 8px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--m3p-text);
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), var(--card-background-color, #1c1c1c) 88%);
        pointer-events: none;
        z-index: 1;
      }

      .labels-row {
        display: flex;
        gap: var(--bar-gap, 6px);
      }

      .day-label {
        flex: 1;
        text-align: center;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.6, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text);
        white-space: nowrap;
        min-width: 0;
        display: flex;
        justify-content: center;
        /* Dense layouts (e.g. a full 24h solar axis) give each column only a
           few px — too narrow even for a 2-digit hour. Labels only show every
           few hours though, so neighboring columns are usually empty; let
           the text overflow into them instead of ellipsizing to "1…". */
        overflow: visible;
        text-overflow: clip;
      }

      .day-label.current {
        font-weight: 700;
        opacity: 1;
        color: var(--m3p-text);
      }

      .legend {
        display: flex;
        justify-content: center;
        gap: 16px;
        margin-top: 10px;
      }

      .legend-chip {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text);
      }

      .legend-swatch {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        flex-shrink: 0;
      }

      .legend-swatch.solid {
        background: var(--m3p-accent);
      }

      .legend-swatch.outline {
        box-sizing: border-box;
        background: transparent;
        border: 1.5px dashed transparent;
      }

      /* Safari gained color-mix() in 16.2, and an iPod touch 7 or an iPad Air 2
         stops at iOS 15. A plain declaration before each mix cannot serve as the
         fallback: every one of them contains var(), which defers the check until
         after substitution, where failure yields unset rather than the previous
         declaration — the tint did not fade, the fill disappeared entirely. This
         block is the one those browsers alone can see; the tint is what it gives
         up. Backticks are not allowed in here: this is a css template literal. */
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .comparison-chip.neutral {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .value-bubble {
          background: var(--card-background-color, #1c1c1c);
        }
      }

      /* Half a phone's width. */
      .card-inner {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner .m3-header {
          flex-wrap: wrap;
          row-gap: 6px;
        }
        .card-inner .m3-header .m3-text-block {
          flex: 1 1 calc(100% - 56px);
        }
        .card-inner .m3-header > .current-value, .card-inner .m3-fold-right {
          flex: 1 1 100%;
        }
        .card-inner .m3-fold-right .current-value {
          flex: 1;
        }
        .card-inner .current-value {
          display: flex;
          align-items: baseline;
          gap: 6px;
          text-align: left;
        }
        .card-inner .values-row, .card-inner .bars-row, .card-inner .labels-row {
          gap: min(var(--bar-gap, 6px), 30cqi / var(--bar-count, 8));
        }
        /* No column is wide enough for its number; a tap still shows it. */
        .card-inner .values-row {
          display: none;
        }
      }
      `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-energy-card": M3EnergyCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-energy-card",
  name: "M3 Energy Card",
  description:
    "Energy per day or hour as bars, or the solar day with its forecast.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
