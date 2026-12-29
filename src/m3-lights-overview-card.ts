import { filterAliases } from "./shared/config-migration";
import { TINT } from "./shared/tokens";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  M3LightsOverviewCardConfig,
  LightsOverviewPopupMode,
  HaActionConfig,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_LIGHTS_OVERVIEW_RADIUS,
  DEFAULT_LIGHTS_OVERVIEW_ICON,
  LIGHTS_OVERVIEW_GRID_GAP,
  LIGHTS_OVERVIEW_GRID_MIN_COL,
  LIGHTS_OVERVIEW_ENTITY_GRID_MIN_COL,
  LIGHTS_OVERVIEW_TILE_RADIUS,
  HEATING_TILE_MIN_HEIGHT,
  HEATING_TILE_SIZE,
  HEATING_TILE_RADIUS,
  HEATING_GRID_GAP,
  HEATING_WELL,
  HEATING_WELL_RADIUS,
  LIGHTS_OVERVIEW_COLOR_ON,
  LIGHTS_OVERVIEW_COLOR_OFF,
  resolveCornerRadius,
  SHAPE_OFF_TILE_RADIUS,
  BUTTON_SHAPE_MS,
  LIGHT_THROTTLE_MS,
  LIGHT_DRAG_SETTLE_MS,
  LIGHTS_SLIDER_HOLD_MS,
} from "./const";
import { lightColorHex } from "./shared/color-picker";
import { resolveThemeColor, buildCssVars, resolveCommonColors, tintInk, tintOn, foregroundOn } from "./shared/color-config";
import { tileSizeVars } from "./shared/tile-size";
import { glassCardStyles, glassCardClass } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { shouldAnimate, STANDARD_EASING } from "./shared/animation";
import { ScrollReveal, easeAndReveal } from "./shared/scroll-reveal";
import { standing } from "./shared/leaving";
import { homePath, readCollapsed, writeCollapsed, type CollapseTarget } from "./shared/collapse-state";
import { fadeInNewBlocks, foldArrowStyles, foldBlocks, renderFoldArrow } from "./shared/fold-arrow";
import { floorHeadingStyles, groupByFloor, renderFloorGroups } from "./shared/floor-groups";
import { areaOrder, discoverLightRooms, entityNameFrom, type DiscoveredLightRoom } from "./shared/ha-registry";
import {
  buildStatePredicate,
  hasStateFilter,
  mergeEntityFilters,
  type EntityFilterConfig,
} from "./shared/entity-filter";
import { guessRoomIcon } from "./shared/room-icons";
import { TapHoldGesture } from "./shared/gestures";
import { DragThrottle } from "./shared/drag-throttle";
import { capturePointer, INTENT_SLOP_PX } from "./shared/slider-intent";
import { stopSwipe, SWIPE_PLUGIN_SKIP } from "./shared/swipe";
import { runHaAction, navigateTo } from "./shared/actions";
import {
  syncPopupCardElement,
  syncDialogOpenState,
  renderPopupDialog,
  popupCardStyles,
  shouldCloseOnBackdropClick,
  type PopupCardHandle,
} from "./shared/popup-card";
import { DetailCardController } from "./shared/detail-card";
import type { CardTemplateTokens } from "./shared/card-template";
import { discoveryChangeMatters } from "./shared/should-update";
import { localize, localizeCount, type TranslationKey } from "./localize";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { opensInSheet, unfoldInSheet } from "./shared/expand-sheet";

