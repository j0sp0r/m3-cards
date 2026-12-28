import { LitElement, html, css, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3DeparturesCardConfig,
  M3DeparturesStopConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_DEPARTURES_MAX,
  DEFAULT_DEPARTURES_RADIUS,
  DEPARTURES_GRACE_MS,
  TRANSIT_TYPE_COLORS,
  TRANSIT_TYPE_ICONS,
  resolveCornerRadius,
} from "./const";
import { PALETTE, RADIUS, TINT } from "./shared/tokens";
import {
  buildCssVars,
  foregroundColor,
  foregroundOn,
  inkOn,
  resolveCommonColors,
  resolveThemeColor,
  tintInk,
  tintOn,
} from "./shared/color-config";
import { glassCardStyles, glassCardClass, glassBackground } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { VisibleTicker } from "./shared/visible-ticker";
import { activateOnKey } from "./shared/a11y";
import { iconWell } from "./shared/icon-well";
import { formatDepartureClock, formatDepartureDuration } from "./shared/departure-time";
import {
  groupByLine,
  minutesUntil,
  reachable,
  readEntityDepartures,
  upcoming,
  type Departure,
  type TransitType,
} from "./shared/transit";
import { localize, type TranslationKey, localizeConfigError } from "./localize";
import { renderPlaceholder } from "./shared/card-placeholder";

// Live departures from a stop, from whichever transit integration provides
// them: Berlin Transport, DB Infoscreen, Wiener Linien, HVV, HAFAS, RMV, or
// any integration with one entity per departure — `shared/transit.ts` reads
// them all into one shape, and `fields` maps anything else. Each departure is
// a row with the line in its own colour, the destination, the platform, the
// minutes left and the clock time, the delay against the timetable, and a
// struck-through row when it is cancelled. With a walking time, the card says
// when to leave and greys out what you can no longer reach.

