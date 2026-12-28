import { TINT } from "./shared/tokens";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type { HassEntity, HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3HeatingCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_HEATING_COLOR,
  DEFAULT_HEATING_RADIUS,
  resolveCornerRadius,
  HEATING_FILL_ACTIVE,
  HEATING_FILL_IDLE,
  HEATING_GRID_GAP,
  HEATING_HOLD_MS,
  HEATING_HOLD_SLOP_PX,
  HEATING_REACHED_K,
  HEATING_TILE_MIN_HEIGHT,
  HEATING_TILE_SIZE,
  HEATING_TILE_RADIUS,
  HEATING_WELL,
  HEATING_WELL_RADIUS,
} from "./const";
import { resolveThemeColor, buildCssVars, tintOn, foregroundOn, inkOn, resolveCommonColors } from "./shared/color-config";
import { glassCardStyles, glassCardClass, glassBackground } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { STANDARD_EASING, shouldAnimate } from "./shared/animation";
import { ScrollReveal, easeAndReveal } from "./shared/scroll-reveal";
import { standing } from "./shared/leaving";
import { homePath, readCollapsed, writeCollapsed, type CollapseTarget } from "./shared/collapse-state";
import { fadeInNewBlocks, foldArrowStyles, foldBlocks, renderFoldArrow } from "./shared/fold-arrow";
import { formatNumber } from "./shared/formatting";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { tileSizeVars } from "./shared/tile-size";
import { runHaAction, navigateTo } from "./shared/actions";
import { stopSwipe } from "./shared/swipe";
import { setpointColor } from "./shared/temperature-color";
import { localize, type TranslationKey } from "./localize";
import { heats, pickEntities } from "./shared/stub-entity";
import { opensInSheet, unfoldInSheet } from "./shared/expand-sheet";

// The heating at a glance, one tile per thermostat (a design the author had
// drawn, after Tapo's app). Each tile is a level: it fills from the bottom to
// the target temperature, between the thermostat's own minimum and maximum,
// and a dashed line marks the room's temperature now — under the fill, the
// room is still warming; at or over it, the target is reached.
//
// The design asked for an up/down swipe on the tile. On a phone that is the
// page's scroll, and the tiles fill almost the whole card, so a plain swipe
// stays a scroll: a finger held still for a moment (HEATING_HOLD_MS) picks the
// level up — a tick of haptics says so — and only then does up/down change
// it. A tap opens the details; the icon switches the thermostat on and off.
// The arrows (one notch at a time) and the dashed line at the temperature now
// are options: the drag is the way to change it, and the tile reads cleaner
// without them.

