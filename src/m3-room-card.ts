import { filterAliases } from "./shared/config-migration";
import { TINT } from "./shared/tokens";
import { heatingOn } from "./shared/heating-on";
import { foldEaseMs } from "./shared/fold-arrow";
import { springTransition } from "./shared/motion";
import { iconWell, iconWellsOff } from "./shared/icon-well";
import { LitElement, html, css, nothing, unsafeCSS } from "lit";
import type { PropertyValues, TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { ref } from "lit/directives/ref.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HassEntity,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3RoomCardConfig,
  RoomChipActions,
  RoomExtraSensorConfig,
  RoomCategoryConfig,
  RoomFoldedSensor,
} from "./types";
import {
  CARD_VERSION,
  DETAIL_BUTTON_SIZE,
  DETAIL_CLOSE_RADIUS,
  DEFAULT_ROOM_ACCENT,
  DEFAULT_ROOM_RADIUS,
  DEFAULT_ROOM_CARD_COLUMNS,
  ROOM_CATEGORIES,
  STATUS_PILL_TINT,
  APPLIANCE_PILL_HEIGHT,
  APPLIANCE_PILL_RADIUS,
  ROOM_CHIP_HEIGHT,
  ROOM_CHIP_RADIUS,
  ROOM_CHIP_TINT,
  ROOM_PEEK_CHIP_HEIGHT,
  ROOM_DOT,
  ROOM_DOT_PULSE_MS,
  ROOM_FALLBACK_CATEGORY,
  ROOM_HEADER_ICON,
  ROOM_BANNER_HEIGHT,
  ROOM_HEADER_ICON_RADIUS,
  ROOM_NARROW_WIDTH,
  ROOM_HEADER_ICON_NARROW,
  ROOM_HEADER_ICON_RADIUS_NARROW,
  ROOM_HOLD_MS,
  ROOM_POWER_THRESHOLD,
  ROOM_PRESENCE_BORDER,
  ROOM_PRESENCE_COLOR,
  ROOM_PRESENCE_TINT,
  ROOM_SHEET_ICON,
  ROOM_SHEET_ICON_RADIUS,
  ROOM_SHEET_MAX_HEIGHT,
  ROOM_SHEET_MS,
  ROOM_SHEET_RADIUS,
  ROOM_SHEET_ROW_HEIGHT,
  ROOM_SHEET_ROW_RADIUS,
  ROOM_SHEET_ROW_TINT,
  ROOM_TILE_GAP,
  ROOM_TILE_ICON,
  ROOM_TILE_ICON_RADIUS,
  ROOM_TILE_ICON_TINT_IDLE,
  ROOM_TILE_MIN,
  ROOM_TILE_MORPH_MS,
  ROOM_TILE_RADIUS,
  ROOM_TILE_RADIUS_ACTIVE,
  ROOM_TILE_TINT_ACTIVE,
  ROOM_ARROW,
  ROOM_ARROW_RADIUS,
  ROOM_ARROW_RADIUS_FOLDED,
  ROOM_CARD_SCAN_DEPTH,
  ROOM_TILE_TINT_IDLE,
  resolveCornerRadius,
  type RoomCategoryDef,
  SHAPE_OFF_TILE_RADIUS,
  DEFAULT_HEATING_COLOR,
} from "./const";
import { localize, localizeCount, type TranslationKey } from "./localize";
import { ScrollReveal } from "./shared/scroll-reveal";
import { STANDARD_EASING, shouldAnimate } from "./shared/animation";
import { activateOnKey } from "./shared/a11y";
import { handleAction, isActionable } from "./shared/actions";
import { TapHold, fireHaptic } from "./shared/tap-hold";
import {
  buildCssVars,
  fillColor,
  foregroundColor,
  foregroundOn,
  inkOn,
  resolveCommonColors,
  resolveThemeColor,
  tintOn,
} from "./shared/color-config";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { formatNumber } from "./shared/formatting";
import { areaEntityIds, areaInfo, labelFilter } from "./shared/ha-registry";
import { findStateRule, numericState } from "./shared/state-rules";
import { chipStateText } from "./shared/info-chips";
import { guessRoomIcon } from "./shared/room-icons";
import { cssUrl } from "./shared/css-safe";
import { homePath, readCollapsed, writeCollapsed, type CollapseTarget } from "./shared/collapse-state";
import { hassChangeMatters } from "./shared/should-update";
import { createCards, updateCardsHass } from "./shared/card-helpers";
import { roomCardConditionEntities, roomCardVisible } from "./shared/room-cards";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { M3SheetBase } from "./shared/sheet-base";
import { domainOf, groupByCategory } from "./shared/room-categories";
import { pillChevronStyles, renderPillChevron } from "./shared/fold-arrow";
import { opensInSheet, unfoldInSheet } from "./shared/expand-sheet";

const EASING = unsafeCSS(STANDARD_EASING);

/** Amber, the same one the power chip uses when it has something to say. */
const PALETTE_WARN = "#f0a24a";

