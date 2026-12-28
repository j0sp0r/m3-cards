import { filterAliases } from "./shared/config-migration";
import { TINT } from "./shared/tokens";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { foldReading } from "./shared/folded-row";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues } from "lit";
import { customElement, property, state, query } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HaActionConfig,
  HomeAssistant,
  M3PresenceCardConfig,
  PresencePersonPopupConfig,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  HassEntity,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_PRESENCE_RADIUS,
  DEFAULT_PRESENCE_ICON,
  PRESENCE_AVATAR_SIZE,
  PRESENCE_AVATAR_RADIUS,
  PRESENCE_DOT_SIZE,
  PRESENCE_RING_WIDTH,
  PRESENCE_GRID_GAP,
  PRESENCE_GRID_MIN_COL,
  PRESENCE_PILL_HEIGHT,
  PRESENCE_PILL_AVATAR,
  PRESENCE_PILL_MIN_WIDTH,
  PRESENCE_PILL_GAP,
  BUTTON_SHAPE_MS,
  BUTTON_SHAPE_ON_RADIUS,
  BUTTON_SHAPE_ON_ICON_RADIUS,
  PRESENCE_COLOR_HOME,
  PRESENCE_COLOR_NOT_HOME,
  PRESENCE_COLOR_ZONE,
  PRESENCE_COLOR_UNKNOWN,
  resolveCornerRadius,
} from "./const";
import {
  resolveThemeColor,
  buildCssVars,
  resolveCommonColors,
  tintOn,
  foregroundOn,
  tintInk,
  fillColor,
  inkOn,
} from "./shared/color-config";
import { listRowSurface } from "./shared/list-row";
import { glassCardStyles, glassCardClass } from "./shared/glass-card";
import { STANDARD_EASING } from "./shared/animation";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { shouldAnimate } from "./shared/animation";
import { activateOnKey } from "./shared/a11y";
import { discoverPersonEntities, areaFloorOpts } from "./shared/ha-registry";
import { runHaAction, isActionable } from "./shared/actions";
import { DetailCardController } from "./shared/detail-card";
import {
  renderPopupDialog,
  syncDialogOpenState,
  shouldCloseOnBackdropClick,
  popupCardStyles,
  type PopupCardHandle,
} from "./shared/popup-card";
import { localize, type TranslationKey } from "./localize";
import { formatNumber } from "./shared/formatting";
import { discoveryChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { cssUrl } from "./shared/css-safe";
import { openEntityDetail } from "./shared/entity-detail";
import { ensureHaCardDefined } from "./shared/card-helpers";
import { homeZoneName, presenceStateFor } from "./shared/presence-home";

console.info(
  `%c M3-PRESENCE-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const HOLD_MS = 500;

interface PersonRow {
  entityId: string;
  name: string;
  entity: HassEntity;
  status: "home" | "not_home" | "zone" | "unknown";
  zoneName?: string;
  color: string;
  icon: string;
}

@customElement("m3-presence-card")
export class M3PresenceCard extends TemplatedCard(LitElement) implements LovelaceCard {
  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-presence-folded", () => false);

  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3PresenceCardConfig;
  @state() private _discovered: string[] = [];
  /** The person whose popup is open, or undefined for none. */
  @state() private _popupFor?: string;
  @state() private _popupCardEl?: HTMLElement & PopupCardHandle;

  @query(".map-wrap") private _mapWrapEl?: HTMLDivElement;

  private _discoverInFlight = false;
  private _lastDiscoverKey?: string;
  private _holdTimer?: number;
  private _holdFired = false;
  private _popupOpenedAt = 0;
  private readonly _popupCard = new DetailCardController();
  private _mapCardEl?: HTMLElement & { hass?: HomeAssistant; setConfig?: (c: unknown) => void };
  private _mapEntityKey?: string;
  /** Set once the map card has been asked to load; never retried. */
  private _mapLoading = false;

  public static getStubConfig(): M3PresenceCardConfig {
    return {
      type: "custom:m3-presence-card",
      auto_discover: true,
      glass_background: true,
    };
  }

  public setConfig(config: M3PresenceCardConfig): void {
    config = filterAliases(config, "include_label");
    this._fold.configure(config, foldKey(config));
    this._config = {
      glass_background: true,
      animation: "auto",
      auto_discover: config.entities ? false : true,
      sort: "home_first",
      show_distance: true,
      show_since: true,
      show_map: false,
      ...config,
    };
  }

  private get _compact(): boolean {
    return this._config?.layout === "compact";
  }

  public getCardSize(): number {
    return this._compact ? 1 : 3;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: "full", rows: "auto", min_rows: this._compact ? 1 : 3 };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-presence-card-editor"));
    return document.createElement("m3-presence-card-editor") as unknown as LovelaceCardEditor;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._maybeDiscover();
    this._syncMapCard();
    this._maybeSyncPopupCard();
    if (this._popupCardEl && this.hass) this._popupCardEl.hass = this.hass;
    if (changed.has("_popupFor")) {
      const dialog = this.renderRoot?.querySelector("dialog") as HTMLDialogElement | null;
      syncDialogOpenState(dialog, !!this._popupFor);
    }
  }

  private _syncMapCard(): void {
    if (!this._config?.show_map || !this.hass || !this._mapWrapEl) {
      this._mapCardEl = undefined;
      this._mapEntityKey = undefined;
      return;
    }
    if (this._mapCardEl && this._mapCardEl.parentElement !== this._mapWrapEl) {
      this._mapCardEl = undefined;
      this._mapEntityKey = undefined;
    }
    const rows = this._buildRows();
    if (rows.length === 0) return;
    const entityIds = rows.map((r) => r.entityId);
    const key = entityIds.join(",");
    if (!this._mapCardEl) {
      if (!customElements.get("hui-map-card")) {
        // HA defines the map card only when a dashboard first asks for one;
        // without a native map card on the page it is not there yet (#26).
        // Load it once, then come back through `updated`.
        if (!this._mapLoading) {
          this._mapLoading = true;
          void ensureHaCardDefined("hui-map-card", {
            type: "map",
            entities: entityIds.map((id) => ({ entity: id })),
          }).then((ok) => {
            if (ok) this.requestUpdate();
          });
        }
        return;
      }
      try {
        this._mapCardEl = document.createElement("hui-map-card") as HTMLElement & {
          hass?: HomeAssistant;
          setConfig?: (c: unknown) => void;
        };
        this._mapWrapEl.appendChild(this._mapCardEl);
      } catch (e) {
        console.warn("m3-presence-card: failed to create hui-map-card", e);
        return;
      }
    }
    if (key !== this._mapEntityKey) {
      this._mapEntityKey = key;
      try {
        this._mapCardEl.setConfig?.({
          type: "map",
          entities: entityIds.map((id) => ({ entity: id })),
        });
      } catch (e) {
        console.warn("m3-presence-card: hui-map-card setConfig failed", e);
      }
    }
    this._mapCardEl.hass = this.hass;
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._holdTimer !== undefined) window.clearTimeout(this._holdTimer);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _maybeDiscover(): void {
    if (!this.hass || !this._config || !(this._config.auto_discover ?? true) || this._discoverInFlight) return;
    const key = JSON.stringify({
      area: this._config.include_area,
      areaFloor: [this._config.exclude_area, this._config.include_floor, this._config.exclude_floor],
      label: this._config.include_label,
      xlabel: this._config.exclude_label,
      exclude: this._config.exclude_entities,
    });
    if (key === this._lastDiscoverKey) return;
    this._lastDiscoverKey = key;
    this._discoverInFlight = true;
    discoverPersonEntities(this.hass, {
      ...areaFloorOpts(this._config),
      includeLabels: this._config.include_label,
      excludeLabels: this._config.exclude_label,
      excludeEntities: this._config.exclude_entities,
    })
      .then((ids) => {
        this._discovered = ids;
      })
      .finally(() => {
        this._discoverInFlight = false;
      });
  }

  private _buildRows(): PersonRow[] {
    if (!this.hass || !this._config) return [];
    const autoDiscover = this._config.auto_discover ?? true;
    const ids = autoDiscover ? this._discovered : (this._config.entities ?? []);
    const rows: PersonRow[] = [];
    // `home_zone`: another zone stands in for home, for a card that belongs to a
    // second house. A person's state names their zone, so match its name; Home
    // Assistant's own home then reads as a zone like any other.
    const homeZone = homeZoneName(this._config.home_zone, (id) => this.hass?.states[id]?.attributes.friendly_name as string | undefined);
    const mainHome = (this.hass.states["zone.home"]?.attributes.friendly_name as string | undefined) ?? "Home";
    for (const entityId of ids) {
      const entity: HassEntity | undefined = this.hass.states[entityId];
      if (!entity) continue;
      const name = entity.attributes.friendly_name || entityId;
      const state = presenceStateFor(entity.state, homeZone, mainHome);
      let status: PersonRow["status"];
      let zoneName: string | undefined;
      let color: string;
      let icon: string;
      if (state === "home") {
        status = "home";
        color = this._config.home_color ? resolveThemeColor(this._config.home_color) : PRESENCE_COLOR_HOME;
        icon = "mdi:home";
      } else if (state === "not_home") {
        status = "not_home";
        color = this._config.not_home_color
          ? resolveThemeColor(this._config.not_home_color)
          : PRESENCE_COLOR_NOT_HOME;
        icon = "mdi:map-marker-outline";
      } else if (state === "unknown" || state === "unavailable") {
        status = "unknown";
        color = this._config.unknown_color ? resolveThemeColor(this._config.unknown_color) : PRESENCE_COLOR_UNKNOWN;
        icon = "mdi:help-circle-outline";
      } else {
        status = "zone";
        zoneName = state;
        const override = this._config.zone_colors?.[state];
        color = override
          ? resolveThemeColor(override)
          : this._config.zone_color
            ? resolveThemeColor(this._config.zone_color)
            : PRESENCE_COLOR_ZONE;
        icon = "mdi:map-marker";
      }
      rows.push({ entityId, name, entity, status, zoneName, color, icon });
    }

    const sort = this._config.sort ?? "home_first";
    return rows.sort((a, b) => {
      if (sort === "home_first") {
        const rank = (r: PersonRow) => (r.status === "home" ? 0 : r.status === "zone" ? 1 : r.status === "not_home" ? 2 : 3);
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name, this._language);
    });
  }

  private _initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  /**
   * `short` drops the "since": a pill already says "away", and "away · 2 h"
   * fits where "away · since 2 h" would be cut off.
   */
  private _relativeSince(row: PersonRow, short = false): string | undefined {
    if (!this._config?.show_since || row.status === "home") return undefined;
    const changed = new Date(row.entity.last_changed).getTime();
    if (Number.isNaN(changed)) return undefined;
    const elapsedMin = Math.max(0, Math.round((Date.now() - changed) / 60000));
    if (elapsedMin < 1) return undefined;
    const t = (long: TranslationKey, brief: TranslationKey, n: number) =>
      this._t(short ? brief : long).replace("{n}", String(n));
    if (elapsedMin < 60) return t("since_minutes", "presence_for_minutes", elapsedMin);
    const hours = Math.round(elapsedMin / 60);
    if (hours < 24) return t("since_hours", "presence_for_hours", hours);
    return t("since_days", "presence_for_days", Math.round(hours / 24));
  }

  private _popupConfigFor(entityId: string): PresencePersonPopupConfig | undefined {
    return this._config?.person_popups?.[entityId];
  }

  /**
   * What a tap runs when the config says nothing.
   *
   * A person with a `person_popups` entry opens it, which is the whole point of
   * having written one — requiring `tap_action: {action: popup}` alongside it
   * would be a second thing to remember that could only ever be set one way.
   * Everyone else keeps the more-info a tap has always opened, so adding a
   * popup for one person does not change what tapping the others does.
   */
  private _defaultTapAction(entityId: string): HaActionConfig {
    return this._popupConfigFor(entityId) ? { action: "popup" } : { action: "more-info" };
  }

  /** This person's own tap action, else the card's, else the default (#39). */
  private _tapActionFor(entityId: string): HaActionConfig {
    return (
      this._config?.person_actions?.[entityId]?.tap_action ??
      this._config?.tap_action ??
      this._defaultTapAction(entityId)
    );
  }

  /** This person's own hold action, else the card's. */
  private _holdActionFor(entityId: string): HaActionConfig | undefined {
    return this._config?.person_actions?.[entityId]?.hold_action ?? this._config?.hold_action;
  }

  /**
   * Runs one of the card's actions against the person that was pressed.
   *
   * `tap_action` and `hold_action` are card-level — one setting for every row,
   * matching how `hold_action` has always been configured — and the row supplies
   * the target, so `more-info`, `toggle` and a service call with no target of
   * its own all land on the person actually pressed rather than on some entity
   * named once in the config.
   *
   * `runHaAction` rather than `handleAction` because only the former knows the
   * `popup` kind; the branches the two share behave identically.
   */
  private _runAction(action: HaActionConfig | undefined, entityId: string): void {
    if (!this.hass) return;
    runHaAction(this.hass, action, {
      source: this,
      entityId,
      openPopup: () => this._openPopup(entityId),
      fireMoreInfo: (id) => openEntityDetail(this, id),
      navigate: (path) => {
        window.history.pushState(null, "", path);
        this.dispatchEvent(
          new CustomEvent("location-changed", { bubbles: true, composed: true, detail: { replace: false } }),
        );
      },
    });
  }

  private _openPopup(entityId: string): void {
    // Nothing configured for this person: a `popup` action someone set on the
    // whole card should still do something sensible for the people it has no
    // popup for, rather than opening an empty dialog.
    if (!this._popupConfigFor(entityId)) {
      openEntityDetail(this, entityId);
      return;
    }
    this._popupOpenedAt = Date.now();
    this._popupFor = entityId;
  }

  private _closePopup(): void {
    this._popupFor = undefined;
    this._popupCardEl = undefined;
    this._popupCard.reset();
  }

  // Drives the async card build — createCardElement() is a promise, and
  // render() has to stay synchronous.
  private _maybeSyncPopupCard(): void {
    const entityId = this._popupFor;
    const popup = entityId ? this._popupConfigFor(entityId) : undefined;
    if (!entityId || !popup || !this.hass) {
      this._popupCard.reset();
      return;
    }
    const row = this._buildRows().find((r) => r.entityId === entityId);
    this._popupCard.sync({
      skeleton: popup.content,
      tokens: { entity_id: entityId, name: row?.name },
      hass: this.hass,
      onChange: (el) => {
        this._popupCardEl = el;
      },
    });
  }

  private _renderPopup() {
    const entityId = this._popupFor;
    const popup = entityId ? this._popupConfigFor(entityId) : undefined;
    if (!entityId || !popup) return nothing;
    const row = this._buildRows().find((r) => r.entityId === entityId);
    return renderPopupDialog({
      content: this._popupCardEl,
      title: popup.title ?? row?.name,
      size: popup.size,
      onClose: () => this._closePopup(),
      onBackdropClick: (e) => {
        if (shouldCloseOnBackdropClick(e, this._popupOpenedAt)) this._closePopup();
      },
      closeLabel: this._t("dialog_close"),
    });
  }

  private _handlePointerDown(row: PersonRow): (e: PointerEvent) => void {
    return () => {
      this._holdFired = false;
      const hold = this._holdActionFor(row.entityId);
      // No hold timer at all without an action to run, so a press-and-wait
      // still ends in the tap it would have before.
      if (!hold || !isActionable(hold)) return;
      this._holdTimer = window.setTimeout(() => {
        this._holdFired = true;
        this._triggerHoldAction(row.entityId);
      }, HOLD_MS);
    };
  }

  private _handlePointerUp(row: PersonRow): (e: PointerEvent) => void {
    return () => {
      if (this._holdTimer !== undefined) {
        window.clearTimeout(this._holdTimer);
        this._holdTimer = undefined;
      }
      if (!this._holdFired) this._runAction(this._tapActionFor(row.entityId), row.entityId);
    };
  }

  /**
   * The hold now goes through the shared handler as well.
   *
   * It used to implement `navigate` and `url` itself and quietly ignore
   * everything else, so a `hold_action` of `more-info`, `toggle` or
   * `perform-action` did nothing at all — which the editor never revealed,
   * because it offered no `hold_action` field to begin with. The two kinds that
   * did work behave identically here.
   */
  private _triggerHoldAction(entityId: string): void {
    const action = this._holdActionFor(entityId);
    if (!action) return;
    this._runAction(action, entityId);
  }

  private _watchedEntities(): string[] {
    if (!this._config) return [];
    return (this._config.auto_discover ?? true)
      ? this._discovered
      : (this._config.entities ?? []);
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return discoveryChangeMatters(changed, this.hass, this._watchedEntities());
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;

    const rows = this._buildRows();
    const homeCount = rows.filter((r) => r.status === "home").length;
    const total = rows.length;
    const name = this._config.name || this._t("presence_default_name");
    const icon = this._config.icon || DEFAULT_PRESENCE_ICON;
    const subtitle = this._t("presence_subtitle")
      .replace("{home}", String(homeCount))
      .replace("{total}", String(total));

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(this._config);
    const radius = resolveCornerRadius(this._config.radius ?? DEFAULT_PRESENCE_RADIUS, this._config.corners);
    const animClass = shouldAnimate(this._config.animation) ? "" : "no-animations";

    // Static CSS cannot run the contrast helpers, so the chip's tint and its
    // label colour are computed here.
    const chipBgCss = tintOn(this, PRESENCE_COLOR_HOME, undefined, TINT.container);
    const iconWellCss = tintOn(this, "var(--primary-color)", undefined, TINT.low);
    const cssVars = buildCssVars({
      "presence-chip-bg": chipBgCss,
      "presence-chip-ink": foregroundOn(PRESENCE_COLOR_HOME, chipBgCss, 4.5, this),
      "m3p-icon-color": foregroundOn("var(--primary-color)", iconWellCss, 3, this),
      "m3p-icon-bg": iconWellCss,
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
    });

    const shaped = this._config.shape_by_state === true ? "shaped" : "";
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)} ${animClass} ${this._config.frameless ? "frameless" : ""}"
          style=${`border-radius: ${radius};${cardBackgroundCss && !this._config.frameless ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${this._compact
            ? nothing
            : renderCardHeader({
            icon,
            name,
            subtitle,
            right: this._fold.right(this._fold.folded ? (total > 0 ? foldReading(String(homeCount)) : undefined) : total > 0
                ? html`
                    <div class="presence-chip ${homeCount === 0 ? "empty" : "some"}" title=${homeCount === 0 ? this._t("presence_nobody_home") : nothing}>
                      ${homeCount === 0
                        ? html`<span class="chip-long">${this._t("presence_nobody_home")}</span><span class="chip-short">0</span>`
                        : homeCount}
                    </div>
                  `
                : undefined, String(name)),
          })}
          ${this._fold.folded
            ? nothing
            : html`

          ${rows.length === 0
            ? html`<div class="empty-state">${this._t("presence_empty")}</div>`
            : this._compact
              ? html`<div class="person-pills ${shaped}">${rows.map((r) => this._renderPill(r))}</div>`
              : html`<div class="person-grid ${shaped}">${rows.map((r) => this._renderPerson(r))}</div>`}

          ${this._config.show_map && rows.length > 0 ? html`<div class="map-wrap"></div>` : nothing}
              `}
        </div>
      </ha-card>
      ${this._renderPopup()}
    `;
  }

  private _statusText(row: PersonRow): string {
    return row.status === "home"
      ? this._t("presence_home")
      : row.status === "zone"
        ? row.zoneName!
        : row.status === "not_home"
          ? this._t("presence_not_home")
          : this._t("unavailable");
  }

  private _distance(row: PersonRow): string | undefined {
    return this._config?.show_distance && row.status === "not_home" && typeof row.entity.attributes.distance === "number"
      ? `${this._formatNumber(row.entity.attributes.distance)} km`
      : undefined;
  }

  /** The colour variables and press handling every person element shares. */
  private _personStyle(row: PersonRow): string {
    const opacity = this._config?.presence_tint_opacity;
    const base = `--presence-color: ${row.color}; --presence-tint: ${tintOn(this, row.color, opacity, TINT.container)}; --presence-ink: ${tintInk(this, row.color, opacity, TINT.container)}; --presence-dot-ink: ${inkOn(row.color, this)};`;
    if (!this._compact) return base;
    // The compact tile is the button card's: a neutral surface, and the
    // avatar well filled solid in the person's colour while they are home.
    const fill = fillColor(this, row.color);
    return `${base} --presence-fill: ${fill}; --presence-fill-ink: ${inkOn(fill, this)}; --presence-surface: ${listRowSurface(this)};`;
  }

  private _cancelHold = (): void => {
    if (this._holdTimer !== undefined) {
      window.clearTimeout(this._holdTimer);
      this._holdTimer = undefined;
    }
  };

  private _onKey(row: PersonRow) {
    return activateOnKey(() => this._runAction(this._tapActionFor(row.entityId), row.entityId));
  }

  /**
   * `layout: compact` — one tile per person, built like a button card one
   * grid row tall: a 44px avatar well, the name, and one status line. The
   * well says the status — filled solid in the person's colour at home, a
   * tint with a ring elsewhere — the way a button's icon well says "on".
   * The status line carries what the grid spreads over two lines: the zone or
   * "away", then how long, else the distance.
   */
  private _renderPill(row: PersonRow) {
    const picture = cssUrl(row.entity.attributes.entity_picture as string | undefined);
    const extra = this._relativeSince(row, true) ?? this._distance(row);
    return html`
      <div
        class="pill ${row.status === "home" ? "home" : ""}"
        role="button"
        tabindex="0"
        aria-label=${`${row.name}, ${this._statusText(row)}`}
        style=${this._personStyle(row)}
        @pointerdown=${this._handlePointerDown(row)}
        @pointerup=${this._handlePointerUp(row)}
        @pointercancel=${this._cancelHold}
        @keydown=${this._onKey(row)}
      >
        <div class="pill-avatar" style=${picture ? `background-image: ${picture};` : ""}>
          ${!picture ? html`<span class="pill-initials">${this._initials(row.name)}</span>` : nothing}
        </div>
        <div class="pill-text">
          <span class="pill-name">${row.name}</span>
          <span class="pill-status">${this._statusText(row)}${extra ? ` · ${extra}` : ""}</span>
        </div>
      </div>
    `;
  }

  private _renderPerson(row: PersonRow) {
    // Checked once: a picture the card will not load is one it does not
    // have, so the initials stand in rather than leaving an empty circle.
    const picture = cssUrl(row.entity.attributes.entity_picture as string | undefined);
    const since = this._relativeSince(row);
    const distance = this._distance(row);
    const statusText = this._statusText(row);

    return html`
      <div
        class="person m3-no-state ${row.status === "home" ? "home" : ""}"
        role="button"
        tabindex="0"
        aria-label=${row.name}
        style=${this._personStyle(row)}
        @pointerdown=${this._handlePointerDown(row)}
        @pointerup=${this._handlePointerUp(row)}
        @pointercancel=${this._cancelHold}
        @keydown=${this._onKey(row)}
      >
        <div class="avatar-wrap">
          <div class="avatar" style=${picture ? `background-image: ${picture};` : ""}>
            ${!picture ? html`<span class="initials">${this._initials(row.name)}</span>` : nothing}
          </div>
          <div class="status-dot">
            <ha-icon icon=${row.icon}></ha-icon>
          </div>
        </div>
        <div class="person-name">${row.name}</div>
        <div class="person-status">
          ${statusText}${distance ? html` · ${distance}` : nothing}
        </div>
        ${since ? html`<div class="person-since">${since}</div>` : nothing}
      </div>
    `;
  }

  private _formatNumber(value: number): string {
    return formatNumber(this._language, value, { maximumFractionDigits: 1 });
  }

  static styles = [
    cardFoldStyles,
    glassCardStyles,
    cardHeaderStyles,
    popupCardStyles,
    css`
      /* frameless (#39): the people sit straight in the dashboard grid. */
      .card-inner.frameless {
        padding: 0;
        border: none;
        background: none;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
        transform: none;
      }

      .presence-chip {
        flex-shrink: 0;
        height: 24px;
        padding: 0 10px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
      }

      /* "Nobody home" in words where there is room; in a narrow card (a
         half-width slot) the count alone, so the title is not squeezed. */
      .card-inner {
        container-type: inline-size;
      }
      .chip-short {
        display: none;
      }
      @container (max-width: 300px) {
        .chip-long {
          display: none;
        }
        .chip-short {
          display: inline;
        }
      }

      .presence-chip.some {
        background: var(--presence-chip-bg);
        color: var(--presence-chip-ink);
      }

      .presence-chip.empty {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-secondary-text);
      }

      .empty-state {
        padding: 12px 0;
        font-size: calc(13px * var(--m3-font-scale, 1));
        opacity: max(0.6, var(--m3-quiet-min, 0));
        color: var(--m3p-text);
      }

      .person-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(${PRESENCE_GRID_MIN_COL}px, 1fr));
        gap: ${PRESENCE_GRID_GAP}px;
      }

      .person {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        padding: 4px;
        border-radius: 12px;
        text-align: center;
      }

      .person:focus-visible {
        outline: 2px solid var(--presence-color);
        outline-offset: 2px;
      }

      .avatar-wrap {
        position: relative;
        width: ${PRESENCE_AVATAR_SIZE}px;
        height: ${PRESENCE_AVATAR_SIZE}px;
      }

      .avatar {
        width: 100%;
        height: 100%;
        border-radius: ${PRESENCE_AVATAR_RADIUS}px;
        border: ${PRESENCE_RING_WIDTH}px solid var(--presence-color);
        background-color: var(--presence-tint);
        background-size: cover;
        background-position: center;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .initials {
        font-size: calc(20px * var(--m3-font-scale, 1));
        font-weight: 700;
        /* Initials sit on --presence-tint, not on the card. */
        color: var(--presence-ink, var(--presence-color));
      }

      .status-dot {
        position: absolute;
        right: -2px;
        bottom: -2px;
        width: ${PRESENCE_DOT_SIZE}px;
        height: ${PRESENCE_DOT_SIZE}px;
        border-radius: 4px;
        background: var(--presence-color);
        border: 2px solid var(--card-background-color, #1c1c1e);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .status-dot ha-icon {
        --mdc-icon-size: 9px;
        color: var(--presence-dot-ink, white);
      }

      .person-name {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--m3p-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 100%;
      }

      .person-status {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.55, var(--m3-quiet-min, 0));
        color: var(--m3p-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 100%;
      }

      .person-since {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.45, var(--m3-quiet-min, 0));
        color: var(--m3p-text);
      }

      .person-pills {
        display: flex;
        flex-wrap: wrap;
        gap: ${PRESENCE_PILL_GAP}px;
      }

      .pill {
        flex: 1 1 ${PRESENCE_PILL_MIN_WIDTH}px;
        min-width: 0;
        height: ${PRESENCE_PILL_HEIGHT}px;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 0 16px 0 ${(PRESENCE_PILL_HEIGHT - PRESENCE_PILL_AVATAR) / 2}px;
        border-radius: ${PRESENCE_PILL_HEIGHT / 2}px;
        background: var(--presence-surface);
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1),
          border-radius ${unsafeCSS(BUTTON_SHAPE_MS)}ms ${unsafeCSS(STANDARD_EASING)};
      }

      .pill:active {
        transform: scale(0.96);
      }

      .no-animations .pill {
        transition: none;
      }

      .no-animations .pill:active {
        transform: none;
      }

      .pill:focus-visible {
        outline: 2px solid var(--presence-color);
        outline-offset: 2px;
      }

      .pill-avatar {
        flex-shrink: 0;
        width: ${PRESENCE_PILL_AVATAR}px;
        height: ${PRESENCE_PILL_AVATAR}px;
        border-radius: 50%;
        border: 2px solid var(--presence-color);
        box-sizing: border-box;
        background-color: var(--presence-tint);
        background-size: cover;
        background-position: center;
        display: flex;
        align-items: center;
        justify-content: center;
        transition:
          background-color 0.25s ease,
          border-radius ${unsafeCSS(BUTTON_SHAPE_MS)}ms ${unsafeCSS(STANDARD_EASING)};
      }

      .pill.home .pill-avatar {
        background-color: var(--presence-fill);
        border-color: var(--presence-fill);
      }

      .pill-initials {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--presence-ink, var(--presence-color));
      }

      .pill.home .pill-initials {
        color: var(--presence-fill-ink);
      }

      /* shape_by_state: the outline says who is home, as on the button card —
         a capsule and a round well while away, squarer at home. */
      .shaped .pill.home {
        border-radius: ${BUTTON_SHAPE_ON_RADIUS}px;
      }
      .shaped .pill.home .pill-avatar {
        border-radius: ${unsafeCSS(BUTTON_SHAPE_ON_ICON_RADIUS)};
      }
      .shaped .avatar {
        transition: border-radius ${unsafeCSS(BUTTON_SHAPE_MS)}ms ${unsafeCSS(STANDARD_EASING)};
      }
      .shaped .person:not(.home) .avatar {
        border-radius: 50%;
      }
      .no-animations .pill-avatar,
      .no-animations .shaped .avatar {
        transition: none;
      }

      .pill-text {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 2px;
        min-width: 0;
        line-height: 1.25;
      }

      .pill-name,
      .pill-status {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* Name and state as on the button card. */
      .pill-name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--m3p-text);
      }

      .pill-status {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-text);
        opacity: 0.7;
      }
      /* "Away · 14 h" in half a phone: a second line rather than half of it. */
      .pill .pill-status {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        white-space: normal;
        line-height: 1.15;
      }

      .map-wrap {
        height: 200px;
        border-radius: 16px;
        overflow: hidden;
      }

      /* Safari gained color-mix() in 16.2, and an iPod touch 7 or an iPad Air 2
         stops at iOS 15. A plain declaration before each mix cannot serve as the
         fallback: every one of them contains var(), which defers the check until
         after substitution, where failure yields unset rather than the previous
         declaration — the tint did not fade, the fill disappeared entirely. This
         block is the one those browsers alone can see; the tint is what it gives
         up. Backticks are not allowed in here: this is a css template literal. */
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .presence-chip.empty {
          background: var(--ha-card-background, var(--card-background-color));
        }
      }
      `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-presence-card": M3PresenceCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-presence-card",
  name: "M3 Presence Card",
  description: "Who is home: person and device_tracker entities with avatars and status rings.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