console.info(
  `%c M3-DEPARTURES-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const ACCENT = PALETTE.home;

/** Attributes a departures sensor is recognised by, for the stub config. */
const LIST_ATTRS = ["departures", "next_departures", "next", "connections"];

@customElement("m3-departures-card")
export class M3DeparturesCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3DeparturesCardConfig;
  @state() private _now = Date.now();

  private readonly _ticker = new VisibleTicker(this, (now) => this._onTick(now));

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-departures-card-editor"));
    return document.createElement("m3-departures-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3DeparturesCardConfig {
    const entity = Object.values(hass?.states ?? {}).find((st) =>
      LIST_ATTRS.some((a) => Array.isArray(st.attributes?.[a])),
    )?.entity_id;
    return { type: "custom:m3-departures-card", ...(entity ? { entity } : {}), glass_background: true };
  }

  public setConfig(config: M3DeparturesCardConfig): void {
    if (!config) throw new Error(localizeConfigError("config_invalid", this.hass));
    this._config = { glass_background: true, ...config };
  }

  public getCardSize(): number {
    if (this._config?.layout === "row") return this._config.show_arrival_options ? 2 : 1;
    return 2 + Math.min(this._config?.max ?? DEFAULT_DEPARTURES_MAX, 6);
  }

  public getGridOptions(): LovelaceGridOptions {
    return this._config?.layout === "row" && !this._config.show_arrival_options
      ? { columns: 12, rows: 1, min_columns: 6 }
      : { columns: 12, rows: "auto", min_columns: 6 };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._ticker.connect();
    this._ticker.setCadence("ten-seconds");
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ticker.disconnect();
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  /** Whether the rows name their stop: set with each read of the departures. */
  private _severalStops = false;

  private get _stops(): M3DeparturesStopConfig[] {
    const cfg = this._config;
    if (!cfg) return [];
    const list = [...(cfg.entity ? [cfg.entity] : []), ...(cfg.entities ?? [])];
    return list
      .map((s) => (typeof s === "string" ? { entity: s } : s))
      .filter((s): s is M3DeparturesStopConfig => !!s?.entity);
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, this._stops.map((s) => s.entity));
  }

  private _onTick(now: number): void {
    // The countdown is in whole minutes; only a new minute (or a departure
    // leaving) is worth a render.
    if (Math.floor(now / 60_000) !== Math.floor(this._now / 60_000) || now - this._now > 30_000) this._now = now;
  }

  /** Everything the configured sensors carry, filtered and sorted. */
  private _departures(now: number): Departure[] {
    const cfg = this._config!;
    const all: Departure[] = [];
    for (const stop of this._stops) {
      const st = this.hass?.states[stop.entity];
      all.push(
        ...readEntityDepartures(
          st,
          {
            source: stop.source ?? cfg.source,
            fields: stop.fields ?? cfg.fields,
            walkingTime: stop.walking_time ?? cfg.walking_time,
            line: this._lineFor(stop),
          },
          now,
        ),
      );
    }
    // Entities that each hold one departure (IDFM: "…_0", "…_1") are one
    // stop's departures, not several stops, unless they are named apart.
    const stopKey = (d: Departure) => this._stops.find((s) => s.entity === d.entity)?.name ?? d.stop ?? (d.single ? "" : d.entity);
    this._severalStops = this._stops.length > 1 && new Set(all.map(stopKey)).size > 1;
    let list = upcoming(all, now, { lines: cfg.lines, types: cfg.types, exclude_destinations: cfg.exclude_destinations }, DEPARTURES_GRACE_MS);
    if (cfg.hide_unreachable) list = list.filter((d) => reachable(d, now));
    return list;
  }

  private _when(d: Departure): string {
    const mins = minutesUntil(d, this._now);
    if (mins <= (this._config?.now_threshold ?? 0)) return this._t("departures_now");
    return this._duration(mins);
  }

  private _duration(mins: number): string {
    return formatDepartureDuration(mins, this._language);
  }

  private _clock(ms: number): string {
    return formatDepartureClock(ms, this._language, this._now, this.hass?.locale?.time_format);
  }

  /** The line set by hand, per stop or for the card, for sensors that report none. */
  private _lineFor(stop: M3DeparturesStopConfig): { name?: string; color?: string; type?: TransitType } | undefined {
    const cfg = this._config!;
    const name = stop.line ?? cfg.line;
    const color = stop.line_color ?? cfg.line_color;
    const type = stop.line_type ?? cfg.line_type;
    if (!name && !color && !type) return undefined;
    return { name: name || undefined, color: color ? resolveThemeColor(color) : undefined, type };
  }

  private _renderArrivals(d: Departure) {
    if (!this._config?.show_arrival_options || !d.arrivals?.length) return nothing;
    return html`
      <div class="arrivals">
        <div class="arrival-label">${this._t("departures_arrival_options")}</div>
        <ul class="arrival-list">
          ${d.arrivals.map((arrival) => html`
            <li>
              <span class="arrival-station">${arrival.station}</span>
              ${arrival.arrivalTime === undefined
                ? nothing
                : html`<time datetime=${new Date(arrival.arrivalTime).toISOString()}>${this._clock(arrival.arrivalTime)}</time>`}
            </li>
          `)}
        </ul>
      </div>
    `;
  }

  private _lineStyle(d: Departure): string {
    const bg = d.color ?? TRANSIT_TYPE_COLORS[d.type] ?? TRANSIT_TYPE_COLORS.other;
    return `background: ${bg}; color: ${d.textColor ?? inkOn(bg, this)};`;
  }

  /** Where a departure leaves from: the configured name, the integration's, else the sensor's. */
  private _stopName(d: Departure, cardName = true): string {
    const cfg = this._config!;
    if (cardName && cfg.name) return cfg.name;
    const stop = this._stops.find((s) => s.entity === d.entity);
    return stop?.name ?? d.stop ?? (this.hass?.states[d.entity]?.attributes.friendly_name as string | undefined) ?? this._t("departures_default_name");
  }

  private _headerName(): string {
    const cfg = this._config!;
    if (cfg.name) return cfg.name;
    const stops = this._stops;
    if (stops.length === 1) {
      return stops[0].name ?? (this.hass?.states[stops[0].entity]?.attributes.friendly_name as string | undefined) ?? this._t("departures_default_name");
    }
    return this._t("departures_default_name");
  }

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const now = this._now;
    const stops = this._stops;
    const states = stops.map((s) => this.hass!.states[s.entity]);
    const all = this._departures(now);
    const layout = cfg.layout ?? "list";
    const max = Math.max(1, cfg.max ?? DEFAULT_DEPARTURES_MAX);

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const headColor = all[0] ? (all[0].color ?? TRANSIT_TYPE_COLORS[all[0].type]) : ACCENT;
    const well = tintOn(this, headColor, undefined, TINT.container);
    const vars = buildCssVars({
      "m3p-icon-bg": well,
      "m3p-icon-color": foregroundOn(headColor, well, 3, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "m3d-accent": foregroundColor(this, ACCENT),
      "m3d-late": foregroundColor(this, PALETTE.heat),
      "m3d-ok": foregroundColor(this, PALETTE.ok),
      "m3d-hero-bg": tintOn(this, ACCENT, undefined, TINT.subtle),
      "m3d-go-bg": tintOn(this, PALETTE.ok, undefined, TINT.medium),
      "m3d-go-ink": tintInk(this, PALETTE.ok, undefined, TINT.medium),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_DEPARTURES_RADIUS, cfg.corners);

    let message: string | undefined;
    if (!stops.length || states.every((s) => !s)) message = this._t("departures_no_entity");
    else if (states.every((s) => !s || s.state === "unavailable")) message = this._t("departures_unavailable");
    else if (!all.length) message = this._t("departures_none");

    // The hero is the next departure one can still make: a bus leaving now,
    // with four minutes to walk, is not "the next departure" for anyone.
    const hero = cfg.show_hero !== false ? (all.find((d) => !d.cancelled && reachable(d, now)) ?? all[0]) : undefined;
    const firstEntity = stops.find((s) => this.hass!.states[s.entity])?.entity;
    if (!stops.length) return renderPlaceholder(this, this._t("departures_no_entity"));
    const body =
      layout === "row"
        ? this._renderRow(all, message)
        : html`
            ${(cfg.show_header ?? cfg.show_hero === false)
              ? renderCardHeader({
                  icon: cfg.icon ?? (all[0] ? TRANSIT_TYPE_ICONS[all[0].type] : "mdi:bus-clock"),
                  name: this._headerName(),
                  subtitle: message ?? (all[0] ? `${all[0].line} → ${all[0].destination}` : ""),
                  onClick: firstEntity ? () => openEntityDetail(this, firstEntity) : undefined,
                })
              : nothing}
            ${hero ? this._renderHero(hero) : nothing}
            ${message && (cfg.show_hero !== false || cfg.show_header === false) ? html`<div class="empty">${message}</div>` : nothing}
            ${this._renderList(hero ? all.filter((d) => d !== hero) : all, layout, max)}
          `;

    return html`
      <ha-card style=${`${vars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${layout === "row" ? "compact" : ""}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${body}
        </div>
      </ha-card>
    `;
  }

  private _renderHero(d: Departure) {
    const cfg = this._config!;
    const now = this._now;
    const mins = minutesUntil(d, now);
    const delay = d.delay ?? 0;
    const fmt = cfg.hero_time_format ?? "countdown";
    const big = d.cancelled
      ? this._t("departures_cancelled")
      : fmt === "clock"
        ? this._clock(d.expected)
        : mins <= (cfg.now_threshold ?? 0)
          ? this._t("departures_now")
          : this._t("departures_in_duration").replace("{duration}", this._duration(mins));
    const clock = fmt === "both" && !d.cancelled ? this._clock(d.expected) : undefined;
    const sub = [
      `${d.line} → ${d.destination}`,
      cfg.show_delay !== false && delay > 0 && !d.cancelled ? `+${this._duration(delay)}` : undefined,
      cfg.show_platform !== false && d.platform ? this._t("departures_platform").replace("{p}", d.platform) : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    let leave: string | undefined;
    if (d.walk !== undefined && d.walk > 0 && !d.cancelled) {
      const slack = Math.floor((d.expected - now - d.walk * 60_000) / 60_000);
      const walk = this._t("departures_walk_duration").replace("{duration}", this._duration(d.walk));
      const when = slack < 0
        ? this._t("departures_unreachable")
        : slack <= 1
          ? this._t("departures_leave_now")
          : this._t("departures_leave_in_duration").replace("{duration}", this._duration(slack));
      leave = `${when} · ${walk}`;
    }
    const color = d.color ?? TRANSIT_TYPE_COLORS[d.type];
    return html`
      <div
        class="hero ${d.cancelled ? "cancelled" : ""}"
        role="button"
        tabindex="0"
        aria-label=${this._rowLabel(d)}
        @click=${() => openEntityDetail(this, d.entity)}
        @keydown=${activateOnKey(() => openEntityDetail(this, d.entity))}
      >
        <div
          class="hero-icon"
          m3-icon
          style=${`background: ${iconWell(tintOn(this, color, undefined, TINT.container))}; color: ${tintInk(this, color, undefined, TINT.container, 3)};`}
        >
          <ha-icon icon=${this._config!.icon ?? TRANSIT_TYPE_ICONS[d.type]}></ha-icon>
        </div>
        <div class="hero-text">
          <div class="hero-label">${this._stopName(d)} · ${this._t("departures_next")}</div>
          <div class="hero-main">${big}${clock ? html` <span class="hero-clock">· ${clock}</span>` : nothing}</div>
          <div class="hero-sub">${sub}</div>
          ${leave ? html`<div class="go"><ha-icon icon="mdi:walk"></ha-icon><span>${leave}</span></div>` : nothing}
          ${this._renderArrivals(d)}
        </div>
      </div>
    `;
  }

  private _renderList(all: Departure[], layout: "list" | "grouped" | "row", max: number) {
    const rest = all;
    if (!rest.length) return nothing;
    if (layout === "grouped") {
      const groups = groupByLine(rest).slice(0, max);
      return html`<div class="list">${groups.map((g) => this._renderDeparture(g.first, g.then))}</div>`;
    }
    return html`<div class="list">${rest.slice(0, max).map((d) => this._renderDeparture(d))}</div>`;
  }

  private _renderDeparture(d: Departure, then?: Departure[]) {
    const cfg = this._config!;
    const now = this._now;
    const fmt = cfg.time_format ?? "both";
    const delay = d.delay ?? 0;
    const late = delay > 0;
    const unreachable = !reachable(d, now);
    const showDelay = cfg.show_delay !== false && d.delay !== undefined && !d.cancelled;
    const platformChanged = d.platform && d.plannedPlatform && d.platform !== d.plannedPlatform;
    const meta = [];
    if (d.cancelled) meta.push(html`<span class="late"><ha-icon icon="mdi:cancel"></ha-icon>${this._t("departures_cancelled")}</span>`);
    if (cfg.show_platform !== false && d.platform) {
      meta.push(
        html`<span class="chip ${platformChanged ? "changed" : ""}">${this._t("departures_platform").replace(
          "{p}",
          platformChanged ? `${d.plannedPlatform} → ${d.platform}` : d.platform,
        )}</span>`,
      );
    }
    if (then?.length) {
      const times = then.slice(0, 3).map((x) => this._when(x)).join(" · ");
      meta.push(html`<span class="then">${this._t("departures_then_durations").replace("{list}", times)}</span>`);
    } else if (unreachable && !d.cancelled) {
      meta.push(html`<span>${this._t("departures_unreachable")}</span>`);
    } else if (showDelay) {
      meta.push(
        late
          ? html`<span class="late delay">+${this._duration(delay)} · ${this._t("departures_planned").replace("{t}", this._clock(d.planned ?? d.expected))}</span>`
          : html`<span class="ok">${this._t("departures_on_time")}</span>`,
      );
    }
    if (cfg.show_notes !== false && d.notes.length && !then?.length) {
      meta.push(html`<span class="note"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>${d.notes[0]}</span>`);
    }

    // Last, where it may be cut short: with several stops, which one.
    if (this._severalStops) meta.push(html`<span class="stop">${this._stopName(d, false)}</span>`);

    const primary = fmt === "clock" ? this._clock(d.expected) : this._when(d);
    const secondary = fmt === "both" ? (then?.length && showDelay && late ? `+${this._duration(delay)}` : this._clock(d.expected)) : undefined;
    return html`
      <div
        class="row m3-no-state ${d.cancelled ? "cancelled" : ""} ${unreachable ? "unreachable" : ""} ${cfg.show_arrival_options && d.arrivals?.length ? "with-arrivals" : ""}"
        role="button"
        tabindex="0"
        aria-label=${this._rowLabel(d)}
        @click=${() => openEntityDetail(this, d.entity)}
        @keydown=${activateOnKey(() => openEntityDetail(this, d.entity))}
      >
        <div class="line" style=${this._lineStyle(d)}>${d.line || "?"}</div>
        <div class="mid">
          <div class="dest">${d.destination}</div>
          ${meta.length ? html`<div class="meta">${meta}</div>` : nothing}
        </div>
        <div class="when">
          <div class="primary ${showDelay && late ? "late" : ""}">${primary}</div>
          ${secondary ? html`<div class="secondary ${then?.length && showDelay && late ? "late" : ""}">${secondary}</div>` : nothing}
        </div>
        ${this._renderArrivals(d)}
      </div>
    `;
  }

  /** The `row` layout: the next departure and subsequent countdowns. */
  private _renderRow(all: Departure[], message?: string) {
    const d = all.find((x) => !x.cancelled && reachable(x, this._now)) ?? all[0];
    if (!d) return html`<div class="empty">${message ?? this._t("departures_none")}</div>`;
    const then = all.filter((x) => x.expected > d.expected && x.line === d.line && x.destination === d.destination);
    return this._renderDeparture(d, then);
  }

  private _rowLabel(d: Departure): string {
    const when = d.cancelled ? this._t("departures_cancelled") : `${this._when(d)}, ${this._clock(d.expected)}`;
    const label = this._t("departures_row_label").replace("{line}", d.line).replace("{dest}", d.destination).replace("{when}", when);
    if (!this._config?.show_arrival_options || !d.arrivals?.length) return label;
    const arrivals = d.arrivals.map(({ station, arrivalTime }) => arrivalTime === undefined ? station : `${station}, ${this._clock(arrivalTime)}`);
    return [label, this._t("departures_arrival_options"), ...arrivals].join(". ");
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    css`
      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
      }

      .card-inner {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        padding: var(--m3-group-padding, 12px);
      }

      .card-inner.compact {
        padding: 4px;
      }

      .hero {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 13px;
        border-radius: 20px;
        background: var(--m3d-hero-bg);
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      .hero-icon {
        flex: none;
        width: 56px;
        height: 56px;
        border-radius: ${RADIUS.squircle56}px;
        display: flex;
        align-items: center;
        justify-content: center;
        --mdc-icon-size: 28px;
      }

      .hero-text {
        flex: 1;
        min-width: 0;
      }

      .hero-label {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .hero-main {
        font-size: calc(23px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.15;
        color: var(--m3d-accent);
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }

      /* Second to the countdown, as the clock is under it in a row; wraps as one piece. */
      .hero-clock {
        font-size: 0.8em;
        font-weight: 500;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
      }

      .hero.cancelled .hero-main {
        color: var(--m3d-late);
      }

      .hero-sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        opacity: 0.85;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .go ha-icon {
        flex: none;
      }

      .go {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin-top: 6px;
        padding: 2px 10px 2px 6px;
        border-radius: ${RADIUS.chip}px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        background: var(--m3d-go-bg);
        color: var(--m3d-go-ink);
        --mdc-icon-size: 16px;
      }

      .go span {
        min-width: 0;
        overflow-wrap: anywhere;
      }

      .list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .row {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 56px;
        padding: 8px 14px 8px 12px;
        box-sizing: border-box;
        border-radius: ${RADIUS.row}px;
        background: ${glassBackground};
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: border-radius 0.2s ease, opacity 0.2s ease;
      }

      .compact .row {
        background: none;
      }

      .row:active {
        border-radius: ${RADIUS.rowActive}px;
      }

      .row.unreachable {
        opacity: 0.5;
      }

      .row.with-arrivals {
        flex-wrap: wrap;
        row-gap: 6px;
      }

      .arrivals {
        min-width: 0;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      }

      .hero .arrivals {
        margin-top: 6px;
      }

      .row .arrivals {
        flex: 0 0 100%;
      }

      .arrival-label {
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .arrival-list {
        display: grid;
        gap: 2px;
        margin: 2px 0 0;
        padding: 0;
        list-style: none;
      }

      .arrival-list li {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 8px;
      }

      .arrival-station {
        overflow-wrap: anywhere;
      }

      .arrival-list time {
        font-variant-numeric: tabular-nums;
      }

      .line {
        flex: none;
        min-width: 44px;
        max-width: 96px;
        height: 28px;
        padding: 0 8px;
        box-sizing: border-box;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mid {
        flex: 1;
        min-width: 0;
      }

      .dest {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .meta {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 2px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        --mdc-icon-size: 14px;
      }

      .meta span {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 3px;
      }

      /* Only the free text gives way when the line runs out of room. */
      .meta .stop,
      .meta .note {
        flex: 0 1 auto;
        min-width: 0;
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .meta .note ha-icon {
        vertical-align: -2px;
        margin-right: 3px;
      }

      /* "+12 min · planned 25 Dec, 00:05" takes a line to itself. */
      .meta:has(.delay + .note) {
        flex-wrap: wrap;
        row-gap: 0;
      }

      .meta > span:last-child:not(:has(ha-icon)) {
        flex: 0 1 auto;
        min-width: 0;
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .meta:has(.then) {
        flex-wrap: wrap;
        row-gap: 2px;
      }

      .meta .then,
      .meta .delay {
        flex: 0 1 auto;
        min-width: 0;
        display: block;
        white-space: normal;
      }

      .chip {
        flex: none;
        padding: 0 6px;
        border-radius: 8px;
        border: 1px solid color-mix(in srgb, currentColor 45%, transparent);
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
      }

      .chip.changed {
        color: var(--m3d-late);
      }

      .when {
        flex: 0 1 auto;
        min-width: 0;
        max-width: 46%;
        text-align: right;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }

      .primary {
        font-size: calc(20px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.1;
      }

      .secondary {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .late {
        color: var(--m3d-late);
      }

      .ok {
        color: var(--m3d-ok);
      }

      .row.cancelled .dest,
      .row.cancelled .primary {
        text-decoration: line-through;
        opacity: 0.6;
      }

      .empty {
        font-size: calc(13px * var(--m3-font-scale, 1));
        padding: 4px 8px;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .row:focus-visible,
      .hero:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      @media (prefers-reduced-motion: reduce) {
        .row {
          transition: none;
        }
      }

      /* Half a phone's width. */
      .card-inner {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner .hero {
          flex-wrap: wrap;
          row-gap: 8px;
          padding: 10px;
        }
        .card-inner .hero-text {
          flex: 1 1 100%;
        }
        .card-inner .hero-icon {
          width: 44px;
          height: 44px;
          --mdc-icon-size: 22px;
        }
        .card-inner .row {
          flex-wrap: wrap;
          row-gap: 2px;
        }
        .card-inner .row .mid {
          flex: 1 1 calc(100% - 60px);
        }
        .card-inner .row .when {
          flex: 1 1 100%;
          max-width: none;
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          gap: 0 8px;
          text-align: left;
          overflow-wrap: normal;
        }
        .card-inner .meta {
          flex-wrap: wrap;
          row-gap: 0;
        }
        .card-inner .meta .then, .card-inner .meta .delay {
          overflow-wrap: normal;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-departures-card": M3DeparturesCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-departures-card",
  name: "M3 Departures Card",
  description: "Live public-transport departures from any transit integration: line colours, minutes left, delays, platforms, cancellations and when to leave.",
  preview: true,
});
