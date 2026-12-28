import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HassEntity,
  HistoryEntityConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3HistoryCardConfig,
  MultiGraphRange,
  StatusRule,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_HISTORY_BAR_HEIGHT,
  DEFAULT_HISTORY_ICON,
  DEFAULT_HISTORY_RADIUS,
  DEFAULT_HISTORY_RANGES,
  HISTORY_BAR_HEIGHT_MAX,
  HISTORY_BAR_HEIGHT_MIN,
  HISTORY_NAME_SHARE,
  HISTORY_RESUBSCRIBE_MS,
  HISTORY_GAP_MIN_SHARE,
  HISTORY_SLOTS,
  HISTORY_STRETCH_MIN_PX,
  HISTORY_ZOOM_MS,
  MULTI_GRAPH_SEGMENT_HEIGHT,
  MULTI_GRAPH_SEGMENT_PADDING,
  MULTI_GRAPH_TAP_LINGER_MS,
  OCCUPANCY_TOGGLE_HEIGHT,
  OCCUPANCY_TOGGLE_RADIUS,
  resolveCornerRadius,
} from "./const";
import { PALETTE, TINT, UNAVAILABLE_OPACITY } from "./shared/tokens";
import { foregroundOn,
  buildCssVars,
  fillColor,
  foregroundColor,
  inkOn,
  resolveCommonColors,
  resolveThemeColor,
  tintOn,
} from "./shared/color-config";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { ShowMoreMotion } from "./shared/show-more";
import { AxisLabels } from "./shared/chart-fit";
import { STANDARD_EASING, isReducedMotion, shouldAnimate } from "./shared/animation";
import { formatClock, formatSpan, formatNumber } from "./shared/formatting";
import { uses12Hour } from "./shared/ha-time";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { VisibleTicker } from "./shared/visible-ticker";
import { SLIDER_TOUCH_ACTION, SliderIntent } from "./shared/slider-intent";
import { stopSwipe } from "./shared/swipe";
import { MULTI_GRAPH_RANGE_MS, axisLabels, resolveRanges } from "./shared/multi-graph";
import { entityAccent, entityIcon } from "./shared/entity-look";
import { isActiveState, isQuietState, stateColors, timelineGapStyles, withRuleColors } from "./shared/detail-states";
import { isTwoState } from "./shared/detail-kind";
import { findStateRule, numericState } from "./shared/state-rules";
import {
  knownSpans,
  splitGaps,
  countChanges,
  isMissingState,
  stateShares,
  subscribeStateHistory,
  type StateSegment,
} from "./shared/state-timeline";
import {
  bandLabel,
  bandOf,
  bandRule,
  bandSegments,
  drawnSegments,
  historyKind,
  momentMarks,
  segmentAt,
  withLiveState,
  type HistoryKind,
} from "./shared/history-rows";
import { localize, localizeConfigError, type TranslationKey } from "./localize";
import { hasClass, pickEntities } from "./shared/stub-entity";

const EASING = unsafeCSS(STANDARD_EASING);