console.info(
  `%c M3-ROOM-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #5dcaa5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #5dcaa5; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const PRESENCE_CLASSES = new Set(["occupancy", "motion", "presence"]);
/** What counts as "a way into the room that can stand open". */
const OPENING_CLASSES = new Set(["window", "door", "garage_door", "opening"]);
const UNAVAILABLE = new Set(["unavailable", "unknown"]);

interface Category {
  domain: string;
  name: string;
  icon: string;
  color: string;
  def: RoomCategoryDef;
  entities: string[];
  /** Entities that actually answer; the rest are unavailable. */
  live: string[];
  activeCount: number;
  /** How many of them the header counts: `cover_active` may leave out what stands still. */
  counted: number;
  active: boolean;
  badge: string;
  override?: RoomCategoryConfig;
  /** How `active` shows on the tile (#131). */
  activeStyle: "tint" | "badge" | "dot" | "none";
  /** The corner badge's icon with `active_style: badge`. */
  markIcon: string;
}

/** On, open, heating, playing: what an `active_entity` reports while it is active (#131). */
const ACTIVE_ENTITY_STATES = new Set(["on", "open", "opening", "heat", "heating", "cool", "cooling", "playing", "home", "active", "true"]);

function activeEntityOn(state: string | undefined): boolean {
  if (!state) return false;
  if (ACTIVE_ENTITY_STATES.has(state)) return true;
  const n = Number(state);
  return state.trim() !== "" && Number.isFinite(n) && n > 0;
}


/** `folded_sensors: true`: the temperature, and windows or doors while open. */
const ROOM_FOLDED_DEFAULT: RoomFoldedSensor[] = ["temperature", "windows", "doors"];

interface Chip {
  key: string;
  /** Empty: the icon Home Assistant draws for `entity`. */
  icon: string;
  /** From `extra_sensors`: never taken for the room's own temperature or power, whatever its icon. */
  extra?: boolean;
  text: string;
  /** Read aloud and on hover, where the chip says more than its text. */
  label?: string;
  color?: string;
  /** The entity whose history the chip opens, where exactly one is behind it.
   * A summed power chip has no single entity and a window chip over several
   * sensors has no single answer, so both leave this unset and stay inert. */
  entity?: string;
  /** Its own tap and hold, instead of opening the entity (#237). */
  actions?: RoomChipActions;
}

/** The inline picker takes the focus on opening, so Escape and Tab reach it. */
const focusInlinePicker = (el?: Element): void => {
  // The ref runs before the new element is in the page.
  if (el) queueMicrotask(() => (el as HTMLElement).focus({ preventScroll: true }));
};

@customElement("m3-room-card")
export class M3RoomCard extends TemplatedCard(LitElement) implements LovelaceCard {
  /**
   * A plain property would leave the cards inside the room card starved: they
   * take their data from a `hass` pushed onto them from outside, and the render
   * path is filtered by shouldUpdate, so pushing from there means a nested card
   * showing the state it was born with. The accessor pushes on every tick and
   * lets Lit see the change as before.
   */
  @property({ attribute: false })
  public get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  public set hass(value: HomeAssistant | undefined) {
    const previous = this._hass;
    this._hass = value;
    updateCardsHass(this._cards, value);
    this.requestUpdate("hass", previous);
  }

  private _hass?: HomeAssistant;

  /** Built when the config changes, never in the render path. */
  private _cards: HTMLElement[] = [];
  private _cardsFor?: Record<string, unknown>[];

  @state() private _config?: M3RoomCardConfig;
  /** Domain of the category whose device picker is open, if any. */
  @state() private _sheet?: string;
  @state() private _folded = false;
  /** What the DOM currently shows, so a change can be animated from it. */
  private _appliedFold?: boolean;
  private _foldTimer?: number;
  /** True while the picker plays its exit; the sheet is still in the DOM. */
  @state() private _sheetClosing = false;

  private _holdTimer?: number;
  private _held = false;
  private _sheetCloseTimer?: number;
  private _pickerOpener?: HTMLElement;
  private _presentedPicker?: M3RoomCategorySheet;

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-room-card-editor"));
    return document.createElement(
      "m3-room-card-editor",
    ) as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass: HomeAssistant): M3RoomCardConfig {
    const areas = hass?.areas ? Object.keys(hass.areas) : [];
    return { type: "custom:m3-room-card", area: areas[0] ?? "", glass_background: true };
  }

  public setConfig(config: M3RoomCardConfig): void {
    config = filterAliases(config, "include_labels", "excluded_entities");
    if (!config.area) return this.askFor("room");
    this._config = { glass_background: true, animation: "auto", show_sensors: true, ...config };
    this._folded = this._config.collapsible ? readCollapsed(this.hass, this._foldTarget) : false;
    void this._syncCards();
  }

  /**
   * Builds the nested cards when their config changes, and only then.
   *
   * Rebuilding per render would be expensive and would throw away whatever the
   * nested card was holding — a half-open section, a slider mid-drag. Compared
   * by serialised config rather than by identity, because a config object is a
   * fresh one on every editor keystroke while its contents are unchanged.
   */
  private async _syncCards(): Promise<void> {
    const configs = this._config?.cards ?? [];
    const key = JSON.stringify(configs);
    if (key === JSON.stringify(this._cardsFor ?? [])) return;
    this._cardsFor = configs;
    const cards = await createCards(configs, this._hass);
    // A newer config started its own build meanwhile; this one is stale.
    if (this._cardsFor !== configs) return;
    // Nothing could be built: forget it, so reconnecting tries again.
    if (!cards.length && configs.length) this._cardsFor = undefined;
    // A card that asks for the full width in Home Assistant's own words
    // (grid_options.columns: full, or 12) spans the row, such as a
    // thermostat among two-up tiles.
    if (cards.length === configs.length) {
      cards.forEach((card, i) => {
        const grid = (configs[i] as { grid_options?: { columns?: number | string; rows?: number | string } }).grid_options;
        const cols = grid?.columns;
        card.style.gridColumn = cols === "full" || (typeof cols === "number" && cols >= 12) ? "1 / -1" : "";
        // rows: 2 — as tall as two rows of tiles, with two of them beside it.
        const rows = typeof grid?.rows === "number" ? Math.round(grid.rows) : 0;
        card.style.gridRow = rows >= 2 && rows <= 4 ? `span ${rows}` : "";
      });
    }
    this._cards = cards;
    // Home Assistant sets the config before it sets hass, and building is
    // asynchronous — so the hass that arrived while this was awaiting never
    // reached a list that was still empty when the setter ran. Push it again
    // now that the cards exist, or they render the state of a card with no
    // hass at all, which is nothing.
    updateCardsHass(this._cards, this._hass);
    this.requestUpdate();
  }

  private get _foldTarget(): CollapseTarget {
    return {
      entity: this._config?.collapse_state_entity,
      // The area is what identifies the card; two cards for the same room on
      // one view would share a fold, which is the behaviour a person expects.
      storageKey: `m3-room-folded:${homePath(this)}:${this._config?.area ?? ""}`,
      defaultCollapsed: this._config?.default_collapsed,
      memory: this._config?.collapse_memory,
      always: opensInSheet(this._config),
    };
  }

  private _toggleFold = (e: Event): void => {
    e.stopPropagation();
    if (unfoldInSheet(this)) return;
    this._folded = !this._folded;
    writeCollapsed(this.hass, this._foldTarget, this._folded);
  };

  /**
   * The header's tap. With no `tap_action` configured this is the fold toggle
   * and nothing else, which is what the header has always done; with one it is
   * that action instead.
   *
   * A tap cannot both fold the card and open a view, so the two do not share
   * the header — the explicit action wins over the implicit fold. `collapsible`
   * is otherwise untouched: the stored fold state is still read and applied on
   * update, so a card folded by its `collapse_state_entity` or by another
   * dashboard still opens and closes; only this header stops toggling it.
   */
  private _onHeaderTap = (e: Event): void => {
    const action = this._config?.tap_action;
    if (!action) {
      this._toggleFold(e);
      return;
    }
    e.stopPropagation();
    if (!isActionable(action)) return;
    handleAction(this, this.hass, action);
  };

  /** The icon's own action (#113). It keeps the tap from reaching the header. */
  private _onIconTap = (e: Event): void => {
    const action = this._config?.icon_tap_action;
    if (!action) return;
    e.stopPropagation();
    if (!isActionable(action)) return;
    handleAction(this, this.hass, action);
  };

  public getCardSize(): number {
    return 3;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: "full", rows: "auto", min_rows: 3 };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (!changed.has("hass") || changed.size > 1) return true;
    const previous = changed.get("hass") as HomeAssistant | undefined;
    if (!previous || !this.hass) return true;
    // The card discovers what it draws, so a registry change can add a whole
    // category. Listing the entities it currently reads cannot catch that:
    // the entity it should start reading is by definition not in the list.
    if (
      previous.entities !== this.hass.entities ||
      previous.devices !== this.hass.devices ||
      previous.areas !== this.hass.areas
    ) {
      return true;
    }
    return hassChangeMatters(changed, this.hass, this._watched());
  }

  public connectedCallback(): void {
    super.connectedCallback();
    // A build that failed (the app came back before the network did) gets
    // another go whenever the card is put on the page again.
    if (this._config && this._cardsFor === undefined) void this._syncCards();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearTimeout(this._holdTimer);
    for (const { press } of this._chipPresses.values()) press.destroy();
    window.clearTimeout(this._sheetCloseTimer);
    window.clearTimeout(this._foldTimer);
    // Mid-fold: the height of that moment would clip whatever comes later.
    const body = this._config?.collapsible ? this.renderRoot?.querySelector<HTMLElement>(".body") : undefined;
    if (body) body.style.height = this._folded ? "0px" : "";
    this._reveal.cancel();
    void this._pickerDialog?.dismiss(true);
    this._onPickerClosed();
  }

  protected updated(): void {
    const picker = this._sheet ? this._pickerDialog ?? undefined : undefined;
    if (picker !== this._presentedPicker) {
      this._presentedPicker = picker;
      picker?.open(this._pickerOpener ?? this);
    }
    if (!this._config?.collapsible) {
      this._appliedFold = undefined;
      return;
    }
    // An entity-backed fold can be changed from another dashboard or by an
    // automation, so it is re-read rather than only written on a tap.
    const wanted = readCollapsed(this.hass, this._foldTarget);
    if (wanted !== this._folded) {
      this._folded = wanted;
      return;
    }
    if (this._appliedFold !== this._folded) {
      // The very first paint jumps to the stored state; only a change animates.
      this._applyFold(this._appliedFold !== undefined);
      this._appliedFold = this._folded;
    }
  }

  /**
   * Folds the body by animating its height in pixels, measured each time.
   *
   * The CSS-only route — a grid track going 1fr to 0fr — does not work here.
   * That trick needs the grid to have a definite height; in a card whose height
   * comes from its content the flexible track is sized by its own contents
   * instead, so the fold moved the body from 135.6px to 134.98px and looked
   * broken. A measured height is exact, and scrollHeight still reports the
   * content while the box is collapsed, so expanding knows where to go.
   */
  private _applyFold(animate: boolean): void {
    const body = this.renderRoot.querySelector(".body") as HTMLElement | null;
    if (!body) return;
    window.clearTimeout(this._foldTimer);

    if (!animate || !shouldAnimate(this._config?.animation)) {
      body.style.height = this._folded ? "0px" : "";
      // Without an animation there is no transition to wait for, but a card
      // opening off the bottom of the screen is just as invisible — the scroll
      // belongs on this path too. No growth to allow for: the height above is
      // already committed, and measuring the card now reads the grown box.
      if (!this._folded) this._scrollIntoView(0);
      return;
    }

    const from = body.getBoundingClientRect().height;
    const to = this._folded ? 0 : body.scrollHeight;
    body.style.height = `${from}px`;
    // Reading it back commits the starting height, so the browser has two
    // values to interpolate rather than one.
    void body.offsetHeight;
    body.style.height = `${to}px`;

    // Settle on the end state once the animation has had its time, in both
    // directions and without a transition. Open goes back to auto, or the body
    // would keep the height it had at that moment and clip whatever arrives
    // later. Folded is pinned to 0, because a transition that never ran leaves
    // the box at its *starting* height — a background tab throttles them, and
    // setting the same value again does not restart one. Without this a card
    // folded while its tab was in the background stayed open.
    this._foldTimer = window.setTimeout(() => {
      const folded = this._folded;
      body.style.transition = "none";
      body.style.height = folded ? "0px" : "";
      void body.offsetHeight;
      body.style.transition = "";
      // And aim once more, now that the card really is as tall as it was going
      // to be. The first attempt runs while the page is still the height it had
      // when folded, so a card near the bottom asks to be scrolled further than
      // there is document to scroll and stops at the end — it came to rest
      // under the navigation bar every time. This is not a second movement in
      // the usual case: _scrollIntoView returns without doing anything once the
      // card is fully visible, which is what the first aim achieves whenever
      // there was room for it.
      if (!folded) this._scrollIntoView(0);
    }, foldEaseMs(this) + 40);

    // Alongside the fold rather than after it. Waiting for the animation to
    // finish and only then scrolling reads as two separate movements with a
    // pause in the middle; the final height is already known here, so the
    // right destination can be computed before the box has grown into it.
    if (!this._folded) this._scrollIntoView(to - from);
  }


  private _scrollIntoView(growth: number): void {
    if (this._config?.scroll_on_expand !== true) return;
    this._reveal.reveal(growth, {
      duration: this._config?.scroll_duration,
      animate: shouldAnimate(this._config?.animation),
    });
  }

  private _reveal = new ScrollReveal(this);

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  // ---- discovery -----------------------------------------------------------

  private get _areaEntities(): string[] {
    if (!this.hass || !this._config?.area) return [];
    const drop = new Set(this._config.excluded_entities ?? []);
    // `categories[].entities` (#43): a category that names its devices keeps
    // only those; the others of its domain go as if excluded one by one.
    const only = new Map<string, Set<string>>();
    for (const c of this._config.categories ?? []) {
      if (c.entities?.length) only.set(c.domain, new Set(c.entities));
    }
    const labelled = labelFilter(this.hass, this._config.include_labels, this._config.exclude_labels);
    return areaEntityIds(this.hass, this._config.area).filter((id) => {
      if (drop.has(id)) return false;
      if (!labelled(id)) return false;
      const keep = only.get(id.split(".")[0]);
      return !keep || keep.has(id);
    });
  }

  /**
   * The area's entities *before* the user's exclusions, for the editor.
   *
   * The editor has to offer the excluded ones too — a device you cannot see in
   * the list is a device you cannot switch back on.
   */
  public allAreaEntities(): string[] {
    if (!this.hass || !this._config?.area) return [];
    return areaEntityIds(this.hass, this._config.area);
  }

  private _watched(): (string | undefined)[] {
    const ids: (string | undefined)[] = [...this._areaEntities];
    const cfg = this._config;
    if (cfg) {
      ids.push(
        cfg.temperature_entity,
        ...this._heaters(),
        cfg.humidity_entity,
        cfg.power_entity,
        cfg.presence_entity,
        cfg.collapse_state_entity,
        ...(cfg.extra_sensors ?? []).map((s) => (typeof s === "string" ? s : s?.entity)),
        ...(cfg.window_entities ?? []),
        ...(cfg.door_entities ?? []),
        ...(cfg.power_entities ?? []),
        ...(cfg.categories ?? []).map((c) => c.active_entity),
        ...(cfg.categories ?? []).flatMap((c) => c.add_entities ?? []),
        ...roomCardConditionEntities(cfg.cards),
        ...(this._manual ? this._manualEntities() : []),
      );
    }
    return ids;
  }

  /** True while the body is the configured cards rather than the discovery. */
  private get _manual(): boolean {
    return (this._config?.mode ?? "auto") === "manual";
  }

  /**
   * The entities behind the manually configured cards.
   *
   * Manual mode exists for rooms whose devices the area registry does not know
   * about, so counting only registry entities leaves such a room reading "all
   * off" while its sockets are visibly on. Nested stacks are followed, and the
   * shapes a card config uses for its entities — `entity`, a list of ids, a
   * list of rows — are all read.
   */
  private _manualEntities(): string[] {
    const out: string[] = [];

    const walk = (cards: Record<string, unknown>[] | undefined, depth: number): void => {
      if (!cards?.length || depth > ROOM_CARD_SCAN_DEPTH) return;
      for (const card of cards) {
        if (typeof card?.entity === "string") out.push(card.entity);
        if (Array.isArray(card?.entities)) {
          for (const row of card.entities as unknown[]) {
            if (typeof row === "string") out.push(row);
            else if (typeof (row as { entity?: unknown })?.entity === "string")
              out.push((row as { entity: string }).entity);
          }
        }
        walk(card?.cards as Record<string, unknown>[] | undefined, depth + 1);
      }
    };

    walk(this._config?.cards, 0);
    return [...new Set(out)];
  }

  /** The names of what is on, shortest first in spirit: for the line under the room's name. */
  private _activeNames(categories: { name: string; counted: number }[]): string[] {
    if (!this.hass) return [];
    if (!this._manual) return categories.filter((c) => c.counted > 0).map((c) => c.name);
    return this._manualEntities()
      .filter((id) => this._counts(id))
      .map((id) => {
        // The name the dashboard gave it on its own card — "Kaffeemaschine" —
        // before the registry's "Steckdose 24 - Kaffeemaschine".
        const given = this._givenNames().get(id);
        if (given) return given;
        const full = (this.hass!.states[id]?.attributes?.friendly_name as string | undefined) ?? id;
        return this._withoutAreaName(full);
      });
  }

  /** entity → the `name` a nested card gives it, read from the configured cards. */
  private _givenNames(): Map<string, string> {
    const names = new Map<string, string>();
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object") return;
      const o = node as Record<string, unknown>;
      if (typeof o.entity === "string" && typeof o.name === "string" && o.name.trim() && !names.has(o.entity)) {
        names.set(o.entity, o.name.trim());
      }
      for (const v of Object.values(o)) if (v && typeof v === "object") walk(v);
    };
    walk(this._config?.cards);
    return names;
  }

  private _manualActiveCount(): number {
    if (!this.hass) return 0;
    return this._manualEntities().filter((id) => this._counts(id)).length;
  }

  private _defFor(domain: string): RoomCategoryDef {
    return (
      ROOM_CATEGORIES.find((c) => c.domain === domain) ?? {
        domain,
        ...ROOM_FALLBACK_CATEGORY,
      }
    );
  }

  private _overrideFor(domain: string): RoomCategoryConfig | undefined {
    return this._config?.categories?.find((c) => c.domain === domain);
  }

  /** The domains this card is willing to show, in the order they should appear. */
  private _domainOrder(): string[] {
    const cfg = this._config;
    const known = ROOM_CATEGORIES.map((c) => c.domain);
    // A category that gathers devices of its own (#171) is shown even when
    // no entity of the area carries its domain.
    const gathering = (cfg?.categories ?? []).filter((c) => c.add_entities?.length).map((c) => c.domain);
    const extra = [...new Set([...(cfg?.extra_domains ?? []), ...gathering])].filter(
      (d): d is string => !!d && !known.includes(d),
    );
    const all = [...known, ...extra];
    const preferred = cfg?.category_order ?? [];
    // A configured order wins for the domains it names; everything else keeps
    // the built-in order behind it, so adding a domain later does not silently
    // drop it off the card.
    return [
      ...preferred.filter((d) => all.includes(d)),
      ...all.filter((d) => !preferred.includes(d)),
    ];
  }

  private _categories(): Category[] {
    const cfg = this._config;
    if (!cfg || !this.hass) return [];
    const hidden = new Set(cfg.hidden_categories ?? []);
    const byDomain = groupByCategory(this._areaEntities, cfg.categories, new Set(cfg.excluded_entities ?? []));

    const out: Category[] = [];
    for (const domain of this._domainOrder()) {
      const entities = byDomain.get(domain);
      if (!entities?.length) continue;
      const override = this._overrideFor(domain);
      if (hidden.has(domain) || override?.hidden) continue;

      const def = this._defFor(domain);
      const live = entities.filter((id) => !UNAVAILABLE.has(this.hass!.states[id]?.state ?? ""));
      // Each device by its own kind: a plug gathered under climate is on when it is on.
      const deviceActive = live.filter((id) => this._isActive(domainOf(id), this.hass!.states[id])).length;
      // An entity of its own decides, where one is set (#131): the floor
      // heating's relay, not the thermostat that is in heat mode all winter.
      const own = override?.active_entity;
      const active = own ? activeEntityOn(this.hass.states[own]?.state) : deviceActive > 0;
      const activeCount = own ? (active ? Math.max(1, deviceActive) : 0) : deviceActive;
      const icon = override?.icon ?? this._categoryIcon(domain, entities);

      out.push({
        domain,
        name: override?.name ?? this._categoryName(domain, entities),
        icon: active && override?.active_icon && (override.active_style ?? "tint") !== "badge" ? override.active_icon : icon,
        color: resolveThemeColor((active ? override?.active_color : undefined) ?? override?.color ?? def.color),
        def,
        entities,
        live,
        activeCount,
        counted: own ? activeCount : live.filter((id) => this._counts(id)).length,
        active,
        badge:
          override?.badge === "none"
            ? ""
            : live.length === 0
              ? "—"
              : this._badge(domain, entities, live, deviceActive, override?.badge ?? "auto"),
        override,
        activeStyle: override?.active_style ?? "tint",
        markIcon: override?.active_icon ?? icon,
      });
    }
    return out;
  }

  private _categoryName(domain: string, entities: string[]): string {
    // With exactly one device behind the tile, the tile *is* that device, so
    // name it. "Schalter · An" tells nobody what they are about to switch —
    // and a switch is the one category whose generic name carries no
    // information at all. The icon still says what kind of thing it is.
    if (entities.length === 1) {
      const own = this.hass?.states[entities[0]]?.attributes?.friendly_name as string | undefined;
      if (own) {
        const short = this._config?.strip_area_name ? this._withoutAreaName(own) : own;
        if (short) return short;
      }
    }
    // A dehumidifier is its own word, and calling it a humidifier would be the
    // card telling the user their device does the opposite of what it does.
    if (domain === "humidifier" && this._allHaveDeviceClass(entities, "dehumidifier")) {
      return this._t("room_cat_dehumidifier");
    }
    const key = `room_cat_${domain}` as TranslationKey;
    const label = localize(key, this._language);
    return label === key ? domain : label;
  }

  /**
   * Drops the room's name from a device name, wherever it sits. Opt-in.
   *
   * Off by default on purpose: it only helps if the device happens to be named
   * after its room, which is one convention among several. Guessing right for
   * one person means guessing wrong for the next, and `categories[].name` sets
   * the tile's label outright for anyone whose names do not fit the pattern.
   *
   * People name devices after the room they are in, and Home Assistant then
   * builds the entity name from the device, so a bedroom card repeats
   * "Schlafzimmer" on every tile. In the width of a tile that repetition is
   * the part that survives and the distinguishing part is what gets
   * ellipsised — "Thermostat Schlafzimmer" reads as "Thermostat Schlafz…" when
   * "Thermostat" was the whole message.
   *
   * It is stripped anywhere, not just as a prefix: the room name turns up at
   * the end ("Thermostat Schlafzimmer") as often as at the front, and in the
   * middle when the device is a camera ("Kamera Schlafzimmer Floodlight").
   *
   * Returns "" when nothing is left — a thermostat whose whole name is the
   * room would otherwise put the room's own name on a tile inside that room's
   * card. The caller falls back to the category label there.
   */
  private _withoutAreaName(name: string): string {
    const area =
      this._config?.area && this.hass
        ? areaInfo(this.hass, this._config.area)?.name
        : undefined;
    if (!area) return name;
    const escaped = area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const stripped = name
      .replace(new RegExp(escaped, "gi"), " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s\-–—_:.]+|[\s\-–—_:.]+$/g, "")
      .trim();
    return stripped;
  }

  private _categoryIcon(domain: string, entities: string[]): string {
    if (domain === "humidifier" && this._allHaveDeviceClass(entities, "dehumidifier")) {
      return "mdi:water-percent";
    }
    return this._defFor(domain).icon;
  }

  private _allHaveDeviceClass(entities: string[], deviceClass: string): boolean {
    return entities.every(
      (id) => this.hass?.states[id]?.attributes?.device_class === deviceClass,
    );
  }

  /** Whether it is one of the "2 devices active". The tile keeps its color either way. */
  private _counts(id: string): boolean {
    const st = this.hass?.states[id];
    if (this._config?.cover_active === "moving" && domainOf(id) === "cover") return st?.state === "opening" || st?.state === "closing";
    return this._isActive(domainOf(id), st);
  }

  private _isActive(domain: string, stateObj?: HassEntity): boolean {
    const state = stateObj?.state;
    if (!state || UNAVAILABLE.has(state)) return false;
    switch (domain) {
      case "climate":
        return state !== "off";
      case "media_player":
        return state === "playing" || state === "paused" || state === "buffering" || state === "on";
      case "cover":
        return state === "open" || (stateObj?.attributes?.current_position ?? 0) > 0;
      case "vacuum":
        return state === "cleaning" || state === "returning";
      case "lock":
        // Unlocked is the state worth showing, not the resting one.
        return state === "unlocked" || state === "open";
      default:
        return state === "on";
    }
  }

  // ---- badges --------------------------------------------------------------

  /**
   * What the tile says under its name.
   *
   * With more than one device the useful answer is how many are on; with
   * exactly one it is what that one is doing, which is the whole point of the
   * card over a row of on/off buttons.
   */
  private _badge(
    domain: string,
    entities: string[],
    live: string[],
    activeCount: number,
    mode: "auto" | "count" | "state" | "none" = "auto",
  ): string {
    if (mode === "none") return "";
    if (mode === "count" || (mode === "auto" && entities.length > 1)) {
      return `${activeCount}/${entities.length}`;
    }
    const stateObj = this.hass?.states[live[0]];
    if (!stateObj) return "—";
    return this._singleBadge(domainOf(live[0]) || domain, stateObj);
  }

  private _singleBadge(domain: string, stateObj: HassEntity): string {
    const state = stateObj.state;
    const attrs = stateObj.attributes ?? {};
    const off = this._t("room_state_off");

    switch (domain) {
      case "fan": {
        if (state !== "on") return off;
        const preset = attrs.preset_mode as string | undefined;
        if (preset) return preset;
        const percentage = attrs.percentage as number | undefined;
        const step = attrs.percentage_step as number | undefined;
        if (percentage === undefined) return this._t("room_state_on");
        if (step && step > 0 && step < 100) {
          return this._t("room_fan_step").replace("{n}", String(Math.round(percentage / step)));
        }
        return `${Math.round(percentage)} %`;
      }
      case "humidifier": {
        if (state !== "on") return off;
        const target = attrs.humidity as number | undefined;
        return target === undefined ? this._t("room_state_on") : `${Math.round(target)} %`;
      }
      case "climate": {
        if (state === "off") return off;
        const target = attrs.temperature as number | undefined;
        const mode = localize(state as TranslationKey, this._language);
        const modeLabel = mode === state ? state : mode;
        return target === undefined
          ? modeLabel
          : `${formatNumber(this._language, target, { maximumFractionDigits: 1 })}°`;
      }
      case "media_player": {
        if (state === "off" || state === "standby") return off;
        if (state === "idle") return this._t("room_state_idle");
        const title = (attrs.media_title as string | undefined) ?? (attrs.source as string | undefined);
        if (!title) return this._t("room_state_on");
        return title.length > 16 ? `${title.slice(0, 15)}…` : title;
      }
      case "cover": {
        const position = attrs.current_position as number | undefined;
        if (state === "closed" || position === 0) return this._t("room_state_closed");
        if (position !== undefined && position < 100) return `${Math.round(position)} %`;
        return localize("open", this._language);
      }
      case "vacuum": {
        const label = localize(state as TranslationKey, this._language);
        return label === state ? state : label;
      }
      case "lock":
        return state === "locked"
          ? this._t("room_state_locked")
          : this._t("room_state_unlocked");
      default:
        return state === "on" ? this._t("room_state_on") : off;
    }
  }

  // ---- presence ------------------------------------------------------------

  private _presenceEntity(): string | undefined {
    const cfg = this._config;
    if (!cfg) return undefined;
    if (cfg.presence_entity) return cfg.presence_entity;
    return this._areaEntities.find(
      (id) =>
        id.startsWith("binary_sensor.") &&
        PRESENCE_CLASSES.has(this.hass?.states[id]?.attributes?.device_class as string),
    );
  }

  private _occupied(): boolean {
    const entity = this._presenceEntity();
    if (!entity) return false;
    return this.hass?.states[entity]?.state === "on";
  }

  // ---- sensor chips --------------------------------------------------------

  private _findSensor(deviceClass: string): string | undefined {
    return this._areaEntities.find(
      (id) =>
        id.startsWith("sensor.") &&
        this.hass?.states[id]?.attributes?.device_class === deviceClass,
    );
  }

  private _chipFor(entityId: string | undefined, icon: string, color?: string): Chip | undefined {
    if (!entityId) return undefined;
    const stateObj = this.hass?.states[entityId];
    if (!stateObj || UNAVAILABLE.has(stateObj.state)) return undefined;
    const unit = stateObj.attributes?.unit_of_measurement as string | undefined;
    const numeric = parseFloat(stateObj.state);
    const value = Number.isFinite(numeric)
      ? formatNumber(this._language, numeric, { maximumFractionDigits: 1 })
      : stateObj.state;
    return { key: entityId, entity: entityId, icon, text: unit ? `${value} ${unit}` : value, color };
  }

  /** One of `extra_sensors`: without an icon of its own, the one Home Assistant draws for the entity (#198). */
  private _extraChip(sensor: RoomExtraSensorConfig | undefined): Chip | undefined {
    const st = sensor?.entity ? this.hass?.states[sensor.entity] : undefined;
    if (!sensor || !st) return undefined;
    const chip = this._chipFor(sensor.entity, "");
    if (!chip) return undefined;
    const numeric = numericState(st.state);
    const rule = findStateRule(sensor.states, st.state, numeric);
    const color = rule?.color ?? sensor.color;
    return {
      ...chip,
      extra: true,
      actions: sensor,
      icon: rule?.icon ?? sensor.icon ?? "",
      text: rule?.label ?? (numeric === undefined ? chipStateText(this.hass, this._language, st, st.state) : chip.text),
      color: color ? resolveThemeColor(color) : undefined,
    };
  }

  /** `heating_tint`: what tells that the room is being heated. A thermostat left out of the tiles still heats. */
  private _heaters(): string[] {
    const cfg = this._config;
    if (!cfg?.heating_tint) return [];
    return cfg.heating_entities?.length ? cfg.heating_entities : this.allAreaEntities().filter((id) => id.startsWith("climate."));
  }

  private _chips(): Chip[] {
    const cfg = this._config;
    if (!cfg || cfg.show_sensors === false) return [];
    const area = this.hass && cfg.area ? areaInfo(this.hass, cfg.area) : undefined;

    const chips: Chip[] = [];
    // HA's own area settings name a temperature and humidity entity; they are a
    // deliberate choice and beat anything this card could guess.
    const temperature =
      cfg.temperature_entity ?? area?.temperatureEntity ?? this._findSensor("temperature");
    const humidity = cfg.humidity_entity ?? area?.humidityEntity ?? this._findSensor("humidity");
    const powerList = cfg.power_entities ?? [];
    const power = cfg.power_entity ?? this._findSensor("power");

    const heating = this._heaters().some((id) => heatingOn(this.hass?.states[id]));
    const tempChip = this._chipFor(temperature, "mdi:thermometer", heating ? DEFAULT_HEATING_COLOR : undefined);
    if (tempChip) tempChip.actions = cfg.sensor_actions?.temperature;
    if (tempChip) chips.push(heating ? { ...tempChip, label: `${tempChip.text}, ${this._t("room_heating")}` } : tempChip);
    const humChip = this._chipFor(humidity, "mdi:water-percent");
    if (humChip) chips.push({ ...humChip, actions: cfg.sensor_actions?.humidity });

    const threshold = cfg.power_threshold ?? ROOM_POWER_THRESHOLD;
    if (powerList.length) {
      // A room's consumption is usually the sum of its plugs, not one meter —
      // and picking the first power sensor in an area gets that wrong loudly
      // when the area also holds a mains channel. Unavailable readings are
      // skipped rather than counted as zero, so a flat battery on one plug does
      // not quietly shrink the total.
      let sum = 0;
      let any = false;
      for (const id of powerList) {
        const watts = parseFloat(this.hass?.states[id]?.state ?? "");
        if (!Number.isFinite(watts)) continue;
        sum += watts;
        any = true;
      }
      if (any && sum > threshold) {
        chips.push({
          key: "power-sum",
          icon: "mdi:flash",
          text: `${formatNumber(this.hass?.language ?? "en", sum, {
            maximumFractionDigits: sum >= 100 ? 0 : 1,
          })} W`,
          color: "#f0a24a",
          actions: cfg.sensor_actions?.power,
        });
      }
    } else if (power) {
      const watts = parseFloat(this.hass?.states[power]?.state ?? "");
      // A room drawing 0.4W is a room drawing nothing, and a chip saying so
      // costs a row on every card that has a plug in it.
      if (Number.isFinite(watts) && watts > threshold) {
        const chip = this._chipFor(power, "mdi:flash", "#f0a24a");
        if (chip) chips.push({ ...chip, actions: cfg.sensor_actions?.power });
      }
    }

    const windows = this._windowChip();
    if (windows) chips.push(windows);
    const doors = this._doorChip();
    if (doors) chips.push(doors);

    for (const entry of cfg.extra_sensors ?? []) {
      const chip = this._extraChip(typeof entry === "string" ? { entity: entry } : entry);
      if (chip) chips.push(chip);
    }
    return chips;
  }

  private _windowEntities(): string[] {
    const cfg = this._config;
    if (!cfg || cfg.show_windows === false) return [];
    // Anything listed as a door is counted there instead, so a contact never
    // lands in both chips.
    const doors = new Set(cfg.door_entities ?? []);
    if (cfg.window_entities?.length) {
      return cfg.window_entities.filter((id) => !doors.has(id));
    }
    return this._areaEntities.filter(
      (id) =>
        id.startsWith("binary_sensor.") &&
        !doors.has(id) &&
        OPENING_CLASSES.has(this.hass?.states[id]?.attributes?.device_class as string),
    );
  }

  /**
   * The same count for the contacts that are not windows.
   *
   * A separate chip rather than a separate colour: a door standing open and a
   * window standing open are different facts, and a room card that adds them
   * together answers neither question. Only ever from an explicit list —
   * Home Assistant calls almost every contact sensor a `door`, so there is
   * nothing here to discover.
   */
  private _doorChip(): Chip | undefined {
    const cfg = this._config;
    if (!cfg || cfg.show_windows === false) return undefined;
    const entities = cfg.door_entities ?? [];
    const live = entities.filter(
      (id) => !UNAVAILABLE.has(this.hass?.states[id]?.state ?? "unavailable"),
    );
    if (live.length === 0) return undefined;
    const open = live.filter((id) => this.hass?.states[id]?.state === "on");
    const single = live.length === 1 ? live[0] : undefined;
    if (open.length === 0) {
      return {
        key: "doors",
        entity: single,
        icon: "mdi:door-closed",
        text: this._t("room_doors_closed"),
      };
    }
    return {
      key: "doors",
      entity: single,
      icon: "mdi:door-open",
      text:
        live.length === 1
          ? this._t("room_door_open")
          : localizeCount("room_doors_open", open.length, this._language),
      color: PALETTE_WARN,
    };
  }

  /**
   * How many ways into the room stand open.
   *
   * Shown whenever the room has such a sensor at all, closed included: "all
   * shut" is the half of the answer you go looking for on the way out of the
   * house, and a chip that only ever appears when something is wrong cannot
   * tell you that.
   */
  private _windowChip(): Chip | undefined {
    const entities = this._windowEntities();
    const live = entities.filter(
      (id) => !UNAVAILABLE.has(this.hass?.states[id]?.state ?? "unavailable"),
    );
    if (live.length === 0) return undefined;

    const open = live.filter((id) => this.hass?.states[id]?.state === "on");
    // One sensor has one history to show; several have no single answer.
    const single = live.length === 1 ? live[0] : undefined;
    if (open.length === 0) {
      return {
        key: "windows",
        entity: single,
        icon: "mdi:window-closed-variant",
        text: this._t("room_windows_closed"),
      };
    }
    return {
      key: "windows",
      entity: single,
      icon: "mdi:window-open-variant",
      text:
        live.length === 1
          ? this._t("room_window_open")
          : this._t("room_windows_open").replace("{n}", String(open.length)),
      color: PALETTE_WARN,
    };
  }

  // ---- interaction ---------------------------------------------------------

  private _toggleCategory(category: Category): void {
    if (!this.hass) return;
    if (category.override?.tap_action) {
      handleAction(this, this.hass, category.override.tap_action, category.live[0]);
      return;
    }
    if (category.def.toggle === "none" || category.live.length === 0) {
      this._moreInfo(category.live[0] ?? category.entities[0]);
      return;
    }
    const domain = this._toggleDomain(category);
    // Every live entity of the category, so one tap does what the tile shows.
    this.hass.callService(domain, "toggle", { entity_id: category.live });
  }

  /** `cover` only while every device of the tile is a cover; a gathered plug needs homeassistant (#171). */
  private _toggleDomain(category: Category): "cover" | "homeassistant" {
    return category.def.toggle === "cover" && category.live.every((id) => domainOf(id) === "cover") ? "cover" : "homeassistant";
  }

  private _moreInfo(entityId?: string): void {
    openEntityDetail(this, entityId);
  }

  private _openDetail(category: Category): void {
    const path = this._config?.detail_path;
    if (path) {
      window.history.pushState(null, "", path);
      this.dispatchEvent(
        new CustomEvent("location-changed", {
          bubbles: true,
          composed: true,
          detail: { replace: false },
        }),
      );
      return;
    }
    this._moreInfo(category.live[0] ?? category.entities[0]);
  }

  private _onTilePointerDown(category: Category): void {
    this._held = false;
    window.clearTimeout(this._holdTimer);
    this._holdTimer = window.setTimeout(() => {
      this._held = true;
      this._openDetail(category);
    }, ROOM_HOLD_MS);
  }

  private _onTilePointerUp(): void {
    window.clearTimeout(this._holdTimer);
  }

  private _onTileClick(category: Category, e: Event): void {
    e.stopPropagation();
    window.clearTimeout(this._holdTimer);
    // A hold has already opened the detail view; letting the click through
    // would toggle the category on the way back out of it.
    if (this._held) {
      this._held = false;
      return;
    }
    // With several devices behind one tile, switching all of them is rarely
    // what the tap meant: a room's four lights are four decisions, not one.
    // So the tile opens a picker instead, unless the config says otherwise or
    // there is only one device to pick.
    if (this._opensPicker(category)) {
      window.clearTimeout(this._sheetCloseTimer);
      this._sheetClosing = false;
      this._pickerOpener = e.currentTarget as HTMLElement | undefined;
      this._sheet = category.domain;
      return;
    }
    this._toggleCategory(category);
  }

  // ---- device picker -------------------------------------------------------

  private _opensPicker(category: Category): boolean {
    return !category.override?.tap_action &&
      category.def.toggle !== "none" && category.live.length > 1 &&
      (this._config?.category_tap ?? "list") === "list";
  }

  private _pickerMode(category: Category): "inline" | "dialog" {
    return (category.override?.category_picker_mode ?? this._config?.category_picker_mode) === "dialog"
      ? "dialog" : "inline";
  }

  private get _pickerDialog(): M3RoomCategorySheet | null {
    return this.renderRoot?.querySelector("m3-room-category-sheet") ?? null;
  }

  private _onPickerClosed = (): void => {
    // Back to the tile that opened it, if the focus is still in the picker.
    const inline = this.renderRoot?.querySelector(".scrim");
    if (inline?.contains((this.renderRoot as ShadowRoot).activeElement)) {
      this._pickerOpener?.focus({ preventScroll: true });
    }
    this._sheet = undefined;
    this._sheetClosing = false;
    this._pickerOpener = undefined;
    this._presentedPicker = undefined;
  };

  private _closeSheet = (): void => {
    if (this._presentedPicker) {
      void this._presentedPicker.dismiss();
      return;
    }
    // Without motion there is nothing to wait for, and holding the sheet in the
    // DOM for a fifth of a second would just feel unresponsive.
    if (!shouldAnimate(this._config?.animation)) {
      this._onPickerClosed();
      return;
    }
    this._sheetClosing = true;
    window.clearTimeout(this._sheetCloseTimer);
    this._sheetCloseTimer = window.setTimeout(this._onPickerClosed, ROOM_SHEET_MS);
  };

  private _onSheetKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      this._closeSheet();
    }
  };

  private _toggleOne(category: Category, entityId: string): void {
    if (!this.hass) return;
    const domain = this._toggleDomain(category);
    this.hass.callService(domain, "toggle", { entity_id: entityId });
  }

  private _setAll(category: Category, on: boolean): void {
    if (!this.hass || category.live.length === 0) return;
    const domain = this._toggleDomain(category);
    const service = domain === "cover" ? (on ? "open_cover" : "close_cover") : on ? "turn_on" : "turn_off";
    this.hass.callService(domain, service, { entity_id: category.live });
  }

  private _renderSheet(
    categories: Category[],
    animated: boolean,
    background?: string,
  ): TemplateResult | typeof nothing {
    const category = categories.find((c) => c.domain === this._sheet);
    if (!category) return nothing;
    const dialog = this._pickerMode(category) === "dialog";
    const content = this._renderPickerContent(category, dialog);
    if (dialog) {
      return html`<m3-room-category-sheet
        .heading=${category.name}
        .glass=${this._config?.glass_background !== false}
        .animated=${animated}
        .surfaceStyle=${background ? `background: ${background};` : ""}
        .onClosed=${this._onPickerClosed}
      >
        <div class="category-picker">
          ${content}
        </div>
      </m3-room-category-sheet>`;
    }
    return html`
      <div class="scrim ${this._sheetClosing ? "closing" : ""}" @click=${this._closeSheet}>
        <div
          class="sheet ${this._sheetClosing ? "closing" : ""}"
          role="dialog"
          aria-label=${category.name}
          tabindex="-1"
          ${ref(focusInlinePicker)}
          @click=${(e: Event) => e.stopPropagation()}
          @keydown=${this._onSheetKey}
        >
          <div class="sheet-grip"></div>
          ${content}
        </div>
      </div>
    `;
  }

  private _keepListScroll(e: PointerEvent): void {
    // When the list can still scroll up, don't start a drag on the outer sheet.
    if ((e.currentTarget as HTMLElement).scrollTop > 0) e.stopPropagation();
  }

  /** Both presentations use the same live list, service calls and detail actions. */
  private _renderPickerContent(category: Category, dialog: boolean): TemplateResult {
    const rowBackground = tintOn(this, "var(--primary-text-color)", undefined, ROOM_SHEET_ROW_TINT);
    const activeFill = fillColor(this, category.color, 3);
    const wellsOff = iconWellsOff(this);
    const idleFill = tintOn(this, "var(--primary-text-color)", undefined, ROOM_TILE_ICON_TINT_IDLE);
    const idleInk = foregroundOn("var(--primary-text-color)", idleFill, 3, this);
    const activeInk = wellsOff ? foregroundColor(this, category.color) : inkOn(activeFill, this);
    const activeStateInk = foregroundOn(category.color, rowBackground, 4.5, this);
    const openDetails = this._t("editor_target_tap_more_info");
    return html`
      <div class="sheet-head">
        <span class="sheet-title">${category.name}</span>
        <button class="sheet-close" aria-label=${this._t("room_close")} @click=${this._closeSheet}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
      <div class="sheet-list" @pointerdown=${dialog ? this._keepListScroll : nothing}>
        ${category.entities.map((id, index) => {
          const stateObj = this.hass?.states[id];
          const dead = !stateObj || UNAVAILABLE.has(stateObj.state);
          const on = !dead && this._isActive(domainOf(id), stateObj);
          const name = (stateObj?.attributes?.friendly_name as string | undefined) ?? id;
          return html`
            <div
              class="sheet-row ${dead ? "dead" : ""}"
              style=${`background: ${rowBackground}; --row-index: ${index};`}
              role=${dead ? nothing : "button"}
              tabindex=${dead ? nothing : "0"}
              aria-label=${dead ? nothing : name}
              aria-pressed=${dead ? nothing : String(on)}
              @click=${dead ? nothing : () => this._toggleOne(category, id)}
              @keydown=${dead ? nothing : (e: KeyboardEvent) => {
                if (e.target === e.currentTarget) {
                  activateOnKey(() => this._toggleOne(category, id))(e);
                }
              }}
            >
              <div
                class="sheet-icon"
                style=${`background: ${iconWell(on ? activeFill : idleFill)}; color: ${on ? activeInk : idleInk};`}
              >
                <ha-icon icon=${category.icon}></ha-icon>
              </div>
              <span class="sheet-name" title=${name}>${name}</span>
              <span
                class="sheet-state"
                style=${on ? `color: ${activeStateInk};` : ""}
                >${dead ? "—" : this._singleBadge(domainOf(id), stateObj!)}</span
              >
              <button
                class="sheet-info"
                aria-label=${`${openDetails}: ${name}`}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  this._moreInfo(id);
                }}
              >
                <ha-icon icon="mdi:information-outline"></ha-icon>
              </button>
            </div>
          `;
        })}
      </div>
      <div class="sheet-foot">
        <span class="sheet-hint">${this._t("room_pick_hint")}</span>
        <button class="sheet-action" @click=${() => this._setAll(category, false)}>
          ${this._t("room_turn_all_off")}
        </button>
        <button class="sheet-action" @click=${() => this._setAll(category, true)}>
          ${this._t("room_turn_all_on")}
        </button>
      </div>
    `;
  }

  // ---- rendering -----------------------------------------------------------

  /**
   * `folded_sensors`: what the folded card still says about the room, beside
   * its name — the temperature, and a window or door icon while one is open.
   * Closed windows say nothing here; the point is what needs a look.
   */
  /** The kinds `folded_sensors` asks for; empty when it is off or the card does not fold. */
  private _foldedKinds(): RoomFoldedSensor[] {
    const cfg = this._config;
    if (!cfg?.collapsible || !cfg.folded_sensors) return [];
    return Array.isArray(cfg.folded_sensors) ? cfg.folded_sensors : ROOM_FOLDED_DEFAULT;
  }

  /**
   * More than one kind asked for: the chip row itself stays out of the fold,
   * under the header, exactly as on the open card, and only the tiles fold.
   * Decided by the setting, not by what is open right now, so the row never
   * jumps between two places when a window opens.
   */
  private get _chipsOutsideFold(): boolean {
    return this._foldedKinds().length > 1;
  }

  /**
   * When `folded_sensors` lists its kinds, the row under the header holds
   * only those — folded or open, so it never changes as the card moves — and
   * the other chips sit inside the body and fold with it. Swapping chips in
   * the row the moment the card opened made it jump a line before the body
   * had started to grow. Windows and doors stay in the row only while one is
   * open, as beside the name. `true` keeps the whole row outside.
   */
  private _splitChips(chips: Chip[]): { outside: Chip[]; inside: Chip[] } {
    const asked = this._config?.folded_sensors;
    if (!Array.isArray(asked)) return { outside: chips, inside: [] };
    const keep = (c: Chip): boolean => {
      if (c.extra) return false;
      if (c.icon === "mdi:thermometer") return asked.includes("temperature");
      if (c.icon === "mdi:water-percent") return asked.includes("humidity");
      if (c.icon === "mdi:flash") return asked.includes("power");
      if (c.key === "windows" || c.key === "doors") return asked.includes(c.key) && !!c.color;
      return false;
    };
    return { outside: chips.filter(keep), inside: chips.filter((c) => !keep(c)) };
  }

  private _renderPeek(all: Chip[]): TemplateResult | typeof nothing {
    const chips = all.filter((c) => !c.extra);
    const kinds = this._foldedKinds();
    // One reading sits beside the name while folded; several are the chip row.
    if (kinds.length !== 1 || !this._folded) return nothing;
    const items: Array<{ key: string; icon: string; text?: string; color?: string; label: string }> = [];
    for (const kind of kinds) {
      if (kind === "temperature") {
        const temp = chips.find((c) => c.icon === "mdi:thermometer");
        // "21.4 °C" reads as "21.4°" at this size; the unit is plain from the icon.
        if (temp) items.push({ key: kind, icon: temp.icon, text: temp.text.replace(/\s*°\s*[CF]$/i, "°"), color: temp.color, label: temp.label ?? temp.text });
      } else if (kind === "humidity") {
        const hum = chips.find((c) => c.icon === "mdi:water-percent");
        if (hum) items.push({ key: kind, icon: hum.icon, text: hum.text.replace(/\s+%$/, "%"), label: hum.text });
      } else if (kind === "power") {
        // Only present above the threshold, as in the chip row.
        const power = chips.find((c) => c.icon === "mdi:flash");
        if (power) items.push({ key: kind, icon: power.icon, text: power.text, color: power.color, label: power.text });
      } else {
        // Windows and doors only while one is open: the point is what needs a look.
        const chip = chips.find((c) => c.key === kind);
        if (chip?.color) items.push({ key: kind, icon: chip.icon, text: chip.text, color: chip.color, label: chip.text });
      }
    }
    if (!items.length) return nothing;
    // Drawn as a chip of the open card — the same tint, ink and frame.
    return html`<div class="peek" aria-label=${items.map((i) => i.label).join(", ")}>
      ${items.map((i) => {
        const color = i.color ?? "var(--primary-text-color)";
        const background = tintOn(this, color, undefined, ROOM_CHIP_TINT);
        const style = `background: ${background}; color: ${foregroundOn(color, background, 4.5, this)};`;
        return html`<span class="chip peek-item" style=${style} title=${i.label}>
          <ha-icon icon=${i.icon}></ha-icon>${i.text ? html`<span>${i.text}</span>` : nothing}
        </span>`;
      })}
    </div>`;
  }

  private readonly _chipPresses = new Map<string, { chip: Chip; press: TapHold }>();

  /** One for each chip, kept between renders: a reading that changes must not end a hold. */
  private _chipPress(chip: Chip): TapHold {
    const key = `${chip.key}|${chip.extra ? "extra" : ""}`;
    let kept = this._chipPresses.get(key);
    if (!kept) {
      const own = { chip } as { chip: Chip; press: TapHold };
      own.press = new TapHold({
        onTap: () => this._chipAction(own.chip, "tap_action"),
        onHold: () => {
          fireHaptic(this, "medium");
          this._chipAction(own.chip, "hold_action");
        },
        hasHold: () => !!own.chip.actions?.hold_action && isActionable(own.chip.actions.hold_action),
      });
      this._chipPresses.set(key, (kept = own));
    }
    kept.chip = chip;
    return kept.press;
  }

  private _chipAction(chip: Chip, which: "tap_action" | "hold_action"): void {
    const action = chip.actions?.[which];
    if (action) handleAction(this, this.hass, action, action.action === "more-info" ? (action.entity ?? chip.entity) : chip.entity);
    else if (which === "tap_action") this._moreInfo(chip.entity);
  }

  private _renderChips(chips: Chip[]): TemplateResult | typeof nothing {
    if (chips.length === 0) return nothing;
    return html`
      <div class="chips">
        ${chips.map((chip) => {
          const color = chip.color ?? "var(--primary-text-color)";
          const background = tintOn(this, color, undefined, ROOM_CHIP_TINT);
          const style = `background: ${background}; color: ${foregroundOn(color, background, 4.5, this)};`;
          const body = html`${chip.icon
              ? html`<ha-icon icon=${chip.icon}></ha-icon>`
              : html`<ha-state-icon .hass=${this.hass} .stateObj=${this.hass?.states[chip.entity ?? ""]}></ha-state-icon>`}<span>${chip.text}</span>`;
          // A chip states a reading; the question it provokes is "since when".
          // Where exactly one entity is behind it, tapping opens that entity's
          // own dialog, which is where Home Assistant keeps the graph.
          const { tap_action: tap, hold_action: hold } = chip.actions ?? {};
          const canTap = tap ? isActionable(tap) : !!chip.entity;
          const canHold = !!hold && isActionable(hold);
          if (!canTap && !canHold) return html`<div class="chip" style=${style}>${body}</div>`;
          const open = (event: Event) => {
            // The chips sit inside the card body; nothing above them should
            // also react to a tap meant for one chip.
            event.stopPropagation();
            if (event.type === "click") press.click();
            else this._chipAction(chip, "tap_action");
          };
          const press = this._chipPress(chip);
          return html`
            <div
              class="chip tappable"
              style=${style}
              role="button"
              tabindex="0"
              aria-label=${chip.label ?? chip.text}
              title=${chip.label ?? nothing}
              @pointerdown=${press.down}
              @pointermove=${press.move}
              @pointerup=${press.up}
              @pointercancel=${press.up}
              @pointerleave=${press.up}
              @contextmenu=${(e: Event) => canHold && e.preventDefault()}
              @click=${open}
              @keydown=${activateOnKey(open)}
            >
              ${body}
            </div>
          `;
        })}
      </div>
    `;
  }

  private _renderTile(category: Category): TemplateResult {
    const dead = category.live.length === 0;
    // Only `tint` colours the whole tile; `badge` and `dot` mark a neutral one (#131).
    const tinted = category.active && category.activeStyle === "tint";
    const mark = category.active && (category.activeStyle === "badge" || category.activeStyle === "dot") ? category.activeStyle : undefined;
    const background = tinted
      ? tintOn(this, category.color, undefined, ROOM_TILE_TINT_ACTIVE)
      : tintOn(this, "var(--primary-text-color)", undefined, ROOM_TILE_TINT_IDLE);

    // An active category gets a solid well with chosen ink; an idle one a
    // neutral wash, so "on" is legible from across the room and "off" is quiet.
    const wellBackground = tinted
      ? fillColor(this, category.color, 3)
      : tintOn(this, "var(--primary-text-color)", undefined, ROOM_TILE_ICON_TINT_IDLE);
    // Wells turned off by the theme (#64): the solid well's dark ink would
    // sit on the tile itself, so an active glyph takes the accent instead.
    const wellInk = tinted
      ? iconWellsOff(this)
        ? foregroundColor(this, category.color)
        : inkOn(wellBackground, this)
      : foregroundOn("var(--primary-text-color)", wellBackground, 3, this);

    const opensDialog = this._opensPicker(category) && this._pickerMode(category) === "dialog";
    return html`
      <div
        class="tile ${tinted ? "on" : ""} ${dead ? "dead" : ""} ${this._config?.shape_by_state === true ? "shaped" : ""}"
        style=${`background: ${background};`}
        role=${dead ? nothing : "button"}
        tabindex=${dead ? nothing : "0"}
        aria-label=${`${category.name}: ${category.badge}`}
        aria-haspopup=${opensDialog ? "dialog" : nothing}
        @pointerdown=${dead ? nothing : () => this._onTilePointerDown(category)}
        @pointerup=${dead ? nothing : () => this._onTilePointerUp()}
        @pointercancel=${dead ? nothing : () => this._onTilePointerUp()}
        @click=${dead ? nothing : (e: Event) => this._onTileClick(category, e)}
        @keydown=${dead
          ? nothing
          : activateOnKey((e) => this._onTileClick(category, e))}
      >
        <div class="well" style=${`background: ${iconWell(wellBackground)}; color: ${wellInk};`}>
          <ha-icon icon=${category.icon}></ha-icon>
        </div>
        ${mark === "badge"
          ? html`<span class="tile-mark badge" style=${`background: ${fillColor(this, category.color, 3)}; color: ${inkOn(fillColor(this, category.color, 3), this)};`}
              ><ha-icon icon=${category.markIcon}></ha-icon
            ></span>`
          : mark === "dot"
            ? html`<span class="tile-mark dot" style=${`background: ${fillColor(this, category.color, 3)};`}></span>`
            : nothing}
        <div class="tile-name" title=${category.name}>${category.name}</div>
        ${category.badge === "" ? nothing : html`<div
          class="tile-badge"
          style=${tinted
            ? `color: ${foregroundOn(category.color, background, 4.5, this)};`
            : ""}
        >
          ${category.badge}
        </div>`}
      </div>
    `;
  }

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;

    const area = areaInfo(this.hass, cfg.area);
    const categories = this._categories();
    const chips = this._chips();
    const occupied = this._occupied();
    const presenceStyle = cfg.presence_style ?? "tint";
    const showPresence = presenceStyle !== "none" && !!this._presenceEntity();
    const tinted = occupied && showPresence && presenceStyle === "tint";

    const accent = resolveThemeColor(cfg.accent_color ?? DEFAULT_ROOM_ACCENT);
    const presenceColor = ROOM_PRESENCE_COLOR;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);

    const name = cfg.name ?? area?.name ?? cfg.area;
    const icon = cfg.icon ?? area?.icon ?? guessRoomIcon(name);
    // #43: the area's own picture, only when asked for and when there is one.
    const picture = cfg.area_picture ? cssUrl(area?.picture) : undefined;
    const pictureInIcon = cfg.area_picture === "icon" && !!picture;
    const banner = cfg.area_picture === "banner" && !!picture;
    // Manual leaves the body to the configured cards, so the summary line has
    // to describe those rather than the area's registry entries.
    const manual = this._manual;
    const activeDevices = manual
      ? this._manualActiveCount()
      : categories.reduce((sum, c) => sum + c.counted, 0);

    const countText =
      activeDevices === 0
        ? this._t("room_all_off")
        : activeDevices === 1
          ? this._t("room_device_active")
          : this._t("room_devices_active").replace("{n}", String(activeDevices));
    // On a card that folds, the count also sits in the pill that folds it.
    // `show_active_names` names what is on instead of counting it.
    const pillFold = !!cfg.collapsible;
    const names = cfg.show_active_names && activeDevices > 0 ? this._activeNames(categories).join(", ") : "";
    const lineText = names || countText;
    const subtitle =
      occupied && showPresence ? `${this._t("room_occupied")} · ${lineText}` : lineText;
    const pillText =
      activeDevices === 0 ? this._t("room_pill_off") : this._t("room_pill_on").replace("{n}", String(activeDevices));

    const surface = tinted
      ? tintOn(this, presenceColor, undefined, ROOM_PRESENCE_TINT)
      : "";
    const glass = cfg.glass_background !== false;
    const animated = shouldAnimate(cfg.animation);
    const painted = cardBackgroundCss
      ? cardBackgroundCss
      : surface
        ? glass
          ? `color-mix(in srgb, ${surface} 55%, transparent)`
          : surface
        : "";
    const inkSurface = cardBackgroundCss || surface || "var(--ha-card-background, var(--card-background-color))";

    const headerBackground = tintOn(this, occupied && showPresence ? presenceColor : accent, undefined, TINT.container);

    const cssVars = buildCssVars({
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "room-dot": fillColor(this, presenceColor, 3),
      "room-subtitle":
        occupied && showPresence
          ? foregroundOn(presenceColor, inkSurface, 4.5, this)
          : "var(--m3p-secondary-text, var(--secondary-text-color))",
      "room-action-bg": tintOn(this, accent, undefined, TINT.low),
      "room-action-ink": foregroundOn(accent, tintOn(this, accent, undefined, TINT.low), 4.5, this),
      "room-border": tinted
        ? tintOn(this, presenceColor, undefined, ROOM_PRESENCE_BORDER)
        : undefined,
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_ROOM_RADIUS, cfg.corners);

    // A configured `tap_action` takes the header over from the fold. It is the
    // presence of the option that decides, not whether it does anything:
    // `action: none` is how you say the header should be inert, and it would
    // not be inert if an unusable action quietly handed the fold back.
    const headerAction = cfg.tap_action;
    const headerTappable = headerAction ? isActionable(headerAction) : !!cfg.collapsible;
    // The chevron is a promise that the header folds the card. Once an action
    // is bound to the header that stops being true, so the chevron goes rather
    // than sitting there pointing at something that no longer happens.
    const showFoldArrow = !!cfg.collapsible && !headerAction;
    // An icon action that does nothing leaves the icon part of the header.
    const iconAction = !!cfg.icon_tap_action && isActionable(cfg.icon_tap_action);
    const peek = this._renderPeek(chips);
    const chipsOutside = this._chipsOutsideFold;
    // A block with nothing in it would still take the gap.
    const split = chipsOutside ? this._splitChips(chips) : { outside: [], inside: chips };
    const outsideChips = split.outside;

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${
            animated ? "" : "no-animations"
          } ${tinted ? "occupied" : ""}"
          style=${`border-radius: ${radius};${painted ? ` background: ${painted};` : ""}`}
        >
          ${banner
            ? html`<div
                class="banner ${headerTappable ? "tappable" : ""}"
                role="img"
                aria-label=${name}
                style=${`background-image: ${picture}; border-top-left-radius: ${radius}; border-top-right-radius: ${radius};`}
                @click=${headerTappable ? this._onHeaderTap : nothing}
              ></div>`
            : nothing}
          <div
            class="header m3-no-state ${headerTappable ? "tappable" : ""} ${pillFold ? "has-pill" : ""} ${peek === nothing ? "" : "has-peek"}"
            role=${headerTappable ? "button" : nothing}
            tabindex=${headerTappable ? "0" : nothing}
            aria-expanded=${showFoldArrow ? String(!this._folded) : nothing}
            @click=${headerTappable ? this._onHeaderTap : nothing}
            @keydown=${headerTappable ? activateOnKey(this._onHeaderTap) : nothing}
          >
            <div
              class="room-icon ${pictureInIcon ? "picture" : ""} ${iconAction ? "tappable" : ""}"
              role=${iconAction ? "button" : nothing}
              tabindex=${iconAction ? "0" : nothing}
              aria-label=${iconAction ? name : nothing}
              @click=${iconAction ? this._onIconTap : nothing}
              @keydown=${iconAction ? activateOnKey(this._onIconTap) : nothing}
            >
              <div
                class="room-well"
                m3-icon
                style=${pictureInIcon
                  ? `background-image: ${picture};`
                  : `background: ${iconWell(headerBackground)}; color: ${foregroundOn(occupied && showPresence ? presenceColor : accent, headerBackground, 3, this)};`}
              >
                ${pictureInIcon ? nothing : html`<ha-icon icon=${icon}></ha-icon>`}
              </div>
              ${occupied && showPresence ? html`<span class="dot"></span>` : nothing}
            </div>
            <div class="text">
              <div class="name" title=${name}>${name}</div>
              <div class="subtitle">${subtitle}</div>
            </div>
            ${peek}
            ${pillFold
              ? html`<button
                  class="fold-pill pill-toggle ${activeDevices > 0 ? "on" : ""}"
                  style=${(() => {
                    // The appliance cards' pill: the accent as a tint, the
                    // same on every card that shows its state this way.
                    const bg = tintOn(this, accent, undefined, STATUS_PILL_TINT);
                    return `background: ${bg}; color: ${foregroundOn(accent, bg, 4.5, this)};`;
                  })()}
                  aria-expanded=${String(!this._folded)}
                  aria-label=${`${name}: ${pillText}`}
                  @click=${this._toggleFold}
                >
                  <span class="pill-text">${pillText}</span>${renderPillChevron(this._folded)}
                </button>`
              : nothing}
          </div>
          ${outsideChips.length ? html`<div class="chips-outside">${this._renderChips(outsideChips)}</div>` : nothing}
          <div class="body" ?inert=${this._folded}>
            <div class="body-inner">
              ${this._renderChips(split.inside)}
              ${manual
                ? nothing
                : categories.length
                  ? html`<div class="grid">${categories.map((c) => this._renderTile(c))}</div>`
                  : html`<div class="empty">${this._t("room_empty")}</div>`}
              ${(() => {
                const visibleCards = this._cards.filter((_, i) =>
                  roomCardVisible(this.hass, cfg.cards?.[i]),
                );
                return visibleCards.length
                  ? html`<div
                      class="cards"
                      style=${`--room-card-columns: ${
                        cfg.cards_columns ?? DEFAULT_ROOM_CARD_COLUMNS
                      };`}
                    >
                      ${visibleCards}
                    </div>`
                  : manual && !cfg.cards?.length
                    ? html`<div class="empty">${this._t("room_manual_empty")}</div>`
                    : nothing;
              })()}
            </div>
          </div>
          ${this._sheet ? this._renderSheet(categories, animated, cardBackgroundCss) : nothing}
        </div>
      </ha-card>
    `;
  }

  static styles = [
    glassCardStyles,
    pillChevronStyles,
    css`
      /* No gap between the header and the body: the space above the chips is
         padding *inside* the folding box instead, so it collapses with it. A
         flex gap does not — it applies between items whatever their size — so
         switching it to 0 on fold made everything below the header jump up
         12px the instant the fold began, while the height was still animating.
         That jump is what read as broken. */
      .card-inner {
        gap: 0;
        position: relative;
        container: room-card / inline-size;
      }

      /* The nested cards stack like they would in a section, with the same
         gap the tiles use between rows. They bring their own backgrounds, so
         the room card adds nothing but the spacing. */
      /* A grid rather than a column: a row of buttons in a room card is the
         point of the thing, and one full-width button per row wastes the width
         the card already has. Entries that do not fit wrap, so a narrow card on
         a phone falls back to a single column on its own. */
      .cards {
        display: grid;
        grid-auto-rows: minmax(0, auto);
        grid-template-columns: repeat(
          var(--room-card-columns, 2),
          minmax(0, 1fr)
        );
        gap: 8px;
      }

      /* Only when both are present: tiles above, cards below. */
      .grid + .cards {
        margin-top: 8px;
      }

      .card-inner.occupied {
        border-color: var(--room-border, rgba(100, 100, 100, 0.25));
      }

      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .room-icon.tappable {
        cursor: pointer;
      }

      .room-icon {
        position: relative;
        flex-shrink: 0;
        width: ${ROOM_HEADER_ICON}px;
        height: ${ROOM_HEADER_ICON}px;
        border-radius: ${ROOM_HEADER_ICON_RADIUS}px;
        --mdc-icon-size: 28px;
      }

      /* The surface apart from the box: a shape (icon_shape) cuts it, and the
         presence dot at the corner stays whole. */
      .room-well {
        width: 100%;
        height: 100%;
        border-radius: inherit;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      /* area_picture: icon (#43). The photo fills the well; the presence dot
         still sits on its corner. */
      .room-icon.picture .room-well {
        background-size: cover;
        background-position: center;
      }

      /* area_picture: banner (#43). Edge to edge across the top, past the
         card's padding, fading into the card at its foot so the header below
         reads as part of the same card. */
      .banner {
        margin: calc(-1 * var(--m3-group-padding, 12px)) calc(-1 * var(--m3-group-padding, 12px)) 0;
        height: ${ROOM_BANNER_HEIGHT}px;
        background-size: cover;
        background-position: center;
        -webkit-mask-image: linear-gradient(to bottom, #000 60%, transparent);
        mask-image: linear-gradient(to bottom, #000 60%, transparent);
      }

      /* The picture is the first thing a finger goes for, so it does what the
         header does (the header keeps the keyboard focus for both). */
      .banner.tappable {
        cursor: pointer;
      }

      .dot {
        position: absolute;
        top: -2px;
        right: -2px;
        width: ${ROOM_DOT}px;
        height: ${ROOM_DOT}px;
        border-radius: 50%;
        background: var(--room-dot);
        animation: room-pulse ${unsafeCSS(ROOM_DOT_PULSE_MS)}ms ${EASING} infinite;
      }

      @keyframes room-pulse {
        0%,
        100% {
          transform: scale(1);
          opacity: 1;
        }
        50% {
          transform: scale(1.35);
          opacity: 0.55;
        }
      }

      .text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      /* With larger text the chip moves under the name rather than cut it. */
      .header.has-peek {
        flex-wrap: wrap;
      }
      .header.has-peek .text {
        flex-basis: calc(400px * max(0, var(--m3-font-scale, 1) - 1.1));
      }

      /* folded_sensors: the room at a glance beside its name while folded. */
      .peek {
        flex: 0 0 auto;
        display: flex;
        animation: room-peek-in 220ms ease-out;
      }
      /* folded_sensors with several kinds: the chip row out of the fold. The
         header has no gap below it (the body pads itself so its padding folds
         with it), so the row brings its own. */
      .chips-outside {
        padding-top: var(--m3-card-gap, 12px);
      }
      .peek .peek-item {
        height: ${ROOM_PEEK_CHIP_HEIGHT}px;
        padding: 0 9px;
        gap: 4px;
        white-space: nowrap;
        --mdc-icon-size: 14px;
      }
      @keyframes room-peek-in {
        from { opacity: 0; transform: translateX(4px); }
      }
      .no-animations .peek {
        animation: none;
      }

      .name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.2;
        color: var(--m3p-text, var(--primary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .subtitle {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--room-subtitle);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .chip {
        height: ${ROOM_CHIP_HEIGHT}px;
        border-radius: ${ROOM_CHIP_RADIUS}px;
        padding: 0 11px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        --mdc-icon-size: 15px;
      }

      /* A fixed, clipped box: ha-state-icon wraps an inline icon and would
         sit on the text's baseline otherwise. */
      .chip ha-state-icon {
        display: inline-flex;
        width: 15px;
        height: 15px;
        --ha-icon-display: flex;
      }

      /* A chip that opens something says so by answering a press. The ones
         with no single entity behind them — a summed power reading, a window
         chip over several sensors — stay plain, so a press that does nothing
         never looks like one that failed. */
      .chip.tappable {
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: transform 120ms ease-out;
      }

      .chip.tappable:active {
        transform: scale(0.94);
      }

      .no-animations .chip.tappable {
        transition: none;
      }

      .chip.tappable:focus-visible {
        outline: 2px solid currentColor;
        outline-offset: 2px;
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(${ROOM_TILE_MIN}px, 1fr));
        gap: ${ROOM_TILE_GAP}px;
      }

      .tile {
        position: relative;
        min-width: 0;
        padding: 10px 9px;
        border-radius: ${ROOM_TILE_RADIUS}px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        transition: border-radius ${unsafeCSS(ROOM_TILE_MORPH_MS)}ms ${EASING};
      }

      .tile[role="button"] {
        cursor: pointer;
      }

      /* active_style badge / dot (#131): a neutral tile, marked in the corner */
      .tile-mark {
        position: absolute;
        top: 8px;
        right: 8px;
        pointer-events: none;
      }
      .tile-mark.badge {
        display: grid;
        place-items: center;
        width: 22px;
        height: 22px;
        border-radius: 11px;
      }
      .tile-mark.badge ha-icon {
        --mdc-icon-size: 14px;
      }
      .tile-mark.dot {
        width: 10px;
        height: 10px;
        border-radius: 5px;
      }

      .tile[role="button"]:active {
        border-radius: ${ROOM_TILE_RADIUS_ACTIVE}px;
      }

      .tile:focus-visible {
        outline: 2px solid var(--m3p-text, var(--primary-text-color));
        outline-offset: -2px;
      }

      .tile.dead {
        opacity: 0.4;
      }

      /* shape_by_state: an idle tile rounds out and its well is a circle; an
         active one keeps its corners and its squircle well. */
      .tile.shaped:not(.on) {
        border-radius: ${SHAPE_OFF_TILE_RADIUS}px;
      }
      .tile.shaped:not(.on) .well {
        border-radius: 50%;
      }
      .tile.shaped .well {
        transition: border-radius ${unsafeCSS(ROOM_TILE_MORPH_MS)}ms ${EASING};
      }
      /* The press still squeezes the corners, idle or not. */
      .tile.shaped[role="button"]:active {
        border-radius: ${ROOM_TILE_RADIUS_ACTIVE}px;
      }

      .well {
        width: ${ROOM_TILE_ICON}px;
        height: ${ROOM_TILE_ICON}px;
        border-radius: ${ROOM_TILE_ICON_RADIUS}px;
        display: flex;
        align-items: center;
        justify-content: center;
        --mdc-icon-size: 20px;
      }

      .tile-name {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 500;
        color: var(--m3p-text, var(--primary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .tile-badge {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.6, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .tile.on .tile-badge {
        opacity: 1;
        font-weight: 600;
      }

      .empty {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        opacity: max(0.6, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }



      /* ---- folding ---- */

      .header.tappable {
        cursor: pointer;
      }

      .header:focus-visible {
        outline: 2px solid var(--m3p-text, var(--primary-text-color));
        outline-offset: 2px;
        border-radius: 8px;
      }

      .fold {
        flex-shrink: 0;
        width: ${ROOM_ARROW}px;
        height: ${ROOM_ARROW}px;
        border-radius: ${ROOM_ARROW_RADIUS}px;
        display: flex;
        align-items: center;
        justify-content: center;
        --mdc-icon-size: 18px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }

      .fold ha-icon {
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }

      .fold.folded {
        border-radius: ${ROOM_ARROW_RADIUS_FOLDED}px;
      }

      .fold.folded ha-icon {
        transform: rotate(-90deg);
      }

      /* The height is set in pixels from _applyFold; this only says how it
         moves. Nothing here can be a percentage or a keyword: the card's height
         comes from its content, so there is no definite height for CSS alone to
         animate against. */
      /* The count and the fold in one, drawn as every status pill is: the
         appliance cards' size, tint and type. */
      .fold-pill {
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        height: ${unsafeCSS(APPLIANCE_PILL_HEIGHT)}px;
        padding: 0 10px 0 12px;
        border-radius: ${unsafeCSS(APPLIANCE_PILL_RADIUS)}px;
        line-height: 1;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        background: color-mix(in srgb, var(--m3p-secondary-text, var(--secondary-text-color)) 14%, transparent);
      }

      /* A half-width slot on a phone (#43): the 56px well and the pill beside
         the name left the name no room at all. The well drops to the frame's
         44px and the pill moves under the name, in place of the subtitle it
         repeats, so the name has the row to itself. */
      @container room-card (max-width: ${unsafeCSS(ROOM_NARROW_WIDTH)}px) {
        .header.has-pill {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr);
          grid-template-areas: "icon name" "icon pill";
          column-gap: 10px;
          row-gap: 4px;
        }
        .header.has-pill .text {
          display: contents;
        }
        .header.has-pill .room-icon {
          grid-area: icon;
        }
        .header.has-pill .name {
          grid-area: name;
          align-self: end;
        }
        .header.has-pill .subtitle {
          display: none;
        }
        .header.has-pill .fold-pill {
          grid-area: pill;
          justify-self: start;
          align-self: start;
          max-width: 100%;
        }
        /* Narrow: no room beside the name, so the chips take a line of their
           own under the whole header, side by side across the card. */
        .header.has-pill.has-peek {
          grid-template-areas: "icon name" "icon pill" "peek peek";
        }
        .header.has-pill .peek {
          grid-area: peek;
          justify-self: start;
          display: flex;
          flex-wrap: wrap;
          margin-top: 4px;
        }
        .room-icon {
          width: ${unsafeCSS(ROOM_HEADER_ICON_NARROW)}px;
          height: ${unsafeCSS(ROOM_HEADER_ICON_NARROW)}px;
          border-radius: ${unsafeCSS(ROOM_HEADER_ICON_RADIUS_NARROW)}px;
          --mdc-icon-size: 24px;
        }
        .header {
          gap: 10px;
        }
      }

      .body {
        overflow: hidden;
        min-height: 0;
        transition: ${unsafeCSS(springTransition(["height"], "default-spatial"))};
      }

      .body-inner {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-top: 12px;
      }

      .no-animations .body,
      .no-animations .fold,
      .no-animations .fold ha-icon {
        transition: none;
      }

      /* ---- device picker ---- */

      .scrim {
        position: absolute;
        inset: 0;
        z-index: 5;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding: 8px;
        background: rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(3px);
        -webkit-backdrop-filter: blur(3px);
        animation: sheet-fade ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING} both;
      }

      .scrim.closing {
        animation: sheet-fade ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING} reverse both;
      }

      .sheet {
        width: 100%;
        /* Bounded by the card, not the viewport: 60vh let a five-device list
           grow 160px taller than the card it lives in, and since the card
           clips its overflow the sheet's whole header — the close button with
           it — was cut off above the top edge. A picker you cannot close is
           worse than no picker. */
        max-height: min(100%, ${ROOM_SHEET_MAX_HEIGHT}vh);
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 14px;
        border-radius: ${ROOM_SHEET_RADIUS}px;
        /* Two layers, for the same reason the calendar card's dialog needs
           them: the theme's card colour is translucent under a glass theme, by
           design, and a see-through panel over the tiles it rose out of is
           unreadable. The colour is kept as an image over an opaque base. */
        background-color: var(--primary-background-color, #1c1c1c);
        background-image: linear-gradient(
          var(--ha-card-background, var(--card-background-color, transparent)),
          var(--ha-card-background, var(--card-background-color, transparent))
        );
        transform-origin: bottom center;
        animation: sheet-rise ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING} both;
      }

      .sheet.closing {
        animation: sheet-rise ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING} reverse both;
      }

      @keyframes sheet-fade {
        from {
          opacity: 0;
        }
      }

      @keyframes sheet-rise {
        from {
          /* Grows out of the tile rather than sliding in from nowhere: the
             scale is what ties the sheet to the thing that was tapped. */
          transform: translateY(16px) scale(0.96);
          opacity: 0;
        }
      }

      /* The rows arrive one after another, which reads as a list assembling
         itself instead of a block appearing. 26ms is short enough that the
         whole run is over before the sheet has settled. */
      @keyframes sheet-row-in {
        from {
          transform: translateY(10px);
          opacity: 0;
        }
      }

      .sheet-head {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .sheet-title {
        flex: 1;
        min-width: 0;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--m3p-text, var(--primary-text-color));
      }

      .sheet-close,
      .sheet-info {
        flex-shrink: 0;
        width: 30px;
        height: 30px;
        border: none;
        border-radius: 15px;
        background: transparent;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .sheet-close {
        background: var(--room-action-bg);
        color: var(--room-action-ink);
        transition:
          transform ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING},
          border-radius ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING},
          opacity ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING};
      }

      /* The circle squares off under the finger, the house idiom for a press. */
      .sheet-close:active {
        border-radius: 8px;
        transform: scale(0.9);
      }

      /* On the way out it turns a quarter and leaves with the sheet, so the
         thing that was pressed is visibly the thing that closed it. */
      .sheet.closing .sheet-close {
        transform: rotate(90deg) scale(0.8);
        border-radius: 8px;
        opacity: 0;
      }

      .sheet-close:focus-visible,
      .sheet-info:focus-visible {
        outline: 2px solid var(--m3p-text, var(--primary-text-color));
        outline-offset: 2px;
      }

      /* The grab bar says "sheet" before anything is read, and gives the
         header a second, wider target on the way to the close button. */
      .sheet-grip {
        align-self: center;
        width: 32px;
        height: 4px;
        border-radius: 2px;
        background: var(--m3h-grip, currentColor);
        opacity: 0.25;
        flex-shrink: 0;
      }

      /* Slotted content keeps the card's handlers and styles. Only the list
         shrinks and scrolls, leaving close and bulk actions visible. */
      .category-picker {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-height: 0;
        color: var(--m3p-text, var(--primary-text-color));
      }
      .category-picker .sheet-head,
      .category-picker .sheet-foot {
        flex-shrink: 0;
      }
      .category-picker .sheet-title {
        font-size: calc(18px * var(--m3-font-scale, 1));
      }
      .category-picker .sheet-close {
        width: ${DETAIL_BUTTON_SIZE}px;
        height: ${DETAIL_BUTTON_SIZE}px;
        border-radius: ${DETAIL_CLOSE_RADIUS}px;
      }

      .sheet-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow-y: auto;
        scrollbar-width: thin;
        scrollbar-color: color-mix(in srgb, var(--primary-text-color) 30%, transparent) transparent;
        /* Without this a flex child refuses to shrink below its content, so
           the list pushes the sheet past its max-height instead of scrolling —
           which is how the header ended up outside the card. */
        min-height: 0;
        overscroll-behavior: contain;
      }

      .sheet-row {
        flex-shrink: 0;
        height: ${ROOM_SHEET_ROW_HEIGHT}px;
        border-radius: ${ROOM_SHEET_ROW_RADIUS}px;
        padding: 0 6px 0 10px;
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        transition: border-radius ${unsafeCSS(ROOM_TILE_MORPH_MS)}ms ${EASING};
      }

      .sheet .sheet-row {
        animation: sheet-row-in ${unsafeCSS(ROOM_SHEET_MS)}ms ${EASING} both;
        animation-delay: calc(var(--row-index, 0) * 26ms);
      }

      /* On the way out the rows leave together — staggering an exit only makes
         the dismissal feel slow. */
      .sheet.closing .sheet-row {
        animation: none;
      }

      .sheet-row[role="button"] {
        cursor: pointer;
      }

      .sheet-row[role="button"]:active {
        border-radius: ${ROOM_TILE_RADIUS_ACTIVE}px;
      }

      .sheet-row:focus-visible {
        outline: 2px solid var(--m3p-text, var(--primary-text-color));
        outline-offset: -2px;
      }

      .sheet-row.dead {
        opacity: 0.4;
      }

      .sheet-icon {
        flex-shrink: 0;
        width: ${ROOM_SHEET_ICON}px;
        height: ${ROOM_SHEET_ICON}px;
        border-radius: ${ROOM_SHEET_ICON_RADIUS}px;
        display: flex;
        align-items: center;
        justify-content: center;
        --mdc-icon-size: 18px;
      }

      .sheet-name {
        flex: 1;
        min-width: 0;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 500;
        color: var(--m3p-text, var(--primary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .sheet-state {
        flex-shrink: 0;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .sheet-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .scrim .sheet:focus {
        outline: none;
      }

      .sheet-hint {
        /* Beside the buttons at the normal size, on a line of its own above it. */
        flex: 1 1 min(100%, calc(90px + 1800px * max(0, var(--m3-font-scale, 1) - 1)));
        min-width: 0;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.5, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        overflow: hidden;
        line-height: 1.3;
      }

      .sheet-action {
        flex-shrink: 0;
        height: 32px;
        padding: 0 14px;
        border: none;
        border-radius: 16px;
        background: var(--room-action-bg);
        color: var(--room-action-ink);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-family: inherit;
        cursor: pointer;
      }

      .no-animations .scrim,
      .no-animations .sheet,
      .no-animations .sheet-row {
        animation: none;
      }

      .no-animations .sheet-close,
      .no-animations .category-picker .sheet-row {
        transition: none;
      }

      .no-animations .dot {
        animation: none;
      }

      .no-animations .tile {
        transition: none;
      }
    `,
  ];
}

/** The room's own picker and handlers, inside the shared viewport-level modal. */
@customElement("m3-room-category-sheet")
class M3RoomCategorySheet extends M3SheetBase {
  @property({ attribute: false }) public heading = "";
  @property({ attribute: false }) public surfaceStyle = "";
  @property({ attribute: false }) public onClosed?: () => void;

  public open(opener?: HTMLElement): void {
    this.present(opener);
  }

  protected updated(): void {
    this._dialog?.setAttribute("aria-label", this.heading);
  }

  protected sheetStyle(): string {
    return this.surfaceStyle;
  }

  protected closed(): void {
    this.onClosed?.();
  }

  protected renderContent() {
    return html`<slot></slot>`;
  }

  static styles = [
    M3SheetBase.styles,
    css`
      .body {
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      slot {
        display: contents;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-room-card": M3RoomCard;
    "m3-room-category-sheet": M3RoomCategorySheet;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-room-card",
  name: "M3 Room Card",
  description:
    "A room's hub: finds every kind of device in the area and shows climate, presence and quick switches.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
