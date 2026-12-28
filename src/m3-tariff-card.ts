import { AxisLabels, TipInside } from "./shared/chart-fit";
import { TINT } from "./shared/tokens";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { foldReading } from "./shared/folded-row";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { uses12Hour } from "./shared/ha-time";
import { LitElement, html, css, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3TariffCardConfig,
  TariffEntryConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_TARIFF_BASE,
  DEFAULT_TARIFF_HISTORY_DAYS,
  DEFAULT_TARIFF_ICON,
  DEFAULT_TARIFF_RADIUS,
  TARIFF_REFRESH_MS,
  resolveCornerRadius,
} from "./const";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, onLightSurface, resolveCommonColors, resolveThemeColor, tintOn } from "./shared/color-config";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { isReducedMotion, shouldAnimate } from "./shared/animation";
import { localize, type TranslationKey } from "./localize";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { formatNumber } from "./shared/formatting";
import { formatCurrencyParts } from "./shared/pricing";
import { cachedStatsCall, fetchBucketSeries, fetchDaySeries, localDayKey } from "./shared/ha-statistics";
import {
  bucketLabel,
  bucketOf,
  bucketsOf,
  followEnergyPeriod,
  periodFor,
  periodLabel as energyPeriodLabel,
  type EnergyPeriod,
} from "./shared/energy-period";
import { activeFromSchedule, savingsPercent, sharesOf, tariffFromState, tariffTones } from "./shared/tariff";