console.info(
  `%c M3-HEATING-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #ef8a5a; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #ef8a5a; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

interface Room {
  entity: string;
  name: string;
  icon?: string;
  st?: HassEntity;
  min: number;
  max: number;
  step: number;
  target?: number;
  current?: number;
  humidity?: number;
  range?: [number, number];
  off: boolean;
  missing: boolean;
  heating: boolean;
  reached: boolean;
}

interface Press {
  entity: string;
  id: number;
  x: number;
  y: number;
  height: number;
  start: number;
  mouse: boolean;
  dragging: boolean;
  moved: boolean;
  timer?: number;
}

/** A setpoint shown before the thermostat reports it, and until when. */
interface Pending {
  value: number;
  commit?: number;
  until?: number;
}

@customElement("m3-heating-card")
export class M3HeatingCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3HeatingCardConfig;
  /** The value each thermostat shows while dragged, stepped or waiting for its own report. */
  @state() private _pending = new Map<string, Pending>();
  @state() private _dragging?: string;
  private _press?: Press;

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-heating-card-editor"));
    return document.createElement("m3-heating-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3HeatingCardConfig {
    // The picker's preview shows three rooms, not every thermostat in the house (#140).
    const climates = pickEntities(hass, { domains: ["climate"], prefer: [heats], count: 3 });
    return { type: "custom:m3-heating-card", glass_background: true, ...(climates.length ? { entities: climates } : {}) };
  }

  public setConfig(config: M3HeatingCardConfig): void {
    this._config = { glass_background: true, ...config };
    this._folded = this._foldable ? readCollapsed(this.hass, this._foldTarget) : false;
  }

  // ---- folding ----------------------------------------------------------------

  /** Folded, the card is its header: the tiles and chips go, the summary stays. */
  @state() private _folded = false;

  private _reveal = new ScrollReveal(this);

  /** Only a card with a header can fold — the arrow lives there. */
  private get _foldable(): boolean {
    const cfg = this._config;
    return !!cfg?.collapsible && !cfg.entity && cfg.show_header !== false;
  }

  /** The same storage the other folding cards use, keyed by view and card. */
  private get _foldTarget(): CollapseTarget {
    const cfg = this._config;
    return {
      entity: cfg?.collapse_state_entity,
      storageKey: `m3-heating-folded:${homePath(this)}:${cfg?.name ?? ""}:${this._entityIds().join(",")}`,
      defaultCollapsed: cfg?.default_collapsed,
      memory: cfg?.collapse_memory,
      always: opensInSheet(this._config),
    };
  }

  private _toggleFold = (e: Event): void => {
    e.stopPropagation();
    if (unfoldInSheet(this)) return;
    const inner = this.renderRoot.querySelector(".card-inner") as HTMLElement | null;
    const before = inner?.offsetHeight ?? 0;
    const stood = standing(inner);
    const blocks = foldBlocks(inner);
    this._folded = !this._folded;
    writeCollapsed(this.hass, this._foldTarget, this._folded);
    const opening = !this._folded;
    const animate = shouldAnimate(this._config?.animation);
    void this.updateComplete.then(() => {
      easeAndReveal(this._reveal, inner, before, opening, {
        animate,
        before: stood,
        scroll: this._config?.scroll_on_expand === true,
        duration: this._config?.scroll_duration,
      });
      if (opening) fadeInNewBlocks(inner, blocks, animate);
    });
  };

  public getCardSize(): number {
    return 4;
  }

  public getGridOptions(): LovelaceGridOptions {
    return this._single ? { columns: 6, rows: 2, min_columns: 3, min_rows: 2 } : { columns: 12, rows: "auto", min_columns: 6 };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._cancelPress();
    this._dragging = undefined;
    // Leaving the view right after a tap on an arrow still sends it.
    for (const [entity, p] of this._pending) {
      if (p.commit === undefined) continue;
      window.clearTimeout(p.commit);
      this._commit(entity, p.value);
    }
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  /** `entity`: a single tile, nothing round it. */
  private get _single(): boolean {
    return !!this._config?.entity;
  }

  private _entityIds(): string[] {
    const cfg = this._config;
    if (cfg?.entity) return [cfg.entity];
    if (cfg?.entities?.length) return cfg.entities.map((e) => (typeof e === "string" ? e : e.entity));
    return Object.keys(this.hass?.states ?? {})
      .filter((id) => id.startsWith("climate."))
      .sort();
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    const humidity = [
      cfg?.humidity_entity,
      ...(cfg?.entities ?? []).map((e) => (typeof e === "string" ? undefined : e.humidity_entity)),
    ];
    return hassChangeMatters(changed, this.hass, [...this._entityIds(), ...humidity, cfg?.collapse_state_entity]);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    // A fold held in a helper can change elsewhere, so it is re-read.
    if (this._foldable && this._config?.collapse_state_entity) {
      const wanted = readCollapsed(this.hass, this._foldTarget);
      if (wanted !== this._folded) this._folded = wanted;
    }
    // A pending value stays until the thermostat reports it (or a few seconds
    // pass): otherwise the number would flick back to the old setpoint for
    // the moment between the call and the state change.
    if (!changed.has("hass") || !this.hass) return;
    let dropped = false;
    for (const [id, p] of this._pending) {
      if (p.commit !== undefined || this._dragging === id) continue;
      const reported = this.hass.states[id]?.attributes?.temperature;
      if (reported === p.value || (p.until !== undefined && Date.now() > p.until)) {
        this._pending.delete(id);
        dropped = true;
      }
    }
    if (dropped) this._pending = new Map(this._pending);
  }

  private _rooms(): Room[] {
    const cfg = this._config!;
    const byId = new Map<string, { name?: string; icon?: string; humidity_entity?: string }>();
    for (const e of cfg.entities ?? []) if (typeof e !== "string") byId.set(e.entity, e);
    return this._entityIds().map((entity) => {
      const st = this.hass?.states[entity];
      const a = (st?.attributes ?? {}) as Record<string, unknown>;
      const num = (v: unknown): number | undefined => (typeof v === "number" && isFinite(v) ? v : undefined);
      const min = num(a.min_temp) ?? 7;
      const max = num(a.max_temp) ?? 30;
      const step = cfg.step ?? num(a.target_temp_step) ?? 0.5;
      const target = num(a.temperature);
      const low = num(a.target_temp_low);
      const high = num(a.target_temp_high);
      const current = num(a.current_temperature);
      const missing = !st || st.state === "unavailable" || st.state === "unknown";
      const off = !missing && st!.state === "off";
      const action = a.hvac_action as string | undefined;
      const reached = target !== undefined && current !== undefined && current >= target - HEATING_REACHED_K;
      const heating = !missing && !off && (action ? action === "heating" : target !== undefined && current !== undefined && !reached);
      const own = cfg.entity ? { name: cfg.name, icon: cfg.icon, humidity_entity: cfg.humidity_entity } : byId.get(entity);
      const humSt = own?.humidity_entity ? this.hass?.states[own.humidity_entity] : undefined;
      const humidity = humSt ? num(parseFloat(humSt.state)) : num(a.current_humidity);
      return {
        entity,
        name: own?.name ?? (a.friendly_name as string | undefined) ?? entity,
        icon: own?.icon,
        st,
        min,
        max,
        step,
        target,
        current,
        humidity,
        range: target === undefined && low !== undefined && high !== undefined ? [low, high] : undefined,
        off,
        missing,
        heating,
        reached,
      };
    });
  }

  private _shown(room: Room): number | undefined {
    return this._pending.get(room.entity)?.value ?? room.target;
  }

  private _clampStep(room: Room, value: number): number {
    const snapped = Math.round(value / room.step) * room.step;
    return Math.min(room.max, Math.max(room.min, Number(snapped.toFixed(2))));
  }

  private _setPending(entity: string, p: Pending): void {
    const next = new Map(this._pending);
    next.set(entity, p);
    this._pending = next;
  }

  private _commit(entity: string, value: number): void {
    if (!this.hass) return;
    void this.hass.callService("climate", "set_temperature", { entity_id: entity, temperature: value });
    this._setPending(entity, { value, until: Date.now() + 8000 });
  }

  /** The arrows: one step, sent once the taps stop, so five taps are one call. */
  private _nudge(room: Room, dir: 1 | -1): void {
    const base = this._shown(room);
    if (base === undefined) return;
    const value = this._clampStep(room, base + dir * room.step);
    const old = this._pending.get(room.entity);
    if (old?.commit !== undefined) window.clearTimeout(old.commit);
    const commit = window.setTimeout(() => this._commit(room.entity, value), 700);
    this._setPending(room.entity, { value, commit });
  }

  private _toggle(room: Room): void {
    if (!this.hass || !room.st || room.missing) return;
    const modes = (room.st.attributes.hvac_modes as string[] | undefined) ?? [];
    const on = modes.includes("heat") ? "heat" : (modes.find((m) => m !== "off") ?? "heat");
    void this.hass.callService("climate", "set_hvac_mode", { entity_id: room.entity, hvac_mode: room.off ? on : "off" });
  }

  private _haptic(): void {
    this.dispatchEvent(new CustomEvent("haptic", { detail: "selection", bubbles: true, composed: true }));
  }

  private _cancelPress(): void {
    if (this._press?.timer !== undefined) window.clearTimeout(this._press.timer);
    this._press = undefined;
  }

  private _startDrag(): void {
    const p = this._press;
    if (!p) return;
    p.dragging = true;
    p.timer = undefined;
    this._dragging = p.entity;
    this._setPending(p.entity, { value: p.start });
    this._haptic();
  }

  private _down(room: Room, e: PointerEvent): void {
    if (room.missing || room.off || room.target === undefined) {
      this._press = { entity: room.entity, id: e.pointerId, x: e.clientX, y: e.clientY, height: 1, start: 0, mouse: true, dragging: false, moved: false };
      return;
    }
    this._cancelPress();
    const el = e.currentTarget as HTMLElement;
    const mouse = e.pointerType === "mouse";
    this._press = {
      entity: room.entity,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      height: Math.max(40, el.getBoundingClientRect().height),
      start: this._shown(room) ?? room.target,
      mouse,
      dragging: false,
      moved: false,
    };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (!mouse) this._press.timer = window.setTimeout(() => this._startDrag(), HEATING_HOLD_MS);
  }

  private _move(room: Room, e: PointerEvent): void {
    const p = this._press;
    if (!p || p.entity !== room.entity || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < HEATING_HOLD_SLOP_PX) return;
      p.moved = true;
      // A finger that moved before the hold was a scroll; a mouse drags at once.
      if (!p.mouse || room.target === undefined || room.off) {
        this._cancelPress();
        return;
      }
      this._startDrag();
    }
    const span = room.max - room.min;
    const value = this._clampStep(room, p.start - (dy / p.height) * span);
    if (this._pending.get(room.entity)?.value !== value) {
      this._setPending(room.entity, { value });
      if (!p.mouse) this._haptic();
    }
  }

  private _up(room: Room, e: PointerEvent): void {
    const p = this._press;
    if (!p || p.entity !== room.entity || p.id !== e.pointerId) return;
    const dragged = p.dragging;
    const moved = p.moved;
    this._cancelPress();
    if (dragged) {
      this._dragging = undefined;
      const value = this._pending.get(room.entity)?.value;
      if (value !== undefined && value !== room.target) this._commit(room.entity, value);
      else {
        const next = new Map(this._pending);
        next.delete(room.entity);
        this._pending = next;
      }
      return;
    }
    if (!moved) openEntityDetail(this, room.entity);
  }

  private _cancel(room: Room): void {
    if (this._press?.entity !== room.entity) return;
    const dragged = this._press.dragging;
    this._cancelPress();
    if (dragged) {
      this._dragging = undefined;
      const value = this._pending.get(room.entity)?.value;
      if (value !== undefined && value !== room.target) this._commit(room.entity, value);
    }
  }

  /** Non-passive, so a drag that has started can keep the page from scrolling. */
  private readonly _touchMove = {
    handleEvent: (e: TouchEvent): void => {
      stopSwipe(e);
      if (this._press?.dragging) e.preventDefault();
    },
    passive: false,
  };

  private _fmt(value: number): string {
    return formatNumber(this._language, value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const rooms = this._rooms();
    const heat = resolveThemeColor(cfg.color ?? DEFAULT_HEATING_COLOR);
    const heatingCount = rooms.filter((r) => r.heating).length;
    const onCount = rooms.filter((r) => !r.off && !r.missing).length;
    const subtitle =
      onCount === 0
        ? this._t("heating_all_off")
        : this._t("heating_summary").replace("{n}", String(heatingCount)).replace("{m}", String(rooms.length));
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const headerWell = heatingCount ? tintOn(this, heat, undefined, TINT.strong) : tintOn(this, heat, undefined, TINT.low);
    const vars = buildCssVars({
      "m3p-icon-bg": headerWell,
      "m3p-icon-color": foregroundOn(heat, headerWell, 3, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "m3h-heat": heat,
      "m3h-columns": cfg.columns ? String(Math.max(1, Math.min(6, Math.round(cfg.columns)))) : undefined,
      ...tileSizeVars("m3h", cfg.tile_size, cfg.tile_height),
    });

    if (this._single) {
      // One tile on its own: the tile is the card, with nothing round it, so
      // it sits in a room card's grid beside the button tiles.
      return html`<ha-card class="single" style=${vars}>${rooms[0] ? this._renderRoom(rooms[0], heat) : nothing}</ha-card>`;
    }
    // The frame is .card-inner's rim: without the radius on both, ha-card's own
    // corner clipped the rim away at the corners, unlike every other card.
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_HEATING_RADIUS, cfg.corners);
    const foldable = this._foldable;
    const folded = foldable && this._folded;
    return html`
      <ha-card style=${`${vars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${cfg.show_header === false
            ? nothing
            : renderCardHeader({
                icon: cfg.icon ?? "mdi:fire",
                name: cfg.name ?? this._t("heating_default_name"),
                subtitle,
                right: foldable
                  ? renderFoldArrow({ folded, host: this, label: cfg.name ?? this._t("heating_default_name"), onToggle: this._toggleFold })
                  : undefined,
              })}
          ${folded
            ? nothing
            : rooms.length
              ? html`<div class="grid ${cfg.columns ? "fixed-columns" : ""}">${rooms.map((r) => this._renderRoom(r, heat))}</div>`
              : html`<div class="empty">${this._t("heating_empty")}</div>`}
          ${!folded && cfg.chips?.length ? this._renderChips() : nothing}
        </div>
      </ha-card>
    `;
  }

  private _renderRoom(room: Room, heat: string) {
    const shown = this._shown(room);
    const span = room.max - room.min || 1;
    const level = (v: number): number => Math.min(100, Math.max(0, ((v - room.min) / span) * 100));
    const active = !room.missing && !room.off;
    const fill = active && shown !== undefined ? level(shown) : 0;
    const now = this._config?.show_now_line && active && room.current !== undefined ? level(room.current) : undefined;
    // color_by_temperature: the tile's colour follows its setpoint, so a cool
    // room reads blue and a warm one red-orange; the fill and the well blend
    // over (CSS transitions) as the value changes.
    if (this._config?.color_by_temperature && active && shown !== undefined) {
      heat = setpointColor(shown, room.st?.attributes?.temperature_unit as string | undefined);
    }
    const fillColor = tintOn(this, heat, undefined, room.heating ? HEATING_FILL_ACTIVE : HEATING_FILL_IDLE);
    const wellBg = room.heating ? heat : active ? tintOn(this, heat, undefined, TINT.container) : undefined;
    const vars = buildCssVars({
      "m3h-fill": fillColor,
      "m3h-well": wellBg,
      "m3h-glyph": room.heating ? inkOn(heat, this) : wellBg ? foregroundOn(heat, wellBg, 3, this) : undefined,
    });
    const status = room.missing
      ? this._t("unavailable")
      : room.off
        ? this._t("heating_off")
        : room.heating
          ? this._t("heating_heating")
          : room.reached
            ? this._t("heating_reached")
            : this._t("heating_ready");
    const unit = this.hass?.config?.unit_system?.temperature ?? "°C";
    const nowText = [
      room.current !== undefined ? `${this._t("heating_now")} ${this._fmt(room.current)} ${unit}` : "",
      this._config?.show_humidity && room.humidity !== undefined ? `${Math.round(room.humidity)} %` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const big = room.missing
      ? html`<span class="big off">–</span>`
      : room.off
        ? html`<span class="big off">${this._t("heating_off")}</span>`
        : room.range
          ? html`<span class="big band">${this._fmt(room.range[0])}–${this._fmt(room.range[1])}<span class="deg">°</span></span>`
          : shown !== undefined
            ? html`<span class="big">${this._fmt(shown)}<span class="deg">°</span></span>`
            : html`<span class="big off">–</span>`;
    const steppable = !!this._config?.show_arrows && active && shown !== undefined && !room.range;
    const shaped = this._config?.shape_by_state !== false;
    const dragging = this._dragging === room.entity;
    const label = `${room.name}: ${room.off ? status : shown !== undefined ? `${this._fmt(shown)} ${unit}` : status}`;

    return html`
      <div
        class="room swiper ${room.heating ? "heating" : ""} ${active ? "" : `inactive${this._config?.off_style === "plain" ? " off-plain" : ""}`} ${this._config?.power_position === "right" ? "power-right" : ""} ${dragging ? "dragging" : ""}"
        style=${vars}
        role="group"
        aria-label=${label}
        @pointerdown=${(e: PointerEvent) => this._down(room, e)}
        @pointermove=${(e: PointerEvent) => this._move(room, e)}
        @pointerup=${(e: PointerEvent) => this._up(room, e)}
        @pointercancel=${() => this._cancel(room)}
        @contextmenu=${(e: Event) => e.preventDefault()}
        @touchstart=${stopSwipe}
        @touchmove=${this._touchMove}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        <div class="fill" style=${`height: ${fill}%;`}></div>
        ${now !== undefined ? html`<div class="now" style=${`bottom: ${now}%;`}></div>` : nothing}
        <div class="top">
          <button
            class="well ${shaped ? (active ? "shape-on" : "shape-off") : ""}"
            aria-label=${`${room.name}: ${room.off ? this._t("heating_turn_on") : this._t("heating_turn_off")}`}
            @pointerdown=${(e: Event) => e.stopPropagation()}
            @click=${(e: Event) => {
              e.stopPropagation();
              this._toggle(room);
            }}
          >
            <ha-icon icon=${room.icon ?? (room.off || room.missing ? "mdi:power" : "mdi:fire")}></ha-icon>
          </button>
          <span class="name">${room.name}</span>
        </div>
        ${steppable
          ? html`<div class="arrows">
              <button
                aria-label=${`${room.name}: ${this._t("heating_warmer")}`}
                @pointerdown=${(e: Event) => e.stopPropagation()}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  this._nudge(room, 1);
                }}
              >
                <ha-icon icon="mdi:chevron-up"></ha-icon>
              </button>
              <button
                aria-label=${`${room.name}: ${this._t("heating_colder")}`}
                @pointerdown=${(e: Event) => e.stopPropagation()}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  this._nudge(room, -1);
                }}
              >
                <ha-icon icon="mdi:chevron-down"></ha-icon>
              </button>
            </div>`
          : nothing}
        <div class="bottom">
          ${big}
          <span class="status">${[room.off ? "" : status, nowText].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
    `;
  }

  private _renderChips() {
    return html`<div class="chips">
      ${this._config!.chips!.map(
        (c) => html`<button
          class="chip"
          @click=${() => {
            if (!this.hass) return;
            runHaAction(this.hass, c.tap_action, {
              source: this,
              entityId: c.entity,
              fireMoreInfo: (id) => openEntityDetail(this, id ?? c.entity),
              navigate: (path) => navigateTo(this, path),
            });
          }}
        >
          ${c.icon ? html`<ha-icon icon=${c.icon}></ha-icon>` : nothing}<span>${c.name ?? ""}</span>
        </button>`,
      )}
    </div>`;
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    css`
      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
      }

      /* entity: the tile alone fills whatever cell it is given. */
      ha-card.single {
        background: none;
        border: none;
        box-shadow: none;
        border-radius: ${HEATING_TILE_RADIUS}px;
      }

      ha-card.single .room {
        aspect-ratio: auto;
        height: 100%;
        min-height: 120px;
        /* Alone, it carries the rim the tiles beside it draw. */
        border: 1px solid rgba(100, 100, 100, 0.25);
      }

      .card-inner {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        padding: var(--m3-group-padding, 12px);
      }

      /* As many square tiles as fit tile_size; auto-fill, so a lone room
         keeps a tile's size instead of growing into a card-wide square. */
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--m3h-size, ${HEATING_TILE_SIZE}px)), 1fr));
        gap: ${HEATING_GRID_GAP}px;
      }
      /* The "Add card" tile is too narrow for two at their usual size. */
      :host([m3-picker]) .grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .grid.fixed-columns {
        grid-template-columns: repeat(var(--m3h-columns), minmax(0, 1fr));
      }

      .room {
        position: relative;
        overflow: hidden;
        isolation: isolate;
        aspect-ratio: var(--m3h-ratio, 1);
        height: var(--m3h-height, auto);
        min-height: ${HEATING_TILE_MIN_HEIGHT}px;
        border-radius: ${HEATING_TILE_RADIUS}px;
        background: color-mix(in srgb, var(--m3h-heat) 6%, ${glassBackground});
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 12px 14px 14px;
        box-sizing: border-box;
        touch-action: pan-y;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        -webkit-tap-highlight-color: transparent;
        cursor: ns-resize;
        transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }

      /* Off: a neutral grey instead of the heating's warm tint, so a
         switched-off room reads as off at a glance. */
      .room.inactive {
        cursor: pointer;
        background: color-mix(in srgb, var(--m3p-secondary-text, var(--secondary-text-color)) 14%, ${glassBackground});
      }

      /* off_style: plain — the bare glass of an off button card beside it. */
      .room.inactive.off-plain {
        background: ${glassBackground};
      }

      /* Picked up: the tile lifts a little, as a held object does. */
      .room.dragging {
        transform: scale(1.02);
      }

      .fill {
        position: absolute;
        inset: auto 0 0 0;
        z-index: -1;
        background: var(--m3h-fill);
        transition: height 0.35s ${unsafeCSS(STANDARD_EASING)}, background 0.6s ease;
      }

      .room.dragging .fill {
        transition: background 0.4s ease;
      }

      /* The room's temperature now, against the target's fill. */
      /* Stops short of the arrows, so the line never runs through them. */
      .now {
        position: absolute;
        left: 14px;
        right: 46px;
        z-index: -1;
        border-top: 2px dashed color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 45%, transparent);
        transition: bottom 0.35s ${unsafeCSS(STANDARD_EASING)};
      }

      .top {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        container-type: inline-size;
      }

      /* power_position: right — the name takes the left, the arrows line up
         under the button. */
      .power-right .top {
        flex-direction: row-reverse;
        justify-content: space-between;
        gap: 6px;
      }

      .power-right .arrows {
        right: ${14 + HEATING_WELL / 2 - 16}px;
      }

      .well {
        flex: none;
        width: ${HEATING_WELL}px;
        height: ${HEATING_WELL}px;
        border-radius: ${HEATING_WELL_RADIUS}px;
        border: none;
        padding: 0;
        display: grid;
        place-items: center;
        cursor: pointer;
        background: var(--m3h-well, color-mix(in srgb, var(--m3p-secondary-text, var(--secondary-text-color)) 12%, transparent));
        color: var(--m3h-glyph, var(--m3p-secondary-text, var(--secondary-text-color)));
        --mdc-icon-size: 18px;
        --ha-icon-display: flex;
        transition:
          background 0.6s ease,
          color 0.6s ease,
          border-radius 0.3s ${unsafeCSS(STANDARD_EASING)};
      }

      /* shape_by_state: round while off, squared up while on. */
      .well.shape-off {
        border-radius: 50%;
      }

      .well.shape-on {
        border-radius: ${HEATING_WELL_RADIUS}px;
      }

      .well ha-icon {
        display: flex;
        width: 18px;
        height: 18px;
      }

      .name {
        min-width: 0;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* Two tiles to a phone's width: a room's name fits whole. */
      @container (max-width: 150px) {
        .name {
          font-size: calc(13px * var(--m3-font-scale, 1));
        }
      }

      .arrows {
        position: absolute;
        right: 6px;
        top: 50px;
        display: flex;
        flex-direction: column;
      }

      .arrows button {
        width: 32px;
        height: 28px;
        border: none;
        background: none;
        padding: 0;
        display: grid;
        place-items: center;
        cursor: pointer;
        border-radius: 12px;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        --mdc-icon-size: 20px;
      }

      .arrows button:active {
        background: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 10%, transparent);
      }

      .bottom {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .big {
        font-size: calc(45px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
      }

      .big.off {
        opacity: 0.55;
      }

      /* Two targets in the room of one. */
      .big.band {
        font-size: calc(24px * (1 + var(--m3-font-scale, 1)) / 2);
        white-space: nowrap;
      }

      .big.band .deg {
        font-size: calc(14px * var(--m3-font-scale, 1));
      }

      .deg {
        font-size: calc(22px * var(--m3-font-scale, 1));
        font-weight: 600;
        vertical-align: super;
        margin-left: 1px;
      }

      /* Up to two lines: with the humidity, "Reached · Now 19,6 °C · 59 %" is
         more than a narrow tile holds on one. Alone in a room card's two-row
         cell there is room for one. */
      .status {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: 1.3;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow: hidden;
      }

      ha-card.single .status {
        -webkit-line-clamp: 1;
      }

      .room.heating .status {
        color: var(--m3p-text, var(--primary-text-color));
        opacity: 0.85;
      }

      .empty {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .chip {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 36px;
        padding: 0 14px;
        border-radius: 12px;
        border: 1px solid rgba(100, 100, 100, 0.35);
        background: none;
        color: var(--m3p-text, var(--primary-text-color));
        font-family: inherit;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .chip:active {
        background: color-mix(in srgb, var(--m3h-heat) 14%, transparent);
      }

      .well:focus-visible,
      .arrows button:focus-visible,
      .chip:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-heating-card": M3HeatingCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-heating-card",
  name: "M3 Heating Card",
  description: "Every thermostat as a tile that fills to its target; hold and drag, or step, to change it.",
  preview: true,
});
