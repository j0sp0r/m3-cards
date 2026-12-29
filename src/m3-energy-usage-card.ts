import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { foldLine, foldNumber, foldReading } from "./shared/folded-row";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { AxisLabels, TipInside } from "./shared/chart-fit";
import { TINT } from "./shared/tokens";
import { LitElement, html, css, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import { keyed } from "lit/directives/keyed.js";
import type {
  EnergyUsagePeriodKind,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3EnergyUsageCardConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_USAGE_RADIUS,
  USAGE_BATTERY_COLOR,
  USAGE_EXPORT_COLOR,
  USAGE_GRID_COLOR,
  USAGE_COUNT_MS,
  USAGE_PLOT_HEIGHT,
  USAGE_REFRESH_MS,
  USAGE_SEGMENT_GAP,
  USAGE_SEGMENT_HEIGHT,
  USAGE_SEGMENT_PAD,
  USAGE_SEGMENT_RADIUS,
  USAGE_SEGMENT_RADIUS_ON,
  USAGE_SLIDE_PX,
  USAGE_SOLAR_COLOR,
  USAGE_STAGGER_TOTAL_MS,
  resolveCornerRadius,
} from "./const";
import { buildCssVars, foregroundOn, resolveCommonColors, resolveThemeColor, tintInk, tintOn } from "./shared/color-config";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { isReducedMotion, shouldAnimate } from "./shared/animation";
import { localize, type TranslationKey } from "./localize";
import { TemplatedCard } from "./shared/templated-card";
import { formatNumber, profileHour12 } from "./shared/formatting";
import { openEntityDetail } from "./shared/entity-detail";
import { loadEnergySources, type Sources } from "./shared/energy-sources";
import { formatCurrencyParts } from "./shared/pricing";
import { cachedStatsCall } from "./shared/ha-statistics";
import {
  bucketLabel,
  bucketOf,
  bucketsOf,
  haEnergyCollection,
  daysBegun,
  followEnergyPeriod,
  isFuture,
  periodFor,
  periodLabel,
  setSharedPeriod,
  shiftPeriod,
  type EnergyPeriod,
} from "./shared/energy-period";
import { NO_FLOWS, addFlows, axisTicks, scaleEnergy, selfSufficiency, splitUsage, sumUsage, type EnergyFlows, type Usage } from "./shared/energy-usage";

console.info(
  `%c M3-ENERGY-USAGE-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #f0a24a; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #f0a24a; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

interface Loaded {
  key: string;
  period: EnergyPeriod;
  buckets: EnergyFlows[];
  total: EnergyFlows;
  gridCost?: number;
  compensation?: number;
  /** Each grid import on its own (#132). */
  gridFlows: { id: string; kwh: number; money?: number }[];
  devices: { id: string; name: string; kwh: number }[];
}

const DEFAULT_PERIODS: EnergyUsagePeriodKind[] = ["day", "week", "month"];

/**
 * The energy dashboard's use over a period, in M3 (#56): a date selection
 * with arrows and a segmented day/week/month, the total with the
 * self-sufficiency, stacked bars per hour/day/month (grid at the bottom,
 * battery, solar on top) and a table of the sources with their costs.
 * Built on the same statistics as Home Assistant's own energy cards, not on
 * their components; see shared/energy-period.ts for how the period is shared.
 */
@customElement("m3-energy-usage-card")
export class M3EnergyUsageCard extends TemplatedCard(LitElement) implements LovelaceCard {
  // collapsible: a header the card otherwise has no need of, alone while folded.
  private _fold = new CardFold(this, "m3-energy-usage-folded", () => false);

  @property({ attribute: false }) public hass?: HomeAssistant;

  protected readonly _axisLabels = new AxisLabels(this, ".axis", ".axis > *");
  @state() private _config?: M3EnergyUsageCardConfig;
  @state() private _period?: EnergyPeriod;
  @state() private _data?: Loaded;
  @state() private _noDashboard = false;
  @state() private _tip?: number;
  @state() private _loading = false;
  protected readonly _tipInside = new TipInside(this, ".tip");
  /** Where the last new period came from: −1 earlier, 1 later, 0 another kind. */
  private _dir: -1 | 0 | 1 = 0;
  /** The total as last painted, in kWh, for the count to the next one. */
  private _heroFrom?: number;
  private _heroFrame?: number;
  private _heroFinish?: () => void;

  private _sources?: Sources;
  private _follow?: { stop: () => void };
  private _timer?: number;
  private _fetchKey?: string;

  public setConfig(config: M3EnergyUsageCardConfig): void {
    this._fold.configure(config, foldKey(config) || config.collection_key || "");
    // A new key is a different date selection: join that one (#111).
    if (this._config && this._config.collection_key !== config.collection_key) this._detach();
    this._config = config;
    this._sources = undefined;
    this._fetchKey = undefined;
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-energy-usage-card-editor"));
    return document.createElement("m3-energy-usage-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3EnergyUsageCardConfig {
    return { type: "custom:m3-energy-usage-card", glass_background: true };
  }

  public getCardSize(): number {
    return 8;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  private get _key(): string {
    return this._config?.collection_key || "default";
  }

  private _fallbackPeriod = (): EnergyPeriod => periodFor(this._config?.period ?? "day", new Date());

  public connectedCallback(): void {
    super.connectedCallback();
    // A running period gains data by the hour; a past one never changes.
    this._timer = window.setInterval(() => {
      if (this._period && this._period.end.getTime() > Date.now()) {
        this._fetchKey = undefined;
        this.requestUpdate();
      }
    }, USAGE_REFRESH_MS);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._timer) window.clearInterval(this._timer);
    // Mid-count: it would come back showing the figure it stopped at.
    if (this._heroFrame) {
      cancelAnimationFrame(this._heroFrame);
      this._heroFrame = undefined;
      this._heroFinish?.();
    }
    this._detach();
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _currency(): string {
    return (this.hass?.config as { currency?: string } | undefined)?.currency ?? "EUR";
  }

  // ---- period ----------------------------------------------------------------

  /**
   * Joins the shared period and, where a native energy card made one — now or
   * later — HA's collection.
   */
  private _attach(): void {
    if (this._follow || !this.hass) return;
    const follow = followEnergyPeriod(
      (this.hass as unknown as { connection?: unknown }).connection,
      this._key,
      this._fallbackPeriod,
      (p) => {
        const old = this._period;
        this._dir = !old || old.kind !== p.kind ? 0 : p.start > old.start ? 1 : p.start < old.start ? -1 : 0;
        this._period = p;
        this._tip = undefined;
      },
      this._config?.collection_key,
    );
    this._follow = follow;
    this._period = follow.period;
  }

  private _detach(): void {
    this._follow?.stop();
    this._follow = undefined;
  }

  private _setPeriod(p: EnergyPeriod): void {
    setSharedPeriod(this._key, p);
    // Native energy cards on the same view follow, where HA exposes their
    // collection. Its end is inclusive.
    const coll = haEnergyCollection((this.hass as unknown as { connection?: unknown } | undefined)?.connection, this._config?.collection_key);
    try {
      coll?.setPeriod?.(p.start, new Date(p.end.getTime() - 1));
      coll?.refresh?.();
    } catch {
      // Not ours to depend on.
    }
  }

  // ---- data ------------------------------------------------------------------

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (!changed.has("hass") || changed.size > 1) return true;
    const prev = changed.get("hass") as HomeAssistant | undefined;
    const hass = this.hass;
    if (!prev || !hass) return true;
    // Statistics, not states: only locale/theme or the first hass matter.
    return prev.locale !== hass.locale || prev.themes !== hass.themes || prev.language !== hass.language;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate?.(changed);
    if (this.hass && !this._follow) this._attach();
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    void this._maybeFetch();
    if (changed.has("_data")) this._countHero();
  }

  private async _loadSources(): Promise<Sources | undefined> {
    const r = await loadEnergySources(this.hass!, this._config?.sources);
    this._noDashboard = r.noDashboard;
    return r.sources;
  }

  private async _maybeFetch(): Promise<void> {
    if (!this.hass || !this._config || !this._period) return;
    const p = this._period;
    const key = `${p.kind}|${p.start.getTime()}|${this._config.show_devices ? 1 : 0}`;
    if (key === this._fetchKey) return;
    this._fetchKey = key;
    if (!this._sources) this._sources = await this._loadSources();
    const src = this._sources;
    if (!src) return;
    if (isFuture(p, new Date())) {
      this._data = { key, period: p, buckets: bucketsOf(p).map(() => ({ ...NO_FLOWS })), total: { ...NO_FLOWS }, gridFlows: [], devices: [] };
      return;
    }
    this._loading = true;
    const unit = bucketOf(p.kind);
    const end = new Date(Math.min(p.end.getTime(), Date.now()));
    const energyIds = [...new Set([...src.gridFrom, ...src.gridTo, ...src.solar, ...src.batteryFrom, ...src.batteryTo, ...(this._config.show_devices ? src.devices.map((d) => d.id) : [])])];
    const costIds = [...new Set([...src.gridCost, ...src.exportCompensation])];
    try {
      const [energy, cost] = await Promise.all([
        energyIds.length
          ? cachedStatsCall<Record<string, { start: string | number; change?: number }[]>>(this.hass, {
              type: "recorder/statistics_during_period",
              start_time: p.start.toISOString(),
              end_time: end.toISOString(),
              statistic_ids: energyIds,
              period: unit,
              types: ["change"],
              units: { energy: "kWh" },
            })
          : Promise.resolve({} as Record<string, { start: string | number; change?: number }[]>),
        costIds.length
          ? cachedStatsCall<Record<string, { start: string | number; change?: number }[]>>(this.hass, {
              type: "recorder/statistics_during_period",
              start_time: p.start.toISOString(),
              end_time: end.toISOString(),
              statistic_ids: costIds,
              // The same buckets as the energy: a "month" bucket starts on
              // the 1st, so a day or a week would show the month so far.
              period: unit,
              types: ["change"],
            }).catch(() => ({}))
          : Promise.resolve({} as Record<string, { start: string | number; change?: number }[]>),
      ]);
      if (key !== this._fetchKey) return;
      const starts = bucketsOf(p);
      // Rows are matched to bars by their local hour, day or month, so a
      // daylight-saving shift cannot put a row into the wrong bar.
      const keyOf = (d: Date): string =>
        unit === "hour"
          ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`
          : unit === "day"
            ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
            : `${d.getFullYear()}-${d.getMonth()}`;
      const slots = new Map(starts.map((d, i) => [keyOf(d), i]));
      const indexOf = (t: number): number => slots.get(keyOf(new Date(t))) ?? -1;
      const buckets: EnergyFlows[] = starts.map(() => ({ ...NO_FLOWS }));
      const addTo = (ids: string[], field: keyof EnergyFlows) => {
        for (const id of ids) {
          for (const row of energy?.[id] ?? []) {
            const i = indexOf(typeof row.start === "number" ? row.start : Date.parse(row.start));
            if (i < 0 || typeof row.change !== "number") continue;
            buckets[i][field] += Math.max(0, row.change);
          }
        }
      };
      addTo(src.gridFrom, "gridIn");
      addTo(src.gridTo, "gridOut");
      addTo(src.solar, "solar");
      addTo(src.batteryFrom, "batteryOut");
      addTo(src.batteryTo, "batteryIn");
      const sumIds = (ids: string[], from: Record<string, { change?: number }[]>) =>
        ids.length ? ids.reduce((a, id) => a + (from?.[id] ?? []).reduce((b, r) => b + (typeof r.change === "number" ? r.change : 0), 0), 0) : undefined;
      const devices = this._config.show_devices
        ? src.devices
            .map((d) => ({
              id: d.id,
              name: d.name || (this.hass!.states[d.id]?.attributes.friendly_name as string | undefined) || d.id,
              kwh: (energy?.[d.id] ?? []).reduce((a, r) => a + Math.max(0, r.change ?? 0), 0),
            }))
            .filter((d) => d.kwh > 0)
            .sort((a, b) => b.kwh - a.kwh)
        : [];
      this._data = {
        key,
        period: p,
        buckets,
        total: buckets.reduce(addFlows, { ...NO_FLOWS }),
        gridCost: sumIds(src.gridCost, cost),
        compensation: sumIds(src.exportCompensation, cost),
        gridFlows: src.gridFlows.map((f) => ({
          id: f.from,
          kwh: (energy?.[f.from] ?? []).reduce((a, r) => a + Math.max(0, r.change ?? 0), 0),
          money: f.cost ? sumIds([f.cost], cost) : undefined,
        })),
        devices,
      };
    } catch (e) {
      console.warn("m3-energy-usage-card: failed to load statistics", e);
    } finally {
      this._loading = false;
    }
  }

  // ---- formatting -------------------------------------------------------------

  private _energy(kwh: number | undefined): string {
    if (kwh === undefined || !Number.isFinite(kwh)) return "–";
    const s = scaleEnergy(kwh);
    return `${formatNumber(this._language, s.value, { maximumFractionDigits: s.unit === "Wh" ? 0 : 1 })} ${s.unit}`;
  }

  private _money(v: number | undefined): string {
    if (v === undefined || !Number.isFinite(v)) return "–";
    const p = formatCurrencyParts(v, this._currency, this._language);
    return `${p.number} ${p.symbol}`;
  }

  // ---- render -------------------------------------------------------------------

  private _renderDate(p: EnergyPeriod): TemplateResult {
    const cfg = this._config!;
    const now = new Date();
    const next = shiftPeriod(p, 1);
    const periods = cfg.periods?.length ? cfg.periods : DEFAULT_PERIODS;
    const label = periodLabel(p, this._language, now, { today: this._t("usage_today"), yesterday: this._t("usage_yesterday") });
    return html`
      <div class="date">
        <div class="date-row">
          <button class="nav" aria-label=${this._t("usage_prev")} @click=${() => this._setPeriod(shiftPeriod(p, -1))}>
            <ha-icon icon="mdi:chevron-left"></ha-icon>
          </button>
          <div class="date-label" aria-live="polite">
            ${keyed(label, html`<span class="slide" style=${this._slideStyle()}>${label}</span>`)}
          </div>
          <button
            class="nav"
            aria-label=${this._t("usage_next")}
            ?disabled=${isFuture(next, now)}
            @click=${() => this._setPeriod(next)}
          >
            <ha-icon icon="mdi:chevron-right"></ha-icon>
          </button>
        </div>
        <div class="segmented" role="radiogroup">
          ${periods.includes(p.kind)
            ? html`<span
                class="seg-ind"
                style=${`width: calc((100% - ${2 * USAGE_SEGMENT_PAD + (periods.length - 1) * USAGE_SEGMENT_GAP}px) / ${periods.length}); transform: translateX(calc(${periods.indexOf(p.kind)} * (100% + ${USAGE_SEGMENT_GAP}px)));`}
              ></span>`
            : nothing}
          ${periods.map(
            (k) => html`<button
              class="seg-btn ${p.kind === k ? "on" : ""}"
              role="radio"
              aria-checked=${p.kind === k ? "true" : "false"}
              @click=${() => this._setPeriod(periodFor(k, p.kind === k ? p.start : new Date(Math.min(Date.now(), p.end.getTime() - 1))))}
            >
              ${this._t(`usage_${k}` as TranslationKey)}
            </button>`,
          )}
        </div>
      </div>
    `;
  }

  private _renderGraph(p: EnergyPeriod, usages: Usage[], colors: Record<string, string>): TemplateResult {
    const { top: max, ticks } = axisTicks(Math.max(...usages.map((u) => u.total)));
    const starts = bucketsOf(p);
    const stagger = USAGE_STAGGER_TOTAL_MS / Math.max(1, usages.length);
    const yAxis = this._config?.y_axis === true;
    // One unit for the whole axis, the top's, so the steps read evenly.
    const unit = scaleEnergy(max).unit;
    const factor = unit === "Wh" ? 1000 : unit === "MWh" ? 0.001 : 1;
    const tickText = (v: number) => formatNumber(this._language, v * factor, { maximumFractionDigits: 2 });
    return html`
      <div class="plot ${yAxis ? "" : "no-y"}">
        ${yAxis
          ? html`<div class="yaxis" aria-hidden="true">
                ${ticks.map((v) => html`<span style=${`bottom: ${(v / max) * 100}%;`}>${tickText(v)}</span>`)}
                <span class="unit" style="bottom: 100%;">${unit}</span>
              </div>
              <div class="grid-lines" aria-hidden="true">
                ${ticks.map((v) => html`<span style=${`bottom: ${(v / max) * 100}%;`}></span>`)}
              </div>`
          : nothing}
        <div class="bars" style=${`grid-template-columns: repeat(${usages.length}, minmax(0, 1fr)); gap: ${usages.length > 20 ? 3 : 6}px;`}>
          ${usages.map((u, i) => {
            const open = this._tip === i;
            const parts: [string, number][] = [
              ["solar", u.solar],
              ["battery", u.battery],
              ["grid", u.grid],
            ];
            // Flex grow factors below a combined 1 leave part of the bar empty.
            return html`<div class="col">
              <button
                class="bar m3-no-state"
                style=${`height: ${Math.max(u.total > 0 ? 3 : 0, (u.total / max) * 100)}%; animation-delay: ${Math.round(i * stagger)}ms;`}
                aria-label=${`${bucketLabel(p, starts[i], 0, this._language) || starts[i].toLocaleString(this._language)}: ${this._energy(u.total)}`}
                aria-expanded=${open ? "true" : "false"}
                @click=${() => (this._tip = open ? undefined : i)}
              >
                ${parts.map(([k, v]) => (v > 0 ? html`<span class="seg" style=${`flex: ${v / u.total} 1 0; background: ${colors[k]};`}></span>` : nothing))}
              </button>
              ${open
                ? html`<div class="tip ${i > usages.length / 2 ? "left" : ""}" role="status">
                    <div class="tip-head">${starts[i].toLocaleString(this._language, p.kind === "day" ? { hour: "2-digit", minute: "2-digit", hour12: profileHour12() } : p.kind === "year" ? { month: "long" } : { weekday: "short", day: "numeric", month: "short" })}</div>
                    ${parts.map(([k, v]) =>
                      v > 0
                        ? html`<div class="tip-row"><span class="dot" style=${`background: ${colors[k]};`}></span>${this._t(`usage_${k}` as TranslationKey)}<b>${this._energy(v)}</b></div>`
                        : nothing,
                    )}
                  </div>`
                : nothing}
            </div>`;
          })}
        </div>
        <div class="axis" style=${`grid-template-columns: repeat(${usages.length}, minmax(0, 1fr));`}>
          ${starts.map((d, i) => html`<span>${bucketLabel(p, d, i, this._language)}</span>`)}
        </div>
      </div>
    `;
  }

  private _renderTable(u: Usage, colors: Record<string, string>): TemplateResult {
    const src = this._sources!;
    const d = this._data!;
    // A tap opens the source's meter — the first one, where several feed a row.
    const rows: { key: string; label: string; kwh: number; money?: number; entity?: string; shade?: number }[] = [];
    if (this._config?.split_grid && d.gridFlows.length > 1) {
      // One row per meter, named as the meter is (#132).
      d.gridFlows.forEach((f, i) => {
        const name = (this.hass?.states[f.id]?.attributes.friendly_name as string | undefined) ?? f.id;
        // The grid's colour, a step lighter per meter, so the rows tell apart.
        rows.push({ key: "grid", label: name, kwh: f.kwh, money: f.money, entity: f.id, shade: Math.max(35, 100 - i * 25) });
      });
    } else if (src.gridFrom.length) {
      rows.push({ key: "grid", label: this._t("usage_grid"), kwh: d.total.gridIn, money: d.gridCost, entity: src.gridFrom[0] });
    }
    if (src.solar.length) rows.push({ key: "solar", label: this._t("usage_solar"), kwh: u.solar, entity: src.solar[0] });
    if (src.batteryFrom.length) rows.push({ key: "battery", label: this._t("usage_battery"), kwh: u.battery, entity: src.batteryFrom[0] });
    if (src.gridTo.length) rows.push({ key: "export", label: this._t("usage_export"), kwh: u.export, money: d.compensation, entity: src.gridTo[0] });
    const fee = this._config?.daily_fee;
    const feeDays = fee && fee > 0 ? daysBegun(d.period.start, d.period.end, new Date()) : 0;
    const feeDaysText =
      feeDays === 1 ? this._t("usage_daily_fee_day") : this._t("usage_daily_fee_days").replace("{n}", String(feeDays));
    const devices = (this._config?.show_devices ? d.devices : []).slice(0, this._config?.max_devices ?? 10);
    return html`
      <div class="table" role="table">
        ${rows.map(
          (r) => html`<div
            class="trow"
            role="row"
            tabindex=${r.entity && this.hass?.states[r.entity] ? "0" : nothing}
            @click=${() => r.entity && this.hass?.states[r.entity] && openEntityDetail(this, r.entity)}
            @keydown=${(e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && r.entity && this.hass?.states[r.entity] && openEntityDetail(this, r.entity)}
          >
            <span
              class="dot"
              style=${`background: ${r.shade ? `color-mix(in srgb, ${colors[r.key]} ${r.shade}%, transparent)` : colors[r.key]};`}
            ></span>
            <span class="tname" role="cell">${r.label}</span>
            <span class="tkwh" role="cell">${this._energy(r.kwh)}</span>
            <span class="tcost" role="cell">${this._money(r.money)}</span>
          </div>`,
        )}
        ${feeDays
          ? html`<div class="trow" role="row" title=${feeDaysText}>
              <ha-icon class="dicon" icon="mdi:calendar-today-outline"></ha-icon>
              <span class="tname" role="cell">${this._t("usage_daily_fee")}</span>
              <span class="tkwh" role="cell">${feeDaysText}</span>
              <span class="tcost" role="cell">${this._money(fee! * feeDays)}</span>
            </div>`
          : nothing}
      </div>
      ${devices.length
        ? html`<div class="table" role="table" aria-label=${this._t("usage_devices")}>
            ${devices.map(
              (dv) => html`<div
                class="trow"
                role="row"
                tabindex=${this.hass?.states[dv.id] ? "0" : nothing}
                @click=${() => this.hass?.states[dv.id] && openEntityDetail(this, dv.id)}
              >
                <ha-icon class="dicon" icon="mdi:power-plug-outline"></ha-icon>
                <span class="tname" role="cell">${dv.name}</span>
                <span class="tkwh" role="cell">${this._energy(dv.kwh)}</span>
                <span class="tcost" role="cell"></span>
              </div>`,
            )}
          </div>`
        : nothing}
    `;
  }

  private _slideStyle(): string {
    return `--eu-slide: ${this._dir * USAGE_SLIDE_PX}px;`;
  }

  /** Counts the total from the figure last shown to the new one. */
  private _countHero(): void {
    const to = this._data ? sumUsage(this._data.buckets.map(splitUsage)).total : undefined;
    const from = this._heroFrom;
    this._heroFrom = to;
    const el = this.renderRoot.querySelector<HTMLElement>(".hero-num");
    const unitEl = this.renderRoot.querySelector<HTMLElement>(".hero-unit");
    if (this._heroFrame) cancelAnimationFrame(this._heroFrame);
    const cfg = this._config;
    if (!el || to === undefined || from === undefined || from === to || !cfg || !shouldAnimate(cfg.animation) || isReducedMotion()) return;
    // Into the text node Lit rendered, not over it: replacing the node
    // (textContent) would pull it from under Lit's next update.
    const write = (host: HTMLElement | null, text: string) => {
      for (const n of host?.childNodes ?? []) {
        if (n instanceof Text && n.data.trim()) {
          n.data = text;
          return;
        }
      }
    };
    const paint = (kwh: number) => {
      const s = scaleEnergy(kwh);
      write(el, formatNumber(this._language, s.value, { maximumFractionDigits: s.unit === "Wh" ? 0 : 1 }));
      write(unitEl, s.unit);
    };
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / USAGE_COUNT_MS);
      paint(from + (to - from) * (1 - Math.pow(1 - t, 3)));
      this._heroFrame = t < 1 ? requestAnimationFrame(step) : undefined;
    };
    paint(from);
    this._heroFinish = () => paint(to);
    this._heroFrame = requestAnimationFrame(step);
  }

  /** Of a card that folds: the period and its total in one row, the total only while folded. */
  private _renderHead(p: EnergyPeriod, hero: { value: number; unit: string } | undefined, self: number | undefined): TemplateResult {
    const folded = this._fold.folded;
    const title = this._config!.title || this._t("usage_title");
    const label = periodLabel(p, this._language, new Date(), { today: this._t("usage_today"), yesterday: this._t("usage_yesterday") });
    return renderCardHeader({
      icon: "mdi:chart-bar-stacked",
      name: title,
      subtitle: foldLine(label, folded && self !== undefined && this._t("usage_self").replace("{p}", String(self))),
      right: this._fold.right(folded && hero ? foldReading(foldNumber(hero.value, this._language), hero.unit) : undefined, title),
    });
  }

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const p = this._period ?? this._fallbackPeriod();
    const colors = {
      grid: cfg.grid_color ? resolveThemeColor(cfg.grid_color) : `color-mix(in srgb, ${USAGE_GRID_COLOR} 60%, white)`,
      solar: cfg.solar_color ? resolveThemeColor(cfg.solar_color) : `color-mix(in srgb, ${USAGE_SOLAR_COLOR} 65%, white)`,
      battery: cfg.battery_color ? resolveThemeColor(cfg.battery_color) : `color-mix(in srgb, ${USAGE_BATTERY_COLOR} 75%, white)`,
      export: cfg.export_color ? resolveThemeColor(cfg.export_color) : USAGE_EXPORT_COLOR,
    };
    // While the next period loads, the last one stays (dimmed) instead of the
    // card collapsing and growing again; the new one then slides in.
    const data = this._data;
    const shownPeriod = data?.period ?? p;
    const usages = data ? data.buckets.map(splitUsage) : [];
    const total = data ? sumUsage(usages) : undefined;
    // Self-sufficiency means something only with a source of your own: without
    // solar or a battery it would read "0 %" for good.
    const ownSource = !!(this._sources?.solar.length || this._sources?.batteryFrom.length);
    const self = total && ownSource && cfg.show_self_sufficiency !== false ? selfSufficiency(total) : undefined;
    const hero = total ? scaleEnergy(total.total) : undefined;
    const animate = shouldAnimate(cfg.animation) && !isReducedMotion();
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const okBg = tintOn(this, USAGE_BATTERY_COLOR, undefined, TINT.container);
    const cssVars = buildCssVars({
      "m3p-icon-bg": tintOn(this, "var(--primary-color)", undefined, TINT.container),
      "m3p-icon-color": tintInk(this, "var(--primary-color)", undefined, TINT.container, 3),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "eu-text": textColorCss,
      "eu-secondary": secondaryTextColorCss,
      "eu-self-bg": okBg,
      "eu-self-fg": foregroundOn(USAGE_BATTERY_COLOR, okBg, 4.5, this),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_USAGE_RADIUS, cfg.corners);

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._loading ? "loading" : ""}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${this._fold.enabled
            ? this._renderHead(p, hero, self)
            : cfg.title
              ? html`<div class="title">${cfg.title}</div>`
              : nothing}
          ${this._fold.folded ? nothing : html`
          ${cfg.show_date !== false ? this._renderDate(p) : nothing}
          ${this._noDashboard
            ? html`<div class="empty">${this._t("usage_no_dashboard")}</div>`
            : html`
                ${cfg.show_graph !== false || cfg.show_table !== false
                  ? html`<div class="hero-row">
                      <div class="hero">
                        ${hero ? html`<span class="hero-num">${formatNumber(this._language, hero.value, { maximumFractionDigits: hero.unit === "Wh" ? 0 : 1 })}</span><span class="hero-unit">${hero.unit}</span>` : "–"}
                      </div>
                      ${self !== undefined
                        ? html`<div class="self"><ha-icon icon="mdi:leaf"></ha-icon>${this._t("usage_self").replace("{p}", String(self))}</div>`
                        : nothing}
                    </div>`
                  : nothing}
                ${data
                  ? keyed(
                      data.key,
                      html`<div class="period-body slide" style=${this._slideStyle()}>
                        ${cfg.show_graph !== false
                          ? usages.some((u) => u.total > 0)
                            ? this._renderGraph(shownPeriod, usages, colors)
                            : html`<div class="empty">${this._t("usage_no_data")}</div>`
                          : nothing}
                        ${cfg.show_table !== false && total && this._sources ? this._renderTable(total, colors) : nothing}
                      </div>`,
                    )
                  : nothing}
              `}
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
      .card-inner.loading .period-body,
      .card-inner.loading .hero {
        opacity: 0.5;
        transition: opacity 200ms ease;
      }
      .title {
        font-size: calc(16px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--eu-text, var(--primary-text-color));
      }
      .date {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .date-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .date-label {
        flex: 1;
        overflow: hidden;
        text-align: center;
        font-size: calc(17px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--eu-text, var(--primary-text-color));
      }
      .nav {
        width: 44px;
        height: 44px;
        border-radius: 16px;
        border: 1px solid color-mix(in srgb, var(--primary-text-color) 18%, transparent);
        background: transparent;
        color: var(--eu-text, var(--primary-text-color));
        display: grid;
        place-items: center;
        cursor: pointer;
        transition: border-radius 200ms ease;
      }
      .nav:active:not(:disabled) {
        border-radius: 20px;
      }
      .nav:disabled {
        opacity: 0.35;
        cursor: default;
      }
      .segmented {
        position: relative;
        display: flex;
        gap: ${USAGE_SEGMENT_GAP}px;
        padding: ${USAGE_SEGMENT_PAD}px;
        border-radius: ${USAGE_SEGMENT_RADIUS}px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), var(--ha-card-background, var(--card-background-color)));
      }
      .seg-btn {
        flex: 1;
        position: relative;
        height: ${USAGE_SEGMENT_HEIGHT}px;
        border: none;
        border-radius: ${USAGE_SEGMENT_RADIUS_ON}px;
        background: transparent;
        color: var(--eu-secondary, var(--secondary-text-color));
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        transition: color 250ms ease;
      }
      .seg-btn.on {
        color: var(--eu-text, var(--primary-text-color));
      }
      /* One pill that slides to the chosen period, rather than each button
         lighting up on its own. */
      .seg-ind {
        position: absolute;
        top: ${USAGE_SEGMENT_PAD}px;
        left: ${USAGE_SEGMENT_PAD}px;
        height: ${USAGE_SEGMENT_HEIGHT}px;
        border-radius: ${USAGE_SEGMENT_RADIUS_ON}px;
        background: color-mix(in srgb, var(--primary-color) 22%, var(--ha-card-background, var(--card-background-color)));
        transition: transform 400ms cubic-bezier(0.2, 0, 0, 1);
      }
      .slide {
        display: block;
        animation: eu-in 350ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
      }
      .period-body {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
      }
      @keyframes eu-in {
        from {
          opacity: 0;
          transform: translateX(var(--eu-slide, 0px));
        }
      }
      @keyframes eu-grow {
        from {
          transform: scaleY(0);
        }
      }
      .nav:focus-visible,
      .seg-btn:focus-visible,
      .bar:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .hero-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .hero {
        font-size: calc(45px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        color: var(--eu-text, var(--primary-text-color));
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
      }
      .hero-unit {
        font-size: calc(18px * var(--m3-font-scale, 1));
        font-weight: 500;
        margin-left: 4px;
        opacity: max(0.6, var(--m3-quiet-min, 0));
      }
      .self {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 34px;
        padding: 0 14px;
        border-radius: 17px;
        background: var(--eu-self-bg);
        color: var(--eu-self-fg);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
        --mdc-icon-size: 16px;
        flex: none;
        white-space: nowrap;
      }
      /* The y-axis takes the first column and the bars the second; the
         lines run behind the bars, the x labels under them. */
      .plot {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        grid-template-rows: ${USAGE_PLOT_HEIGHT}px auto;
        column-gap: 8px;
        row-gap: 4px;
        /* Room for the top value, centred on its line, and the unit above it. */
        padding-top: 18px;
      }
      .plot.no-y {
        column-gap: 0;
      }
      .yaxis {
        grid-column: 1;
        grid-row: 1;
        position: relative;
        min-width: 24px;
      }
      .yaxis span {
        position: absolute;
        right: 0;
        transform: translateY(50%);
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: 1;
        white-space: nowrap;
        color: var(--eu-secondary, var(--secondary-text-color));
        font-variant-numeric: tabular-nums;
      }
      /* The unit sits small above the top number, so the column is only as
         wide as the numbers. */
      .yaxis .unit {
        transform: translateY(-6px);
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: 0.8;
      }
      .grid-lines {
        grid-column: 2;
        grid-row: 1;
        position: relative;
        pointer-events: none;
      }
      .grid-lines span {
        position: absolute;
        left: 0;
        right: 0;
        border-top: 1px dashed color-mix(in srgb, var(--primary-text-color) 14%, transparent);
      }
      .bars {
        grid-column: 2;
        grid-row: 1;
        display: grid;
        height: 100%;
        align-items: end;
      }
      .col {
        position: relative;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
      }
      .bar {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 0;
        border: none;
        background: none;
        cursor: pointer;
        transform-origin: bottom;
        transition: height 400ms cubic-bezier(0.2, 0, 0, 1);
        animation: eu-grow 500ms cubic-bezier(0.05, 0.7, 0.1, 1) backwards;
      }
      .seg {
        min-height: 2px;
        border-radius: 8px;
      }
      .axis {
        grid-column: 2;
        grid-row: 2;
        display: grid;
        justify-items: center;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--eu-secondary, var(--secondary-text-color));
      }
      .axis span {
        white-space: nowrap;
        overflow: visible;
      }
      .tip {
        position: absolute;
        bottom: calc(100% + 4px);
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
      .tip-head {
        font-weight: 700;
        margin-bottom: 4px;
      }
      .tip-row {
        display: flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
      }
      .tip-row b {
        margin-left: auto;
        padding-left: 10px;
      }
      .table {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .trow {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 46px;
        padding: 0 14px;
        border-radius: 8px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), var(--ha-card-background, var(--card-background-color)));
      }
      .trow:first-child {
        border-top-left-radius: 18px;
        border-top-right-radius: 18px;
      }
      .trow:last-child {
        border-bottom-left-radius: 18px;
        border-bottom-right-radius: 18px;
      }
      .dot {
        flex: 0 0 auto;
        width: 10px;
        height: 10px;
        border-radius: 50%;
      }
      .dicon {
        --mdc-icon-size: 16px;
        color: var(--eu-secondary, var(--secondary-text-color));
      }
      .tname {
        flex: 1;
        min-width: 0;
        font-size: calc(15px * var(--m3-font-scale, 1));
        color: var(--eu-text, var(--primary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .tkwh {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--eu-text, var(--primary-text-color));
        font-variant-numeric: tabular-nums;
      }
      .tcost {
        min-width: 64px;
        text-align: right;
        font-size: calc(14px * var(--m3-font-scale, 1));
        color: var(--eu-secondary, var(--secondary-text-color));
        font-variant-numeric: tabular-nums;
      }
      .empty {
        padding: 16px;
        text-align: center;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--eu-secondary, var(--secondary-text-color));
      }
      .no-animations .bar,
      .no-animations .seg-btn,
      .no-animations .seg-ind,
      .no-animations .nav {
        transition: none;
      }
      .no-animations .bar,
      .no-animations .slide {
        animation: none;
      }
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .segmented,
        .trow,
        .seg-ind {
          background: var(--ha-card-background, var(--card-background-color));
        }
      }

      /* Half a phone's width. */
      .card-inner {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner .date-row {
          gap: 4px;
        }
        .card-inner .nav {
          width: 34px;
        }
        .card-inner .date-label {
          font-size: calc(14px * var(--m3-font-scale, 1));
        }
        .card-inner .seg-btn {
          font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
          letter-spacing: -0.03em;
          min-width: 0;
          padding: 0;
        }
        .card-inner .hero-row {
          flex-wrap: wrap;
        }
        .card-inner .hero {
          font-size: calc(32px * (1 + var(--m3-font-scale, 1)) / 2);
        }
        .card-inner .self {
          height: 28px;
          padding: 0 10px;
          font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
          white-space: nowrap;
        }
        .card-inner .trow {
          flex-wrap: wrap;
          gap: 0 8px;
          padding: 8px 12px;
        }
        .card-inner .tname {
          flex: 1 1 calc(100% - 24px);
          font-size: calc(13px * var(--m3-font-scale, 1));
        }
        .card-inner .tkwh {
          margin-right: auto;
          font-size: calc(13px * var(--m3-font-scale, 1));
          white-space: nowrap;
        }
        .card-inner .tcost {
          min-width: 0;
          font-size: calc(13px * var(--m3-font-scale, 1));
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-energy-usage-card": M3EnergyUsageCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-energy-usage-card",
  name: "M3 Energy Usage Card",
  description: "The energy dashboard's use over a day, week or month: date selection, stacked bars and a source table with costs.",
  preview: false,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
