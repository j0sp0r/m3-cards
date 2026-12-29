import { TINT } from "./shared/tokens";
import { LitElement, html, svg, css, nothing, unsafeCSS } from "lit";
import { safeImageUrl } from "./shared/css-safe";
import { loadNavTemplate } from "./shared/nav-template";
import type { PropertyValues, TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HaActionConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3NavCardConfig,
  NavBadgeConfig,
  NavBadgeStyle,
  NavItemConfig,
  NavLabelPosition,
  NavMarkerMotion,
  NavPageTransition,
  NavActionMenuEntry,
  NavSheetItem,
  NavLabelVisibility,
  NavLayoutConfig,
  NavPosition,
  NavVariant,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_NAV_COLOR,
  DEFAULT_NAV_ICON,
  NAV_AUTOHIDE_MS,
  NAV_MINI_MENU_GAP,
  NAV_MINI_MIN_WIDTH,
  NAV_MINI_TRACK_GAP,
  NAV_MINI_PLAY_SIZE,
  NAV_MINI_PLAY_RADIUS_PLAYING,
  NAV_MINI_PLAY_RADIUS_PRESSED,
  MEDIA_ICON_MORPH_MS,
  MEDIA_PLAY_PENDING_MS,
  NAV_MINI_WAVE_HEIGHT,
  NAV_MINI_WAVE_AMPLITUDE,
  NAV_MINI_WAVELENGTH,
  NAV_MINI_TITLE_HOLD_MS,
  NAV_MINI_TITLE_END_HOLD_MS,
  NAV_MINI_TITLE_SPEED,
  NAV_MINI_SWIPE_COMMIT,
  NAV_MINI_SWIPE_IN_PX,
  NAV_MINI_SWIPE_OUT_MS,
  NAV_MINI_SWIPE_RESIST,
  NAV_MINI_SWIPE_SLOP,
  NAV_MINI_DOCK_MAX_WIDTH,
  NAV_MINI_SQUEEZE_MS,
  NAV_AUTOHIDE_THRESHOLD_PX,
  NAV_BADGE_DOT,
  NAV_BADGE_FONT,
  NAV_BADGE_HEIGHT,
  NAV_BADGE_PADDING,
  NAV_BADGE_RADIUS,
  NAV_BAR_GAP,
  NAV_BAR_HEIGHT,
  NAV_BAR_PADDING,
  NAV_DEFAULT_BREAKPOINT,
  NAV_FLOAT_INSET,
  NAV_BAR_RADIUS,
  NAV_SHEET_RADIUS,
  NAV_STUB_BAR_ITEMS,
  NAV_STUB_MENU_ITEMS,
  NAV_ITEM_GLYPH,
  NAV_ITEM_HEIGHT,
  NAV_ITEM_INACTIVE_OPACITY,
  NAV_ITEM_LABEL_SIZE,
  NAV_ITEM_LABEL_SIZE_BESIDE,
  NAV_ITEM_MIN_WIDTH,
  NAV_INDICATOR_HEIGHT,
  NAV_INDICATOR_RADIUS,
  NAV_SIDE_PADDING,
  NAV_ICON_SIDE_PADDING,
  NAV_DOCK_MIN_INSET,
  NAV_DOCK_MAX_DEPTH,
  NAV_INDICATOR_RADIUS_ACTIVE,
  NAV_INDICATOR_WIDTH,
  NAV_ITEM_RADIUS,
  NAV_ITEM_RADIUS_ACTIVE,
  NAV_ITEM_TINT,
  NAV_PRESS_MS,
  NAV_MARKER_SLIDE_MS,
  NAV_MARKER_STRETCH_MS,
  NAV_MARKER_STRETCH_REACH,
  NAV_HANDOFF_MAX_MS,
  NAV_REPEAT_MS,
  NAV_SELF_NAV_MS,
  NAV_ARRIVAL_QUIET_MS,
  SWIPE_GOING_PX,
  SWIPE_SETTLE_MS,
  SWIPE_ICON_FADE_MS,
  NAV_PAGE_FADE_MS,
  NAV_PAGE_SLIDE_PX,
  NAV_PAGE_OUT_SHARE,
  NAV_SEGMENT_HEIGHT,
  NAV_SEGMENT_ITEM_RADIUS,
  NAV_SEGMENT_PADDING,
  NAV_SEGMENT_RADIUS,
  NAV_SHEET_ACTION_RADIUS,
  NAV_SHEET_ACTION_SIZE,
  NAV_SHEET_DEFAULT_MAX_VH,
  NAV_SHEET_HANDLE_HEIGHT,
  NAV_SHEET_HANDLE_OPACITY,
  NAV_SHEET_HANDLE_PADDING,
  NAV_SHEET_HANDLE_RADIUS,
  NAV_SHEET_HANDLE_WIDTH,
  NAV_SHEET_SETTLE_MS,
  NAV_SHEET_TITLE_SIZE,
  NAV_SHORT_VIEWPORT_MAX_VH,
  NAV_SHORT_VIEWPORT_PX,
  NAV_SIZE_MAX,
  NAV_SIZE_MIN,
  NAV_SUBMENU_MIN_WIDTH,
  NAV_SUBMENU_TILE_WIDTH,
  NAV_SUBMENU_TILE_GAP,
  NAV_SUBMENU_OUT_MS,
  NAV_SUBMENU_PADDING,
  NAV_SUBMENU_RADIUS,
  NAV_SUBMENU_ROW_HEIGHT,
  NAV_SUBMENU_ROW_RADIUS,
  NAV_SUBMENU_TINT,
  NAV_MENU_GAP,
  NAV_MENU_ROW_HEIGHT,
  NAV_MENU_ROW_RADIUS,
  NAV_MENU_GLYPH,
  NAV_MENU_TINT,
  NAV_MENU_GLYPH_TINT,
  NAV_MENU_STAGGER_MS,
  NAV_BUBBLE_SQUARE_RADIUS,
  NAV_MENU_OUT_MS,
  NAV_MENU_RISE,
  NAV_MENU_SCRIM_OPACITY,
  NAV_MENU_MAX_WIDTH,
  NAV_Z_INDEX,
} from "./const";
import {
  dashboardViews,
  viewPath,
  type LovelaceViewLike,
} from "./shared/dashboard-views";
import { localize, TRANSLATIONS_LOADED_EVENT, type TranslationKey, localizeCount } from "./localize";
import { STANDARD_EASING, shouldAnimate } from "./shared/animation";
import { spring, springTransition } from "./shared/motion";
import { activateOnKey } from "./shared/a11y";
import { handleAction, isActionable } from "./shared/actions";
import {
  buildCssVars,
  fillColor,
  foregroundOn,
  inkOn,
  resolveCommonColors,
  foregroundColor,
  resolveThemeColor,
  tintInk,
  tintOn,
} from "./shared/color-config";
import { hassChangeMatters } from "./shared/should-update";
import { readCollapsed, writeCollapsed, type CollapseTarget } from "./shared/collapse-state";
import { createCards, updateCardsHass } from "./shared/card-helpers";
import { SheetGesture } from "./shared/sheet-gesture";
import {
  TemplateSubManager,
  isTemplate,
  templateTruthy,
  type TemplateSubscription,
} from "./shared/template-sub";
import { TapHold, fireHaptic } from "./shared/tap-hold";
import { SWIPE_PLUGIN_SKIP, stopSwipe } from "./shared/swipe";
import { SliderIntent, capturePointer } from "./shared/slider-intent";
import {
  swipeOutcome,
  swipeShown,
  slideToPage,
  slideIn,
  setSlideDuration,
  SLIDE_IN_MS,
  holdViewTransitions,
  noteNavArrival,
  type SwipeDirection,
} from "./shared/nav-swipe";
import { iconWell } from "./shared/icon-well";
import { closeSheetOf, forwardHassToSheet, openDetailSheetFor } from "./shared/entity-detail";
import { openDropdownMenu } from "./shared/dropdown-menu";
import type { M3PopupSheet } from "./shared/popup-sheet";
import "./shared/popup-sheet";
import "./shared/tv-pager";
import { syncTextSlide } from "./shared/text-slide";
import { pressPulse } from "./shared/press-pulse";
import type { M3TvPager } from "./shared/tv-pager";

/** The remote card as the remote sheet drives it: made by tag, so no type import. */
type RemoteCardElement = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };
import {
  mediaBarCandidates,
  mediaBarConfig,
  mediaBarPlayer,
  mediaBarRemote,
  mediaBarText,
  mediaProgress,
  pausedRule,
  pausedUntil,
  runningPlayers,
  tvApp,
} from "./shared/nav-media-bar";
import { inCardDialog } from "./shared/picker-tile";

const EASING = unsafeCSS(STANDARD_EASING);

const SHEET_STORAGE_PREFIX = "m3-nav-sheet";