console.info(
  `%c M3-TARIFF-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/** One tariff on one day: kWh and cost, undefined where not known. */
interface DayCell {
  kwh?: number;
  cost?: number;
}

interface Loaded {
  /** day key → per-tariff cells. */
  days: Map<string, DayCell[]>;
  /** With collection_key (#111): the selected period at the usage graph's resolution. */
  buckets?: { period: EnergyPeriod; starts: Date[]; cells: DayCell[][] };
}

/** One bar of the history. */
interface Column {
  label: string;
  /** The bar's name for the tooltip and screen readers. */
  name: string;
  cells: DayCell[];
  current: boolean;
}


/** Calendar days, not 24 hours: the days the clock changes have 23 and 25. */
function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function periodStart(period: "day" | "week" | "month", now: Date): Date {
  const d = startOfDay(now);
  if (period === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (period === "month") d.setDate(1);
  return d;
}

/**
 * Electricity use and cost split over two or more tariffs (#56: the French
 * Heures Pleines / Heures Creuses, but any number). The active tariff comes
 * from an entity or a schedule; consumption from each tariff's meter in the
 * long-term statistics; cost from a cost entity where one is given, else
 * kWh × price, with a price entity's daily mean.
 */
@customElement("m3-tariff-card")
export class M3TariffCard extends TemplatedCard(LitElement) implements LovelaceCard {
  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-tariff-folded", () => false);
  protected readonly _axisLabels = new AxisLabels(this, ".hist-bars", ".hist-label");
  protected readonly _tipInside = new TipInside(this, ".tip");

  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3TariffCardConfig;
  @state() private _data?: Loaded;
  @state() private _tip?: number;
  @state() private _now = Date.now();
  private _fetchKey?: string;
  private _timer?: number;
  /** The period from a date selection, with `collection_key` (#111). */
  @state() private _linked?: EnergyPeriod;
  private _follow?: { stop: () => void };

  public setConfig(config: M3TariffCardConfig): void {
    this._fold.configure(config, foldKey(config));
    if (!config || !Array.isArray(config.tariffs) || config.tariffs.length < 1) {
      return this.askFor("sensor");
    }
    if (this._config?.collection_key !== config.collection_key) {
      this._follow?.stop();
      this._follow = undefined;
      this._linked = undefined;
    }
    this._config = config;
    this._fetchKey = undefined;
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-tariff-card-editor"));
    return document.createElement("m3-tariff-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3TariffCardConfig {
    return {
      type: "custom:m3-tariff-card",
      tariffs: [
        { name: "Peak", short: "HP", energy: "", price: 0.25 },
        { name: "Off-peak", short: "HC", energy: "", price: 0.18 },
      ],
      glass_background: true,
    };
  }

  public getCardSize(): number {
    return 6;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._timer = window.setInterval(() => {
      this._now = Date.now();
      this._fetchKey = undefined;
    }, TARIFF_REFRESH_MS);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._timer) window.clearInterval(this._timer);
    this._follow?.stop();
    this._follow = undefined;
  }

  /**
   * collection_key (#111): the period follows a date selection — an M3 energy
   * usage card with the same key, or Home Assistant's own energy date picker
   * for that collection — instead of `period`.
   */
  private _attach(): void {
    const key = this._config?.collection_key;
    if (!key || this._follow || !this.hass) return;
    const follow = followEnergyPeriod(
      (this.hass as unknown as { connection?: unknown }).connection,
      key,
      () => periodFor(this._config?.period ?? "day", new Date()),
      (p) => {
        this._linked = p;
        this._tip = undefined;
      },
    );
    this._follow = follow;
    this._linked = follow.period;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate?.(changed);
    this._attach();
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _tariffs(): TariffEntryConfig[] {
    return this._config?.tariffs ?? [];
  }

  private get _currency(): string {
    return this._config?.currency || ((this.hass?.config as { currency?: string } | undefined)?.currency ?? "EUR");
  }

  // ---- data ----------------------------------------------------------------

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (!changed.has("hass") || changed.size > 1) return true;
    const prev = changed.get("hass") as HomeAssistant | undefined;
    const hass = this.hass;
    if (!prev || !hass) return true;
    if (prev.locale !== hass.locale || prev.themes !== hass.themes || prev.language !== hass.language) return true;
    const ids = [
      this._config?.active_tariff,
      this._config?.active_until,
      ...this._tariffs.flatMap((t) => [t.energy, typeof t.price === "string" ? t.price : undefined, t.cost]),
    ];
    return ids.some((id) => id && prev.states[id] !== hass.states[id]);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._maybeFetch();
  }

  /**
   * The statistics change once an hour at most; they are fetched when the
   * config or the day changes and on the refresh timer, never per state tick.
   */
  private _maybeFetch(): void {
    if (!this.hass || !this._config) return;
    const linked = this._linked ? [this._linked.kind, this._linked.start.getTime()] : undefined;
    const key = JSON.stringify([this._config.tariffs, this._config.period, this._config.history_days, localDayKey(new Date(this._now)), this._now, linked]);
    if (key === this._fetchKey) return;
    this._fetchKey = key;
    void this._fetch();
  }

  private async _fetchMean(entityId: string, start: Date, end: Date): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    try {
      const res = await cachedStatsCall<Record<string, { start: string | number; mean?: number }[]>>(this.hass!, {
        type: "recorder/statistics_during_period",
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        statistic_ids: [entityId],
        period: "day",
        types: ["mean"],
      });
      for (const row of res?.[entityId] ?? []) {
        if (typeof row.mean === "number") out.set(localDayKey(new Date(row.start)), row.mean);
      }
    } catch {
      // No statistics for the price: the current price is used instead.
    }
    return out;
  }

  private async _fetch(): Promise<void> {
    const hass = this.hass;
    const cfg = this._config;
    if (!hass || !cfg) return;
    if (this._linked) return this._fetchLinked(this._linked);
    const now = new Date();
    const historyDays = cfg.history_days ?? DEFAULT_TARIFF_HISTORY_DAYS;
    const histStart = addDays(startOfDay(now), -(historyDays - 1));
    const start = new Date(Math.min(histStart.getTime(), periodStart(cfg.period ?? "day", now).getTime()));
    const perTariff = await Promise.all(
      this._tariffs.map(async (t) => {
        const [energy, cost, price] = await Promise.all([
          t.energy ? fetchDaySeries(hass, [t.energy], start, now, "change", true) : Promise.resolve(new Map<string, number>()),
          t.cost ? fetchDaySeries(hass, [t.cost], start, now, "change", false) : Promise.resolve(undefined),
          typeof t.price === "string" ? this._fetchMean(t.price, start, now) : Promise.resolve(undefined),
        ]);
        return { energy, cost, price };
      }),
    );
    const days = new Map<string, DayCell[]>();
    for (let d = new Date(start); d <= now; d = addDays(d, 1)) {
      const key = localDayKey(d);
      days.set(
        key,
        this._tariffs.map((t, i) => {
          const kwh = perTariff[i].energy.get(key);
          const costStat = perTariff[i].cost?.get(key);
          if (costStat !== undefined) return { kwh, cost: costStat };
          const price = perTariff[i].price?.get(key) ?? this._currentPrice(t);
          return { kwh, cost: kwh !== undefined && price !== undefined ? kwh * price : undefined };
        }),
      );
    }
    // A date selection may have come in while this loaded: it wins.
    if (this._linked) return;
    this._data = { days };
  }

  /** The selected period, bucket by bucket (#111): hours of a day, days of a week or month, months of a year. */
  private async _fetchLinked(p: EnergyPeriod): Promise<void> {
    const hass = this.hass!;
    const unit = bucketOf(p.kind);
    const starts = bucketsOf(p);
    const now = new Date();
    const end = p.end < now ? p.end : now;
    const perTariff = await Promise.all(
      this._tariffs.map(async (t) => {
        const [energy, cost, price] = await Promise.all([
          t.energy ? fetchBucketSeries(hass, [t.energy], starts, end, unit, "change", true) : Promise.resolve(starts.map(() => undefined)),
          t.cost ? fetchBucketSeries(hass, [t.cost], starts, end, unit, "change", false) : Promise.resolve(undefined),
          typeof t.price === "string" ? fetchBucketSeries(hass, [t.price], starts, end, unit, "mean", false) : Promise.resolve(undefined),
        ]);
        return { energy, cost, price };
      }),
    );
    // A newer selection may have come in while this one loaded.
    if (this._linked !== p) return;
    const cells = starts.map((_s, b) =>
      this._tariffs.map((t, i): DayCell => {
        const kwh = perTariff[i].energy[b];
        const costStat = perTariff[i].cost?.[b];
        if (costStat !== undefined) return { kwh, cost: costStat };
        const price = perTariff[i].price?.[b] ?? this._currentPrice(t);
        return { kwh, cost: kwh !== undefined && price !== undefined ? kwh * price : undefined };
      }),
    );
    this._data = { days: new Map(), buckets: { period: p, starts, cells } };
  }

  private _currentPrice(t: TariffEntryConfig): number | undefined {
    if (typeof t.price === "number") return t.price;
    if (typeof t.price === "string") {
      const v = parseFloat(this.hass?.states[t.price]?.state ?? "");
      return Number.isFinite(v) ? v : undefined;
    }
    return undefined;
  }

  private _available(t: TariffEntryConfig): boolean {
    const st = t.energy ? this.hass?.states[t.energy] : undefined;
    return !!st && st.state !== "unavailable" && st.state !== "unknown";
  }

  // ---- active tariff ---------------------------------------------------------

  private _active(): { index: number; until?: Date } {
    const cfg = this._config!;
    if (cfg.active_tariff) {
      const st = this.hass?.states[cfg.active_tariff];
      const index = tariffFromState(st?.state, this._tariffs);
      const untilSt = cfg.active_until ? this.hass?.states[cfg.active_until] : undefined;
      const untilMs = untilSt ? Date.parse(untilSt.state) : NaN;
      if (Number.isFinite(untilMs)) return { index, until: new Date(untilMs) };
      // The entity decides the tariff; a schedule, if given, still knows when
      // the current window ends.
      const fromSchedule = cfg.schedule?.length ? activeFromSchedule(cfg.schedule, this._tariffs, new Date(this._now)) : undefined;
      return { index, until: fromSchedule && fromSchedule.index === index ? fromSchedule.until : undefined };
    }
    if (cfg.schedule?.length) return activeFromSchedule(cfg.schedule, this._tariffs, new Date(this._now));
    return { index: -1 };
  }

  // ---- formatting ------------------------------------------------------------

  private _money(v: number | undefined): string {
    if (v === undefined || !Number.isFinite(v)) return "–";
    const p = formatCurrencyParts(v, this._currency, this._language);
    return `${p.number} ${p.symbol}`;
  }

  private _kwh(v: number | undefined, digits = 1): string {
    if (v === undefined || !Number.isFinite(v)) return "–";
    return `${formatNumber(this._language, v, { maximumFractionDigits: digits, minimumFractionDigits: digits })} kWh`;
  }

  private _price(v: number | undefined): string {
    if (v === undefined) return "–";
    const symbol = formatCurrencyParts(1, this._currency, this._language).symbol;
    return `${formatNumber(this._language, v, { minimumFractionDigits: 4, maximumFractionDigits: 4 })} ${symbol}${this._t("tariff_per_kwh")}`;
  }

  private _clock(d: Date): string {
    return new Intl.DateTimeFormat(this._language, { hour: "2-digit", minute: "2-digit", hour12: uses12Hour(this.hass) }).format(d);
  }

  // ---- render ----------------------------------------------------------------

  private _sumPeriod(): DayCell[] {
    const cfg = this._config!;
    const from = localDayKey(periodStart(cfg.period ?? "day", new Date(this._now)));
    const sums: DayCell[] = this._tariffs.map(() => ({}));
    const rows: DayCell[][] = this._data?.buckets
      ? this._data.buckets.cells
      : Array.from(this._data?.days ?? []).flatMap(([key, cells]) => (key < from ? [] : [cells]));
    for (const cells of rows) {
      cells.forEach((c, i) => {
        if (c.kwh !== undefined) sums[i].kwh = (sums[i].kwh ?? 0) + c.kwh;
        if (c.cost !== undefined) sums[i].cost = (sums[i].cost ?? 0) + c.cost;
      });
    }
    return sums;
  }

  /** The history's bars: the last `history_days` days, or the selected period's buckets (#111). */
  private _columns(): { title: string; columns: Column[] } {
    const cfg = this._config!;
    const today = new Date(this._now);
    const b = this._data!.buckets;
    if (b) {
      const lang = this._language;
      const unit = bucketOf(b.period.kind);
      const fmt = new Intl.DateTimeFormat(
        lang,
        unit === "hour" ? { hour: "2-digit", minute: "2-digit", hour12: uses12Hour(this.hass) } : unit === "day" ? { weekday: "short", day: "numeric", month: "short" } : { month: "long", year: "numeric" },
      );
      const next = (d: Date): Date => {
        const x = new Date(d);
        if (unit === "hour") x.setHours(x.getHours() + 1);
        else if (unit === "day") x.setDate(x.getDate() + 1);
        else x.setMonth(x.getMonth() + 1);
        return x;
      };
      return {
        title: energyPeriodLabel(b.period, lang, today, { today: this._t("tariff_today_short"), yesterday: this._t("tariff_yesterday") }),
        columns: b.starts.map((d, i) => ({
          label: bucketLabel(b.period, d, i, lang),
          name: fmt.format(d),
          cells: b.cells[i],
          current: d <= today && today < next(d),
        })),
      };
    }
    const n = cfg.history_days ?? DEFAULT_TARIFF_HISTORY_DAYS;
    const weekday = new Intl.DateTimeFormat(this._language, { weekday: "short" });
    return {
      title: this._t("tariff_history").replace("{n}", String(n)),
      columns: Array.from({ length: n }, (_, i) => {
        const k = localDayKey(addDays(startOfDay(today), -(n - 1 - i)));
        const isToday = i === n - 1;
        const label = isToday ? this._t("tariff_today_short") : weekday.format(new Date(k + "T12:00"));
        return { label, name: label, cells: this._data!.days.get(k) ?? [], current: isToday };
      }),
    };
  }

  private _renderHistory(tones: string[], strong: string[]): TemplateResult | typeof nothing {
    const cfg = this._config!;
    if (cfg.show_history === false || !this._data) return nothing;
    const { title, columns } = this._columns();
    const n = columns.length;
    const totals = columns.map((c) => c.cells.reduce((a, x) => a + (x.kwh ?? 0), 0));
    const max = Math.max(0.0001, ...totals);
    // Dearest on top, cheapest at the bottom; tariffs without a price keep
    // their place in the list after the priced ones.
    const prices = this._tariffs.map((t) => this._currentPrice(t));
    const order = this._tariffs
      .map((_, i) => i)
      .sort((a, b) => (prices[b] ?? -Infinity) - (prices[a] ?? -Infinity) || a - b);
    const linked = !!this._data.buckets;
    // An hour's use is often a fraction of a kWh: one more digit there.
    const hourly = this._data.buckets?.period.kind === "day";
    return html`
      <div class="hist">
        <div class="hist-title">${title}</div>
        <div class="hist-bars ${n > 12 ? "dense" : ""}" style=${`grid-template-columns: repeat(${n}, minmax(0, 1fr));`}>
          ${columns.map((col, di) => {
            const cells = col.cells;
            const open = this._tip === di;
            const total = totals[di];
            return html`
              <div class="hist-col ${col.current ? "today" : ""}">
                <button
                  class="hist-bar m3-no-state"
                  style=${`height: ${Math.max(4, (total / max) * 100)}%;`}
                  aria-label=${`${col.name}: ${this._tariffs.map((t, i) => `${t.short || t.name} ${this._kwh(cells[i]?.kwh)}`).join(", ")}`}
                  aria-expanded=${open ? "true" : "false"}
                  @click=${() => (this._tip = open ? undefined : di)}
                >
                  ${order.map((i) => {
                    const v = cells[i]?.kwh ?? 0;
                    if (!(v > 0) || !(total > 0)) return nothing;
                    // Shares, not kWh: grow factors summing below 1 would
                    // leave the bar partly empty, floating above its base.
                    return html`<span class="seg" style=${`flex: ${v / total} 1 0; background: ${col.current ? strong[i] : tones[i]};`}></span>`;
                  })}
                </button>
                <div class="hist-label">${col.label || "\u00a0"}</div>
                ${open
                  ? html`<div class="tip ${di > n / 2 ? "left" : ""}" role="status">
                      ${linked ? html`<div class="tip-head">${col.name}</div>` : nothing}
                      ${this._tariffs.map(
                        (t, i) => html`<div class="tip-row">
                          <span class="dot" style=${`background: ${strong[i]};`}></span>
                          <span>${t.short || t.name}</span>
                          <b>${this._kwh(cells[i]?.kwh, hourly ? 2 : 1)}</b>
                          <span class="tip-cost">${this._money(cells[i]?.cost)}</span>
                        </div>`,
                      )}
                    </div>`
                  : nothing}
              </div>
            `;
          })}
        </div>
      </div>
    `;
  }

  protected render() {
    const cfg = this._config;
    const hass = this.hass;
    if (!cfg || !hass) return nothing;
    const tariffs = this._tariffs;
    const base = cfg.accent_color ? resolveThemeColor(cfg.accent_color) : DEFAULT_TARIFF_BASE;
    const prices = tariffs.map((t) => this._currentPrice(t));
    const autoTones = tariffTones(fillColor(this, base), prices, onLightSurface(this));
    const strong = tariffs.map((t, i) => (t.color ? resolveThemeColor(t.color) : autoTones[i]));
    const muted = strong.map((c) => `color-mix(in srgb, ${c} 45%, var(--ha-card-background, var(--card-background-color, #1c1c1c)))`);
    const sums = this._sumPeriod();
    const kwhs = sums.map((s, i) => (this._available(tariffs[i]) || s.kwh !== undefined ? s.kwh ?? 0 : 0));
    const shares = sharesOf(kwhs);
    const totalKwh = kwhs.reduce((a, b) => a + b, 0);
    const costs = sums.map((s) => s.cost);
    const totalCost = costs.every((c) => c === undefined) ? undefined : costs.reduce<number>((a, c) => a + (c ?? 0), 0);
    const active = this._active();
    const activeTariff = active.index >= 0 ? tariffs[active.index] : undefined;
    const activePrice = active.index >= 0 ? prices[active.index] : undefined;
    const save = savingsPercent(activePrice, prices);
    const cheapest = prices.every((p) => p === undefined) ? -1 : prices.indexOf(Math.min(...prices.filter((p): p is number => p !== undefined)));
    const animate = shouldAnimate(cfg.animation) && !isReducedMotion();

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const iconWell = tintOn(this, base, undefined, TINT.container);
    const activeBg = tintOn(this, activeTariff ? strong[active.index] : base, undefined, TINT.low);
    const cssVars = buildCssVars({
      "tf-text": textColorCss,
      "tf-secondary": secondaryTextColorCss,
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "m3p-icon-bg": iconWell,
      "m3p-icon-color": foregroundOn(base, iconWell, 3, this),
      "tf-icon-bg": iconWell,
      "tf-icon-fg": foregroundOn(base, iconWell, 3, this),
      "tf-hero": foregroundColor(this, base),
      "tf-active-bg": activeBg,
      "tf-active-fg": activeTariff ? foregroundOn(strong[active.index], activeBg, 3, this) : "var(--secondary-text-color)",
      "tf-pill-bg": tintOn(this, base, undefined, TINT.strong),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_TARIFF_RADIUS, cfg.corners);
    const periodLabel = this._linked
      ? energyPeriodLabel(this._linked, this._language, new Date(this._now), { today: this._t("tariff_today_short"), yesterday: this._t("tariff_yesterday") })
      : this._t(cfg.period === "week" ? "tariff_week" : cfg.period === "month" ? "tariff_month" : "tariff_today");
    const hero = totalCost !== undefined ? formatCurrencyParts(totalCost, this._currency, this._language) : undefined;
    const activeIcon = activeTariff?.icon || (active.index === cheapest && tariffs.length > 1 ? "mdi:weather-night" : "mdi:white-balance-sunny");

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${this._fold.folded
            ? renderCardHeader({
                icon: cfg.icon || DEFAULT_TARIFF_ICON,
                name: cfg.title || this._t("tariff_title"),
                subtitle: `${periodLabel} · ${this._kwh(this._data ? totalKwh : undefined)}`,
                right: this._fold.right(hero ? foldReading(hero.number, hero.symbol) : undefined, String(cfg.title || this._t("tariff_title"))),
              })
            : html`<div class="header">
            <div class="head-icon" m3-icon data-fold-part="icon"><ha-icon icon=${cfg.icon || DEFAULT_TARIFF_ICON}></ha-icon></div>
            <div class="head-text">
              <div class="title">${cfg.title || this._t("tariff_title")}</div>
              <div class="subtitle">${periodLabel} · ${this._kwh(this._data ? totalKwh : undefined)}</div>
            </div>
            <div class="hero" aria-label=${`${this._t("tariff_total")} ${this._money(totalCost)}`}>
              ${hero ? html`${hero.number}<span class="hero-sym">${hero.symbol}</span>` : "–"}
            </div>
            ${this._fold.right(undefined, String(cfg.title || this._t("tariff_title"))) ?? nothing}
          </div>`}
          ${this._fold.folded
            ? nothing
            : html`

          ${cfg.active_tariff || cfg.schedule?.length
            ? html`<div class="active" role="button" tabindex="0"
                @click=${() => cfg.active_tariff && openEntityDetail(this, cfg.active_tariff)}
                @keydown=${(e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && cfg.active_tariff && openEntityDetail(this, cfg.active_tariff)}
              >
                <ha-icon icon=${activeTariff ? activeIcon : "mdi:help-circle-outline"}></ha-icon>
                <div class="active-text">
                  <div class="active-name">
                    ${activeTariff
                      ? this._t("tariff_now").replace("{name}", `${activeTariff.name}${activeTariff.short ? ` (${activeTariff.short})` : ""}`)
                      : this._t("tariff_no_active")}
                  </div>
                  ${activeTariff
                    ? html`<div class="active-sub">
                        ${this._price(activePrice)}${active.until ? html` · ${this._t("tariff_until").replace("{t}", this._clock(active.until))}` : nothing}
                      </div>`
                    : nothing}
                </div>
                ${save !== undefined ? html`<div class="save-pill">−${save} %</div>` : nothing}
              </div>`
            : nothing}

          <div class="split" role="img" aria-label=${tariffs.map((t, i) => `${t.short || t.name} ${shares[i]} %`).join(", ")}>
            ${tariffs.map((_t, i) =>
              kwhs[i] > 0 ? html`<span class="split-seg" style=${`flex: ${kwhs[i] / totalKwh} 1 0; background: ${strong[i]};`}></span>` : nothing,
            )}
            ${totalKwh > 0 ? nothing : html`<span class="split-seg empty"></span>`}
          </div>

          <div class="tiles">
            ${tariffs.map(
              (t, i) => html`<div class="tile" role="button" tabindex="0"
                @click=${() => t.energy && openEntityDetail(this, t.energy)}
                @keydown=${(e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && t.energy && openEntityDetail(this, t.energy)}
              >
                <div class="tile-name"><span class="dot" style=${`background: ${strong[i]};`}></span>${t.name}${t.short ? ` (${t.short})` : ""}</div>
                <div class="tile-cost">${this._available(t) || sums[i].cost !== undefined ? this._money(sums[i].cost) : "–"}</div>
                <div class="tile-sub">${this._available(t) || sums[i].kwh !== undefined ? html`${this._kwh(sums[i].kwh)} · ${shares[i]} %` : "–"}</div>
              </div>`,
            )}
          </div>

          ${this._renderHistory(muted, strong)}
              `}
        </div>
      </ha-card>
    `;
  }

  static styles = [
    cardHeaderStyles,
    cardFoldStyles,
    glassCardStyles,
    css`
      .card-inner {
        gap: var(--m3-card-gap, 12px);
      }
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .head-icon {
        flex: 0 0 auto;
        width: 44px;
        height: 44px;
        border-radius: 16px;
        display: grid;
        place-items: center;
        background: var(--m3-icon-background, var(--tf-icon-bg));
        color: var(--tf-icon-fg);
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
        color: var(--tf-text, var(--primary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .subtitle {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        opacity: max(0.65, var(--m3-quiet-min, 0));
        color: var(--tf-secondary, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .hero {
        flex: 0 0 auto;
        font-size: calc(36px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        color: var(--tf-hero);
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
      }
      .hero-sym {
        font-size: calc(16px * var(--m3-font-scale, 1));
        margin-left: 2px;
      }
      .active {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 12px 10px 14px;
        border-radius: 16px;
        background: var(--tf-active-bg);
        cursor: pointer;
        color: var(--tf-active-fg);
        --mdc-icon-size: 24px;
      }
      .active-text {
        flex: 1;
        min-width: 0;
      }
      .active-name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--tf-text, var(--primary-text-color));
      }
      .active-sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--tf-secondary, var(--secondary-text-color));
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
        background: var(--tf-pill-bg);
        color: var(--tf-text, var(--primary-text-color));
      }
      .split {
        display: flex;
        gap: 3px;
        height: 12px;
      }
      .split-seg {
        min-width: 4px;
        border-radius: 2px;
        transition: flex-grow 400ms cubic-bezier(0.2, 0, 0, 1);
      }
      .split-seg:first-child {
        border-top-left-radius: 6px;
        border-bottom-left-radius: 6px;
      }
      .split-seg:last-child {
        border-top-right-radius: 6px;
        border-bottom-right-radius: 6px;
      }
      .split-seg.empty {
        flex: 1;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
      }
      .tiles {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
        gap: 8px;
      }
      .tile {
        padding: 12px 14px;
        border-radius: 16px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), var(--ha-card-background, var(--card-background-color)));
        cursor: pointer;
      }
      .tile-name {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--tf-secondary, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dot {
        flex: 0 0 auto;
        width: 10px;
        height: 10px;
        border-radius: 50%;
      }
      .tile-cost {
        margin-top: 6px;
        font-size: calc(22px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--tf-text, var(--primary-text-color));
        font-variant-numeric: tabular-nums;
      }
      .tile-sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--tf-secondary, var(--secondary-text-color));
      }
      .hist-title {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--tf-secondary, var(--secondary-text-color));
        margin: 4px 4px 8px;
      }
      .hist-bars {
        display: grid;
        gap: 8px;
        height: 150px;
        align-items: end;
      }
      .hist-col {
        position: relative;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        align-items: stretch;
        gap: 6px;
      }
      .hist-bar {
        display: flex;
        flex-direction: column;
        gap: 3px;
        padding: 0;
        border: none;
        background: none;
        cursor: pointer;
        min-height: 4px;
        transition: height 400ms cubic-bezier(0.2, 0, 0, 1);
      }
      .hist-bar:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
        border-radius: 12px;
      }
      .seg {
        min-height: 3px;
        border-radius: 12px;
      }
      /* 24 hours or 31 days (#111): thin bars, close together. */
      .hist-bars.dense {
        gap: 2px;
      }
      .hist-bars.dense .hist-bar {
        gap: 1px;
      }
      .hist-bars.dense .seg {
        min-height: 2px;
        border-radius: 3px;
      }
      .hist-bars.dense .hist-label {
        overflow: visible;
        white-space: nowrap;
      }
      .tip-head {
        font-weight: 600;
        margin-bottom: 4px;
      }
      .hist-label {
        text-align: center;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--tf-secondary, var(--secondary-text-color));
      }
      .hist-col.today .hist-label {
        font-weight: 600;
        color: var(--tf-text, var(--primary-text-color));
      }
      .tip {
        position: absolute;
        bottom: calc(100% - 12px);
        left: 0;
        z-index: 2;
        min-width: 170px;
        padding: 8px 10px;
        border-radius: 16px;
        background: var(--m3-inverse-surface, var(--m3-inv, #e6e1e5));
        color: var(--m3-inverse-on-surface, var(--m3-inv-ink, #313033));
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
      }
      .tip.left {
        left: auto;
        right: 0;
      }
      .tip-row {
        display: flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
      }
      .tip-row b {
        margin-left: auto;
      }
      .tip-cost {
        min-width: 52px;
        text-align: right;
        opacity: 0.75;
      }
      .no-animations .split-seg,
      .no-animations .hist-bar {
        transition: none;
      }
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .tile,
        .split-seg.empty {
          background: var(--ha-card-background, var(--card-background-color));
        }
      }

      /* Half a phone's width. */
      .card-inner {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner .header {
          flex-wrap: wrap;
          row-gap: 8px;
        }
        .card-inner .head-text {
          flex: 1 1 calc(100% - 60px);
        }
        .card-inner .hero {
          flex: 1 1 calc(100% - 50px);
          font-size: calc(32px * (1 + var(--m3-font-scale, 1)) / 2);
        }
        .card-inner .header .m3-fold {
          margin-left: auto;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-tariff-card": M3TariffCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-tariff-card",
  name: "M3 Tariff Card",
  description: "Electricity use and cost over two or more tariffs (peak / off-peak), with the active tariff.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