console.info(
  `%c M3-HISTORY-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #7fb2e5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #7fb2e5; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/** One entity as the card draws it. */
interface Row {
  id: string;
  name: string;
  icon: string;
  st?: HassEntity;
  kind: HistoryKind;
  rules: StatusRule[] | undefined;
  accent: string;
  /** The recorded stretches up to now; undefined until they have loaded. */
  segments?: StateSegment[];
  colors: Map<string, string>;
}

/**
 * Several entities' states as timelines below each other (#206): doors,
 * switches, a washing machine — what Home Assistant's history graph draws, in
 * the suite's look. A finger along any bar reads all of them at that moment.
 */
@customElement("m3-history-card")
export class M3HistoryCard extends TemplatedCard(LitElement) implements LovelaceCard {
  protected readonly _axisLabels = new AxisLabels(this, ".axis", ".tick");
  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-history-folded", () => false);
  // The rows a "show more" adds or removes ease in and out (shared/show-more.ts).
  protected readonly _moreMotion = new ShowMoreMotion(
    this,
    () => this._expanded,
    () => shouldAnimate(this._config?.animation),
  );

  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3HistoryCardConfig;
  @state() private _range?: MultiGraphRange;
  @state() private _expanded = false;
  /** What the stream has sent, and the range it was asked for. */
  @state() private _history?: { range: MultiGraphRange; by: Map<string, StateSegment[]> };
  /** Where along the bars the pointer is, 0 to 1. */
  @state() private _scrub?: number;
  @state() private _now = Date.now();

  private _unsub?: () => void;
  private _subKey = "";
  private _subAt = 0;
  private _drawnRange?: MultiGraphRange;
  private _intent = new SliderIntent();
  private _lingerTimer?: number;
  private readonly _ticker = new VisibleTicker(this, (now) => {
    this._now = now;
    if (this._subKey && now - this._subAt > HISTORY_RESUBSCRIBE_MS) this._unsubscribe();
    this._syncStream();
  });

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-history-card-editor"));
    return document.createElement("m3-history-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3HistoryCardConfig {
    // A few things that open or move, else whatever switches.
    const opens = pickEntities(hass, {
      domains: ["binary_sensor"],
      test: hasClass("door", "window", "opening", "garage_door", "motion", "occupancy", "presence"),
      prefer: [(st) => Date.now() - Date.parse(st.last_changed) < 86_400_000],
      count: 3,
    });
    const rest = pickEntities(hass, { domains: ["switch", "light", "cover", "lock"], count: 3 - opens.length });
    return { type: "custom:m3-history-card", entities: [...opens, ...rest] };
  }

  public setConfig(config: M3HistoryCardConfig): void {
    if (!config) throw new Error("m3-history-card: " + localizeConfigError("config_invalid", this.hass));
    if (config.entities !== undefined && !Array.isArray(config.entities)) {
      throw new Error("m3-history-card: " + localizeConfigError("config_field_list", this.hass).replace("{field}", "entities"));
    }
    this._fold.configure(config, foldKey(config));
    const before = this._config;
    this._config = { glass_background: true, animation: "auto", ...config };
    const { ranges, initial } = resolveRanges(config.ranges, DEFAULT_HISTORY_RANGES, config.default_range);
    if (!this._range || !ranges.includes(this._range) || before?.default_range !== config.default_range) this._range = initial;
  }

  public getCardSize(): number {
    return 2 + this._entries.length;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._ticker.connect();
    this._syncStream();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ticker.disconnect();
    this._unsubscribe();
    window.clearTimeout(this._lingerTimer);
    this._scrub = undefined;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  /** The list as objects, without the empty rows an editor leaves. */
  private get _entries(): HistoryEntityConfig[] {
    return (this._config?.entities ?? [])
      .map((e) => (typeof e === "string" ? { entity: e } : e))
      .filter((e): e is HistoryEntityConfig => typeof e?.entity === "string" && e.entity.trim() !== "");
  }

  private get _ranges(): MultiGraphRange[] {
    return resolveRanges(this._config?.ranges, DEFAULT_HISTORY_RANGES).ranges;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (changed.size > 1 || !changed.has("hass")) return true;
    return hassChangeMatters(
      changed,
      this.hass,
      this._entries.map((e) => e.entity),
    );
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has("hass") || changed.has("_history")) this._now = Date.now();
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._syncStream();
    if (changed.has("_history")) this._zoom();
  }

  // ---- data ------------------------------------------------------------------

  /** One stream for the entities and the range on screen; none while folded. */
  private _syncStream(): void {
    const hass = this.hass;
    const range = this._range;
    if (!hass || !range || !this.isConnected) return;
    const ids = [...new Set(this._entries.map((e) => e.entity))];
    const key = this._fold.folded || !ids.length ? "" : `${range}|${ids.join(",")}`;
    if (key === this._subKey) return;
    this._unsubscribe();
    if (!key) return;
    this._subKey = key;
    this._subAt = Date.now();
    this._unsub = subscribeStateHistory(hass, ids, MULTI_GRAPH_RANGE_MS[range], (by) => {
      this._history = { range, by };
    });
  }

  private _unsubscribe(): void {
    this._unsub?.();
    this._unsub = undefined;
    this._subKey = "";
  }

  /** A new range zooms in or out around "now", the one moment both share. */
  private _zoom(): void {
    const range = this._history?.range;
    const before = this._drawnRange;
    this._drawnRange = range;
    if (!range || !before || before === range) return;
    if (!shouldAnimate(this._config?.animation) || isReducedMotion()) return;
    const ratio = MULTI_GRAPH_RANGE_MS[range] / MULTI_GRAPH_RANGE_MS[before];
    for (const track of this.renderRoot.querySelectorAll<HTMLElement>(".track")) {
      track.animate?.([{ transform: `scaleX(${ratio})` }, { transform: "scaleX(1)" }], {
        duration: HISTORY_ZOOM_MS,
        easing: STANDARD_EASING,
      });
    }
  }

  // ---- model -----------------------------------------------------------------

  private _row(entry: HistoryEntityConfig, t0: number, t1: number): Row {
    const cfg = this._config!;
    const st = this.hass!.states[entry.entity];
    const rules = entry.states?.length ? [...entry.states, ...(cfg.states ?? [])] : cfg.states;
    const kind = st ? historyKind(st, rules) : "state";
    const rule = st && kind !== "moment" ? findStateRule(rules, st.state, numericState(st.state)) : undefined;
    const accent = fillColor(this, entry.color ? resolveThemeColor(entry.color) : st ? entityAccent(st) : PALETTE.off);
    const recorded = this._history?.by.get(entry.entity);
    const row: Row = {
      id: entry.entity,
      name: entry.name ?? (st?.attributes.friendly_name as string | undefined) ?? entry.entity,
      icon: rule?.icon ?? entry.icon ?? (st ? entityIcon(st) : "mdi:help-circle-outline"),
      st,
      kind,
      rules,
      accent,
      colors: new Map(),
    };
    if (!recorded) return row;
    const live = withLiveState(recorded, st, t1);
    row.segments = kind === "band" ? bandSegments(live, rules) : live;
    if (kind === "state" || kind === "band") row.colors = this._colors(row, t0, t1);
    return row;
  }

  /**
   * A colour per state, as in the detail sheet. A state without one is drawn
   * as the bare track.
   */
  private _colors(row: Row, t0: number, t1: number): Map<string, string> {
    const { kind, rules, accent } = row;
    const shares = stateShares(row.segments!, t0, t1);
    const resolve = (c: string) => fillColor(this, resolveThemeColor(c));
    if (kind === "band") {
      const out = new Map<string, string>();
      for (const { state } of shares) {
        const color = bandRule(state, rules)?.color;
        if (color) out.set(state, resolve(color));
        else if (state !== "-") out.set(state, accent);
      }
      return out;
    }
    const states = shares.map((s) => s.state);
    const twoState = isTwoState(row.st ? [...states, row.st.state] : states);
    const own = stateColors(this, shares, accent, twoState);
    const all = withRuleColors(own, rules, resolve);
    // What means "nothing going on" is the bare track, unless a rule colours
    // it: "closed" in green.
    for (const s of states) {
      if ((twoState ? !isActiveState(s) : isQuietState(s)) && all.get(s) === own.get(s)) all.delete(s);
    }
    return all;
  }

  /** A recorded state as words. */
  private _label(row: Row, state: string): string {
    if (row.kind === "band" && !isMissingState(state)) {
      return bandLabel(state, row.rules, String(row.st?.attributes.unit_of_measurement ?? ""));
    }
    if (row.kind === "moment" && !isMissingState(state)) return formatClock(state, this._language) ?? state;
    const label = row.kind === "state" ? findStateRule(row.rules, state, numericState(state))?.label : undefined;
    if (label) return label;
    return row.st ? (this.hass?.formatEntityState?.({ ...row.st, state }) ?? state) : state;
  }

  /** What stands at the name's end: the moment under the finger, else as `value` says. */
  private _valueText(row: Row, t0: number, t1: number, scrubT: number | undefined): string {
    const { st, segments, kind } = row;
    if (!st) return this._t("unavailable");
    if (scrubT !== undefined) {
      const seg = segments && segmentAt(segments, scrubT);
      if (!seg || kind === "number") return "–";
      const label = this._label(row, seg.state);
      return kind === "moment" ? label : `${label} · ${this._span(seg.to - seg.from)}`;
    }
    const mode = this._config!.value ?? "state";
    if (mode === "none") return "";
    if (mode !== "state" && segments?.length && (kind === "state" || kind === "band")) {
      if (mode === "changes") return `${countChanges(segments, t0, t1)}×`;
      const shares = stateShares(segments, t0, t1);
      const current = kind === "band" ? bandOf(st.state, row.rules) : st.state;
      const twoState = kind === "state" && isTwoState([...shares.map((s) => s.state), st.state]);
      const ms = shares.filter((s) => (twoState ? isActiveState(s.state) : s.state === current)).reduce((a, s) => a + s.ms, 0);
      return this._span(ms);
    }
    if (mode === "changes" && kind === "moment" && segments) return `${momentMarks(segments, t0, t1, 1).length}×`;
    // The reading itself for a number: its band is what the colour says.
    if (kind === "band" || kind === "number") return this.hass?.formatEntityState?.(st) ?? st.state;
    return this._label(row, st.state);
  }

  /** How long; under a minute in seconds, as "0 min" says nothing. */
  private _span(ms: number): string {
    if (ms >= 59_500 || ms <= 0) return formatSpan(ms, this._language);
    return formatNumber(this._language, Math.max(1, Math.round(ms / 1000)), { style: "unit", unit: "second", unitDisplay: "short" });
  }

  /** "Front door · 3 minutes ago": what changed last. */
  private _subtitle(rows: Row[]): string {
    let newest: Row | undefined;
    let at = -Infinity;
    for (const row of rows) {
      const t = Date.parse(row.st?.last_changed ?? "");
      if (row.kind !== "state" && row.kind !== "moment") continue;
      if (isMissingState(row.st?.state ?? "")) continue;
      if (t > at) {
        at = t;
        newest = row;
      }
    }
    if (!newest) return "";
    const seconds = Math.min(0, Math.round((at - this._now) / 1000));
    const abs = Math.abs(seconds);
    const rtf = new Intl.RelativeTimeFormat(this._language, { numeric: "auto" });
    const when =
      abs < 3600
        ? rtf.format(Math.round(seconds / 60), "minute")
        : abs < 86_400
          ? rtf.format(Math.round(seconds / 3600), "hour")
          : rtf.format(Math.round(seconds / 86_400), "day");
    return `${newest.name} · ${when}`;
  }

  private _timeLabel(t: number, range: MultiGraphRange): string {
    const days = MULTI_GRAPH_RANGE_MS[range] / 86_400_000;
    return new Intl.DateTimeFormat(this._language, {
      ...(days > 1 ? { weekday: "short" as const } : {}),
      // Over more than a week a weekday alone is one of several.
      ...(days > 7 ? { day: "numeric" as const, month: "short" as const } : {}),
      hour: "numeric",
      minute: "2-digit",
      hour12: uses12Hour(this.hass),
    }).format(new Date(t));
  }

  // ---- interaction -----------------------------------------------------------

  private _pickRange(r: MultiGraphRange): void {
    if (r === this._range) return;
    this._scrub = undefined;
    this._range = r;
  }

  private _onRangeKey(e: KeyboardEvent, i: number): void {
    const ranges = this._ranges;
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + ranges.length) % ranges.length;
    this._pickRange(ranges[next]);
    void this.updateComplete.then(() => {
      this.renderRoot.querySelectorAll<HTMLElement>(".segment")[next]?.focus();
    });
  }

  private _at(e: PointerEvent): number {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.min(0.9999, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
  }

  private _onPointerDown = (e: PointerEvent): void => {
    window.clearTimeout(this._lingerTimer);
    if (this._intent.down(e)) {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      this._scrub = this._at(e);
    }
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === "mouse" && !e.buttons) {
      this._scrub = this._at(e);
      return;
    }
    const r = this._intent.move(e);
    if (r === "none") return;
    if (r === "start") (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this._scrub = this._at(e);
  };

  private _onPointerUp = (e: PointerEvent): void => {
    const r = this._intent.up(e);
    if (r === "tap") {
      // A tap shows the moment for a while, long enough to read it.
      this._scrub = this._at(e);
      this._lingerTimer = window.setTimeout(() => (this._scrub = undefined), MULTI_GRAPH_TAP_LINGER_MS);
    } else if (e.pointerType !== "mouse") {
      this._scrub = undefined;
    }
  };

  private _onPointerCancel = (e: PointerEvent): void => {
    this._intent.cancel(e);
    this._scrub = undefined;
  };

  private _onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === "mouse") this._scrub = undefined;
  };

  // ---- render ----------------------------------------------------------------

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const range = this._range ?? this._ranges[0];
    const t1 = this._now;
    const t0 = t1 - MULTI_GRAPH_RANGE_MS[range];
    const rows = this._entries.map((e) => this._row(e, t0, t1));

    const accent = resolveThemeColor(cfg.accent_color ?? "primary");
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const segFill = fillColor(this, accent);
    const height = Math.min(HISTORY_BAR_HEIGHT_MAX, Math.max(HISTORY_BAR_HEIGHT_MIN, Number(cfg.height) || DEFAULT_HISTORY_BAR_HEIGHT));
    const vars = buildCssVars({
      "m3p-icon-bg": tintOn(this, accent, undefined, TINT.container),
      "m3p-icon-color": foregroundOn(accent, tintOn(this, accent, undefined, TINT.container), 3, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "hc-track": tintOn(this, "var(--primary-text-color)", undefined, TINT.low),
      "hc-seg-bg": tintOn(this, "var(--primary-text-color)", undefined, TINT.faint),
      "hc-seg-fill": segFill,
      "hc-seg-ink": inkOn(segFill, this),
      "hc-bar": `${height}px`,
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_HISTORY_RADIUS, cfg.corners);
    const title = cfg.name ?? this._t("history_title");
    const max = Math.max(0, Math.floor(Number(cfg.max_visible) || 0));
    const hidden = max && rows.length > max ? rows.length - max : 0;
    const shown = hidden && !this._expanded ? rows.slice(0, max) : rows;

    return html`
      <ha-card style=${`${vars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${shouldAnimate(cfg.animation) ? "" : "no-animations"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${cfg.show_header === false
            ? nothing
            : renderCardHeader({
                icon: cfg.icon ?? DEFAULT_HISTORY_ICON,
                name: title,
                subtitle: !rows.length ? this._t("history_no_entities") : cfg.show_subtitle === false ? "" : this._subtitle(rows),
                right: this._fold.right(undefined, String(title)),
              })}
          ${this._fold.folded || !rows.length
            ? nothing
            : html`
                <div class="rows ${cfg.layout === "inline" ? "inline" : "stacked"}">
                  ${shown.map((row) => this._renderRow(row, t0, t1, range))}
                  ${cfg.show_axis === false ? nothing : this._renderAxis(t0, t1, range)}
                </div>
                ${hidden ? this._renderMore(hidden) : nothing} ${this._renderRanges(range)}
              `}
        </div>
      </ha-card>
    `;
  }

  private _renderRow(row: Row, t0: number, t1: number, range: MultiGraphRange): TemplateResult {
    const scrubT = this._scrub === undefined ? undefined : t0 + this._scrub * (t1 - t0);
    const text = this._valueText(row, t0, t1, scrubT);
    const missing = !row.st || isMissingState(row.st.state);
    // The icon carries the colour while the entity is in a state its bar
    // draws, as the bar's right end does.
    const current = row.st && (row.kind === "band" ? bandOf(row.st.state, row.rules) : row.st.state);
    const color = row.kind === "moment" ? row.accent : current !== undefined ? row.colors.get(current) : undefined;
    const now = this._valueText(row, t0, t1, undefined);
    return html`
      <div class="row ${missing ? "missing" : ""}">
        <button
          class="row-head m3-no-state"
          aria-label=${now ? `${row.name}, ${now}` : row.name}
          @click=${() => openEntityDetail(this, row.id)}
        >
          <ha-icon icon=${row.icon} style=${color ? `color: ${foregroundColor(this, color, 3)};` : nothing}></ha-icon>
          <span class="row-name">${row.name}</span>
          ${text ? html`<span class="row-value ${color || scrubT !== undefined ? "on" : ""}">${text}</span>` : nothing}
        </button>
        ${this._renderBar(row, t0, t1, range)}
      </div>
    `;
  }

  private _renderBar(row: Row, t0: number, t1: number, range: MultiGraphRange): TemplateResult {
    const { segments, kind, colors, accent } = row;
    if (kind === "number") return html`<div class="bar note">${this._t("history_needs_rules")}</div>`;
    if (segments && !segments.length) return html`<div class="bar note">${this._t("detail_no_history")}</div>`;
    const span = t1 - t0;
    const quiet = (s: string) => isQuietState(s) || !colors.has(s);
    const slot = span / HISTORY_SLOTS;
    const { states, gaps } = segments ? splitGaps(segments, t0, t1, span * HISTORY_GAP_MIN_SHARE) : { states: [], gaps: [] };
    const drawn = !segments
      ? []
      : kind === "moment"
        ? momentMarks(segments, t0, t1, slot)
        : drawnSegments(states, t0, t1, HISTORY_SLOTS, quiet);
    const pct = (ms: number) => `${((ms / span) * 100).toFixed(3)}%`;
    const place = (s: { from: number; to: number }) => `left:${pct(s.from - t0)};width:${pct(s.to - s.from)};`;
    return html`
      <div
        class="bar swiper ${this._history && this._history.range !== range ? "stale" : ""}"
        style=${`touch-action: ${SLIDER_TOUCH_ACTION};`}
        role="img"
        aria-label=${this._barLabel(row, t0, t1)}
        @pointerdown=${this._onPointerDown}
        @pointermove=${this._onPointerMove}
        @pointerup=${this._onPointerUp}
        @pointercancel=${this._onPointerCancel}
        @pointerleave=${this._onPointerLeave}
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        <div class="clip">
          <div class="track">
            ${knownSpans(gaps, t0, t1).map((s) => html`<span class="known" style=${place(s)}></span>`)}
            ${gaps.map((s) => html`<span class="gap" style=${place(s)}></span>`)}
            ${drawn.map((s) => {
              const color = kind === "moment" ? accent : colors.get(s.state);
              if (!color) return nothing;
              return html`<span
                class="stretch ${s.to >= t1 ? "last" : ""}"
                style=${`${place(s)}background-color:${color};`}
              ></span>`;
            })}
          </div>
        </div>
        ${this._scrub === undefined ? nothing : html`<span class="cursor" style=${`left:${(this._scrub * 100).toFixed(2)}%`}></span>`}
      </div>
    `;
  }

  /** The bar in words, for a screen reader: each state and how long it lasted. */
  private _barLabel(row: Row, t0: number, t1: number): string {
    if (!row.segments || row.kind === "moment") return row.name;
    const parts = stateShares(row.segments, t0, t1)
      .slice(0, 4)
      .map((s) => `${this._label(row, s.state)} ${this._span(s.ms)}`);
    return [row.name, ...parts].join(", ");
  }

  private _renderAxis(t0: number, t1: number, range: MultiGraphRange): TemplateResult {
    const labels = axisLabels(range, t0, t1, this._language, this._t("multigraph_now"), this.hass?.locale?.date_format, uses12Hour(this.hass));
    return html`
      <div class="axis ${this._scrub === undefined ? "" : "scrubbing"}" aria-hidden="true">
        ${labels.map((l) => html`<span class="tick ${l.align}" style=${`left:${(l.at * 100).toFixed(3)}%`}>${l.label}</span>`)}
        ${this._scrub === undefined
          ? nothing
          : html`<span class="time" style=${`left: clamp(36px, ${(this._scrub * 100).toFixed(2)}%, calc(100% - 36px));`}
              >${this._timeLabel(t0 + this._scrub * (t1 - t0), range)}</span
            >`}
      </div>
    `;
  }

  private _renderMore(hidden: number): TemplateResult {
    return html`
      <button
        class="expand-toggle ${this._expanded ? "open" : ""}"
        aria-expanded=${this._expanded ? "true" : "false"}
        @click=${() => (this._expanded = !this._expanded)}
      >
        <span>${this._expanded ? this._t("occupancy_collapse") : this._t("occupancy_expand").replace("{n}", String(hidden))}</span>
        <ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon>
      </button>
    `;
  }

  private _renderRanges(range: MultiGraphRange): TemplateResult | typeof nothing {
    const ranges = this._ranges;
    if (this._config!.show_ranges === false || ranges.length < 2) return nothing;
    return html`
      <div class="segments swiper" role="radiogroup" aria-label=${this._t("multigraph_ranges_label")}>
        ${ranges.map(
          (r, i) => html`<button
            class="segment ${r === range ? "active" : ""}"
            role="radio"
            aria-checked=${r === range ? "true" : "false"}
            tabindex=${r === range ? "0" : "-1"}
            @click=${() => this._pickRange(r)}
            @keydown=${(e: KeyboardEvent) => this._onRangeKey(e, i)}
          >
            ${this._t(`multigraph_range_${r}` as TranslationKey)}
          </button>`,
        )}
      </div>
    `;
  }

  static styles = [
    cardFoldStyles,
    timelineGapStyles,
    glassCardStyles,
    cardHeaderStyles,
    css`
      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
      }
      .card-inner {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        container-type: inline-size;
      }
      .m3-header {
        cursor: default;
      }

      /* ---- rows ---- */
      .rows {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .row {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }
      .row-head {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        min-width: 0;
        padding: 0;
        border: none;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .row-head:focus-visible {
        outline: 2px solid var(--hc-seg-fill);
        outline-offset: 2px;
        border-radius: 8px;
      }
      .row-head ha-icon {
        --mdc-icon-size: 18px;
        flex-shrink: 0;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        transition: color 300ms ${EASING};
      }
      .row-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 500;
      }
      .row-value {
        flex-shrink: 0;
        max-width: 75%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-variant-numeric: tabular-nums;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .row-value.on {
        font-weight: 600;
        color: inherit;
      }
      .row.missing .row-head {
        opacity: ${UNAVAILABLE_OPACITY};
      }

      /* ---- bars ---- */
      .bar {
        position: relative;
        height: var(--hc-bar);
        cursor: crosshair;
        user-select: none;
        -webkit-user-select: none;
        transition: opacity 300ms ${EASING};
      }
      .bar.stale {
        opacity: 0.4;
      }
      .clip {
        position: absolute;
        inset: 0;
        overflow: hidden;
        border-radius: min(8px, calc(var(--hc-bar) / 2));
        --gap-radius: min(8px, calc(var(--hc-bar) / 2));
      }
      /* What a new range scales, anchored at now. */
      .track {
        position: absolute;
        inset: 0;
        transform-origin: right center;
      }
      .stretch {
        position: absolute;
        top: 0;
        bottom: 0;
        min-width: ${HISTORY_STRETCH_MIN_PX}px;
        border-radius: min(4px, calc(var(--hc-bar) / 2));
        /* A hairline of track between two states that follow each other. */
        border-right: 1px solid transparent;
        box-sizing: border-box;
        background-clip: padding-box;
      }
      .stretch.last {
        border-right: none;
      }
      /* The bar itself, where a state is known. Where none is, a hatched block. */
      .known {
        position: absolute;
        top: 0;
        bottom: 0;
        border-radius: min(4px, calc(var(--hc-bar) / 2));
        background: var(--hc-track);
      }
      .bar.note {
        display: flex;
        align-items: center;
        height: auto;
        min-height: var(--hc-bar);
        cursor: default;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .cursor {
        position: absolute;
        top: -3px;
        bottom: -3px;
        width: 2px;
        margin-left: -1px;
        border-radius: 1px;
        background: var(--m3p-text, var(--primary-text-color));
        pointer-events: none;
      }

      /* ---- axis ---- */
      .axis {
        position: relative;
        height: 18px;
        margin-top: -4px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .tick {
        position: absolute;
        top: 0;
        white-space: nowrap;
        transform: translateX(-50%);
        transition: opacity 150ms ${EASING};
      }
      .tick.start {
        transform: none;
      }
      .tick.end {
        transform: translateX(-100%);
      }
      .axis.scrubbing .tick {
        opacity: 0.35;
      }
      .time {
        position: absolute;
        top: -2px;
        transform: translateX(-50%);
        padding: 2px 10px;
        border-radius: 12px;
        background: var(--hc-seg-fill);
        color: var(--hc-seg-ink);
        font-weight: 600;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
        pointer-events: none;
      }

      /* ---- inline: the name beside its bar ---- */
      .rows.inline {
        gap: 8px;
      }
      .inline .row {
        display: grid;
        grid-template-columns: ${HISTORY_NAME_SHARE}% minmax(0, 1fr);
        align-items: center;
        gap: 0;
      }
      .inline .row-head {
        display: grid;
        grid-template-columns: 18px minmax(0, 1fr);
        gap: 0 8px;
        padding-right: 10px;
        box-sizing: border-box;
        line-height: 1.25;
      }
      .inline .row-head ha-icon {
        grid-row: 1 / span 2;
      }
      .inline .row-name,
      .inline .row-value {
        grid-column: 2;
        max-width: none;
      }
      .inline .row-value {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        white-space: normal;
        text-wrap: balance;
      }
      .inline .axis {
        margin-left: ${HISTORY_NAME_SHARE}%;
      }

      /* Half a phone's width: the state under the name, not in its place. */
      @container (max-width: 210px) {
        .stacked .row-head {
          flex-wrap: wrap;
          gap: 0 8px;
        }
        .stacked .row-name {
          flex: 1 1 calc(100% - 26px);
        }
        .stacked .row-value {
          flex: 1 1 100%;
          max-width: none;
          padding-left: 26px;
          font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        }
      }

      /* ---- show more ---- */
      .expand-toggle {
        width: 100%;
        height: ${OCCUPANCY_TOGGLE_HEIGHT}px;
        border-radius: ${OCCUPANCY_TOGGLE_RADIUS}px;
        border: none;
        background: color-mix(
          in srgb,
          var(--primary-text-color) var(--m3-tone, 6%),
          var(--ha-card-background, var(--card-background-color))
        );
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-family: inherit;
        cursor: pointer;
      }
      .expand-toggle .chevron {
        --mdc-icon-size: 18px;
        transition: transform 250ms ${EASING};
      }
      .expand-toggle.open .chevron {
        transform: rotate(180deg);
      }

      /* ---- ranges ---- */
      .segments {
        display: flex;
        gap: 2px;
        padding: ${MULTI_GRAPH_SEGMENT_PADDING}px;
        border-radius: ${MULTI_GRAPH_SEGMENT_HEIGHT / 2 + MULTI_GRAPH_SEGMENT_PADDING}px;
        background: var(--hc-seg-bg);
        /* More ranges than fit scroll inside the pill. */
        overflow-x: auto;
        scrollbar-width: none;
      }
      .segment {
        flex: 1 0 auto;
        height: ${MULTI_GRAPH_SEGMENT_HEIGHT}px;
        border: none;
        padding: 0 14px;
        border-radius: ${MULTI_GRAPH_SEGMENT_HEIGHT / 2}px;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        opacity: 0.75;
        cursor: pointer;
        white-space: nowrap;
        transition:
          background-color 300ms ${EASING},
          opacity 300ms ${EASING};
      }
      .segment.active {
        background: var(--hc-seg-fill);
        color: var(--hc-seg-ink);
        opacity: 1;
      }
      .segment:focus-visible {
        outline: 2px solid var(--hc-seg-fill);
        outline-offset: 2px;
      }

      .no-animations .row-head ha-icon,
      .no-animations .bar,
      .no-animations .tick,
      .no-animations .chevron,
      .no-animations .segment {
        transition: none;
      }
      @media (prefers-reduced-motion: reduce) {
        .row-head ha-icon,
        .bar,
        .tick,
        .expand-toggle .chevron,
        .segment {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-history-card": M3HistoryCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-history-card",
  name: "M3 History Card",
  description: "Several entities' states as timelines below each other — doors, switches, a washing machine — read together at any moment.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
