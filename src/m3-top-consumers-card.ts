import { filterAliases } from "./shared/config-migration";
import { TINT } from "./shared/tokens";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { foldNumber, foldReading } from "./shared/folded-row";
import { ShowMoreMotion } from "./shared/show-more";
import { LitElement, html, css, unsafeCSS, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import { repeat } from "lit/directives/repeat.js";
import type {
  HomeAssistant,
  M3TopConsumersCardConfig,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  TopConsumerEntityConfig,
  TopConsumersPeriod,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_TOP_CONSUMERS_RADIUS,
  DEFAULT_TOP_CONSUMERS_ICON,
  DEFAULT_TOP_CONSUMERS_ACCENT,
  DEFAULT_TOP_CONSUMERS_COUNT,
  DEFAULT_TOP_CONSUMERS_NAME_STRIP,
  DEFAULT_TOP_CONSUMERS_PALETTE,
  DEFAULT_COST_CURRENCY,
  TOP_CONSUMERS_ROW_HEIGHT,
  TOP_CONSUMERS_ROW_RADIUS,
  TOP_CONSUMERS_ROW_RADIUS_ACTIVE,
  TOP_CONSUMERS_ICON_SIZE,
  TOP_CONSUMERS_ICON_RADIUS,
  TOP_CONSUMERS_ROW_GAP,
  TOP_CONSUMERS_REST_ROW_HEIGHT,
  TOP_CONSUMERS_REST_ROW_RADIUS,
  TOP_CONSUMERS_REST_ROW_RADIUS_OPEN,
  TOP_CONSUMERS_COMPACT_ROW_HEIGHT,
  TOP_CONSUMERS_COMPACT_ROW_RADIUS,
  TOP_CONSUMERS_FLIP_DURATION_MS,
  TOP_CONSUMERS_REFRESH_MS,
  TOP_CONSUMERS_BAR_TINT_PERCENT,
  TOP_CONSUMERS_BAR_HEIGHT,
  TOP_CONSUMERS_BAR_LABEL_MIN_PERCENT,
  resolveCornerRadius,
  NEW_CARD_ACCENT,
} from "./const";
import { resolveThemeColor, buildCssVars, resolveCommonColors, tintOn, tintInk, foregroundOn , foregroundVars} from "./shared/color-config";
import { glassCardStyles, glassCardClass } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { shouldAnimate, STANDARD_EASING } from "./shared/animation";
import { captureRowRects, flipRows } from "./shared/list-row";
import { activateOnKey } from "./shared/a11y";
import { getEnergyDevices } from "./shared/ha-energy";
import { labelFilter } from "./shared/ha-registry";
import { fetchPeriodChangeByEntity } from "./shared/ha-statistics";
import { followEnergyPeriod, periodFor, periodLabel as energyPeriodLabel, type EnergyPeriod } from "./shared/energy-period";
import { resolveEffectivePrice, formatCurrency } from "./shared/pricing";
import { localize, type TranslationKey, localizeCount } from "./localize";
import { formatNumber } from "./shared/formatting";
import { discoveryChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { iconWell } from "./shared/icon-well";
import { shareSegments } from "./shared/share-segments";

console.info(
  `%c M3-TOP-CONSUMERS-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const EASING = unsafeCSS(STANDARD_EASING);

interface ConsumerRow {
  key: string;
  entity: string;
  name: string;
  icon: string;
  color: string;
  kwh: number;
  cost?: number;
}

function periodWindow(period: TopConsumersPeriod): { start: Date; end: Date; granularity: "hour" | "day" } {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  if (period === "yesterday") {
    const start = new Date(midnight);
    start.setDate(start.getDate() - 1);
    return { start, end: midnight, granularity: "hour" };
  }
  if (period === "week") {
    const start = new Date(midnight);
    start.setDate(start.getDate() - 6);
    return { start, end: now, granularity: "day" };
  }
  if (period === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start, end: now, granularity: "day" };
  }
  return { start: midnight, end: now, granularity: "hour" };
}

/** A period taken from a date selection (#111): up to now at most. */
function linkedWindow(p: EnergyPeriod): { start: Date; end: Date; granularity: "hour" | "day" } {
  const now = new Date();
  return { start: p.start, end: p.end < now ? p.end : now, granularity: p.kind === "day" ? "hour" : "day" };
}

/** The card's own period as a shared one, for a key no other card has set yet. */
function fallbackPeriod(period: TopConsumersPeriod | undefined): EnergyPeriod {
  const now = new Date();
  if (period === "yesterday") return periodFor("day", new Date(now.getTime() - 86_400_000));
  return periodFor(period === "week" ? "week" : period === "month" ? "month" : "day", now);
}

function cleanName(raw: string, patterns: string[]): string {
  let result = raw;
  for (const pattern of patterns) {
    try {
      result = result.replace(new RegExp(pattern), "");
    } catch {
      result = result.split(pattern).join("");
    }
  }
  return result.trim() || raw;
}

@customElement("m3-top-consumers-card")
export class M3TopConsumersCard extends TemplatedCard(LitElement) implements LovelaceCard {
  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-top-consumers-folded", () => false);

  // The rows a "show more" adds or removes ease in and out (shared/show-more.ts).
  protected readonly _moreMotion = new ShowMoreMotion(
    this,
    () => this._expanded,
    () => shouldAnimate(this._config?.animation),
  );

  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3TopConsumersCardConfig;
  @state() private _expanded = false;
  @state() private _consumption = new Map<string, number>();
  @state() private _noDeviceSection = false;
  @state() private _price?: number;
  @state() private _noPriceConfigured = false;


  // The row wash. Shared by render() (which publishes it as a variable) and by
  // the row builders, which need the resolved value to measure their ink.
  private _rowSurface(): string {
    return tintOn(this, "var(--primary-text-color)", undefined, TINT.faint);
  }

  private _refreshTimer?: number;
  private _lastFetchKey?: string;
  /** The period from a date selection, with `collection_key` (#111). */
  @state() private _linked?: EnergyPeriod;
  private _follow?: { stop: () => void };
  /** Display names from the Energy dashboard, by statistic (#111). */
  private _energyNames = new Map<string, string>();
  private _fetchInFlight = false;
  /** A fetch asked for while one ran: its inputs changed, so run again after. */
  private _fetchAgain = false;
  private _rowRects = new Map<string, DOMRect>();

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-top-consumers-card-editor"));
    return document.createElement(
      "m3-top-consumers-card-editor",
    ) as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3TopConsumersCardConfig {
    return {
      type: "custom:m3-top-consumers-card",
      source: "energy",
      glass_background: true,
      accent_color: NEW_CARD_ACCENT,
    };
  }

  public setConfig(config: M3TopConsumersCardConfig): void {
    config = filterAliases(config, "include_label");
    this._fold.configure(config, foldKey(config));
    this._config = {
      glass_background: true,
      animation: "auto",
      source: "energy",
      period: "today",
      top_count: DEFAULT_TOP_CONSUMERS_COUNT,
      rest_mode: "collapse",
      ...config,
    };
  }

  public getCardSize(): number {
    return 5;
  }

  public getGridOptions(): LovelaceGridOptions {
    return {
      columns: "full",
      rows: "auto",
      min_rows: 5,
    };
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _formatKwh(value: number): string {
    return formatNumber(this._language, value, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._refreshTimer = window.setInterval(() => {
      this._lastFetchKey = undefined;
      this._maybeFetch();
    }, TOP_CONSUMERS_REFRESH_MS);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._refreshTimer !== undefined) {
      window.clearInterval(this._refreshTimer);
      this._refreshTimer = undefined;
    }
    this._detach();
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
      () => fallbackPeriod(this._config?.period),
      (p) => {
        this._linked = p;
        this._maybeFetch();
      },
    );
    this._follow = follow;
    this._linked = follow.period;
  }

  private _detach(): void {
    this._follow?.stop();
    this._follow = undefined;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has("_config")) {
      this._detach();
      this._linked = undefined;
    }
    this._attach();
    if (changed.has("hass") || changed.has("_config")) {
      this._maybeFetch();
    }
    this._rowRects = captureRowRects(this.renderRoot);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (shouldAnimate(this._config?.animation)) {
      flipRows(this.renderRoot, this._rowRects, TOP_CONSUMERS_FLIP_DURATION_MS);
    }
  }

  private _maybeFetch(): void {
    if (!this.hass || !this._config) return;
    const key = JSON.stringify({
      source: this._config.source,
      entities: this._config.entities?.map((e) => e.entity),
      labels: [this._config.include_label, this._config.exclude_label],
      period: this._config.period,
      unitMode: this._config.unit_mode,
      priceSource: this._config.price_source,
      linked: this._linked ? [this._linked.kind, this._linked.start.getTime()] : undefined,
      priceEntity: this._config.price_entity,
      price: this._config.price,
    });
    if (key === this._lastFetchKey) return;
    this._lastFetchKey = key;
    this._fetchData();
  }

  private async _fetchData(): Promise<void> {
    if (!this.hass) return;
    if (this._fetchInFlight) {
      this._fetchAgain = true;
      return;
    }
    this._fetchInFlight = true;
    try {
      let entityIds: string[];
      if (this._config!.source === "entities") {
        entityIds = (this._config!.entities ?? []).map((e) => e.entity);
        this._noDeviceSection = false;
      } else {
        const devices = await getEnergyDevices(this.hass);
        if (!devices) {
          this._noDeviceSection = true;
          this._consumption = new Map();
          return;
        }
        this._noDeviceSection = false;
        // Labels narrow the Energy dashboard's devices; a list named by hand is taken as it is (#118).
        const labelled = labelFilter(this.hass, this._config!.include_label, this._config!.exclude_label);
        entityIds = devices.map((d) => d.stat).filter(labelled);
        // The names set in the Energy dashboard win over the entities' own (#111).
        this._energyNames = new Map(devices.flatMap((d) => (d.name ? [[d.stat, d.name] as [string, string]] : [])));
      }
      const { start, end, granularity } = this._linked
        ? linkedWindow(this._linked)
        : periodWindow(this._config!.period ?? "today");
      this._consumption = await fetchPeriodChangeByEntity(this.hass, entityIds, start, end, granularity);

      if (this._config!.unit_mode === "cost") {
        this._price = await resolveEffectivePrice(this.hass, this._config!, start, end);
        this._noPriceConfigured = this._price === undefined;
      } else {
        this._noPriceConfigured = false;
      }
    } catch (e) {
      console.error("m3-top-consumers-card: failed to load consumption data", e);
    } finally {
      this._fetchInFlight = false;
      if (this._fetchAgain) {
        this._fetchAgain = false;
        void this._fetchData();
      }
    }
  }

  private _sourceEntities(): TopConsumerEntityConfig[] {
    if (this._config?.source === "entities") return this._config.entities ?? [];
    return Array.from(this._consumption.keys()).map((entity) => ({ entity }));
  }

  private _buildRows(): ConsumerRow[] {
    if (!this.hass || !this._config) return [];
    const nameStrip = this._config.name_strip ?? DEFAULT_TOP_CONSUMERS_NAME_STRIP;
    const palette = this._config.palette?.length ? this._config.palette : DEFAULT_TOP_CONSUMERS_PALETTE;

    const costMode = this._config.unit_mode === "cost" && this._price !== undefined;

    const rows = this._sourceEntities()
      .map((entry, index): ConsumerRow | undefined => {
        const kwh = this._consumption.get(entry.entity) ?? 0;
        if (kwh <= 0) return undefined;
        const state = this.hass!.states[entry.entity];
        const dashName = this._energyNames.get(entry.entity);
        const rawName = entry.name || dashName || state?.attributes.friendly_name || entry.entity;
        const name = entry.name || dashName ? rawName : cleanName(rawName, nameStrip);
        const color = entry.color
          ? resolveThemeColor(entry.color)
          : palette[index % palette.length];
        return {
          key: entry.entity,
          entity: entry.entity,
          name,
          icon: entry.icon || state?.attributes.icon || "mdi:power-plug",
          color,
          kwh,
          cost: costMode ? kwh * this._price! : undefined,
        };
      })
      .filter((r): r is ConsumerRow => !!r);

    rows.sort((a, b) => (costMode ? (b.cost ?? 0) - (a.cost ?? 0) : b.kwh - a.kwh));
    return rows;
  }

  private _moreInfo(entityId: string): () => void {
    return () => openEntityDetail(this, entityId);
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    // In "energy" mode the rows come from fetched statistics rather than from
    // states, so _consumption is what the card actually reads; _sourceEntities
    // covers both that and the configured list.
    return discoveryChangeMatters(
      changed,
      this.hass,
      this._sourceEntities().map((e) => e.entity),
    );
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;

    const accentColor = this._config.accent_color
      ? resolveThemeColor(this._config.accent_color)
      : DEFAULT_TOP_CONSUMERS_ACCENT;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(
      this._config,
    );

    const radius = resolveCornerRadius(
      this._config.radius ?? DEFAULT_TOP_CONSUMERS_RADIUS,
      this._config.corners,
    );

    const name = this._config.name || this._t("top_consumers_default_name");
    const icon = this._config.icon || DEFAULT_TOP_CONSUMERS_ICON;
    const periodLabel = this._linked
      ? energyPeriodLabel(this._linked, this._language, new Date(), { today: this._t("top_consumers_period_today"), yesterday: this._t("top_consumers_period_yesterday") })
      : this._t(`top_consumers_period_${this._config.period ?? "today"}` as TranslationKey);
    const costMode = this._config.unit_mode === "cost";
    const currency = this._config.currency || DEFAULT_COST_CURRENCY;

    // The glyph sits on this well, not on the card, so its contrast has to be
    // measured against the well.
    const iconWellCss = tintOn(this, accentColor, this._config.accent_opacity, TINT.container);
    const rowSurfaceCss = this._rowSurface();
    const cssVars = buildCssVars({
      "tc-row-bg": rowSurfaceCss,
      "m3p-icon-color": foregroundOn(accentColor, iconWellCss, 3, this),
      "m3p-icon-bg": iconWellCss,
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "tc-accent": accentColor,
      // Fills keep the accent; these twins carry it where it is text.
      ...foregroundVars(this, {
        "tc-accent": accentColor,
      }),
    });

    if (this._noDeviceSection) {
      return html`
        <ha-card style=${`${cssVars} border-radius: ${radius};`}>
          <div
            class="card-inner ${glassCardClass(this._config.glass_background)}"
            style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
          >
            ${renderCardHeader({ icon, name, subtitle: periodLabel })}
            <div class="empty-state">
              ${this._t("top_consumers_no_device_section")}
              <a href="/config/energy">${this._t("top_consumers_open_energy_settings")}</a>
            </div>
          </div>
        </ha-card>
      `;
    }

    if (costMode && this._noPriceConfigured) {
      return html`
        <ha-card style=${`${cssVars} border-radius: ${radius};`}>
          <div
            class="card-inner ${glassCardClass(this._config.glass_background)}"
            style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
          >
            ${renderCardHeader({ icon, name, subtitle: periodLabel })}
            <div class="empty-state">
              ${this._t("cost_no_price_configured")}
              ${this._config.price_source === "energy_dashboard" || !this._config.price_source
                ? html`<a href="/config/energy">${this._t("top_consumers_open_energy_settings")}</a>`
                : nothing}
            </div>
          </div>
        </ha-card>
      `;
    }

    const allRows = this._buildRows();
    const topCount = this._config.top_count ?? DEFAULT_TOP_CONSUMERS_COUNT;
    const restMode = this._config.rest_mode ?? "collapse";

    const visibleRows = restMode === "show_all" ? allRows : allRows.slice(0, topCount);
    const restRows = restMode === "show_all" ? [] : allRows.slice(topCount);

    const total = allRows.reduce((sum, r) => sum + (costMode ? (r.cost ?? 0) : r.kwh), 0);
    const maxValue = Math.max(...visibleRows.map((r) => (costMode ? (r.cost ?? 0) : r.kwh)), costMode ? 0.01 : 1);
    const restSum = restRows.reduce((sum, r) => sum + (costMode ? (r.cost ?? 0) : r.kwh), 0);

    const subtitle =
      this._config.subtitle ||
      `${periodLabel} · ${localizeCount("top_consumers_device_count", allRows.length, this._language)}`;

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)} ${shouldAnimate(this._config?.animation) ? "" : "no-animations"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${renderCardHeader({
            icon,
            name,
            subtitle,
            right: this._fold.right(this._fold.folded
              ? costMode
                ? foldReading(formatCurrency(total, currency, this._language))
                : foldReading(foldNumber(total, this._language), "kWh")
              : costMode
              ? html`
                  <div class="total-value">
                    <div class="total-number" data-fold-part="reading">${formatCurrency(total, currency, this._language)}</div>
                  </div>
                `
              : html`
                  <div class="total-value">
                    <div class="total-number" data-fold-part="reading">${this._formatKwh(total)}</div>
                    <div class="total-unit">${this._t("top_consumers_total_suffix")}</div>
                  </div>
                `, String(name)),
          })}
          ${this._fold.folded
            ? nothing
            : html`

          ${allRows.length === 0
            ? html`<div class="empty-state">${this._t("top_consumers_empty").replace("{period}", periodLabel)}</div>`
            : this._config.layout === "bar" && total > 0
              ? this._renderShareBar(allRows, costMode, currency)
              : html`
                <div class="row-list">
                  ${repeat(
                    visibleRows,
                    (r) => r.key,
                    (r) => this._renderRow(r, maxValue, total, costMode, currency),
                  )}
                </div>

                ${restMode === "collapse" && restRows.length > 0
                  ? html`
                      <button
                        class="rest-toggle ${this._expanded ? "open" : ""}"
                        @click=${() => (this._expanded = !this._expanded)}
                      >
                        <ha-icon icon="mdi:dots-horizontal"></ha-icon>
                        <span class="rest-label"
                          >${localizeCount("top_consumers_more_devices", restRows.length, this._language)}</span
                        >
                        <span class="rest-sum"
                          >${costMode
                            ? formatCurrency(restSum, currency, this._language)
                            : `${this._formatKwh(restSum)} kWh`}</span
                        >
                        <ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon>
                      </button>
                      ${this._expanded
                        ? html`
                            <div class="row-list compact-list">
                              ${repeat(
                                restRows,
                                (r) => r.key,
                                (r) => this._renderCompactRow(r, costMode, currency),
                              )}
                            </div>
                          `
                        : nothing}
                    `
                  : nothing}
              `}
              `}
        </div>
      </ha-card>
    `;
  }

  /** `layout: bar`: every row as its share of one bar, the names and values below. */
  private _renderShareBar(rows: ConsumerRow[], costMode: boolean, currency: string) {
    const restMode = this._config!.rest_mode ?? "collapse";
    const topCount = restMode === "show_all" ? rows.length : (this._config!.top_count ?? DEFAULT_TOP_CONSUMERS_COUNT);
    const segments = shareSegments(rows, (r) => (costMode ? (r.cost ?? 0) : r.kwh), topCount);
    const restRows = rows.slice(topCount);
    const expandable = restMode === "collapse";
    const toggle = () => {
      if (expandable) this._expanded = !this._expanded;
    };
    const format = (v: number) => (costMode ? formatCurrency(v, currency, this._language) : this._formatKwh(v));
    const tint = (color: string) => tintOn(this, color, TOP_CONSUMERS_BAR_TINT_PERCENT, TINT.container);
    const color = (row?: ConsumerRow) => row?.color ?? "var(--secondary-text-color)";
    const labelled = (percent: number) => percent >= TOP_CONSUMERS_BAR_LABEL_MIN_PERCENT;

    return html`
      <div class="share-bar" style=${`gap: ${segments.length > 20 ? 1 : 2}px;`} aria-hidden="true">
        ${segments.map(
          (s) => html`
            <div
              class="share-segment ${!s.row && !expandable ? "static" : ""}"
              style=${`flex-grow: ${s.share}; min-width: min(6px, ${60 / segments.length}%); background: ${tint(color(s.row))}; color: ${tintInk(this, color(s.row), TOP_CONSUMERS_BAR_TINT_PERCENT, TINT.container, 4.5)};`}
              @click=${s.row ? this._moreInfo(s.row.entity) : toggle}
            >
              ${labelled(s.percent)
                ? html`<ha-icon icon=${s.row?.icon ?? "mdi:dots-horizontal"}></ha-icon><span>${s.percent} %</span>`
                : nothing}
            </div>
          `,
        )}
      </div>
      <div class="share-legend">
        ${segments.map((s) => {
          const label = s.row?.name ?? this._t("top_consumers_other");
          return html`
            <button
              class="share-entry"
              ?disabled=${!s.row && !expandable}
              aria-expanded=${!s.row && expandable ? String(this._expanded) : nothing}
              title=${label}
              @click=${s.row ? this._moreInfo(s.row.entity) : toggle}
            >
              <span class="share-dot" style=${`background: ${tint(color(s.row))};`}></span>
              <span class="share-name">${label}</span>
              <span class="share-percent">
                ${costMode
                  ? `${this._formatKwh(s.row ? s.row.kwh : restRows.reduce((sum, r) => sum + r.kwh, 0))} kWh · `
                  : ""}${s.percent} %
              </span>
              <span class="share-value">${format(s.value)}</span>
            </button>
          `;
        })}
      </div>
      ${expandable && this._expanded && restRows.length > 0
        ? html`<div class="row-list compact-list">
            ${repeat(
              restRows,
              (r) => r.key,
              (r) => this._renderCompactRow(r, costMode, currency),
            )}
          </div>`
        : nothing}
    `;
  }

  private _renderRow(
    row: ConsumerRow,
    maxValue: number,
    total: number,
    costMode: boolean,
    currency: string,
  ) {
    const rowValue = costMode ? (row.cost ?? 0) : row.kwh;
    const barPct = Math.max(0, Math.min(100, (rowValue / maxValue) * 100));
    const pctOfTotal = total > 0 ? Math.round((rowValue / total) * 100) : 0;
    const subtitle = costMode
      ? `${this._formatKwh(row.kwh)} kWh · ${pctOfTotal} % ${this._t("top_consumers_of_total_cost")}`
      : `${pctOfTotal} % ${this._t("top_consumers_of_total")}`;
    return html`
      <div
        class="row"
        data-row-key=${row.key}
        role="button"
        tabindex="0"
        aria-label=${row.name}
        @click=${this._moreInfo(row.entity)}
        @keydown=${activateOnKey(this._moreInfo(row.entity))}
        title=${row.name}
      >
        <div class="bar-fill" style=${`width: ${barPct}%; background: ${tintOn(this, row.color, undefined, TINT.container)};`}></div>
        <div class="icon-squircle" style=${`background: ${iconWell(tintOn(this, row.color, undefined, TINT.container))}; color: ${tintInk(this, row.color, undefined, TINT.container, 3)};`}>
          <ha-icon icon=${row.icon}></ha-icon>
        </div>
        <div class="row-text">
          <div class="row-name">${row.name}</div>
          <div class="row-percent">${subtitle}</div>
        </div>
        <div class="row-value" style=${`color: ${foregroundOn(row.color, this._rowSurface(), 4.5, this)};`}>
          ${costMode ? formatCurrency(rowValue, currency, this._language) : this._formatKwh(rowValue)}
        </div>
      </div>
    `;
  }

  private _renderCompactRow(row: ConsumerRow, costMode: boolean, currency: string) {
    const rowValue = costMode ? (row.cost ?? 0) : row.kwh;
    return html`
      <div
        class="row compact"
        data-row-key=${row.key}
        role="button"
        tabindex="0"
        aria-label=${row.name}
        @click=${this._moreInfo(row.entity)}
        @keydown=${activateOnKey(this._moreInfo(row.entity))}
        title=${row.name}
      >
        <div class="icon-squircle small" style=${`background: ${iconWell(tintOn(this, row.color, undefined, TINT.container))}; color: ${tintInk(this, row.color, undefined, TINT.container, 3)};`}>
          <ha-icon icon=${row.icon}></ha-icon>
        </div>
        <div class="row-name">${row.name}</div>
        <div class="row-value" style=${`color: ${foregroundOn(row.color, this._rowSurface(), 4.5, this)};`}>
          ${costMode ? formatCurrency(rowValue, currency, this._language) : this._formatKwh(rowValue)}
        </div>
      </div>
    `;
  }

  static styles = [
    cardFoldStyles,
    glassCardStyles,
    cardHeaderStyles,
    css`
      .total-value {
        flex-shrink: 0;
        text-align: right;
      }

      .total-number {
        font-size: calc(20px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.1;
        color: var(--tc-accent-fg, var(--tc-accent));
      }

      .total-unit {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.6, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text);
      }

      .row-list {
        display: flex;
        flex-direction: column;
        gap: ${TOP_CONSUMERS_ROW_GAP}px;
      }

      .share-bar {
        display: flex;
        gap: 2px;
        height: ${TOP_CONSUMERS_BAR_HEIGHT}px;
        border-radius: ${TOP_CONSUMERS_ROW_RADIUS}px;
        overflow: hidden;
      }

      .share-segment {
        flex-basis: 0;
        /* The label below answers to the segment's own width. */
        container-type: inline-size;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        overflow: hidden;
        white-space: nowrap;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
      }

      .share-segment.static {
        cursor: default;
      }

      .share-segment ha-icon {
        --mdc-icon-size: 17px;
      }

      /* A narrow segment drops the icon first, then the text: never clipped. */
      @container (max-width: 64px) {
        .share-segment ha-icon {
          display: none;
        }
      }

      @container (max-width: 34px) {
        .share-segment span {
          display: none;
        }
      }

      .share-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 16px;
        margin-top: 8px;
      }

      .share-entry {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        max-width: 100%;
        padding: 4px 0;
        border: none;
        background: none;
        font-family: inherit;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-text);
        cursor: pointer;
      }

      .share-entry:disabled {
        cursor: default;
      }

      .share-entry:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      .share-dot {
        flex-shrink: 0;
        width: 10px;
        height: 10px;
        border-radius: 3px;
      }

      .share-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .share-percent {
        opacity: 0.6;
        color: var(--m3p-secondary-text);
      }

      .share-value {
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .share-legend + .compact-list {
        margin-top: 8px;
      }

      .row {
        position: relative;
        height: ${TOP_CONSUMERS_ROW_HEIGHT}px;
        border-radius: ${TOP_CONSUMERS_ROW_RADIUS}px;
        background: var(--tc-row-bg);
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 12px;
        overflow: hidden;
        cursor: pointer;
        box-sizing: border-box;
        transition: border-radius 350ms ${EASING};
      }

      .row:active {
        border-radius: ${TOP_CONSUMERS_ROW_RADIUS_ACTIVE}px;
      }

      .row:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      .row.compact {
        height: ${TOP_CONSUMERS_COMPACT_ROW_HEIGHT}px;
        border-radius: ${TOP_CONSUMERS_COMPACT_ROW_RADIUS}px;
        opacity: 0.65;
      }

      .bar-fill {
        position: absolute;
        inset: 0 auto 0 0;
        border-radius: inherit;
        pointer-events: none;
      }

      .icon-squircle {
        position: relative;
        flex-shrink: 0;
        width: ${TOP_CONSUMERS_ICON_SIZE}px;
        height: ${TOP_CONSUMERS_ICON_SIZE}px;
        border-radius: ${TOP_CONSUMERS_ICON_RADIUS}px;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .icon-squircle.small {
        width: 22px;
        height: 22px;
        border-radius: 8px;
      }

      .icon-squircle ha-icon {
        --mdc-icon-size: 17px;
      }

      .icon-squircle.small ha-icon {
        --mdc-icon-size: 13px;
      }

      .row-text {
        position: relative;
        flex: 1;
        min-width: 0;
      }

      .row-name {
        position: relative;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--m3p-text);
      }

      .row.compact .row-name {
        flex: 1;
        min-width: 0;
      }

      .row-percent {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.5, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .row-value {
        position: relative;
        flex-shrink: 0;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .rest-toggle {
        width: 100%;
        height: ${TOP_CONSUMERS_REST_ROW_HEIGHT}px;
        border-radius: ${TOP_CONSUMERS_REST_ROW_RADIUS}px;
        border: none;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-low, 4%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-text);
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 14px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-family: inherit;
        cursor: pointer;
        transition: border-radius 350ms ${EASING};
      }

      .rest-toggle.open {
        border-radius: ${TOP_CONSUMERS_REST_ROW_RADIUS_OPEN}px;
      }

      .rest-toggle ha-icon {
        --mdc-icon-size: 18px;
      }

      .rest-label {
        flex: 1;
        text-align: left;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .rest-sum {
        font-weight: 700;
      }

      .chevron {
        transition: transform 250ms ${EASING};
      }

      .rest-toggle.open .chevron {
        transform: rotate(180deg);
      }

      .card-inner.no-animations .rest-toggle,
      .card-inner.no-animations .chevron,
      .card-inner.no-animations .row {
        transition: none;
      }

      .empty-state {
        text-align: center;
        font-size: calc(13px * var(--m3-font-scale, 1));
        opacity: max(0.6, var(--m3-quiet-min, 0));
        padding: 16px 0;
        color: var(--m3p-secondary-text);
      }

      .empty-state a {
        display: block;
        margin-top: 6px;
        color: var(--tc-accent-fg, var(--tc-accent));
      }

      /* Safari gained color-mix() in 16.2, and an iPod touch 7 or an iPad Air 2
         stops at iOS 15. A plain declaration before each mix cannot serve as the
         fallback: every one of them contains var(), which defers the check until
         after substitution, where failure yields unset rather than the previous
         declaration — the tint did not fade, the fill disappeared entirely. This
         block is the one those browsers alone can see; the tint is what it gives
         up. Backticks are not allowed in here: this is a css template literal. */
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .rest-toggle {
          background: var(--ha-card-background, var(--card-background-color));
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
        .card-inner .m3-header > .total-value, .card-inner .m3-fold-right {
          flex: 1 1 100%;
        }
        .card-inner .m3-fold-right .total-value {
          flex: 1;
        }
        .card-inner .total-value {
          display: flex;
          align-items: baseline;
          gap: 6px;
          text-align: left;
        }
        .card-inner .row .icon-squircle {
          display: none;
        }
        .card-inner .row-percent {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
      `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-top-consumers-card": M3TopConsumersCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-top-consumers-card",
  name: "M3 Top Consumers Card",
  description:
    "The biggest single consumers from the energy dashboard, ranked.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