console.info(
  `%c M3-LIGHTS-OVERVIEW-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #f0c46e; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #f0c46e; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

type ActionKind = "tap" | "hold" | "double_tap";

/**
 * A slider tile's level under the finger: from the left edge sideways, from
 * the bottom edge upright — the tile is the track, as on a plain slider.
 */
function sliderPct(box: { left: number; top: number; width: number; height: number }, x: number, y: number, vertical: boolean): number {
  const frac = vertical ? (box.top + box.height - y) / Math.max(1, box.height) : (x - box.left) / Math.max(1, box.width);
  return Math.min(100, Math.max(0, Math.round(frac * 100)));
}

interface LightsOverviewTile {
  key: string;
  name: string;
  icon: string;
  entities: string[];
  switchable: string[];
  onCount: number;
  total: number;
  unavailable: boolean;
  areaId?: string;
  areaName?: string;
  /** Room name shown under an individual light, in the "entities" view. */
  secondary?: string;
  /** A single light that dims, in the "entities" view: its brightness in percent (0 while off). */
  brightness?: number;
  /** `use_light_color`: the color the lamp shines in, while it is on and says so. */
  lightColor?: string;
}

/** Whether a light can be dimmed, read off its colour modes (or a brightness it reports). */
function isDimmable(st: { attributes: Record<string, unknown> }): boolean {
  const modes = st.attributes.supported_color_modes as string[] | undefined;
  if (Array.isArray(modes)) return modes.some((m) => m !== "onoff");
  return typeof st.attributes.brightness === "number";
}

// The 8-key subset every EntityFilterConfig consumer wants, pulled off the
// card config once — kept separate from the full config so the discovery
// dedup key (below) doesn't change on every unrelated edit (a color tweak,
// an action change), which would trigger a needless re-discovery.
function configFilter(config: M3LightsOverviewCardConfig): EntityFilterConfig {
  return {
    include_area: config.include_area,
    exclude_area: config.exclude_area,
    include_floor: config.include_floor,
    exclude_floor: config.exclude_floor,
    include_entities: config.include_entities,
    exclude_entities: config.exclude_entities,
    include_labels: config.include_labels,
    exclude_labels: config.exclude_labels,
    include_state: config.include_state,
    exclude_state: config.exclude_state,
  };
}

@customElement("m3-lights-overview-card")
export class M3LightsOverviewCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3LightsOverviewCardConfig;
  @state() private _discovered: DiscoveredLightRoom[] = [];
  @state() private _popupTile?: LightsOverviewTile;
  @state() private _pressedKey?: string;
  @state() private _detailCardEl?: HTMLElement & PopupCardHandle;

  private _discoverInFlight = false;
  private _lastDiscoverKey?: string;
  private _gestures = new TapHoldGesture();
  /** A brightness drag on a tile, and the value shown until the light reports it (#88). */
  @state() private _drag?: { key: string; pct: number };
  private _press?: {
    key: string;
    x: number;
    y: number;
    /** The tile's box, for the brightness under the finger. */
    left: number;
    top: number;
    /** Pressed on the tile's head (the icon; sideways also the name), which toggles instead of setting a level. */
    onHead: boolean;
    width: number;
    height: number;
    dragging: boolean;
    id: number;
    /** Vertical, by touch: held long enough that up/down now dims instead of scrolling. */
    armed?: boolean;
    timer?: number;
    mouse: boolean;
    /** The light, and whether to send while dragging — for the touch path below. */
    entity: string;
    live: boolean;
  };
  /** Vertical slider tiles: once a held tile is armed, the page must not scroll under the finger. */
  //
  // The drag itself is read from the touch events here, not only from the
  // pointer events: on a phone the browser holds pointer moves back while it
  // decides whether the finger is scrolling, and after a hold they came too
  // late or not at all — the tile then saw a hold with no drag and opened
  // the details. Touch moves reach this listener either way.
  private readonly _sliderTouchMove = {
    handleEvent: (e: TouchEvent): void => {
      stopSwipe(e);
      const p = this._press;
      if (!p || !(p.armed || p.dragging)) return;
      e.preventDefault();
      if (this._config?.slider_direction !== "vertical") return;
      const y = e.touches[0]?.clientY;
      if (y === undefined) return;
      if (!p.dragging) {
        if (Math.abs(y - p.y) < INTENT_SLOP_PX) return;
        p.dragging = true;
        this._gestures.cancel();
        this._pressedKey = undefined;
      }
      const pct = sliderPct(p, p.x, y, true);
      this._drag = { key: p.key, pct };
      if (p.live) this._briThrottle.call({ entity: p.entity, pct });
    },
    passive: false,
  };

  /** Vertical, by touch: a drag that ends with the finger, whatever the pointer events did. */
  private readonly _sliderTouchEnd = (e: TouchEvent): void => {
    stopSwipe(e);
    const p = this._press;
    if (!p?.dragging || this._config?.slider_direction !== "vertical" || p.mouse) return;
    this._press = undefined;
    if (this._drag) this._briThrottle.flush({ entity: p.entity, pct: this._drag.pct });
    if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
    this._dragSettle = window.setTimeout(() => {
      this._drag = undefined;
      this._dragSettle = undefined;
    }, LIGHT_DRAG_SETTLE_MS * 4);
  };
  private _dragSettle?: number;
  /** Slider tiles: where the last tap landed, read by onTap once the gesture is sure it was one. */
  private _tapAt?: { key: string; pct: number };

  /** A tap on a slider tile: the level under the finger, shown at once. */
  private _setBrightnessAt(tile: LightsOverviewTile, pct: number): void {
    this._drag = { key: tile.key, pct };
    this._briThrottle.flush({ entity: tile.entities[0], pct });
    if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
    this._dragSettle = window.setTimeout(() => {
      this._drag = undefined;
      this._dragSettle = undefined;
    }, LIGHT_DRAG_SETTLE_MS * 4);
  }
  private readonly _briThrottle = new DragThrottle<{ entity: string; pct: number }>(
    ({ entity, pct }) => this._setBrightness(entity, pct),
    LIGHT_THROTTLE_MS,
  );
  private _popupOpenedAt = 0;
  private _popupCardEl?: HTMLElement & PopupCardHandle;
  private _popupCardKey?: string;
  private _detailCard = new DetailCardController();

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-lights-overview-card-editor"));
    return document.createElement("m3-lights-overview-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3LightsOverviewCardConfig {
    return {
      type: "custom:m3-lights-overview-card",
      auto_discover: true,
      glass_background: true,
    };
  }

  public setConfig(config: M3LightsOverviewCardConfig): void {
    config = filterAliases(config, "include_labels");
    this._config = {
      glass_background: true,
      animation: "auto",
      auto_discover: config.rooms?.length ? false : true,
      sort: "name",
      show_count: true,
      ...config,
    };
    this._lastDiscoverKey = undefined;
    this._folded = this._foldable ? readCollapsed(this.hass, this._foldTarget) : false;
  }

  // ---- folding ----------------------------------------------------------------

  /** Folded, the card is its header with the summary; the tiles fold away. */
  @state() private _folded = false;

  private _reveal = new ScrollReveal(this);

  /** Only with a header — the arrow lives there. */
  private get _foldable(): boolean {
    return !!this._config?.collapsible && this._config.show_header !== false;
  }

  private get _foldTarget(): CollapseTarget {
    const cfg = this._config;
    return {
      entity: cfg?.collapse_state_entity,
      storageKey: `m3-lights-overview-folded:${homePath(this)}:${cfg?.name ?? ""}:${cfg?.view ?? "rooms"}`,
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
    return 3;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: "full", rows: "auto", min_rows: 3 };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._gestures.cancel();
    this._briThrottle.clear();
    if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
    this._dragSettle = undefined;
    this._drag = undefined;
    this._closePopup();
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  /**
   * The toggle set's filter: the card's own display filter with the
   * `toggle_filter` override layered on, unless inheriting is switched off.
   * `exclude_toggle_entities` is a shorthand folded in here so both
   * spellings behave identically.
   */
  private _toggleFilter(): EntityFilterConfig {
    const cfg = this._config;
    if (!cfg) return {};
    const override: EntityFilterConfig = { ...(cfg.toggle_filter ?? {}) };
    if (cfg.exclude_toggle_entities?.length) {
      override.exclude_entities = [
        ...new Set([...(override.exclude_entities ?? []), ...cfg.exclude_toggle_entities]),
      ];
    }
    return mergeEntityFilters(configFilter(cfg), override, cfg.toggle_inherit_filters ?? true);
  }

  private _maybeDiscover(): void {
    const cfg = this._config;
    // An explicit `include_entities` list is a selection of its own, so it
    // still resolves when `auto_discover` is off — otherwise picking lights
    // by hand in the editor and switching discovery off showed an empty
    // card (#190). The filter narrows discovery to just those entities.
    const explicit = (cfg?.include_entities?.length ?? 0) > 0;
    if (
      !this.hass ||
      !cfg ||
      cfg.rooms?.length ||
      (!(cfg.auto_discover ?? true) && !explicit) ||
      this._discoverInFlight
    ) {
      return;
    }
    const filter = configFilter(cfg);
    const toggleFilter = this._toggleFilter();
    const key = JSON.stringify({
      filter,
      toggleFilter,
      groupHandling: cfg.group_handling ?? "all",
      toggleGroupHandling: cfg.toggle_group_handling ?? cfg.group_handling ?? "all",
    });
    if (key === this._lastDiscoverKey) return;
    this._lastDiscoverKey = key;
    this._discoverInFlight = true;
    discoverLightRooms(this.hass, {
      domains: cfg.include_domains,
      filter,
      toggleFilter,
      groupHandling: cfg.group_handling,
      toggleGroupHandling: cfg.toggle_group_handling,
    })
      .then((rooms) => {
        this._discovered = rooms;
      })
      .catch((e) => console.error("m3-lights-overview-card: auto-discovery failed", e))
      .finally(() => {
        this._discoverInFlight = false;
      });
  }

  private _buildTiles(): LightsOverviewTile[] {
    if (!this.hass || !this._config) return [];
    const cfg = this._config;
    const hass = this.hass;
    const view = cfg.view ?? "rooms";
    const filter = configFilter(cfg);
    const toggleFilter = this._toggleFilter();
    // State changes far more often than area/label assignment, so unlike the
    // area filter this is re-evaluated live here rather than baked into
    // discovery — see discoverLightRooms' doc comment.
    const showState = buildStatePredicate(hass, filter);
    const toggleState = buildStatePredicate(hass, toggleFilter);
    const excludeToggleGlobal = new Set(cfg.exclude_toggle_entities ?? []);

    const rooms = cfg.rooms?.length
      ? cfg.rooms.map((r, i) => {
          const exclude = new Set([...(r.exclude_toggle_entities ?? []), ...excludeToggleGlobal]);
          const toggleSource = r.toggle_entities ?? r.entities ?? [];
          return {
            key: `manual:${i}`,
            name: r.name,
            icon: r.icon,
            entities: (r.entities ?? []).filter(showState),
            toggleEntities: toggleSource.filter((id) => !exclude.has(id)).filter(toggleState),
            areaId: undefined as string | undefined,
          };
        })
      : this._discovered.map((r) => ({
          key: r.areaId ? `area:${r.areaId}` : `solo:${r.entities[0]}`,
          name: r.name,
          icon: r.icon,
          entities: r.entities.filter(showState),
          toggleEntities: r.toggleEntities.filter(toggleState),
          areaId: r.areaId,
        }));

    if (view === "entities") {
      const showArea = cfg.show_area !== false;
      return rooms.flatMap((room) => {
        const switchableSet = new Set(room.toggleEntities);
        return room.entities
          .filter((id) => !!hass.states[id])
          .map((id): LightsOverviewTile => {
            const st = hass.states[id];
            const on = st.state === "on";
            return {
              key: `entity:${id}`,
              name: entityNameFrom(hass, id, cfg.name_source ?? (cfg.hide_device_name ? "entity" : "full")),
              icon: (st.attributes.icon as string | undefined) ?? (on ? "mdi:lightbulb" : "mdi:lightbulb-outline"),
              entities: [id],
              switchable: switchableSet.has(id) ? [id] : [],
              onCount: on ? 1 : 0,
              total: 1,
              unavailable: st.state === "unavailable" || st.state === "unknown",
              secondary: showArea ? room.name : undefined,
              areaName: room.name,
              areaId: room.areaId,
              lightColor: cfg.use_light_color === true && on ? lightColorHex(st.attributes) : undefined,
              brightness:
                cfg.brightness_slider && id.startsWith("light.") && switchableSet.has(id) && isDimmable(st)
                  ? on
                    ? Math.max(1, Math.round(((st.attributes.brightness as number | undefined) ?? 255) / 2.55))
                    : 0
                  : undefined,
            };
          });
      });
    }

    // A room the display filter narrowed down to zero entities should
    // disappear even with hide_empty_rooms off — otherwise filtering by
    // e.g. include_state: ["on"] leaves a trail of empty tiles once every
    // light in a room turns off.
    const forceHideEmpty = hasStateFilter(filter);
    return rooms
      .map((room): LightsOverviewTile => {
        const entities = room.entities.filter((id) => !!hass.states[id]);
        const onCount = entities.filter((id) => hass.states[id]?.state === "on").length;
        return {
          key: room.key,
          name: room.name,
          icon: room.icon || guessRoomIcon(room.name),
          entities,
          switchable: room.toggleEntities.filter((id) => !!hass.states[id]),
          onCount,
          total: entities.length,
          unavailable: entities.length === 0,
          areaName: room.name,
          areaId: room.areaId,
        };
      })
      .filter((tile) => !((cfg.hide_empty_rooms || forceHideEmpty) && tile.total === 0));
  }

  private _sortTiles(tiles: LightsOverviewTile[]): LightsOverviewTile[] {
    const sort = this._config?.sort ?? "name";
    if (sort === "on_first") {
      return [...tiles].sort(
        (a, b) => +(b.onCount > 0) - +(a.onCount > 0) || a.name.localeCompare(b.name, this._language),
      );
    }
    if (sort === "area" && this.hass) {
      // Floors and areas in Home Assistant's own order, as in the climate overview (#141).
      const byArea = areaOrder(this.hass);
      return [...tiles].sort(
        (a, b) =>
          byArea(a.areaId, b.areaId) ||
          (a.areaName ?? "").localeCompare(b.areaName ?? "", this._language) ||
          a.name.localeCompare(b.name, this._language),
      );
    }
    return [...tiles].sort((a, b) => a.name.localeCompare(b.name, this._language));
  }

  // Any light on means the room reads as on, so a tap turns everything off —
  // a plain toggle would flip each lamp individually and leave a chequerboard.
  //
  // `homeassistant` rather than `light`, because a room's lighting is not
  // always in the light domain: a lamp on a smart plug is a `switch`, and a
  // manual room takes whatever entity ids it is given. `light.turn_on` simply
  // fails on those. The generic service covers every switchable domain, and
  // for a real light it does exactly what `light.turn_on` did.
  private _toggleRoom(tile: LightsOverviewTile): void {
    if (!this.hass || tile.switchable.length === 0) return;
    const anyOn = tile.switchable.some((id) => this.hass!.states[id]?.state === "on");
    this.hass.callService("homeassistant", anyOn ? "turn_off" : "turn_on", {}, { entity_id: tile.switchable });
  }

  private _defaultAction(kind: ActionKind): HaActionConfig {
    if (kind === "tap") return { action: "toggle" };
    if (kind === "hold") return { action: (this._config?.view ?? "rooms") === "entities" ? "more-info" : "popup" };
    return { action: "none" };
  }

  private _resolveAction(kind: ActionKind): HaActionConfig {
    const cfg = this._config;
    const configured =
      kind === "tap" ? cfg?.tap_action : kind === "hold" ? cfg?.hold_action : cfg?.double_tap_action;
    return configured ?? this._defaultAction(kind);
  }

  private _runAction(tile: LightsOverviewTile, kind: ActionKind): void {
    if (!this.hass) return;
    runHaAction(this.hass, this._resolveAction(kind), {
      source: this,
      entityId: tile.entities[0],
      toggle: () => this._toggleRoom(tile),
      openPopup: () => this._openPopup(tile),
      fireMoreInfo: (entityId) => openEntityDetail(this, entityId),
      navigate: (path) => navigateTo(this, path),
    });
  }

  private _closePopup(): void {
    this._popupTile = undefined;
    this._popupCardEl = undefined;
    this._popupCardKey = undefined;
    this._detailCardEl = undefined;
    this._detailCard.reset();
  }

  private _popupMode(): LightsOverviewPopupMode {
    return this._config?.popup?.mode ?? "default-grid";
  }

  private _openPopup(tile: LightsOverviewTile): void {
    // "default-detail" isn't a card popup at all — it's HA's own more-info
    // dialog for the tile's first entity, so the internal <dialog> never opens.
    if (this._popupMode() === "default-detail") {
      openEntityDetail(this, tile.entities[0]);
      return;
    }
    this._popupOpenedAt = Date.now();
    this._popupTile = tile;
  }

  /** Context handed to a configured `popup.card` skeleton's `[[token]]`
   * placeholders — see shared/card-template.ts. */
  private _tileTokens(tile: LightsOverviewTile): CardTemplateTokens {
    return {
      area_id: tile.areaId,
      entity_id: tile.switchable[0] ?? tile.entities[0],
      name: tile.name,
    };
  }

  // Drives the async `popup.card` build/reuse cycle — called from updated()
  // since createCardElement() is async and render() must stay synchronous.
  private _maybeSyncDetailCard(): void {
    const tile = this._popupTile;
    const skeleton = this._popupMode() === "custom" ? this._config?.popup?.card : undefined;
    if (!tile || !this.hass || !skeleton) {
      this._detailCard.reset();
      return;
    }
    this._detailCard.sync({
      skeleton,
      tokens: this._tileTokens(tile),
      hass: this.hass,
      onChange: (el) => {
        this._detailCardEl = el;
      },
    });
  }

  /**
   * The popup is this same card again, scoped to what was pressed. A
   * discovered tile scopes by area; a manually configured room has no area,
   * so it scopes by its explicit entity list instead — same filter
   * vocabulary either way.
   */
  private _popupConfig(tile: LightsOverviewTile): M3LightsOverviewCardConfig | undefined {
    const cfg = this._config;
    if (!cfg) return undefined;
    const popup = cfg.popup ?? {};
    const merged = mergeEntityFilters(configFilter(cfg), popup, popup.inherit_filters ?? true);
    // A tile from an area re-runs discovery scoped to that area, which also
    // picks up anything added to the room since. A tile from a manual `rooms`
    // entry cannot: discovery drops entities that have no area, and a manual
    // room is exactly where those live — the popup came up empty. It already
    // knows its own entities, so it hands them over as a room of one instead
    // of asking the registry a question it cannot answer.
    const scoped: Partial<M3LightsOverviewCardConfig> = tile.areaId
      ? { include_area: [tile.areaId], rooms: undefined, auto_discover: true }
      : {
          rooms: [
            { name: tile.name, entities: tile.entities, toggle_entities: tile.switchable },
          ],
          auto_discover: false,
        };
    return {
      ...cfg,
      ...merged,
      ...scoped,
      view: popup.view ?? "entities",
      sort: popup.sort ?? "name",
      group_handling: popup.group_handling ?? cfg.group_handling,
      toggle_group_handling: popup.toggle_group_handling ?? cfg.toggle_group_handling,
      show_area: popup.show_area ?? false,
      // The popup's header carries the room name, so it stays unless the
      // popup config says otherwise — inheriting a hidden header would leave
      // the dialog with nothing identifying it.
      show_header: popup.show_header ?? true,
      name: popup.title || tile.name,
      // A popup inside a popup would be a trap with no way out.
      tap_action: { action: "toggle" },
      hold_action: { action: "more-info" },
      double_tap_action: undefined,
      popup: undefined,
      // The room's popup is always open: folding belongs to the card on the dashboard.
      collapsible: false,
      glass_background: false,
      type: "custom:m3-lights-overview-card",
    };
  }

  private _syncScopedPopupCard(tile: LightsOverviewTile): HTMLElement | undefined {
    const { el, key } = syncPopupCardElement<M3LightsOverviewCardConfig>({
      tagName: "m3-lights-overview-card",
      config: this._popupConfig(tile),
      hass: this.hass,
      existingEl: this._popupCardEl,
      existingKey: this._popupCardKey,
    });
    this._popupCardEl = el;
    this._popupCardKey = key;
    return this._popupCardEl;
  }

  private _renderPopup() {
    const tile = this._popupTile;
    if (!tile) {
      this._popupCardEl = undefined;
      this._popupCardKey = undefined;
      return nothing;
    }
    const content = this._popupMode() === "custom" ? this._detailCardEl : this._syncScopedPopupCard(tile);

    return renderPopupDialog({
      content,
      onClose: () => this._closePopup(),
      onBackdropClick: (e) => {
        if (shouldCloseOnBackdropClick(e, this._popupOpenedAt)) this._closePopup();
      },
      closeLabel: this._t("dialog_close"),
    });
  }

  private _watchedEntities(): (string | undefined)[] {
    const cfg = this._config;
    if (!cfg) return [];
    if (cfg.rooms?.length) {
      return [...cfg.rooms.flatMap((r) => [...(r.entities ?? []), ...(r.toggle_entities ?? r.entities ?? [])]), cfg.collapse_state_entity];
    }
    return [...this._discovered.flatMap((r) => [...r.entities, ...r.toggleEntities]), cfg.collapse_state_entity];
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return discoveryChangeMatters(changed, this.hass, this._watchedEntities());
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    // A fold held in a helper can change elsewhere, so it is re-read.
    if (this._foldable && this._config?.collapse_state_entity) {
      const wanted = readCollapsed(this.hass, this._foldTarget);
      if (wanted !== this._folded) this._folded = wanted;
    }
    this._maybeDiscover();
    if (this._popupCardEl && this.hass) this._popupCardEl.hass = this.hass;
    this._maybeSyncDetailCard();
    if (changed.has("_popupTile")) {
      const dialog = this.renderRoot?.querySelector("dialog") as HTMLDialogElement | null;
      syncDialogOpenState(dialog, !!this._popupTile);
    }
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;

    const view = this._config.view ?? "rooms";
    const tiles = this._sortTiles(this._buildTiles());
    const onRooms = tiles.filter((t) => t.onCount > 0).length;
    const onLights = tiles.reduce((sum, t) => sum + t.onCount, 0);

    const name = this._config.name || this._t("lights_overview_default_name");
    const icon = this._config.icon || (view === "entities" ? "mdi:lightbulb-multiple" : DEFAULT_LIGHTS_OVERVIEW_ICON);
    const emptyKey: TranslationKey = view === "entities" ? "lights_overview_empty_entities" : "lights_overview_empty";
    const subtitle =
      tiles.length === 0
        ? this._t(emptyKey)
        : view === "entities"
          ? this._t("lights_overview_subtitle_entities")
              .replace("{on}", String(onLights))
              .replace("{total}", String(tiles.length))
          : `${localizeCount("lights_overview_rooms", onRooms, this._language)} · ${localizeCount("lights_overview_lights", onLights, this._language)}`;

    const onColor = this._config.on_color ? resolveThemeColor(this._config.on_color) : LIGHTS_OVERVIEW_COLOR_ON;
    const offColor = this._config.off_color ? resolveThemeColor(this._config.off_color) : LIGHTS_OVERVIEW_COLOR_OFF;
    const accentColor = this._config.accent_color ? resolveThemeColor(this._config.accent_color) : onColor;

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(this._config);
    const radius = resolveCornerRadius(this._config.radius ?? DEFAULT_LIGHTS_OVERVIEW_RADIUS, this._config.corners);
    const animClass = shouldAnimate(this._config.animation) ? "" : "no-animations";

    const iconWellCss = tintOn(this, accentColor, this._config.accent_opacity, TINT.low);
    const cssVars = buildCssVars({
      "m3p-icon-color": foregroundOn(accentColor, iconWellCss, 3, this),
      "m3p-icon-bg": iconWellCss,
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
    });

    const foldable = this._foldable;
    const folded = foldable && this._folded;

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)} ${animClass}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${this._config.show_header === false
            ? nothing
            : renderCardHeader({
                icon,
                name,
                subtitle,
                right: foldable
                  ? renderFoldArrow({ folded, host: this, label: name, onToggle: this._toggleFold })
                  : undefined,
              })}

          ${folded
            ? nothing
            : tiles.length === 0
            ? html`<div class="empty-state">${this._t(emptyKey)}</div>`
            : html`
                <div
                  class="room-grid ${view === "entities" ? "entity-grid" : ""} ${this._config.columns
                    ? "fixed-columns"
                    : this._config.brightness_slider && this._config.slider_direction === "vertical"
                      ? "square-grid"
                      : ""}"
                  style=${buildCssVars({
                    "m3lo-columns": this._config.columns ? String(Math.max(1, Math.min(6, Math.round(this._config.columns)))) : undefined,
                    ...tileSizeVars("m3lo", this._config.tile_size, this._config.tile_height),
                  })}
                >
                  ${this._config.group_by_floor && this.hass
                    ? renderFloorGroups(
                        groupByFloor(this.hass, tiles, (t) => t.areaId),
                        (t) => this._renderTile(t, onColor, offColor),
                        this._t("floor_none"),
                      )
                    : tiles.map((t) => this._renderTile(t, onColor, offColor))}
                </div>
              `}
        </div>
        ${this._renderPopup()}
      </ha-card>
    `;
  }

  private _setBrightness(entity: string, pct: number): void {
    if (!this.hass) return;
    if (pct <= 0) void this.hass.callService("light", "turn_off", { entity_id: entity });
    else void this.hass.callService("light", "turn_on", { entity_id: entity, brightness_pct: pct });
  }

  /**
   * `brightness_slider`: the tile is its own slider, as in Google Home (#88).
   * The tile is the track: a tap sets the level under the finger and a drag
   * follows it. A tap on the head toggles — icon and name sideways, only the
   * icon upright, where the head sits at the top of the track — and a hold
   * still opens the details.
   *
   * Horizontal (the default): a sideways drag dims; the drag only takes over once the finger has clearly moved
   * sideways, and a vertical move stays a scroll.
   *
   * Vertical: up and down is also how a page scrolls, so — as on the heating
   * card — a finger has to rest on the tile for a moment (a tick of haptics)
   * before up/down dims; a quick swipe still scrolls. A mouse drags at once.
   */
  private _sliderListeners(tile: LightsOverviewTile, base: ReturnType<TapHoldGesture["listeners"]>) {
    const entity = tile.entities[0];
    const live = this._config?.update_on_release !== true;
    const vertical = this._config?.slider_direction === "vertical";
    type Press = NonNullable<M3LightsOverviewCard["_press"]>;
    const pctAt = (e: PointerEvent, p: Press): number => sliderPct(p, e.clientX, e.clientY, vertical);
    const settle = (): void => {
      if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
      this._dragSettle = window.setTimeout(() => {
        this._drag = undefined;
        this._dragSettle = undefined;
      }, LIGHT_DRAG_SETTLE_MS * 4);
    };
    const drop = (): void => {
      if (this._press?.timer !== undefined) window.clearTimeout(this._press.timer);
      this._press = undefined;
    };
    const startDrag = (e: PointerEvent, p: Press): void => {
      p.dragging = true;
      if (p.timer !== undefined) window.clearTimeout(p.timer);
      p.timer = undefined;
      this._gestures.cancel();
      this._pressedKey = undefined;
      capturePointer(e.currentTarget as Element, e);
    };
    return {
      "@pointerdown": (e: PointerEvent) => {
        drop();
        const el = e.currentTarget as HTMLElement;
        const box = el.getBoundingClientRect();
        const mouse = e.pointerType === "mouse";
        const press: Press = {
          key: tile.key,
          x: e.clientX,
          y: e.clientY,
          left: box.left,
          top: box.top,
          onHead: e.composedPath().some((n) => n instanceof Element && n.classList.contains("slider-head")),
          width: box.width,
          height: box.height,
          dragging: false,
          id: e.pointerId,
          mouse,
          entity,
          live,
        };
        this._press = press;
        if (vertical && !mouse) {
          press.timer = window.setTimeout(() => {
            if (this._press !== press) return;
            press.armed = true;
            press.timer = undefined;
            // Armed, the long press is the slider's now: on a phone the first
            // moves arrive late (the browser holds them back until it knows
            // the finger is going somewhere), and the details would open under
            // a drag that had already begun. Let go without moving and the
            // details still open — see pointerup.
            this._gestures.cancel();
            this._pressedKey = undefined;
            this.dispatchEvent(new CustomEvent("haptic", { detail: "selection", bubbles: true, composed: true }));
          }, LIGHTS_SLIDER_HOLD_MS);
        }
        base["@pointerdown"](e);
      },
      "@pointermove": (e: PointerEvent) => {
        const p = this._press;
        if (!p || p.key !== tile.key || p.id !== e.pointerId) return base["@pointermove"](e);
        if (!p.dragging) {
          const dx = Math.abs(e.clientX - p.x);
          const dy = Math.abs(e.clientY - p.y);
          if (Math.max(dx, dy) < INTENT_SLOP_PX) return base["@pointermove"](e);
          const along = vertical ? dy > dx : dx > dy;
          // Vertical by touch: a move before the hold was a scroll.
          if (!along || (vertical && !p.mouse && !p.armed)) {
            drop();
            return base["@pointermove"](e);
          }
          startDrag(e, p);
        }
        const pct = pctAt(e, p);
        this._drag = { key: tile.key, pct };
        if (live) this._briThrottle.call({ entity, pct });
      },
      "@pointerup": (e: PointerEvent) => {
        const p = this._press;
        // The touch path has already finished this drag.
        if (!p && vertical && this._drag?.key === tile.key) return;
        drop();
        if (p?.armed && !p.dragging) {
          if (this._resolveAction("hold").action !== "none") this._runAction(tile, "hold");
          return;
        }
        if (!p?.dragging) {
          // A tap below the head sets the level under the finger (see onTap).
          this._tapAt = p && !p.onHead ? { key: tile.key, pct: pctAt(e, p) } : undefined;
          return base["@pointerup"](e);
        }
        const pct = pctAt(e, p);
        this._drag = { key: tile.key, pct };
        this._briThrottle.flush({ entity, pct });
        settle();
      },
      "@pointercancel": (e: PointerEvent) => {
        const p = this._press;
        // Vertical by touch, held: the touch events carry the drag on to its end.
        if (vertical && p && !p.mouse && (p.armed || p.dragging)) return;
        drop();
        if (!p?.dragging) return base["@pointercancel"](e);
        if (this._drag) this._briThrottle.flush({ entity, pct: this._drag.pct });
        settle();
      },
      "@contextmenu": base["@contextmenu"],
      "@keydown": (e: KeyboardEvent) => {
        const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
        if (!dir) return base["@keydown"](e);
        e.preventDefault();
        const current = this._drag?.key === tile.key ? this._drag.pct : (tile.brightness ?? 0);
        const pct = Math.min(100, Math.max(0, current + dir * (e.shiftKey ? 1 : 10)));
        this._drag = { key: tile.key, pct };
        this._briThrottle.call({ entity, pct });
        settle();
      },
    };
  }

  private _renderTile(tile: LightsOverviewTile, onColor: string, offColor: string) {
    const hasDoubleTap = (this._config?.double_tap_action?.action ?? "none") !== "none";
    const holdAction = this._resolveAction("hold");
    const tapHold = this._gestures.listeners({
      onTap: () => {
        const at = this._tapAt;
        this._tapAt = undefined;
        if (at?.key === tile.key && tile.brightness !== undefined) this._setBrightnessAt(tile, at.pct);
        else {
          // A toggle: the level a tap or drag just set must not hold the tile.
          if (this._drag?.key === tile.key) {
            if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
            this._drag = undefined;
            this._dragSettle = undefined;
          }
          this._runAction(tile, "tap");
        }
      },
      onHold: holdAction.action === "none" ? undefined : () => this._runAction(tile, "hold"),
      onDoubleTap: hasDoubleTap ? () => this._runAction(tile, "double_tap") : undefined,
      onPressChange: (pressed) => {
        this._pressedKey = pressed ? tile.key : undefined;
      },
    });
    const slider = tile.brightness !== undefined;
    const vertical = slider && this._config?.slider_direction === "vertical";
    const listeners = slider ? this._sliderListeners(tile, tapHold) : tapHold;
    const pct = slider ? (this._drag?.key === tile.key ? this._drag.pct : tile.brightness!) : undefined;
    const on = slider ? pct! > 0 : tile.onCount > 0;
    const color = on ? (tile.lightColor ?? onColor) : offColor;
    const stateLabel = slider && on ? `${pct} %` : on ? this._t("lights_overview_on") : this._t("lights_overview_off");
    const ariaLabel = `${tile.name}: ${stateLabel}`;

    return html`
      <div
        class="room-tile ${tile.unavailable ? "unavailable" : ""} ${tile.switchable.length === 0
          ? "not-switchable"
          : ""} ${on ? "is-on" : ""} ${this._pressedKey === tile.key ? "pressed" : ""} ${this._config?.shape_by_state === true
          ? "shaped"
          : ""} ${slider ? `slider-tile ${SWIPE_PLUGIN_SKIP}` : ""} ${slider && this._config?.slider_direction === "vertical" ? "vertical" : ""}"
        style=${`--tile-color: ${color}; --tile-ink: ${tintInk(this, color, this._config?.tile_tint_opacity, on && !slider ? TINT.container : TINT.subtle, 3)}; background: ${tintOn(this, color, this._config?.tile_tint_opacity, on && !slider ? TINT.container : TINT.subtle)};${
          slider ? ` --fill: ${tintOn(this, color, undefined, 34)};` : ""
        }`}
        role="button"
        tabindex="0"
        aria-label=${ariaLabel}
        title=${ariaLabel}
        @pointerdown=${listeners["@pointerdown"]}
        @pointermove=${listeners["@pointermove"]}
        @pointerup=${listeners["@pointerup"]}
        @pointercancel=${listeners["@pointercancel"]}
        @contextmenu=${listeners["@contextmenu"]}
        @keydown=${listeners["@keydown"]}
        @touchstart=${slider ? stopSwipe : nothing}
        @touchmove=${slider ? this._sliderTouchMove : nothing}
        @touchend=${slider ? this._sliderTouchEnd : nothing}
        @mousedown=${slider ? stopSwipe : nothing}
        @mousemove=${slider ? stopSwipe : nothing}
        @mouseup=${slider ? stopSwipe : nothing}
      >
        ${slider
          ? html`<div
              class="fill ${this._press?.dragging ? "dragging" : ""}"
              style=${this._config?.slider_direction === "vertical" ? `height: ${pct}%;` : `width: ${pct}%;`}
            ></div>`
          : nothing}
        ${vertical ? this._renderVerticalBody(tile, on, pct!) : this._renderTileBody(tile, on, slider, stateLabel)}
      </div>
    `;
  }

  /**
   * A vertical slider tile is drawn as the heating card's tile: the icon in a
   * well beside the name at the top, the brightness large at the bottom with
   * the room under it — the two cards side by side read as one family.
   */
  private _renderVerticalBody(tile: LightsOverviewTile, on: boolean, pct: number) {
    const shaped = this._config?.shape_by_state !== false;
    const secondary =
      tile.secondary ??
      (this._config?.show_count !== false && tile.total > 1
        ? this._t("lights_overview_count").replace("{on}", String(tile.onCount)).replace("{total}", String(tile.total))
        : undefined);
    return html`
      <div class="v-top">
        <span class="v-well slider-head ${shaped ? (on ? "shape-on" : "shape-off") : ""}"><ha-icon icon=${tile.icon}></ha-icon></span>
        <span class="v-name">${tile.name}</span>
      </div>
      <div class="v-bottom">
        ${on
          ? html`<span class="v-big">${pct}<span class="v-unit">%</span></span>`
          : html`<span class="v-big off">${this._t("lights_overview_off")}</span>`}
        ${secondary ? html`<span class="v-status">${secondary}</span>` : nothing}
      </div>
    `;
  }

  private _renderTileBody(tile: LightsOverviewTile, on: boolean, slider: boolean, stateLabel: string) {
    return html`
        <div class="tile-header ${slider ? "slider-head" : ""}">
          <ha-icon icon=${tile.icon}></ha-icon>
          <span class="tile-name">${tile.name}</span>
        </div>
        <div class="tile-state">
          ${slider
            ? nothing
            : html`<ha-icon class="bulb" icon=${on ? "mdi:lightbulb-on" : "mdi:lightbulb-outline"}></ha-icon>`}
          <span class="state-text">${stateLabel}</span>
        </div>
        ${tile.secondary
          ? html`<div class="tile-count">${tile.secondary}</div>`
          : this._config?.show_count !== false && tile.total > 1
            ? html`
                <div class="tile-count">
                  ${this._t("lights_overview_count")
                    .replace("{on}", String(tile.onCount))
                    .replace("{total}", String(tile.total))}
                </div>
              `
            : nothing}
    `;
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    floorHeadingStyles,
    popupCardStyles,
    css`
      .room-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(${LIGHTS_OVERVIEW_GRID_MIN_COL}px, 1fr));
        gap: ${LIGHTS_OVERVIEW_GRID_GAP}px;
      }

      .entity-grid {
        grid-template-columns: repeat(auto-fit, minmax(${LIGHTS_OVERVIEW_ENTITY_GRID_MIN_COL}px, 1fr));
      }

      /* columns: a fixed number of tiles per row, so one light is not a
         full-width bar — a vertical slider wants to be narrow. */
      /* Vertical sliders without columns: as many square tiles as fit
         tile_size, as on the heating card — auto-fill, so a lone light keeps
         its size instead of growing into a full-width square. */
      .room-grid.square-grid {
        grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--m3lo-size, ${HEATING_TILE_SIZE}px)), 1fr));
        gap: ${HEATING_GRID_GAP}px;
      }

      .room-grid.fixed-columns {
        grid-template-columns: repeat(var(--m3lo-columns), minmax(0, 1fr));
      }

      /* brightness_slider: the tile fills from the left to the brightness. */
      .room-tile.slider-tile {
        position: relative;
        overflow: hidden;
        isolation: isolate;
        touch-action: pan-y;
      }
      .slider-tile .fill {
        position: absolute;
        inset: 0 auto 0 0;
        z-index: -1;
        background: var(--fill);
        transition: width 200ms ease-out;
      }
      .slider-tile .fill.dragging {
        transition: none;
      }
      /* slider_direction: vertical — the fill rises from the bottom, on a
         square tile as the heating card's, tall enough for a finger to
         travel. */
      .room-tile.slider-tile.vertical {
        aspect-ratio: var(--m3lo-ratio, 1);
        height: var(--m3lo-height, auto);
        min-height: ${HEATING_TILE_MIN_HEIGHT}px;
        border-radius: ${HEATING_TILE_RADIUS}px;
        padding: 12px 14px 14px;
        justify-content: space-between;
        gap: 0;
      }
      .v-top {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .v-well {
        flex: none;
        width: ${HEATING_WELL}px;
        height: ${HEATING_WELL}px;
        border-radius: ${HEATING_WELL_RADIUS}px;
        display: grid;
        place-items: center;
        background: color-mix(in srgb, var(--tile-color) 22%, transparent);
        color: var(--tile-color);
        --mdc-icon-size: 18px;
        transition: border-radius 0.3s ${unsafeCSS(STANDARD_EASING)}, background 0.6s ease;
      }
      .v-well.shape-off {
        border-radius: 50%;
        background: color-mix(in srgb, var(--m3p-secondary-text, var(--secondary-text-color)) 12%, transparent);
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }
      .v-well ha-icon {
        display: flex;
        width: 18px;
        height: 18px;
      }
      .v-name {
        min-width: 0;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--m3p-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .v-bottom {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .v-big {
        font-size: calc(45px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        color: var(--m3p-text);
        letter-spacing: -0.02em;
      }
      .v-big.off {
        opacity: 0.55;
      }
      .v-unit {
        font-size: calc(22px * var(--m3-font-scale, 1));
        font-weight: 600;
        vertical-align: super;
        margin-left: 2px;
      }
      .v-status {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: 1.3;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .slider-tile.vertical .fill {
        inset: auto 0 0 0;
        transition: height 200ms ease-out;
      }
      .slider-tile.vertical .fill.dragging {
        transition: none;
      }

      .room-tile {
        padding: 11px 9px;
        border-radius: ${LIGHTS_OVERVIEW_TILE_RADIUS}px;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 4px;
        box-sizing: border-box;
        /* iOS would otherwise answer a long press with the text-selection
           magnifier and its own share/copy callout. */
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        -webkit-tap-highlight-color: transparent;
        transition: transform 120ms ease-out;
      }

      /* Without this the hold is invisible until the popup appears, which
         reads as an unresponsive tile. */
      .room-tile.pressed {
        transform: scale(0.96);
      }

      /* shape_by_state: a tile whose lights are all off rounds out. */
      .room-tile.shaped {
        transition:
          transform 120ms ease-out,
          border-radius ${unsafeCSS(BUTTON_SHAPE_MS)}ms ${unsafeCSS(STANDARD_EASING)};
      }
      .room-tile.shaped:not(.is-on) {
        border-radius: ${SHAPE_OFF_TILE_RADIUS}px;
      }

      .no-animations .room-tile {
        transition: none;
      }

      .room-tile:focus-visible {
        outline: 2px solid var(--tile-color);
        outline-offset: 2px;
      }

      .room-tile.unavailable {
        opacity: 0.4;
        cursor: default;
      }

      /* Nothing left to switch after the toggle filter — still readable,
         but it must not look like a button. */
      .room-tile.not-switchable {
        cursor: default;
      }

      .tile-header {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }

      .tile-header ha-icon {
        --mdc-icon-size: 13px;
        /* Ink measured against the tile: in a light theme the lit tile is a
           strong amber, and the amber icon vanished into it (#152). */
        color: var(--tile-ink, var(--tile-color));
        flex-shrink: 0;
      }

      .tile-name {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: 0.7;
        color: var(--m3p-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
      }

      .tile-state {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .tile-state .bulb {
        --mdc-icon-size: 18px;
        color: var(--tile-ink, var(--tile-color));
      }

      .state-text {
        font-size: calc(17px * var(--m3-font-scale, 1));
        font-weight: 500;
        color: var(--m3p-text);
        line-height: 1.1;
      }

      .tile-count {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.55, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text);
      }

      .empty-state {
        text-align: center;
        font-size: calc(13px * var(--m3-font-scale, 1));
        opacity: max(0.6, var(--m3-quiet-min, 0));
        padding: 16px 0;
        color: var(--m3p-secondary-text);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-lights-overview-card": M3LightsOverviewCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-lights-overview-card",
  name: "M3 Lights Overview Card",
  description: "A Material 3 overview of every light, grouped by area automatically.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
