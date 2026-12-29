import { filterAliases } from "./shared/config-migration";
import { TINT } from "./shared/tokens";
import { ExpandSheet, opensInSheet } from "./shared/expand-sheet";
import { LitElement, html, svg, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import { repeat } from "lit/directives/repeat.js";
import type {
  HaActionConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3PlantCardConfig,
  PlantEntryConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_PLANT_ICON,
  DEFAULT_PLANT_OVERDUE_HOURS,
  DEFAULT_PLANT_RADIUS,
  DEFAULT_PLANT_THRESHOLD,
  PLANT_COLORS,
  PLANT_HISTORY_DAYS,
  PLANT_HISTORY_REFRESH_MS,
  PLANT_TILE_MIN_HEIGHT_PX,
  PLANT_WELL_PX,
  resolveCornerRadius,
  COMPACT_ROW_MIN_HEIGHT_PX,
  COMPACT_PILL_MIN_HEIGHT_PX,
} from "./const";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintOn } from "./shared/color-config";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { isReducedMotion, shouldAnimate } from "./shared/animation";
import { snapshotCard, playExpandMorph, type MorphSnapshot } from "./shared/expand-morph";
import { easeFoldHeight, foldBlocks, fadeInNewBlocks } from "./shared/fold-arrow";
import { playLeaving, standing, type Standing } from "./shared/leaving";
import { localize, localizeConfigError, type TranslationKey, localizeCount } from "./localize";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { navigateTo, runHaAction } from "./shared/actions";
import { activateOnKey } from "./shared/a11y";
import { formatNumber } from "./shared/formatting";
import { shapePath, fittedRadius, type ShapeName } from "./shared/shapes";
import { discoverMoistureEntities, entityNameFrom, areaInfo, areaOrder, floorName } from "./shared/ha-registry";
import { areaFloorOpts, areaFloorId, entityAreaId } from "./shared/area-floor";
import { discoveryChangeMatters } from "./shared/should-update";
import { formatHeldFor, type HistoryRow } from "./shared/state-since";
import { captureRowRects, flipRows } from "./shared/list-row";
import { confirmDialogStyles, renderConfirmDialog, type ConfirmRequest } from "./shared/confirm-dialog";
import { syncDialogOpenState } from "./shared/popup-card";
import {
  drySince,
  isWatering,
  plantState,
  sortPlants,
  waterService,
  wateringMinutesLeft,
  type PlantState,
} from "./shared/plants";
import {
  deviceLimit,
  moistureSource,
  PLANT_READING_ICONS,
  plantMoisture,
  plantReadings,
  plantWatched,
  readingBar,
  withoutPlantDoubles,
  type PlantReading,
} from "./shared/plant-readings";