console.info(
  `%c M3-NAV-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/**
 * Every connected sheet-variant card on the page, in the order they connected.
 *
 * Only the first one docks to the screen. Two fixed sheets would sit on top of
 * each other with no way to tell which handle belongs to which, so the later
 * ones render inline in the card flow instead — and the editor says so, since
 * that is where someone can see and fix it.
 */
// Touch and mouse both, because the swipe plugins listen for both: a mouse
// drag on a desktop dashboard scrolls the bar just as a finger does.
//
// The end of a gesture is in the list for a subtler reason. hass-swipe-navigation
// decides on touchend, and its handler takes no event — it reads only the start
// and movement it recorded earlier. Shielding the start but not the end left it
// deciding a gesture on the bar using coordinates from some earlier touch
// elsewhere on the page, and navigating one view sideways on the strength of it:
// the box that flashed on the entry next to the one that was tapped.
const SWIPE_EVENTS = [
  "touchstart",
  "touchmove",
  "touchend",
  "touchcancel",
  "mousedown",
  "mousemove",
  "mouseup",
] as const;

/**
 * Last scroll offset of a bar, per set of entries. Module scope on purpose:
 * the point is that the bar on the next page picks up where the one on this
 * page left off, and they are different elements in different views.
 */
/**
 * Sets how long the page cross-fade runs.
 *
 * A view transition animates `::view-transition-old(root)` and its twin, which
 * live on the document root and cannot be reached from inside a shadow root —
 * so this is the one thing the card has to write into the page itself. One
 * element, rewritten in place, never more than one.
 */
function setPageFadeDuration(ms: number, mode: NavPageTransition): void {
  const id = "m3-nav-page-fade";
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = id;
    document.head.appendChild(style);
  }
  if (mode !== "up") {
    style.textContent =
      `::view-transition-old(root), ::view-transition-new(root) {` +
      ` animation-duration: ${ms}ms; }`;
    return;
  }
  // Material's fade-through, written out rather than left to the browser's
  // cross-fade. Two pages that share a wallpaper and a navigation bar look the
  // same while they dissolve into one another, so the change reads as a jump
  // however long it takes. The glide is what makes it legible, and the old page
  // is gone before the new one starts rather than washing out over it. The
  // offset is small on purpose: this is a page appearing, not a page arriving
  // from somewhere else.
  const out = Math.round(ms * NAV_PAGE_OUT_SHARE);
  style.textContent = `
@keyframes m3-nav-page-out { to { opacity: 0; } }
@keyframes m3-nav-page-in {
  from { opacity: 0; transform: translateY(${NAV_PAGE_SLIDE_PX}px); }
}
::view-transition-old(root) {
  animation: ${out}ms cubic-bezier(0.4, 0, 1, 1) both m3-nav-page-out;
}
::view-transition-new(root) {
  animation: ${ms}ms cubic-bezier(0.05, 0.7, 0.1, 1) ${out}ms both m3-nav-page-in;
}`;
}


const barScrollMemory = new Map<string, number>();

const connectedSheets = new Set<M3NavCard>();

/**
 * Where the pill was drawn, on screen, when the bar last handed the page
 * over. Each view has a bar of its own, and the new one places its pill
 * without moving — so a spring or stretch begun on the old bar was cut off at
 * the change of page, and only a menu page (which keeps the bar up longer)
 * showed it. The new bar continues from here instead, if it is fresh.
 */
let markerHandoff:
  | {
      left: number;
      top: number;
      width: number;
      height: number;
      at: number;
      /** Where each entry's icon and label stood, by `index:glyph|label`. */
      parts: Map<string, number>;
    }
  | undefined;

/**
 * When this card last sent the page somewhere itself — so a change of page it
 * hears of within a moment is its own, and any other came from elsewhere (a
 * dashboard swipe plugin, a link).
 */
let selfNavAt = 0;
/** A page change from elsewhere that the arriving bar should slide in. */
let foreignSlide: { direction: SwipeDirection; at: number } | undefined;
/**
 * Where the page was and is, kept apart from any bar: a bar's own path can
 * already be the new one when the change reaches it. Listeners on `window`
 * itself run in the order they were added, capture or not, so this may hear
 * of a change before or after the bar does — `pageCameFrom` sorts that out.
 */
// Read on load, and the bundle also loads outside a browser (the unit tests
// import it whole), where there is no `location`.
const pathOnLoad = typeof location === "undefined" ? "" : location.pathname;
let pathNow = pathOnLoad;
let pathBefore = pathOnLoad;
/** The event that last changed the path, to tell it from a change of hash. */
let pathChangedBy: Event | undefined;
const notePath = (e?: Event): void => {
  if (location.pathname === pathNow) return;
  pathBefore = pathNow;
  pathNow = location.pathname;
  pathChangedBy = e;
};
/** The page the current change of page left. */
function pageCameFrom(): string {
  return pathNow === location.pathname ? pathBefore : pathNow;
}
/**
 * Whether `e` moved to another page, rather than only changing the hash (a
 * button opening a popup at `#lights`). Before `notePath` has heard of it the
 * path still differs; after, this event is the one that changed it.
 */
function changedPage(e: Event): boolean {
  return pathNow !== location.pathname || pathChangedBy === e;
}
if (typeof window !== "undefined") {
  window.addEventListener("location-changed", notePath);
  window.addEventListener("popstate", notePath);
}

/** An entry's icon or label, keyed the same on both bars. */
function partKey(part: HTMLElement): string | undefined {
  const index = (part.parentElement as HTMLElement | null)?.dataset.index;
  if (index === undefined) return undefined;
  return `${index}:${part.classList.contains("glyph") ? "glyph" : "label"}`;
}

/** The editor frame names the variant, using the editor's own wording for it. */
const VARIANT_LABEL_KEYS: Record<NavVariant, TranslationKey> = {
  header: "editor_nav_style_header",
  footer: "editor_nav_style_footer",
  segmented: "editor_nav_style_segmented",
  floating: "editor_nav_style_floating",
  sheet: "editor_nav_style_sheet",
};

/** An entry after its templates have been rendered and its state resolved. */
interface ResolvedItem {
  index: number;
  config: NavItemConfig;
  name: string;
  icon: string;
  /** A checked image URL from `picture`, drawn round instead of the icon. */
  picture?: string;
  color: string;
  disabled: boolean;
  active: boolean;
  badge?: { text: string; dot: boolean; color: string };
}

/**
 * Where Home Assistant's dashboard header ends, in viewport pixels, or 0 when
 * there is none to keep clear of: not found, hidden (kiosk-mode), or scrolled
 * out of sight. Found by walking up from the card to the dashboard's root,
 * crossing shadow boundaries; nothing is changed on the way.
 */
function haHeaderBottom(from: Element): number {
  let node: Node | null = from;
  for (let depth = 0; depth < NAV_DOCK_MAX_DEPTH && node; depth++) {
    const root = node.getRootNode();
    if (!(root instanceof ShadowRoot)) return 0;
    if (root.host.localName === "hui-root") {
      const header = root.querySelector<HTMLElement>(".header");
      if (!header || getComputedStyle(header).display === "none") return 0;
      const rect = header.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > 0 ? Math.round(rect.bottom) : 0;
    }
    node = root.host;
  }
  return 0;
}

/**
 * The window's width without its scrollbar. `innerWidth` counts a classic
 * scrollbar (Windows, Linux), so the page itself looked narrower than the
 * window and was taken for the content area: the bar centered on the page,
 * sidebar and all (#243).
 */
const viewportWidth = (): number => document.documentElement?.clientWidth || window.innerWidth;

/** The Lovelace view this card is in: sections, masonry, panel or sidebar. */
function viewHost(from: Element): HTMLElement | undefined {
  let node: Node | null = from;
  for (let depth = 0; depth < NAV_DOCK_MAX_DEPTH && node; depth++) {
    const host = (node.getRootNode() as ShadowRoot).host as HTMLElement | undefined;
    if (!host) return undefined;
    if (/^hui-.+-view$/.test(host.localName)) return host;
    node = host;
  }
  return undefined;
}

/**
 * Scrolls a bar wider than its box by the least that brings `item` fully
 * into view, with a little air, or leaves it exactly where it is.
 */
function scrollIntoBar(bar: HTMLElement, item: HTMLElement): void {
  const barBox = bar.getBoundingClientRect();
  const itemBox = item.getBoundingClientRect();
  // A little air, so the entry does not end up flush against the edge
  // looking like it was cut off.
  const margin = NAV_BAR_GAP * 2;
  const overLeft = barBox.left - itemBox.left + margin;
  const overRight = itemBox.right - barBox.right + margin;

  let delta = 0;
  if (overLeft > 0) delta = -overLeft;
  else if (overRight > 0) delta = overRight;
  else return; // already fully in view: leave the bar exactly where it is

  const max = bar.scrollWidth - bar.clientWidth;
  const left = Math.max(0, Math.min(max, bar.scrollLeft + delta));
  if (Math.abs(left - bar.scrollLeft) < 1) return;
  bar.scrollLeft = left;
}

interface SwipeNeighbour {
  index: number;
  path: string;
  /** From the active entry's middle to this one's, as the bar stands. */
  distance: number;
  /**
   * How far the pill's middle moves to where it will be, either way: on a bar
   * that scrolls to bring this entry in, it may hardly move at all.
   */
  shift: number;
  /** The pill's width there. */
  width: number;
  /** Where the entry's icon and label will start, in viewport px. */
  glyphLeft?: number;
  labelLeft?: number;
  /** The label's type once active. */
  labelFont?: { size: string; weight: string };
  /** Where every entry's icon and label will start (`<index>:glyph|label`). */
  parts: Map<string, number>;
}

/**
 * The strip's wave, one unbroken line long enough for any strip and one
 * wavelength to spare, so sliding it by a wavelength never shows an end.
 * Tiling a short piece left seams that read as gaps in the line.
 */
const MINI_WAVE_LENGTH = 1200;
const MINI_WAVE_PATH = (() => {
  const mid = NAV_MINI_WAVE_HEIGHT / 2;
  const half = NAV_MINI_WAVELENGTH / 2;
  let d = `M0 ${mid} q${half / 2} ${-NAV_MINI_WAVE_AMPLITUDE * 2} ${half} 0`;
  for (let x = half; x < MINI_WAVE_LENGTH + NAV_MINI_WAVELENGTH; x += half) d += ` t${half} 0`;
  return d;
})();

/** The strip's played part: its left `p` of the track. */
function playedClip(p: number): string {
  return `inset(0 ${((1 - p) * 100).toFixed(3)}% 0 0)`;
}

/** The rest of the track, a small gap after the played part as in M3's own progress. */
function restClip(p: number): string {
  return `inset(0 0 0 calc(${(p * 100).toFixed(3)}% + ${NAV_MINI_TRACK_GAP}px))`;
}

@customElement("m3-nav-card")
export class M3NavCard extends LitElement implements LovelaceCard {
  private _hass?: HomeAssistant;

  /**
   * Written as an accessor rather than a plain property because two things
   * have to happen on every assignment, not on every render.
   *
   * `shouldUpdate` filters most ticks away — that is the whole point of it —
   * and everything downstream of a filtered tick never runs. The cards inside
   * the drawer take their data from a `hass` set on them from outside, so
   * pushing it from the render path starved them: they rendered once, empty,
   * and stayed that way. Same for the template manager's connection.
   */
  @property({ attribute: false })
  public get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  public set hass(value: HomeAssistant | undefined) {
    const previous = this._hass;
    this._hass = value;
    this._templates?.updateHass(value);
    updateCardsHass(this._sheetCards, value);
    // The mini player's sheet (shared/detail-sheet.ts) lives on this card.
    forwardHassToSheet(this, value);
    if (this._remoteCard) this._remoteCard.hass = value;
    if (this._tvMediaCard) this._tvMediaCard.hass = value;
    this.requestUpdate("hass", previous);
  }

  @state() private _config?: M3NavCardConfig;
  /** True while the card's own box is narrower than the breakpoint. */
  @state() private _narrow = false;
  /** Current URL path, kept as state so a navigation repaints the active entry. */
  @state() private _path = location.pathname;
  /** Path the bar last scrolled its active entry into view for. */
  private _scrolledFor?: string;
  @state() private _pressed?: number;
  /** Set by auto_hide_on_scroll while the page is being scrolled down. */
  @state() private _autoHidden = false;
  /** Index of the entry whose submenu is open, if any. */
  @state() private _submenuFor?: number;
  /** The submenu on its way out: still drawn, no longer there to be used. */
  @state() private _submenuLeaving?: number;
  private _submenuLeaveTimer?: number;
  @state() private _actionMenuOpen = false;
  /**
   * True for the first paint after the card is put back on screen.
   *
   * A card keeps rendering while it is still mounted but no longer the page
   * you are on — it hears the navigation and moves its marker to the entry you
   * just left for. Home Assistant then caches the view in exactly that state,
   * so it comes back marking the wrong entry, and correcting it animates: the
   * pill slides off a neighbour over the length of a transition. Correct it
   * without the transition and there is nothing to see.
   */
  @state() private _settling = false;
  /** Sheet variant: whether the drawer is open. */
  @state() private _sheetOpen = false;
  /**
   * Where the drawer sits, 0 collapsed to 1 open. Normally one of the snap
   * points; anything between the two only exists while a finger is down.
   */
  @state() private _sheetFraction = 0;
  @state() private _sheetDragging = false;
  /** The player picked in the mini player's list, while it still runs. */
  @state() private _mediaPicked?: string;
  /** The television whose remote the remote sheet shows. */
  /** The player the media sheet was opened for: its remote goes in as a button. */
  private _sheetPlayer?: string;
  @state() private _remoteFor?: { player: string; remote: string };
  /** The remote card in that sheet, built on first opening and kept. */
  private _remoteCard?: RemoteCardElement;
  private _remoteKey = "";
  /** The player page of a television's sheet, beside its remote. */
  private _tvMediaCard?: RemoteCardElement;
  private _tvMediaKey = "";
  private _pager?: M3TvPager;
  /** Whether the remote sheet's entry is on top of the browser history. */
  private _remoteInHistory = false;
  /** What the progress line was last animated from, so a re-render does not restart it. */
  private _progressKey = "";

  /** Where the open submenu grows from — the entry that was tapped. */
  private _submenuAnchor?: DOMRect;
  /** The cards configured in `sheet_cards`, built once per config change. */
  private _sheetCards: HTMLElement[] = [];
  private _sheetCardsKey = "";
  private _gesture?: SheetGesture;
  private _gestureCleanups: Array<() => void> = [];
  /** Measured pixels between collapsed and open; 0 until the panel has laid out. */
  private _sheetTravel = 0;
  private _panelObserver?: ResizeObserver;

  private _resizeObserver?: ResizeObserver;
  private _templates?: TemplateSubManager;
  /** Template string → live subscription, rebuilt only when the config changes. */
  private _subs = new Map<string, TemplateSubscription>();
  private _tapHolds = new Map<number, TapHold>();
  private _pressTimer?: number;
  private _scrollTarget?: HTMLElement | Window;
  private _lastScrollY = 0;

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-nav-card-editor"));
    return document.createElement(
      "m3-nav-card-editor",
    ) as unknown as LovelaceCardEditor;
  }

  /**
   * A first draft built from the dashboard the card is being added to.
   *
   * Two invented entries pointing at views that may not exist is a worse start
   * than none: the reader has to work out what the shape means before they can
   * replace it. The views are right there in the dashboard's own config, so the
   * card offers them — the first few as entries, the next few behind the round
   * button, in the arrangement a bar with more pages than fit ends up in
   * anyway.
   *
   * It is a suggestion and nothing more. Nothing is read again after this: the
   * entries land in the config as ordinary ones and are edited, reordered or
   * thrown away like any other. A bar that silently followed the dashboard
   * would put a half-finished view in front of everyone the moment it was
   * created.
   */
  public static async getStubConfig(hass: HomeAssistant): Promise<M3NavCardConfig> {
    // A new card starts floating with its labels beside the icons — the shape
    // a phone's own navigation uses, and the one people recognise. Existing
    // cards are untouched: setConfig still falls back to "footer" for a config
    // that never named a style, so nothing moves under anyone.
    const fallback: M3NavCardConfig = {
      type: "custom:m3-nav-card",
      style: "floating",
      label_position: "right",
      items: [
        { name: "Home", icon: "mdi:home", path: "/lovelace/0" },
        { name: "Energie", icon: "mdi:flash", path: "/lovelace/energie" },
      ],
    };

    const views = await dashboardViews(hass);
    // One view is not a navigation bar, so the invented pair is still the more
    // useful thing to show what the config looks like.
    if (views.length < 2) return fallback;

    const entry = (view: LovelaceViewLike, index: number): NavItemConfig => {
      const out: NavItemConfig = { path: viewPath(view, index) };
      if (view.title) out.name = view.title;
      if (view.icon) out.icon = view.icon;
      return out;
    };

    const items = views.slice(0, NAV_STUB_BAR_ITEMS).map(entry);
    const rest = views.slice(NAV_STUB_BAR_ITEMS, NAV_STUB_BAR_ITEMS + NAV_STUB_MENU_ITEMS);
    const config: M3NavCardConfig = {
      type: "custom:m3-nav-card",
      style: "floating",
      label_position: "right",
      items,
    };
    if (rest.length) {
      config.action_button = {
        icon: "mdi:dots-horizontal",
        menu: rest.map((view, i) => entry(view, i + NAV_STUB_BAR_ITEMS)),
      };
    }
    return config;
  }

  /** `config_from` (#38): waiting for the template, or it could not be found. */
  @state() private _template: "none" | "loading" | "missing" = "none";
  private _templateRequest = 0;

  public setConfig(config: M3NavCardConfig): void {
    if (config?.config_from !== undefined && config.config_from !== "") {
      this._template = "loading";
      this._templateFor = config;
      this._templateRequest++;
      // Until the template is here the bar draws nothing rather than "no entries".
      this._applyConfig({ ...config, items: config.items ?? [] });
      // Lovelace hands over the config before hass: then the fetch waits for it.
      if (this.hass) this._fetchTemplate();
      return;
    }
    this._templateRequest++;
    this._templateFor = undefined;
    this._template = "none";
    this._applyConfig(config);
  }

  /** The config whose `config_from` is still to be fetched. */
  private _templateFor?: M3NavCardConfig;

  private _fetchTemplate(): void {
    const config = this._templateFor;
    if (!config || !this.hass) return;
    this._templateFor = undefined;
    const request = this._templateRequest;
    void loadNavTemplate(this.hass, String(config.config_from)).then((template) => {
      // A newer config arrived meanwhile: this answer is for the old one.
      if (request !== this._templateRequest) return;
      if (!template) {
        this._template = "missing";
        return;
      }
      this._template = "none";
      const { type: _t, config_from: _f, ...own } = config;
      this._applyConfig({ ...template, ...own, type: config.type });
    });
  }

  private _applyConfig(config: M3NavCardConfig): void {
    this._config = { style: "footer", animation: "auto", ...config };
    this._syncSubscriptions();
    this._sheetOpen = this._readSheetOpen();
    this._sheetFraction = this._sheetOpen ? 1 : 0;
    void this._syncSheetCards();
  }

  public getCardSize(): number {
    return 1;
  }

  public getGridOptions(): LovelaceGridOptions {
    // A navigation bar spans whatever it is put in; a section grid that placed
    // one beside a card would cut the entries in half.
    return { columns: "full", rows: "auto" };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    // Leaving edit mode has to reach the card, and nothing tells it.
    //
    // `_editing` is read from the dashboard around us, not from a property, so
    // when the editor is saved and the view goes back to normal there is no
    // change for Lit to notice: updated() never runs again and the drag
    // handlers are never attached. The drawer then refuses to pull up until the
    // page is reloaded, which is exactly what it did.
    //
    // hass arrives constantly, so that is where the flag is compared. Only for
    // the one variant that has anything to attach.
    if (this._variant === "sheet") {
      const editing = this._editing;
      if (editing !== this._wasEditing) {
        this._wasEditing = editing;
        return true;
      }
    }

    // Templated fields arrive as a pushed value and call requestUpdate
    // themselves, so only the entity-backed reads have to be declared here.
    // `themes` is covered by hassChangeMatters — a hand-written filter that
    // forgets it keeps the old theme's colours when the card is off screen.
    return hassChangeMatters(changed, this.hass, this._watchedEntities());
  }

  /** Last seen edit-mode state, so shouldUpdate can spot the transition. */
  private _wasEditing = false;

  private readonly _onTranslations = (): void => this.requestUpdate();

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("ll-custom", this._onCustomAction);
    // A drawer whose cards could not be built gets another go when the bar is back on the page.
    if (this._config?.sheet_cards?.length && !this._sheetCardsKey) void this._syncSheetCards();
    // Read where we are now, not where we were when this card was last on
    // screen. A cached view comes back with whatever path it was put away
    // with, so the entry it highlighted stayed one navigation behind until
    // something else forced a re-read.
    this._path = location.pathname;
    this._settling = true;
    this._arrivedAt = performance.now();
    this._handedOver = false;
    noteNavArrival(this);
    window.addEventListener("location-changed", this._onLocationChanged);
    window.addEventListener("popstate", this._onLocationChanged);
    // Capture, so it runs before the router swaps the view in on the same
    // event: the old page's bar is still the one listening then.
    window.addEventListener("location-changed", this._onForeignNav, true);
    // Not a TemplatedCard, so it listens for late user translations itself
    // (see TRANSLATIONS_LOADED_EVENT in localize.ts).
    window.addEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);

    // Dashboard-wide swipe plugins read drags off an ancestor of the card, so
    // a sideways drag on a bar that scrolls — the entries do not all fit, that
    // is why it scrolls — was read as "next view" and navigated away mid-
    // scroll. The whole card is shielded rather than just the bar: nothing
    // drawn here is ever a request to change the view by swiping, and the
    // sheet has scrollable content of its own. Listeners on the host see the
    // events bubble past before any ancestor does; the sheet handle keeps its
    // own shield for the gestures it attaches outside this element.
    for (const type of SWIPE_EVENTS) {
      this.addEventListener(type, stopSwipe);
    }
    // Plugins that listen in the capture phase skip it by class (shared/swipe.ts).
    this.classList.add(SWIPE_PLUGIN_SKIP);
    this._templates = new TemplateSubManager(this.hass, () => this.requestUpdate());
    this._syncSubscriptions();
    this._attachScroll();
    connectedSheets.add(this);
    void this._syncSheetCards();

    // Everything torn down on disconnect has to be built again here, not in
    // updated(). Home Assistant keeps view elements in a cache and re-inserts
    // the same card when you navigate back to a view, and a reconnect on its
    // own changes no property — so updated() may never run again, and the
    // card would sit there with no observers and no gesture handlers. That is
    // the "it works the first time I open the view and never again" bug.
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      this._startObserving();
      this._measureDock();
      this._watchArrival();
      this._syncPopupListeners();
      // Attached in edit mode too; the gesture asks about edit mode itself.
      if (this._variant === "sheet") this._attachGesture();
    });
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    closeSheetOf(this);
    window.clearTimeout(this._miniPendingTimer);
    this._releaseTop();
    this.removeEventListener("ll-custom", this._onCustomAction);
    void this._remoteSheet?.dismiss(true);
    this._progressKey = "";
    if (this._pausedTimer !== undefined) window.clearTimeout(this._pausedTimer);
    this._pausedTimer = undefined;
    this._pausedAt = 0;
    window.removeEventListener("location-changed", this._onLocationChanged);
    window.removeEventListener("popstate", this._onLocationChanged);
    window.removeEventListener("location-changed", this._onForeignNav, true);
    window.removeEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);
    for (const type of SWIPE_EVENTS) {
      this.removeEventListener(type, stopSwipe);
    }
    window.removeEventListener("resize", this._measureDock);
    this._markerSettled = false;
    this._resizeObserver?.disconnect();
    this._contentEl = undefined;
    // Cleared, not just disconnected: a disconnected observer that is still
    // held would make _startObserving think the work was already done when the
    // card comes back.
    this._resizeObserver = undefined;
    this._detachScroll();
    this.renderRoot
      ?.querySelector<HTMLElement>(".bar")
      ?.removeEventListener("scroll", this._onBarScroll);
    this._barRestored = false;
    // The offset is gone the moment the element leaves the document, so the
    // correction has to run again on the way back in.
    this._scrolledFor = undefined;
    this._closeSubmenu();
    window.clearTimeout(this._submenuLeaveTimer);
    this._submenuLeaving = undefined;
    this._closeActionMenu();
    this._syncPopupListeners();
    this._detachGesture();
    connectedSheets.delete(this);
    this._swipe = undefined;
    window.clearTimeout(this._pressTimer);
    for (const h of this._tapHolds.values()) h.destroy();
    this._tapHolds.clear();
    // Every subscription this card opened, closed in one go — a nav bar that
    // leaks one per templated entry per navigation would pile them up fast.
    this._subs.clear();
    this._templates?.disconnect();
    this._templates = undefined;
  }

  /**
   * Lines a docked bar up with the content area rather than with the window.
   *
   * The host is `position: fixed`, which is measured against the viewport and
   * therefore runs underneath the sidebar. Its parent is still in normal flow —
   * only the host left it — so the parent's box is exactly the slot the card
   * was given, sidebar and column width already accounted for. Falling back to
   * the full width if anything is unexpected keeps the bar visible either way.
   */
  /**
   * Scrolls the active entry into view on a bar that is wider than the screen.
   *
   * Every view carries its own card, so navigating to a page builds a fresh
   * bar that starts scrolled to the far left — and if the entry for that page
   * sits past the right edge, the bar looks like it jumped back to the first
   * entry and lost its highlight. The highlight was always right; it was just
   * out of sight.
   *
   * Only ever runs when the active path changed, never on an unrelated
   * re-render: a badge template ticking over must not yank the bar back while
   * the reader is scrolling through it by hand.
   *
   * Moves by the smallest amount that makes the entry fully visible, so a bar
   * whose active entry is already on screen does not move at all — what the
   * reader sees then is the highlight changing place, nothing else.
   *
   * Never animated. A browser drops an element's scroll offset when it leaves
   * the document, and Home Assistant detaches a view to cache it — so every
   * bar starts at zero on arrival, whatever it showed before. Animating from
   * there is animating from a position that was never real: it looked like the
   * bar sliding from the first entry to wherever the active one is, in the
   * wrong direction as often as not. The remembered offset below is what makes
   * the bar look like it never moved; the correction on top of it has to be
   * instant to keep that illusion intact.
   */
  /**
   * Puts the bar back where the last one stood.
   *
   * Every view carries its own nav card, and a scroll offset does not survive
   * the element leaving the document — so without this each bar arrives
   * scrolled hard left and the entries appear to jump around between pages,
   * even though nothing about them changed. Bars that show the same entries
   * share one remembered offset, which is what makes the row of entries look
   * like one continuous thing rather than one per page.
   */
  private _restoreBarScroll(bar: HTMLElement): void {
    if (this._barRestored) return;
    this._barRestored = true;
    const remembered = barScrollMemory.get(this._barKey());
    if (remembered) bar.scrollLeft = remembered;
    bar.addEventListener("scroll", this._onBarScroll, { passive: true });
  }

  /** Bars showing the same entries in the same shape share a memory slot. */
  private _barKey(): string {
    const items = this._config?.items ?? [];
    return `${this._variant}|${items.map((i) => i.path ?? i.name ?? "").join("\u0001")}`;
  }

  private _onBarScroll = (e: Event): void => {
    barScrollMemory.set(this._barKey(), (e.target as HTMLElement).scrollLeft);
  };

  private _barRestored = false;

  /**
   * Puts the travelling marker over the active entry.
   *
   * Measured rather than described in CSS because the box it has to cover is
   * not the same box in every variant — the icon in the stacked ones, the whole
   * entry where the label sits beside it — and because an entry changes width
   * when it gains or loses its icon.
   */
  /**
   * Second pass pending. An entry is not its final width the moment it renders
   * — an icon that only the active entry carries lays out a frame later, and a
   * marker measured before that came out exactly one icon too narrow.
   *
   * Deliberately a single extra pass rather than a ResizeObserver on the entry.
   * The observer worked, and then wedged the renderer: the marker's own size
   * feeds the bar's scrollable width, so writing it from inside a resize
   * callback is a loop with no bottom to it.
   */
  private _markerSettled = false;
  private _markerThemes?: unknown;
  private _markerScale?: number;
  /** When this card last came on screen. */
  private _arrivedAt = 0;

  /**
   * Re-places the marker whenever the active entry changes size in the first
   * moments on screen — its icon draws itself a little after the first layout,
   * and the label's weight can land late as well — so the pill is not seen
   * growing into its place.
   */
  private _watchArrival(): void {
    const active = this.renderRoot.querySelector<HTMLElement>(".bar .item.active");
    if (!active || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => this._placeMarker(true));
    watch.observe(active);
    const glyph = active.querySelector(".glyph");
    if (glyph) watch.observe(glyph);
    window.setTimeout(() => watch.disconnect(), NAV_ARRIVAL_QUIET_MS);
  }

  private _placeMarker(again = false): void {
    if (!this._sliding) return;
    // Handed over: the next page's bar makes the move. Starting it here too
    // drew a frame or two of it on a phone, and the new bar then began again
    // from the start — the pill jumped back.
    if (this._handedOver) return;
    // Mid-swipe the marker is the finger's.
    if (this._swipe) return;
    const bar = this.renderRoot.querySelector<HTMLElement>(".bar");
    const marker = bar?.querySelector<HTMLElement>(".marker");
    if (!bar || !marker) return;
    const active = bar.querySelector<HTMLElement>(".item.active");
    if (!active) {
      marker.style.opacity = "0";
      return;
    }
    const box = this._stacked
      ? (active.querySelector<HTMLElement>(".glyph") ?? active)
      : active;

    const barRect = bar.getBoundingClientRect();
    const rect = box.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const wasShown = marker.style.opacity === "1";
    marker.style.opacity = "1";
    // A correction of where it first went, not a move: it happens unseen.
    const quiet = again || performance.now() - this._arrivedAt < NAV_ARRIVAL_QUIET_MS;
    // Where the pill is drawn right now — mid-move if one is running — for a
    // stretch to start from.
    const before =
      this._markerMotion === "stretch" && wasShown && !quiet && !this._settling
        ? { left: new DOMMatrix(getComputedStyle(marker).transform).m41, width: marker.getBoundingClientRect().width }
        : undefined;
    if (quiet || before) marker.style.transition = "none";
    // Offsets are taken against the scrolled content, not the viewport, so the
    // marker stays put when the bar is scrolled sideways.
    marker.style.width = `${rect.width}px`;
    marker.style.height = `${rect.height}px`;
    // Offsets run from the padding box, which is where an absolutely positioned
    // child of the bar starts, not from the border box a rect reports.
    marker.style.transform = `translate(${
      rect.left - barRect.left - bar.clientLeft + bar.scrollLeft
    }px, ${rect.top - barRect.top - bar.clientTop + bar.scrollTop}px)`;
    marker.style.borderRadius = getComputedStyle(box).borderRadius;
    if (quiet || before) {
      void marker.offsetWidth;
      marker.style.transition = "";
    }
    if (quiet && !again) {
      this._continueMarker(marker, bar);
      this._takeForeignSlide();
    }
    if (before) this._stretchMarker(marker, before, rect.left - barRect.left - bar.clientLeft + bar.scrollLeft, rect.width);

    if (!again && !this._markerSettled) {
      this._markerSettled = true;
      requestAnimationFrame(() => this._placeMarker(true));
    }
  }

  /** Set once this bar has handed its pill to the next page's; see `_placeMarker`. */
  private _handedOver = false;

  /** Notes where the pill is drawn now, for the next page's bar. */
  private _handOverMarker(): void {
    const marker = this._sliding ? this.renderRoot?.querySelector<HTMLElement>(".bar .marker") : null;
    if (!marker || marker.style.opacity !== "1") {
      markerHandoff = undefined;
      return;
    }
    const r = marker.getBoundingClientRect();
    const parts = new Map<string, number>();
    for (const part of this.renderRoot.querySelectorAll<HTMLElement>(".bar .item > .glyph, .bar .item > .label")) {
      const key = partKey(part);
      if (key) parts.set(key, part.getBoundingClientRect().left);
    }
    markerHandoff = { left: r.left, top: r.top, width: r.width, height: r.height, at: performance.now(), parts };
    if (this._markerMotion === "spring" || this._markerMotion === "stretch") {
      this._handedOver = true;
      // A view the router hides rather than removes would otherwise keep a
      // frozen bar; past the handover window it follows the page again.
      window.setTimeout(() => {
        this._handedOver = false;
        this.requestUpdate();
      }, NAV_HANDOFF_MAX_MS);
    }
  }

  /**
   * On arriving with `spring` or `stretch`: the pill starts where the last
   * bar left it and makes the rest of the move here. Its place is already set
   * inline; this only draws the way there. Only for a fresh handover between
   * bars in the same place on screen — anything else arrives still, as before.
   */
  private _continueMarker(marker: HTMLElement, bar: HTMLElement): void {
    const h = markerHandoff;
    markerHandoff = undefined;
    const motion = this._markerMotion;
    if (!h || (motion !== "spring" && motion !== "stretch")) return;
    if (performance.now() - h.at > NAV_HANDOFF_MAX_MS) return;
    const to = marker.getBoundingClientRect();
    if (Math.abs(to.top - h.top) > to.height || (Math.abs(to.left - h.left) < 1 && Math.abs(to.width - h.width) < 1)) return;
    const barRect = bar.getBoundingClientRect();
    const local = (x: number) => x - barRect.left - bar.clientLeft + bar.scrollLeft;
    const y = new DOMMatrix(getComputedStyle(marker).transform).m42;
    // The entries reflow on arriving — the new one gains its icon, the old one
    // loses it — so every icon and label glides from where it stood on the
    // last bar to its place here, in step with the pill, as mid-swipe.
    const settle = spring("fast-spatial", this);
    const duration = motion === "stretch" ? NAV_MARKER_STRETCH_MS : settle.duration;
    for (const part of bar.querySelectorAll<HTMLElement>(".item > .glyph, .item > .label")) {
      const key = partKey(part);
      const was = key ? h.parts.get(key) : undefined;
      if (was === undefined) continue;
      const dx = was - part.getBoundingClientRect().left;
      if (Math.abs(dx) < 0.5) continue;
      part.animate([{ translate: `${dx}px 0` }, { translate: "0 0" }], { duration, easing: "ease-in-out" });
    }
    if (motion === "stretch") {
      this._stretchMarker(marker, { left: local(h.left), width: h.width }, local(to.left), to.width);
      return;
    }
    const anim = marker.animate(
      [
        { transform: `translate(${local(h.left)}px, ${y}px)`, width: `${h.width}px` },
        { transform: `translate(${local(to.left)}px, ${y}px)`, width: `${to.width}px` },
      ],
      settle,
    );
    this._inkWhileMoving(marker, anim);
  }

  /**
   * `marker_motion: stretch`: from where the pill is to where it belongs, by
   * way of covering both — its leading edge reaches the new entry first, then
   * the trailing edge follows. The final place is already set inline; this
   * only draws the way there, and a newer move cancels it.
   */
  private _stretchMarker(marker: HTMLElement, from: { left: number; width: number }, left: number, width: number): void {
    for (const a of marker.getAnimations()) if (a.id === "m3-stretch") a.cancel();
    if (Math.abs(from.left - left) < 1 && Math.abs(from.width - width) < 1) return;
    const y = new DOMMatrix(getComputedStyle(marker).transform).m42;
    const at = (l: number) => `translate(${l}px, ${y}px)`;
    const spanLeft = Math.min(from.left, left);
    const spanWidth = Math.max(from.left + from.width, left + width) - spanLeft;
    const anim = marker.animate(
      [
        { transform: at(from.left), width: `${from.width}px` },
        { transform: at(spanLeft), width: `${spanWidth}px`, offset: NAV_MARKER_STRETCH_REACH },
        { transform: at(left), width: `${width}px` },
      ],
      { duration: NAV_MARKER_STRETCH_MS, easing: "ease-in-out" },
    );
    anim.id = "m3-stretch";
    this._inkWhileMoving(marker, anim);
  }

  /**
   * While a spring or stretch draws the pill on its way, the entries are
   * already laid out for where it ends: the new one in the pill's ink with no
   * pill behind it yet, the old one in the bar's ink with the pill still on
   * it — unreadable both. Each frame, an entry's icon and label take the
   * pill's ink while the pill covers their middle and the bar's otherwise;
   * the inline colours go when the move ends.
   */
  private _inkWhileMoving(marker: HTMLElement, anim: Animation): void {
    const bar = marker.parentElement;
    if (!bar) return;
    const active = bar.querySelector<HTMLElement>(".item.active");
    const pillInk = active ? getComputedStyle(active).color : "";
    if (!pillInk) return;
    const parts = Array.from(bar.querySelectorAll<HTMLElement>(".item:not(.disabled) > .glyph, .item:not(.disabled) > .label"));
    // What only the active entry shows — its icon with `icon_visibility:
    // active_only`, its heavier type — waits for the pill, as it does
    // mid-swipe: drawn at once it stood beside the pill as an inactive
    // entry's would not.
    const rule = this._iconVisibility;
    const iconOnlyActive = rule === "active_only";
    const rest = bar.querySelector<HTMLElement>(".item:not(.active):not(.disabled) > .label");
    const restWeight = rest ? getComputedStyle(rest).fontWeight : "";
    let running = true;
    // The dimming moves from the entries to their parts for the move, as it
    // does mid-swipe: an entry's own opacity would hold the new one at full
    // strength beside the pill and the old one dim on it.
    // An attribute, not a class: the bar's class list is the template's, and a
    // render mid-move would drop one added here.
    bar.setAttribute("data-ink-moving", "");
    const paint = () => {
      if (!running) return;
      const pill = marker.getBoundingClientRect();
      for (const part of parts) {
        const box = part.getBoundingClientRect();
        const middle = box.left + box.width / 2;
        const under = middle >= pill.left && middle <= pill.right;
        const colour = under ? pillInk : "var(--nav-ink, var(--primary-text-color))";
        if (part.style.color !== colour) part.style.color = colour;
        part.style.setProperty("--move-opacity", under ? "1" : String(NAV_ITEM_INACTIVE_OPACITY));
        if (part.parentElement?.classList.contains("active")) {
          if (part.classList.contains("glyph") && iconOnlyActive) part.style.visibility = under ? "" : "hidden";
          if (part.classList.contains("label") && restWeight) part.style.fontWeight = under ? "" : restWeight;
        }
      }
      requestAnimationFrame(paint);
    };
    paint();
    const done = () => {
      running = false;
      // The dimming goes back to the entries at once: faded back over the
      // parts' own, an inactive label flashed bright for a moment.
      bar.setAttribute("data-ink-ending", "");
      requestAnimationFrame(() => requestAnimationFrame(() => bar.removeAttribute("data-ink-ending")));
      bar.removeAttribute("data-ink-moving");
      for (const part of parts) {
        part.style.color = "";
        part.style.visibility = "";
        part.style.fontWeight = "";
        part.style.removeProperty("--move-opacity");
      }
    };
    anim.finished.then(done, done);
  }

  private _keepActiveInView(): void {
    const bar = this.renderRoot.querySelector<HTMLElement>(".bar");
    const active = bar?.querySelector<HTMLElement>(".item.active");
    if (!bar || !active) return;
    this._restoreBarScroll(bar);
    if (this._scrolledFor === this._path) return;
    // Nothing to scroll, so nothing to correct — and claiming this path as
    // done would be wrong if the bar is still being laid out.
    if (bar.scrollWidth - bar.clientWidth <= 1) return;
    this._scrolledFor = this._path;

    scrollIntoBar(bar, active);
  }

  private _measureDock = (): void => {
    const rect = this._contentRect();
    if (!rect) return;
    // An inset small enough to be the view's own padding is not something to
    // dock against: a full-width bar that stops short of both screen edges
    // reads as a mistake, which on a phone — no sidebar, only padding — is all
    // this measurement was ever picking up.
    const edge = (px: number): number =>
      px < NAV_DOCK_MIN_INSET ? 0 : Math.round(px);
    const left = edge(Math.max(0, rect.left));
    const right = edge(Math.max(0, viewportWidth() - rect.right));
    const moved =
      this.style.getPropertyValue("--nav-dock-left") !== `${left}px` ||
      this.style.getPropertyValue("--nav-dock-right") !== `${right}px`;
    this.style.setProperty("--nav-dock-left", `${left}px`);
    this.style.setProperty("--nav-dock-right", `${right}px`);
    // The bar is now wider or narrower and its entries sit elsewhere in it;
    // the pill is placed against the bar, so it follows on the next frame (not
    // here: its size feeds the bar's scroll width, which a resize callback
    // must not write). Seen with the sidebar opened on a header bar.
    if (moved) requestAnimationFrame(() => this._placeMarker(true));
    this._measureDockTop();
    this._measureReserve();
  };

  /**
   * A bar at the top docks below Home Assistant's own header, not over it.
   * Over it, the bar covers the menu button and the overflow menu — on a phone
   * the only way to the sidebar and the editor. The header already holds the
   * phone's safe area, so the bar below it drops its own.
   *
   * Only read, never changed; with no header found, or one hidden by
   * kiosk-mode, the bar goes to the top of the screen as before.
   */
  private _measureDockTop(): void {
    const below = this._position === "top" && !this.hasAttribute("inline") ? haHeaderBottom(this) : 0;
    if (below > 0) {
      this.style.setProperty("--nav-dock-top", `${below}px`);
      this.style.setProperty("--nav-safe-top", "0px");
    } else {
      this.style.removeProperty("--nav-dock-top");
      this.style.removeProperty("--nav-safe-top");
    }
  }

  /**
   * The room a bottom bar takes from the view: from the top of the bar to the
   * bottom of the screen, so a floating bar's gap and the phone's safe area
   * are in it too. Held open by the host (see the stylesheet). Read from the
   * bar's layout box, not its painted one: auto-hide slides the bar away with
   * a transform, and the view should not jump each time it does.
   */
  private _measureReserve(): void {
    this._fitMini();
    this._reserveTop();
    if (this._position !== "bottom" || this.hasAttribute("inline")) {
      this.style.removeProperty("--nav-reserve");
      return;
    }
    // The mini player sits above the bar and takes room from the view as well.
    const bar =
      this.renderRoot?.querySelector<HTMLElement>(".dock > .mini") ??
      this.renderRoot?.querySelector<HTMLElement>(".bar");
    const dock = this.renderRoot?.querySelector<HTMLElement>(".dock");
    if (!bar || !dock) return;
    // The offsets add up to the bar's untransformed place inside the dock.
    let offset = 0;
    let node: HTMLElement | null = bar;
    while (node && node !== dock) {
      offset += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    const top = node === dock ? dock.getBoundingClientRect().top + offset : bar.getBoundingClientRect().top;
    const reserve = Math.max(0, Math.round(window.innerHeight - top));
    if (reserve > 0 && reserve < window.innerHeight / 2) {
      const value = `${reserve}px`;
      if (this.style.getPropertyValue("--nav-reserve") !== value)
        this.style.setProperty("--nav-reserve", value);
    }
  }

  /** The view whose top this bar holds open, to give it back later. */
  private _topView?: HTMLElement;

  /**
   * A bar docked at the top lies over the start of the view, and the mini
   * player under it lies over more. The host sits last in the view, so it
   * cannot hold that room open as a bottom bar does; the view gets it as
   * padding at its top instead, as tall as the dock.
   */
  private _reserveTop(): void {
    const view = this._position === "top" && !this.hasAttribute("inline") ? viewHost(this) : undefined;
    if (this._topView && this._topView !== view) this._releaseTop();
    const dock = this.renderRoot?.querySelector<HTMLElement>(".dock");
    if (!view || !dock) return;
    const height = dock.offsetHeight;
    if (!height || height > window.innerHeight / 2) return;
    const value = `${Math.round(height)}px`;
    if (view.style.paddingTop !== value) view.style.paddingTop = value;
    this._topView = view;
  }

  private _releaseTop(): void {
    this._topView?.style.removeProperty("padding-top");
    this._topView = undefined;
  }

  /**
   * The view's content area — everything Home Assistant leaves to the
   * dashboard, which is the window minus the sidebar.
   *
   * Not the card's own slot: the slot is one column of one section, and a bar
   * docked to a 500px column in the middle of a wide screen is not a bar. Not
   * the window either, which is what `position: fixed` would give and which
   * runs underneath the sidebar.
   *
   * Found by walking up until the ancestors stop getting narrower than the
   * window: the content area is the widest thing that is still inset, and the
   * next one up spans the whole window. The walk crosses shadow boundaries,
   * gives up after a fixed depth, and falls back to the full width — a bar too
   * wide is a cosmetic problem, a bar that fails to render is not.
   */
  private _contentRect(): DOMRect | undefined {
    let node: Element | null = this;
    let best: DOMRect | undefined;
    let bestEl: Element | undefined;
    // A pixel of slack: at a zoomed browser the page's own width is a fraction.
    const full = viewportWidth() - 1;
    for (let depth = 0; depth < NAV_DOCK_MAX_DEPTH && node; depth++) {
      const parent: Element | null =
        node.parentElement ??
        ((node.parentNode as ShadowRoot | null)?.host as Element | undefined) ??
        null;
      if (!parent) break;
      const rect = parent.getBoundingClientRect();
      if (rect.width > 0 && rect.width < full) {
        if (!best || rect.width > best.width) {
          best = rect;
          bestEl = parent;
        }
      }
      node = parent;
    }
    this._watchContent(bestEl);
    return best;
  }

  /** The content area the dock was last measured against, watched for its width. */
  private _contentEl?: Element;

  /**
   * Opening or closing Home Assistant's sidebar moves the content area but
   * often leaves the card's own column as wide as it was, so the observers on
   * the host and its parent never fired and a docked bar stayed where the old
   * sidebar edge was: under the sidebar, or short of it. The content area
   * itself does change width, so it is watched too.
   */
  private _watchContent(el: Element | undefined): void {
    if (el === this._contentEl || !this._resizeObserver) return;
    if (this._contentEl) this._resizeObserver.unobserve(this._contentEl);
    this._contentEl = el;
    if (el) this._resizeObserver.observe(el);
  }

  protected firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this._measureDock();
    this._startObserving();
  }

  /**
   * (Re)builds the size observers. Idempotent, because it runs on the first
   * render and again on every reconnect — see connectedCallback for why the
   * second one is not optional.
   */
  private _startObserving(): void {
    if (this._resizeObserver) return;
    window.addEventListener("resize", this._measureDock);
    // Deliberately not matchMedia: the card can sit in a narrow column on a
    // wide screen, and "does the bar fit" is a question about the box it is in,
    // not about the window.
    this._resizeObserver = new ResizeObserver(() => {
      // A docked host is as wide as the slot it was measured into, so the
      // parent is the honest answer to "how much room does this card have"
      // for both the breakpoint and the docking offsets.
      this._measureDock();
      const width =
        (this.parentElement ?? this).getBoundingClientRect().width ||
        this.getBoundingClientRect().width;
      if (width <= 0) return;
      const narrow = width < this._breakpoint;
      if (narrow !== this._narrow) this._narrow = narrow;
    });
    this._resizeObserver.observe(this);
    if (this.parentElement) this._resizeObserver.observe(this.parentElement);
    // The first measure ran before the observer existed; this one watches the content area.
    this._measureDock();
  }

  protected willUpdate(changed: PropertyValues): void {
    if (this._templateFor && this.hass) this._fetchTemplate();
    // A render can change what the marker has to cover, so each one is allowed
    // one follow-up measurement.
    this._markerSettled = false;
    // Before the render, not after it. A navigation that reaches the card by
    // a route this does not listen on used to be corrected in updated(), which
    // meant the wrong entry was painted first and put right on the next frame
    // — a box flashing on a neighbour of the page you actually opened. Read
    // here it never reaches the screen, and a string comparison per update
    // costs nothing.
    // A bar that has handed its pill over keeps showing the page it is on
    // until the next page's bar is up: lit on the new entry while its pill
    // still sat on the old one, both labels were drawn in the wrong ink.
    if (!this._handedOver && this._path !== location.pathname) this._path = location.pathname;
    if (changed.has("_config")) {
      this._syncSubscriptions();
      void this._syncSheetCards();
      // Toggling the option in the editor has to take effect without a reload,
      // and the listener is only wanted while the option is on.
      this._detachScroll();
      this._attachScroll();
    }
    // The variant drives the host's own positioning, which static CSS reaches
    // through an attribute selector rather than an inline style.
    this.setAttribute("variant", this._layout.style ?? "footer");
    this.setAttribute("edge", this._position);
    this.setAttribute("labels", this._labelPosition);
    // Which box carries the active marker — the glyph in the stacked variants,
    // the whole entry in the horizontal ones. The faint plate behind an
    // inactive entry has to sit on the same box, or the two disagree on both
    // size and corner radius and the bar looks like two designs at once.
    this.setAttribute("marker", this._stacked ? "glyph" : "item");
    // Docking is what makes the bar cost no row of the view, and it is exactly
    // what makes it unreachable in the editor: a fixed card leaves the flow, so
    // its slot in the grid collapses to nothing and there is no longer anything
    // to click. The card therefore renders in the flow whenever it is being
    // edited or previewed — and a second sheet on the same view does the same,
    // since only the first one gets to dock.
    const inline =
      this._editing || (this._variant === "sheet" && !this._isPrimarySheet);
    if (inline) {
      this.setAttribute("inline", "");
    } else {
      this.removeAttribute("inline");
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._syncPopupListeners();
    this._measureReserve();
    this._animateProgress();
    this._scrollMiniTitle();
    if (this._config?.swipe_navigation === true) this._syncBarOverflow();
    if (this._swipeInk && this._swipe) this._paintSwipeInk(this._swipe);
    if (this._settling) {
      // One frame later, so the corrected marker has been painted with the
      // transition still off before it is turned back on. The timer is the
      // fallback: a hidden tab, or an app in the background, never runs an
      // animation frame at all, and without it the card would come back with
      // its marker unable to animate for the rest of its life.
      const done = (): void => {
        this._settling = false;
      };
      requestAnimationFrame(done);
      window.setTimeout(done, NAV_PRESS_MS);
    }
    this._keepActiveInView();
    this._placeMarker();
    // Another theme or text size moves the labels under a marker that stays.
    const look = this.hass?.themes;
    const scale = (this._config as { font_scale?: number } | undefined)?.font_scale;
    if (look !== this._markerThemes || scale !== this._markerScale) {
      this._markerThemes = look;
      this._markerScale = scale;
      requestAnimationFrame(() => this._placeMarker(true));
    }
    // The first measurement can land before the view has laid itself out, and
    // the observer only fires on a later change — which for a slot that never
    // resizes again never comes. Re-reading it per render is two rect reads.
    this._measureDock();
    // An entity-backed sheet state can change from anywhere — another device,
    // an automation — so it is re-read on every tick rather than only on a tap.
    if (this._config?.sheet_state_entity) {
      const wanted = this._readSheetOpen();
      if (wanted !== this._sheetOpen) {
        this._sheetOpen = wanted;
        this._sheetFraction = wanted ? 1 : 0;
      }
    }
    // The drawer's elements only exist once the sheet variant has rendered, so
    // the handlers are wired here rather than in firstUpdated.
    if (this._variant === "sheet") {
      this._attachGesture();
      // Re-measured on every render as well as from the observer. The cards in
      // the drawer mount asynchronously and Lit may hand the panel a new body
      // node, either of which leaves an observer watching the wrong thing or
      // watching nothing — and a stale travel means the drawer opens to the
      // wrong height. An offsetHeight read behind a one-pixel guard is cheap
      // enough to do unconditionally.
      this._measurePanel();
    } else if (this._gesture) {
      this._detachGesture();
    }
  }

  // ---- language ------------------------------------------------------------

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  // ---- layout resolution ---------------------------------------------------

  private get _breakpoint(): number {
    return (
      this._config?.desktop?.breakpoint ??
      this._config?.breakpoint ??
      NAV_DEFAULT_BREAKPOINT
    );
  }

  /**
   * The layout in force at this width: the matching block's values, falling
   * back to the card's own. Configuring neither block leaves one layout at
   * every width, which is the common case.
   */
  private get _layout(): NavLayoutConfig {
    const cfg = this._config;
    if (!cfg) return {};
    const block = (this._narrow ? cfg.mobile : cfg.desktop) ?? {};
    return {
      style: block.style ?? cfg.style ?? "footer",
      position: block.position ?? cfg.position,
      // Left out of this object once, which meant a per-width width cap was
      // accepted by the editor, stored in the config, and then silently never
      // applied to anything.
      max_width: block.max_width,
      show_labels: block.show_labels,
      hidden: block.hidden,
    };
  }

  private get _variant(): NavVariant {
    return this._layout.style ?? "footer";
  }

  private get _position(): NavPosition {
    // A header means the top and a footer means the bottom; `position` only has
    // something to decide for the others — a header told to go to the bottom
    // was docked nowhere at all.
    if (this._variant === "header") return "top";
    return this._layout.position ?? "bottom";
  }

  /**
   * Whether entries stack their label under the icon (and share the row width
   * evenly) or sit as icon-and-label pills sized to their own content.
   */
  private get _iconVisibility(): NavLabelVisibility {
    const cfg = this._config;
    if (cfg?.icon_visibility) return cfg.icon_visibility;
    // `show_icons` came first and stays as the coarse version of the same
    // question.
    return cfg?.show_icons === false ? "never" : "always";
  }

  /** Whether any entry at all draws an icon, which decides the layout. */
  private get _showIcons(): boolean {
    return this._iconVisibility !== "never";
  }

  private get _pageTransition(): NavPageTransition {
    return this._config?.page_transition ?? "none";
  }

  /** The page the last tap set off for. */
  private _going?: { path: string; at: number };

  /**
   * Runs an action, cross-fading the whole page when it is a navigation.
   *
   * The card cannot animate Home Assistant's view swap from the outside, but it
   * is the thing that starts it — and a view transition wraps whatever the DOM
   * does inside the callback, which is exactly the swap. Anything the browser
   * does not support falls through to a plain navigation, and so does every
   * action that is not a navigation: cross-fading the page because a light was
   * toggled would be nonsense.
   */
  private _dispatch(action: HaActionConfig | undefined, entityId?: string): void {
    if (action?.action === "navigate" && action.navigation_path) {
      // The page that is open, or on its way: once more would only put it into
      // the history again, and Back would seem to do nothing.
      const now = performance.now();
      const going = this._going;
      if (
        new URL(action.navigation_path, location.href).href === location.href ||
        (going?.path === action.navigation_path && now - going.at < NAV_REPEAT_MS)
      ) {
        this._closeSubmenu();
        this._closeActionMenu();
        if (this._config?.collapse_on_navigate !== false && this._sheetOpen) this._setSheetOpen(false);
        return;
      }
      this._going = { path: action.navigation_path, at: now };
    }
    const run = (): void => {
      if (action?.action === "navigate") selfNavAt = performance.now();
      handleAction(this, this.hass, action, entityId);
    };
    let mode = this._pageTransition;
    if (action?.action === "navigate" && mode === "slide") {
      if (this._slideTo(action.navigation_path, run)) return;
      // A page the bar has no place for — the action menu's, the drawer's —
      // has no side to come from: it rises into place instead of jumping.
      mode = "up";
    }
    const start = (
      document as Document & {
        startViewTransition?: (cb: () => unknown) => unknown;
      }
    ).startViewTransition;
    if (
      mode === "none" ||
      action?.action !== "navigate" ||
      !start ||
      !shouldAnimate(this._config?.animation) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      // The page changes in one frame; the pill still travels there.
      if (action?.action === "navigate") this._handOverMarker();
      run();
      return;
    }
    setPageFadeDuration(this._config?.page_transition_ms ?? NAV_PAGE_FADE_MS, mode);
    start.call(document, async () => {
      this._handOverMarker();
      run();
      // The router puts the new view in place a frame or two later, and the
      // transition photographs the DOM when this resolves. The timeout is the
      // floor: an animation frame never arrives in a backgrounded app, and a
      // transition that never resolves would leave the page frozen mid-fade.
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          resolve();
        };
        requestAnimationFrame(() => requestAnimationFrame(finish));
        window.setTimeout(finish, NAV_PRESS_MS);
      });
    });
  }

  /**
   * `page_transition: slide`: a tap moves the page sideways, as a swipe along
   * the bar does — toward the entry's side of the bar, so the two read as one
   * gesture. Whether it did: a target the bar does not hold (a path from a
   * menu) is left to the caller, and reduced motion just navigates.
   */
  /**
   * How long a page slides in: `page_transition_ms` once the transition is
   * `slide`, so taps, swipes along the bar and the dashboard's own swipes
   * keep one pace; otherwise a swipe's slide keeps its default length.
   */
  private _slideMs(): number {
    const ms = this._config?.page_transition_ms;
    return this._config?.page_transition === "slide" && typeof ms === "number" && ms > 0 ? ms : SLIDE_IN_MS;
  }

  private _slideTo(path: string | undefined, run: () => void): boolean {
    const targets = this._swipeTargets();
    const from = targets.findIndex((t) => t.active);
    const to = targets.findIndex((t) => t.path === path);
    if (from < 0 || to < 0 || from === to) return false;
    if (!shouldAnimate(this._config?.animation) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      run();
      return true;
    }
    setSlideDuration(this._slideMs());
    void slideToPage(to > from ? "next" : "prev", this, () => {
      this._handOverMarker();
      run();
    }, () => this._arrivedBar());
    return true;
  }

  /**
   * The bar on the page just navigated to — another instance of this card, as
   * a rule — taken as soon as it is in the page, before it has drawn: the page
   * around it is drawn a frame earlier, and must not be seen at rest. Or this
   * one, when the bar outlives the navigation.
   */
  private _arrivedBar(): Element | undefined {
    for (const card of connectedSheets) {
      if (card !== this && card.isConnected) return card;
    }
    return this.isConnected && this.getClientRects().length > 0 ? this : undefined;
  }

  private get _markerMotion(): NavMarkerMotion {
    return this._config?.marker_motion ?? "none";
  }

  /** Whether one shape travels between entries rather than two fading. */
  private get _sliding(): boolean {
    return this._markerMotion !== "none" && shouldAnimate(this._config?.animation);
  }

  private get _labelPosition(): NavLabelPosition {
    return this._config?.label_position ?? "below";
  }

  private get _stacked(): boolean {
    // With no icon there is no glyph box to put the active pill on, so the
    // entry itself carries it — the same arrangement the horizontal variants
    // already use.
    if (!this._showIcons) return false;
    // Text beside the icon is the other case where the pill has to wrap both:
    // a pill around the icon alone, with the label hanging outside it, is not
    // a shape anyone draws.
    const pos = this._labelPosition;
    if (pos === "left" || pos === "right") return false;
    const variant = this._variant;
    return variant === "footer" || variant === "floating" || variant === "sheet";
  }

  /**
   * The configured width cap as a CSS length, plus whether the bar should hug
   * its entries. `fit` is its own case because it also changes how the entries
   * are sized, not just how much room the bar is allowed.
   */
  /**
   * What an unconfigured bar should do, which is not the same answer for every
   * variant.
   *
   * `header` and `footer` dock to an edge and reading edge-to-edge is what they
   * are for. `floating` is a detached pill — stretched across a desktop it puts
   * its entries a screen apart from each other, and hugging them is both what
   * the reference designs show and the only sensible default. `sheet` keeps the
   * full width because the drawer holds cards, and a drawer as narrow as five
   * icons has nowhere to put them.
   */
  private get _defaultMaxWidth(): number | string | undefined {
    return this._variant === "floating" ? "fit" : undefined;
  }

  private get _maxWidth(): { css?: string; fit: boolean } {
    const value =
      this._layout.max_width ?? this._config?.max_width ?? this._defaultMaxWidth;
    if (value === undefined || value === "") return { fit: false };
    if (value === "fit" || value === "fit-content") return { css: "fit-content", fit: true };
    if (typeof value === "number") return { css: `${value}px`, fit: false };
    // A bare number as a string is what a text field hands back.
    if (/^\d+(\.\d+)?$/.test(value)) return { css: `${value}px`, fit: false };
    // Anything else has to look like a CSS length, or the browser drops the
    // declaration and the bar silently spans the full width — which is what
    // "fixed" did, typed in place of "fit".
    if (/^-?[\d.]+(px|rem|em|%|vw|vh|ch)$|^(min|max|clamp|calc)\(/.test(value)) {
      return { css: value, fit: false };
    }
    return { fit: false };
  }

  private get _labelVisibility(): NavLabelVisibility {
    const cfg = this._config;
    // The per-width `show_labels` is a coarse on/off; an explicit
    // `label_visibility` is the finer control and wins.
    if (cfg?.label_visibility) return cfg.label_visibility;
    if (this._layout.show_labels === false) return "never";
    if (this._layout.show_labels === true) return "always";
    return "always";
  }

  private get _size(): number {
    return Math.max(
      NAV_SIZE_MIN,
      Math.min(NAV_SIZE_MAX, this._config?.size ?? 1),
    );
  }

  // ---- templates -----------------------------------------------------------

  /**
   * Opens a subscription for every templated field in the config and drops the
   * ones no longer referenced. Runs on a config change, not on a render: a nav
   * bar re-renders on every state tick in the system, and re-subscribing there
   * would tear down and rebuild every subscription several times a second.
   */
  private _syncSubscriptions(): void {
    const manager = this._templates;
    if (!manager) return;

    const wanted = new Set<string>();
    const add = (value: string | undefined): void => {
      if (isTemplate(value)) wanted.add(value!);
    };

    add(this._config?.hidden);
    const button = this._config?.action_button;
    add(button?.badge?.template);
    add(button?.badge?.show_if);
    // The menu entries' fields render too (#38): a templated name there
    // showed as an empty label because nothing subscribed to it.
    for (const entry of button?.menu ?? []) {
      add(entry.name);
      add(entry.color);
      add(entry.hidden);
      add(entry.badge?.template);
      add(entry.badge?.show_if);
    }
    for (const item of this._config?.items ?? []) {
      add(item.name);
      add(item.icon);
      add(item.active_icon);
      add(item.picture);
      add(item.color);
      add(item.hidden);
      add(item.disabled);
      add(item.badge?.template);
      add(item.badge?.show_if);
    }

    for (const [template, sub] of this._subs) {
      if (wanted.has(template)) continue;
      sub.unsubscribe();
      this._subs.delete(template);
    }
    for (const template of wanted) {
      if (this._subs.has(template)) continue;
      this._subs.set(template, manager.subscribe(template));
    }
  }

  /** A field that may be Jinja: rendered value if it is, the literal if not. */
  private _resolve(value: string | undefined): string | undefined {
    if (!isTemplate(value)) return value;
    return this._subs.get(value!)?.value ?? "";
  }

  /** `users` (#38): an entry limited to some users is left out for everyone else. */
  private _forThisUser(item: { users?: string[] }): boolean {
    if (!item.users?.length) return true;
    const user = this.hass?.user;
    // Not known yet (the first render): shown, rather than flashing in later.
    if (!user) return true;
    const wanted = item.users.map((u) => String(u).trim().toLowerCase());
    return wanted.includes((user.name ?? "").toLowerCase()) || wanted.includes((user.id ?? "").toLowerCase());
  }

  /** `picture` (#38): an entity's `entity_picture`, or an image URL; checked like every image the suite loads. */
  private _pictureFor(item: NavItemConfig): string | undefined {
    const raw = this._resolve(item.picture);
    if (!raw) return undefined;
    const fromEntity = this.hass?.states[raw]?.attributes?.entity_picture as string | undefined;
    return safeImageUrl(fromEntity ?? (raw.includes("/") ? raw : undefined));
  }

  /** The entry's icon, or its picture when it has one. */
  private _glyph(item: ResolvedItem) {
    return item.picture
      ? html`<img class="picture" src=${item.picture} alt="" draggable="false" />`
      : html`<ha-icon icon=${item.icon}></ha-icon>`;
  }

  private _resolveBool(value: string | undefined): boolean {
    if (value === undefined) return false;
    if (!isTemplate(value)) {
      // A plain "true"/"on" is accepted so the field behaves the same whether
      // or not someone wrapped it in braces.
      return templateTruthy(value);
    }
    return templateTruthy(this._subs.get(value)?.value);
  }

  // ---- entities the card reads directly ------------------------------------

  private _watchedEntities(): (string | undefined)[] {
    const out: (string | undefined)[] = [];
    const media = mediaBarConfig(this._config?.media_bar);
    if (media && this.hass) out.push(...mediaBarCandidates(media, this.hass.states, this.hass as unknown as Parameters<typeof mediaBarCandidates>[2]));
    const button = this._config?.action_button;
    const badged: { badge?: NavBadgeConfig }[] = [...(button?.menu ?? []), ...(button ? [button] : [])];
    for (const item of badged) {
      out.push(item.badge?.entity);
      for (const id of item.badge?.count_entities ?? []) out.push(id);
    }
    for (const item of this._config?.items ?? []) {
      out.push(item.badge?.entity);
      for (const id of item.badge?.count_entities ?? []) out.push(id);
      // A picture from an entity follows it — a new profile photo shows.
      if (item.picture && !item.picture.includes("/")) out.push(item.picture);
    }
    out.push(this._config?.sheet_state_entity);
    return out;
  }

  // ---- routing -------------------------------------------------------------

  /**
   * `page_transition: slide` for a change of page this card did not start —
   * swiping on the dashboard with a swipe plugin, mostly. The old page is gone
   * by the time anything could slide it out, so the new one slides in, from
   * the side its entry sits on in the bar; the pill is handed over as on a tap.
   */
  private _onForeignNav = (e: Event): void => {
    if (!changedPage(e)) return;
    if (performance.now() - selfNavAt < NAV_SELF_NAV_MS) return;
    if (this._pageTransition !== "slide" || !this.isConnected || !this.getClientRects().length) return;
    if (!shouldAnimate(this._config?.animation) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const targets = this._swipeTargets();
    const came = pageCameFrom();
    const from = targets.findIndex((t) => t.path === came);
    const to = targets.findIndex((t) => t.path === location.pathname);
    if (from < 0 || to < 0 || from === to) return;
    foreignSlide = { direction: to > from ? "next" : "prev", at: performance.now() };
    // Home Assistant's cross-fade would lay a still of the new page over it.
    const restore = holdViewTransitions();
    window.setTimeout(restore, NAV_HANDOFF_MAX_MS);
    this._handOverMarker();
  };

  /**
   * Arriving after a change of page from elsewhere (`_onForeignNav`): the page
   * around this bar slides in. Taken on the first placing of the pill, the
   * moment the pill's own handover is taken too — the router does not always
   * connect this bar anew, but it always draws it.
   */
  private _takeForeignSlide(): void {
    const slide = foreignSlide;
    if (!slide || performance.now() - slide.at > NAV_HANDOFF_MAX_MS) return;
    foreignSlide = undefined;
    setSlideDuration(this._slideMs());
    slideIn(slide.direction, this);
  }

  private _onLocationChanged = (): void => {
    if (this._handedOver) return;
    if (this._path === location.pathname) return;
    this._path = location.pathname;
    // A swipe that sent us here drew the bar as it would be on arrival; from
    // now on the real layout is that, and the drawing on top must go.
    if (this._swipeInk) this._endSwipeInk();
    // A menu left standing over the page someone just navigated to is in the
    // way of the thing they navigated for.
    this._closeSubmenu();
    this._closeActionMenu();
    if (this._config?.collapse_on_navigate !== false && this._sheetOpen) {
      this._setSheetOpen(false);
    }
  };

  /**
   * Whether an entry points at the page currently open.
   *
   * An exact match wins outright. Failing that a prefix counts, so
   * `/lovelace/garten` stays lit on `/lovelace/garten/detail` — but only on a
   * path boundary, or `/lovelace/gart` would match `/lovelace/garten` too. The
   * dashboard root is excluded from prefix matching for the same reason: it is
   * a prefix of every page on that dashboard.
   */
  private _isActive(item: NavItemConfig): boolean {
    const path = item.path;
    if (item.match) {
      try {
        return new RegExp(item.match).test(this._path);
      } catch {
        // A broken pattern is a config typo, not a reason to throw inside a
        // render. It simply never matches.
        return false;
      }
    }
    if (!path) return false;
    const current = this._path.replace(/\/+$/, "");
    const target = path.replace(/\/+$/, "");
    if (!target) return false;
    if (current === target) return true;
    return current.startsWith(`${target}/`);
  }

  // ---- items ---------------------------------------------------------------

  private _badgeFor(
    item: { badge?: NavBadgeConfig; badge_style?: NavBadgeStyle },
    color: string,
  ): ResolvedItem["badge"] {
    const badge = item.badge;
    if (!badge) return undefined;
    if (badge.show_if !== undefined && !this._resolveBool(badge.show_if)) {
      return undefined;
    }

    let text = "";
    if (badge.template) {
      text = this._resolve(badge.template) ?? "";
    } else if (badge.entity) {
      text = this.hass?.states[badge.entity]?.state ?? "";
    } else if (badge.count_entities?.length) {
      let on = 0;
      for (const id of badge.count_entities) {
        if (this.hass?.states[id]?.state === "on") on++;
      }
      text = String(on);
    }

    const trimmed = text.trim();
    // "Nothing to report" has several spellings and none of them are worth a
    // badge: a bar of grey zeroes reads as broken rather than as quiet.
    if (
      trimmed === "" ||
      trimmed === "0" ||
      trimmed.toLowerCase() === "off" ||
      trimmed.toLowerCase() === "false" ||
      trimmed.toLowerCase() === "unavailable" ||
      trimmed.toLowerCase() === "unknown" ||
      trimmed.toLowerCase() === "none"
    ) {
      return undefined;
    }

    const style: NavBadgeStyle = item.badge_style ?? "count";
    return {
      text: trimmed,
      dot: style === "dot",
      color: resolveThemeColor(badge.color ?? color),
    };
  }

  /**
   * Whether this variant carries the round action button.
   *
   * Only `floating` does. It is a detached pill lying over the page, and a
   * circle beside one reads as part of the same object.
   *
   * `header` and `footer` span a screen edge, `segmented` runs in the content
   * flow — beside those the circle is a stray dot that fell off the bar. And
   * `sheet` already has the better answer to "where do the rest of the pages
   * go": the drawer. A button that opens a small menu, sitting next to a
   * drawer built to hold exactly those entries, is one door too many.
   *
   * Nothing is lost in either case. The entries move to the bar for the three
   * in-flow variants and into the drawer for the sheet; the config keeps its
   * action button, so a floating bar shows it again.
   */
  private get _bubbleFits(): boolean {
    return this._variant === "floating";
  }

  private get _resolvedItems(): ResolvedItem[] {
    const cfg = this._config;
    if (!cfg?.items?.length) return [];
    const accent = resolveThemeColor(cfg.accent_color ?? DEFAULT_NAV_COLOR);

    // A variant without a round button still has somewhere to put what the
    // button would have held: the bar itself. The entries become ordinary ones
    // at the end of it rather than disappearing, and a bar that outgrows the
    // screen already scrolls instead of clipping its last entry. The config is
    // untouched either way, so switching to a floating bar puts them back
    // behind the button.
    const quelle: NavItemConfig[] =
      this._bubbleFits || this._variant === "sheet"
        ? cfg.items
        : [...cfg.items, ...this._actionMenu];

    const out: ResolvedItem[] = [];
    quelle.forEach((item, index) => {
      if (this._resolveBool(item.hidden)) return;
      if (!this._forThisUser(item)) return;
      const color = resolveThemeColor(this._resolve(item.color) || accent);
      const active = this._isActive(item);
      const icon = this._resolve(item.icon) || DEFAULT_NAV_ICON;
      out.push({
        index,
        config: item,
        name: this._resolve(item.name) ?? "",
        icon: active ? this._resolve(item.active_icon) || icon : icon,
        picture: this._pictureFor(item),
        color,
        disabled: this._resolveBool(item.disabled),
        active,
        badge: this._badgeFor(item, color),
      });
    });
    return out;
  }

  // ---- actions -------------------------------------------------------------

  /** Whether this entry's submenu opens on a tap rather than on a hold. */
  private _submenuOnTap(index: number): boolean {
    const item = this._config?.items?.[index];
    if (!item?.submenu?.length) return false;
    return (this._config?.submenu_trigger ?? "tap") === "tap";
  }

  private _submenuOnHold(index: number): boolean {
    const item = this._config?.items?.[index];
    if (!item?.submenu?.length) return false;
    return (this._config?.submenu_trigger ?? "tap") === "hold";
  }

  private _tapHoldFor(item: ResolvedItem): TapHold {
    let handler = this._tapHolds.get(item.index);
    if (!handler) {
      handler = new TapHold({
        hasHold: () => {
          if (this._submenuOnHold(item.index)) return true;
          const cfg = this._config?.items?.[item.index];
          return isActionable(cfg?.hold_action) && !!cfg?.hold_action;
        },
        hasDoubleTap: () => {
          const cfg = this._config?.items?.[item.index];
          return isActionable(cfg?.double_tap_action) && !!cfg?.double_tap_action;
        },
        onTap: () => {
          if (this._submenuOnTap(item.index)) {
            this._toggleSubmenu(item.index);
            return;
          }
          this._runItemAction(item.index, "tap");
        },
        onHold: () => {
          if (this._submenuOnHold(item.index)) {
            this._toggleSubmenu(item.index);
            return;
          }
          this._runItemAction(item.index, "hold");
        },
        onDoubleTap: () => this._runItemAction(item.index, "double_tap"),
      });
      this._tapHolds.set(item.index, handler);
    }
    return handler;
  }

  // ---- submenu -------------------------------------------------------------

  private _toggleSubmenu(index: number): void {
    if (this._submenuFor === index) {
      this._closeSubmenu();
      return;
    }
    const anchor = this.renderRoot?.querySelector<HTMLElement>(
      `.item[data-index="${index}"]`,
    );
    this._submenuAnchor = anchor?.getBoundingClientRect();
    this._submenuFor = index;
    this._submenuLeaving = undefined;
    if (this._config?.haptics !== false) fireHaptic(this, "selection");
    this._syncPopupListeners();
  }

  private _closeSubmenu(): void {
    if (this._submenuFor === undefined) return;
    window.clearTimeout(this._submenuLeaveTimer);
    if (this.isConnected && shouldAnimate(this._config?.animation)) {
      this._submenuLeaving = this._submenuFor;
      this._submenuLeaveTimer = window.setTimeout(() => (this._submenuLeaving = undefined), NAV_SUBMENU_OUT_MS);
    }
    this._submenuFor = undefined;
    this._syncPopupListeners();
  }

  /**
   * Holds the document-level listeners for exactly as long as something is
   * open. Scoped rather than permanent: a nav card sits on every view, and a
   * listener per card firing on every click on the dashboard buys nothing.
   *
   * Two things can be open — a submenu and the action button's menu — so the
   * listeners are counted by whether either is, not added and removed by each
   * in turn, which would have let one close cancel the other's listeners.
   */
  private _syncPopupListeners(): void {
    const open = this._submenuFor !== undefined || this._actionMenuOpen || (this._sheetOpen && this._variant === "sheet" && !this._editing);
    const wanted = this.isConnected && open;
    if (wanted === this._popupListening) return;
    this._popupListening = wanted;
    if (wanted) {
      document.addEventListener("click", this._onDocumentClick, true);
      document.addEventListener("keydown", this._onDocumentKey);
      window.addEventListener("scroll", this._onPopupScroll, { passive: true, capture: true });
    } else {
      document.removeEventListener("click", this._onDocumentClick, true);
      document.removeEventListener("keydown", this._onDocumentKey);
      window.removeEventListener("scroll", this._onPopupScroll, { capture: true });
    }
  }

  /** A segmented bar scrolls with the page; its submenu would stay behind. */
  private _onPopupScroll = (e: Event): void => {
    if (this._variant !== "segmented" || e.composedPath().includes(this)) return;
    this._closeSubmenu();
  };

  private _popupListening = false;

  private _onDocumentClick = (e: Event): void => {
    // composedPath crosses the shadow boundary, which a plain `contains` check
    // does not — without it every click inside the menu would close it.
    if (e.composedPath().includes(this)) return;
    this._closeSubmenu();
    this._closeActionMenu();
  };

  private _onDocumentKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      // A sheet over the page takes the key itself.
      if (e.composedPath().some((n) => n instanceof HTMLDialogElement)) return;
      e.stopPropagation();
      if (this._submenuFor === undefined && !this._actionMenuOpen) {
        this._setSheetOpen(false);
        return;
      }
      // The focus goes back to what opened the menu; left on an entry of it,
      // it would be lost with the entry.
      const focused = this.shadowRoot?.activeElement;
      const opener = focused?.closest(".submenu")
        ? this.renderRoot.querySelector<HTMLElement>(`.item[data-index="${this._submenuFor}"]`)
        : focused?.closest(".action-menu")
          ? this.renderRoot.querySelector<HTMLElement>(".bubble")
          : null;
      this._closeSubmenu();
      this._closeActionMenu();
      opener?.focus();
    }
  };

  private _runSubmenuEntry(itemIndex: number, entryIndex: number): void {
    const entry = this._config?.items?.[itemIndex]?.submenu?.[entryIndex];
    if (!entry) return;
    this._closeSubmenu();
    const action =
      entry.tap_action ??
      (entry.path
        ? ({ action: "navigate", navigation_path: entry.path } as HaActionConfig)
        : undefined);
    if (!action || !isActionable(action)) return;
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    this._dispatch(action);
  }

  /** The action an entry runs when nothing is configured: go where it points. */
  private _defaultTap(item: NavItemConfig): HaActionConfig | undefined {
    if (!item.path) return { action: "none" };
    return { action: "navigate", navigation_path: item.path };
  }

  private _runItemAction(index: number, kind: "tap" | "hold" | "double_tap"): void {
    const item = this._config?.items?.[index];
    if (!item) return;
    if (this._resolveBool(item.disabled)) return;

    const action =
      kind === "tap"
        ? (item.tap_action ?? this._defaultTap(item))
        : kind === "hold"
          ? item.hold_action
          : item.double_tap_action;
    if (!action || !isActionable(action)) return;

    if (this._config?.haptics !== false) {
      fireHaptic(this, kind === "hold" ? "medium" : "light");
    }
    this._flashPress(index);
    this._dispatch(action);
  }

  /**
   * The bar carries no state of its own between a tap and the new page drawing,
   * so the press morph is the only confirmation that the tap landed.
   */
  private _flashPress(index: number): void {
    if (!shouldAnimate(this._config?.animation)) return;
    this._pressed = index;
    window.clearTimeout(this._pressTimer);
    this._pressTimer = window.setTimeout(() => {
      this._pressed = undefined;
    }, NAV_PRESS_MS);
  }

  // ---- swipe navigation ----------------------------------------------------

  private readonly _swipeIntent = new SliderIntent();
  /** The swipe under way: where it started, how fast it moves, what it would reach. */
  private _swipe?: {
    x0: number;
    lastX: number;
    lastT: number;
    velocity: number;
    dx: number;
    prev?: SwipeNeighbour;
    next?: SwipeNeighbour;
    moved: HTMLElement;
    baseTransform: string;
    /** The travelling marker's width at rest, and its corner radius in px. */
    width: number;
    radius: number;
    /** The marker's middle at rest, and every entry's icon and label start. */
    home: number;
    parts: Map<string, number>;
    /** The glide of icons and labels toward the layout of `going`. */
    glide?: { going?: SwipeNeighbour; t0: number; from: Map<string, number> };
    /** Let go toward a neighbour: the page is about to change. */
    committed?: boolean;
    /** The neighbour the finger is taking the bar to, once it has moved. */
    going?: SwipeNeighbour;
    offsets: Map<string, number>;
    /** An inactive label's weight, for the entry being left. */
    restWeight: string;
  };
  /**
   * Lays the bar out as it will be with `to` active instead of `from`, on a
   * hidden copy in the same place, and reads off the box the marker will
   * cover and where the entry's first piece of ink (icon, else label) starts.
   */
  private _futureLayout(
    bar: HTMLElement,
    from: number,
    to: number,
  ): Pick<SwipeNeighbour, "glyphLeft" | "labelLeft" | "labelFont" | "parts"> & { box: DOMRect } | undefined {
    const outer = (bar.parentElement?.classList.contains("bar-row") ? bar.parentElement : bar) as HTMLElement;
    const parent = outer.parentNode;
    if (!parent) return undefined;
    const place = (outer.parentElement ?? outer).getBoundingClientRect();
    const wrap = document.createElement("div");
    wrap.setAttribute("aria-hidden", "true");
    wrap.style.cssText = `position: fixed; left: ${place.left}px; top: ${place.top}px; width: ${place.width}px; visibility: hidden; pointer-events: none; contain: layout style;`;
    const copy = outer.cloneNode(true) as HTMLElement;
    wrap.append(copy);
    const visibleFor = (rule: NavLabelVisibility, active: boolean): boolean =>
      rule === "always" || (rule === "active_only" && active) || (rule === "inactive_only" && !active);
    const item = (index: number) => copy.querySelector<HTMLElement>(`.item[data-index="${index}"]`);
    const was = item(from);
    const will = item(to);
    if (!was || !will) return undefined;
    copy.querySelectorAll(".swipe-ink, .marker").forEach((n) => n.remove());
    // A cloned icon has not drawn itself yet, and has no size until it does.
    const real = bar.querySelector<HTMLElement>(".item .glyph ha-icon");
    if (real) {
      const r = real.getBoundingClientRect();
      copy.querySelectorAll<HTMLElement>("ha-icon").forEach((n) => {
        n.style.cssText = `display: inline-block; width: ${r.width}px; height: ${r.height}px;`;
      });
    }
    copy.querySelectorAll(".swipe-unseen").forEach((n) => n.classList.remove("swipe-unseen"));
    copy.classList.remove("swipe-inked");
    const glyph = was.querySelector(":scope > .glyph");
    was.classList.remove("active");
    will.classList.add("active");
    if (!visibleFor(this._iconVisibility, false)) glyph?.remove();
    if (visibleFor(this._iconVisibility, true) && !will.querySelector(":scope > .glyph") && glyph) {
      const icon = glyph.cloneNode(true) as HTMLElement;
      const name = this._resolvedItems.find((i) => i.index === to)?.icon;
      if (name) icon.querySelector("ha-icon")?.setAttribute("icon", name);
      icon.querySelectorAll(".badge").forEach((n) => n.remove());
      will.prepend(icon);
    }
    // The same for a label only the active entry has: without it the pill was
    // sent to a place too narrow for it, and jumped to its width on arrival.
    const label = was.querySelector<HTMLElement>(":scope > .label");
    if (!visibleFor(this._labelVisibility, false)) label?.remove();
    const text = this._resolvedItems.find((i) => i.index === to)?.name;
    if (text && visibleFor(this._labelVisibility, true) && !will.querySelector(":scope > .label")) {
      const name = document.createElement("span");
      name.className = "label";
      name.dataset.text = text;
      name.textContent = text;
      const glyphNow = will.querySelector(":scope > .glyph");
      if (glyphNow) glyphNow.after(name);
      else will.prepend(name);
    }
    for (const node of [was, will]) {
      const hasGlyph = !!node.querySelector(":scope > .glyph");
      node.classList.toggle("labels-only", !hasGlyph);
      node.classList.toggle("icons-only", hasGlyph && !node.querySelector(":scope > .label"));
    }
    parent.append(wrap);
    // A bar wider than the screen: the next page's bar takes this one's
    // scroll, then brings its active entry into view — so does the copy.
    const ghostBar = (copy.classList.contains("bar") ? copy : copy.querySelector<HTMLElement>(".bar")) ?? copy;
    ghostBar.scrollLeft = bar.scrollLeft;
    if (ghostBar.scrollWidth - ghostBar.clientWidth > 1) scrollIntoBar(ghostBar, will);
    try {
      const box = ((this._stacked ? will.querySelector<HTMLElement>(":scope > .glyph") : null) ?? will).getBoundingClientRect();
      const glyphEl = will.querySelector<HTMLElement>(":scope > .glyph");
      const labelEl = will.querySelector<HTMLElement>(":scope > .label");
      // Relative to the copy's own frame, then put back where the bar's is.
      const dx = place.left - wrap.getBoundingClientRect().left;
      const font = labelEl ? getComputedStyle(labelEl) : undefined;
      const parts = new Map<string, number>();
      for (const node of copy.querySelectorAll<HTMLElement>(".item")) {
        for (const kind of ["glyph", "label"]) {
          const part = node.querySelector<HTMLElement>(`:scope > .${kind}`);
          if (part) parts.set(`${node.dataset.index}:${kind}`, part.getBoundingClientRect().left + dx);
        }
      }
      return {
        parts,
        box: new DOMRect(box.left + dx, box.top, box.width, box.height),
        glyphLeft: glyphEl ? glyphEl.getBoundingClientRect().left + dx : undefined,
        labelLeft: labelEl ? labelEl.getBoundingClientRect().left + dx : undefined,
        labelFont: font ? { size: font.fontSize, weight: font.fontWeight } : undefined,
      };
    } finally {
      wrap.remove();
    }
  }

  /** Whether the bar scrolls sideways — then a swipe is the bar's, not ours. */
  @state() private _barOverflows = false;
  /**
   * While a travelling pill is dragged, each entry carries a second copy of
   * its icon and label in the active ink, cut to the pill's outline. Where the
   * pill covers an entry — all of it, half of it, a letter of it — the ink is
   * the one that belongs on the pill, and outside it the one that belongs on
   * the bar. Swapping the active class instead would turn a whole word over at
   * once, with half of it still on the wrong background.
   */
  @state() private _swipeInk = false;
  /** The frame or two after a swipe's drawing is taken down (see _endSwipeInk). */
  @state() private _swipeEnding = false;

  /**
   * Which way the finger has gone, in the sense the swipe helpers count it:
   * negative is toward the next entry. With the pill following the finger a
   * swipe to the left goes left; inverted, the finger pulls the next one in.
   */
  private _swipeAlong(fingerDx: number): number {
    return this._config?.swipe_direction === "inverted" ? fingerDx : -fingerDx;
  }

  /** The fill of the travelling marker. */
  private _markerFill(): string {
    const cfg = this._config;
    const accent = resolveThemeColor(cfg?.accent_color ?? DEFAULT_NAV_COLOR);
    return (cfg?.active_style ?? "tint") === "solid"
      ? fillColor(this, accent)
      : tintOn(this, accent, cfg?.accent_opacity, NAV_ITEM_TINT);
  }

  /**
   * Cuts the pill out of every entry: the pill-ink copy is shown only inside
   * it, the entry's own icon and label only outside it. Both are clip paths in
   * each element's own box, so nothing is painted that the marker does not
   * already show — the copy carries no fill of its own, which an entry's box
   * would square off wherever the pill is wider than the entry.
   */
  private _paintSwipeInk(s: NonNullable<typeof this._swipe>): void {
    // In this order, in one frame: the entries' own ink moves, the copies are
    // pinned to it, and only then is the pill cut out of both.
    this._shiftSwipeBase(s);
    this._placeSwipeCopies(s);
    const pill = s.moved.getBoundingClientRect();
    const shape = (box: DOMRect): string => {
      const x = pill.left - box.left;
      const y = pill.top - box.top;
      const w = pill.width;
      const h = pill.height;
      const r = Math.max(0, Math.min(s.radius, w / 2, h / 2));
      return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${
        x + w - r
      } ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
    };
    // Only what the pill touches is cut. Everything else keeps no clip at
    // all, and is not written to: a clip path rewritten every frame has the
    // text under it redrawn every frame, and on a phone that shimmers.
    const touches = (box: DOMRect) => box.right > pill.left - 1 && box.left < pill.right + 1;
    const set = (node: HTMLElement, name: string, value: string | null) => {
      if (node.style.getPropertyValue(name) === (value ?? "")) return;
      if (value === null) node.style.removeProperty(name);
      else node.style.setProperty(name, value);
    };
    for (const ink of this.renderRoot.querySelectorAll<HTMLElement>(".swipe-ink")) {
      const pieces = Array.from(ink.children).map((c) => c.getBoundingClientRect());
      const near = pieces.some(touches);
      set(ink, "--swipe-clip", near ? `path('${shape(ink.getBoundingClientRect())}')` : null);
      for (const part of Array.from(ink.parentElement?.children ?? [])) {
        if (part === ink || !(part instanceof HTMLElement)) continue;
        const box = part.getBoundingClientRect();
        set(
          part,
          "--swipe-hole",
          touches(box) ? `path(evenodd, 'M-9999 -9999H9999V9999H-9999Z${shape(box)}')` : null,
        );
      }
    }
  }

  /**
   * Where the bar is heading: the neighbour on the side the pill has moved
   * to, once it has moved at all.
   */
  private _swipeGoing(s: NonNullable<typeof this._swipe>): SwipeNeighbour | undefined {
    return s.going;
  }

  /**
   * Puts every entry's pill-ink copy where that entry's ink will be once the
   * page has changed — the same place its own icon and label go to (see
   * _shiftSwipeBase), so the two never show the same letters twice. The one
   * the pill heads for is drawn as active, at the active type.
   */
  private _placeSwipeCopies(s: NonNullable<typeof this._swipe>): void {
    const going = this._swipeGoing(s);
    for (const copy of this.renderRoot.querySelectorAll<HTMLElement>(".bar .item > .swipe-ink")) {
      const index = (copy.parentElement as HTMLElement).dataset.index;
      const glyph = copy.querySelector<HTMLElement>(":scope > .glyph");
      const label = copy.querySelector<HTMLElement>(":scope > .label");
      // Only the entry the pill is heading for is drawn as active — its icon,
      // its type. Every other one looks under the pill as it does beside it,
      // or an icon still to come would show at the pill's edge.
      const item0 = copy.parentElement as HTMLElement;
      const heading = going !== undefined && String(going.index) === index;
      const current = item0.classList.contains("active");
      if (label) {
        label.style.fontSize = heading && going?.labelFont ? going.labelFont.size : "";
        label.style.fontWeight =
          heading && going?.labelFont ? going.labelFont.weight : current && going ? s.restWeight : "";
      }
      if (glyph) {
        const own = item0.querySelector<HTMLElement>(":scope > .glyph");
        const shown = heading || current || (!!own && !own.classList.contains("swipe-unseen"));
        glyph.style.visibility = shown ? "" : "hidden";
        // Once let go, the entry being left fades its icon out on the way —
        // the next page's bar does not have it — rather than lose it at once.
        glyph.style.opacity = current && s.committed ? "0" : "";
      }
      // Where it sits untranslated, read afresh every frame: cached once, it
      // was taken before the copy's own layout had settled on a first swipe.
      const homeOf = (node: HTMLElement | null) =>
        node ? node.getBoundingClientRect().left - parseFloat(node.dataset.by ?? "0") : NaN;
      // Pinned to the entry's own label wherever that is this frame — gliding
      // to its place or standing there — so copy and label never part.
      const item = copy.parentElement as HTMLElement;
      const own = item.querySelector<HTMLElement>(":scope > .label");
      const ownGlyph = item.querySelector<HTMLElement>(":scope > .glyph");
      const futureLabel = going?.parts.get(`${index}:label`);
      const futureGlyph = going?.parts.get(`${index}:glyph`);
      // The icon keeps the gap it will have, or the one the copy has.
      const gap =
        futureLabel !== undefined && futureGlyph !== undefined
          ? futureLabel - futureGlyph
          : homeOf(label) - homeOf(glyph);
      let labelAt = own ? own.getBoundingClientRect().left : undefined;
      let glyphAt = labelAt !== undefined ? labelAt - gap : undefined;
      if (labelAt === undefined && ownGlyph) {
        glyphAt = ownGlyph.getBoundingClientRect().left;
        labelAt = glyphAt + gap;
      }
      for (const [node, at] of [
        [glyph, glyphAt],
        [label, labelAt],
      ] as const) {
        if (!node) continue;
        const dpr = window.devicePixelRatio || 1;
        const raw = at === undefined || Number.isNaN(at) ? 0 : at - homeOf(node);
        const by = Math.round(raw * dpr) / dpr;
        node.dataset.by = String(by);
        node.style.translate = by ? `${by}px 0` : "";
      }
    }
  }


  /**
   * Sends every entry's own icon and label to where the bar will have them
   * once the page has changed, as soon as it is clear which way the swipe
   * goes — they glide there once and stand, rather than creep along with the
   * pill, and glide back if the pill returns home.
   */
  private _shiftSwipeBase(s: NonNullable<typeof this._swipe>): void {
    const going = this._swipeGoing(s);
    const now = performance.now();
    if (!s.glide || s.glide.going !== going) s.glide = { going, t0: now, from: new Map(s.offsets) };
    const t = Math.min(1, (now - s.glide.t0) / SWIPE_SETTLE_MS);
    const ease = 1 - (1 - t) ** 3;
    for (const part of this.renderRoot.querySelectorAll<HTMLElement>(".bar .item > .glyph, .bar .item > .label")) {
      const key = `${(part.parentElement as HTMLElement).dataset.index}:${
        part.classList.contains("glyph") ? "glyph" : "label"
      }`;
      const home = s.parts.get(key);
      const then = going?.parts.get(key);
      // Less than a pixel is the layout's rounding, not a move: an entry the
      // swipe does not change stays exactly where it is. A shift lands on
      // whole device pixels, or text redrawn at a fraction of one shimmers.
      const raw = home !== undefined && then !== undefined ? then - home : 0;
      const to = Math.abs(raw) < 1 ? 0 : raw;
      const from = s.glide.from.get(key) ?? 0;
      const dpr = window.devicePixelRatio || 1;
      const at = Math.round((from + (to - from) * ease) * dpr) / dpr;
      s.offsets.set(key, at);
      part.style.translate = at ? `${at}px 0` : "";
      // The entry being left takes its resting weight as soon as the way is
      // clear, as it takes its resting place; each label holds the room of
      // its heavier self, so nothing moves for it.
      if (part.classList.contains("label") && part.parentElement?.classList.contains("active")) {
        part.style.fontWeight = going ? s.restWeight : "";
      }
    }
  }



  /**
   * Repaints the cut-outs every frame while the swipe is drawn: the pill
   * glides on its own after release, and the icons and labels glide to their
   * places, both without a pointer event to repaint on.
   */
  private _inkFollowing = false;

  /** The swipe whose drawing is up — the one the frame loop paints. */
  private _inkFor?: NonNullable<typeof this._swipe>;

  private _followSwipeInk(s: NonNullable<typeof this._swipe>): void {
    // Always the latest swipe: one begun while the last still glides home
    // takes the loop over rather than leaving it painting the old one.
    this._inkFor = s;
    if (this._inkFollowing) return;
    this._inkFollowing = true;
    const tick = () => {
      if (!this._swipeInk || !this._inkFor) {
        this._inkFollowing = false;
        return;
      }
      this._paintSwipeInk(this._inkFor);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }


  /**
   * Takes the swipe's drawing down — for `s` only, when given: a timer or a
   * finished slide of an earlier swipe must not take down the one now under
   * the finger.
   */
  private _endSwipeInk(s?: NonNullable<typeof this._swipe>): void {
    if (s && this._inkFor !== s) return;
    this._inkFor = undefined;
    this._swipeInk = false;
    // The entries hand their dimming back from their parts to themselves; an
    // entry fading its own opacity back in over that would flash every
    // inactive label brighter for a moment.
    this._swipeEnding = true;
    requestAnimationFrame(() => requestAnimationFrame(() => (this._swipeEnding = false)));
    // The glide off first: clearing the shifts with it still on would glide
    // them back over the layout the bar now really has.
    const bar = this.renderRoot.querySelector(".bar");
    bar?.classList.add("swipe-ending");
    bar?.classList.remove("swipe-inked");
    for (const part of this.renderRoot.querySelectorAll<HTMLElement>(".bar .item > *")) {
      part.style.removeProperty("--swipe-hole");
      part.style.translate = "";
      part.style.fontWeight = "";
    }
  }

  /** The bar does not scroll under the finger: swiping has it to itself. */
  private get _barScrollLocked(): boolean {
    return this._config?.swipe_navigation === true && this._config.bar_scroll === false && !this._editing;
  }

  private get _swipeEnabled(): boolean {
    return (
      this._config?.swipe_navigation === true &&
      !this._editing &&
      (!this._barOverflows || this._barScrollLocked)
    );
  }

  /** The entries a swipe can land on, in bar order: visible, enabled, navigating. */
  private _swipeTargets(): { index: number; path: string; active: boolean }[] {
    const out: { index: number; path: string; active: boolean }[] = [];
    for (const item of this._resolvedItems) {
      if (item.disabled) continue;
      const tap = item.config.tap_action ?? this._defaultTap(item.config);
      if (tap?.action !== "navigate" || !tap.navigation_path) continue;
      out.push({ index: item.index, path: tap.navigation_path, active: item.active });
    }
    return out;
  }

  private _syncBarOverflow(): void {
    // Not mid-swipe: the pill-ink copies stick out of their entries, and a bar
    // that then counts as too wide stops answering the finger that is on it.
    if (this._swipe || this._swipeInk) return;
    const bar = this.renderRoot.querySelector<HTMLElement>(".bar");
    if (!bar) return;
    const overflows = bar.scrollWidth - bar.clientWidth > 1;
    if (overflows !== this._barOverflows) this._barOverflows = overflows;
  }

  private _onSwipeDown = (e: PointerEvent): void => {
    if (!this._swipeEnabled || e.pointerType !== "touch") return;
    this._swipeIntent.down(e);
  };

  private _onSwipeMove = (e: PointerEvent): void => {
    if (!this._swipeEnabled) return;
    const phase = this._swipeIntent.move(e);
    if (phase === "start") this._beginSwipe(e);
    if (!this._swipe || phase === "none") return;
    const s = this._swipe;
    const now = e.timeStamp;
    const dt = Math.max(1, now - s.lastT);
    // Smoothed, so one jittery sample does not decide a flick.
    s.velocity = s.velocity * 0.6 + ((e.clientX - s.lastX) / dt) * 0.4;
    s.lastX = e.clientX;
    s.lastT = now;
    s.dx = e.clientX - s.x0;
    const along = this._swipeAlong(s.dx);
    const toward = along < 0 ? s.next : s.prev;
    const shown = swipeShown({
      dx: along,
      distance: toward?.distance ?? 0,
      hasPrev: !!s.prev,
      hasNext: !!s.next,
    });
    // The finger says where the bar is going, not the pill: on a bar that
    // scrolls to bring the next entry in, the pill may barely move.
    s.going = Math.abs(s.dx) >= SWIPE_GOING_PX ? toward : undefined;
    if (toward && toward.distance > 0) this._placeSwipePill(s, toward, Math.min(1, Math.abs(shown) / toward.distance));
    // Past either end: a damped give, toward nothing.
    else s.moved.style.transform = `${s.baseTransform} translateX(${-shown}px)`;
    if (this._swipeInk) this._paintSwipeInk(s);
  };

  /**
   * Puts the dragged pill `shift` px from home (rightwards positive, toward
   * the next entry). A travelling marker also takes on the width of the entry
   * it is heading for, in proportion, so it arrives the size it will stay.
   */
  private _placeSwipePill(s: NonNullable<typeof this._swipe>, toward: SwipeNeighbour, share: number): void {
    let left = toward.shift * share;
    if (s.moved.classList.contains("marker")) {
      const width = s.width + (toward.width - s.width) * share;
      s.moved.style.width = `${width}px`;
      left -= (width - s.width) / 2;
    }
    s.moved.style.transform = `${s.baseTransform} translateX(${left}px)`;
  }

  private _beginSwipe(e: PointerEvent): void {
    const bar = this.renderRoot.querySelector<HTMLElement>(".bar");
    const targets = this._swipeTargets();
    const at = targets.findIndex((t) => t.active);
    if (!bar || at === -1) return;
    const el = (index: number) => bar.querySelector<HTMLElement>(`.item[data-index="${index}"]`);
    const active = el(targets[at].index);
    if (!active) return;
    const centre = (node: HTMLElement) => {
      const r = node.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    // Where the pill and the entry's ink will be once the page has changed:
    // laid out for real on a hidden copy of the bar, because the entries
    // reflow when one gains its icon and another loses it.
    const neighbour = (t?: { index: number; path: string }) => {
      if (!t || !el(t.index)) return undefined;
      const future = this._futureLayout(bar, targets[at].index, t.index);
      if (!future) return undefined;
      const box = future.box;
      const node = el(t.index)!;
      return {
        ...t,
        distance: Math.abs(centre(node) - centre(active)),
        shift: box.left + box.width / 2 - centre(active),
        width: box.width,
        glyphLeft: future.glyphLeft,
        labelLeft: future.labelLeft,
        labelFont: future.labelFont,
        parts: future.parts,
      };
    };
    const moved = this._sliding ? bar.querySelector<HTMLElement>(".marker") : active;
    if (!moved) return;
    capturePointer(bar, e);
    // The entry under the finger saw the press, not the rest of it.
    for (const h of this._tapHolds.values()) h.abandon();
    moved.style.transition = "none";
    this._swipe = {
      x0: e.clientX,
      lastX: e.clientX,
      lastT: e.timeStamp,
      velocity: 0,
      dx: 0,
      prev: neighbour(targets[at - 1]),
      next: neighbour(targets[at + 1]),
      moved,
      baseTransform: moved === active ? "" : moved.style.transform,
      width: moved.getBoundingClientRect().width,
      radius: parseFloat(getComputedStyle(moved).borderTopLeftRadius) || 0,
      home: centre(moved),
      offsets: new Map(),
      restWeight: (() => {
        const rest = bar.querySelector<HTMLElement>(".item:not(.active) > .label");
        return rest ? getComputedStyle(rest).fontWeight : "400";
      })(),
      parts: new Map(
        Array.from(bar.querySelectorAll<HTMLElement>(".item > .glyph, .item > .label")).map((part) => [
          `${(part.parentElement as HTMLElement).dataset.index}:${part.classList.contains("glyph") ? "glyph" : "label"}`,
          part.getBoundingClientRect().left,
        ]),
      ),
    };
    // Only a marker of its own can be cut out of the entries: without one the
    // active entry itself travels, label and all.
    this._swipeInk = moved !== active;
    if (this._swipeInk) this._followSwipeInk(this._swipe);
    this._closeSubmenu();
  }

  private _onSwipeUp = (e: PointerEvent): void => {
    this._swipeIntent.up(e);
    this._endSwipe();
  };

  private _onSwipeCancel = (e: PointerEvent): void => {
    this._swipeIntent.cancel(e);
    this._endSwipe(true);
  };

  private _endSwipe(cancelled = false): void {
    const s = this._swipe;
    if (!s) return;
    this._swipe = undefined;
    const along = this._swipeAlong(s.dx);
    const outcome: SwipeDirection | undefined = cancelled
      ? undefined
      : swipeOutcome({
          dx: along,
          velocity: this._swipeAlong(s.velocity),
          distance: (along < 0 ? s.next : s.prev)?.distance ?? 0,
          hasPrev: !!s.prev,
          hasNext: !!s.next,
        });
    // Back to the stylesheet's transition, so the pill glides the rest of the
    // way — home, or on to the entry it was sent to — with the ink following.
    s.moved.style.transition = "";
    if (!outcome) {
      // Home: the bar goes back to the layout it has.
      s.going = undefined;
      if (s.moved.classList.contains("marker")) s.moved.style.width = `${s.width}px`;
      s.moved.style.transform = s.baseTransform;
      if (this._swipeInk) {
        this._followSwipeInk(s);
        // Home, and the icons and labels glided back after it.
        setTimeout(() => this._endSwipeInk(s), NAV_MARKER_SLIDE_MS + SWIPE_SETTLE_MS);
      }
      return;
    }
    const target = outcome === "next" ? s.next! : s.prev!;
    s.committed = true;
    s.going = target;
    // The finger has drawn the move already: the pill just settles, here, and
    // the next page's bar takes over without a spring or stretch of its own.
    this._placeSwipePill(s, target, 1);
    if (this._swipeInk) this._followSwipeInk(s);
    const settle = () => {
      this._endSwipeInk(s);
      // A new swipe has the pill now.
      if (this._swipe) return;
      // Wherever the page now says it belongs.
      if (s.moved.classList.contains("marker")) this._placeMarker();
      else s.moved.style.transform = s.baseTransform;
    };
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    // Straight to the router: the slide below is the transition, and
    // `_dispatch` would start a second one around it.
    const navigate = () => {
      markerHandoff = undefined;
      selfNavAt = performance.now();
      handleAction(this, this.hass, { action: "navigate", navigation_path: target.path });
    };
    if (!shouldAnimate(this._config?.animation) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      settle();
      navigate();
      return;
    }
    setSlideDuration(this._slideMs());
    void slideToPage(outcome, this, navigate, () => this._arrivedBar()).finally(settle);
  }

  // ---- sheet ---------------------------------------------------------------

  /**
   * True while the dashboard is being edited. A sheet that docks itself to the
   * screen there covers the very card the editor is trying to show, so it
   * renders inline and open instead — the same reasoning the heading card uses
   * for not hiding its siblings in edit mode.
   */
  private get _editing(): boolean {
    const self = this as unknown as { editMode?: boolean; preview?: boolean };
    if (self.editMode || self.preview) return true;
    const wrapper = this.parentElement as unknown as
      | { editMode?: boolean; preview?: boolean }
      | null;
    if (wrapper?.editMode || wrapper?.preview) return true;
    // Docked to the screen it floated over the dialog and hid its buttons
    // (reported on Reddit for 2.7.0), so it renders inline there.
    if (inCardDialog(this)) return true;
    return this._dashboardEditMode();
  }

  /**
   * Whether the dashboard as a whole is being edited, read from the element
   * that actually owns that state.
   *
   * The flags on the card and its immediate wrapper are the documented way and
   * they cover the card picker's preview, but they are not set in every edit
   * context — a card that trusted only those stayed docked to the screen while
   * the view around it was in edit mode, so its slot in the grid was empty and
   * there was nothing to click. Walking up to the Lovelace root and asking it
   * is the authoritative answer; anything unexpected on the way just means the
   * card falls back to the flags above.
   */
  private _dashboardEditMode(): boolean {
    let node: Node | null = this;
    for (let depth = 0; depth < 14 && node; depth++) {
      const lovelace = (node as { lovelace?: { editMode?: boolean } }).lovelace;
      if (lovelace && typeof lovelace.editMode === "boolean") return lovelace.editMode;
      const parent: Node | null =
        (node as Element).parentElement ??
        ((node as unknown as { parentNode?: Node }).parentNode ?? null);
      node =
        parent && (parent as ShadowRoot).host ? (parent as ShadowRoot).host : parent;
    }
    return false;
  }

  /** Whether this instance is the one that gets to dock to the screen. */
  private get _isPrimarySheet(): boolean {
    for (const card of connectedSheets) {
      if (card._variant !== "sheet" || card._editing) continue;
      return card === this;
    }
    return true;
  }

  /**
   * Whether the drawer has anything in it.
   *
   * A sheet with nothing configured draws a grip that opens an empty box, and
   * from the outside that is indistinguishable from a broken one — reported as
   * "I pull it and nothing happens". Without content the card renders as the
   * floating bar it otherwise is, and the editor says why.
   */
  private get _sheetHasContent(): boolean {
    const cfg = this._config;
    return !!(
      cfg?.sheet_items?.length ||
      cfg?.sheet_cards?.length ||
      cfg?.sheet_title ||
      cfg?.sheet_action?.icon ||
      // An action menu empties into the drawer on this variant, so a card whose
      // only extra entries live there still has a drawer worth drawing. Without
      // this the sheet fell back to a plain bar and the entries vanished with
      // the drawer that was meant to hold them.
      (this._variant === "sheet" && cfg?.action_button?.menu?.length)
    );
  }

  /**
   * Width classes that have a drawer configured but use a variant without one.
   *
   * The root `style` only applies where no per-width block overrides it, so a
   * card set to `sheet` with `mobile: { style: floating }` has a drawer full of
   * shortcuts that the phone — the one device it was meant for — never shows a
   * grip for. Nothing is broken and nothing errors; the drawer simply is not
   * reachable there, which is worth saying out loud in the editor.
   */
  private get _drawerlessWidths(): TranslationKey[] {
    const cfg = this._config;
    if (!cfg || !this._sheetHasContent) return [];
    const out: TranslationKey[] = [];
    const rootIsSheet = (cfg.style ?? "footer") === "sheet";
    const check = (block: NavLayoutConfig | undefined, key: TranslationKey): void => {
      const effective = block?.style ?? cfg.style ?? "footer";
      if (effective !== "sheet" && (rootIsSheet || block?.style)) out.push(key);
    };
    check(cfg.desktop, "editor_nav_desktop");
    check(cfg.mobile, "editor_nav_mobile");
    return out;
  }

  private get _sheetTarget(): CollapseTarget {
    // Cards carry no id, so the key is what identifies this sheet to a reader:
    // the page it is on and its own title.
    const label = this._config?.sheet_title ?? this._config?.name ?? "";
    return {
      entity: this._config?.sheet_state_entity,
      storageKey: `${SHEET_STORAGE_PREFIX}:${location.pathname}:${label}`,
      defaultCollapsed: (this._config?.sheet_default ?? "collapsed") !== "expanded",
    };
  }

  private _readSheetOpen(): boolean {
    const cfg = this._config;
    if (!cfg) return false;
    const mode = cfg.sheet_default ?? "collapsed";
    // An entity is an explicit request to share the state — with another
    // device, or with an automation — so it wins over a fixed initial state.
    if (cfg.sheet_state_entity || mode === "remember") {
      return !readCollapsed(this.hass, this._sheetTarget);
    }
    return mode === "expanded";
  }

  private _setSheetOpen(open: boolean): void {
    this._sheetFraction = open ? 1 : 0;
    if (this._sheetOpen === open) return;
    this._sheetOpen = open;
    const mode = this._config?.sheet_default ?? "collapsed";
    if (this._config?.sheet_state_entity || mode === "remember") {
      writeCollapsed(this.hass, this._sheetTarget, !open);
    }
    if (this._config?.haptics !== false) fireHaptic(this, "light");
  }

  /**
   * A tap anywhere but the drawer shuts it.
   *
   * What every sheet does, and the reason it needs a surface of its own rather
   * than a listener on the document: the tap has to be *consumed*. Left to
   * reach the page, one tap outside would shut the drawer and press whatever
   * happened to be under it, which is a card being switched on by someone who
   * was only putting the drawer away.
   */
  private _dismissSheet = (e: Event): void => {
    e.stopPropagation();
    this._setSheetOpen(false);
  };

  /**
   * Keyboard only. Pointer taps on the grip come through the gesture handler's
   * own tap branch — wiring a click listener here as well meant one tap
   * toggled twice, so the drawer opened and shut again in the same gesture and
   * looked like it was refusing to stay open.
   */
  private _toggleSheet = (e: Event): void => {
    e.stopPropagation();
    this._setSheetOpen(!this._sheetOpen);
  };

  /** The stops the drawer can rest at, always including shut and fully open. */
  private get _snapPoints(): number[] {
    const configured = this._config?.snap_points;
    if (!configured?.length) return [0, 1];
    const points = configured
      .filter((p) => typeof p === "number" && p >= 0 && p <= 1)
      .sort((a, b) => a - b);
    if (!points.includes(0)) points.unshift(0);
    if (!points.includes(1)) points.push(1);
    return points;
  }

  private _attachGesture(): void {
    if (this._variant !== "sheet") return;

    const handleNow = this.renderRoot?.querySelector<HTMLElement>(".handle-zone");

    // Re-bind when Lit has replaced the nodes underneath us.
    //
    // Saving the editor re-renders the card, and Lit hands the drawer fresh
    // elements. The gesture kept its listeners on the discarded ones, and this
    // method used to return early on "a gesture already exists" — so the events
    // arrived at nodes nobody was listening to and the drawer ignored every
    // tap and drag until the page was reloaded. Two earlier attempts at this
    // bug fixed the wrong thing, because the wiring looked healthy from the
    // outside: the gesture object was there, its callbacks were fine, and only
    // the elements it held were stale.
    if (this._gesture) {
      if (handleNow && handleNow === this._boundHandle) return;
      this._detachGesture();
    }

    // Deliberately not gated on edit mode. Whether dragging makes sense is
    // asked when a finger goes down instead — see `enabled` below. Deciding it
    // here meant the answer was fixed at attach time, and leaving edit mode is
    // not a change this card can see, so the drawer stayed dead until reload.

    const body = this.renderRoot?.querySelector<HTMLElement>(".sheet-body");
    const handle = handleNow;
    const content = this.renderRoot?.querySelector<HTMLElement>(".sheet-content");
    const bar = this.renderRoot?.querySelector<HTMLElement>(".bar");
    if (!body || !handle) return;

    this._gesture = new SheetGesture({
      geometry: () => ({ travel: this._sheetTravel, snapPoints: this._snapPoints }),
      current: () => this._sheetFraction,
      onDrag: (fraction) => {
        this._sheetDragging = true;
        this._sheetFraction = fraction;
      },
      onSettle: (fraction) => {
        this._sheetDragging = false;
        // A mid stop is neither open nor shut for the purposes of remembering
        // the state; anything off the floor counts as open.
        this._setSheetOpen(fraction > 0);
        this._sheetFraction = fraction;
      },
      onTap: () => {
        this._sheetDragging = false;
        this._setSheetOpen(!this._sheetOpen);
      },
      reducedMotion: () => !shouldAnimate(this._config?.animation),
      // Nothing to drag in the editor: the drawer is pinned open there so the
      // cards inside it can be configured.
      enabled: () => !this._editing,
    });

    this._boundHandle = handle;
    this._gestureCleanups.push(this._gesture.attachHandle(handle));
    if (content) this._gestureCleanups.push(this._gesture.attachContent(content));
    if (bar) this._gestureCleanups.push(this._gesture.attachBar(bar));

    // The drawer's height is whatever its cards add up to, and that changes
    // when one of them does. Measuring it is what turns a percentage transform
    // into a draggable pixel range.
    this._panelObserver = new ResizeObserver(() => this._measurePanel());
    this._panelObserver.observe(body);
    this._measurePanel();
  }

  /** The grip the current handlers are bound to, to spot a re-render. */
  private _boundHandle?: HTMLElement;

  private _detachGesture(): void {
    this._boundHandle = undefined;
    for (const cleanup of this._gestureCleanups) cleanup();
    this._gestureCleanups = [];
    this._gesture?.destroy();
    this._gesture = undefined;
    this._panelObserver?.disconnect();
    this._panelObserver = undefined;
  }

  /** Height of the grip strip, which is what stays visible when shut. */
  private get _handleHeight(): number {
    return (
      this.renderRoot?.querySelector<HTMLElement>(".handle-zone")?.offsetHeight ??
      NAV_SHEET_HANDLE_HEIGHT + 2 * NAV_SHEET_HANDLE_PADDING
    );
  }

  /**
   * The drawer's natural height, which is how far it travels.
   *
   * Measured on the body rather than on the panel: the panel's height is what
   * this drives, so measuring it would be circular. The body keeps its natural
   * height at every position and is clipped by the panel instead.
   */
  private _measurePanel(): void {
    const body = this.renderRoot?.querySelector<HTMLElement>(".sheet-body");
    if (!body) return;
    const travel = Math.max(0, body.offsetHeight);
    if (Math.abs(travel - this._sheetTravel) < 1) return;
    this._sheetTravel = travel;
    this.requestUpdate();
  }

  /** The drawer's height cap, as a CSS length. */
  private get _sheetMaxHeight(): string {
    const configured = this._config?.sheet_max_height;
    const short = window.innerHeight > 0 && window.innerHeight < NAV_SHORT_VIEWPORT_PX;
    if (typeof configured === "number") {
      // A phone in landscape: 60vh of drawer would leave nothing of the page it
      // is a drawer for, so the cap applies whatever was configured.
      return `${short ? Math.min(configured, NAV_SHORT_VIEWPORT_MAX_VH) : configured}vh`;
    }
    if (typeof configured === "string" && configured) {
      return short ? `min(${configured}, ${NAV_SHORT_VIEWPORT_MAX_VH}vh)` : configured;
    }
    return `${short ? NAV_SHORT_VIEWPORT_MAX_VH : NAV_SHEET_DEFAULT_MAX_VH}vh`;
  }

  /**
   * Builds the drawer's cards when their config changes, and only then — a nav
   * bar re-renders on every state tick, and rebuilding a nested card there
   * would throw away whatever state it was holding several times a second.
   */
  private async _syncSheetCards(): Promise<void> {
    const configs = this._config?.sheet_cards ?? [];
    const key = JSON.stringify(configs);
    if (key === this._sheetCardsKey) return;
    this._sheetCardsKey = key;
    const cards = await createCards(configs, this.hass);
    if (this._sheetCardsKey !== key) return;
    if (!cards.length && configs.length) this._sheetCardsKey = "";
    this._sheetCards = cards;
    // The build is async, so `hass` may well have arrived while it ran.
    updateCardsHass(this._sheetCards, this.hass);
    this.requestUpdate();
  }

  private _renderSheetHead(): TemplateResult | typeof nothing {
    const cfg = this._config;
    const title = cfg?.sheet_title;
    const action = cfg?.sheet_action;
    if (!title && !action?.icon) return nothing;
    const accent = resolveThemeColor(cfg?.accent_color ?? DEFAULT_NAV_COLOR);
    const tint = tintOn(this, accent, cfg?.accent_opacity, NAV_ITEM_TINT);
    return html`
      <div class="sheet-head">
        <span class="sheet-title">${title ?? ""}</span>
        ${action?.icon
          ? html`
              <div
                class="sheet-action"
                style=${`background: ${tint}; color: ${foregroundOn(accent, tint, 3, this)};`}
                role="button"
                tabindex="0"
                @click=${this._runSheetAction}
                @keydown=${activateOnKey(this._runSheetAction)}
              >
                <ha-icon icon=${action.icon}></ha-icon>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  /** The entries this user sees (#38): `users` and `hidden` apply here too. */
  private get _actionMenu(): NavActionMenuEntry[] {
    return (this._config?.action_button?.menu ?? []).filter(
      (entry) => this._forThisUser(entry) && !this._resolveBool(entry.hidden),
    );
  }

  private _runActionButton = (e: Event): void => {
    e.stopPropagation();
    // Entries turn the button into the thing that opens them; without entries
    // it stays the plain shortcut it has always been.
    if (this._actionMenu.length) {
      this._toggleActionMenu();
      return;
    }
    const action = this._config?.action_button?.tap_action;
    if (!action || !isActionable(action)) return;
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    this._dispatch(action);
  };

  private _toggleActionMenu(): void {
    this._actionMenuOpen = !this._actionMenuOpen;
    if (this._config?.haptics !== false) fireHaptic(this, "selection");
    this._syncPopupListeners();
  }

  private _closeActionMenu(): void {
    if (!this._actionMenuOpen) return;
    this._actionMenuOpen = false;
    this._syncPopupListeners();
  }

  private _runActionMenuEntry(index: number): void {
    const entry = this._actionMenu[index];
    if (!entry) return;
    this._closeActionMenu();
    const action =
      entry.tap_action ??
      (entry.path
        ? ({ action: "navigate", navigation_path: entry.path } as HaActionConfig)
        : undefined);
    if (!action || !isActionable(action)) return;
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    this._dispatch(action);
  }

  private _runSheetAction = (e: Event): void => {
    e.stopPropagation();
    const action = this._config?.sheet_action?.tap_action;
    if (!action || !isActionable(action)) return;
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    this._dispatch(action);
  };

  private _runSheetItem(index: number): void {
    const item = this._config?.sheet_items?.[index];
    if (!item) return;
    const action =
      item.tap_action ??
      (item.path
        ? ({ action: "navigate", navigation_path: item.path } as HaActionConfig)
        : undefined);
    if (!action || !isActionable(action)) return;
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    this._dispatch(action);
    if (this._config?.collapse_on_navigate !== false) this._setSheetOpen(false);
  }

  /**
   * The shortcut grid in the drawer.
   *
   * This is what a "more" submenu turns into once there is somewhere to put it:
   * the same entries, laid out as tiles you can actually see at a glance rather
   * than a list you have to open first.
   */
  /**
   * The second line of a list row: an entity's state if it names one, a
   * template's value if it is one, and otherwise the text as written.
   */
  private _secondaryText(value: string | undefined): string {
    const resolved = this._resolve(value);
    if (!resolved) return "";
    const stateObj = this.hass?.states[resolved];
    if (!stateObj) return resolved;
    return this.hass?.formatEntityState?.(stateObj) ?? stateObj.state;
  }

  /**
   * The shortcuts in the drawer.
   *
   * This is what a "more" submenu turns into once there is somewhere to put it:
   * the same entries, laid out where you can see them at a glance rather than
   * a list you have to open first. Two layouts, because they answer different
   * questions — a grid of icons fits the most destinations in the least space,
   * a list gives each one a line to say something about itself.
   */
  private _renderSheetItems(): TemplateResult | typeof nothing {
    // The drawer is where a sheet's "more" entries belong, so an action menu
    // configured on this card empties into it rather than into a button beside
    // the bar. Entries already in the drawer win: a path listed in both is not
    // shown twice.
    const eigene = this._config?.sheet_items ?? [];
    const bekannt = new Set(eigene.map((item) => item.path).filter(Boolean));
    const items: NavSheetItem[] = [
      ...eigene,
      ...this._actionMenu
        .filter((entry) => !entry.path || !bekannt.has(entry.path))
        .map(({ name, icon, color, path, tap_action }) => ({
          name,
          icon,
          color,
          path,
          tap_action,
        })),
    ];
    if (!items.length) return nothing;
    const accent = resolveThemeColor(this._config?.accent_color ?? DEFAULT_NAV_COLOR);
    const list = (this._config?.sheet_item_style ?? "grid") === "list";
    const columns = this._config?.sheet_columns;
    const style =
      !list && columns
        ? `grid-template-columns: repeat(${columns}, minmax(0, 1fr));`
        : "";

    return html`
      <div class="${list ? "sheet-list" : "sheet-grid"}" style=${style}>
        ${items.map((item, index) => {
          const color = resolveThemeColor(this._resolve(item.color) || accent);
          const tint = tintOn(this, color, this._config?.accent_opacity, NAV_ITEM_TINT);
          const glyph = html`
            <span
              class="sheet-tile-glyph"
              style=${`background: ${iconWell(tint)}; color: ${foregroundOn(color, tint, 3, this)};`}
            >
              <ha-icon icon=${this._resolve(item.icon) || DEFAULT_NAV_ICON}></ha-icon>
            </span>
          `;
          const name = this._resolve(item.name);
          const secondary = list ? this._secondaryText(item.secondary) : "";

          return html`
            <div
              class=${list ? "sheet-row" : "sheet-tile"}
              role="button"
              tabindex="0"
              aria-label=${name || item.path || ""}
              @click=${() => this._runSheetItem(index)}
              @keydown=${activateOnKey(() => this._runSheetItem(index))}
            >
              ${glyph}
              ${list
                ? html`
                    <span class="sheet-row-text">
                      <span class="sheet-row-name">${name ?? ""}</span>
                      ${secondary
                        ? html`<span class="sheet-row-secondary">${secondary}</span>`
                        : nothing}
                    </span>
                    <ha-icon class="sheet-row-chevron" icon="mdi:chevron-right"></ha-icon>
                  `
                : name
                  ? html`<span class="sheet-tile-label">${name}</span>`
                  : nothing}
            </div>
          `;
        })}
      </div>
    `;
  }

  private _renderSheetPanel(): TemplateResult {
    // Edit mode always shows the drawer: a collapsed sheet in the editor is a
    // card with nothing in it to configure.
    const open = this._sheetOpen || this._editing;
    const fraction = this._editing ? 1 : this._sheetFraction;
    // Until the panel has been measured, the CSS percentage fallback does the
    // positioning — the drawer is usable from the first frame either way, it
    // just cannot be dragged to a fraction yet.
    // Driven by height rather than by a transform. A transform moves the
    // drawer without moving its layout box, so the sheet's own frame stayed
    // full height and the bar ended up floating at the bottom of an empty
    // container — visible immediately on the first real render.
    const measured = this._sheetTravel > 0;
    // Always a definite pixel value, never `auto`: a height transition with an
    // `auto` on either end does not run, it just stays where it was. The one
    // exception is the editor, where the drawer is pinned open and there is
    // nothing to animate — and where a measurement may not have happened yet,
    // which would otherwise pin it open at zero height.
    const positioned = this._editing
      ? "height: auto;"
      : `height: ${this._handleHeight + fraction * this._sheetTravel}px;`;
    return html`
      <div
        class="sheet-panel ${open ? "open" : ""} ${measured ? "measured" : ""} ${this
          ._sheetDragging
          ? "dragging"
          : ""}"
        style=${positioned}
      >
        <div
          class="handle-zone"
          role="button"
          tabindex="0"
          aria-expanded=${open ? "true" : "false"}
          aria-label=${this._t(open ? "nav_sheet_collapse" : "nav_sheet_expand")}
          @keydown=${activateOnKey(this._toggleSheet)}
        >
          <span class="handle"></span>
        </div>
        <div class="sheet-body">
          ${this._renderSheetHead()}
          <div class="sheet-content" style=${`max-height: ${this._sheetMaxHeight};`}>
            ${this._renderSheetItems()} ${this._sheetCards}
          </div>
        </div>
      </div>
    `;
  }

  // ---- hide on scroll ------------------------------------------------------

  private _attachScroll(): void {
    if (!this._config?.auto_hide_on_scroll) return;
    // HA scrolls an inner element, not the window, and which one depends on the
    // view type — so the listener goes on both and whichever fires wins.
    this._scrollTarget = window;
    this._lastScrollY = window.scrollY;
    window.addEventListener("scroll", this._onScroll, { passive: true, capture: true });
  }

  private _detachScroll(): void {
    if (!this._scrollTarget) return;
    window.removeEventListener("scroll", this._onScroll, { capture: true });
    this._scrollTarget = undefined;
  }

  private _onScroll = (e: Event): void => {
    const target = e.target as HTMLElement | Document;
    const y =
      target instanceof HTMLElement ? target.scrollTop : window.scrollY;
    const delta = y - this._lastScrollY;
    if (Math.abs(delta) < NAV_AUTOHIDE_THRESHOLD_PX) return;
    this._lastScrollY = y;
    // Down hides, up brings it back — the bar gets out of the way of reading
    // and returns the moment someone looks for it.
    const hidden = delta > 0 && y > NAV_BAR_HEIGHT;
    if (hidden !== this._autoHidden) this._autoHidden = hidden;
  };

  // ---- rendering -----------------------------------------------------------

  private _renderBadge(item: ResolvedItem): TemplateResult | typeof nothing {
    return this._renderBadgeOf(item.badge);
  }

  /**
   * The action button's badge (#38): its own when configured; otherwise a dot
   * while any entry behind it has one, so a count of pending updates is not
   * hidden until the menu is opened.
   */
  private _bubbleBadge(entries: NavActionMenuEntry[], color: string): ResolvedItem["badge"] {
    const own = this._config?.action_button;
    if (own?.badge) return this._badgeFor(own, color);
    for (const entry of entries) {
      const badge = this._badgeFor(entry, color);
      if (badge) return { ...badge, text: "", dot: true };
    }
    return undefined;
  }

  private _renderBadgeOf(
    badge: ResolvedItem["badge"],
    place: "corner" | "inline" = "corner",
  ): TemplateResult | typeof nothing {
    if (!badge) return nothing;
    const where = place === "inline" ? "inline" : "";
    if (badge.dot) {
      return html`<span
        class="badge dot ${where}"
        style=${`background: ${badge.color};`}
        aria-hidden="true"
      ></span>`;
    }
    const background = badge.color;
    return html`<span
      class="badge ${where}"
      style=${`background: ${background}; color: ${foregroundOn("#ffffff", background, 4.5, this)};`}
      >${badge.text}</span
    >`;
  }

  /**
   * The open submenu, positioned against the entry that opened it.
   *
   * Rendered as a sibling of the bar rather than inside it: the glass bar sets
   * `transform: translateZ(0)` for its own compositor layer, and a transform
   * makes an element the containing block for any fixed-position descendant —
   * a menu inside it would be positioned against the bar instead of against
   * the viewport, and clipped by it.
   */
  /**
   * The action button's speed dial: labelled pills rising out of the button.
   *
   * Always rendered once entries are configured, and only shown by a class.
   * Mounting them on open would give the entries an entrance and no exit — a
   * transition needs both ends to exist, and the way out of a menu deserves the
   * same care as the way in.
   */
  private _renderActionMenu(
    entries: NavActionMenuEntry[],
    fallback: string,
    open: boolean,
  ): TemplateResult {
    const animated = shouldAnimate(this._config?.animation);
    return html`
      <div
        class="action-menu ${open ? "open" : ""} ${animated ? "" : "no-animations"}"
        role="menu"
        aria-hidden=${String(!open)}
      >
        ${entries.map((entry, index) => {
          const color = resolveThemeColor(this._resolve(entry.color) || fallback);
          const tint = tintOn(this, color, undefined, NAV_MENU_TINT);
          const glyph = tintOn(this, color, undefined, NAV_MENU_GLYPH_TINT);
          const ink = foregroundOn(color, tint, 3, this);
          // The entries appear from the button outwards, so the one nearest it
          // moves first; on the way out that order reverses, which reads as the
          // stack folding back into the button rather than blinking away.
          const step = open
            ? (entries.length - 1 - index) * NAV_MENU_STAGGER_MS
            : (index * NAV_MENU_OUT_MS) / (2 * entries.length);
          return html`
            <div
              class="menu-row"
              role="menuitem"
              tabindex=${open ? 0 : -1}
              style=${`background: ${tint}; color: ${ink}; transition-delay: ${step}ms;`}
              @click=${() => this._runActionMenuEntry(index)}
              @keydown=${activateOnKey(() => this._runActionMenuEntry(index))}
            >
              ${entry.icon
                ? html`<span class="menu-glyph" style=${`background: ${iconWell(glyph)};`}>
                    <ha-icon icon=${entry.icon}></ha-icon>
                  </span>`
                : nothing}
              <span class="menu-label">${this._resolve(entry.name) || ""}</span>
              ${this._renderBadgeOf(this._badgeFor(entry, color), "inline")}
            </div>
          `;
        })}
      </div>
    `;
  }

  private _renderSubmenu(): TemplateResult | typeof nothing {
    const leaving = this._submenuFor === undefined;
    const index = this._submenuFor ?? this._submenuLeaving;
    if (index === undefined) return nothing;
    const entries = this._config?.items?.[index]?.submenu ?? [];
    if (!entries.length) return nothing;

    const anchor = this._submenuAnchor;
    const viewport = window.innerWidth;
    // submenu_style: grid lays the entries out as the sheet's tiles (#81):
    // the width follows the columns, never wider than the screen allows.
    const grid = this._config?.submenu_style === "grid";
    const columns = Math.max(2, Math.min(5, Math.round(this._config?.submenu_columns ?? Math.min(3, entries.length))));
    const width = grid
      ? Math.min(
          viewport - 2 * NAV_FLOAT_INSET,
          columns * NAV_SUBMENU_TILE_WIDTH + (columns - 1) * NAV_SUBMENU_TILE_GAP + 2 * NAV_SUBMENU_PADDING,
        )
      : Math.max(NAV_SUBMENU_MIN_WIDTH, anchor?.width ?? NAV_SUBMENU_MIN_WIDTH);
    // Centred on the entry, then pulled back inside the screen: an entry at the
    // far edge would otherwise open a menu half off it.
    const rawLeft = (anchor?.left ?? 0) + (anchor?.width ?? 0) / 2 - width / 2;
    const left = Math.max(
      NAV_FLOAT_INSET,
      Math.min(rawLeft, viewport - width - NAV_FLOAT_INSET),
    );
    // Away from the nearer edge. A docked bar is always at one; a segmented one
    // stands in the page, and at its top the menu opened off the screen.
    const fromTop = anchor ? anchor.top + anchor.height / 2 < window.innerHeight / 2 : this._position === "top";
    const vertical = fromTop
      ? `top: ${(anchor?.bottom ?? 0) + NAV_SUBMENU_PADDING}px;`
      : `bottom: ${window.innerHeight - (anchor?.top ?? 0) + NAV_SUBMENU_PADDING}px;`;
    // The menu grows out of the button that opened it, so the origin follows
    // the anchor rather than sitting in the middle of the menu.
    const originX = (anchor?.left ?? 0) + (anchor?.width ?? 0) / 2 - left;
    const accent = resolveThemeColor(
      this._resolve(this._config?.items?.[index]?.color) ||
        this._config?.accent_color ||
        DEFAULT_NAV_COLOR,
    );

    return html`
      <div
        class="submenu ${grid ? "grid" : ""} ${leaving ? "leaving" : ""} ${shouldAnimate(this._config?.animation) ? "" : "no-animations"}"
        role="menu"
        aria-hidden=${leaving ? "true" : nothing}
        style=${`left: ${left}px; width: ${width}px; ${vertical} transform-origin: ${originX}px ${
          fromTop ? "0" : "100%"
        };${grid ? ` --submenu-columns: ${columns};` : ""}`}
      >
        ${entries.map((entry, entryIndex) => {
          const tint = tintOn(this, accent, undefined, NAV_SUBMENU_TINT);
          return html`
            <div
              class=${grid ? "submenu-tile" : "submenu-row"}
              role="menuitem"
              tabindex=${leaving ? -1 : 0}
              @click=${() => this._runSubmenuEntry(index, entryIndex)}
              @keydown=${activateOnKey(() => this._runSubmenuEntry(index, entryIndex))}
            >
              ${entry.icon
                ? html`<span class="submenu-glyph" style=${`background: ${iconWell(tint)};`}>
                    <ha-icon icon=${entry.icon}></ha-icon>
                  </span>`
                : nothing}
              <span class="submenu-label">${entry.name ?? entry.path ?? ""}</span>
            </div>
          `;
        })}
      </div>
    `;
  }

  private _renderItem(item: ResolvedItem): TemplateResult {
    const visibleFor = (rule: NavLabelVisibility, active: boolean): boolean =>
      rule === "always" || (rule === "active_only" && active) || (rule === "inactive_only" && !active);
    const visible = (rule: NavLabelVisibility): boolean => visibleFor(rule, item.active);
    const showLabel = !!item.name && visible(this._labelVisibility);
    const showIcon = visible(this._iconVisibility);
    // An icon that comes and goes while the label stays (#38): the badge used
    // to sit by the label and jump onto the icon as the entry became active.
    // It stays by the label then, where every state of the entry has it.
    const badgeOnLabel = !!item.name && this._iconVisibility !== "always" && this._labelVisibility === "always";
    // Mid-swipe the entry is drawn as an inactive one; what only the active
    // entry shows keeps its room but goes unseen, so nothing reflows.
    const hideIcon = this._swipeInk && item.active && !visibleFor(this._iconVisibility, false);
    const hideLabel = this._swipeInk && item.active && !visibleFor(this._labelVisibility, false);
    // Under the pill every entry is drawn as the active one it would become.
    const inkIcon = visibleFor(this._iconVisibility, true);
    const inkLabel = !!item.name && visibleFor(this._labelVisibility, true);
    const handler = this._tapHoldFor(item);
    const pressed = this._pressed === item.index;
    // A solid fill is the reference look; the ink on it is chosen between the
    // house dark and white rather than nudged, because shifting a colour the
    // author picked is the wrong move on a fill they can see.
    const solid = (this._config?.active_style ?? "tint") === "solid";
    const fill = solid
      ? fillColor(this, item.color)
      : tintOn(this, item.color, this._config?.accent_opacity, NAV_ITEM_TINT);
    const activeInk = solid ? inkOn(fill, this) : foregroundOn(item.color, fill, 4.5, this);
    // Mid-swipe the pill can be anywhere, so the entry itself wears the bar's
    // ink and the copy on top the pill's (see _swipeInk).
    const ink = item.active && !this._swipeInk ? activeInk : "var(--nav-ink)";
    // The pill goes round the glyph in the stacked variants and round the whole
    // entry in the horizontal ones, so the inline colours are set on whichever
    // element is carrying it.
    // While a single shape travels between entries, the entries themselves must
    // not paint one: two markers would be on screen at once, and the moving one
    // would appear to leave a copy behind.
    const indicator = item.active
      ? this._sliding
        ? `color: ${ink};`
        : `background: ${fill}; color: ${ink};`
      : "";

    return html`
      <div
        class="item ${item.active ? "active" : ""} ${pressed ? "pressed" : ""} ${item.disabled
          ? "disabled"
          : ""} ${showIcon ? "" : "labels-only"} ${
          showIcon && !showLabel ? "icons-only" : ""
        } ${
          this._config?.item_background ? "plated" : ""
        }"
        data-index=${item.index}
        style=${this._stacked ? nothing : indicator}
        role="button"
        aria-haspopup=${item.config.submenu?.length ? "menu" : nothing}
        aria-expanded=${item.config.submenu?.length
          ? this._submenuFor === item.index
            ? "true"
            : "false"
          : nothing}
        tabindex=${item.disabled ? nothing : "0"}
        aria-current=${item.active ? "page" : nothing}
        aria-disabled=${item.disabled ? "true" : nothing}
        aria-label=${item.name || item.config.path || ""}
        title=${item.name || ""}
        @pointerdown=${item.disabled ? nothing : handler.down}
        @pointermove=${item.disabled ? nothing : handler.move}
        @pointerup=${item.disabled ? nothing : handler.up}
        @pointercancel=${item.disabled ? nothing : handler.up}
        @click=${item.disabled ? nothing : handler.click}
        @keydown=${item.disabled ? nothing : activateOnKey(handler.click)}
      >
        ${showIcon
          ? html`
              <span class="glyph ${hideIcon ? "swipe-unseen" : ""}" style=${this._stacked ? indicator : nothing}>
                ${this._glyph(item)}
                ${badgeOnLabel ? nothing : this._renderBadge(item)}
              </span>
            `
          : nothing}
        ${showLabel
          ? html`<span class="label ${hideLabel ? "swipe-unseen" : ""}" data-text=${item.name}>${item.name}</span>`
          : nothing}
        ${showIcon && !badgeOnLabel ? nothing : this._renderBadge(item)}
        ${this._swipeInk && !item.disabled
          ? html`<span
              class="swipe-ink"
              aria-hidden="true"
              style=${`color: ${
                solid ? inkOn(this._markerFill(), this) : foregroundOn(item.color, this._markerFill(), 4.5, this)
              };`}
            >
              ${inkIcon
                ? html`<span class="glyph">${this._glyph(item)}${this._renderBadge(item)}</span>`
                : nothing}
              ${inkLabel ? html`<span class="label" data-text=${item.name}>${item.name}</span>` : nothing}
              ${inkIcon ? nothing : this._renderBadge(item)}
            </span>`
          : nothing}
      </div>
    `;
  }

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg) return nothing;
    // A card that hides itself still occupies its grid slot; that is the
    // dashboard's business, not the card's, and matches every other
    // conditionally-empty card in the suite.
    if (this._resolveBool(cfg.hidden)) return nothing;
    if (this._layout.hidden) return nothing;

    if (this._template === "loading") return nothing;
    if (this._template === "missing") {
      return html`<div class="empty">${this._t("nav_template_missing").replace("{view}", String(cfg.config_from ?? ""))}</div>`;
    }
    const items = this._resolvedItems;
    if (!items.length) {
      // Entries that exist but are all hidden right now: the bar goes, rather
      // than telling the dashboard it has none (#38). Only a card with no
      // entries at all — a fresh one in the editor — says so.
      if (cfg.items?.length) return nothing;
      return html`<div class="empty">${this._t("nav_no_items")}</div>`;
    }

    const common = resolveCommonColors(cfg);
    const scale = this._size;
    const width = this._maxWidth;
    const container = cfg.container_style ?? (cfg.glass_background === false ? "solid" : "glass");
    const cssVars = buildCssVars({
      "nav-ink": common.textColorCss,
      "nav-muted": common.secondaryTextColorCss,
      "nav-bg": cfg.card_background ? resolveThemeColor(cfg.card_background) : undefined,
      "nav-scale": String(scale),
      "nav-radius": cfg.radius != null ? `${cfg.radius}px` : undefined,
      "nav-max-width": width.css,
      "nav-glyph": cfg.icon_size !== undefined ? `${cfg.icon_size}px` : undefined,
      "nav-label": cfg.label_size !== undefined ? `${cfg.label_size}px` : undefined,
      "nav-pill": cfg.pill_size !== undefined ? String(cfg.pill_size) : undefined,
      "nav-blur": cfg.blur !== undefined ? `${cfg.blur}px` : undefined,
      "nav-opacity": cfg.container_opacity !== undefined ? String(cfg.container_opacity / 100) : undefined,
      "nav-z": String(NAV_Z_INDEX),
      // How far the bar keeps from the screen edge. Each variant has its own
      // sensible default in the stylesheet, so this is only set when it was
      // actually configured — a floating bar and a docked one do not want the
      // same number.
      "nav-edge": cfg.edge_distance !== undefined ? `${cfg.edge_distance}px` : undefined,
    });
    // The documented advanced escape hatch, applied last so it can override
    // anything the card computed. Deliberately not sanitised beyond being a
    // property/value map — it is the card_mod-shaped door, and it is the user's
    // own stylesheet.
    const freeStyles = Object.entries(cfg.styles ?? {})
      .map(([k, v]) => `${k}: ${v};`)
      .join(" ");

    const animated = shouldAnimate(cfg.animation);
    // The round button belongs to the detached variants alone. `floating` and
    // `sheet` are pills lying over the page, and a circle beside one reads as
    // its companion. `header` and `footer` span a screen edge and `segmented`
    // runs in the content flow — beside those the same circle is a stray dot
    // that fell off the bar, so those variants do not carry one at all. The
    // editor hides the section to match, and a config that still names an
    // action button keeps it: switching back to a floating bar brings it out
    // again rather than losing what was configured.
    const bubble = this._bubbleFits && cfg.action_button?.icon && this._forThisUser(cfg.action_button)
      ? (() => {
          const color = resolveThemeColor(
            cfg.action_button?.color ?? cfg.accent_color ?? DEFAULT_NAV_COLOR,
          );
          const tint = tintOn(this, color, cfg.accent_opacity, NAV_ITEM_TINT);
          const entries = this._actionMenu;
          const open = this._actionMenuOpen && entries.length > 0;
          // Open, the button is the one solid thing on the screen: it is what
          // the reader has to find again to get back out.
          const fill = fillColor(this, color);
          const closeIcon = cfg.action_button?.close_icon ?? "mdi:close";
          return html`
            <div class="bubble-wrap">
              ${entries.length
                ? this._renderActionMenu(entries, color, open)
                : nothing}
              <div
                class="bubble ${container} ${cfg.action_button?.shape === "square" ? "square" : ""} ${open ? "open" : ""} ${animated
                  ? ""
                  : "no-animations"}"
                role="button"
                tabindex="0"
                aria-label=${this._t("editor_nav_action_button")}
                aria-expanded=${entries.length ? String(open) : nothing}
                style=${`color: ${foregroundOn(color, tint, 3, this)};${
                  open ? ` background: ${fill}; color: ${inkOn(fill, this)};` : ""
                }`}
                @click=${this._runActionButton}
                @keydown=${activateOnKey(this._runActionButton)}
              >
                <ha-icon class="bubble-glyph" icon=${cfg.action_button!.icon}></ha-icon>
                <ha-icon class="bubble-glyph close" icon=${closeIcon}></ha-icon>
                ${open ? nothing : this._renderBadgeOf(this._bubbleBadge(entries, color))}
              </div>
            </div>
          `;
        })()
      : nothing;
    const widthClass = `${width.css ? "capped" : ""} ${width.fit ? "fit" : ""}`;
    const marker = this._sliding
      ? html`<div
          class="marker ${this._settling ? "settling" : ""} ${this._markerMotion === "spring" ? "spring" : ""}"
          style=${`background: ${this._markerFill()};`}
        ></div>`
      : nothing;

    const away = this._autoHidden && !this._actionMenuOpen && !this._sheetOpen && this._submenuFor === undefined ? "auto-hidden" : "";
    // The outermost box goes, or what stands beside or around the bar stays.
    const framed = bubble !== nothing || (this._variant === "sheet" && this._sheetHasContent);

    const bar = html`
      <nav
        class="bar ${container} ${widthClass} ${framed ? "" : away} ${animated ? "" : "no-animations"} ${
          this._settling ? "settling" : ""
        } ${this._swipeEnabled ? "swipeable" : ""} ${this._barScrollLocked ? "scroll-locked" : ""} ${
          this._swipeInk ? "swipe-inked" : ""
        } ${
          this._swipeEnding ? "swipe-ending" : ""
        }"
        style=${`${cssVars} ${freeStyles}`}
        aria-label=${cfg.name || this._t("nav_label")}
        @pointerdown=${this._onSwipeDown}
        @pointermove=${this._onSwipeMove}
        @pointerup=${this._onSwipeUp}
        @pointercancel=${this._onSwipeCancel}
      >
        ${marker}${items.map((item) => this._renderItem(item))}
      </nav>
    `;

    // The variables live on the bar, and the round button is its sibling rather
    // than its child, so without this it never saw them: --nav-scale fell back
    // to 1 and the button stayed full size beside a scaled-down bar. Only the
    // variables are repeated here, not the free styles, which belong to the bar
    // alone and would otherwise be applied twice.
    const barRow =
      bubble === nothing
        ? bar
        : html`<div class="bar-row ${away} ${animated ? "" : "no-animations"}" style=${cssVars}>${bar}${bubble}</div>`;

    // Not in edit mode: there the drawer is held open so it can be configured,
    // and a surface over the page would sit between the editor and the card it
    // is editing.
    const sheetScrim =
      this._variant === "sheet" && this._sheetOpen && !this._editing
        ? html`<div
            class="sheet-scrim"
            @click=${this._dismissSheet}
            aria-hidden="true"
          ></div>`
        : nothing;

    const body =
      this._variant === "sheet" && this._sheetHasContent
        ? html`
            ${sheetScrim}
            <div
              class="sheet ${container} ${widthClass} ${away} ${
                this._sheetOpen || this._sheetFraction > 0 ? "sheet-open" : "sheet-shut"
              } ${animated ? "" : "no-animations"}"
              style=${`${cssVars} ${freeStyles}`}
            >
              ${this._renderSheetPanel()} ${bar}
            </div>
          `
        : barRow;

    const scrim = this._actionMenu.length
      ? html`<div
          class="scrim ${this._actionMenuOpen ? "open" : ""} ${animated
            ? ""
            : "no-animations"}"
          @click=${() => this._closeActionMenu()}
        ></div>`
      : nothing;
    const submenuScrim =
      this._submenuFor !== undefined
        ? html`<div class="scrim clear open" @click=${() => this._closeSubmenu()}></div>`
        : nothing;

    const mini = this._renderMediaBar(cssVars, container, animated);
    const docked = this._position === "top" ? html`${body}${mini}` : html`${mini}${body}`;

    if (!this._editing)
      return html`${scrim}${submenuScrim}<div class="dock">${docked}</div>${this._renderSubmenu()}${this._renderRemoteSheet()}`;

    // In the editor the bar is drawn in the flow, and a bar in the flow is a
    // thin strip with a lot of empty space in it — which reads as an empty
    // card, not as a navigation bar someone can click to configure. The frame
    // says what it is and gives the slot a shape worth aiming at.
    return html`
      <div class="edit-frame">
        <div class="edit-label">
          <ha-icon icon="mdi:dock-bottom"></ha-icon>
          <span>${this._t("nav_edit_label")}</span>
          <span class="edit-meta">
            ${this._t(VARIANT_LABEL_KEYS[this._variant])} ·
            ${localizeCount("nav_edit_entries", items.length, this._language)}
          </span>
        </div>
        ${this._variant === "sheet" && !this._sheetHasContent
          ? html`<div class="edit-warn">${this._t("nav_sheet_empty")}</div>`
          : nothing}
        ${this._variant === "sheet" && !this._isPrimarySheet
          ? html`<div class="edit-warn">
              ${this._t("editor_nav_sheet_second_instance")}
            </div>`
          : nothing}
        ${this._drawerlessWidths.length
          ? html`<div class="edit-warn">
              ${this._t("nav_sheet_wrong_variant").replace(
                "{where}",
                this._drawerlessWidths.map((k) => this._t(k)).join(" / "),
              )}
            </div>`
          : nothing}
        <div class="dock">${docked}</div>
      </div>
      ${this._renderSubmenu()}${this._renderRemoteSheet()}
    `;
  }

  // ---- mini player

  /** The player the mini player shows, and the others that run beside it. */
  private _mediaState(): { id: string; running: string[] } | undefined {
    const media = mediaBarConfig(this._config?.media_bar);
    const states = this.hass?.states;
    if (!media || !states) return undefined;
    const rule = pausedRule(media);
    const now = Date.now();
    const candidates = mediaBarCandidates(media, states, this.hass as unknown as Parameters<typeof mediaBarCandidates>[2]);
    const running = runningPlayers(candidates, states, rule, now, this.hass as unknown as Parameters<typeof runningPlayers>[4]);
    this._schedulePausedExpiry(candidates.filter((c) => running.includes(c) && states[c]?.state === "paused"), rule);
    const id = mediaBarPlayer(running, states, this._mediaPicked);
    return id ? { id, running } : undefined;
  }

  private _pausedTimer?: number;
  private _pausedAt = 0;

  /**
   * Nothing in Home Assistant changes when a paused player runs out its
   * time, so the card wakes itself for the first one that does.
   */
  private _schedulePausedExpiry(paused: string[], rule: ReturnType<typeof pausedRule>): void {
    const states = this.hass?.states ?? {};
    const next = Math.min(
      ...paused.map((id) => pausedUntil(states[id], rule) ?? Infinity),
    );
    if (next === this._pausedAt) return;
    if (this._pausedTimer !== undefined) window.clearTimeout(this._pausedTimer);
    this._pausedTimer = undefined;
    this._pausedAt = next;
    if (!Number.isFinite(next)) return;
    this._pausedTimer = window.setTimeout(() => {
      this._pausedTimer = undefined;
      this._pausedAt = 0;
      this.requestUpdate();
    }, Math.max(1000, next - Date.now() + 500));
  }

  /**
   * What the detail sheet opened from the mini player shows: the media card,
   * able to switch between the players the strip follows. The card's own
   * `detail_options` still apply on top.
   */
  public get detailSheetOptions(): Record<string, unknown> {
    const own = (this._config?.detail_options ?? {}) as Record<string, unknown>;
    const control = (own.control_options ?? {}) as Record<string, Record<string, unknown> | undefined>;
    const media = mediaBarConfig(this._config?.media_bar);
    const states = this.hass?.states ?? {};
    // Only players that are there: a camera's speaker that is offline is no
    // place to send the music, and thirteen of them bury the four that are.
    const players = (media ? mediaBarCandidates(media, states, this.hass as unknown as Parameters<typeof mediaBarCandidates>[2]) : [])
      .filter((id) => !["unavailable", "unknown"].includes(states[id]?.state ?? "unavailable"))
      .slice(0, 24);
    const ownMedia = control.media_player ?? {};
    // A television gets its remote as a button beside the controls; the
    // remote card then opens over the music sheet.
    const remote = this._sheetPlayer ? this._remoteOf(this._sheetPlayer) : undefined;
    const remoteButton = remote
      ? [
          {
            icon: "mdi:remote-tv",
            name: this._t("nav_media_remote"),
            tap_action: { action: "fire-dom-event", m3_nav_remote: this._sheetPlayer },
            show_in: "card",
          },
        ]
      : [];
    const ownButtons = Array.isArray(ownMedia.custom_buttons) ? (ownMedia.custom_buttons as unknown[]) : [];
    return {
      // A sheet for steering the music, not for reading its history.
      details: "hidden",
      ...own,
      control_options: {
        ...control,
        media_player: {
          // The sheet has the room: the cover large above the titles, as
          // Spotify's own player has it.
          artwork_layout: "top",
          // A speaker's library: music, not camera stills and speech.
          library_sources: "music",
          players,
          // The speaker button beside the controls: send the sound elsewhere,
          // or add a speaker to it where the players can group.
          output_players: players,
          ...ownMedia,
          ...(remoteButton.length || ownButtons.length ? { custom_buttons: [...remoteButton, ...ownButtons] } : {}),
        },
      },
    };
  }

  private _openMediaSheet(id: string): void {
    // A television: player and remote as two pages of one sheet.
    if (this._remoteOf(id)) {
      this._openTv(id, 0);
      return;
    }
    this._sheetPlayer = id;
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    openDetailSheetFor(this, id);
  }

  /** The remote that steers this player, when it is a television with one. */
  private _remoteOf(id: string): string | undefined {
    const media = mediaBarConfig(this._config?.media_bar);
    const hass = this.hass;
    if (!media || !hass) return undefined;
    return mediaBarRemote(media, id, hass.states, hass as unknown as Parameters<typeof mediaBarRemote>[3]);
  }

  /**
   * The remote button in the media sheet: an `ll-custom` event from the
   * media card's custom button, caught here on its way up so Home Assistant
   * never sees it.
   */
  private _onCustomAction = (e: Event): void => {
    const player = ((e as CustomEvent).detail as { m3_nav_remote?: unknown } | undefined)?.m3_nav_remote;
    if (typeof player !== "string") return;
    e.stopPropagation();
    this._openRemote(player);
  };

  /** The television's sheet, turned to its remote. */
  private _openRemote(id: string): void {
    this._openTv(id, 1);
  }

  /**
   * A television's sheet: its player and its remote as two pages side by
   * side, one swipe apart, instead of one sheet over another. Page 0 is the
   * player, 1 the remote.
   */
  private _openTv(id: string, page: number): void {
    const remote = this._remoteOf(id);
    if (!remote) return;
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    // The open sheet on this player turns the page rather than opening anew.
    if (this._remoteInHistory && this._remoteFor?.player === id && this._pager) {
      this._pager.goTo(page);
      return;
    }
    this._sheetPlayer = id;
    this._remoteFor = { player: id, remote };
    void this.updateComplete.then(() => {
      const remoteCard = this._ensureRemoteCard(id, remote);
      const mediaCard = this._ensureTvMediaCard(id);
      const sheet = this._remoteSheet;
      if (!remoteCard || !mediaCard || !sheet) return;
      const pager = (this._pager ??= document.createElement("m3-tv-pager"));
      pager.pages = [mediaCard, remoteCard];
      pager.labels = [this._t("nav_media_player"), this._t("nav_media_remote")];
      pager.icons = ["mdi:play-circle-outline", "mdi:remote-tv"];
      const color = resolveThemeColor(this._config?.accent_color ?? DEFAULT_NAV_COLOR);
      const fill = fillColor(this, color);
      pager.style.setProperty("--tp-active-bg", fill);
      pager.style.setProperty("--tp-active-ink", inkOn(fill, this));
      sheet.cards = [pager];
      sheet.open(this);
      pager.goTo(page, false);
      this._pushRemoteHistory();
    });
  }

  /** The media card on the player page, set up as the mini player's sheet sets it up. */
  private _ensureTvMediaCard(player: string): HTMLElement | undefined {
    if (!this._tvMediaCard) {
      const el = document.createElement("m3-media-card") as unknown as RemoteCardElement;
      if (typeof (el as Partial<RemoteCardElement>).setConfig !== "function") return undefined;
      this._tvMediaCard = el;
    }
    const control = (this.detailSheetOptions.control_options ?? {}) as Record<string, unknown>;
    const options = (control.media_player ?? {}) as Record<string, unknown>;
    const config = { type: "custom:m3-media-card", ...options, entity: player };
    const key = JSON.stringify(config);
    if (key !== this._tvMediaKey) {
      this._tvMediaKey = key;
      this._tvMediaCard.setConfig(config);
    }
    this._tvMediaCard.hass = this.hass;
    return this._tvMediaCard;
  }

  private get _remoteSheet(): M3PopupSheet | null {
    return this.renderRoot?.querySelector("m3-popup-sheet") ?? null;
  }

  /** The remote card, configured for this player and remote. */
  private _ensureRemoteCard(player: string, remote: string): HTMLElement | undefined {
    const key = `${remote}|${player}`;
    if (!this._remoteCard) {
      const el = document.createElement("m3-remote-card") as unknown as RemoteCardElement;
      if (typeof (el as Partial<RemoteCardElement>).setConfig !== "function") return undefined;
      // The sheet lays its cards out in twelve columns, as a sections view.
      el.style.gridColumn = "1 / -1";
      this._remoteCard = el;
    }
    if (key !== this._remoteKey) {
      this._remoteKey = key;
      // The remote for the keys, the player for what is on: on a Google TV
      // the picture and title come from Cast, not from the remote's device.
      this._remoteCard.setConfig({ type: "custom:m3-remote-card", entity: remote, media_entity: player });
    }
    this._remoteCard.hass = this.hass;
    return this._remoteCard;
  }

  /**
   * A step in the browser history for the open remote, as the detail sheet
   * keeps one: Android's back gesture then closes the sheet instead of
   * leaving the page.
   */
  private _pushRemoteHistory(): void {
    if (this._remoteInHistory) return;
    window.history.pushState({ ...(window.history.state ?? {}), m3RemoteSheet: true }, "");
    this._remoteInHistory = true;
    window.addEventListener("popstate", this._onRemotePop);
  }

  private _onRemotePop = (e: PopStateEvent): void => {
    if (!this._remoteInHistory || (e.state as { m3RemoteSheet?: boolean } | null)?.m3RemoteSheet) return;
    void this._leaveRemoteHistory(false);
    void this._remoteSheet?.dismiss();
  };

  private _leaveRemoteHistory = (goBack: boolean): Promise<void> => {
    if (!this._remoteInHistory) return Promise.resolve();
    this._remoteInHistory = false;
    window.removeEventListener("popstate", this._onRemotePop);
    const ours = (window.history.state as { m3RemoteSheet?: boolean } | null)?.m3RemoteSheet;
    if (!goBack || !ours) return Promise.resolve();
    return new Promise((resolve) => {
      const settled = () => {
        window.removeEventListener("popstate", settled);
        window.clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(settled, 300);
      window.addEventListener("popstate", settled);
      window.history.back();
    });
  };

  private _renderRemoteSheet(): TemplateResult | typeof nothing {
    if (!mediaBarConfig(this._config?.media_bar) || !this._remoteFor) return nothing;
    const states = this.hass?.states ?? {};
    const player = states[this._remoteFor.player];
    const tint = buildCssVars({
      "pp-icon-bg": tintOn(this, "var(--primary-color)", undefined, TINT.container),
      "pp-icon-ink": tintInk(this, "var(--primary-color)", undefined, TINT.container, 3),
      "pp-button-bg": tintOn(this, "var(--primary-text-color)", undefined, TINT.faint),
    });
    return html`<m3-popup-sheet
      .heading=${String(player?.attributes.friendly_name ?? this._remoteFor.player)}
      .icon=${"mdi:television"}
      .closeLabel=${this._t("detail_close")}
      .tint=${tint}
      .animated=${shouldAnimate(this._config?.animation)}
      .historyLeaver=${this._leaveRemoteHistory}
    ></m3-popup-sheet>`;
  }

  // ---- mini player: swipe for the next or previous track ----------------------

  /** Set when a swipe ended, so the click that follows does not open the sheet. */
  private _miniSwiped = false;

  /**
   * A sideways swipe on the strip skips the track, as on Spotify's own mini
   * player: left for the next, right for the previous. The cover and title
   * follow the finger; past NAV_MINI_SWIPE_COMMIT they slide out and the new
   * track's slide in from the other side. Driven on the element's style, not
   * through a render, so the drag keeps up with the finger. The buttons keep
   * their own taps, and an upward or downward drag still scrolls the page.
   */
  private _miniSwipeStart(e: PointerEvent, id: string, enabled: boolean): void {
    if (!enabled || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const strip = e.currentTarget as HTMLElement;
    const features = Number(this.hass?.states[id]?.attributes.supported_features ?? 0);
    const canNext = (features & 32) !== 0;
    const canPrev = (features & 16) !== 0;
    if (!canNext && !canPrev) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let dx = 0;
    let dragging = false;
    const set = (offset: number, fade: number, animate: boolean): void => {
      strip.style.setProperty("--mini-swipe-ms", animate ? `${NAV_MINI_SWIPE_OUT_MS}ms` : "0ms");
      strip.style.setProperty("--mini-dx", `${offset}px`);
      strip.style.setProperty("--mini-fade", String(fade));
    };
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      const mx = ev.clientX - x0;
      const my = ev.clientY - y0;
      if (!dragging) {
        if (Math.abs(mx) < NAV_MINI_SWIPE_SLOP || Math.abs(mx) < Math.abs(my)) {
          // A vertical drag is the page scrolling: let go.
          if (Math.abs(my) >= NAV_MINI_SWIPE_SLOP) end();
          return;
        }
        dragging = true;
        strip.setPointerCapture?.(e.pointerId);
      }
      const allowed = mx < 0 ? canNext : canPrev;
      dx = allowed ? mx : mx * NAV_MINI_SWIPE_RESIST;
      set(dx, Math.max(0.35, 1 - Math.abs(dx) / (strip.clientWidth || 1)), false);
    };
    const end = (): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
    const up = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      end();
      if (!dragging) return;
      this._miniSwiped = true;
      // A click may not follow (pointer captured elsewhere); do not swallow the next real tap.
      window.setTimeout(() => (this._miniSwiped = false), 400);
      const next = dx <= -NAV_MINI_SWIPE_COMMIT && canNext;
      const prev = dx >= NAV_MINI_SWIPE_COMMIT && canPrev;
      if (!next && !prev) {
        set(0, 1, true);
        return;
      }
      if (this._config?.haptics !== false) fireHaptic(this, "light");
      void this.hass?.callService("media_player", next ? "media_next_track" : "media_previous_track", { entity_id: id });
      const out = (next ? -1 : 1) * (strip.clientWidth || 200) * 0.6;
      set(out, 0, true);
      window.setTimeout(() => {
        set(-Math.sign(out) * NAV_MINI_SWIPE_IN_PX, 0, false);
        requestAnimationFrame(() => requestAnimationFrame(() => set(0, 1, true)));
      }, NAV_MINI_SWIPE_OUT_MS);
    };
    const cancel = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      end();
      if (dragging) set(0, 1, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }

  private _toggleMedia(e: Event, id: string, playing = false, toggle = true): void {
    e.stopPropagation();
    if (this._config?.haptics !== false) fireHaptic(this, "light");
    // The press: corners pull in, then settle into the new state's shape.
    const btn = e.currentTarget as HTMLElement | null;
    if (btn && shouldAnimate(this._config?.animation)) {
      // An attribute: the render that turns the button over rewrites `class`.
      btn.dataset.pressed = "";
      window.setTimeout(() => delete btn.dataset.pressed, MEDIA_ICON_MORPH_MS);
      pressPulse(btn);
    }
    const from = this.hass?.states[id]?.state;
    if (!toggle && from) {
      this._miniPending = { id, playing: !playing, from, until: Date.now() + MEDIA_PLAY_PENDING_MS };
      window.clearTimeout(this._miniPendingTimer);
      this._miniPendingTimer = window.setTimeout(() => {
        this._miniPending = undefined;
        this.requestUpdate();
      }, MEDIA_PLAY_PENDING_MS);
      this.requestUpdate();
    }
    void this.hass?.callService("media_player", "media_play_pause", { entity_id: id });
  }

  /** The state a tap on the strip's play button waits for. */
  private _miniPending?: { id: string; playing: boolean; from: string; until: number };
  private _miniPendingTimer?: number;

  private _pickMedia(e: Event, id: string, running: string[]): void {
    e.stopPropagation();
    if (running.length < 2) {
      this._openMediaSheet(id);
      return;
    }
    const states = this.hass?.states ?? {};
    openDropdownMenu({
      anchor: e.currentTarget as HTMLElement,
      label: this._t("nav_media_players"),
      items: running.map((p) => ({
        value: p,
        label: `${String(states[p]?.attributes.friendly_name ?? p)} · ${mediaBarText(states[p]).title}`,
      })),
      onSelect: (p) => {
        this._mediaPicked = p;
      },
    });
  }

  private _renderMediaBar(cssVars: string, container: string, animated: boolean): TemplateResult | typeof nothing {
    const cfg = this._config;
    const media = mediaBarConfig(cfg?.media_bar);
    const found = this._mediaState();
    if (!cfg || !media || !found || this._variant === "segmented") return nothing;
    const { id, running } = found;
    const stateObj = this.hass!.states[id];
    const { title, subtitle } = mediaBarText(stateObj);
    // A television app in front counts as playing: the set says only "on".
    const reported =
      stateObj.state === "playing" || stateObj.state === "buffering" || (stateObj.state === "on" && !!tvApp(stateObj));
    // A tap shows its answer at once, as the media card's button does.
    const pending = this._miniPending;
    const playing =
      pending && pending.id === id && pending.from === stateObj.state && Date.now() < pending.until
        ? pending.playing
        : reported;
    const toggle = stateObj.state === "on";
    const picture = typeof stateObj.attributes.entity_picture === "string" ? stateObj.attributes.entity_picture : "";
    const color = resolveThemeColor(cfg.accent_color ?? DEFAULT_NAV_COLOR);
    const fill = fillColor(this, color);
    const accentText = foregroundColor(this, color);
    const name = String(stateObj.attributes.friendly_name ?? id);
    const others = running.length - 1;
    // A television alone in the strip: the button beside play is its remote,
    // not a speaker that would only open the same sheet as the strip.
    const remote = others === 0 ? this._remoteOf(id) : undefined;
    const progress = media.show_progress === false ? undefined : mediaProgress(stateObj, Date.now());
    const fallbackIcon =
      tvApp(stateObj)?.icon ?? (stateObj.attributes.device_class === "tv" ? "mdi:television-play" : "mdi:music-note");
    return html`
      <div
        class="mini ${container} ${
          this._autoHidden && !this._actionMenuOpen && !this._sheetOpen && this._submenuFor === undefined ? "auto-hidden" : ""
        } ${animated ? "" : "no-animations"}"
        style=${cssVars}
        role="button"
        tabindex="0"
        aria-label=${`${name}: ${title}`}
        @pointerdown=${(e: PointerEvent) => this._miniSwipeStart(e, id, media.swipe_tracks !== false)}
        @click=${() => {
          // The click that ends a swipe is not a tap on the strip.
          if (this._miniSwiped) {
            this._miniSwiped = false;
            return;
          }
          this._openMediaSheet(id);
        }}
        @keydown=${activateOnKey(() => this._openMediaSheet(id))}
      >
        <div class="mini-art">
          ${picture
            ? html`<img src=${picture} alt="" loading="lazy" />`
            : html`<ha-icon icon=${stateObj.attributes.icon ?? fallbackIcon}></ha-icon>`}
        </div>
        <div class="mini-text">
          <div class="mini-title"><span class="mini-title-text"
            >${title === name ? this._t("nav_media_tv_on") : title}${subtitle
              ? html`<span class="mini-sub"> • ${subtitle}</span>`
              : nothing}</span
          ></div>
          <div class="mini-player" style=${`color: ${accentText};`}>
            <ha-icon icon=${playing ? "mdi:equalizer" : "mdi:pause"}></ha-icon>
            <span>${name}</span>
          </div>
          ${progress !== undefined
            ? html`<div class="mini-track ${stateObj.state === "playing" ? "wavy" : ""}">
                <div class="mini-rest" style=${`clip-path: ${restClip(progress)};`}></div>
                <div
                  class="mini-progress"
                  data-key=${`${id}|${stateObj.state}|${String(stateObj.attributes.media_position)}|${String(stateObj.attributes.media_position_updated_at)}|${String(stateObj.attributes.media_duration)}`}
                  style=${`--mini-fill: ${fill}; color: ${fill}; clip-path: ${playedClip(progress)};`}
                >
                  ${stateObj.state === "playing"
                    ? svg`<svg class="mini-wave" height=${NAV_MINI_WAVE_HEIGHT} width=${MINI_WAVE_LENGTH}><path d=${MINI_WAVE_PATH}></path></svg>`
                    : nothing}
                </div>
              </div>`
            : nothing}
        </div>
        <button
          class="mini-btn m3-target"
          aria-label=${others > 0 ? this._t("nav_media_players") : remote ? this._t("nav_media_remote") : this._t("nav_media_open")}
          @click=${(e: Event) => {
            if (others === 0 && remote) {
              e.stopPropagation();
              this._openRemote(id);
            } else this._pickMedia(e, id, running);
          }}
        >
          <ha-icon icon=${others > 0 ? "mdi:speaker-multiple" : remote ? "mdi:remote-tv" : "mdi:speaker"}></ha-icon>
          ${others > 0 ? html`<span class="mini-count" style=${`background: ${fill}; color: ${inkOn(fill, this)};`}>${others + 1}</span>` : nothing}
        </button>
        <button
          class="mini-play ${playing || toggle ? "" : "paused"}"
          style=${`background: ${fill}; color: ${inkOn(fill, this)};`}
          aria-label=${this._t(playing ? "nav_media_pause" : "nav_media_play")}
          @click=${(e: Event) => this._toggleMedia(e, id, playing, toggle)}
        >
          ${toggle
            ? html`<ha-icon icon="mdi:play-pause"></ha-icon>`
            : html`<span class="mini-icons">
                <span class="mini-icon ${playing ? "" : "swapped"}"><ha-icon icon="mdi:pause"></ha-icon></span>
                <span class="mini-icon ${playing ? "swapped" : ""}"><ha-icon icon="mdi:play"></ha-icon></span>
              </span>`}
        </button>
      </div>
    `;
  }

  /**
   * Lines the mini player up with the bar under it: the same left and right
   * edges, the round button included. Read from the layout rather than
   * written in CSS, because the bar's width is a cap, a fit to its entries or
   * the full row, and the button beside it is a sibling outside that box.
   */
  /**
   * A title and artist too long for the strip slide to their end now and
   * then, and back: still for a while, so the line mostly reads as a line.
   * Measured on every render, but restarted only when the text or the room
   * for it changed — a hass update every second would otherwise never let
   * it move.
   */
  private _scrollMiniTitle(): void {
    const line = this.renderRoot?.querySelector<HTMLElement>(".mini-title");
    const text = line?.querySelector<HTMLElement>(".mini-title-text");
    if (!line || !text) return;
    const enabled = shouldAnimate(this._config?.animation) && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    syncTextSlide(line, text, enabled, {
      hold: NAV_MINI_TITLE_HOLD_MS,
      endHold: NAV_MINI_TITLE_END_HOLD_MS,
      speed: NAV_MINI_TITLE_SPEED,
    });
  }

  private _fitMini(): void {
    const mini = this.renderRoot?.querySelector<HTMLElement>(".dock > .mini");
    const dock = this.renderRoot?.querySelector<HTMLElement>(".dock");
    const bar = this.renderRoot?.querySelector<HTMLElement>(".bar");
    if (!mini || !dock || !bar) return;
    const parts = [bar, this.renderRoot.querySelector<HTMLElement>(".bubble")].filter(
      (el): el is HTMLElement => !!el,
    );
    const rects = parts.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
    if (!rects.length) return;
    const box = dock.getBoundingClientRect();
    const left = Math.min(...rects.map((r) => r.left));
    // A bar wider than the screen — the sheet's row scrolls sideways when
    // its entries do not fit — would carry the strip off the edge with it:
    // the strip keeps the same gap to the right as to the left.
    const right = Math.min(
      Math.max(...rects.map((r) => r.right)),
      Math.min(box.right, window.innerWidth) - Math.max(0, left - box.left),
    );
    const base = box.left;
    const limit = this._actionMenuOpen ? this._menuEdgeBeside(mini) : undefined;
    // The open action menu's pills stand beside the strip: it draws in to
    // their left edge, keeping cover, title and play, and widens again once
    // the menu closes. The width transition does the rest.
    // A footer or header spans the whole content area; on a wide screen the
    // strip keeps to a floating bar's width and stands where `align` says.
    const variant = this._variant;
    const span = right - left;
    const capped = (variant === "footer" || variant === "header") && span > NAV_MINI_DOCK_MAX_WIDTH;
    const align = mediaBarConfig(this._config?.media_bar)?.align ?? "center";
    const start = capped
      ? align === "left"
        ? left
        : align === "right"
          ? right - NAV_MINI_DOCK_MAX_WIDTH
          : left + (span - NAV_MINI_DOCK_MAX_WIDTH) / 2
      : left;
    const end = capped ? start + NAV_MINI_DOCK_MAX_WIDTH : right;
    const squeezed = limit !== undefined && limit - start < end - start;
    const full = end - start;
    const width = `${Math.round(squeezed ? Math.max(NAV_MINI_MIN_WIDTH, limit - start) : full)}px`;
    const offset = `${Math.round(start - base)}px`;
    if (mini.style.width !== width) mini.style.width = width;
    if (mini.style.marginLeft !== offset) mini.style.marginLeft = offset;
    mini.toggleAttribute("data-squeezed", squeezed);
  }

  /**
   * The left edge, less a gap, of the action-menu pills level with the strip;
   * undefined when none are. Read from the pills' laid-out boxes, not their
   * rects: on opening they are still rising into place.
   */
  private _menuEdgeBeside(mini: HTMLElement): number | undefined {
    const menu = this.renderRoot?.querySelector<HTMLElement>(".action-menu");
    if (!menu) return undefined;
    const box = menu.getBoundingClientRect();
    const strip = mini.getBoundingClientRect();
    const edges = [...menu.querySelectorAll<HTMLElement>(".menu-row")]
      .filter((row) => {
        const top = box.top + row.offsetTop;
        return top + row.offsetHeight > strip.top && top < strip.bottom;
      })
      .map((row) => box.left + row.offsetLeft);
    return edges.length ? Math.min(...edges) - NAV_MINI_MENU_GAP : undefined;
  }

  /**
   * Runs the progress line on to the end of the track without rendering the
   * bar each second: one animation from where the track is to where it ends,
   * started afresh only when the player reports a new position.
   */
  private _animateProgress(): void {
    const line = this.renderRoot?.querySelector<HTMLElement>(".mini-progress");
    const rest = this.renderRoot?.querySelector<HTMLElement>(".mini-rest");
    const key = line?.dataset.key ?? "";
    if (!line || key === this._progressKey) {
      if (!line) this._progressKey = "";
      return;
    }
    this._progressKey = key;
    // The wave's own CSS animation stays; only the progress is restarted.
    for (const a of line.getAnimations?.() ?? []) if (!("animationName" in a)) a.cancel();
    for (const a of rest?.getAnimations?.() ?? []) a.cancel();
    const id = key.split("|")[0];
    const stateObj = this.hass?.states[id];
    if (stateObj?.state !== "playing" || typeof line.animate !== "function") return;
    const now = Date.now();
    const from = mediaProgress(stateObj, now);
    const duration = Number(stateObj.attributes.media_duration);
    if (from === undefined || from >= 1) return;
    // The played part and the rest are both clipped, not scaled: a scaled
    // wave would stretch its crests as the song went on.
    const timing: KeyframeAnimationOptions = { duration: (1 - from) * duration * 1000, easing: "linear", fill: "forwards" };
    line.animate([{ clipPath: playedClip(from) }, { clipPath: playedClip(1) }], timing);
    rest?.animate([{ clipPath: restClip(from) }, { clipPath: restClip(1) }], timing);
  }

  static styles = css`
    :host {
      display: block;
      -webkit-tap-highlight-color: transparent;
    }

    /* The docked variants leave the card flow entirely. Their grid slot then
       collapses, which is the point: the bar sits over the view rather than
       taking a row of it. Only "segmented" stays in flow. */
    /* The host stays in the flow and holds the bar's height open at the end of
       the view, so the last card can scroll out from under a bottom bar
       instead of disappearing behind it. Before, the host itself was fixed and
       its slot collapsed to nothing — every dashboard needed a spacer card.
       Only the frame inside is fixed. A bar at the top reserves nothing: its
       slot is wherever the card was placed, rarely the top of the view. */
    :host([variant="footer"]:not([inline])),
    :host([variant="header"]:not([inline])),
    :host([variant="floating"]:not([inline])),
    :host([variant="sheet"]:not([inline])) {
      pointer-events: none;
      height: 0;
    }

    :host([variant="footer"][edge="bottom"]:not([inline])),
    :host([variant="floating"][edge="bottom"]:not([inline])),
    :host([variant="sheet"][edge="bottom"]:not([inline])) {
      height: var(--nav-reserve, 0px);
    }

    :host([variant="footer"]) .dock,
    :host([variant="header"]) .dock,
    :host([variant="floating"]) .dock,
    :host([variant="sheet"]) .dock {
      position: fixed;
      /* Measured from the slot the card was given, so the bar lines up with the
         content instead of running underneath Home Assistant's sidebar. Fixed
         positioning is against the viewport, which knows nothing about either. */
      left: var(--nav-dock-left, 0px);
      right: var(--nav-dock-right, 0px);
      z-index: var(--nav-z, ${NAV_Z_INDEX});
      pointer-events: none;
    }

    :host([variant="footer"][edge="bottom"]) .dock,
    :host([variant="floating"][edge="bottom"]) .dock,
    :host([variant="sheet"][edge="bottom"]) .dock {
      bottom: 0;
    }

    :host([variant="header"][edge="top"]) .dock,
    :host([variant="footer"][edge="top"]) .dock,
    :host([variant="floating"][edge="top"]) .dock,
    :host([variant="sheet"][edge="top"]) .dock {
      /* Below Home Assistant's header when it shows, see _measureDockTop. */
      top: var(--nav-dock-top, 0px);
    }

    /* Everything inside the bar takes pointer events back; the host itself
       stays transparent to them so the view behind it stays usable where the
       bar does not actually cover it. */
    .bar {
      position: relative;
      pointer-events: auto;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: space-around;
      gap: calc(${NAV_BAR_GAP}px * var(--nav-scale, 1));
      padding: calc(${NAV_BAR_PADDING}px * var(--nav-scale, 1));
      min-height: calc(${NAV_BAR_HEIGHT}px * var(--nav-scale, 1));
      color: var(--nav-ink, var(--primary-text-color));
      transition: transform ${unsafeCSS(NAV_AUTOHIDE_MS)}ms ${EASING};
    }

    /* The surface sits on whichever element is the outer frame: the bar on its
       own for four of the variants, the sheet for the fifth — where the bar is
       one part of a larger box and draws nothing itself. */
    .bar.glass,
    .sheet.glass,
    .bubble.glass {
      background: var(
        --nav-bg,
        color-mix(
          in srgb,
          var(--ha-card-background, var(--card-background-color)) 55%,
          transparent
        )
      );
      backdrop-filter: blur(var(--nav-blur, 20px));
      -webkit-backdrop-filter: blur(var(--nav-blur, 20px));
      /* Its own compositor layer: two adjacent backdrop-filter elements
         otherwise show a seam where their GPU tiles meet. */
      transform: translateZ(0);
      isolation: isolate;
      border: 1px solid rgba(100, 100, 100, 0.25);
    }

    .bar.solid,
    .sheet.solid,
    .bubble.solid {
      background: var(--nav-bg, var(--ha-card-background, var(--card-background-color)));
      border: 1px solid rgba(100, 100, 100, 0.25);
    }

    .bar.transparent,
    .sheet.transparent,
    .bubble.transparent {
      background: none;
      border: none;
    }

    /* A capped bar is centred in whatever it docks to. Full width is right on a
       phone and usually far too much on a desktop, where a bar stretched across
       2000px puts its entries nowhere near each other. */
    .bar.capped,
    .sheet.capped {
      max-width: var(--nav-max-width, none);
    }

    /* Written with the host selector rather than as two bare classes so it
       outranks the per-variant margin above it. Two bare classes lose to the
       floating variant's own rule, and the bar then sits hard against the left
       edge at its capped width instead of centred — which is precisely what it
       did. */
    :host([variant]) .bar.capped,
    :host([variant]) .sheet.capped {
      margin-left: auto;
      margin-right: auto;
    }

    /* Exactly as wide as the entries need: they stop sharing the row out
       between them and take only their own content. */
    :host([variant]) .bar.fit .item,
    :host([variant]) .sheet.fit .item {
      /* Content-sized and never shrinking: the whole point of hugging the
         entries is that each one keeps its own width. A per-variant rule used
         to outrank this, so the entries went on shrinking and their labels
         were ellipsised down to a single letter. */
      flex: 0 0 auto;
      /* Hugging the entries makes them touch, so they get their own padding
         back — a row of labels with no gap between them reads as one word. */
      padding: 0 10px;
    }

    /* An icon has its room in the pill's box already; with both, five icons
       were wider than a phone. */
    :host([marker="glyph"]) .bar.fit .item.icons-only {
      padding: 0;
    }

    /* Entries that keep their width can add up to more than the screen, so the
       bar scrolls rather than clipping the last one off the edge. */
    :host([variant]) .bar.fit {
      /* The base bar spreads its entries with space-around. On a bar that
         scrolls that is a trap: the overflow is split across both ends, and
         the part that lands before the scroll origin cannot be reached by
         scrolling at all — the first entry sits half outside the bar and no
         amount of swiping brings it back. Chrome and current Safari resolve
         this themselves, Safari 15 does not, which is where it showed up: an
         iPod touch 7 with the active entry cut in half against the left edge.
         Starting at the start costs nothing here, because a bar that fits is
         fit-content wide and has no free space to distribute anyway. */
      justify-content: flex-start;
      overflow-x: auto;
      scrollbar-width: none;
      /* Hugging is done with width, not with a cap. It used to be written as
         min(var(--nav-max-width), 100%), where the variable holds the keyword
         fit-content — and a keyword inside min() is invalid at computed-value
         time, so the whole declaration fell back to none. The bar was never
         capped at all: it stayed the full width with its entries spread out
         inside it, which is what "only as wide as its entries" was supposed to
         prevent.

         The cap that remains is a real length, and it exists because the
         margin holding the bar off the screen edge sits outside this box: at
         100% the bar is the width of the screen and the margins push it out
         past both edges. */
      width: fit-content;
      max-width: calc(100% - 2 * var(--nav-edge, ${NAV_FLOAT_INSET}px));
    }

    :host([variant]) .bar.fit::-webkit-scrollbar {
      display: none;
    }

    .bar.fit,
    .sheet.fit {
      gap: calc(${NAV_BAR_GAP}px * var(--nav-scale, 1) + 4px);
    }

    :host([variant="footer"]) .bar,
    :host([variant="header"]) .bar {
      border-radius: 0;
      border-left: none;
      border-right: none;
      opacity: var(--nav-opacity, 1);
      padding-bottom: calc(
        var(--nav-edge, calc(${NAV_BAR_PADDING}px * var(--nav-scale, 1))) +
        var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))
      );
    }

    :host([variant="header"]) .bar {
      padding-bottom: calc(${NAV_BAR_PADDING}px * var(--nav-scale, 1));
      padding-top: calc(
        var(--nav-edge, calc(${NAV_BAR_PADDING}px * var(--nav-scale, 1))) +
        var(--nav-safe-top, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))
      );
    }

    :host([variant="floating"]) .bar,
    :host([variant="sheet"]) .bar {
      margin: var(--nav-edge, ${NAV_FLOAT_INSET}px);
      /* The home bar on an iPhone sits exactly where a bottom-docked bar wants
         to be, so the inset is added to the margin rather than to the padding —
         the bar moves up instead of growing a dead strip. */
      margin-bottom: calc(
        var(--nav-edge, ${NAV_FLOAT_INSET}px) +
        var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))
      );
      border-radius: var(--nav-radius, ${NAV_BAR_RADIUS}px);
      opacity: var(--nav-opacity, 1);
    }

    :host([variant="segmented"]) .bar {
      border-radius: calc(${NAV_SEGMENT_RADIUS}px * var(--nav-scale, 1));
      min-height: calc(${NAV_SEGMENT_HEIGHT}px * var(--nav-scale, 1));
      padding: calc(${NAV_SEGMENT_PADDING}px * var(--nav-scale, 1));
      gap: calc(${NAV_SEGMENT_PADDING}px * var(--nav-scale, 1));
    }

    /* Its own height, the distance it keeps to the edge, and the phone's own
       strip below that. */
    .bar.auto-hidden,
    .bar-row.auto-hidden,
    .sheet.auto-hidden {
      transform: translateY(calc(100% + var(--nav-edge, ${NAV_FLOAT_INSET}px) + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)) + 4px));
    }

    :host([edge="top"]) .bar.auto-hidden,
    :host([edge="top"]) .bar-row.auto-hidden,
    :host([edge="top"]) .sheet.auto-hidden {
      transform: translateY(calc(-100% - var(--nav-edge, ${NAV_FLOAT_INSET}px) - var(--nav-safe-top, var(--safe-area-inset-top, env(safe-area-inset-top, 0px))) - 4px));
    }

    .item {
      position: relative;
      flex: 1 1 0;
      min-width: calc(${NAV_ITEM_MIN_WIDTH}px * var(--nav-scale, 1));
      min-height: calc(
        ${NAV_ITEM_HEIGHT}px * var(--nav-scale, 1) * var(--nav-pill, 1)
      );
      border-radius: calc(${NAV_ITEM_RADIUS}px * var(--nav-scale, 1));
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      cursor: pointer;
      color: inherit;
      opacity: ${NAV_ITEM_INACTIVE_OPACITY};
      transition:
        border-radius ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING},
        background ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING},
        opacity ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING};
    }

    /* The horizontal variants read as tabs: each entry is as wide as its own
       label, and the pill goes round the whole thing. Stretching them across a
       wide screen would light up a third of it for one page. */
    :host([variant="segmented"]) .item,
    :host([variant="header"]) .item {
      flex: 0 0 auto;
      flex-direction: row;
      gap: 8px;
      padding: 0 14px;
      min-width: 0;
      min-height: calc(
        (${NAV_SEGMENT_HEIGHT}px - 2 * ${NAV_SEGMENT_PADDING}px) * var(--nav-scale, 1)
      );
      border-radius: calc(${NAV_SEGMENT_ITEM_RADIUS}px * var(--nav-scale, 1));
    }

    /* Tabs that do not fit scroll sideways rather than shrinking into
       illegibility. "safe center" keeps them centred while they do fit and
       stops the first one being clipped out of reach once they do not. */
    :host([variant="segmented"]) .bar,
    :host([variant="header"]) .bar {
      /* Plain flex-start first: a browser that does not know the safe keyword
         drops the line below and would otherwise inherit space-around, which
         is the very thing being avoided. */
      justify-content: flex-start;
      justify-content: safe center;
      overflow-x: auto;
      scrollbar-width: none;
    }

    :host([variant="segmented"]) .bar::-webkit-scrollbar,
    :host([variant="header"]) .bar::-webkit-scrollbar {
      display: none;
    }

    /* Every entry on its own faint surface, not only the current one — the
       header-tabs design draws the inactive tabs as pills too. */
    .item.plated:not(.active) {
      background: rgba(127, 127, 127, 0.14);
    }

    /* Where the marker sits on the glyph, the plate follows it: same box, same
       radius, only a quieter fill. Left on the entry it was half again as wide
       as the marker beside it. */
    :host([marker="glyph"]) .item.plated:not(.active) {
      background: none;
    }

    :host([marker="glyph"]) .item.plated:not(.active) .glyph {
      background: rgba(127, 127, 127, 0.14);
    }

    .item.active {
      opacity: 1;
      font-weight: 600;
    }

    .item.pressed {
      border-radius: calc(${NAV_ITEM_RADIUS_ACTIVE}px * var(--nav-scale, 1));
    }

    .item.pressed .glyph {
      border-radius: calc(${NAV_INDICATOR_RADIUS_ACTIVE}px * var(--nav-scale, 1));
    }

    .item.disabled {
      cursor: default;
      opacity: 0.3;
    }

    .item:focus-visible {
      outline: 2px solid var(--nav-ink, var(--primary-text-color));
      outline-offset: 2px;
    }

    /* An icon has no size until it has drawn itself, which is a frame or two
       after the bar is first laid out: the marker measured then came out one
       icon too narrow and was seen growing into place. */
    .glyph ha-icon {
      display: inline-flex;
      flex: none;
      width: var(--mdc-icon-size);
      height: var(--mdc-icon-size);
    }

    /* picture (#38): a person's photo, round, a little larger than an icon so
       a face is a face, but inside the same box. */
    .glyph .picture {
      display: block;
      flex: none;
      width: calc(var(--mdc-icon-size) + 4px);
      height: calc(var(--mdc-icon-size) + 4px);
      border-radius: 50%;
      object-fit: cover;
      pointer-events: none;
    }

    .glyph {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      --mdc-icon-size: var(--nav-glyph, calc(${NAV_ITEM_GLYPH}px * var(--nav-scale, 1)));
      transition:
        border-radius ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING},
        background ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING};
    }

    /* Stacked variants: the pill is this box, sized to the icon, with the label
       underneath it rather than inside. */
    :host([variant="footer"]) .glyph,
    :host([variant="floating"]) .glyph,
    :host([variant="sheet"]) .glyph {
      /* The pill grows with the glyph rather than staying put, or a bigger icon
         sits in a box that no longer contains it. */
      width: calc(
        max(
          calc(${NAV_INDICATOR_WIDTH}px * var(--nav-scale, 1)),
          calc(var(--nav-glyph, ${NAV_ITEM_GLYPH}px) * 2.2)
        ) * var(--nav-pill, 1)
      );
      height: calc(
        max(
          calc(${NAV_INDICATOR_HEIGHT}px * var(--nav-scale, 1)),
          calc(var(--nav-glyph, ${NAV_ITEM_GLYPH}px) * 1.35)
        ) * var(--nav-pill, 1)
      );
      border-radius: calc(${NAV_INDICATOR_RADIUS}px * var(--nav-scale, 1));
    }

    :host(:not([variant="segmented"]):not([variant="header"])) .item.labels-only {
      flex-direction: row;
      padding: 0 14px;
    }

    .item.labels-only .label {
      font-size: calc(${NAV_ITEM_LABEL_SIZE + 2}px * var(--nav-scale, 1) * var(--m3-font-scale, 1));
    }

    .label {
      font-size: var(
        --nav-label,
        calc(${NAV_ITEM_LABEL_SIZE}px * var(--nav-scale, 1) * var(--m3-font-scale, 1))
      );
      line-height: 1.2;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: center;
    }

    /* Every label holds the room its active, heavier self needs. Otherwise
       an entry turning active widens by a few tenths of a pixel, a bar that
       fits its content re-centres by half of that, and every other label
       shifts by a fraction of a pixel — drawn as a flicker at each change of
       page. */
    .label[data-text]::after {
      content: attr(data-text);
      display: block;
      height: 0;
      overflow: hidden;
      visibility: hidden;
      font-weight: 600;
    }

    .badge {
      position: absolute;
      top: -4px;
      right: -8px;
      height: ${NAV_BADGE_HEIGHT}px;
      min-width: ${NAV_BADGE_HEIGHT}px;
      box-sizing: border-box;
      padding: 0 ${NAV_BADGE_PADDING}px;
      border-radius: ${NAV_BADGE_RADIUS}px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: max(11px, calc(${NAV_BADGE_FONT}px * var(--m3-font-scale, 1)));
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }

    /* The button changes shape with its menu: that says it now closes what it
       opened. A round one squares off; a square one, M3's floating action
       button, turns round. */
    .bubble.square,
    .bubble.open {
      border-radius: calc(${NAV_BUBBLE_SQUARE_RADIUS}px * var(--nav-scale, 1));
    }

    .bubble.square.open {
      border-radius: 50%;
    }

    .bubble:not(.no-animations) {
      transition:
        ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
        ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
    }

    /* Both glyphs are drawn on top of each other and swapped by opacity: an
       icon element cannot animate its own change of icon. */
    .bubble-glyph {
      position: absolute;
      display: flex;
    }

    .bubble:not(.no-animations) .bubble-glyph {
      transition:
        ${unsafeCSS(springTransition(["opacity"], "default-effects"))},
        ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
    }

    .bubble-glyph.close {
      opacity: 0;
      transform: rotate(-90deg) scale(0.7);
    }

    .bubble.open .bubble-glyph:not(.close) {
      opacity: 0;
      transform: rotate(90deg) scale(0.7);
    }

    .bubble.open .bubble-glyph.close {
      opacity: 1;
      transform: none;
    }

    /* In a menu row (#38): after the label, in the row's flow. */
    .badge.inline {
      position: static;
      margin-left: auto;
      flex-shrink: 0;
    }

    .badge.dot {
      top: -2px;
      right: -2px;
      width: ${NAV_BADGE_DOT}px;
      min-width: 0;
      height: ${NAV_BADGE_DOT}px;
      padding: 0;
      border-radius: 50%;
    }

    /* A round button set beside the bar rather than inside it — the reference
       designs put search there, detached, so it reads as its own thing rather
       than as another destination. */

    /* The mini player: a strip above the bar while something plays. */
    .mini {
      position: relative;
      pointer-events: auto;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0 var(--nav-edge, ${NAV_FLOAT_INSET}px) 8px;
      /* One gap on every side: the play button keeps it to the top, the
         right and the bottom alike, as the tallest thing in the strip. */
      padding: 8px;
      /* Concentric with the play button inside it: its 12px plus the 8px
         padding. The bar's own radius made a strip this tall a pill. */
      border-radius: 20px;
      color: var(--nav-ink, var(--primary-text-color));
      overflow: hidden;
      cursor: pointer;
      transition:
        transform ${unsafeCSS(NAV_AUTOHIDE_MS)}ms ${EASING},
        opacity ${unsafeCSS(NAV_AUTOHIDE_MS)}ms ${EASING},
        width ${unsafeCSS(NAV_MINI_SQUEEZE_MS)}ms ${EASING};
      -webkit-user-select: none;
      user-select: none;
      /* Sideways drags are the track swipe; up and down still scroll. */
      touch-action: pan-y;
    }

    /* The track swipe moves the cover and the title, not the buttons. */
    .mini-art,
    .mini-text {
      transform: translateX(var(--mini-dx, 0px));
      opacity: var(--mini-fade, 1);
      transition:
        transform var(--mini-swipe-ms, 0ms) ${EASING},
        opacity var(--mini-swipe-ms, 0ms) ${EASING};
    }

    /* Until _fitMini has measured the bar: the row's width. */
    :host([variant]) .mini {
      width: calc(100% - 2 * var(--nav-edge, ${NAV_FLOAT_INSET}px));
      margin-right: 0;
    }

    :host([edge="top"]) .mini {
      margin-top: 8px;
      margin-bottom: 0;
    }

    .mini.glass {
      background: var(
        --nav-bg,
        color-mix(in srgb, var(--ha-card-background, var(--card-background-color)) 55%, transparent)
      );
      backdrop-filter: blur(var(--nav-blur, 20px));
      -webkit-backdrop-filter: blur(var(--nav-blur, 20px));
      transform: translateZ(0);
      isolation: isolate;
      border: 1px solid rgba(100, 100, 100, 0.25);
    }

    .mini.solid,
    .mini.transparent {
      background: var(--nav-bg, var(--ha-card-background, var(--card-background-color)));
      border: 1px solid rgba(100, 100, 100, 0.25);
    }

    .mini.auto-hidden {
      transform: translateY(calc(100% + ${NAV_BAR_HEIGHT + 2 * NAV_FLOAT_INSET}px + var(--nav-edge, ${NAV_FLOAT_INSET}px) + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))));
      opacity: 0;
      pointer-events: none;
    }

    :host([edge="top"]) .mini.auto-hidden {
      transform: translateY(calc(-100% - ${NAV_BAR_HEIGHT + 2 * NAV_FLOAT_INSET}px - var(--nav-edge, ${NAV_FLOAT_INSET}px) - var(--nav-safe-top, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))));
    }

    /* Closing the sheet hands focus back to whatever was tapped, the title
       included; only the strip itself and its buttons draw a focus ring. */
    .mini-art,
    .mini-text,
    .mini-text * {
      outline: none;
    }

    .mini.no-animations {
      transition: none;
    }

    .mini-art {
      flex: 0 0 auto;
      width: 44px;
      height: 44px;
      border-radius: 12px;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--nav-ink, var(--primary-text-color)) 10%, transparent);
      --mdc-icon-size: 22px;
    }

    .mini-art img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .mini-text {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0;
    }

    /* Two lines, as Spotify's own: "Title • Artist", then the player. Three
       stacked lines crowded a strip this tall. */
    .mini-player {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 2px;
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      line-height: calc(15px * max(1, var(--m3-font-scale, 1)));
      font-weight: 500;
      --mdc-icon-size: 13px;
    }

    .mini-player span,
    .mini-title {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Sliding, the line is clipped rather than cut with an ellipsis. */
    .mini-title.scrolling {
      text-overflow: clip;
    }
    .mini-title.scrolling .mini-title-text {
      display: inline-block;
    }

    .mini-title {
      font-size: calc(14px * var(--m3-font-scale, 1));
      font-weight: 600;
      line-height: calc(17px * max(1, var(--m3-font-scale, 1)));
    }

    .mini-sub {
      font-weight: 400;
      color: var(--nav-muted, var(--secondary-text-color));
    }

    .mini-btn,
    .mini-play {
      flex: 0 0 auto;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      border: none;
      cursor: pointer;
      font: inherit;
      padding: 0;
    }

    .mini-btn {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      transition:
        width ${unsafeCSS(NAV_MINI_SQUEEZE_MS)}ms ${EASING},
        margin ${unsafeCSS(NAV_MINI_SQUEEZE_MS)}ms ${EASING},
        opacity ${unsafeCSS(NAV_MINI_SQUEEZE_MS)}ms ${EASING};
      background: color-mix(in srgb, var(--nav-ink, var(--primary-text-color)) 8%, transparent);
      color: inherit;
      --mdc-icon-size: 20px;
    }

    .mini-count {
      position: absolute;
      top: -2px;
      right: -2px;
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      box-sizing: border-box;
      border-radius: 8px;
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      font-weight: 600;
      line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
    }

    /* Square, and the tallest thing in the strip: the text is held to less,
       so the strip is this tall and the gap around it is the padding alone. */
    .mini-play {
      width: ${unsafeCSS(NAV_MINI_PLAY_SIZE)}px;
      height: ${unsafeCSS(NAV_MINI_PLAY_SIZE)}px;
      border-radius: ${unsafeCSS(NAV_MINI_PLAY_RADIUS_PLAYING)}px;
      --mdc-icon-size: 24px;
      transition: border-radius ${unsafeCSS(MEDIA_ICON_MORPH_MS)}ms ${EASING};
    }

    /* Both glyphs stacked, as in the media card: the outgoing one shrinks
       out while the incoming one scales in. */
    .mini-icons {
      position: relative;
      width: 24px;
      height: 24px;
    }
    .mini-icon {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      transition:
        opacity ${unsafeCSS(MEDIA_ICON_MORPH_MS)}ms ${EASING},
        transform ${unsafeCSS(MEDIA_ICON_MORPH_MS)}ms ${EASING};
    }
    .mini-icon.swapped {
      opacity: 0;
      transform: scale(0.8);
    }
    .mini.no-animations .mini-play,
    .mini.no-animations .mini-icon {
      transition: none;
    }

    /* Drawn in beside the open action menu: the speaker button folds away,
       cover, title and play stay. */
    .mini[data-squeezed] .mini-btn {
      width: 0;
      margin-left: -10px;
      opacity: 0;
      pointer-events: none;
    }

    .mini.no-animations,
    .mini.no-animations .mini-btn {
      transition: none;
    }

    /* Paused, a circle; playing, the squircle: the shape tells the state
       as the media card's play button does. */
    .mini-play.paused {
      border-radius: ${unsafeCSS(NAV_MINI_PLAY_SIZE / 2)}px;
    }

    .mini-play[data-pressed] {
      border-radius: ${unsafeCSS(NAV_MINI_PLAY_RADIUS_PRESSED)}px;
    }

    /* The last line of the text column, flush with the title: at the strip's
       bottom edge it ran under the cover and sat on the text. Playing, the
       played part is a travelling wave (M3 Expressive); paused, a flat bar. */
    .mini-track {
      position: relative;
      margin-top: 4px;
      height: ${unsafeCSS(NAV_MINI_WAVE_HEIGHT)}px;
    }

    .mini-rest,
    .mini-progress {
      position: absolute;
      left: 0;
      right: 0;
      top: calc(50% - 1.5px);
      height: 3px;
      border-radius: 2px;
    }

    .mini-rest {
      background: color-mix(in srgb, var(--nav-ink, var(--primary-text-color)) 12%, transparent);
    }

    .mini-progress {
      background: var(--mini-fill);
    }

    .mini-track.wavy .mini-progress {
      top: 0;
      height: 100%;
      border-radius: 0;
      background: none;
      overflow: hidden;
    }

    .mini-wave {
      display: block;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      animation: mini-wave 1.2s linear infinite;
    }

    /* One wavelength a cycle, so the loop has no seam. */
    @keyframes mini-wave {
      from {
        transform: translateX(-${unsafeCSS(NAV_MINI_WAVELENGTH)}px);
      }
      to {
        transform: translateX(0);
      }
    }

    .mini.no-animations .mini-wave {
      animation: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .mini-wave {
        animation: none;
      }
    }

    /* The mini player's detail sheet lives in this shadow root, under a host
       that lets taps through to the view (pointer-events: none). Inherited,
       that left the open sheet deaf: no close, no drag, no scroll. */
    m3-detail-sheet,
    m3-popup-sheet {
      pointer-events: auto;
    }

    .bar-row {
      pointer-events: auto;
      transition: transform ${unsafeCSS(NAV_AUTOHIDE_MS)}ms ${EASING};
      display: flex;
      align-items: stretch;
      justify-content: center;
      gap: 8px;
    }

    .bar-row.no-animations {
      transition: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .bar-row {
        transition: none;
      }
    }

    /* A capped bar centres itself with auto margins, which inside the row
       shoves the button out to the far edge instead of leaving it beside the
       bar. The row does the centring when there is a button in it. */
    :host([variant]) .bar-row .bar.capped {
      margin-left: 0;
      margin-right: 0;
    }

    :host([variant="floating"]) .bar-row,
    :host([variant="sheet"]) .bar-row {
      margin: var(--nav-edge, ${NAV_FLOAT_INSET}px);
      margin-bottom: calc(
        var(--nav-edge, ${NAV_FLOAT_INSET}px) +
        var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))
      );
    }

    :host([variant="floating"]) .bar-row .bar,
    :host([variant="sheet"]) .bar-row .bar {
      margin: 0;
      flex: 1;
      min-width: 0;
    }

    /* Where the text sits relative to the icon. "below" is the default and
       needs no rule; the other three re-flow the entry, and the horizontal
       ones give it side padding because the active pill now wraps both the
       icon and the text rather than just the icon. */
    :host([labels="above"]) .item {
      flex-direction: column-reverse;
    }

    :host([labels="right"]) .item,
    :host([labels="left"]) .item {
      flex-direction: row;
      gap: calc(${NAV_BAR_GAP}px * var(--nav-scale, 1));
      padding: 0 calc(14px * var(--nav-scale, 1));
      min-width: 0;
    }

    :host([labels="left"]) .item {
      flex-direction: row-reverse;
    }

    /* An entry laid out sideways is as wide as its content, so a bar of them
       hugs rather than stretching each one to an equal share. */
    :host([labels="right"]) .bar .item,
    :host([labels="left"]) .bar .item {
      flex: 0 0 auto;
    }

    /* The trigger and its menu share a box so the menu can hang off the
       button rather than off the bar, which scrolls. */
    .bubble-wrap {
      position: relative;
      flex-shrink: 0;
      display: flex;
      align-items: center;
    }

    .action-menu {
      position: absolute;
      right: 0;
      bottom: calc(100% + ${NAV_MENU_GAP}px);
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: ${NAV_MENU_GAP}px;
      /* Hidden rather than unmounted, so both directions can be animated, and
         hidden only once the entries have folded back: without the delay they
         were gone in the frame the menu closed. */
      visibility: hidden;
      pointer-events: none;
      z-index: 1;
      transition: visibility 0s linear ${NAV_MENU_OUT_MS}ms;
    }

    :host([edge="top"]) .action-menu {
      bottom: auto;
      top: calc(100% + ${NAV_MENU_GAP}px);
      flex-direction: column-reverse;
    }

    /* Only its entries take taps: the box is as wide as the longest of them,
       and beside the short ones it lay unseen over the music bar's buttons. */
    .action-menu.open {
      visibility: visible;
      transition-delay: 0s;
    }

    .action-menu.open .menu-row {
      pointer-events: auto;
    }

    .menu-row {
      display: flex;
      align-items: center;
      gap: 12px;
      height: ${NAV_MENU_ROW_HEIGHT}px;
      padding: 0 18px 0 7px;
      border-radius: ${NAV_MENU_ROW_RADIUS}px;
      max-width: min(${NAV_MENU_MAX_WIDTH}px, 70vw);
      cursor: pointer;
      white-space: nowrap;
      backdrop-filter: blur(var(--nav-blur, 20px));
      -webkit-backdrop-filter: blur(var(--nav-blur, 20px));
      opacity: 0;
      /* Out of the button and back into it: the entries grow from its side.
         The way out has no overshoot, or an entry would swell as it goes. */
      transform-origin: 100% 100%;
      transform: translateY(${NAV_MENU_RISE}px) scale(0.8);
      transition: ${unsafeCSS(springTransition(["opacity", "transform"], "fast-effects"))};
    }

    :host([edge="top"]) .menu-row {
      transform-origin: 100% 0;
      transform: translateY(-${NAV_MENU_RISE}px) scale(0.8);
    }

    .action-menu.open .menu-row {
      opacity: 1;
      transform: none;
      transition:
        ${unsafeCSS(springTransition(["opacity"], "default-effects"))},
        ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
    }

    .menu-row:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }

    .menu-glyph {
      flex-shrink: 0;
      width: ${NAV_MENU_GLYPH}px;
      height: ${NAV_MENU_GLYPH}px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      --mdc-icon-size: 20px;
    }

    .menu-label {
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: calc(15px * var(--m3-font-scale, 1));
      font-weight: 500;
    }

    /* Dims the page behind an open menu and catches the tap that closes it. */
    .scrim {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, ${NAV_MENU_SCRIM_OPACITY});
      opacity: 0;
      visibility: hidden;
      transition:
        opacity 200ms ease,
        visibility 200ms;
    }

    .scrim.open {
      opacity: 1;
      visibility: visible;
      /* The host lets taps through; without this the one that closes the menu
         also pressed the card underneath. */
      pointer-events: auto;
    }

    .scrim.clear {
      background: none;
    }

    /* Over cards placed after the bar's own slot, too. */
    :host(:not([variant="segmented"])) .scrim {
      z-index: 1;
    }

    .scrim.no-animations,
    .action-menu.no-animations,
    .action-menu.no-animations .menu-row {
      transition: none;
    }

    .bubble {
      position: relative;
      flex-shrink: 0;
      /* Exactly as tall as the bar it stands beside, by taking the row's height
         rather than naming a number. The shared constant cannot do it: the bar
         ends up that number plus its own border, so a button given the bare
         number is two pixels short, and one given the number without
         border-box was two pixels over. Two pixels over was the worse of the
         two — a stretching row handed the difference to the bar, which then had
         more air above and below its marker than beside it. Width follows the
         height, so it stays a circle at any scale. */
      box-sizing: border-box;
      align-self: stretch;
      aspect-ratio: 1;
      width: auto;
      min-width: calc(${NAV_BAR_HEIGHT}px * var(--nav-scale, 1));
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      --mdc-icon-size: var(--nav-glyph, calc(${NAV_ITEM_GLYPH}px * var(--nav-scale, 1)));
    }

    :host([variant="segmented"]) .bubble,
    :host([variant="header"]) .bubble {
      width: calc(${NAV_SEGMENT_HEIGHT}px * var(--nav-scale, 1));
      height: calc(${NAV_SEGMENT_HEIGHT}px * var(--nav-scale, 1));
    }

    .bubble:focus-visible {
      outline: 2px solid var(--nav-ink, var(--primary-text-color));
      outline-offset: 2px;
    }

    /* ---- sheet ---- */

    /* The sheet's own frame carries the glass; the bar inside it draws none, or
       the two surfaces would stack into a double-tinted strip. */
    .sheet {
      pointer-events: auto;
      position: relative;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      margin: var(--nav-edge, ${NAV_FLOAT_INSET}px);
      margin-bottom: calc(
        var(--nav-edge, ${NAV_FLOAT_INSET}px) +
        var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))
      );
      border-radius: var(--nav-radius, ${NAV_SHEET_RADIUS}px);
      opacity: var(--nav-opacity, 1);
      color: var(--nav-ink, var(--primary-text-color));
    }

    /* Invisible on purpose. A dimmed scrim is the other way to do this and a
       fair one, but it changes what the dashboard looks like the moment the
       drawer opens, and nobody asked for the page to go dark. This one only
       catches the tap. It comes before the drawer in the markup and both are
       positioned, so the drawer stays on top without either naming a
       z-index. */
    .sheet-scrim {
      position: fixed;
      inset: 0;
      /* The host lets pointer events through and each part takes back what it
         needs; catching them is this element's whole purpose. */
      pointer-events: auto;
    }

    .sheet .bar {
      background: none !important;
      border: none !important;
      border-radius: 0;
      margin: 0;
      /* The grip's band stands in for the padding at this edge instead of
         adding to it. Kept, the two stack up and the icons sit lower than the
         text sits high, which is what makes a collapsed drawer look top-heavy
         next to an ordinary bar. */
      padding-top: 0;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      /* Above the panel, so a collapsed drawer slides away behind it and only
         the handle strip stays out. */
      position: relative;
      z-index: 1;
    }

    /* Shut, the sheet is the floating bar — the editor's own help text says so
       ("the pull-up sheet is the floating bar plus a drawer"), and until now it
       said it while drawing a strip across the whole screen. Shut it hugs its
       entries and centres, exactly like the floating variant; opening it lets
       the drawer take the width its tiles need. The width is transitioned so
       the two states grow into each other rather than snapping. */
    /* The drawer is exactly as wide as the bar, open or shut: it is the same
       object, and a drawer that jumps to the full screen on the way up reads
       as a different one. The bar alone decides that width — the panel below
       is laid out at zero and then stretched to whatever the bar settled on,
       so its tiles never widen the sheet to fit themselves. */
    .sheet {
      width: fit-content;
      max-width: calc(100% - 2 * var(--nav-edge, ${NAV_FLOAT_INSET}px));
      margin-left: auto;
      margin-right: auto;
    }

    /* The sheet keeps the distance to the screen's edges; the bar inside it has
       the sheet's whole width. */
    :host([variant="sheet"]) .sheet .bar.fit {
      max-width: 100%;
    }

    :host([variant="sheet"]) .sheet.fit {
      max-width: calc(100% - 2 * var(--nav-edge, ${NAV_FLOAT_INSET}px));
    }

    .sheet .sheet-panel {
      width: 0;
      min-width: 100%;
    }

    .sheet {
      transition:
        width ${unsafeCSS(NAV_SHEET_SETTLE_MS)}ms ${EASING},
        transform ${unsafeCSS(NAV_AUTOHIDE_MS)}ms ${EASING};
    }

    .no-animations .sheet,
    .sheet.no-animations {
      transition: none;
    }

    /* The drawer's height is what opens and shuts it, so its layout box shrinks
       with it and the bar stays where it belongs. Before the body has been
       measured, these two classes do the same job in percentages. */
    .sheet-panel {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      height: ${NAV_SHEET_HANDLE_HEIGHT + 2 * NAV_SHEET_HANDLE_PADDING}px;
    }

    /* The transition is added only once the drawer has been measured, and the
       height is a definite pixel value at every position from then on. A
       transition with "auto" on either end does not run at all — it silently
       stays put, which is exactly what an earlier version of this did. */
    .sheet-panel.measured {
      transition: height ${unsafeCSS(NAV_SHEET_SETTLE_MS)}ms ${EASING};
    }

    /* The body keeps its natural height at every position — the panel clips it
       rather than squashing it, so the content does not reflow while dragging. */
    .sheet-body {
      flex: none;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }

    /* While a finger is down the height is written on every frame, so a
       transition would make the drawer lag behind the finger by its whole
       duration. It comes back for the settle. */
    .sheet-panel.dragging {
      transition: none;
    }

    .no-animations .sheet-panel {
      transition: none;
    }

    .handle-zone {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: ${NAV_SHEET_HANDLE_PADDING}px 0;
      cursor: grab;
      /* Only the grip refuses the browser's own panning — the drawer's content
         has to keep scrolling normally. */
      touch-action: none;
    }

    .handle-zone:focus-visible {
      outline: 2px solid var(--nav-ink, var(--primary-text-color));
      outline-offset: -2px;
      border-radius: 8px;
    }

    .handle {
      width: ${NAV_SHEET_HANDLE_WIDTH}px;
      height: ${NAV_SHEET_HANDLE_HEIGHT}px;
      border-radius: ${NAV_SHEET_HANDLE_RADIUS}px;
      background: currentColor;
      opacity: ${NAV_SHEET_HANDLE_OPACITY};
    }

    .sheet-head {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 2px 16px 10px;
    }

    .sheet-title {
      flex: 1;
      min-width: 0;
      font-size: calc(${NAV_SHEET_TITLE_SIZE}px * var(--m3-font-scale, 1));
      font-weight: 700;
      letter-spacing: -0.2px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sheet-action {
      flex-shrink: 0;
      width: ${NAV_SHEET_ACTION_SIZE}px;
      height: ${NAV_SHEET_ACTION_SIZE}px;
      border-radius: ${NAV_SHEET_ACTION_RADIUS}px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      --mdc-icon-size: 18px;
    }

    .sheet-action:focus-visible {
      outline: 2px solid var(--nav-ink, var(--primary-text-color));
      outline-offset: 2px;
    }

    .sheet-content {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    /* Fits as many tiles per row as the drawer is wide, which is the right
       answer on both a phone and a desktop without either being configured. */
    .sheet-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
      gap: 8px;
    }

    .sheet-tile {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 10px 4px;
      border-radius: ${NAV_ITEM_RADIUS}px;
      cursor: pointer;
      transition: border-radius ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING};
    }

    .sheet-tile:active {
      border-radius: ${NAV_ITEM_RADIUS_ACTIVE}px;
    }

    .sheet-tile:focus-visible {
      outline: 2px solid var(--nav-ink, var(--primary-text-color));
      outline-offset: 2px;
    }

    .sheet-tile-glyph {
      width: 44px;
      height: 44px;
      border-radius: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      --mdc-icon-size: 22px;
    }

    .sheet-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sheet-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 12px;
      border-radius: ${NAV_ITEM_RADIUS}px;
      cursor: pointer;
      /* The row is a surface of its own, the way the reference design draws it:
         a tinted well for the icon on a slightly lifted plate. */
      background: rgba(127, 127, 127, 0.1);
      transition: border-radius ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING};
    }

    .sheet-row:active {
      border-radius: ${NAV_ITEM_RADIUS_ACTIVE}px;
    }

    .sheet-row:hover,
    .sheet-row:focus-visible {
      background: rgba(127, 127, 127, 0.16);
      outline: none;
    }

    .sheet-row-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .sheet-row-name {
      font-size: calc(14px * var(--m3-font-scale, 1));
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sheet-row-secondary {
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      opacity: max(0.6, var(--m3-quiet-min, 0));
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sheet-row-chevron {
      flex-shrink: 0;
      opacity: 0.45;
      --mdc-icon-size: 20px;
    }

    .sheet-tile-label {
      max-width: 100%;
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      line-height: 1.2;
      text-align: center;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Being edited or previewed, or a second sheet on the same view: the card
       goes back into the flow so it can be seen, measured by the grid, and
       configured. */
    :host([inline]) {
      pointer-events: auto;
    }

    :host([inline]) .dock {
      position: static !important;
      pointer-events: auto;
    }

    :host([inline]) .sheet,
    :host([inline]) .bar {
      margin: 0;
    }

    /* Without the fixed frame there is nothing to line the bar up against, so
       the docking offsets have to stop applying too. */
    :host([inline]) .bar {
      border-radius: var(--nav-radius, ${NAV_BAR_RADIUS}px);
    }

    :host([variant="header"][inline]) .bar,
    :host([variant="footer"][inline]) .bar {
      border-left: 1px solid rgba(100, 100, 100, 0.25);
      border-right: 1px solid rgba(100, 100, 100, 0.25);
      padding-bottom: calc(${NAV_BAR_PADDING}px * var(--nav-scale, 1));
      padding-top: calc(${NAV_BAR_PADDING}px * var(--nav-scale, 1));
    }

    /* ---- submenu ---- */

    .submenu {
      position: fixed;
      z-index: calc(var(--nav-z, ${NAV_Z_INDEX}) + 1);
      box-sizing: border-box;
      pointer-events: auto;
      padding: ${NAV_SUBMENU_PADDING}px;
      min-width: ${NAV_SUBMENU_MIN_WIDTH}px;
      border-radius: ${NAV_SUBMENU_RADIUS}px;
      border: 1px solid rgba(100, 100, 100, 0.25);
      background: color-mix(
        in srgb,
        var(--ha-card-background, var(--card-background-color)) 92%,
        transparent
      );
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
      display: flex;
      flex-direction: column;
      gap: 2px;
      color: var(--nav-ink, var(--primary-text-color));
      animation:
        submenu-grow var(--m3-spring-fast-spatial-ms, 380ms) var(--m3-spring-fast-spatial, ${EASING}),
        submenu-fade var(--m3-spring-default-effects-ms, 210ms) var(--m3-spring-default-effects, ${EASING});
    }

    .submenu.leaving {
      pointer-events: none;
      animation: submenu-out ${NAV_SUBMENU_OUT_MS}ms ${EASING} forwards;
    }

    @keyframes submenu-grow {
      from {
        transform: scale(0.8);
      }
    }

    @keyframes submenu-fade {
      from {
        opacity: 0;
      }
    }

    @keyframes submenu-out {
      to {
        opacity: 0;
        transform: scale(0.9);
      }
    }

    .submenu.no-animations {
      animation: none;
    }

    .submenu-row {
      display: flex;
      align-items: center;
      gap: 10px;
      height: ${NAV_SUBMENU_ROW_HEIGHT}px;
      padding: 0 10px;
      border-radius: ${NAV_SUBMENU_ROW_RADIUS}px;
      cursor: pointer;
      font-size: calc(13px * var(--m3-font-scale, 1));
      transition: background ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING};
    }

    .submenu-row:hover,
    .submenu-row:focus-visible {
      background: rgba(127, 127, 127, 0.16);
      outline: none;
    }

    /* submenu_style: grid — the sheet's tiles in the popup (#81). */
    .submenu.grid {
      display: grid;
      grid-template-columns: repeat(var(--submenu-columns, 3), minmax(0, 1fr));
      gap: ${NAV_SUBMENU_TILE_GAP}px;
      min-width: 0;
    }

    .submenu-tile {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 10px 4px;
      border-radius: ${NAV_SUBMENU_ROW_RADIUS}px;
      cursor: pointer;
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      text-align: center;
      min-width: 0;
      transition: background ${unsafeCSS(NAV_PRESS_MS)}ms ${EASING};
    }

    .submenu-tile:hover,
    .submenu-tile:focus-visible {
      background: rgba(127, 127, 127, 0.16);
      outline: none;
    }

    .submenu-tile .submenu-glyph {
      width: 44px;
      height: 44px;
      border-radius: 16px;
      --mdc-icon-size: 22px;
    }

    .submenu-tile .submenu-label {
      max-width: 100%;
    }

    .submenu-glyph {
      flex-shrink: 0;
      width: 28px;
      height: 28px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      --mdc-icon-size: 17px;
    }

    .submenu-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* ---- editor frame ---- */

    .edit-frame {
      pointer-events: auto;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border: 1px dashed rgba(127, 127, 127, 0.5);
      border-radius: 16px;
    }

    /* In the editor a docked bar is drawn in the flow, inside a frame whose
       width the dashboard column decides — not the screen it normally spans.
       Eight entries are wider than that column, and with nothing said here the
       bar simply ran out past the dashed frame and off the card. It scrolls
       inside the frame instead, the same way it already does on screen when
       its entries outgrow the width. */
    .edit-frame .bar {
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .edit-frame .bar::-webkit-scrollbar {
      display: none;
    }

    .edit-label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      font-weight: 600;
      color: var(--nav-ink, var(--primary-text-color));
      opacity: 0.75;
      --mdc-icon-size: 16px;
    }

    .edit-meta {
      font-weight: 400;
      opacity: 0.8;
    }

    .edit-warn {
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      line-height: 1.4;
      color: var(--error-color, #e57368);
      opacity: 0.9;
    }

    .empty {
      pointer-events: auto;
      padding: 12px;
      font-size: calc(13px * var(--m3-font-scale, 1));
      opacity: max(0.6, var(--m3-quiet-min, 0));
      color: var(--primary-text-color);
    }

    .no-animations,
    .no-animations .item {
      transition: none;
    }

    /* One shape that travels between entries instead of two that fade. It is
       placed from measurements rather than laid out, so it sits outside the
       flow and under the entries — the icon and the label have to stay on top
       of it. */
    /* swipe_navigation: the browser keeps vertical panning, the sideways
       drag is the card's. */
    .bar.swipeable {
      touch-action: pan-y;
    }

    /* Pulled up, the bar opens its drawer: the page must not take the finger. */
    :host([variant="sheet"]) .sheet .bar {
      touch-action: pan-x;
    }

    :host([variant="sheet"]) .sheet .bar.swipeable {
      touch-action: none;
    }

    /* bar_scroll: false — still scrolled by the card to keep the active entry
       in view, never by the finger. */
    .bar.scroll-locked {
      overflow-x: hidden;
    }

    /* Mid-swipe every entry is drawn as an inactive one with the pill cut out
       of it, and its pill-ink copy on top is cut to the pill (see _swipeInk). The entry's opacity moves to
       its contents, or the copy would be faded with it. */
    .bar.swipe-inked .item:not(.disabled) {
      opacity: 1;
    }

    /* A spring or stretch on its way: the same move of the dimming onto the
       parts, each part's strength set from where the pill is (_inkWhileMoving). */
    .bar[data-ink-moving] .item:not(.disabled) {
      opacity: 1;
      transition: none;
    }
    .bar[data-ink-ending] .item {
      transition: none;
    }
    .bar[data-ink-moving] .item:not(.disabled) > .glyph,
    .bar[data-ink-moving] .item:not(.disabled) > .label {
      opacity: var(--move-opacity, ${NAV_ITEM_INACTIVE_OPACITY});
    }

    /* The dimming moves between an entry and its parts at once, both ways:
       faded, it flashes every inactive label. */
    .bar.swipe-inked .item,
    .bar.swipe-ending .item {
      transition: none;
    }

    .bar.swipe-inked .item:not(.disabled) > :not(.swipe-ink) {
      opacity: ${NAV_ITEM_INACTIVE_OPACITY};
      clip-path: var(--swipe-hole, none);
    }

    .swipe-ink {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: inherit;
      align-items: inherit;
      justify-content: inherit;
      gap: inherit;
      padding: inherit;
      pointer-events: none;
      z-index: 1;
      clip-path: var(--swipe-clip, inset(100%));
    }

    .bar .item .swipe-ink .glyph {
      background: none !important;
    }

    /* The copy is drawn as the active entry, which may be wider than the
       entry it sits in: it must not be squeezed to fit. Its pieces are then
       moved to where the active entry will have them (_placeSwipeCopies). */
    .swipe-ink > * {
      flex-shrink: 0;
      white-space: nowrap;
    }

    .swipe-ink > .label {
      max-width: none;
      overflow: visible;
    }

    .swipe-ink > .glyph {
      transition: opacity ${unsafeCSS(SWIPE_ICON_FADE_MS)}ms linear;
    }

    .bar.swipe-inked .item > .swipe-unseen {
      visibility: hidden;
    }

    .marker {
      position: absolute;
      left: 0;
      top: 0;
      opacity: 0;
      pointer-events: none;
      z-index: 0;
      transition:
        transform ${unsafeCSS(NAV_MARKER_SLIDE_MS)}ms ${EASING},
        width ${unsafeCSS(NAV_MARKER_SLIDE_MS)}ms ${EASING},
        height ${unsafeCSS(NAV_MARKER_SLIDE_MS)}ms ${EASING},
        opacity 120ms linear;
    }

    /* marker_motion: spring — past the entry and back. */
    .marker.spring {
      transition:
        ${unsafeCSS(springTransition(["transform", "width", "height"], "fast-spatial"))},
        opacity 120ms linear;
    }

    /* Arriving on a page is not travelling to it: the marker is simply where it
       belongs, without sliding in from wherever the last bar left it. */
    .marker.settling {
      transition: none;
    }

    .bar .item {
      z-index: 1;
    }

    /* The first paint after coming back on screen. Only the marker is frozen —
       whatever the card is animating on its own account is none of this. */
    .settling .item,
    .settling .glyph {
      transition: none;
    }

    /* ---- labels beside the icon -------------------------------------------
       Last in the sheet on purpose. These have to outrank the per-variant
       rules above, which size the glyph into an indicator box and give the
       entries an equal share of the bar — both right for a stacked entry and
       both wrong for one laid out sideways. */

    /* Sideways, the glyph is the icon and nothing more: the wide indicator box
       the stacked variants give it was the asymmetry, a 56px box holding a
       22px icon with the label pushed off to one side of it. */
    :host([labels="right"]) .item .glyph,
    :host([labels="left"]) .item .glyph {
      width: auto;
      height: auto;
      border-radius: 0;
    }

    /* An entry with an icon is padded tight on the icon side and normally on
       the text side, so the two ends of the pill look even. Without an icon
       both ends are the same. */
    :host([labels="right"][variant]) .bar .item,
    :host([labels="left"][variant]) .bar .item {
      padding: 0 calc(${NAV_SIDE_PADDING}px * var(--nav-scale, 1));
      gap: calc(8px * var(--nav-scale, 1));
    }

    /* Equal at both ends. Hugging the icon side looked deliberate written down
       and lopsided on screen: the text ended up 36px from one end of the pill
       and 16px from the other, and at 6px the icon still sat inside the curve
       of a capsule rounded by half its own height. */
    :host([labels="right"][variant]) .bar .item:not(.labels-only),
    :host([labels="left"][variant]) .bar .item:not(.labels-only) {
      padding: 0 calc(
        ${NAV_ICON_SIDE_PADDING}px * var(--nav-scale, 1) * var(--nav-pill, 1)
      );
    }

    /* Beside a round button the bar is told to take the rest of the row, which
       is right until the bar is meant to hug its entries — then growing is
       exactly what it must not do. */
    :host([variant="floating"]) .bar-row .bar.fit,
    :host([variant="sheet"]) .bar-row .bar.fit {
      flex: 0 1 auto;
    }

    /* A docked bar is the full width of what it docks to, whatever the width
       cap says. The cap decides how far the entries spread inside it, not how
       wide the panel is: a header shrunk to its entries leaves its glass
       hanging in the middle of the screen with a visible edge at each end,
       which is the seam and not a bar. */
    :host([variant="header"]) .bar.capped,
    :host([variant="footer"]) .bar.capped,
    :host([variant="header"]) .bar.fit,
    :host([variant="footer"]) .bar.fit {
      max-width: none;
      width: 100%;
      justify-content: safe center;
    }

    /* A label beside the icon is the entry's name, not a caption under a
       picture, and takes the larger of the two Material label sizes. */
    :host([labels="right"]) .label,
    :host([labels="left"]) .label {
      font-size: var(
        --nav-label,
        calc(${NAV_ITEM_LABEL_SIZE_BESIDE}px * var(--nav-scale, 1) * var(--m3-font-scale, 1))
      );
    }

    /* An entry that is nothing but an icon keeps the marker's proportions and
       only rounds its ends fully, so it is the same capsule the entries with
       labels wear. It was briefly a circle, which is a different shape and a
       heavier one — the marker should read as the same family across variants,
       whether or not the entry has words under it. */
    :host([variant]) .item.icons-only .glyph {
      border-radius: 999px;
    }

    /* A pill around icon and text is a capsule: its ends are half its own
       height round. The shared radius is tuned for an entry the width of an
       icon, where it reads as a rounded square — at this width the same number
       leaves the ends visibly clipped instead of round. */
    :host([labels="right"][variant]) .bar .item,
    :host([labels="left"][variant]) .bar .item {
      border-radius: 999px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-nav-card": M3NavCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-nav-card",
  name: "M3 Nav Card",
  description:
    "Dashboard navigation as a header, footer, segmented pill or floating bar, with badges, templates and separate desktop and phone layouts.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