console.info(
  `%c M3-PLANT-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #81c784; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #81c784; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const DASH = "–";
const HOUR_MS = 3_600_000;

/** Each state reads by shape and words as well as colour. */
const STATE_SHAPE: Record<PlantState, ShapeName> = { ok: "squircle", dry: "cookie", overdue: "flower", wet: "scallop", unknown: "squircle" };

interface PlantRow {
  entity: string;
  name: string;
  icon: string;
  areaId?: string;
  areaName?: string;
  areaIcon?: string;
  floorId?: string;
  moisture?: number;
  threshold: number;
  ownThreshold: boolean;
  state: PlantState;
  drySince?: number;
  valve?: string;
  readings: PlantReading[];
}

interface Group {
  key: string;
  name: string;
  icon?: string;
  areaId?: string;
  rows: PlantRow[];
}

/**
 * Plants and their soil moisture (#165): a list like the climate overview,
 * the thirstiest on top. Dry, overdue and too wet read by shape, colour and
 * words; a valve waters from the row. Compact sizes as on the waste card.
 */
@customElement("m3-plant-card")
export class M3PlantCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3PlantCardConfig;
  @state() private _discovered: string[] = [];
  /** entity → when it went dry, from the recorder. */
  @state() private _drySince = new Map<string, number>();
  @state() private _expanded = false;
  private _morph?: MorphSnapshot;
  private _fold?: { height: number; stood: Standing; rows: Set<Element> };
  @state() private _showFull = false;
  /** `expand_mode: sheet`: the full card in the bottom sheet instead (#179). */
  private readonly _expandSheet = new ExpandSheet(this, () => this._config);
  @state() private _confirm?: ConfirmRequest;
  @state() private _now = Date.now();
  private _discoverKey?: string;
  private _historyKey?: string;
  private _historyAt = 0;
  private _timer?: number;
  private _rowRects?: Map<string, DOMRect>;

  public setConfig(config: M3PlantCardConfig): void {
    config = filterAliases(config, "include_label");
    if (!config) throw new Error("m3-plant-card: " + localizeConfigError("config_invalid", this.hass));
    this._config = config;
    this._discoverKey = undefined;
    this._historyKey = undefined;
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-plant-card-editor"));
    return document.createElement("m3-plant-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3PlantCardConfig {
    return { type: "custom:m3-plant-card", auto_discover: true, glass_background: true };
  }

  private get _layout(): "full" | "row" | "tile" | "pill" {
    const l = this._config?.layout;
    return l === "row" || l === "tile" || l === "pill" ? l : "full";
  }

  public getCardSize(): number {
    const l = this._layout;
    if (l === "row" || l === "pill") return this._showFull ? 5 : 1;
    if (l === "tile") return this._showFull ? 5 : 3;
    return 2 + Math.min(8, this._plantIds().length);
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
    this._timer = window.setInterval(() => {
      this._now = Date.now();
      if (this._now - this._historyAt > PLANT_HISTORY_REFRESH_MS) this._historyKey = undefined;
    }, 60_000);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._timer) window.clearInterval(this._timer);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  // ---- sources ---------------------------------------------------------------

  private _plantIds(): string[] {
    const cfg = this._config;
    if (!cfg) return [];
    const own = (cfg.plants ?? []).map((p) => p.entity).filter(Boolean);
    if (!cfg.auto_discover) return own;
    const excluded = new Set(cfg.exclude_entities ?? []);
    const found = this._discovered.filter((id) => !excluded.has(id) && !own.includes(id));
    return [...new Set([...own, ...(this.hass ? withoutPlantDoubles(this.hass, own, found) : found)])];
  }

  private _entry(id: string): PlantEntryConfig | undefined {
    return this._config?.plants?.find((p) => p.entity === id);
  }

  private _valveIds(): string[] {
    const cfg = this._config;
    return [...(cfg?.plants ?? []).map((p) => p.valve), ...(cfg?.areas ?? []).map((a) => a.valve)].filter((v): v is string => !!v);
  }

  private _envIds(): string[] {
    if (!this.hass || this._config?.group_by !== "area" && this._config?.group_by !== "floor") return [];
    const out: string[] = [];
    for (const id of this._plantIds()) {
      const area = this._entry(id)?.area ?? entityAreaId(this.hass, id);
      const info = area ? areaInfo(this.hass, area) : undefined;
      if (info?.temperatureEntity) out.push(info.temperatureEntity);
      if (info?.humidityEntity) out.push(info.humidityEntity);
    }
    return out;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const hass = this.hass;
    const kinds = this._config?.readings ?? [];
    const ids = this._plantIds();
    const near = hass ? ids.flatMap((id) => plantWatched(hass, id, kinds, this._entry(id))) : [];
    return discoveryChangeMatters(changed, hass, [...ids, ...near, ...this._valveIds(), ...this._envIds()]);
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate?.(changed);
    this._maybeDiscover();
    this._rowRects = captureRowRects(this.renderRoot);
    if (!this.hasUpdated) return;
    if (changed.has("_showFull")) this._morph = snapshotCard(this.renderRoot);
    if (changed.has("_expanded")) {
      const inner = this.renderRoot.querySelector<HTMLElement>(".card-inner");
      this._fold = { height: inner?.offsetHeight ?? 0, stood: standing(inner), rows: foldBlocks(this.renderRoot.querySelector<HTMLElement>(".list")) };
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._maybeHistory();
    const motion = shouldAnimate(this._config?.animation);
    if (this._morph) {
      void playExpandMorph(this.renderRoot, this._morph, motion);
      // Opened: the rows follow the blocks in, one after the other.
      const list = this.renderRoot.querySelector<HTMLElement>(".list");
      if (list && this._showFull) fadeInNewBlocks(list, new Set([list]), motion);
      this._morph = undefined;
      this._rowRects = undefined;
    }
    if (this._fold) {
      const inner = this.renderRoot.querySelector<HTMLElement>(".card-inner");
      if (easeFoldHeight(inner, this._fold.height, motion) < 0) playLeaving(inner, this._fold.stood, motion);
      fadeInNewBlocks(this.renderRoot.querySelector<HTMLElement>(".list"), this._fold.rows, motion);
      this._fold = undefined;
    }
    if (motion && this._rowRects) flipRows(this.renderRoot, this._rowRects, 400);
    syncDialogOpenState(this.renderRoot.querySelector("dialog.m3-confirm") as HTMLDialogElement | null, this._confirm !== undefined);
  }

  private _maybeDiscover(): void {
    const cfg = this._config;
    if (!this.hass || !cfg?.auto_discover) return;
    const key = JSON.stringify([cfg.include_area, cfg.exclude_area, cfg.include_floor, cfg.exclude_floor, cfg.include_label, cfg.exclude_label, cfg.exclude_entities]);
    if (key === this._discoverKey) return;
    this._discoverKey = key;
    void discoverMoistureEntities(this.hass, {
      ...areaFloorOpts(cfg),
      includeLabels: cfg.include_label,
      excludeLabels: cfg.exclude_label,
      excludeEntities: cfg.exclude_entities,
    })
      .then((ids) => (this._discovered = ids))
      .catch((e) => console.error("m3-plant-card: discovery failed", e));
  }

  private _threshold(id: string): number {
    const device = this.hass ? deviceLimit(this.hass, id, "min", "moisture") : undefined;
    return this._entry(id)?.threshold ?? device ?? this._config?.moisture_threshold ?? DEFAULT_PLANT_THRESHOLD;
  }

  /**
   * "Dry since" for the plants below their minimum, in one recorder call;
   * asked again when one goes dry or recovers, and every half hour.
   */
  private _maybeHistory(): void {
    const hass = this.hass;
    if (!hass || !this._config) return;
    const dry = this._plantIds().filter((id) => {
      const m = plantMoisture(hass, id);
      return m !== undefined && m < this._threshold(id);
    });
    const key = JSON.stringify(dry.map((id) => [id, this._threshold(id)]));
    if (key === this._historyKey) return;
    this._historyKey = key;
    this._historyAt = Date.now();
    if (!dry.length) {
      this._drySince = new Map();
      return;
    }
    const windowStart = Date.now() - PLANT_HISTORY_DAYS * 86_400_000;
    // A plant entity keeps moisture in an attribute, its history needs them;
    // or it leaves the reading to a sensor, whose history is asked instead.
    const source = new Map(dry.map((id) => [id, moistureSource(hass, id) ?? id]));
    const attrs = [...source.values()].some((id) => id.startsWith("plant."));
    void hass
      .callWS<Record<string, (HistoryRow & { a?: Record<string, unknown> })[]>>({
        type: "history/history_during_period",
        start_time: new Date(windowStart).toISOString(),
        entity_ids: [...new Set(source.values())],
        minimal_response: !attrs,
        no_attributes: !attrs,
        significant_changes_only: false,
      })
      .then((res) => {
        const out = new Map<string, number>();
        for (const id of dry) {
          const from = source.get(id)!;
          const rows = (res?.[from] ?? []).map((r) => (from.startsWith("plant.") ? { s: String(r.a?.moisture ?? ""), lc: r.lc, lu: r.lu } : r));
          out.set(id, drySince(rows, this._threshold(id), windowStart));
        }
        this._drySince = out;
      })
      .catch((e) => console.warn("m3-plant-card: history failed", e));
  }

  // ---- model -------------------------------------------------------------------

  private _rows(): PlantRow[] {
    const hass = this.hass!;
    const cfg = this._config!;
    const overdueDefault = cfg.overdue_after ?? DEFAULT_PLANT_OVERDUE_HOURS;
    const rows = this._plantIds().map((id): PlantRow => {
      const st = hass.states[id];
      const e = this._entry(id);
      const areaId = e?.area ?? entityAreaId(hass, id);
      const area = areaId ? areaInfo(hass, areaId) : undefined;
      const moisture = plantMoisture(hass, id);
      const threshold = this._threshold(id);
      const since = this._drySince.get(id);
      const state = plantState({
        moisture,
        threshold,
        max: e?.max ?? deviceLimit(hass, id, "max", "moisture") ?? cfg.moisture_max,
        drySince: moisture !== undefined && moisture < threshold ? since : undefined,
        overdueAfterMs: (e?.overdue_after ?? overdueDefault) * HOUR_MS,
        now: this._now,
      });
      return {
        entity: id,
        name: e?.name || entityNameFrom(hass, id, cfg.name_source),
        icon: e?.icon || (st?.attributes.icon as string | undefined) || "mdi:sprout-outline",
        areaId,
        areaName: area?.name,
        areaIcon: area?.icon,
        floorId: areaId ? areaFloorId(hass, areaId) : undefined,
        moisture,
        threshold,
        ownThreshold: e?.threshold !== undefined || deviceLimit(hass, id, "min", "moisture") !== undefined,
        state,
        drySince: state === "dry" || state === "overdue" ? since : undefined,
        valve: e?.valve,
        readings: cfg.readings?.length ? plantReadings(hass, id, cfg.readings, e) : [],
      };
    });
    return sortPlants(rows, cfg.sort ?? "thirst", areaOrder(hass));
  }

  private _groups(rows: PlantRow[]): Group[] {
    const hass = this.hass!;
    const by = this._config?.group_by;
    if (by !== "area" && by !== "floor") return [{ key: "all", name: "", rows }];
    const map = new Map<string, Group>();
    for (const r of rows) {
      const key = by === "area" ? (r.areaId ?? "") : (r.floorId ?? "");
      let g = map.get(key);
      if (!g) {
        const name = by === "area" ? (r.areaName ?? this._t("plant_no_area")) : (floorName(hass, r.floorId) ?? this._t("plant_no_floor"));
        g = { key, name, icon: by === "area" ? r.areaIcon : "mdi:home-floor-1", areaId: by === "area" ? r.areaId : undefined, rows: [] };
        map.set(key, g);
      }
      g.rows.push(r);
    }
    const order = areaOrder(hass);
    // Groups follow their most urgent plant, as the rows inside do, unless sorted by area.
    const groups = [...map.values()];
    if (this._config?.sort === "area" || this._config?.sort === "name") return groups.sort((a, b) => (by === "area" ? order(a.areaId, b.areaId) : a.name.localeCompare(b.name)));
    return groups;
  }

  private _colors(): Record<PlantState, string> {
    const cfg = this._config!;
    const own = (v: string | undefined, d: string) => (v ? resolveThemeColor(v) : d);
    return {
      ok: own(cfg.ok_color, PLANT_COLORS.ok),
      dry: own(cfg.dry_color, PLANT_COLORS.dry),
      overdue: own(cfg.overdue_color, PLANT_COLORS.overdue),
      wet: own(cfg.wet_color, PLANT_COLORS.wet),
      unknown: PLANT_COLORS.unknown,
    };
  }

  // ---- actions -----------------------------------------------------------------

  private _run(action: HaActionConfig | undefined): void {
    if (!this.hass) return;
    runHaAction(this.hass, action ?? { action: "none" }, {
      fireMoreInfo: (id) => id && openEntityDetail(this, id),
      navigate: (path) => navigateTo(this, path),
      source: this,
    });
  }

  private _water(valve: string, label: string): void {
    const hass = this.hass;
    if (!hass) return;
    const running = isWatering(hass.states[valve]);
    const go = () => {
      const { domain, service } = waterService(valve, !running);
      void hass.callService(domain, service, { entity_id: valve });
    };
    if (running || this._config?.confirm_watering === false) {
      go();
      return;
    }
    this._confirm = {
      title: this._t("plant_water_confirm").replace("{name}", label),
      confirmLabel: this._t("plant_water"),
      cancelLabel: this._t("plant_cancel"),
      icon: "mdi:watering-can-outline",
      destructive: false,
      onConfirm: () => {
        this._confirm = undefined;
        go();
      },
    };
  }

  // ---- text --------------------------------------------------------------------

  private _pct(v: number | undefined): string {
    return v === undefined ? DASH : formatNumber(this._language, v, { maximumFractionDigits: 0 });
  }

  private _statusText(r: PlantRow): string {
    switch (r.state) {
      case "overdue":
        return this._t("plant_overdue").replace("{t}", r.drySince ? formatHeldFor(r.drySince, this._now, this._language) : DASH);
      case "dry":
        return r.drySince ? this._t("plant_dry_since").replace("{t}", formatHeldFor(r.drySince, this._now, this._language)) : this._t("plant_dry");
      case "wet":
        return this._t("plant_wet");
      case "ok":
        return this._t("plant_ok");
      default:
        return this._t("plant_unknown");
    }
  }

  // ---- pieces ------------------------------------------------------------------

  /**
   * The moisture well: the state's shape, filled from the bottom to the
   * moisture with a wavy surface, a dashed line at the minimum, the plant's
   * icon on top. Overdue is solid, with a warning glyph. A compact well
   * leaves the dashed line out: at that size it only crosses the icon.
   */
  private _well(r: PlantRow, colors: Record<PlantState, string>, size = PLANT_WELL_PX, compact = false): TemplateResult {
    const color = colors[r.state];
    const shape = STATE_SHAPE[r.state];
    const rad = fittedRadius(size, shape, 1);
    const path = shape === "squircle" ? "" : shapePath(shape, size / 2, size / 2, rad);
    const clipId = `pw-${r.entity.replace(/[^a-z0-9]/gi, "")}-${size}`;
    const overdue = r.state === "overdue";
    const solid = fillColor(this, color);
    const level = Math.max(0, Math.min(100, r.moisture ?? 0));
    const y = size * (1 - level / 100);
    const amp = level > 2 && level < 98 ? 1.6 : 0;
    let wave = `M0 ${y}`;
    for (let x = 0; x <= size; x += 2) wave += ` L${x} ${(y + Math.sin((x / size) * Math.PI * 3) * amp).toFixed(2)}`;
    wave += ` L${size} ${size} L0 ${size} Z`;
    const ty = size * (1 - r.threshold / 100);
    const bg = tintOn(this, color, undefined, overdue ? 100 : TINT.container);
    const sq = Math.round(size * 0.36);
    return html`<span class="well ${r.state}" style=${`width: ${size}px; height: ${size}px;`}>
      <svg viewBox=${`0 0 ${size} ${size}`} aria-hidden="true">
        ${svg`
          <defs><clipPath id=${clipId}>${shape === "squircle" ? svg`<rect width=${size} height=${size} rx=${sq} ry=${sq}></rect>` : svg`<path d=${path}></path>`}</clipPath></defs>
          <g clip-path=${`url(#${clipId})`}>
            <rect width=${size} height=${size} fill=${overdue ? solid : bg}></rect>
            ${overdue ? nothing : svg`<path d=${wave} fill=${color} opacity="0.55"></path>`}
            ${overdue || compact ? nothing : svg`<line x1="0" x2=${size} y1=${ty} y2=${ty} stroke=${color} stroke-width="1.2" stroke-dasharray="3 2.5"></line>`}
          </g>
        `}
      </svg>
      <ha-icon
        icon=${overdue ? "mdi:water-alert" : r.icon}
        style=${`color: ${overdue ? inkOn(solid) : foregroundOn(color, bg, 3, this)}; --mdc-icon-size: ${Math.round(size * 0.5)}px;`}
      ></ha-icon>
    </span>`;
  }

  private _readingNumber(x: PlantReading): string {
    if (x.value === undefined) return DASH;
    const digits = x.kind === "temperature" ? 1 : 0;
    return formatNumber(this._language, x.value, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  private _readingText(x: PlantReading): string {
    const n = this._readingNumber(x);
    return x.value !== undefined && x.unit ? `${n} ${x.unit}` : n;
  }

  private _readingLabel(x: PlantReading): string {
    const level = x.level === "low" ? this._t("plant_reading_low") : x.level === "high" ? this._t("plant_reading_high") : "";
    return `${this._t(`plant_reading_${x.kind}` as TranslationKey)}: ${this._readingText(x)}${level ? `, ${level}` : ""}`;
  }

  /**
   * What else the plant's device measures: value over a small bar, the good
   * range filled, a mark where the value stands. Out of range it says so by
   * an arrow as well as by colour.
   */
  private _renderReadings(r: PlantRow, colors: Record<PlantState, string>, rowBg: string): TemplateResult | typeof nothing {
    if (!r.readings.length) return nothing;
    // Four as two by two: three and one left over looks like a gap.
    const cols = r.readings.length === 4 ? 2 : Math.min(3, r.readings.length);
    return html`<div class="readings" style=${`--r-cols: ${cols};`}>
      ${r.readings.map((x) => {
        const off = x.level === "low" || x.level === "high";
        const ink = off ? foregroundOn(colors.dry, rowBg, 4.5, this) : "";
        const bar = readingBar(x);
        const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
        const label = this._readingLabel(x);
        return html`<button
          class="reading ${x.level}"
          style=${ink ? `--r-ink: ${ink};` : ""}
          title=${label}
          aria-label=${label}
          @click=${(e: Event) => {
            e.stopPropagation();
            openEntityDetail(this, x.entity);
          }}
          @keydown=${(e: KeyboardEvent) => e.stopPropagation()}
        >
          <span class="r-val"
            ><ha-icon icon=${PLANT_READING_ICONS[x.kind]}></ha-icon>${off
              ? html`<ha-icon class="r-arrow" icon=${x.level === "low" ? "mdi:arrow-down" : "mdi:arrow-up"}></ha-icon>`
              : nothing}<span class="r-num"
              ><span>${this._readingNumber(x)}</span>${x.value !== undefined && x.unit ? html`<span>${x.unit}</span>` : nothing}</span
            ></span
          >
          ${bar
            ? html`<span class="r-bar"
                ><span class="r-range" style=${`left: ${pct(bar.from)}; right: ${pct(1 - bar.to)};`}></span
                ><span class="r-mark" style=${`left: ${pct(bar.at)};`}></span
              ></span>`
            : nothing}
        </button>`;
      })}
    </div>`;
  }

  private _renderRow(r: PlantRow, colors: Record<PlantState, string>, showArea: boolean): TemplateResult {
    const color = colors[r.state];
    const valveSt = r.valve ? this.hass!.states[r.valve] : undefined;
    const running = isWatering(valveSt);
    const left = running ? wateringMinutesLeft(valveSt, this._now) : undefined;
    const rowBg = r.state === "overdue" ? tintOn(this, color, undefined, TINT.low) : tintOn(this, "var(--primary-text-color)", undefined, TINT.faint);
    const ink = foregroundOn(color, rowBg, 4.5, this);
    const status = running ? this._t("plant_watering") : this._statusText(r);
    const open = () => openEntityDetail(this, r.entity);
    return html`
      <div
        class="prow ${r.state} ${r.readings.length ? "with-readings" : ""}"
        data-row-key=${r.entity}
        style=${`background: ${rowBg}; --ink: ${ink};`}
        role="button"
        tabindex="0"
        aria-label=${`${r.name}: ${this._pct(r.moisture)} %, ${status}`}
        @click=${open}
        @keydown=${activateOnKey(open)}
      >
        ${this._well(r, colors)}
        <div class="mid">
          <div class="name">${r.name}</div>
          <div class="sub">
            ${showArea && r.areaName
              ? html`<span class="area"><ha-icon icon=${r.areaIcon || "mdi:texture-box"}></ha-icon><span class="area-name">${r.areaName}</span></span><span class="sep">·</span>`
              : nothing}
            <span class="pct-inline">${this._pct(r.moisture)} %</span><span class="sep pct-inline">·</span>
            <span class="status ${running ? "watering" : r.state}">${status}</span>
          </div>
        </div>
        <div class="right">
          <div class="pct">${this._pct(r.moisture)}<span class="pct-u">%</span></div>
          <div class="min ${r.ownThreshold ? "own" : ""}">min ${this._pct(r.threshold)} %</div>
        </div>
        ${r.valve
          ? html`<button
              class="valve ${running ? "on" : ""}"
              aria-label=${running ? this._t("plant_stop") : this._t("plant_water")}
              aria-pressed=${running ? "true" : "false"}
              @click=${(e: Event) => {
                e.stopPropagation();
                this._water(r.valve!, r.name);
              }}
              @keydown=${(e: KeyboardEvent) => e.stopPropagation()}
            >
              <ha-icon icon=${running ? "mdi:water" : "mdi:watering-can-outline"}></ha-icon>
              ${running && left !== undefined ? html`<span class="valve-left">${left} min</span>` : nothing}
            </button>`
          : nothing}
        ${this._renderReadings(r, colors, rowBg)}
      </div>
    `;
  }

  private _renderGroupHead(g: Group): TemplateResult {
    const hass = this.hass!;
    const cfg = this._config!;
    const info = g.areaId ? areaInfo(hass, g.areaId) : undefined;
    const env = cfg.show_environment !== false && info;
    const temp = env && info.temperatureEntity ? hass.states[info.temperatureEntity] : undefined;
    const hum = env && info.humidityEntity ? hass.states[info.humidityEntity] : undefined;
    const valve = g.areaId ? cfg.areas?.find((a) => a.area === g.areaId)?.valve : undefined;
    const running = valve ? isWatering(hass.states[valve]) : false;
    const num = (s: typeof temp, digits: number) => (s && Number.isFinite(parseFloat(s.state)) ? formatNumber(this._language, parseFloat(s.state), { maximumFractionDigits: digits, minimumFractionDigits: digits }) : undefined);
    const t = num(temp, 1);
    const h = num(hum, 0);
    return html`<div class="group-head">
      <ha-icon icon=${g.icon || "mdi:texture-box"}></ha-icon>
      <span class="group-name">${g.name}</span>
      ${t ? html`<span class="env"><ha-icon icon="mdi:thermometer"></ha-icon>${t} ${temp!.attributes.unit_of_measurement ?? "°C"}</span>` : nothing}
      ${h ? html`<span class="env"><ha-icon icon="mdi:water-percent"></ha-icon>${h} %</span>` : nothing}
      ${valve
        ? html`<button class="water-all ${running ? "on" : ""}" @click=${() => this._water(valve, g.name)}>
            <ha-icon icon=${running ? "mdi:water" : "mdi:sprinkler-variant"}></ha-icon>${running ? this._t("plant_watering") : this._t("plant_water_all")}
          </button>`
        : nothing}
    </div>`;
  }

  // ---- render ------------------------------------------------------------------

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const rows = this._rows();
    const colors = this._colors();
    const thirsty = rows.filter((r) => r.state === "dry" || r.state === "overdue");
    const overdue = rows.filter((r) => r.state === "overdue");
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const accent = thirsty.length ? colors[overdue.length ? "overdue" : "dry"] : colors.ok;
    const iconWell = tintOn(this, colors.ok, undefined, TINT.container);
    const overdueChip = tintOn(this, colors.overdue, undefined, TINT.container);
    const cssVars = buildCssVars({
      "m3p-icon-color": foregroundOn(colors.ok, iconWell, 3, this),
      "m3p-icon-bg": iconWell,
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "pl-sub": thirsty.length ? foregroundColor(this, accent) : secondaryTextColorCss ?? "var(--secondary-text-color)",
      "pl-range": fillColor(this, colors.ok),
      "pl-chip-bg": overdueChip,
      "pl-chip-fg": foregroundOn(colors.overdue, overdueChip, 4.5, this),
      "pl-valve-bg": tintOn(this, colors.wet, undefined, TINT.container),
      "pl-valve-fg": foregroundOn(colors.wet, tintOn(this, colors.wet, undefined, TINT.container), 4.5, this),
      "pl-valve-on": fillColor(this, colors.wet),
      "pl-valve-on-fg": inkOn(fillColor(this, colors.wet)),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_PLANT_RADIUS, cfg.corners);
    const animate = shouldAnimate(cfg.animation) && !isReducedMotion();
    const name = cfg.name || this._t("plant_title");

    if (this._layout !== "full" && !this._showFull) {
      return html`${this._renderCompact(this._layout, { name, rows, thirsty, overdue, colors, cssVars, radius, cardBackgroundCss, animate })}${this._renderDialog()}`;
    }

    // A plant without a reading is not a well-watered one: "All 9 well
    // watered" with every sensor unavailable claimed a good state.
    const unread = rows.filter((r) => r.state === "unknown").length;
    const subtitle = !rows.length
      ? this._t("plant_none")
      : thirsty.length
        ? localizeCount("plant_need_water", thirsty.length, this._language, { total: rows.length })
        : unread === rows.length
          ? this._t("plant_unknown")
          : localizeCount("plant_all_fine", rows.length - unread, this._language, { total: rows.length - unread }) +
            (unread ? ` · ${localizeCount("plant_no_reading_count", unread, this._language)}` : "");
    const grouped = cfg.group_by === "area" || cfg.group_by === "floor";
    const groups = this._groups(rows);
    const max = cfg.max_visible ?? 0;
    const limit = max > 0 && !this._expanded ? max : Infinity;
    let shown = 0;
    const onHeader = () => (this._showFull ? (this._showFull = false) : this._run(cfg.tap_action));

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._layout === "full" ? "" : "opened"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${renderCardHeader({
            icon: cfg.icon || DEFAULT_PLANT_ICON,
            name,
            subtitle: html`<span class="subline">${subtitle}${grouped && cfg.group_by === "area" ? ` · ${localizeCount("plant_areas", groups.length, this._language)}` : ""}</span>`,
            onClick: cfg.tap_action || this._showFull ? onHeader : undefined,
            right: overdue.length
              ? html`<span class="overdue-chip" title=${this._t("plant_overdue_count").replace("{n}", String(overdue.length))}
                  ><ha-icon icon="mdi:water-alert"></ha-icon><span class="chip-full">${this._t("plant_overdue_count").replace("{n}", String(overdue.length))}</span
                  ><span class="chip-short">${overdue.length}</span></span
                >`
              : undefined,
          })}
          ${rows.length
            ? html`<div class="list">
                ${groups.map((g) => {
                  const visible = g.rows.filter(() => shown++ < limit);
                  if (!visible.length) return nothing;
                  return html`
                    ${grouped ? this._renderGroupHead(g) : nothing}
                    ${repeat(visible, (r) => r.entity, (r) => this._renderRow(r, colors, !grouped))}
                  `;
                })}
              </div>`
            : nothing}
          ${max > 0 && rows.length > max
            ? html`<button class="more ${this._expanded ? "open" : ""}" @click=${() => (this._expanded = !this._expanded)}>
                <ha-icon icon="mdi:chevron-down"></ha-icon>
                ${this._expanded ? this._t("plant_show_less") : this._t("plant_show_more").replace("{n}", String(rows.length - max))}
              </button>`
            : nothing}
        </div>
      </ha-card>
      ${this._renderDialog()}
    `;
  }

  private _renderDialog(): TemplateResult {
    return renderConfirmDialog({
      request: this._confirm,
      host: this,
      onCancel: () => {
        this._confirm = undefined;
      },
    });
  }

  /**
   * `row`, `tile`, `pill`: quiet when all is fine, tinted when one is dry, the
   * chip filled when one is overdue. With a single plant, that plant.
   */
  private _renderCompact(
    layout: "row" | "tile" | "pill",
    c: {
      name: string;
      rows: PlantRow[];
      thirsty: PlantRow[];
      overdue: PlantRow[];
      colors: Record<PlantState, string>;
      cssVars: string;
      radius: string;
      cardBackgroundCss?: string;
      animate: boolean;
    },
  ): TemplateResult {
    const cfg = this._config!;
    const single = c.rows.length === 1 ? c.rows[0] : undefined;
    const worst: PlantState = c.overdue.length ? "overdue" : c.thirsty.length ? "dry" : "ok";
    const known = c.rows.filter((r) => r.state !== "unknown").length;
    // Every sensor silent: say so instead of a check mark.
    const noReading = !c.thirsty.length && c.rows.length > 0 && known === 0;
    const color = c.colors[worst];
    // Without an action of its own, a tap opens the list: the compact sizes
    // only summarise it.
    const open = () => {
      if (cfg.expand_on_tap || (!cfg.tap_action && !single)) {
        if (opensInSheet(cfg)) void this._expandSheet.open();
        else this._showFull = true;
        return;
      }
      if (cfg.tap_action) this._run(cfg.tap_action);
      else if (single) openEntityDetail(this, single.entity);
    };
    const chipFill = fillColor(this, color);
    const chipTint = tintOn(this, color, undefined, TINT.container);
    const chipStyle = worst === "overdue" ? `background: ${chipFill}; color: ${inkOn(chipFill)};` : `background: ${chipTint}; color: ${foregroundOn(color, chipTint, 4.5, this)};`;
    const cardTint = worst === "ok" ? c.cardBackgroundCss : tintOn(this, color, undefined, worst === "overdue" ? 14 : 10);
    const wells = (n: number) =>
      html`<span class="wells">${(c.thirsty.length ? c.thirsty : c.rows).slice(0, n).map((r) => this._well(r, c.colors, layout === "pill" ? 34 : 40, true))}</span>`;
    const names = c.thirsty.map((r) => (r.state === "overdue" ? `${r.name} ${this._statusText(r)}` : r.name)).join(" · ");
    const driest = [...c.rows].filter((r) => r.moisture !== undefined).sort((a, b) => (a.moisture! - a.threshold) - (b.moisture! - b.threshold))[0];
    let body: TemplateResult;
    let label: string;
    if (layout === "row") {
      const title = single ? single.name : c.thirsty.length ? localizeCount("plant_n_need_water", c.thirsty.length, this._language) : c.name;
      const sub = single
        ? this._statusText(single)
        : c.thirsty.length
          ? names
          : noReading
            ? this._t("plant_unknown")
          : driest
            ? this._t("plant_all_moist_driest").replace("{total}", String(known)).replace("{name}", driest.name).replace("{p}", this._pct(driest.moisture))
            : this._t("plant_none");
      label = `${title}: ${sub}`;
      body = html`
        ${single ? this._well(single, c.colors, 40, true) : wells(3)}
        <div class="c-text"><div class="c-name">${title}</div><div class="c-sub">${sub}</div></div>
        <span class="c-chip" style=${chipStyle}>
          <ha-icon icon=${noReading ? "mdi:help" : worst === "ok" ? "mdi:check" : worst === "overdue" ? "mdi:water-alert" : "mdi:water-outline"}></ha-icon>${single ? `${this._pct(single.moisture)} %` : noReading ? "—" : worst === "ok" ? known : c.thirsty.length}
        </span>
      `;
    } else if (layout === "tile") {
      const big = single ? this._pct(single.moisture) : String(c.thirsty.length);
      const unit = single ? "%" : this._t("plant_need_water_short");
      const sub = single ? this._statusText(single) : c.overdue.length ? `${c.overdue[0].name} · ${this._statusText(c.overdue[0])}` : c.thirsty.length ? names : noReading ? this._t("plant_unknown") : this._t("plant_all_moist").replace("{total}", String(known));
      label = `${c.name}: ${big} ${unit}, ${sub}`;
      body = html`
        <div class="c-top">${single ? this._well(single, c.colors, 40, true) : wells(3)}</div>
        <div class="c-bottom">
          <div class="c-big" style=${`color: ${worst === "ok" && !single ? "var(--m3p-text)" : foregroundColor(this, single ? c.colors[single.state] : color)};`}>
            <span class="c-num">${noReading && !single ? "—" : worst === "ok" && !single ? "✓" : big}</span><span class="c-unit">${noReading && !single ? "" : worst === "ok" && !single ? this._t("plant_all_fine_short") : unit}</span>
          </div>
          <div class="c-sub">${sub}</div>
        </div>
      `;
    } else {
      const text = single
        ? `${single.name} ${this._pct(single.moisture)} %`
        : c.thirsty.length
          ? this._t("plant_n_dry").replace("{n}", String(c.thirsty.length))
          : noReading
            ? this._t("plant_unknown")
            : this._t("plant_all_fine_short");
      label = text;
      body = html`${single ? this._well(single, c.colors, 34, true) : wells(1)}<span class="c-pill-label" style=${worst === "ok" ? "" : `color: ${foregroundColor(this, color)};`}>${text}</span>`;
    }
    const shape = layout === "pill" ? "999px" : c.radius;
    return html`
      <ha-card class="compact-host ${layout}" style=${`${c.cssVars} border-radius: ${shape};`}>
        <div
          class="card-inner compact ${layout} ${glassCardClass(cfg.glass_background)} ${c.animate ? "" : "no-animations"}"
          style=${`border-radius: ${shape};${cardTint ? ` background: ${cardTint};` : ""}`}
          role="button"
          tabindex="0"
          aria-label=${label}
          aria-expanded=${cfg.expand_on_tap || (!cfg.tap_action && !single) ? "false" : nothing}
          @click=${open}
          @keydown=${activateOnKey(open)}
        >
          ${body}
        </div>
      </ha-card>
    `;
  }

  static styles = [
    confirmDialogStyles,
    glassCardStyles,
    cardHeaderStyles,
    css`
      .card-inner {
        gap: var(--m3-card-gap, 12px);
      }
      .overdue-chip {
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 30px;
        padding: 0 12px;
        border-radius: 15px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        background: var(--pl-chip-bg);
        color: var(--pl-chip-fg);
        --mdc-icon-size: 18px;
      }
      .list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .prow {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 64px;
        padding: 8px 10px 8px 10px;
        border-radius: 16px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .prow:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .prow.with-readings {
        flex-wrap: wrap;
        row-gap: 6px;
      }
      .readings {
        flex: 1 1 100%;
        display: grid;
        grid-template-columns: repeat(var(--r-cols, 3), minmax(0, 1fr));
        gap: 4px 12px;
      }
      .reading {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 5px;
        min-width: 0;
        min-height: 36px;
        padding: 0 4px;
        border: none;
        border-radius: 8px;
        background: none;
        font: inherit;
        font-size: calc(13px * var(--m3-font-scale, 1));
        text-align: start;
        color: var(--m3p-text, var(--primary-text-color));
        cursor: pointer;
        --mdc-icon-size: 16px;
      }
      .reading:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 1px;
      }
      .r-val {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      .r-val ha-icon {
        flex: 0 0 auto;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      /* Where the unit does not fit it goes as a whole, never the figure. */
      .r-num {
        display: flex;
        flex-wrap: wrap;
        column-gap: 3px;
        height: calc(18px * max(1, var(--m3-font-scale, 1)));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        overflow: hidden;
      }
      .reading.low .r-val,
      .reading.high .r-val {
        font-weight: 700;
      }
      .reading.low .r-val,
      .reading.high .r-val,
      .reading.low ha-icon,
      .reading.high ha-icon {
        color: var(--r-ink);
      }
      .r-val .r-arrow {
        margin: 0 -2px;
        --mdc-icon-size: 14px;
      }
      .r-bar {
        position: relative;
        height: 4px;
        border-radius: 2px;
        background: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 12%, transparent);
      }
      .r-range {
        position: absolute;
        top: 0;
        bottom: 0;
        border-radius: 2px;
        background: color-mix(in srgb, var(--pl-range) 60%, transparent);
      }
      .r-mark {
        position: absolute;
        top: -3px;
        width: 4px;
        height: 10px;
        margin-left: -2px;
        border-radius: 2px;
        background: var(--r-ink, var(--m3p-text, var(--primary-text-color)));
      }
      .well {
        position: relative;
        flex: 0 0 auto;
        display: grid;
        place-items: center;
      }
      .well svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }
      .well ha-icon {
        position: relative;
      }
      .mid {
        flex: 1;
        min-width: 0;
      }
      .name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--m3p-text, var(--primary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .sub {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0 4px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        --mdc-icon-size: 14px;
      }
      .area-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .area ha-icon {
        flex: none;
      }
      .area {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        flex: 0 1 auto;
        max-width: 100%;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .sep {
        flex: 0 0 auto;
      }
      /* The status wants its whole text: too long beside the area, it takes
         the next line rather than an ellipsis ("Dry for 16 h …" at 390px),
         and a status longer than that line wraps once more before it is cut. */
      .status {
        flex: 0 1 auto;
        max-width: 100%;
        min-width: 0;
        overflow: hidden;
        white-space: normal;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow-wrap: anywhere;
      }
      .status.dry,
      .status.overdue,
      .status.wet,
      .status.watering {
        color: var(--ink);
        font-weight: 600;
      }
      .status.watering {
        color: var(--pl-valve-fg);
      }
      .right {
        flex: 0 0 auto;
        text-align: right;
      }
      .pct {
        font-size: calc(20px * var(--m3-font-scale, 1));
        font-weight: 600;
        line-height: 1.1;
        color: var(--ink);
        font-variant-numeric: tabular-nums;
      }
      .prow.ok .pct,
      .prow.unknown .pct {
        color: var(--m3p-text, var(--primary-text-color));
      }
      .pct-u {
        font-size: calc(13px * var(--m3-font-scale, 1));
        margin-left: 1px;
      }
      .min {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .min.own {
        font-weight: 700;
      }
      .valve {
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-width: 44px;
        height: 44px;
        padding: 0 10px;
        border: none;
        border-radius: 22px;
        background: var(--pl-valve-bg);
        color: var(--pl-valve-fg);
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
        cursor: pointer;
        --mdc-icon-size: 22px;
        transition: border-radius 250ms cubic-bezier(0.2, 0, 0, 1), background 250ms;
      }
      .valve.on {
        border-radius: 16px;
        background: var(--pl-valve-on);
        color: var(--pl-valve-on-fg);
      }
      .group-head {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 4px 2px;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--m3p-text, var(--primary-text-color));
        --mdc-icon-size: 18px;
      }
      .group-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .env {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        height: 26px;
        padding: 0 9px;
        border-radius: 13px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        --mdc-icon-size: 14px;
      }
      .water-all {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 28px;
        padding: 0 11px;
        border: none;
        border-radius: 14px;
        font: inherit;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 700;
        cursor: pointer;
        background: var(--pl-valve-bg);
        color: var(--pl-valve-fg);
        --mdc-icon-size: 15px;
      }
      .water-all.on {
        background: var(--pl-valve-on);
        color: var(--pl-valve-on-fg);
      }
      .more {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 40px;
        border: none;
        border-radius: 20px;
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
        color: var(--m3p-text, var(--primary-text-color));
        --mdc-icon-size: 20px;
      }
      .more ha-icon {
        transition: transform 250ms cubic-bezier(0.2, 0, 0, 1);
      }
      .more.open ha-icon {
        transform: rotate(180deg);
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
      /* Side by side, not stacked: the tinted wells are see-through, and
         overlapped they ran into one muddy shape. */
      .wells {
        display: flex;
        flex: 0 0 auto;
        gap: 6px;
      }
      .c-text {
        flex: 1;
        min-width: 0;
      }
      .c-name {
        font-size: calc(16px * var(--m3-font-scale, 1));
        line-height: 1.2;
        font-weight: 700;
        color: var(--m3p-text, var(--primary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .c-sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: 1.2;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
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
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 18px;
      }
      .card-inner.compact.tile {
        min-height: ${unsafeCSS(PLANT_TILE_MIN_HEIGHT_PX)}px;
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
      }
      .c-big {
        display: flex;
        align-items: baseline;
        gap: 6px;
        line-height: 1.05;
      }
      .c-num {
        font-size: calc(36px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }
      .c-unit {
        font-size: calc(17px * var(--m3-font-scale, 1));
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
      .c-pill-label {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        color: var(--m3p-text, var(--primary-text-color));
      }
      .no-animations .valve,
      .no-animations .more ha-icon {
        transition: none;
      }
      /* The full card in a narrow slot — a half column on a phone, or a
         compact card opened in place — drops what it can live without. */
      .card-inner:not(.compact) {
        container-type: inline-size;
      }
      .chip-short,
      .pct-inline {
        display: none;
      }
      @container (max-width: 320px) {
        .readings {
          grid-template-columns: repeat(min(2, var(--r-cols, 2)), minmax(0, 1fr));
        }
        .area,
        .area + .sep,
        .min {
          display: none;
        }
        .prow {
          gap: 10px;
        }
      }
      @container (max-width: 260px) {
        .m3-icon-swatch,
        .chip-full,
        .right,
        .valve-left {
          display: none;
        }
        .chip-short,
        .pct-inline {
          display: inline;
        }
        .overdue-chip {
          padding: 0 10px;
        }
        .prow {
          flex-wrap: wrap;
          gap: 8px;
          padding: 8px;
        }
        .mid {
          flex: 1 1 60px;
        }
        /* Under the text: beside it, it left the status 35px. */
        .valve {
          flex: 1 1 100%;
          height: 38px;
          padding: 0 8px;
        }
        .sub {
          flex-wrap: wrap;
          white-space: normal;
          row-gap: 0;
        }
        .status {
          flex: 1 1 100%;
          -webkit-line-clamp: 3;
          line-clamp: 3;
        }
        .pct-inline + .sep {
          display: none;
        }
        .pct-inline {
          font-weight: 600;
          color: var(--ink);
        }
        .prow.ok .pct-inline,
        .prow.unknown .pct-inline {
          color: var(--m3p-text, var(--primary-text-color));
        }
      }
      .subline {
        color: var(--pl-sub);
      }
      /* A compact row in a half column keeps its text and drops the chip. */
      .card-inner.compact.row {
        container-type: inline-size;
      }
      /* On a phone the headline wants the room: the chip only repeats its
         number, and the third plant its line below. */
      @container (max-width: 360px) {
        .card-inner.compact.row .c-chip,
        .card-inner.compact.row .wells .well:nth-child(n + 3) {
          display: none;
        }
      }
      @container (max-width: 240px) {
        .wells .well + .well,
        .card-inner.compact.row .c-chip {
          display: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-plant-card": M3PlantCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-plant-card",
  name: "M3 Plant Card",
  description: "Plants and their soil moisture: the thirstiest on top, how long they have been dry, and a valve to water them.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
