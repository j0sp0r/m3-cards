import { TINT } from "./shared/tokens";
import { spring } from "./shared/motion";
import { LitElement, html, css, svg, unsafeCSS, nothing, type PropertyValues } from "lit";
import { CardFold } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { stateFill, stateFillInk, stateRadius } from "./shared/state-shape";
import { customElement, property, state, query } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import { sliderPointer, capturePointer, SLIDER_TOUCH_ACTION } from "./shared/slider-intent";
import type {
  HomeAssistant,
  M3MediaCardConfig,
  HaActionConfig,
  MediaCompactButton,
  SliderStyle,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_MEDIA_RADIUS,
  DEFAULT_MEDIA_ACCENT,
  MEDIA_ARTWORK_SIZE,
  MEDIA_ARTWORK_RADIUS,
  MEDIA_PLAY_BTN_SIZE,
  MEDIA_PLAY_BTN_RADIUS_PLAYING,
  MEDIA_PLAY_BTN_RADIUS_PAUSED,
  MEDIA_PLAY_ICON_SIZE,
  MEDIA_TRANSPORT_BTN_SIZE,
  MEDIA_TRANSPORT_BTN_RADIUS,
  MEDIA_TRANSPORT_ICON_SIZE,
  MEDIA_PILL_BTN_SIZE,
  MEDIA_PILL_BTN_RADIUS,
  MEDIA_PILL_ICON_SIZE,
  MEDIA_ICON_MORPH_MS,
  MEDIA_PROGRESS_HEIGHT,
  MEDIA_PROGRESS_STROKE,
  MEDIA_PROGRESS_AMPLITUDE,
  MEDIA_PROGRESS_WAVELENGTH,
  MEDIA_PROGRESS_DOT_RADIUS,
  MEDIA_PROGRESS_AMPLITUDE_LERP,
  MEDIA_PROGRESS_PHASE_SPEED,
  MEDIA_INDETERMINATE_FRACTION,
  MEDIA_INDETERMINATE_CYCLE_MS,
  MEDIA_SEEK_THROTTLE_MS,
  MEDIA_PRESS_RADIUS,
  MEDIA_PROGRESS_GAP,
  MEDIA_PROGRESS_HANDLE_RADIUS,
  MEDIA_VOLUME_WAVE_HEIGHT,
  MEDIA_VOLUME_AMPLITUDE,
  MEDIA_VOLUME_WAVELENGTH,
  MEDIA_VOLUME_GAP,
  MEDIA_VOLUME_DOT_RADIUS,
  LIGHT_DRAG_SETTLE_MS,
  MEDIA_VOLUME_THROTTLE_MS,
  MEDIA_MUTE_BTN_HEIGHT,
  MEDIA_ARTWORK_COLOR_CACHE_SIZE,
  MEDIA_CHIP_HEIGHT,
  MEDIA_CHIP_RADIUS,
  MEDIA_ACCENT_MIN_CONTRAST,
  MEDIA_ARTWORK_SAMPLE_SIZE,
  MEDIA_ARTWORK_HUE_BUCKETS,
  MEDIA_ARTWORK_MIN_LIGHTNESS,
  MEDIA_ARTWORK_MAX_LIGHTNESS,
  MEDIA_ARTWORK_MIN_SATURATION,
  MEDIA_ACCENT_FADE_MS,
  MEDIA_BROWSE_TOGGLE_HEIGHT,
  MEDIA_COMPACT_ARTWORK_SIZE,
  MEDIA_COMPACT_ARTWORK_RADIUS,
  MEDIA_COMPACT_PLAY_SIZE,
  MEDIA_COMPACT_PLAY_RADIUS_PLAYING,
  MEDIA_COMPACT_BAR_HEIGHT,
  MEDIA_COMPACT_VOLUME_HEIGHT,
  MEDIA_COMPACT_VOLUME_WIDE_HEIGHT,
  MEDIA_VOLUME_WIDE_HEIGHT,
  MEDIA_COMPACT_MUTE_RADIUS_ACTIVE,
  DEFAULT_MEDIA_COMPACT_BUTTONS,
  DEFAULT_MEDIA_MINI_BUTTONS,
  MEDIA_BROWSE_TOGGLE_RADIUS,
  MEDIA_BROWSE_TAB_HEIGHT,
  MEDIA_BROWSE_TAB_RADIUS,
  MEDIA_BROWSE_TAB_RADIUS_ACTIVE,
  MEDIA_BROWSE_ROW_HEIGHT,
  MEDIA_BROWSE_ROW_RADIUS,
  MEDIA_BROWSE_ROW_ICON_SIZE,
  MEDIA_BROWSE_ROW_ICON_RADIUS,
  MEDIA_BROWSE_SKELETON_ROWS,
  MEDIA_BROWSE_MAX_ROWS,
  DEFAULT_MEDIA_BROWSE_HEIGHT,
  resolveCornerRadius,
  NEW_CARD_ACCENT,
  NAV_DRAG_THRESHOLD_PX,
  NAV_HOLD_MS,
  NAV_MINI_TITLE_HOLD_MS,
  NAV_MINI_TITLE_END_HOLD_MS,
  NAV_MINI_TITLE_SPEED,
  MEDIA_PLAY_PENDING_MS,
  DETAIL_SHEET_SCROLL_FADE,
} from "./const";
import { DragThrottle } from "./shared/drag-throttle";
import { resolveThemeColor, buildCssVars, resolveCommonColors, tintOn, foregroundOn, foregroundVars, inkOn } from "./shared/color-config";
import { glassCardStyles, glassCardClass, renderMissingEntity } from "./shared/glass-card";
import { shouldAnimate, STANDARD_EASING } from "./shared/animation";
import { activateOnKey } from "./shared/a11y";
import { FrameClock, buildWavePath, lerpStep } from "./shared/wave";
import { SWIPE_PLUGIN_SKIP, stopSwipe } from "./shared/swipe";
import {
  expressiveSliderClass,
  expressiveSliderColors,
  expressiveSliderStyles,
  isExpressiveSlider,
  renderExpressiveTrack,
} from "./shared/expressive-slider";
import { localize, type TranslationKey } from "./localize";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { cssUrl, mediaPicture, safeImageUrl } from "./shared/css-safe";
import { navigateTo, runHaAction } from "./shared/actions";
import "./shared/media-sheet";
import type { M3MediaSheet } from "./shared/media-sheet";
import { openEntityDetail } from "./shared/entity-detail";
import { openDropdownMenu } from "./shared/dropdown-menu";
import { normaliseOutputPlayers, outputCall, outputItems, resolveOutputMode } from "./shared/media-output";
import { tvApp } from "./shared/nav-media-bar";
import { isMusicSource, spotifyLink } from "./shared/media-links";
import { pressPulse } from "./shared/press-pulse";
import { syncTextSlide } from "./shared/text-slide";
import { activePlayer, isActive, otherPlaying, playerList, playerRows, releasePick, volumeActionsFor } from "./shared/media-players";
import "./shared/media-player-menu";
import type { M3MediaPlayerMenu, PlayerLabel } from "./shared/media-player-menu";
import "./shared/cassette/cassette";
import { localYear } from "./shared/cassette/year-source";
import { compactDeviceLabel, isCompactPlayingLayout, resolveCompactExtras } from "./shared/media-compact";
import { pickEntity } from "./shared/stub-entity";

console.info(
  `%c M3-MEDIA-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #a58fe8; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #a58fe8; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const EASING = unsafeCSS(STANDARD_EASING);

const FEATURE = {
  PAUSE: 1,
  SEEK: 2,
  VOLUME_SET: 4,
  VOLUME_MUTE: 8,
  PREVIOUS_TRACK: 16,
  NEXT_TRACK: 32,
  TURN_ON: 128,
  TURN_OFF: 256,
  VOLUME_STEP: 1024,
  SELECT_SOURCE: 2048,
  STOP: 4096,
  BROWSE_MEDIA: 131072,
  PLAY: 16384,
  SHUFFLE_SET: 32768,
  REPEAT_SET: 262144,
} as const;

const AUDIO_FILE_RE = /\.(mp3|flac|m4a|aac|wav|ogg|opus|wma|alac|aiff?)$/i;
// Library-root folders that are never an artist/album name.
const GENERIC_FOLDERS = new Set([
  "media",
  "local",
  "music",
  "musik",
  "media_source",
  "audio",
  "songs",
  "downloads",
]);

function decodeSegment(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// Leading track numbers ("02 - ", "3. ", "07 – ") are a file-naming artifact,
// not part of the title. Bounded to one or two digits on purpose: a title that
// genuinely opens with a number ("365 Dreams - My Way", "1979") must survive.
const TRACK_NUMBER_RE = /^\d{1,2}\s*[-–.)]\s*/;

function stripTrackNumber(title: string): string {
  const out = title.replace(TRACK_NUMBER_RE, "").trim();
  return out || title;
}

// A path-derived title often repeats the folder it came from
// ("2 Chainz/…/2 Chainz - Birthday Song.mp3"). Real metadata never does this,
// so the trim is applied only to the content-id fallback.
function dropLeadingArtist(title: string, artist?: string): string {
  if (!artist) return title;
  const lead = artist.toLowerCase() + " - ";
  if (title.toLowerCase().startsWith(lead)) {
    return title.slice(lead.length).trim() || title;
  }
  return title;
}

interface MediaInfo {
  title?: string;
  artist?: string;
  album?: string;
}

// Some players (e.g. a Chromecast running the Default Media Receiver on a local
// file) report no media_title/artist at all — only a media_content_id file URL.
// A tidy library is laid out as .../<Artist>/<Album>/<track>.<ext>, so derive
// what we can from the path: the filename (track number stripped) as the title,
// and the two parent folders as album and artist. Best-effort fallback only —
// real metadata always wins upstream. Not every id is a string: Plex reports a
// number, which holds no path to read.
function mediaInfoFromContentId(contentId: unknown): MediaInfo {
  if (typeof contentId !== "string" || !contentId) return {};

  const path = contentId.split("?")[0];
  if (!AUDIO_FILE_RE.test(path)) return {};
  const parts = path.split("/").map(decodeSegment).filter(Boolean);
  const file = parts.pop();
  if (!file) return {};
  const bareName = file.replace(/\.[^.]+$/, "").trim();
  // Strip a leading track number like "02 - ", "02. ", "3) ".
  const title = bareName.replace(/^\d{1,3}\s*[-.)]\s*/, "").trim() || bareName;
  const folder = (name?: string): string | undefined =>
    name && !GENERIC_FOLDERS.has(name.toLowerCase()) ? name : undefined;
  const album = folder(parts.pop());
  const artist = folder(parts.pop());
  return { title: dropLeadingArtist(title, artist) || undefined, artist, album };
}

interface BrowseItem {
  title: string;
  media_class?: string;
  media_content_id: string;
  media_content_type: string;
  can_play?: boolean;
  can_expand?: boolean;
  thumbnail?: string | null;
  children?: BrowseItem[];
  children_media_class?: string;
  /** The player whose library this came from, when not the card's own (Spotify). */
  player?: string;
}

interface BrowseCrumb {
  title: string;
  id?: string;
  type?: string;
  player?: string;
}

// media_class values come from HA's MediaClass enum. A live library here
// returns only "directory", "music" and "app", but the map covers the whole
// enum so other integrations (Plex, Jellyfin, podcasts, TV) read correctly too.
const MEDIA_CLASS_ICONS: Record<string, string> = {
  album: "mdi:album",
  app: "mdi:application",
  artist: "mdi:account-music",
  channel: "mdi:television-classic",
  composer: "mdi:music-clef-treble",
  contributing_artist: "mdi:account-music",
  directory: "mdi:folder",
  episode: "mdi:play-box",
  game: "mdi:gamepad-variant",
  genre: "mdi:tag",
  image: "mdi:image",
  movie: "mdi:movie",
  music: "mdi:music-note",
  playlist: "mdi:playlist-music",
  podcast: "mdi:podcast",
  season: "mdi:playlist-play",
  track: "mdi:music-note",
  tv_show: "mdi:television-classic",
  url: "mdi:link-variant",
  video: "mdi:video",
};

/**
 * Whether a television's library has anything in it, by entity. Android TV
 * Remote offers browsing, but its root is the app list from the
 * integration's options, empty unless someone filled it in.
 */
const EMPTY_LIBRARY = new Map<string, boolean>();

function browseIcon(item: BrowseItem): string {
  const byClass = item.media_class && MEDIA_CLASS_ICONS[item.media_class];
  if (byClass) return byClass;
  return item.can_expand ? "mdi:folder" : "mdi:play-circle-outline";
}

const OFF_STATES = new Set(["off", "unavailable", "unknown"]);
const IDLE_STATES = new Set(["idle", "standby"]);

// Small module-level LRU cache so the (fairly expensive) canvas color
// extraction only runs once per distinct artwork URL, shared across every
// m3-media-card instance and re-renders of the same card.
const artworkColorCache = new Map<string, string>();

function clampLuminanceRgb(r: number, g: number, b: number): [number, number, number] {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luma > 200) {
    const t = (luma - 200) / 55;
    return [r * (1 - t * 0.5), g * (1 - t * 0.5), b * (1 - t * 0.5)];
  }
  return [r, g, b];
}

// WCAG relative luminance of an 8-bit sRGB triple.
function relativeLuminance(r: number, g: number, b: number): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// The built-in palette is all light pastels, so a fixed dark ink (#1c1c1c) is
// always legible on a filled accent. An artwork-derived accent carries no such
// guarantee — a dark album cover yielded #4c3d56, a 1.71:1 ratio against that
// ink, i.e. an all-but-invisible play glyph. Lighten toward white until the
// filled button clears the AA bar for large graphics. Hue is preserved because
// every channel moves toward white by the same fraction.
function ensureInkContrast(r: number, g: number, b: number): [number, number, number] {
  const inkLum = relativeLuminance(0x1c, 0x1c, 0x1c);
  let lo = 0;
  let hi = 1;
  if (contrastRatio(relativeLuminance(r, g, b), inkLum) >= MEDIA_ACCENT_MIN_CONTRAST) {
    return [r, g, b];
  }
  // White always passes, so a bisection on "fraction blended toward white"
  // converges on the least-changed color that still clears the bar.
  for (let i = 0; i < 12; i++) {
    const t = (lo + hi) / 2;
    const [tr, tg, tb] = [r, g, b].map((c) => c + (255 - c) * t) as [number, number, number];
    if (contrastRatio(relativeLuminance(tr, tg, tb), inkLum) >= MEDIA_ACCENT_MIN_CONTRAST) hi = t;
    else lo = t;
  }
  return [r, g, b].map((c) => c + (255 - c) * hi) as [number, number, number];
}

// Hue/saturation/lightness of an 8-bit sRGB triple. Only the three values the
// dominant-colour vote needs, so no full HSL round-trip.
function hsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h = h * 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

// Picks the artwork's dominant *saturated* colour rather than averaging every
// pixel. An average is the sum of a cover's backdrop and its subject, which on
// most covers is a desaturated brown-grey — "Inner Light" averaged to #4c3d56,
// a muddy near-black that failed contrast outright. Instead: bucket the pixels
// by hue, weight each vote by its saturation so a small vivid area outvotes a
// large flat one, then average the winning bucket's actual pixels. A genuinely
// greyscale cover has no saturated pixels at all and falls back to the mean.
function dominantColor(data: Uint8ClampedArray): [number, number, number] | undefined {
  const buckets = new Array(MEDIA_ARTWORK_HUE_BUCKETS).fill(0);
  const sums = Array.from({ length: MEDIA_ARTWORK_HUE_BUCKETS }, () => [0, 0, 0, 0]);
  let meanR = 0;
  let meanG = 0;
  let meanB = 0;
  let meanCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    meanR += r;
    meanG += g;
    meanB += b;
    meanCount++;

    const { h, s, l } = hsl(r, g, b);
    if (l < MEDIA_ARTWORK_MIN_LIGHTNESS || l > MEDIA_ARTWORK_MAX_LIGHTNESS) continue;
    if (s < MEDIA_ARTWORK_MIN_SATURATION) continue;
    const idx = Math.min(
      MEDIA_ARTWORK_HUE_BUCKETS - 1,
      Math.floor((h / 360) * MEDIA_ARTWORK_HUE_BUCKETS),
    );
    // Saturation-weighted so vividness counts, not just area.
    buckets[idx] += s;
    sums[idx][0] += r * s;
    sums[idx][1] += g * s;
    sums[idx][2] += b * s;
    sums[idx][3] += s;
  }

  if (meanCount === 0) return undefined;

  let best = -1;
  let bestWeight = 0;
  for (let i = 0; i < buckets.length; i++) {
    if (buckets[i] > bestWeight) {
      bestWeight = buckets[i];
      best = i;
    }
  }
  if (best < 0 || sums[best][3] === 0) {
    return [meanR / meanCount, meanG / meanCount, meanB / meanCount];
  }
  const w = sums[best][3];
  return [sums[best][0] / w, sums[best][1] / w, sums[best][2] / w];
}

async function extractArtworkColor(url: string): Promise<string | undefined> {
  const cached = artworkColorCache.get(url);
  if (cached) return cached;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const loaded = new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image load failed"));
    });
    img.src = url;
    await loaded;
    const size = MEDIA_ARTWORK_SAMPLE_SIZE;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, size, size);
    const dom = dominantColor(ctx.getImageData(0, 0, size, size).data);
    if (!dom) return undefined;
    const [lr, lg, lb] = clampLuminanceRgb(dom[0], dom[1], dom[2]);
    const [cr, cg, cb] = ensureInkContrast(lr, lg, lb);
    const hex = `#${[cr, cg, cb].map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("")}`;
    if (artworkColorCache.size >= MEDIA_ARTWORK_COLOR_CACHE_SIZE) {
      const firstKey = artworkColorCache.keys().next().value;
      if (firstKey) artworkColorCache.delete(firstKey);
    }
    artworkColorCache.set(url, hex);
    return hex;
  } catch {
    // Cross-origin/proxy failures fall back to the configured/default accent.
    return undefined;
  }
}

@customElement("m3-media-card")
export class M3MediaCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3MediaCardConfig;
  private readonly _frameClock = new FrameClock();
  @state() private _displayPosition = 0;
  @state() private _artworkColor?: string;
  @state() private _dragging = false;
  @state() private _dragVolume?: number;
  /** The last whole percent a drag handed on, so the same one is not sent again. */
  private _sentVolume?: number;
  // Real pixel width of the volume slider. The wave is drawn into a viewBox of
  // this exact width so the end-dot renders as a circle (a fixed viewBox with
  // preserveAspectRatio="none" would stretch it into an ellipse).
  @state() private _volumeWidth = 220;
  // Seeking (scrubbing) through the track.
  @state() private _seeking = false;
  @state() private _seekPosition?: number;
  @state() private _progressWidth = 260;
  // Browser section. `_browseCrumbs` is the navigation stack: index 0 is the
  // player's own root, each further entry a level the user drilled into.
  @state() private _browseOpen = false;
  @state() private _browseTab: "queue" | "library" = "library";
  @state() private _browseCrumbs: BrowseCrumb[] = [];
  @state() private _browseItems: BrowseItem[] = [];
  @state() private _browseLoading = false;
  @state() private _browseError = false;
  @state() private _queueItems?: BrowseItem[];
  // undefined = not probed yet, false = this player has no queue (tab hidden).
  @state() private _queueAvailable?: boolean;
  // Phase of the flowing volume wave. Deliberately NOT @state: the animation
  // advances it every frame and repaints just the one SVG path directly (see
  // _syncWaveAnimation), so it must not trigger a full card re-render.
  private _wavePhase = 0;
  // Progress wave: phase advances every frame, amplitude eases toward its
  // target (0 when paused). Neither is @state — the animation repaints the one
  // path directly, so a 60fps re-render of the whole card never happens.
  // Sub-second position, for the wave only. Deliberately NOT @state: it
  // changes every frame, and a reactive field here re-renders the card on
  // every animation frame — which is exactly the render loop this replaces.
  private _precisePosition = 0;
  /** The state a play/pause tap is waiting for; see _pressPlay. */
  private _playPending?: { playing: boolean; from: string; until: number };
  private _playPendingTimer?: number;
  private _progressPhase = 0;
  private _progressAmplitude = 0;
  private _progressRafId?: number;
  private _visible = true;
  private readonly _volumeClock = new FrameClock();
  /** Whether the volume wave should flow once the card is on screen. */
  private _waveWanted = false;
  private _visibilityObserver?: IntersectionObserver;
  private _seekThrottleTimer?: number;
  private _lastSeekTs = 0;
  private readonly _pressTimers = new Map<HTMLElement, number>();

  @query(".volume-slider") private _volumeSliderEl?: HTMLDivElement;
  @query(".progress-slider") private _progressSliderEl?: HTMLDivElement;

  private _lastArtworkUrl?: string;
  private readonly _volumeThrottle = new DragThrottle<number>((v) => this._setVolumeNow(v), MEDIA_VOLUME_THROTTLE_MS);
  private _volumeSettleTimer?: number;
  private _volumeResizeObserver?: ResizeObserver;
  private _volumeObserved?: HTMLElement;
  private _progressResizeObserver?: ResizeObserver;
  private _progressObserved?: HTMLElement;
  private _waveRafId?: number;

  private get _volumeHeight(): number {
    if (this._config?.volume_only) return MEDIA_VOLUME_WAVE_HEIGHT;
    const layout = this._fold.folded ? "mini" : (this._config?.playing_layout ?? "full");
    return isCompactPlayingLayout(layout) ? MEDIA_COMPACT_VOLUME_HEIGHT : MEDIA_VOLUME_WAVE_HEIGHT;
  }

  private get _volumeStyle(): SliderStyle {
    return this._config?.volume_style ?? "wavy";
  }

  private get _duration(): number {
    return (this._entity?.attributes.media_duration as number | undefined) ?? 0;
  }

  private get _reducedMotion(): boolean {
    return (
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    );
  }

  // Drives the flowing volume wave by repainting ONLY the one SVG path each
  // frame — never this.requestUpdate(), so the rest of the card (and the wider
  // dashboard) isn't re-rendered 60×/s, which would jank other interactions.
  // requestAnimationFrame pauses itself while the tab is hidden; a card
  // scrolled away is stopped by _observeVisibility.
  private _syncWaveAnimation(animate: boolean): void {
    this._waveWanted = animate;
    if (animate && this._visible && this._volumeStyle === "wavy") {
      if (this._waveRafId !== undefined) return;
      const step = () => {
        this._waveRafId = requestAnimationFrame(step);
        this._wavePhase -= 0.08 * this._volumeClock.frames();
        const path = this.renderRoot?.querySelector(".volume-active");
        const width = this._volumeActiveWidth();
        if (path && width > 1) {
          path.setAttribute(
            "d",
            buildWavePath(
              0,
              width,
              MEDIA_VOLUME_AMPLITUDE,
              MEDIA_VOLUME_WAVELENGTH,
              this._wavePhase,
              this._volumeHeight / 2,
            ),
          );
        }
      };
      this._waveRafId = requestAnimationFrame(step);
    } else if (this._waveRafId !== undefined) {
      cancelAnimationFrame(this._waveRafId);
      this._waveRafId = undefined;
    }
  }

  // Active (filled) width of the volume wave from current state — shared by the
  // render and the animation frame so they stay in sync.
  private _volumeActiveWidth(): number {
    const attrs = this._entity?.attributes ?? {};
    const muted = !!attrs.is_volume_muted;
    const entityVol = (attrs.volume_level as number | undefined) ?? 0;
    const vol = this._dragging ? (this._dragVolume ?? entityVol) : entityVol;
    const effVol = muted ? 0 : vol;
    const available = Math.max(
      0,
      this._volumeWidth - MEDIA_VOLUME_GAP - MEDIA_VOLUME_DOT_RADIUS * 2,
    );
    return available * effVol;
  }

  public static getStubConfig(hass: HomeAssistant): M3MediaCardConfig {
    return {
      type: "custom:m3-media-card",
      entity: pickEntity(hass, {
        domains: ["media_player"],
        prefer: [(st) => st.state === "playing", (st) => st.state === "paused", (st) => st.state !== "off"],
      }),
      glass_background: true,
      accent_color: NEW_CARD_ACCENT,
    };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, this._playerIds);
  }

  /** collapsible: while playing, the mini row when folded. */
  private _fold = new CardFold(this, "m3-media-folded");

  public setConfig(config: M3MediaCardConfig): void {
    if (!config.entity) {
      return this.askFor("entity");
    }
    this._config = {
      glass_background: true,
      animation: "auto",
      use_artwork_color: true,
      show_source_select: false,
      show_shuffle_repeat: false,
      ...config,
    };
    this._fold.configure(config, config.entity);
  }

  // ---- players (#125): one card, several players ------------------------------

  /** Picked by hand in the menu; let go when it stops while another plays. */
  @state() private _picked?: string;
  /** The hand pick has played since it was picked: only then does its stopping hand back. */
  private _pickedPlayed = false;
  /** The player the card shows: the card's own entity unless `players` lists more. */
  private _shown?: string;
  @query("m3-media-player-menu") private _menuEl?: M3MediaPlayerMenu;

  /** The card's own entity, then `players`. */
  private get _playerIds(): string[] {
    return this._config ? playerList(this._config.entity, this._config.players) : [];
  }

  private get _hasPlayers(): boolean {
    return this._playerIds.length > 1;
  }

  /** The entity everything in the card acts on. */
  private get _eid(): string {
    return this._shown ?? this._config?.entity ?? "";
  }

  /** `name` and `icon` of the card's own entity and of each `players` entry that sets them. */
  private get _playerLabels(): Record<string, PlayerLabel> {
    const cfg = this._config;
    if (!cfg) return {};
    const labels: Record<string, PlayerLabel> = {};
    for (const p of cfg.players ?? []) {
      if (typeof p === "object" && p?.entity) labels[p.entity] = { name: p.name, icon: p.icon };
    }
    labels[cfg.entity] = { name: cfg.name, icon: cfg.icon };
    return labels;
  }

  private get _playerIcon(): string {
    return this._playerLabels[this._eid]?.icon || "mdi:speaker";
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this._config || !this.hass) return;
    const states = this.hass.states;
    if (!this._hasPlayers) {
      this._picked = undefined;
      this._shown = undefined;
      return;
    }
    const rows = playerRows(this._playerIds, states);
    if (this._picked && isActive(this._picked, states)) this._pickedPlayed = true;
    if (releasePick(this._picked, this._pickedPlayed, rows, states)) this._picked = undefined;
    const next = activePlayer(rows, states, this._picked, this._eid);
    if (next && next !== this._eid) this._switchTo(next);
  }

  /** Another player in the card: what belonged to the last one goes. */
  private _switchTo(id: string): void {
    this._shown = id;
    this._browseOpen = false;
    this._browseCrumbs = [];
    this._browseItems = [];
    this._queueItems = undefined;
    this._queueAvailable = undefined;
    this._artworkColor = undefined;
    this._lastArtworkUrl = undefined;
    this._dragging = false;
    this._dragVolume = undefined;
    this._seeking = false;
    this._seekPosition = undefined;
  }

  private _onPlayerPicked = (e: CustomEvent<{ id: string }>): void => {
    this._picked = e.detail.id;
    this._pickedPlayed = false;
  };

  /** The "+N" beside the player's name: the way into the menu that needs no hold. */
  private _renderMorePlayers() {
    if (!this._hasPlayers || !this.hass) return nothing;
    const rows = playerRows(this._playerIds, this.hass.states);
    const shownRow = rows.find((r) => r.id === this._eid);
    const more = rows.length - 1;
    if (more < 1 && !shownRow?.members.length) return nothing;
    // Another player plays meanwhile (#158): a note in the pill says so.
    const busy = otherPlaying(rows, this.hass.states, this._eid);
    return html`<button
      class="more-players ${busy ? "busy" : ""}"
      aria-label=${busy ? `${this._t("media_players_switch")} · ${this._t("media_players_other_playing")}` : this._t("media_players_switch")}
      title=${busy ? this._t("media_players_other_playing") : nothing}
      aria-haspopup="menu"
      @click=${(e: MouseEvent) => {
        e.stopPropagation();
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        this._menuEl?.openAt(e.clientX || r.left, e.clientY || r.bottom);
      }}
      @keydown=${(e: KeyboardEvent) => e.stopPropagation()}
    >
      ${busy ? html`<ha-icon icon="mdi:music-note"></ha-icon>` : nothing}+${Math.max(more, 0) || shownRow?.members.length}
    </button>`;
  }

  // Hold anywhere on the card, away from its buttons and sliders, to open the menu.
  private _holdTimer?: number;
  private _holdStart?: { x: number; y: number };
  /** A hold opened the menu: the click its release produces is no tap on the card. */
  private _held = false;
  private _swallowClickUntil = 0;

  /** Buttons, links, sliders and drag zones keep their own gestures. */
  private _onControl(e: Event): boolean {
    return e.composedPath().some((n) => {
      if (n === this || !(n instanceof HTMLElement)) return false;
      const tag = n.tagName.toLowerCase();
      // Not role="button": whole rows and the artwork carry it only to open
      // the details, and the hold drops the click after it anyway.
      return (
        tag === "button" ||
        tag === "input" ||
        tag === "a" ||
        tag === "select" ||
        tag === "ha-slider" ||
        tag === "ha-icon-button" ||
        n.getAttribute("role") === "slider" ||
        n.classList.contains(SWIPE_PLUGIN_SKIP)
      );
    });
  }

  private _holdDown = (e: PointerEvent): void => {
    if (!this._hasPlayers || this._menuEl?.open || e.button > 0 || this._onControl(e)) return;
    this._holdStart = { x: e.clientX, y: e.clientY };
    clearTimeout(this._holdTimer);
    this._holdTimer = window.setTimeout(() => this._openFromHold(), NAV_HOLD_MS);
  };

  private _openFromHold(): void {
    this._holdTimer = undefined;
    if (!this._holdStart) return;
    this._held = true;
    // The release may land on the menu that just opened over the card (a
    // mouse has no implicit capture, a finger has): listen where it lands.
    window.addEventListener("pointerup", this._holdUp, { capture: true, once: true });
    window.addEventListener("pointercancel", this._holdUp, { capture: true, once: true });
    this._menuEl?.openAt(this._holdStart.x, this._holdStart.y);
  }

  private _holdMove = (e: PointerEvent): void => {
    if (this._holdTimer === undefined || !this._holdStart) return;
    if (Math.hypot(e.clientX - this._holdStart.x, e.clientY - this._holdStart.y) > NAV_DRAG_THRESHOLD_PX) this._cancelHold();
  };

  private _cancelHold = (): void => {
    clearTimeout(this._holdTimer);
    this._holdTimer = undefined;
  };

  /** Some phones send a click after a long press and some none: only one right after the release is dropped. */
  private _holdUp = (): void => {
    this._cancelHold();
    if (!this._held) return;
    this._held = false;
    window.removeEventListener("pointerup", this._holdUp, { capture: true });
    window.removeEventListener("pointercancel", this._holdUp, { capture: true });
    this._swallowClickUntil = Date.now() + 350;
    window.addEventListener("click", this._holdClick, { capture: true, once: true });
    // No click came (some phones send none): the next real one must go through.
    window.setTimeout(() => window.removeEventListener("click", this._holdClick, { capture: true }), 350);
  };

  /** Android fires contextmenu on a long press, sometimes ahead of the timer: open then. */
  private _holdContextMenu = (e: Event): void => {
    if (!this._hasPlayers) return;
    if (this._holdTimer !== undefined) {
      e.preventDefault();
      this._cancelHold();
      this._openFromHold();
    } else if (this._held || this._menuEl?.open) {
      e.preventDefault();
    }
  };

  /** Capture phase on the window: the release after a hold reaches nothing, card or menu. */
  private _holdClick = (e: Event): void => {
    if (Date.now() >= this._swallowClickUntil) return;
    this._swallowClickUntil = 0;
    e.stopPropagation();
    e.preventDefault();
  };

  public getCardSize(): number {
    return 3;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: "full", rows: "auto", min_rows: 2 };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-media-card-editor"));
    return document.createElement("m3-media-card-editor") as unknown as LovelaceCardEditor;
  }

  public connectedCallback(): void {
    super.connectedCallback();
    // Re-arm after a move in the DOM: disconnectedCallback tore the loop and
    // the observer down, and without this the card would sit still until some
    // unrelated state update happened to restart it.
    this._visible = true;
    this._syncPositionTimer();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearTimeout(this._playPendingTimer);
    this._volumeThrottle.clear();
    if (this._volumeSettleTimer !== undefined) clearTimeout(this._volumeSettleTimer);
    this._dragging = false;
    this._dragVolume = undefined;
    this._seeking = false;
    this._seekPosition = undefined;
    this._volumeResizeObserver?.disconnect();
    this._volumeResizeObserver = undefined;
    this._volumeObserved = undefined;
    this._progressResizeObserver?.disconnect();
    this._progressResizeObserver = undefined;
    this._progressObserved = undefined;
    this._syncWaveAnimation(false);
    this._stopProgressAnimation();
    this._visibilityObserver?.disconnect();
    this._visibilityObserver = undefined;
    if (this._seekThrottleTimer !== undefined) clearTimeout(this._seekThrottleTimer);
    this._seekThrottleTimer = undefined;
    for (const t of this._pressTimers.values()) window.clearTimeout(t);
    this._pressTimers.clear();
    this._cancelHold();
    window.removeEventListener("pointerup", this._holdUp, { capture: true });
    window.removeEventListener("pointercancel", this._holdUp, { capture: true });
    window.removeEventListener("click", this._holdClick, { capture: true });
  }

  // ---- hide_when_idle (#125) ---------------------------------------------------

  /** The queue of an idle player, looked up once per stop: true when something is left in it. */
  private _idleQueue?: boolean;
  private _idleQueueKey?: string;

  /** Playing, paused or buffering; idle only with a queue left, where the integration reports one. */
  private _hasSomethingToResume(): boolean {
    const st = this._config ? this.hass?.states[this._eid] : undefined;
    if (!st) return false;
    if (st.state === "playing" || st.state === "paused" || st.state === "buffering") return true;
    if (st.state !== "idle") return false;
    const key = `${st.entity_id}:${st.last_changed}`;
    if (this._idleQueueKey !== key) {
      this._idleQueueKey = key;
      this._idleQueue = undefined;
      void this._browseCall("", "queue")
        .then((res) => (res.children ?? []).some((c) => c.can_play))
        .catch(() => false)
        .then((left) => {
          if (this._idleQueueKey !== key) return;
          this._idleQueue = left;
          this._syncHidden();
        });
    }
    // Until the queue has answered, the card stays as it was: no flicker on a stop.
    return this._idleQueue ?? !this.hidden;
  }

  /** Home Assistant sets these on the card, or on its wrapper, while the dashboard is edited. */
  @property({ type: Boolean }) public editMode = false;
  @property({ type: Boolean }) public preview = false;

  private _editing(): boolean {
    if (this.editMode || this.preview) return true;
    const wrapper = this.parentElement as unknown as { editMode?: boolean; preview?: boolean } | null;
    return !!(wrapper?.editMode || wrapper?.preview);
  }

  /**
   * Home Assistant's card wrapper hides a card whose element is `hidden` and
   * listens for this event to look again, as it does for its own conditional
   * and entity-filter cards.
   */
  private _syncHidden(): void {
    // In edit mode and in the editor's preview the card stays, or there would
    // be nothing to click to edit it (#158).
    const hide = this._config?.hide_when_idle === true && !this._editing() && !this._hasSomethingToResume();
    if (this.hidden === hide) return;
    this.hidden = hide;
    this.dispatchEvent(new Event("card-visibility-changed", { bubbles: true, composed: true }));
  }

  protected updated(changed: PropertyValues): void {
    this._syncHidden();
    const art = Number(this._config?.artwork_size);
    if (Number.isFinite(art) && art > 0) this.style.setProperty("--mc-artwork-size", `${art}px`);
    else this.style.removeProperty("--mc-artwork-size");
    this._fold.sync(this._config ? this.hass?.states[this._eid]?.state === "playing" : false);
    super.updated(changed);
    this._slideTitles();
    this._syncPositionTimer();
    this._maybeExtractColor();
    this._observeVolumeWidth();
    this._observeProgressWidth();
    this._observeVisibility();
  }

  // requestAnimationFrame already pauses in a hidden tab, but a card scrolled
  // far off a long dashboard keeps animating. This stops that too.
  private _observeVisibility(): void {
    if (this._visibilityObserver || typeof IntersectionObserver === "undefined") return;
    // Deliberately re-syncs on every callback rather than only on a change.
    // An element observed before it is laid out reports "not intersecting"
    // once, which stops the loop; comparing against the previous value could
    // then swallow the restart and leave the wave frozen for the card's whole
    // life. The observer fires rarely, so the extra sync costs nothing.
    this._visibilityObserver = new IntersectionObserver((entries) => {
      this._visible = entries.some((e) => e.isIntersecting);
      this._syncPositionTimer();
      this._syncWaveAnimation(this._waveWanted);
    });
    this._visibilityObserver.observe(this);
  }

  // The volume slider mounts/unmounts with the VOLUME_SET feature, so the
  // observer is (re)attached whenever the element appears.
  private _observeVolumeWidth(): void {
    const el = this._volumeSliderEl;
    if (!el) {
      this._volumeResizeObserver?.disconnect();
      this._volumeResizeObserver = undefined;
      this._volumeObserved = undefined;
      return;
    }
    // The slider is a new element after a switch between the full and the
    // compact layout: follow the current element rather than the detached one.
    if (this._volumeResizeObserver && this._volumeObserved === el) return;
    this._volumeResizeObserver?.disconnect();
    this._volumeObserved = el;
    this._volumeResizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && Math.abs(width - this._volumeWidth) > 0.5) {
        this._volumeWidth = width;
      }
    });
    this._volumeResizeObserver.observe(el);
    const w = el.getBoundingClientRect().width;
    if (w) this._volumeWidth = w;
  }

  // The progress slider mounts/unmounts with media_duration, so the observer is
  // (re)attached whenever the element appears. Measured width keeps the handle
  // circular and the clientX→position math correct.
  private _observeProgressWidth(): void {
    const el = this._progressSliderEl;
    if (!el) {
      this._progressResizeObserver?.disconnect();
      this._progressResizeObserver = undefined;
      return;
    }
    // The slider is a new element after a switch between the full and the
    // compact layout: the observer follows it rather than the old one.
    if (this._progressResizeObserver && this._progressObserved === el) return;
    this._progressResizeObserver?.disconnect();
    this._progressObserved = el;
    this._progressResizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && Math.abs(width - this._progressWidth) > 0.5) {
        this._progressWidth = width;
      }
    });
    this._progressResizeObserver.observe(el);
    const w = el.getBoundingClientRect().width;
    if (w) this._progressWidth = w;
  }

  private _positionFromClientX(clientX: number): number {
    const el = this._progressSliderEl;
    const duration = this._duration;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const pct = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
    return Math.min(duration, Math.max(0, pct * duration));
  }

  private _handleSeekPointerDown = (e: PointerEvent): void => {
    if (!this._progressSliderEl || this._duration <= 0) return;
    e.preventDefault();
    capturePointer(this._progressSliderEl, e);
    this._seeking = true;
    this._seekSent = undefined;
    this._seekPosition = this._positionFromClientX(e.clientX);
  };

  private _handleSeekPointerMove = (e: PointerEvent): void => {
    if (!this._seeking) return;
    this._seekPosition = this._positionFromClientX(e.clientX);
    this._throttledSeek();
  };

  // Scrubbing sends intermediate seeks so the player follows the drag, but at
  // most one every MEDIA_SEEK_THROTTLE_MS — a raw pointermove stream would
  // flood it with a call per frame.
  private _seekSent?: number;

  private _seekTo(seconds: number): void {
    const at = Math.round(seconds);
    // A finger that rests before it lifts has sent its last position already.
    if (at === this._seekSent) return;
    this._seekSent = at;
    this._callService("media_seek", { seek_position: at });
  }

  private _throttledSeek(): void {
    const now = Date.now();
    const wait = MEDIA_SEEK_THROTTLE_MS - (now - this._lastSeekTs);
    if (wait <= 0) {
      this._lastSeekTs = now;
      if (this._seekPosition !== undefined) {
        this._seekTo(this._seekPosition);
      }
      return;
    }
    if (this._seekThrottleTimer !== undefined) return;
    this._seekThrottleTimer = window.setTimeout(() => {
      this._seekThrottleTimer = undefined;
      if (!this._seeking || this._seekPosition === undefined) return;
      this._lastSeekTs = Date.now();
      this._seekTo(this._seekPosition);
    }, wait);
  }

  // Drag and tap only; a touch that turns into a vertical scroll reaches none
  // of these (#27, shared/slider-intent.ts).
  private readonly _seekPointer = sliderPointer({
    down: (e) => this._handleSeekPointerDown(e),
    move: (e) => this._handleSeekPointerMove(e),
    up: () => this._handleSeekPointerUp(),
  });

  private _handleSeekPointerUp = (): void => {
    if (!this._seeking) return;
    this._seeking = false;
    if (this._seekPosition !== undefined) {
      this._seekTo(this._seekPosition);
      // Optimistically hold the scrubbed position until the player reports back.
      this._precisePosition = this._seekPosition;
      this._displayPosition = Math.floor(this._seekPosition);
    }
    this._seekPosition = undefined;
  };

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _entity() {
    if (!this.hass || !this._config) return undefined;
    return this.hass.states[this._eid];
  }

  private _computeDisplayPosition(): void {
    const entity = this._entity;
    if (!entity) return;
    const position = entity.attributes.media_position as number | undefined;
    const updatedAt = entity.attributes.media_position_updated_at as string | undefined;
    if (position === undefined) {
      this._precisePosition = 0;
      this._displayPosition = 0;
      return;
    }
    if (entity.state === "playing" && updatedAt) {
      const elapsed = (Date.now() - new Date(updatedAt).getTime()) / 1000;
      this._precisePosition = Math.max(0, position + elapsed);
    } else {
      this._precisePosition = position;
    }
    // The label reads m:ss, so only whole seconds are reactive. Assigning the
    // sub-second value here would make every render schedule the next one:
    // updated() → recompute → new value → update → … a loop that saturates the
    // main thread and starves the animation frames.
    this._displayPosition = Math.floor(this._precisePosition);
  }

  // The position is interpolated locally from media_position and
  // media_position_updated_at rather than waiting for the player's state
  // updates, which arrive seconds apart and would make the bar tick.
  private _syncPositionTimer(): void {
    const entity = this._entity;
    const playing = entity?.state === "playing";
    this._computeDisplayPosition();
    this._syncProgressAnimation(!!playing && this._visible);
  }

  private _stopProgressAnimation(): void {
    if (this._progressRafId !== undefined) {
      cancelAnimationFrame(this._progressRafId);
      this._progressRafId = undefined;
    }
  }

  private _syncProgressAnimation(run: boolean): void {
    const wantsFrames = run || this._progressAmplitude > 0.05;
    if (!wantsFrames) {
      this._stopProgressAnimation();
      this._progressAmplitude = 0;
      this._repaintProgress();
      return;
    }
    if (this._progressRafId !== undefined) return;
    const step = (ts: number) => {
      this._progressRafId = requestAnimationFrame(step);
      const entity = this._entity;
      const playing = entity?.state === "playing" && this._visible;
      // Amplitude eases toward its target, so pausing settles the wave flat
      // instead of snapping it.
      const target = playing && !this._reducedMotion ? MEDIA_PROGRESS_AMPLITUDE : 0;
      const frames = this._frameClock.frames();
      this._progressAmplitude = lerpStep(this._progressAmplitude, target, MEDIA_PROGRESS_AMPLITUDE_LERP, frames);
      if (playing) this._progressPhase -= MEDIA_PROGRESS_PHASE_SPEED * frames;
      void ts;
      this._computeDisplayPosition();
      this._repaintProgress();
      if (!playing && this._progressAmplitude < 0.05) {
        this._progressAmplitude = 0;
        this._repaintProgress();
        this._stopProgressAnimation();
      }
    };
    this._progressRafId = requestAnimationFrame(step);
  }

  // Repaints only the progress path, never the card.
  private _repaintProgress(): void {
    const path = this.renderRoot?.querySelector(".progress-active");
    if (!path) return;
    const geo = this._progressGeometry();
    if (!geo) return;
    path.setAttribute("d", geo.d);
    const track = this.renderRoot?.querySelector(".progress-track:not(.lead)");
    if (track) {
      track.setAttribute("x1", String(geo.trackStart));
      track.setAttribute("x2", String(geo.trackEnd));
    }
    const lead = this.renderRoot?.querySelector(".progress-track.lead");
    if (lead) lead.setAttribute("x2", String(geo.leadEnd));
  }

  private _maybeExtractColor(): void {
    if (!this._config?.use_artwork_color) return;
    const entity = this._entity;
    const picture = mediaPicture(entity?.attributes);
    if (!picture) {
      this._artworkColor = undefined;
      this._lastArtworkUrl = undefined;
      return;
    }
    if (picture === this._lastArtworkUrl) return;
    this._lastArtworkUrl = picture;
    // Resolved and scheme-checked rather than sniffed with startsWith: a
    // `data:` payload would otherwise be glued onto the origin and fetched as
    // a 404, and "httpfoo:" would have counted as http.
    const url = safeImageUrl(picture);
    if (!url) {
      this._artworkColor = undefined;
      return;
    }
    extractArtworkColor(url).then((color) => {
      if (this._lastArtworkUrl === picture) this._artworkColor = color;
    });
  }

  /**
   * Play, pause or stop, with the button turning over at once. The guess
   * stands until the player reports anything new, or for a few seconds.
   * A toggle (a TV that only says "on") has no state to show, so no guess.
   */
  private _pressPlay(action: string, playing: boolean): void {
    const from = this.hass?.states[this._eid]?.state;
    if (action !== "media_play_pause" && from) {
      this._playPending = { playing: !playing, from, until: Date.now() + MEDIA_PLAY_PENDING_MS };
      window.clearTimeout(this._playPendingTimer);
      this._playPendingTimer = window.setTimeout(() => {
        this._playPending = undefined;
        this.requestUpdate();
      }, MEDIA_PLAY_PENDING_MS);
      this.requestUpdate();
    }
    this._callService(action);
  }

  private _callService(service: string, data?: Record<string, unknown>): void {
    if (!this.hass || !this._config) return;
    this.hass.callService("media_player", service, { entity_id: this._eid, ...data });
  }

  private _fireMoreInfo(): void {
    openEntityDetail(this, this._eid);
  }

  /**
   * The detail sheet's options: the card's `detail_options`, with the
   * `custom_buttons` meant for the sheet handed to the media card at its top
   * (#158). The sheet asks for these in place of `detail_options` itself.
   */
  public get detailSheetOptions(): M3MediaCardConfig["detail_options"] {
    const cfg = this._config;
    const own = cfg?.detail_options;
    const buttons = (cfg?.custom_buttons ?? []).filter((b) => b.show_in === "details" || b.show_in === "both");
    if (!buttons.length) return own;
    const controls = own?.control_options ?? {};
    return {
      ...own,
      control_options: {
        ...controls,
        media_player: {
          ...controls.media_player,
          custom_buttons: buttons.map((b) => ({ ...b, show_in: "card" })),
        },
      },
    };
  }

  /** `custom_buttons` for the card (#160): an icon and an action each, beside the transport controls. */
  private _renderCustomButtons(cls: string) {
    const buttons = (this._config?.custom_buttons ?? []).filter(
      (b) => b?.icon && b.tap_action && (b.show_in ?? "card") !== "details",
    );
    if (!buttons.length) return nothing;
    return buttons.map(
      (b) => html`<button
        class="${cls} custom-btn"
        aria-label=${b.name ?? b.icon.replace(/^mdi:/, "").replace(/-/g, " ")}
        title=${b.name ?? nothing}
        @click=${(e: Event) => {
          e.stopPropagation();
          this._pressMorph(e);
          this._runCustom(b.tap_action);
        }}
      >
        <ha-icon icon=${b.icon}></ha-icon>
      </button>`,
    );
  }

  private _runCustom(action: HaActionConfig): void {
    if (!this.hass) return;
    runHaAction(this.hass, action, {
      source: this,
      entityId: this._eid,
      fireMoreInfo: (id) => openEntityDetail(this, id ?? this._eid),
      navigate: (path) => navigateTo(this, path),
    });
  }

  /** The output picker's mode, or undefined when the card has no speakers to offer or no way to use them. */
  private get _outputMode(): "transfer" | "join" | undefined {
    const cfg = this._config;
    if (!cfg || !this.hass || normaliseOutputPlayers(cfg.output_players).length === 0) return undefined;
    const features = (this.hass.states[this._eid]?.attributes.supported_features as number | undefined) ?? 0;
    const transfer = !!(this.hass.services as Record<string, Record<string, unknown>> | undefined)?.music_assistant?.transfer_queue;
    return resolveOutputMode(cfg.output_mode, features, transfer);
  }

  /** `output_players`: the speaker list under the tapped button or cover. */
  private _openOutputMenu = (e: Event): void => {
    e.stopPropagation();
    const mode = this._outputMode;
    const cfg = this._config;
    if (!mode || !cfg || !this.hass) return;
    const states = this.hass.states;
    openDropdownMenu({
      anchor: e.currentTarget as HTMLElement,
      label: this._t("media_output"),
      items: outputItems(this._eid, normaliseOutputPlayers(cfg.output_players), states, mode),
      onSelect: (target) => {
        const call = outputCall(this._eid, target, mode, states);
        if (call) void this.hass?.callService(call.domain, call.service, call.data);
      },
    });
  };

  private _renderOutputButton() {
    if (!this._outputMode) return nothing;
    return html`<button
      class="pill-toggle output-btn"
      aria-label=${this._t("media_output")}
      aria-haspopup="menu"
      @click=${this._openOutputMenu}
    >
      <ha-icon icon="mdi:speaker-multiple"></ha-icon>
    </button>`;
  }

  // ---- style: cassette (#97) ------------------------------------------------

  /** The label's year: the setting, else the player's own attribute. */
  private _cassetteYear(attrs: Record<string, unknown>): number | undefined {
    return localYear(this._config?.year, attrs, this.hass);
  }

  /** What a tap on the cassette does: the speaker list with artwork_action: output, else the details. */
  private _onCassetteTap = (e: Event): void => {
    if (this._config?.artwork_action === "output" && this._outputMode) this._openOutputMenu(e);
    else this._fireMoreInfo();
  };

  /** Above the cassette: the room or source as a pill, shuffle, repeat and the queue at the right. */
  private _renderCassetteHead(attrs: Record<string, unknown>, name: string, features: number, playing: boolean) {
    const cfg = this._config!;
    const source = typeof attrs.source === "string" && attrs.source ? attrs.source : undefined;
    const label = cfg.show_source_chip === false ? name : (source ?? name);
    const shuffle = playing && cfg.show_shuffle_repeat !== false && (features & FEATURE.SHUFFLE_SET) !== 0;
    const repeat = playing && cfg.show_shuffle_repeat !== false && (features & FEATURE.REPEAT_SET) !== 0;
    const queue = playing && cfg.show_browser !== false && (features & FEATURE.BROWSE_MEDIA) !== 0;
    const repeatOn = !!attrs.repeat && attrs.repeat !== "off";
    return html`
      <div class="cassette-head">
        <span class="cassette-pill"><ha-icon icon=${this._playerIcon}></ha-icon><span>${label}</span>${this._renderMorePlayers()}</span>
        <span class="cassette-head-actions">
          ${shuffle
            ? html`<button
                class="round-btn ${attrs.shuffle ? "active" : ""}"
                aria-label=${this._t("media_shuffle")}
                aria-pressed=${attrs.shuffle ? "true" : "false"}
                @click=${(e: Event) => { this._pressMorph(e); this._callService("shuffle_set", { shuffle: !attrs.shuffle }); }}
              >
                <ha-icon icon="mdi:shuffle-variant"></ha-icon>
              </button>`
            : nothing}
          ${repeat
            ? html`<button
                class="round-btn ${repeatOn ? "active" : ""}"
                aria-label=${this._t("media_repeat")}
                aria-pressed=${repeatOn ? "true" : "false"}
                @click=${(e: Event) => {
                  this._pressMorph(e);
                  const next = attrs.repeat === "off" || !attrs.repeat ? "all" : attrs.repeat === "all" ? "one" : "off";
                  this._callService("repeat_set", { repeat: next });
                }}
              >
                <ha-icon icon=${attrs.repeat === "one" ? "mdi:repeat-once" : "mdi:repeat"}></ha-icon>
              </button>`
            : nothing}
          ${queue
            ? html`<button
                class="round-btn ${this._browseOpen ? "active" : ""}"
                aria-label=${this._t("media_browse_toggle")}
                aria-haspopup="dialog"
                @click=${this._openBrowseSheet}
              >
                <ha-icon icon="mdi:playlist-music"></ha-icon>
              </button>`
            : nothing}
        </span>
      </div>
    `;
  }

  private _renderCassetteTop(
    entity: { state: string },
    attrs: Record<string, unknown>,
    name: string,
    p: { title: string; artist: string; album: string; features: number },
  ) {
    const cfg = this._config!;
    const picture = cssUrl(mediaPicture(attrs)) ? mediaPicture(attrs) : undefined;
    return html`
      ${this._renderCassetteHead(attrs, name, p.features, true)}
      <m3-cassette
        class="cassette"
        role="button"
        tabindex="0"
        .trackTitle=${p.title}
        .artist=${p.artist}
        .album=${p.album}
        .year=${this._cassetteYear(attrs)}
        .side=${cfg.side_label ?? "A"}
        .picture=${picture}
        .aging=${cfg.aging !== false}
        .state=${entity.state}
        .position=${attrs.media_position as number | undefined}
        .duration=${attrs.media_duration as number | undefined}
        .updatedAt=${attrs.media_position_updated_at as string | undefined}
        .spinning=${shouldAnimate(cfg.animation) && !this._reducedMotion}
        @click=${this._onCassetteTap}
        @keydown=${activateOnKey(this._onCassetteTap)}
      ></m3-cassette>
    `;
  }

  /** Idle, off or unavailable: a cassette with a blank label over the usual row; a tap opens the details. */
  private _renderCassetteIdle(entity: { state: string }, attrs: Record<string, unknown>, name: string) {
    const unavailable = entity.state === "unavailable";
    return html`
      <div class="cassette-idle ${unavailable ? "unavailable" : ""}">
        ${this._renderCassetteHead(attrs, name, 0, false)}
        <m3-cassette
          class="cassette"
          role="button"
          tabindex="0"
          .state=${entity.state}
          .notice=${unavailable ? this._t("unavailable") : ""}
          .spinning=${false}
          @click=${() => this._fireMoreInfo()}
          @keydown=${activateOnKey(() => this._fireMoreInfo())}
        ></m3-cassette>
        ${this._renderCompact(entity, attrs, name)}
      </div>
    `;
  }

  /** The queue and library as a sheet from below, as in the compact layouts. */
  private _renderBrowseSheet(name: string, title: string, artist: string | undefined, picture: string | undefined, features: number) {
    const cfg = this._config!;
    if (!this._canBrowse(features)) return nothing;
    return html`<m3-media-sheet
      .heading=${name}
      .subheading=${[title, artist].filter(Boolean).join(" · ")}
      .picture=${picture}
      .closeLabel=${this._t("detail_close")}
      .glass=${cfg.glass_background !== false}
      .animated=${shouldAnimate(cfg.animation)}
      .onClosed=${this._onSheetClosed}
    >
      ${this._browseOpen ? this._renderBrowsePanel() : nothing}
    </m3-media-sheet>`;
  }

  /** A tap on the cover: the details, or with `artwork_action: output` the speaker list. */
  private _onArtworkTap = (e: Event): void => {
    if (this._config?.artwork_action === "output" && this._outputMode) this._openOutputMenu(e);
    else this._fireMoreInfo();
  };

  /** Moving the slider unmutes: it set a volume nobody heard and fell back to 0. */
  private _unmuteForSlider(): void {
    const attrs = this._entity?.attributes;
    if (!attrs?.is_volume_muted) return;
    if (!(((attrs.supported_features as number) ?? 0) & FEATURE.VOLUME_MUTE)) return;
    this._callService("volume_mute", { is_volume_muted: false });
  }

  private _handleVolumeKeydown = (e: KeyboardEvent): void => {
    const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!direction) return;
    e.preventDefault();
    this._unmuteForSlider();
    // From what the last key set, not from what the player has answered so
    // far: with a slow one four presses made one step.
    const volume = this._dragVolume ?? (this._entity?.attributes.volume_level as number | undefined) ?? 0;
    const next = Math.min(100, Math.max(0, Math.round(volume * 100) + direction * (e.shiftKey ? 1 : 5))) / 100;
    this._dragging = true;
    this._dragVolume = next;
    this._setVolumeNow(next);
    this._settleVolume();
  };

  /** Keeps showing the set volume until the player has had time to answer. */
  private _settleVolume(): void {
    if (this._volumeSettleTimer !== undefined) clearTimeout(this._volumeSettleTimer);
    this._volumeSettleTimer = window.setTimeout(() => {
      this._volumeSettleTimer = undefined;
      this._dragging = false;
      this._dragVolume = undefined;
    }, LIGHT_DRAG_SETTLE_MS);
  }

  private _handleVolumePointerDown = (e: PointerEvent): void => {
    if (!this._volumeSliderEl) return;
    e.preventDefault();
    this._unmuteForSlider();
    capturePointer(this._volumeSliderEl, e);
    if (this._volumeSettleTimer !== undefined) clearTimeout(this._volumeSettleTimer);
    this._volumeSettleTimer = undefined;
    this._dragging = true;
    this._sentVolume = undefined;
    this._dragVolumeTo(this._volumeFromClientX(e.clientX));
  };

  private _handleVolumePointerMove = (e: PointerEvent): void => {
    if (!this._dragging) return;
    const value = this._volumeFromClientX(e.clientX);
    if (value === this._dragVolume) return;
    this._dragVolumeTo(value);
  };

  /** The slider follows the finger; the player gets whole percents, as from
   *  Home Assistant's own slider, or with `volume_on_release` only the last (#205). */
  private _dragVolumeTo(value: number): void {
    this._dragVolume = value;
    if (this._config?.volume_on_release) return;
    const step = Math.round(value * 100) / 100;
    if (step === this._sentVolume) return;
    this._sentVolume = step;
    this._volumeThrottle.call(step);
  }

  private readonly _volumePointer = sliderPointer({
    down: (e) => this._handleVolumePointerDown(e),
    move: (e) => this._handleVolumePointerMove(e),
    up: () => this._handleVolumePointerUp(),
  });

  private _handleVolumePointerUp = (): void => {
    if (!this._dragging) return;
    if (this._dragVolume !== undefined) this._volumeThrottle.flush(Math.round(this._dragVolume * 100) / 100);
    this._settleVolume();
  };

  private _volumeFromClientX(clientX: number): number {
    if (!this._volumeSliderEl) return 0;
    const rect = this._volumeSliderEl.getBoundingClientRect();
    const pct = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
    return Math.min(1, Math.max(0, pct));
  }

  private _setVolumeNow(value: number): void {
    this._callService("volume_set", { volume_level: value });
  }

  private _formatTime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, "0")}`;
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;

    const entity = this.hass.states[this._eid];
    if (!entity) return renderMissingEntity(this._eid);

    const state = entity.state;
    const attrs = entity.attributes;
    const name = this._playerLabels[this._eid]?.name || attrs.friendly_name || this._eid;
    const isPlaybackState = !OFF_STATES.has(state) && !IDLE_STATES.has(state);

    const configuredAccent = this._config.accent_color ? resolveThemeColor(this._config.accent_color) : undefined;
    const accentColor =
      configuredAccent ?? (this._config.use_artwork_color ? this._artworkColor : undefined) ?? DEFAULT_MEDIA_ACCENT;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(this._config);
    const playing = state === "playing";
    const radius = resolveCornerRadius(stateRadius(this._config, playing, DEFAULT_MEDIA_RADIUS), this._config.corners);
    const fill = stateFill(this, this._config, playing, accentColor);
    const animClass = shouldAnimate(this._config.animation) ? "" : "no-animations";

    // The glyph sits on this well, not on the card, so its contrast has to be
    // measured against the well.
    const iconWellCss = tintOn(this, accentColor, this._config.accent_opacity, TINT.container);
    // On the card filled with the accent, the accent itself is not seen: 3:1
    // for bars and buttons, 4.5:1 for text.
    const solid = stateFillInk(this, this._config, playing, accentColor, 3) ?? accentColor;
    const onFill = stateFillInk(this, this._config, playing, accentColor);
    const cssVars = buildCssVars({
      "m3p-icon-color": foregroundOn(accentColor, iconWellCss, 3, this),
      "m3p-icon-bg": iconWellCss,
      // Chip text on the well: measured against the well, 4.5.
      "m3p-chip-fg": foregroundOn(accentColor, iconWellCss, 4.5, this),
      "mc-chip-fg": foregroundOn(accentColor, iconWellCss, 4.5, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "mc-accent": solid,
      "mc-ink": inkOn(solid, this),
      ...(isExpressiveSlider(this._volumeStyle) ? expressiveSliderColors(this, solid) : {}),
      "m3p-power-btn-bg": tintOn(this, accentColor, this._config.accent_opacity, TINT.low),
      "m3p-artwork-bg": tintOn(this, accentColor, this._config.accent_opacity, TINT.container),
      "m3p-transport-btn-bg": tintOn(this, accentColor, this._config.accent_opacity, TINT.subtle),
      "m3p-pill-active-bg": tintOn(this, accentColor, this._config.accent_opacity, TINT.strong),
      "m3p-mute-active-bg": tintOn(this, accentColor, this._config.accent_opacity, TINT.container),
      "m3p-source-active-bg": tintOn(this, accentColor, this._config.accent_opacity, TINT.container),
      // Fills keep the accent; these twins carry it where it is text.
      ...foregroundVars(this, {
        "m3p-icon-color": accentColor,
        "mc-accent": accentColor,
      }),
      ...(onFill ? { "mc-accent-fg": onFill } : {}),
    });

    return html`
      <ha-card
        style=${`${cssVars} border-radius: ${radius};`}
        @pointerdown=${this._holdDown}
        @pointermove=${this._holdMove}
        @pointerup=${this._holdUp}
        @pointercancel=${this._cancelHold}
        @pointerleave=${this._cancelHold}
        @contextmenu=${this._holdContextMenu}
      >
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)} ${animClass}"
          style=${`border-radius: ${radius};${fill || (cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "")}`}
        >
          ${this._config.volume_only
            ? this._renderVolumeOnly(entity, attrs, name)
            : isPlaybackState
              ? this._renderPlayback(entity, attrs, name)
              : this._config.style === "cassette"
                ? this._renderCassetteIdle(entity, attrs, name)
                : this._renderCompact(entity, attrs, name)}
          ${isPlaybackState && !this._config.volume_only && this._fold.enabled && !this._fold.folded && (this._config.playing_layout ?? "full") === "full"
            ? html`<div class="fold-corner">${this._fold.arrow(name)}</div>`
            : nothing}
        </div>
      </ha-card>
      ${this._hasPlayers
        ? html`<m3-media-player-menu
            .hass=${this.hass}
            .players=${this._playerIds}
            .labels=${this._playerLabels}
            .active=${this._eid}
            .grouping=${this._config.player_grouping !== false}
            .accent=${accentColor}
            @player-picked=${this._onPlayerPicked}
          ></m3-media-player-menu>`
        : nothing}
    `;
  }

  /**
   * `volume_only` (#86): the player as a volume control and nothing else — for
   * an AV receiver whose source is a PC or a console, where nothing "plays"
   * that the card could show. Its name, the volume, the power button and the
   * slider. The wave flows while the receiver is on and makes sound, not only
   * while a track plays, since here nothing ever does.
   */
  private _renderVolumeOnly(entity: { state: string }, attrs: Record<string, unknown>, name: string) {
    const off = OFF_STATES.has(entity.state) || entity.state === "unavailable";
    const features = (attrs.supported_features as number) ?? 0;
    const volume = (attrs.volume_level as number | undefined) ?? 0;
    const displayVolume = this._dragging ? (this._dragVolume ?? volume) : volume;
    const muted = !!attrs.is_volume_muted;
    const canTurnOn = features & (FEATURE.TURN_ON | FEATURE.TURN_OFF);
    const iconToggle = !!canTurnOn && this._config?.icon_toggle === true;
    const source = typeof attrs.source === "string" && attrs.source.trim() ? attrs.source : undefined;
    const title = this._config?.volume_only_title === "source" && !off && source ? source : name;
    const toggle = (e: Event): void => {
      e.stopPropagation();
      if (entity.state !== "unavailable") this._callService(off ? "turn_on" : "turn_off");
    };
    this._syncWaveAnimation(!off && !muted && displayVolume > 0 && !this._reducedMotion);
    const status =
      entity.state === "unavailable"
        ? this._t("unavailable")
        : off
          ? this._t("media_off")
          : muted
            ? this._t("media_muted")
            : `${Math.round(displayVolume * 100)} %`;
    return html`
      <div class="volume-only">
        <div
          class="compact-row m3-no-state"
          role="button"
          tabindex="0"
          aria-label=${name}
          @click=${() => this._fireMoreInfo()}
          @keydown=${activateOnKey(() => this._fireMoreInfo())}
        >
          ${iconToggle
            ? html`<button
                class="icon-swatch icon-toggle ${off ? "is-off" : ""}"
                m3-icon
                ?disabled=${entity.state === "unavailable"}
                aria-label=${this._t("media_power")}
                aria-pressed=${off ? "false" : "true"}
                @click=${toggle}
                @keydown=${(e: KeyboardEvent) => e.stopPropagation()}
              >
                <ha-icon icon=${this._playerIcon}></ha-icon>
              </button>`
            : html`<div class="icon-swatch" m3-icon>
                <ha-icon icon=${this._playerIcon}></ha-icon>
              </div>`}
          <div class="compact-text">
            <div class="compact-name"><span>${title}</span>${this._renderMorePlayers()}</div>
            <div class="compact-status">${status}</div>
          </div>
          ${canTurnOn && !iconToggle
            ? html`
                <button
                  class="power-btn"
                  ?disabled=${entity.state === "unavailable"}
                  aria-label=${this._t("media_power")}
                  @click=${toggle}
                >
                  <ha-icon icon="mdi:power"></ha-icon>
                </button>
              `
            : nothing}
        </div>
        ${off ? nothing : this._renderVolumeRow(displayVolume, muted, features)}
      </div>
    `;
  }

  private _renderCompact(entity: { state: string }, attrs: Record<string, unknown>, name: string) {
    const off = OFF_STATES.has(entity.state);
    const statusText = entity.state === "unavailable" ? this._t("unavailable") : off ? this._t("media_off") : this._t("media_idle");
    const canTurnOn = ((attrs.supported_features as number) ?? 0) & (FEATURE.TURN_ON | FEATURE.TURN_OFF);

    return html`
      <div
        class="compact-row m3-no-state"
        role="button"
        tabindex="0"
        aria-label=${name}
        @click=${() => this._fireMoreInfo()}
        @keydown=${activateOnKey(() => this._fireMoreInfo())}
      >
        <div class="icon-swatch" m3-icon>
          <ha-icon icon=${this._playerIcon}></ha-icon>
        </div>
        <div class="compact-text">
          <div class="compact-name"><span>${name}</span>${this._renderMorePlayers()}</div>
          <div class="compact-status">${statusText}</div>
        </div>
        ${canTurnOn
          ? html`
              <button
                class="power-btn"
                ?disabled=${entity.state === "unavailable"}
                aria-label=${this._t("media_power")}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  this._callService(off ? "turn_on" : "turn_off");
                }}
              >
                <ha-icon icon="mdi:power"></ha-icon>
              </button>
            `
          : nothing}
      </div>
    `;
  }

  private _tv(key: TranslationKey, vars: Record<string, string | number>): string {
    let out = this._t(key);
    for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
    return out;
  }

  private get _browseHeight(): number {
    return this._config?.browse_height ?? DEFAULT_MEDIA_BROWSE_HEIGHT;
  }

  private async _browseCall(id?: string, type?: string, player?: string): Promise<BrowseItem> {
    return this.hass!.callWS<BrowseItem>({
      type: "media_player/browse_media",
      entity_id: player ?? this._eid,
      ...(id !== undefined ? { media_content_id: id, media_content_type: type ?? "" } : {}),
    });
  }

  /** Under a cover on top, a title or artist too long for the line slides now and then. */
  private _slideTitles(): void {
    const enabled = shouldAnimate(this._config?.animation) && !this._reducedMotion;
    for (const line of this.renderRoot?.querySelectorAll<HTMLElement>(".slide-line") ?? []) {
      const text = line.querySelector<HTMLElement>(".slide-text");
      if (text) syncTextSlide(line, text, enabled, { hold: NAV_MINI_TITLE_HOLD_MS, endHold: NAV_MINI_TITLE_END_HOLD_MS, speed: NAV_MINI_TITLE_SPEED });
    }
  }

  /**
   * A television that is on with nothing reported playing: no title, no
   * length. A progress bar there only ever said "Live" over an empty track.
   */
  private get _mediaLess(): boolean {
    const st = this.hass?.states[this._eid];
    return st?.state === "on" && !st.attributes.media_title && !st.attributes.media_duration;
  }

  /**
   * Browsing is offered when the player can, except a television ("on", no
   * media) whose library turns out empty: a toggle that opens on "nothing
   * here" is a button with nothing behind it.
   */
  /**
   * Spotify's own player in Home Assistant, offered at the top of this
   * speaker's library: Cast does not list Spotify itself. Only for a
   * player Spotify can play on, by the name Spotify Connect knows it by.
   */
  private get _spotifyPlayer(): string | undefined {
    if (this._config?.show_spotify === false || !this.hass) return undefined;
    const name = this.hass.states[this._eid]?.attributes.friendly_name;
    const entities = (this.hass as unknown as { entities?: Record<string, { platform?: string }> }).entities;
    return Object.keys(this.hass.states).find((id) => {
      if (!id.startsWith("media_player.") || id === this._eid) return false;
      const spotify = entities?.[id]?.platform === "spotify" || id.startsWith("media_player.spotify");
      const sources = this.hass!.states[id].attributes.source_list;
      return spotify && Array.isArray(sources) && sources.includes(name);
    });
  }

  private _spotifyEntry(): BrowseItem[] {
    const player = this._spotifyPlayer;
    return player
      ? [{ title: "Spotify", media_class: "app", media_content_id: "", media_content_type: "", can_expand: true, player }]
      : [];
  }

  /** Spotify first moves to this speaker, then plays what was picked. */
  private async _playOnSpotify(item: BrowseItem, player: string): Promise<void> {
    const hass = this.hass;
    if (!hass) return;
    const name = hass.states[this._eid]?.attributes.friendly_name;
    if (name && hass.states[player]?.attributes.source !== name) {
      await hass.callService("media_player", "select_source", { entity_id: player, source: name });
    }
    await hass.callService("media_player", "play_media", {
      entity_id: player,
      media_content_id: item.media_content_id,
      media_content_type: item.media_content_type,
    });
  }

  /** The library's top level, without picture and speech sources when asked. */
  private _librarySources<T extends { media_content_id?: string }>(items: T[]): T[] {
    return this._config?.library_sources === "music" ? items.filter((c) => isMusicSource(c.media_content_id)) : items;
  }

  private _canBrowse(features: number): boolean {
    if (this._config?.show_browser === false || !(features & FEATURE.BROWSE_MEDIA)) return false;
    const st = this.hass?.states[this._eid];
    if (st?.state !== "on") return true;
    const known = EMPTY_LIBRARY.get(this._eid);
    if (known !== undefined) return !known;
    EMPTY_LIBRARY.set(this._eid, true);
    const eid = this._eid;
    this._browseCall()
      .then((res) => EMPTY_LIBRARY.set(eid, !this._librarySources(res.children ?? []).length))
      .catch(() => EMPTY_LIBRARY.set(eid, true))
      .finally(() => this.requestUpdate());
    return false;
  }

  // Probed once per card. The spec's queue source is a browse level of type
  // "queue"; integrations without one simply reject the call, and the tab is
  // hidden rather than shown empty.
  private async _probeQueue(): Promise<void> {
    if (this._queueAvailable !== undefined) return;
    try {
      const res = await this._browseCall("", "queue");
      const items = (res.children ?? []).filter((c) => c.can_play);
      this._queueItems = items;
      this._queueAvailable = items.length > 0;
    } catch {
      this._queueAvailable = false;
      this._queueItems = undefined;
    }
    if (this._queueAvailable === false && this._browseTab === "queue") this._browseTab = "library";
  }

  private async _loadBrowseLevel(): Promise<void> {
    this._browseLoading = true;
    this._browseError = false;
    const last = this._browseCrumbs[this._browseCrumbs.length - 1];
    try {
      const res = await this._browseCall(last?.id, last?.type, last?.player);
      const children = res.children ?? [];
      const atRoot = last?.id === undefined && !last?.player;
      this._browseItems = last?.player
        ? children.map((c) => ({ ...c, player: last.player }))
        : atRoot
          ? [...this._spotifyEntry(), ...this._librarySources(children)]
          : children;
      if (this._browseCrumbs.length === 0) {
        this._browseCrumbs = [{ title: res.title || this._t("media_browse_root") }];
      }
    } catch {
      this._browseError = true;
      this._browseItems = [];
    } finally {
      this._browseLoading = false;
    }
  }

  private _toggleBrowse = (): void => {
    const animated = shouldAnimate(this._config?.animation) && !this._reducedMotion;
    if (this._browseOpen) {
      // Folding: the panel closes over its own height before it goes.
      const panel = this.renderRoot.querySelector<HTMLElement>(".browser .browse-panel");
      if (animated && panel?.animate) {
        const h = panel.offsetHeight;
        // The gap above the panel goes with it, or it would close the last
        // few pixels with a jump once the panel is gone.
        const gap = parseFloat(getComputedStyle(panel.parentElement ?? panel).rowGap) || 0;
        panel.style.overflow = "hidden";
        panel
          .animate(
            [
              { height: `${h}px`, marginTop: "0px", opacity: 1 },
              { height: "0px", marginTop: `${-gap}px`, opacity: 0 },
            ],
            { ...spring("default-spatial", this), fill: "forwards" },
          )
          .finished.then(() => (this._browseOpen = false))
          .catch(() => (this._browseOpen = false));
        return;
      }
      this._browseOpen = false;
      return;
    }
    this._browseOpen = true;
    this._browseTab = this._config?.default_tab ?? "library";
    void this._probeQueue();
    const loading = this._browseItems.length === 0 && !this._browseLoading ? this._loadBrowseLevel() : Promise.resolve();
    void this.updateComplete.then(() => {
      const panel = this.renderRoot.querySelector<HTMLElement>(".browser .browse-panel");
      if (!panel) return;
      // Uncovered from the top rather than grown: the panel takes its full
      // height at once, so the scroll below runs with the unfolding instead
      // of after it.
      if (animated && panel.animate) {
        panel.animate(
          [
            { clipPath: "inset(0 0 100% 0)", opacity: 0 },
            { clipPath: "inset(0 0 0 0)", opacity: 1 },
          ],
          spring("default-spatial", this),
        );
      }
      // Unfolded below the fold of a sheet, the library would stay out of
      // sight: bring it up, once it is there and once its items are.
      this._revealBrowse(animated);
      void loading.then(() => this.updateComplete).then(() => this._revealBrowse(animated));
    });
  };

  /**
   * Scrolls the open library up in whatever scrolls around the card: its
   * toggle to the top, or as far as there is to scroll, so as much of the
   * list shows as fits.
   */
  private _revealBrowse(animated: boolean): void {
    const browser = this.renderRoot.querySelector<HTMLElement>(".browser");
    if (!this._browseOpen || !browser) return;
    browser.scrollIntoView({ block: "start", behavior: animated ? "smooth" : "auto" });
  }

  private _openItem(item: BrowseItem): void {
    if (item.can_expand) {
      this._browseCrumbs = [
        ...this._browseCrumbs,
        item.player && !item.media_content_id
          ? { title: item.title, player: item.player }
          : { title: item.title, id: item.media_content_id, type: item.media_content_type, player: item.player },
      ];
      this._browseItems = [];
      void this._loadBrowseLevel();
      return;
    }
    if (item.can_play) this._playItem(item);
  }

  private _playItem(item: BrowseItem): void {
    if (item.player) {
      void this._playOnSpotify(item, item.player);
      if (this._sheetEl?.isOpen) void this._sheetEl.dismiss();
      return;
    }
    this._callService("play_media", {
      media_content_id: item.media_content_id,
      media_content_type: item.media_content_type,
    });
    // In the sheet the choice is made: it closes on what now plays.
    if (this._sheetEl?.isOpen) void this._sheetEl.dismiss();
  }

  private get _sheetEl(): M3MediaSheet | null {
    return this.renderRoot?.querySelector("m3-media-sheet") ?? null;
  }

  private _openBrowseSheet = (e: Event): void => {
    this._pressMorph(e);
    const opener = e.currentTarget as HTMLElement | null;
    if (!this._browseOpen) this._toggleBrowse();
    void this.updateComplete.then(() => this._sheetEl?.open(opener ?? undefined));
  };

  private _onSheetClosed = (): void => {
    this._browseOpen = false;
  };

  /**
   * The compact playing layouts (#49). `compact`: cover, title and buttons in
   * one row over the progress wave with its times, the music picker's button
   * at the end of the wave. `mini`: the row alone, the progress a thin bar
   * under the title, every button in the row. Tapping the cover or the title
   * opens the player's detail; the queue and library open in a sheet, so the
   * card never grows.
   */
  private _renderPlayingCompact(p: {
    mini: boolean;
    name: string;
    title: string;
    artist: string | undefined;
    picture: string | undefined;
    album: boolean;
    duration: number | undefined;
    position: number;
    features: number;
    isPlaying: boolean;
    hasPlayControl: boolean;
    pauseIcon: string;
    playIcon: string;
    playAction: string;
    playLabel: TranslationKey;
    volume: number;
    muted: boolean;
    showDevice: boolean;
    showVolume: boolean;
  }) {
    const cfg = this._config!;
    const wanted: readonly MediaCompactButton[] =
      cfg.compact_buttons ?? (p.mini ? DEFAULT_MEDIA_MINI_BUTTONS : DEFAULT_MEDIA_COMPACT_BUTTONS);
    const canBrowse = this._canBrowse(p.features);
    const has = (b: MediaCompactButton) => wanted.includes(b);
    const showPrev = has("previous") && (p.features & FEATURE.PREVIOUS_TRACK) !== 0;
    const showNext = has("next") && (p.features & FEATURE.NEXT_TRACK) !== 0;
    const showPlay = has("play") && p.hasPlayControl;
    const showBrowse = has("browse") && canBrowse;
    const duration = p.duration ?? 0;
    const fraction = duration > 0 ? Math.min(1, Math.max(0, p.position / duration)) : 0;
    const openDetail = () => this._fireMoreInfo();
    const deviceLabel = compactDeviceLabel(p.name, p.title, p.showDevice);

    const browseBtn = showBrowse
      ? html`<button
          class="pill-toggle cp-browse ${this._browseOpen ? "active" : ""}"
          aria-label=${this._t("media_browse_toggle")}
          aria-haspopup="dialog"
          @click=${this._openBrowseSheet}
        >
          <ha-icon icon="mdi:playlist-music"></ha-icon>
        </button>`
      : nothing;

    return html`
      <div class="cp ${p.mini ? "mini" : ""}">
        <div class="cp-row">
          <div
            class="cp-art ${p.picture ? "" : "fallback"}"
            style=${p.picture ? `background-image: ${p.picture};` : ""}
            role="button"
            tabindex="0"
            aria-label=${p.name}
            @click=${this._onArtworkTap}
            @keydown=${activateOnKey(this._onArtworkTap)}
          >
            ${p.picture ? nothing : html`<ha-icon icon=${p.album ? "mdi:album" : "mdi:music-note"}></ha-icon>`}
          </div>
          <div class="cp-text" @click=${openDetail}>
            ${deviceLabel
              ? html`<div class="cp-device">
                  <ha-icon icon=${this._playerIcon}></ha-icon><span>${deviceLabel}</span>${this._renderMorePlayers()}
                </div>`
              : nothing}
            <div class="cp-title">${p.title}</div>
            ${p.artist && p.artist !== p.title ? html`<div class="cp-artist">${p.artist}</div>` : nothing}
            ${p.mini && duration > 0
              ? html`<div class="cp-bar" role="progressbar" aria-label=${this._t("media_seek_label")}
                  aria-valuemin="0" aria-valuemax=${Math.round(duration)} aria-valuenow=${Math.round(p.position)}>
                  <i style=${`width: ${(fraction * 100).toFixed(2)}%;`}></i>
                </div>`
              : nothing}
          </div>
          ${p.mini ? browseBtn : nothing}
          ${showPrev
            ? html`<button
                class="transport-btn"
                aria-label=${this._t("media_previous")}
                @click=${(e: Event) => { this._pressMorph(e); this._callService("media_previous_track"); }}
              >
                <ha-icon icon="mdi:skip-previous"></ha-icon>
              </button>`
            : nothing}
          ${showPlay
            ? html`<button
                class="play-btn ${p.isPlaying ? "playing" : ""}"
                aria-label=${this._t(p.playLabel)}
                @click=${(e: Event) => { this._pressMorph(e); this._pressPlay(p.playAction, p.isPlaying); }}
              >
                <span class="icon-stack">
                  <span class="icon-layer ${p.isPlaying ? "" : "swapped"}"><ha-icon icon=${p.pauseIcon}></ha-icon></span>
                  <span class="icon-layer ${p.isPlaying ? "swapped" : ""}"><ha-icon icon=${p.playIcon}></ha-icon></span>
                </span>
              </button>`
            : nothing}
          ${showNext
            ? html`<button
                class="transport-btn"
                aria-label=${this._t("media_next")}
                @click=${(e: Event) => { this._pressMorph(e); this._callService("media_next_track"); }}
              >
                <ha-icon icon="mdi:skip-next"></ha-icon>
              </button>`
            : nothing}
          ${this._renderCustomButtons("transport-btn")}
          ${this._fold.arrow(p.name) ?? nothing}
        </div>
        ${p.mini || this._mediaLess
          ? nothing
          : html`<div class="cp-progress">
              <span class="cp-time">${this._formatTime(p.position)}</span>
              ${this._renderProgress(duration, p.features)}
              ${duration
                ? html`<span class="cp-time end"
                    >${cfg.time_display === "total"
                      ? this._formatTime(duration)
                      : `-${this._formatTime(Math.max(0, duration - p.position))}`}</span
                  >`
                : html`<span class="live-chip">${this._t("media_live")}</span>`}
              ${this._renderOutputButton()} ${browseBtn}
            </div>`}
        ${p.showVolume ? this._renderVolumeRow(p.volume, p.muted, p.features) : nothing}
        ${showBrowse
          ? html`<m3-media-sheet
              .heading=${p.name}
              .subheading=${[p.title, p.artist].filter(Boolean).join(" · ")}
              .picture=${p.picture}
              .closeLabel=${this._t("detail_close")}
              .glass=${cfg.glass_background !== false}
              .animated=${shouldAnimate(cfg.animation)}
              .onClosed=${this._onSheetClosed}
            >
              ${this._browseOpen ? this._renderBrowsePanel() : nothing}
            </m3-media-sheet>`
          : nothing}
      </div>
    `;
  }

  private _crumbTo(index: number): void {
    if (index >= this._browseCrumbs.length - 1) return;
    this._browseCrumbs = this._browseCrumbs.slice(0, index + 1);
    this._browseItems = [];
    void this._loadBrowseLevel();
  }

  private _renderPlayback(entity: { state: string }, attrs: Record<string, unknown>, name: string) {
    const features = (attrs.supported_features as number) ?? 0;
    const parsed = mediaInfoFromContentId(attrs.media_content_id);
    const rawTitle = (attrs.media_title as string) || parsed.title || name;
    const title = this._config?.strip_track_number === false ? rawTitle : stripTrackNumber(rawTitle);
    // Radio streams carry no artist; media_channel holds the station instead.
    const channel = attrs.media_channel as string | undefined;
    const artist = (attrs.media_artist as string | undefined) || parsed.artist || channel;
    const album = (attrs.media_album_name as string | undefined) || parsed.album;
    const year = attrs.media_year as number | string | undefined;
    // Third line: album, with the year appended when the integration has one.
    // For radio, where there is no album, the station name takes the slot —
    // but only if it is not already standing in as the artist line.
    const albumLine = album
      ? year
        ? `${album} · ${year}`
        : album
      : artist === channel
        ? undefined
        : channel;
    // One answer for both the drawing and the fallback: a picture the card
    // refuses to load is a picture it does not have, and the icon has to
    // stand in. Deciding the fallback on the raw attribute instead left an
    // empty box where the note belongs.
    const picture = cssUrl(mediaPicture(attrs));
    const duration = attrs.media_duration as number | undefined;
    // A tap on play/pause shows its answer at once: a Cast speaker takes a
    // second to report it, and the button sat still until then, then jumped.
    const pending = this._playPending;
    const isPlaying =
      pending && pending.from === entity.state && Date.now() < pending.until
        ? pending.playing
        : entity.state === "playing";
    const volume = (attrs.volume_level as number | undefined) ?? 0;
    const displayVolume = this._dragging ? (this._dragVolume ?? volume) : volume;
    const muted = !!attrs.is_volume_muted;

    // Play/pause is the row's state indicator. A player that cannot pause but
    // can stop (many streaming/radio sources) gets a stop glyph instead, so the
    // button never offers an action the player would reject.
    const canPause = (features & FEATURE.PAUSE) !== 0;
    const canStop = (features & FEATURE.STOP) !== 0;
    const hasPlayControl = (features & (FEATURE.PLAY | FEATURE.PAUSE | FEATURE.STOP)) !== 0;
    const stopsInsteadOfPausing = !canPause && canStop;
    const pauseIcon = stopsInsteadOfPausing ? "mdi:stop" : "mdi:pause";
    // A television says only "on", never whether its app plays: the button
    // toggles, as the remote's own key does, and says so.
    const playStateUnknown = entity.state === "on" && canPause && (features & FEATURE.PLAY) !== 0;
    const playIcon = playStateUnknown ? "mdi:play-pause" : "mdi:play";
    const playAction = playStateUnknown
      ? "media_play_pause"
      : isPlaying
        ? stopsInsteadOfPausing
          ? "media_stop"
          : "media_pause"
        : "media_play";
    const playLabel: TranslationKey = isPlaying
      ? stopsInsteadOfPausing
        ? "media_stop"
        : "media_pause"
      : "media_play";
    const repeatOn = !!attrs.repeat && attrs.repeat !== "off";
    // While scrubbing the clock must follow the handle, not the player.
    const shownPosition =
      this._seeking && this._seekPosition !== undefined ? this._seekPosition : this._displayPosition;

    // Folded (collapsible): the mini row, with the chevron to open it again.
    const layout = this._fold.folded ? "mini" : (this._config?.playing_layout ?? "full");
    if (layout !== "full") {
      const extras = resolveCompactExtras(this._config, this._fold.folded);
      const steps = this._volumeActions;
      const hasVolumeWave =
        extras.showVolume &&
        !steps.down &&
        !steps.up &&
        (features & FEATURE.VOLUME_SET) !== 0;
      this._syncWaveAnimation(
        hasVolumeWave && isPlaying && !muted && displayVolume > 0 && !this._reducedMotion,
      );
      return this._renderPlayingCompact({
        mini: layout === "mini",
        name,
        title,
        artist,
        picture,
        album: !!album,
        duration,
        position: shownPosition,
        features,
        isPlaying,
        hasPlayControl,
        pauseIcon,
        playIcon,
        playAction,
        playLabel,
        volume: displayVolume,
        muted,
        showDevice: extras.showDevice,
        showVolume: extras.showVolume,
      });
    }

    // The volume wave flows only while sound is actually coming out.
    this._syncWaveAnimation(
      isPlaying && !muted && displayVolume > 0 && !this._reducedMotion,
    );

    // artwork_action: output — the cover opens the speaker list.
    const artOutput = this._config?.artwork_action === "output" && !!this._outputMode;
    // style: cassette (#97): the cassette takes the cover's and the titles' place.
    const cassette = this._config?.style === "cassette";
    // artwork_layout: top — Spotify's own: the cover large above, the title
    // and artist under it on one line each, sliding when they run long.
    const artTop = this._config?.artwork_layout === "top" && !!picture;

    return html`
      <div class="playback ${cassette ? "cassette-mode" : ""}">
        ${cassette
          ? this._renderCassetteTop(entity, attrs, name, { title, artist: artist ?? "", album: album ?? "", features })
          : html`<div class="playback-top ${artTop ? "art-top" : ""}">
          <div
            class="artwork ${picture ? "" : "fallback"} ${artOutput ? "tappable" : ""}"
            style=${picture ? `background-image: ${picture};` : ""}
            role=${artOutput ? "button" : nothing}
            tabindex=${artOutput ? "0" : nothing}
            aria-label=${artOutput ? this._t("media_output") : nothing}
            @click=${artOutput ? this._openOutputMenu : nothing}
            @keydown=${artOutput ? activateOnKey(this._openOutputMenu) : nothing}
          >
            ${!picture
              ? html`<ha-icon icon=${album ? "mdi:album" : "mdi:music-note"}></ha-icon>`
              : nothing}
          </div>
          <div class="meta">
            ${artTop
              ? html`<div class="meta-title slide-line"><span class="slide-text">${title}</span></div>`
              : html`<div class="meta-title">${title}</div>`}
            ${artist
              ? html`<div class="meta-artist">
                  <ha-icon icon=${artist === channel ? "mdi:radio-tower" : "mdi:account-music"}></ha-icon
                  >${artTop
                    ? html`<span class="slide-line"><span class="slide-text">${artist}</span></span>`
                    : html`<span>${artist}</span>`}
                </div>`
              : nothing}
            ${albumLine && !artTop
              ? html`<div class="meta-source">
                  <ha-icon icon="mdi:album"></ha-icon><span>${albumLine}</span>
                </div>`
              : nothing}
            ${this._renderMetaChips(attrs, name, !!album && !!year)}
          </div>
        </div>`}

        ${this._mediaLess
          ? nothing
          : html`<div class="progress">
          ${this._renderProgress(duration ?? 0, features)}
          <div class="progress-times">
            <span>${this._formatTime(shownPosition)}</span>
            ${duration
              ? html`<span
                  >${this._config?.time_display === "total"
                    ? this._formatTime(duration)
                    : `-${this._formatTime(Math.max(0, duration - shownPosition))}`}</span
                >`
              : html`<span class="live-chip">${this._t("media_live")}</span>`}
          </div>
        </div>`}

        <div class="transport-row">
          ${!cassette && this._config?.show_shuffle_repeat && features & FEATURE.SHUFFLE_SET
            ? html`
                <button
                  class="pill-toggle ${attrs.shuffle ? "active" : ""}"
                  aria-label=${this._t("media_shuffle")}
                  aria-pressed=${attrs.shuffle ? "true" : "false"}
                  @click=${(e: Event) => { this._pressMorph(e); this._callService("shuffle_set", { shuffle: !attrs.shuffle }); }}
                >
                  <ha-icon icon="mdi:shuffle-variant"></ha-icon>
                </button>
              `
            : nothing}
          ${features & FEATURE.PREVIOUS_TRACK
            ? html`
                <button
                  class="transport-btn"
                  aria-label=${this._t("media_previous")}
                  @click=${(e: Event) => { this._pressMorph(e); this._callService("media_previous_track"); }}
                >
                  <ha-icon icon="mdi:skip-previous"></ha-icon>
                </button>
              `
            : nothing}
          ${hasPlayControl
            ? html`
                <button
                  class="play-btn ${isPlaying ? "playing" : ""}"
                  aria-label=${this._t(playLabel)}
                  @click=${(e: Event) => { this._pressMorph(e); this._pressPlay(playAction, isPlaying); }}
                >
                  <span class="icon-stack">
                    <span class="icon-layer ${isPlaying ? "" : "swapped"}">
                      <ha-icon icon=${pauseIcon}></ha-icon>
                    </span>
                    <span class="icon-layer ${isPlaying ? "swapped" : ""}">
                      <ha-icon icon=${playIcon}></ha-icon>
                    </span>
                  </span>
                </button>
              `
            : nothing}
          ${features & FEATURE.NEXT_TRACK
            ? html`
                <button
                  class="transport-btn"
                  aria-label=${this._t("media_next")}
                  @click=${(e: Event) => { this._pressMorph(e); this._callService("media_next_track"); }}
                >
                  <ha-icon icon="mdi:skip-next"></ha-icon>
                </button>
              `
            : nothing}
          ${!cassette && this._config?.show_shuffle_repeat && features & FEATURE.REPEAT_SET
            ? html`
                <button
                  class="pill-toggle ${repeatOn ? "active" : ""}"
                  aria-label=${this._t("media_repeat")}
                  aria-pressed=${repeatOn ? "true" : "false"}
                  @click=${(e: Event) => {
                    this._pressMorph(e);
                    // off → all → one → off, matching HA's repeat modes.
                    const next =
                      attrs.repeat === "off" || !attrs.repeat
                        ? "all"
                        : attrs.repeat === "all"
                          ? "one"
                          : "off";
                    this._callService("repeat_set", { repeat: next });
                  }}
                >
                  <ha-icon icon=${attrs.repeat === "one" ? "mdi:repeat-once" : "mdi:repeat"}></ha-icon>
                </button>
              `
            : nothing}
          ${this._renderOutputButton()} ${this._renderCustomButtons("pill-toggle")}
        </div>

        ${this._renderVolumeRow(displayVolume, muted, features)}

        ${this._config?.show_source_select && attrs.source_list
          ? this._renderSourceSelect(attrs.source_list as string[], attrs.source as string | undefined)
          : nothing}

        ${cassette ? this._renderBrowseSheet(name, title, artist, picture, features) : this._renderBrowser(features)}
      </div>
    `;
  }

  // Device + source always; anything else only when the player actually
  // reports it. HA has no standard bitrate attribute — a few integrations add
  // media_bitrate, most do not, so that chip is usually absent by design.
  // Every transport button briefly pulls its corners in on tap. Driven by a
  // class rather than :active so the morph plays out for its full duration
  // even on a quick tap, where :active would already be gone.
  private _pressMorph = (e: Event): void => {
    const el = (e.currentTarget as HTMLElement) ?? null;
    if (!el || !shouldAnimate(this._config?.animation)) return;
    // An attribute, not a class: a render that rewrites `class` — the
    // button turning over at once — would wipe a class mid-press.
    el.dataset.pressed = "";
    // The transport buttons widen and spring back, pushing their neighbours.
    if (el.matches(".play-btn, .transport-btn")) pressPulse(el);
    // A timer per button: with one for all, a second button pressed at once
    // left the first in its pressed shape.
    window.clearTimeout(this._pressTimers.get(el));
    this._pressTimers.set(
      el,
      window.setTimeout(() => {
        delete el.dataset.pressed;
        this._pressTimers.delete(el);
      }, MEDIA_ICON_MORPH_MS),
    );
  };

  /**
   * The input or app. Android TV Remote reports a package as the app's name
   * ("org.smarttube.stable"): that becomes "SmartTube", and the remote
   * service, which says nothing about what plays, is left out.
   */
  private _sourceText(attrs: Record<string, unknown>, name: string): string | undefined {
    const source = (attrs.source as string | undefined) || (attrs.app_name as string | undefined);
    if (!source || source !== attrs.app_id || !source.includes(".") || /\s/.test(source)) return source;
    const app = tvApp({ state: "on", attributes: attrs });
    return app && app.name !== name ? app.name : undefined;
  }

  private _renderMetaChips(attrs: Record<string, unknown>, name: string, yearShown: boolean) {
    const source = this._sourceText(attrs, name);
    const extras = this._config?.meta_chips ?? [];
    const chips: { text: string; icon: string; accent?: boolean; href?: string }[] = [];

    if (this._config?.show_device_chip !== false) {
      chips.push({ text: name, icon: this._playerIcon, accent: true });
    }
    if (source && this._config?.show_source_chip !== false) {
      // Spotify: the chip opens what is playing in Spotify's own app.
      const href = spotifyLink(attrs.media_content_id, source);
      chips.push({ text: source, icon: href ? "mdi:spotify" : "mdi:music-box-outline", href });
    }

    if (extras.includes("track")) {
      const track = attrs.media_track as number | undefined;
      const total = attrs.media_playlist as string | number | undefined;
      if (typeof track === "number") {
        chips.push({
          text:
            typeof total === "number"
              ? this._tv("media_track_of", { n: track, total })
              : this._tv("media_track_no", { n: track }),
          icon: "mdi:pound",
        });
      }
    }
    // Skipped when the album line already carries it — the year appended to
    // "Violator · 1990" and a "1990" chip beside it is the same fact twice.
    if (extras.includes("year") && !yearShown) {
      const year = attrs.media_year as string | number | undefined;
      if (year) chips.push({ text: String(year), icon: "mdi:calendar" });
    }
    if (extras.includes("bitrate")) {
      const br = attrs.media_bitrate as string | number | undefined;
      if (br) chips.push({ text: `${br} kbit/s`, icon: "mdi:sine-wave" });
    }

    if (chips.length === 0) return nothing;
    return html`
      <div class="meta-chips">
        ${chips.map((c) =>
          c.href
            ? html`<a
                class="meta-chip link"
                href=${c.href}
                target=${c.href.startsWith("http") ? "_blank" : "_self"}
                rel="noopener noreferrer"
                title=${this._tv("media_open_in", { app: c.text })}
                @click=${(e: Event) => e.stopPropagation()}
                ><ha-icon icon=${c.icon}></ha-icon><span>${c.text}</span><ha-icon
                  class="link-icon"
                  icon="mdi:open-in-new"
                ></ha-icon
              ></a>`
            : html`
                <span class="meta-chip ${c.accent ? "accent" : ""}">
                  <ha-icon icon=${c.icon}></ha-icon><span>${c.text}</span>${c.accent ? this._renderMorePlayers() : nothing}
                </span>
              `,
        )}
      </div>
    `;
  }

  private _renderBrowser(features: number) {
    if (!this._canBrowse(features)) return nothing;

    const next = this._queueItems?.[0];
    const label = next
      ? this._tv("media_browse_next", { title: next.title })
      : this._t("media_browse_open");

    return html`
      <div class="browser">
        <button
          class="browse-toggle ${this._browseOpen ? "open" : ""}"
          aria-expanded=${this._browseOpen ? "true" : "false"}
          aria-label=${this._t("media_browse_toggle")}
          @click=${this._toggleBrowse}
        >
          <span class="browse-toggle-icon">
            <ha-icon icon=${next ? "mdi:playlist-music" : "mdi:music-box-multiple"}></ha-icon>
          </span>
          <span class="browse-toggle-label">${label}</span>
          <ha-icon class="browse-chevron" icon="mdi:chevron-down"></ha-icon>
        </button>
        ${this._browseOpen ? this._renderBrowsePanel() : nothing}
      </div>
    `;
  }

  private _renderBrowsePanel() {
    const showQueueTab = this._queueAvailable === true;
    return html`
      <div class="browse-panel">
        ${showQueueTab
          ? html`
              <div class="browse-tabs" role="tablist">
                ${(["queue", "library"] as const).map(
                  (tab) => html`
                    <button
                      class="browse-tab ${this._browseTab === tab ? "active" : ""}"
                      role="tab"
                      aria-selected=${this._browseTab === tab ? "true" : "false"}
                      @click=${() => (this._browseTab = tab)}
                    >
                      ${this._t(tab === "queue" ? "media_browse_tab_queue" : "media_browse_tab_library")}
                    </button>
                  `,
                )}
              </div>
            `
          : nothing}
        ${this._browseTab === "queue" && showQueueTab
          ? this._renderQueueList()
          : this._renderLibraryList()}
      </div>
    `;
  }

  private _renderQueueList() {
    const items = this._queueItems ?? [];
    return html`
      <div class="browse-list" style=${`max-height: ${this._browseHeight}px;`}>
        ${items.map(
          (item, i) => html`
            <button class="browse-row" @click=${() => this._playItem(item)}>
              <span class="browse-num">${i + 1}</span>
              <span class="browse-text">
                <span class="browse-title">${item.title}</span>
              </span>
            </button>
          `,
        )}
      </div>
    `;
  }

  private _renderLibraryList() {
    const crumbs = this._browseCrumbs;
    const shown = this._browseItems.slice(0, MEDIA_BROWSE_MAX_ROWS);
    const hidden = this._browseItems.length - shown.length;

    return html`
      ${crumbs.length > 1
        ? html`
            <div class="browse-crumbs">
              ${crumbs.map((c, i) =>
                i === crumbs.length - 1
                  ? html`<span class="crumb current">${c.title}</span>`
                  : html`<button class="crumb" @click=${() => this._crumbTo(i)}>${c.title}</button>
                      <ha-icon class="crumb-sep" icon="mdi:chevron-right"></ha-icon>`,
              )}
            </div>
          `
        : nothing}
      <div class="browse-list" style=${`max-height: ${this._browseHeight}px;`}>
        ${this._browseLoading
          ? // Skeleton rows: the list visibly takes shape. A spinner in this
            // spot reads as "something may be wrong" rather than "loading".
            Array.from(
              { length: MEDIA_BROWSE_SKELETON_ROWS },
              () => html`<div class="browse-row skeleton"><span class="sk-icon"></span><span class="sk-line"></span></div>`,
            )
          : this._browseError
            ? html`<div class="browse-note">${this._t("media_browse_error")}</div>`
            : shown.length === 0
              ? html`<div class="browse-note">${this._t("media_browse_empty")}</div>`
              : html`
                  ${shown.map((item) => {
                    // Hoisted out of the template: this list re-renders on
                    // every hass tick, and the thumbnail only needs checking
                    // once per item, not twice.
                    const thumb = cssUrl(item.thumbnail);
                    return html`
                      <button
                        class="browse-row"
                        aria-label=${this._tv(item.can_expand ? "media_browse_enter" : "media_browse_play", {
                          title: item.title,
                        })}
                        @click=${() => this._openItem(item)}
                      >
                        <span
                          class="browse-icon"
                          style=${thumb ? `background-image: ${thumb};` : ""}
                        >
                          ${thumb ? nothing : html`<ha-icon icon=${browseIcon(item)}></ha-icon>`}
                        </span>
                        <span class="browse-text">
                          <span class="browse-title">${item.title}</span>
                        </span>
                        ${item.can_expand
                          ? html`<ha-icon class="browse-arrow" icon="mdi:chevron-right"></ha-icon>`
                          : nothing}
                      </button>
                    `;
                  })}
                  ${hidden > 0
                    ? html`<div class="browse-note">${this._tv("media_browse_more", { n: hidden })}</div>`
                    : nothing}
                `}
      </div>
    `;
  }

  // Shared by the render and the animation frame so both draw the same wave.
  private _progressGeometry():
    | { d: string; trackStart: number; trackEnd: number; tipX: number; leadEnd: number }
    | undefined {
    const width = this._progressWidth;
    if (width <= 1) return undefined;
    const midY = MEDIA_PROGRESS_HEIGHT / 2;
    const trackEnd = width - MEDIA_PROGRESS_DOT_RADIUS;
    const duration = this._duration;

    // No duration: a short wave segment travels the bar instead of a position.
    if (duration <= 0) {
      const span = trackEnd * MEDIA_INDETERMINATE_FRACTION;
      const t = (Date.now() % MEDIA_INDETERMINATE_CYCLE_MS) / MEDIA_INDETERMINATE_CYCLE_MS;
      const from = t * (trackEnd + span) - span;
      const a = Math.max(0, from);
      const b = Math.min(trackEnd, from + span);
      // The track is interrupted around the travelling segment, the same way
      // a known position interrupts it after the tip. Drawn straight through,
      // the line crosses the wave on its own midline and reads as if the
      // animation were running behind the bar.
      return {
        // buildWavePath takes a WIDTH, not an end — passing `b` drew the
        // travelling segment from `a` for the length of the whole bar, so it
        // ran off the right edge and read as one long wave rather than a
        // short one moving along. The determinate call below starts at 0,
        // where the two happen to be the same number.
        d: b > a ? buildWavePath(a, b - a, this._progressAmplitude, MEDIA_PROGRESS_WAVELENGTH, this._progressPhase, midY) : "",
        leadEnd: Math.max(0, a - MEDIA_PROGRESS_GAP),
        trackStart: Math.min(trackEnd, b + MEDIA_PROGRESS_GAP),
        trackEnd,
        tipX: b,
      };
    }

    const pos =
      this._seeking && this._seekPosition !== undefined ? this._seekPosition : this._precisePosition;
    const pct = Math.min(1, Math.max(0, pos / duration));
    const tipX = pct * trackEnd;
    const activeEnd = Math.max(0, tipX);
    return {
      d:
        activeEnd > 1
          ? buildWavePath(0, activeEnd, this._progressAmplitude, MEDIA_PROGRESS_WAVELENGTH, this._progressPhase, midY)
          : "",
      // Nothing behind the tip: that stretch is the wave itself.
      leadEnd: 0,
      trackStart: Math.min(trackEnd, tipX + MEDIA_PROGRESS_GAP),
      trackEnd,
      tipX,
    };
  }

  private _renderProgress(duration: number, features: number) {
    const seekable = (features & FEATURE.SEEK) !== 0 && duration > 0;
    const width = this._progressWidth;
    const midY = MEDIA_PROGRESS_HEIGHT / 2;
    const geo = this._progressGeometry();
    const trackEnd = width - MEDIA_PROGRESS_DOT_RADIUS;

    const svg_ = svg`<svg
      class="progress-svg"
      viewBox="0 0 ${width} ${MEDIA_PROGRESS_HEIGHT}"
      preserveAspectRatio="none"
    >
      <line
        class="progress-track lead"
        x1="0"
        y1=${midY}
        x2=${geo?.leadEnd ?? 0}
        y2=${midY}
      ></line>
      <path class="progress-active" d=${geo?.d ?? ""} fill="none"></path>
      <line
        class="progress-track"
        x1=${geo?.trackStart ?? 0}
        y1=${midY}
        x2=${geo?.trackEnd ?? trackEnd}
        y2=${midY}
      ></line>
      <circle class="progress-dot" cx=${trackEnd} cy=${midY} r=${MEDIA_PROGRESS_DOT_RADIUS}></circle>
      ${this._seeking
        ? svg`<circle class="progress-handle" cx=${geo?.tipX ?? 0} cy=${midY} r=${MEDIA_PROGRESS_HANDLE_RADIUS}></circle>`
        : nothing}
    </svg>`;

    if (!seekable) {
      return html`<div class="progress-slider static">${svg_}</div>`;
    }
    const pos = this._seeking && this._seekPosition !== undefined ? this._seekPosition : this._displayPosition;
    return html`
      <div
        class="swiper progress-slider"
        role="slider"
        aria-label=${this._t("media_seek_label")}
        aria-valuemin="0"
        aria-valuemax=${Math.round(duration)}
        aria-valuenow=${Math.round(pos)}
        tabindex="0"
        @pointerdown=${this._seekPointer.down}
        @pointermove=${this._seekPointer.move}
        @pointerup=${this._seekPointer.up}
        @pointercancel=${this._seekPointer.cancel}
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        ${svg_}
      </div>
    `;
  }

  /**
   * The slider where the player can set its volume; two step buttons where it
   * can only step it, or where the card is given actions of its own for down
   * and up (#49) — a soundbar driven by IR scripts has no volume HA could set.
   */
  private _renderVolumeRow(volume: number, muted: boolean, features: number) {
    const cfg = this._config;
    if (!cfg || cfg.show_volume === false) return nothing;
    const steps = this._volumeActions;
    if (steps.down || steps.up) return this._renderVolumeSteps(muted, features, steps.down, steps.up);
    if (features & FEATURE.VOLUME_SET) return this._renderVolume(volume, muted, features);
    if (features & FEATURE.VOLUME_STEP) return this._renderVolumeSteps(muted, features);
    return nothing;
  }

  /** The volume steps of the player shown: the card's for its own entity, a `players` entry's for that one (#158). */
  private get _volumeActions(): { down?: HaActionConfig; up?: HaActionConfig } {
    return this._config ? volumeActionsFor<HaActionConfig>(this._config, this._eid) : {};
  }

  private _volumeStep(direction: "down" | "up", action: HaActionConfig | undefined): void {
    if (!this.hass || !this._config) return;
    if (!action) {
      this._callService(direction === "down" ? "volume_down" : "volume_up");
      return;
    }
    runHaAction(this.hass, action, {
      source: this,
      entityId: this._eid,
      fireMoreInfo: (id) => openEntityDetail(this, id ?? this._eid),
      navigate: (path) => navigateTo(this, path),
    });
  }

  private _renderMuteButton(muted: boolean, features: number) {
    if (!(features & FEATURE.VOLUME_MUTE)) return nothing;
    return html`
      <button
        class="mute-btn ${muted ? "active" : ""}"
        aria-label=${this._t(muted ? "media_unmute" : "media_mute")}
        aria-pressed=${muted ? "true" : "false"}
        @click=${() => this._callService("volume_mute", { is_volume_muted: !muted })}
      >
        <ha-icon icon=${muted ? "mdi:volume-off" : "mdi:volume-high"}></ha-icon>
      </button>
    `;
  }

  private _renderVolumeSteps(
    muted: boolean,
    features: number,
    down?: HaActionConfig,
    up?: HaActionConfig,
  ) {
    // With actions of its own, a button whose action is not set does nothing
    // rather than falling back to a service the player may not have.
    const custom = !!(down || up);
    const step = (direction: "down" | "up", action: HaActionConfig | undefined) => html`
      <button
        class="volume-step"
        aria-label=${this._t(direction === "down" ? "media_volume_down" : "media_volume_up")}
        ?disabled=${custom && !action}
        @click=${(e: Event) => {
          this._pressMorph(e);
          this._volumeStep(direction, action);
        }}
      >
        <ha-icon icon=${direction === "down" ? "mdi:volume-minus" : "mdi:volume-plus"}></ha-icon>
      </button>
    `;
    return html`
      <div class="volume-row">
        ${this._renderMuteButton(muted, features)}
        <div class="volume-steps" role="group" aria-label=${this._t("media_volume_label")}>
          ${step("down", down)} ${step("up", up)}
        </div>
      </div>
    `;
  }

  private _renderVolume(volume: number, muted: boolean, features: number) {
    const style = this._volumeStyle;
    const expressive = isExpressiveSlider(style);
    const amplitude = style === "wavy" ? MEDIA_VOLUME_AMPLITUDE : 0;
    // Muted shows an empty bar, until a drag brings the sound back.
    const position = muted && !this._dragging ? 0 : volume;
    // Same wavy form as the progress-card ("washing machine") bar: a visible
    // wave for the active portion, a gap, a straight track, and a round dot at
    // the end. Drawn at the measured pixel width so the dot stays circular.
    const width = this._volumeWidth;
    const waveHeight = this._volumeHeight;
    const midY = waveHeight / 2;
    const trackEndX = width - MEDIA_VOLUME_DOT_RADIUS;
    // Muted collapses the bar to empty (just track + end dot).
    const activeWidth = this._volumeActiveWidth();
    const hasActive = activeWidth > 1;
    const trackStartX = hasActive ? activeWidth + MEDIA_VOLUME_GAP : 0;
    const activePath = hasActive
      ? buildWavePath(0, activeWidth, amplitude, MEDIA_VOLUME_WAVELENGTH, this._wavePhase, midY)
      : "";
    return html`
      <div class="volume-row">
        ${style === "expressive_wide" ? nothing : this._renderMuteButton(muted, features)}
        <div
          class="swiper volume-slider ${expressive ? expressiveSliderClass(style, { held: this._dragging }) : ""}"
          style=${expressive ? `--x-pos: ${position};` : ""}
          role="slider"
          aria-label=${this._t("media_volume_label")}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${Math.round(volume * 100)}
          tabindex="0"
          @pointerdown=${this._volumePointer.down}
          @pointermove=${this._volumePointer.move}
          @pointerup=${this._volumePointer.up}
          @pointercancel=${this._volumePointer.cancel}
          @keydown=${this._handleVolumeKeydown}
          @touchstart=${stopSwipe}
          @touchmove=${stopSwipe}
          @touchend=${stopSwipe}
          @mousedown=${stopSwipe}
          @mousemove=${stopSwipe}
          @mouseup=${stopSwipe}
        >
          ${expressive
            ? renderExpressiveTrack({
                style,
                position,
                width,
                icon: position > 0 ? "mdi:volume-high" : "mdi:volume-off",
              })
            : html`
              <svg class="volume-svg" viewBox="0 0 ${width} ${waveHeight}" preserveAspectRatio="none">
                ${hasActive
                  ? svg`<path class="volume-active" d=${activePath} fill="none"></path>`
                  : nothing}
                ${trackEndX > trackStartX
                  ? svg`<line class="volume-track" x1=${trackStartX} y1=${midY} x2=${trackEndX} y2=${midY}></line>`
                  : nothing}
                <circle class="volume-dot" cx=${trackEndX} cy=${midY} r=${MEDIA_VOLUME_DOT_RADIUS}></circle>
              </svg>
              `}
        </div>
      </div>
    `;
  }

  private _renderSourceSelect(sources: string[], current: string | undefined) {
    return html`
      <div
        class="swiper source-row"
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        ${sources.map(
          (s) => html`
            <button
              class="source-pill ${s === current ? "active" : ""}"
              @click=${() => this._callService("select_source", { source: s })}
            >
              ${s}
            </button>
          `,
        )}
      </div>
    `;
  }

  static styles = [
    cardFoldStyles,
    glassCardStyles,
    expressiveSliderStyles,
    css`
      /* The fold's chevron over the full player, top right. */
      .fold-corner {
        position: absolute;
        top: 12px;
        right: 12px;
        z-index: 2;
      }
      .card-inner {
        position: relative;
      }

      .volume-only {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
      }

      .compact-row {
        display: flex;
        align-items: center;
        gap: 12px;
        cursor: pointer;
      }

      .compact-row:focus-visible {
        outline: 2px solid var(--mc-accent);
        outline-offset: 2px;
        border-radius: 8px;
      }

      .icon-swatch {
        flex-shrink: 0;
        width: 44px;
        height: 44px;
        border-radius: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--m3-icon-background, var(--m3p-icon-bg));
        color: var(--m3p-chip-fg, var(--m3p-icon-color-fg, var(--m3p-icon-color)));
      }

      /* icon_toggle: the icon is the power switch — a button, squared while
         on, round and quiet while off, as the light card's compact icon. */
      button.icon-swatch.icon-toggle {
        border: none;
        padding: 0;
        font: inherit;
        cursor: pointer;
        transition: border-radius 0.25s ease, opacity 0.25s ease;
      }
      button.icon-swatch.icon-toggle.is-off {
        border-radius: 20px;
        opacity: 0.6;
      }
      button.icon-swatch.icon-toggle:disabled {
        cursor: default;
      }

      .compact-text {
        flex: 1;
        min-width: 0;
      }

      .compact-name {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--m3p-text);
      }
      .compact-name > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* players (#125): the way into the switcher that needs no hold */
      .more-players {
        flex: none;
        min-width: 28px;
        height: 22px;
        padding: 0 7px;
        border: 0;
        border-radius: 11px;
        background: var(--mc-accent);
        color: var(--mc-ink, #1c1c1c);
        font: inherit;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 700;
        line-height: calc(22px * max(1, var(--m3-font-scale, 1)));
        cursor: pointer;
      }
      .meta-chip .more-players,
      .cp-device .more-players,
      .cassette-pill .more-players {
        height: 18px;
        min-width: 24px;
        margin-left: 2px;
        padding: 0 5px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        background: color-mix(in srgb, currentColor 22%, transparent);
        color: inherit;
      }
      .more-players.busy {
        display: inline-flex;
        align-items: center;
        gap: 1px;
        background: var(--mc-accent);
        color: var(--mc-ink, #1c1c1c);
      }
      .more-players ha-icon {
        --mdc-icon-size: 12px;
        display: inline-flex;
      }
      .more-players:focus-visible {
        outline: 2px solid var(--mc-accent);
        outline-offset: 2px;
      }

      .compact-status {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        opacity: max(0.65, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text);
      }

      .power-btn {
        flex-shrink: 0;
        width: 40px;
        height: 40px;
        border: none;
        border-radius: 16px;
        background: var(--m3p-power-btn-bg);
        color: var(--mc-accent-fg, var(--mc-accent));
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .playback {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .playback-top {
        display: flex;
        gap: 12px;
        align-items: center;
      }

      /* artwork_layout: top. The cover as wide as the card, or as a third of
         nearly half the screen's height where that is less, so the controls stay in view. */
      .playback-top.art-top {
        flex-direction: column;
        align-items: stretch;
        gap: 14px;
      }
      .playback-top.art-top .artwork {
        align-self: center;
        width: min(100%, 45vh);
        /* Narrower than the card (a short screen): the same gap above as
           at the sides. A margin's percentage is of the width. */
        margin-top: calc((100% - min(100%, 45vh)) / 2);
        height: auto;
        aspect-ratio: 1;
        border-radius: ${MEDIA_ARTWORK_RADIUS * 1.5}px;
      }
      .playback-top.art-top .meta-title {
        display: block;
        font-size: calc(20px * var(--m3-font-scale, 1));
        line-height: 1.3;
      }
      .playback-top.art-top .meta-artist {
        font-size: calc(15px * var(--m3-font-scale, 1));
      }
      .slide-line {
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .slide-line.scrolling {
        text-overflow: clip;
      }
      .slide-line.scrolling .slide-text {
        display: inline-block;
      }

      .artwork.tappable {
        cursor: pointer;
      }

      .artwork {
        flex-shrink: 0;
        width: var(--mc-artwork-size, ${MEDIA_ARTWORK_SIZE}px);
        height: var(--mc-artwork-size, ${MEDIA_ARTWORK_SIZE}px);
        border-radius: ${MEDIA_ARTWORK_RADIUS}px;
        background-color: var(--m3p-artwork-bg);
        background-size: cover;
        overflow: hidden;
        background-position: center;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--mc-accent-fg, var(--mc-accent));
      }

      .artwork ha-icon {
        --mdc-icon-size: 30px;
      }

      /* No cover: a soft accent gradient rather than a flat tint, so the
         placeholder reads as deliberate instead of unloaded. */
      .artwork.fallback {
        background-image: linear-gradient(
          145deg,
          color-mix(in srgb, var(--mc-accent) 34%, transparent),
          color-mix(in srgb, var(--mc-accent) 12%, transparent)
        );
      }

      .artwork.fallback ha-icon {
        --mdc-icon-size: 34px;
        opacity: 0.9;
      }

      .meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .meta-title {
        font-size: calc(16px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.25;
        color: var(--m3p-text);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .meta-artist,
      .meta-source {
        display: flex;
        align-items: center;
        gap: 5px;
        color: var(--m3p-secondary-text);
        min-width: 0;
      }

      .meta-artist span,
      .meta-source span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .meta-artist ha-icon,
      .meta-source ha-icon {
        flex-shrink: 0;
        --mdc-icon-size: 14px;
        opacity: 0.8;
      }

      .meta-artist {
        font-size: calc(13px * var(--m3-font-scale, 1));
        opacity: 0.75;
      }

      .meta-source {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.45, var(--m3-quiet-min, 0));
      }

      a.meta-chip.link {
        text-decoration: none;
        cursor: pointer;
      }
      .meta-chip .link-icon {
        --mdc-icon-size: 12px;
        opacity: 0.6;
      }

      .meta-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-top: 5px;
        /* The chip row must never widen the card past the meta column. */
        min-width: 0;
      }

      .meta-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: ${MEDIA_CHIP_HEIGHT}px;
        max-width: 100%;
        padding: 0 8px;
        border-radius: ${MEDIA_CHIP_RADIUS}px;
        background: var(--m3p-transport-btn-bg);
        color: var(--m3p-secondary-text);
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        min-width: 0;
      }

      .meta-chip.accent {
        background: var(--m3p-icon-bg);
        color: var(--mc-chip-fg, var(--mc-accent));
      }

      .meta-chip ha-icon {
        flex-shrink: 0;
        --mdc-icon-size: 13px;
      }

      .meta-chip span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .progress {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .cp {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .cp-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .cp-art {
        flex-shrink: 0;
        width: ${MEDIA_COMPACT_ARTWORK_SIZE}px;
        height: ${MEDIA_COMPACT_ARTWORK_SIZE}px;
        margin-right: 4px;
        border-radius: ${MEDIA_COMPACT_ARTWORK_RADIUS}px;
        background-color: var(--m3p-artwork-bg);
        background-size: cover;
        background-position: center;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--mc-accent-fg, var(--mc-accent));
        cursor: pointer;
        outline: none;
      }

      .cp-art:focus-visible {
        outline: 2px solid var(--mc-accent);
        outline-offset: 2px;
      }

      .cp-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
        cursor: pointer;
      }

      .cp-device {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        line-height: 1.2;
        color: var(--mc-accent-fg, var(--mc-accent));
      }

      .cp-device ha-icon {
        flex-shrink: 0;
        --mdc-icon-size: 12px;
      }

      .cp-device span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .cp-title,
      .cp-artist {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: var(--m3p-text);
      }

      .cp-title {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.25;
      }

      /* Beside the 56px cover there is room for two title lines over the
         artist; a phone needs them. The mini layout keeps one, for its bar. */
      .cp:not(.mini) .cp-title {
        white-space: normal;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow-wrap: anywhere;
      }

      .cp {
        container-type: inline-size;
      }

      .cp-artist {
        font-size: calc(13px * var(--m3-font-scale, 1));
        opacity: 0.75;
      }

      .cp-bar {
        position: relative;
        height: ${MEDIA_COMPACT_BAR_HEIGHT}px;
        margin-top: 6px;
        border-radius: ${MEDIA_COMPACT_BAR_HEIGHT / 2}px;
        background: color-mix(in srgb, var(--m3p-text) 14%, transparent);
        overflow: hidden;
      }

      .cp-bar i {
        position: absolute;
        inset: 0 auto 0 0;
        border-radius: inherit;
        background: var(--mc-accent);
        transition: width 1s linear;
      }

      .card-inner.no-animations .cp-bar i {
        transition: none;
      }

      .cp .transport-btn,
      .cp .pill-toggle {
        width: ${MEDIA_PILL_BTN_SIZE}px;
        height: ${MEDIA_PILL_BTN_SIZE}px;
        border-radius: ${MEDIA_PILL_BTN_RADIUS}px;
      }

      .cp .transport-btn ha-icon {
        --mdc-icon-size: ${MEDIA_PILL_ICON_SIZE + 2}px;
      }

      .cp .play-btn {
        width: ${MEDIA_COMPACT_PLAY_SIZE}px;
        height: ${MEDIA_COMPACT_PLAY_SIZE}px;
        border-radius: ${MEDIA_COMPACT_PLAY_SIZE / 2}px;
      }

      .cp .play-btn.playing {
        border-radius: ${MEDIA_COMPACT_PLAY_RADIUS_PLAYING}px;
      }

      .cp .play-btn ha-icon {
        --mdc-icon-size: 24px;
      }

      .cp-progress {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .cp-progress .progress-slider {
        flex: 1;
        min-width: 0;
      }

      .cp-time {
        flex-shrink: 0;
        min-width: 28px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.55, var(--m3-quiet-min, 0));
        color: var(--m3p-text);
        font-variant-numeric: tabular-nums;
      }

      .cp-time.end {
        text-align: right;
      }

      .cp .volume-row {
        gap: 6px;
      }

      .cp .mute-btn {
        width: ${MEDIA_COMPACT_VOLUME_HEIGHT}px;
        height: ${MEDIA_COMPACT_VOLUME_HEIGHT}px;
        border-radius: ${MEDIA_COMPACT_VOLUME_HEIGHT / 2}px;
      }

      .cp .mute-btn.active {
        border-radius: ${MEDIA_COMPACT_MUTE_RADIUS_ACTIVE}px;
      }

      .cp .mute-btn ha-icon,
      .cp .volume-step ha-icon {
        --mdc-icon-size: 18px;
      }

      .cp .volume-step {
        height: ${MEDIA_COMPACT_VOLUME_HEIGHT}px;
        border-radius: ${MEDIA_COMPACT_VOLUME_HEIGHT / 2}px;
      }

      .cp .volume-slider {
        height: ${MEDIA_COMPACT_VOLUME_HEIGHT}px;
      }

      .cp .volume-slider.x-slider {
        --x-track-h: 12px;
        --x-track-r: 6px;
        --x-handle-h: 28px;
      }

      .cp .volume-slider.wide {
        height: ${MEDIA_COMPACT_VOLUME_WIDE_HEIGHT}px;
        --x-track-h: 28px;
        --x-track-r: 10px;
        --x-handle-h: ${MEDIA_COMPACT_VOLUME_WIDE_HEIGHT}px;
      }

      .cp .volume-slider .x-icon {
        --mdc-icon-size: 18px;
      }

      .cp .volume-active,
      .cp .volume-track {
        stroke-width: ${MEDIA_PROGRESS_STROKE}px;
      }

      /* In the sheet the list is as long as the sheet lets it be; the sheet
         scrolls, not a box inside it. */
      m3-media-sheet .browse-list {
        max-height: none !important;
      }

      m3-media-sheet .browse-panel {
        margin-top: 0;
      }

      .progress-slider {
        width: 100%;
        height: ${MEDIA_PROGRESS_HEIGHT}px;
        cursor: pointer;
        touch-action: ${unsafeCSS(SLIDER_TOUCH_ACTION)};
        outline: none;
      }

      .progress-slider.static {
        cursor: default;
      }

      .progress-slider:focus-visible {
        outline: 2px solid var(--mc-accent);
        outline-offset: 2px;
        border-radius: 8px;
      }

      .progress-svg {
        display: block;
        width: 100%;
        height: 100%;
        overflow: visible;
      }

      .progress-active {
        stroke: var(--mc-accent);
        stroke-width: ${MEDIA_PROGRESS_STROKE}px;
        stroke-linecap: round;
        fill: none;
      }

      .progress-dot {
        fill: var(--mc-accent);
      }

      .live-chip {
        padding: 1px 7px;
        border-radius: 8px;
        background: var(--m3p-icon-bg);
        color: var(--mc-chip-fg, var(--mc-accent));
        font-weight: 600;
        letter-spacing: 0.04em;
      }

      .progress-track {
        stroke: color-mix(in srgb, var(--primary-text-color) 16%, var(--ha-card-background, var(--card-background-color)));
        stroke-width: ${MEDIA_PROGRESS_STROKE}px;
        stroke-linecap: round;
      }

      .progress-dot {
        fill: var(--mc-accent);
      }

      .progress-handle {
        fill: var(--mc-accent);
        stroke: var(--card-background-color, #1c1c1c);
        stroke-width: 2px;
      }

      /* Tap morph: corners pull in, then settle back. */
      .transport-btn[data-pressed],
      .play-btn[data-pressed],
      .pill-toggle[data-pressed],
      .mute-btn[data-pressed] {
        border-radius: ${MEDIA_PRESS_RADIUS}px;
      }

      .transport-btn,
      .pill-toggle,
      .mute-btn {
        transition:
          border-radius ${MEDIA_ICON_MORPH_MS}ms ${EASING},
          background-color ${MEDIA_ACCENT_FADE_MS}ms ease,
          color ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .progress-times {
        display: flex;
        justify-content: space-between;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.55, var(--m3-quiet-min, 0));
        color: var(--m3p-text);
      }

      .transport-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
      }

      .transport-btn {
        flex-shrink: 0;
        width: ${MEDIA_TRANSPORT_BTN_SIZE}px;
        height: ${MEDIA_TRANSPORT_BTN_SIZE}px;
        border: none;
        border-radius: ${MEDIA_TRANSPORT_BTN_RADIUS}px;
        background: var(--m3p-transport-btn-bg);
        /* 90% of the text color rather than a literal rgba(255,255,255,.9):
           the reference design is dark-theme, this reads correctly in both. */
        color: color-mix(in srgb, var(--m3p-text) 90%, transparent);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .play-btn {
        flex-shrink: 0;
        width: ${MEDIA_PLAY_BTN_SIZE}px;
        height: ${MEDIA_PLAY_BTN_SIZE}px;
        border: none;
        /* Paused is a full circle; playing morphs to a squircle. The button
           is the transport row's state indicator, so the shape carries it. */
        border-radius: ${MEDIA_PLAY_BTN_RADIUS_PAUSED}px;
        background: var(--mc-accent);
        /* Dark ink on a filled accent, same value as todo/time/counter — the
           suite's accents are all light pastels, so a fixed dark glyph is
           readable in either theme where white would not be. */
        color: var(--mc-ink, #1c1c1c);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition:
          border-radius ${MEDIA_ICON_MORPH_MS}ms ${EASING},
          background-color ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .play-btn.playing {
        border-radius: ${MEDIA_PLAY_BTN_RADIUS_PLAYING}px;
      }

      /* The tap morph over either state's shape: after the playing rule, or
         a press while playing — and a press that starts playing, which
         turns the button over at once — would show no morph at all. */
      .play-btn[data-pressed],
      .cp .play-btn[data-pressed] {
        border-radius: ${MEDIA_PRESS_RADIUS}px;
      }

      .play-btn ha-icon {
        --mdc-icon-size: ${MEDIA_PLAY_ICON_SIZE}px;
      }

      .transport-btn ha-icon {
        --mdc-icon-size: ${MEDIA_TRANSPORT_ICON_SIZE}px;
      }

      .pill-toggle ha-icon {
        --mdc-icon-size: ${MEDIA_PILL_ICON_SIZE}px;
      }

      /* Both glyphs sit stacked so the swap cross-fades without a layout
         jump — the outgoing one shrinks out, the incoming one scales in. */
      .icon-stack {
        position: relative;
        width: ${MEDIA_PLAY_ICON_SIZE}px;
        height: ${MEDIA_PLAY_ICON_SIZE}px;
      }

      .icon-layer {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        opacity: 1;
        transform: scale(1);
        transition:
          opacity ${MEDIA_ICON_MORPH_MS}ms ${EASING},
          transform ${MEDIA_ICON_MORPH_MS}ms ${EASING};
      }

      .icon-layer.swapped {
        opacity: 0;
        transform: scale(0.8);
      }

      .card-inner.no-animations .icon-layer {
        transition: none;
      }

      .card-inner.no-animations .play-btn {
        transition: none;
      }

      /* style: cassette (#97) ------------------------------------------- */
      .cassette-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-width: 0;
      }
      .cassette-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        height: 32px;
        padding: 0 14px 0 10px;
        border-radius: 16px;
        background: var(--m3p-pill-active-bg);
        color: var(--m3p-text);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        transition: background-color 0.5s ease;
      }
      .cassette-pill ha-icon {
        --mdc-icon-size: 18px;
        color: var(--mc-accent-fg, var(--mc-accent));
        flex-shrink: 0;
      }
      .cassette-pill span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .cassette-head-actions {
        display: inline-flex;
        gap: 8px;
        flex-shrink: 0;
      }
      .round-btn {
        width: 40px;
        height: 40px;
        border-radius: 20px;
        border: 1px solid color-mix(in srgb, var(--m3p-text) 18%, transparent);
        background: transparent;
        color: color-mix(in srgb, var(--m3p-text) 80%, transparent);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: border-radius 0.25s ease, background-color 0.25s ease;
      }
      .round-btn ha-icon {
        --mdc-icon-size: 20px;
      }
      .round-btn.active {
        background: var(--mc-accent);
        border-color: transparent;
        border-radius: 12px;
        color: var(--mc-ink, #1c1c1c);
      }
      .round-btn:focus-visible,
      m3-cassette:focus-visible {
        outline: 2px solid var(--mc-accent);
        outline-offset: 2px;
      }
      m3-cassette {
        cursor: pointer;
        border-radius: 20px;
        -webkit-tap-highlight-color: transparent;
      }
      .cassette-mode {
        gap: var(--m3-card-gap, 12px);
      }
      /* Previous and next lean into the play button: round outside, tight
         inside, as the Expressive media controls draw them. */
      .cassette-mode .transport-row > .transport-btn:first-child {
        width: 64px;
        border-radius: 28px 12px 12px 28px;
      }
      .cassette-mode .play-btn + .transport-btn {
        width: 64px;
        border-radius: 12px 28px 28px 12px;
      }
      .cassette-idle {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
      }
      .cassette-idle m3-cassette {
        opacity: 0.72;
      }
      .cassette-idle.unavailable m3-cassette {
        filter: grayscale(1);
      }

      .pill-toggle {
        flex-shrink: 0;
        width: ${MEDIA_PILL_BTN_SIZE}px;
        height: ${MEDIA_PILL_BTN_SIZE}px;
        border: none;
        border-radius: ${MEDIA_PILL_BTN_RADIUS}px;
        background: var(--m3p-transport-btn-bg);
        color: color-mix(in srgb, var(--m3p-text) 75%, transparent);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      /* Active fills with the accent, so the glyph flips to dark ink — the
         same pairing as the play button. */
      .pill-toggle.active {
        background: var(--mc-accent);
        color: var(--mc-ink, #1c1c1c);
      }

      .volume-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .mute-btn {
        flex-shrink: 0;
        height: ${MEDIA_MUTE_BTN_HEIGHT}px;
        width: ${MEDIA_MUTE_BTN_HEIGHT}px;
        border: none;
        border-radius: 20px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-secondary-text);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: border-radius 300ms ${EASING};
      }

      .mute-btn.active {
        border-radius: 12px;
        background: var(--m3p-mute-active-bg);
        color: var(--mc-accent-fg, var(--mc-accent));
      }

      .card-inner.no-animations .mute-btn {
        transition: none;
      }

      .volume-steps {
        flex: 1;
        display: flex;
        gap: 8px;
      }

      .volume-step {
        flex: 1;
        height: ${MEDIA_MUTE_BTN_HEIGHT}px;
        border: none;
        border-radius: 20px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-text);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        font: inherit;
        transition:
          border-radius ${MEDIA_ICON_MORPH_MS}ms ${EASING},
          background-color ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .volume-step[data-pressed] {
        border-radius: ${MEDIA_PRESS_RADIUS}px;
      }

      .volume-step:disabled {
        opacity: 0.38;
        cursor: default;
      }

      .card-inner.no-animations .volume-step {
        transition: none;
      }

      .volume-slider {
        flex: 1;
        height: ${MEDIA_VOLUME_WAVE_HEIGHT}px;
        cursor: pointer;
        touch-action: ${unsafeCSS(SLIDER_TOUCH_ACTION)};
        outline: none;
      }

      .volume-slider.wide {
        height: ${MEDIA_VOLUME_WIDE_HEIGHT}px;
      }

      .volume-slider:focus-visible {
        outline: 2px solid var(--mc-accent);
        outline-offset: 2px;
        border-radius: 8px;
      }

      .volume-svg {
        display: block;
        width: 100%;
        height: 100%;
        overflow: visible;
      }

      .volume-active {
        stroke: var(--mc-accent);
        stroke-width: 6px;
        stroke-linecap: round;
      }

      .volume-track {
        stroke: color-mix(in srgb, var(--primary-text-color) 16%, var(--ha-card-background, var(--card-background-color)));
        stroke-width: 6px;
        stroke-linecap: round;
      }

      .volume-dot {
        fill: var(--mc-accent);
      }

      /* ---- Browser (Warteschlange + Bibliothek) ---- */
      .browser {
        display: flex;
        flex-direction: column;
        gap: 8px;
        /* Scrolled to the top of a sheet: clear of its faded edge. */
        scroll-margin-top: ${DETAIL_SHEET_SCROLL_FADE}px;
      }

      .browse-toggle {
        font: inherit;
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        height: ${MEDIA_BROWSE_TOGGLE_HEIGHT}px;
        padding: 0 12px;
        border: none;
        border-radius: ${MEDIA_BROWSE_TOGGLE_RADIUS}px;
        background: var(--m3p-transport-btn-bg);
        color: var(--m3p-text);
        cursor: pointer;
        text-align: left;
        transition:
          border-radius ${MEDIA_ICON_MORPH_MS}ms ${EASING},
          background-color ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .browse-toggle.open {
        border-radius: ${MEDIA_BROWSE_TAB_RADIUS_ACTIVE}px;
      }

      .card-inner.no-animations .browse-toggle,
      .card-inner.no-animations .browse-chevron,
      .card-inner.no-animations .browse-tab {
        transition: none;
      }

      .browse-toggle-icon {
        flex-shrink: 0;
        width: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        height: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        border-radius: ${MEDIA_BROWSE_ROW_ICON_RADIUS}px;
        background: var(--m3-icon-background, var(--m3p-icon-bg));
        color: var(--mc-accent-fg, var(--mc-accent));
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .browse-toggle-icon ha-icon {
        --mdc-icon-size: 18px;
      }

      .browse-toggle-label {
        flex: 1;
        min-width: 0;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .browse-chevron {
        flex-shrink: 0;
        --mdc-icon-size: 20px;
        color: var(--m3p-secondary-text);
        transition: transform ${MEDIA_ICON_MORPH_MS}ms ${EASING};
      }

      .browse-toggle.open .browse-chevron {
        transform: rotate(180deg);
      }

      .browse-panel {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .browse-tabs {
        display: flex;
        gap: 6px;
      }

      .browse-tab {
        height: ${MEDIA_BROWSE_TAB_HEIGHT}px;
        padding: 0 14px;
        border: none;
        border-radius: ${MEDIA_BROWSE_TAB_RADIUS}px;
        background: var(--m3p-transport-btn-bg);
        color: var(--m3p-secondary-text);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        cursor: pointer;
        transition:
          border-radius ${MEDIA_ICON_MORPH_MS}ms ${EASING},
          background-color ${MEDIA_ACCENT_FADE_MS}ms ease,
          color ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .browse-tab.active {
        border-radius: ${MEDIA_BROWSE_TAB_RADIUS_ACTIVE}px;
        background: var(--mc-accent);
        color: var(--mc-ink, #1c1c1c);
      }

      .browse-crumbs {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 2px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text);
      }

      .crumb {
        border: none;
        background: none;
        padding: 2px 4px;
        font: inherit;
        color: var(--mc-accent-fg, var(--mc-accent));
        cursor: pointer;
        max-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .crumb.current {
        color: var(--m3p-secondary-text);
        cursor: default;
        font-weight: 600;
      }

      .crumb-sep {
        --mdc-icon-size: 14px;
        opacity: 0.5;
      }

      .browse-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        overflow-y: auto;
        scrollbar-width: thin;
        scrollbar-color: color-mix(in srgb, var(--primary-text-color) 30%, transparent) transparent;
        overscroll-behavior: contain;
      }

      .browse-row {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-shrink: 0;
        width: 100%;
        height: ${MEDIA_BROWSE_ROW_HEIGHT}px;
        padding: 0 10px;
        border: none;
        border-radius: ${MEDIA_BROWSE_ROW_RADIUS}px;
        background: var(--m3p-transport-btn-bg);
        color: var(--m3p-text);
        cursor: pointer;
        text-align: left;
      }

      .browse-row:hover {
        background: var(--m3p-pill-active-bg);
      }

      .browse-icon {
        flex-shrink: 0;
        width: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        height: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        border-radius: ${MEDIA_BROWSE_ROW_ICON_RADIUS}px;
        background: var(--m3p-icon-bg) center/cover no-repeat;
        color: var(--mc-accent-fg, var(--mc-accent));
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .browse-icon ha-icon {
        --mdc-icon-size: 18px;
      }

      .browse-num {
        flex-shrink: 0;
        width: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        height: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        border-radius: ${MEDIA_BROWSE_ROW_ICON_RADIUS}px;
        background: var(--m3p-icon-bg);
        color: var(--mc-chip-fg, var(--mc-accent));
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 700;
      }

      .browse-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .browse-title {
        font-size: calc(13px * var(--m3-font-scale, 1));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .browse-arrow {
        flex-shrink: 0;
        --mdc-icon-size: 18px;
        color: var(--m3p-secondary-text);
      }

      .browse-note {
        padding: 10px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text);
        text-align: center;
      }

      /* Skeletons statt Spinner: die Liste nimmt sichtbar Gestalt an. */
      .browse-row.skeleton {
        cursor: default;
        opacity: 0.5;
      }

      .sk-icon {
        width: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        height: ${MEDIA_BROWSE_ROW_ICON_SIZE}px;
        border-radius: ${MEDIA_BROWSE_ROW_ICON_RADIUS}px;
        background: var(--m3p-icon-bg);
        flex-shrink: 0;
      }

      .sk-line {
        height: 10px;
        border-radius: 5px;
        flex: 1;
        background: var(--m3p-icon-bg);
        animation: sk-pulse 1.4s ease-in-out infinite;
      }

      .card-inner.no-animations .sk-line {
        animation: none;
      }

      @keyframes sk-pulse {
        0%, 100% { opacity: 0.45; }
        50% { opacity: 0.9; }
      }

      /* The accent arrives as a CSS variable, so every property that consumes
         it cross-fades on a track change instead of snapping. SVG stroke and
         fill are transitionable, which is what keeps the waves from jumping. */
      .progress-active,
      .volume-active {
        transition: stroke ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .progress-dot,
      .progress-handle,
      .volume-dot {
        transition: fill ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .artwork,
      .icon-swatch,
      .browse-toggle-icon,
      .browse-icon,
      .browse-num,
      .meta-chip,
      .live-chip,
      .crumb,
      .browse-row {
        transition:
          background-color ${MEDIA_ACCENT_FADE_MS}ms ease,
          color ${MEDIA_ACCENT_FADE_MS}ms ease;
      }

      .card-inner.no-animations .progress-active,
      .card-inner.no-animations .volume-active,
      .card-inner.no-animations .progress-dot,
      .card-inner.no-animations .volume-dot,
      .card-inner.no-animations .artwork,
      .card-inner.no-animations .meta-chip,
      .card-inner.no-animations .browse-row {
        transition: none;
      }

      .source-row {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        padding-bottom: 2px;
      }

      .source-pill {
        flex-shrink: 0;
        height: 30px;
        padding: 0 12px;
        border: none;
        border-radius: 15px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-text);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-family: inherit;
        cursor: pointer;
        transition: border-radius 300ms ${EASING};
      }

      .source-pill.active {
        background: var(--m3p-source-active-bg);
        color: var(--mc-accent-fg, var(--mc-accent));
        border-radius: 12px;
      }

      .card-inner.no-animations .source-pill {
        transition: none;
      }

      .card-inner {
        container-type: inline-size;
      }
      /* The chevron lies over the top right corner: the title ends before it. */
      .card-inner:has(.fold-corner) .playback-top:not(.art-top) .meta-title {
        padding-right: 28px;
      }

      /* A narrow card (a phone, a half-width column) gives the title the
         room the buttons can spare. */
      @container (max-width: 360px) {
        .card-inner .cp-row {
          gap: 4px;
        }
        .card-inner .cp .transport-btn,
        .card-inner .cp .pill-toggle {
          width: 36px;
          height: 36px;
        }
        .card-inner .cp .play-btn {
          width: 44px;
          height: 44px;
        }
        .card-inner .cp-art {
          margin-right: 6px;
        }
      }
      /* A half column on a phone: the buttons go under the title. */
      @container (max-width: 260px) {
        .card-inner .cp-row {
          flex-wrap: wrap;
          justify-content: center;
          row-gap: 8px;
        }
        .card-inner .cp-row .cp-text {
          flex: 1 1 calc(100% - 70px);
        }
        .card-inner .playback-top:not(.art-top) {
          gap: 10px;
        }
        .card-inner .playback-top:not(.art-top) .artwork {
          width: 56px;
          height: 56px;
        }
        .card-inner .transport-row {
          gap: 4px;
          flex-wrap: wrap;
        }
        .card-inner .transport-row .transport-btn,
        .card-inner .transport-row .pill-toggle {
          width: 40px;
          height: 40px;
        }
        .card-inner .transport-row .play-btn {
          width: 52px;
          height: 52px;
        }
      }

      /* Safari gained color-mix() in 16.2, and an iPod touch 7 or an iPad Air 2
         stops at iOS 15. A plain declaration before each mix cannot serve as the
         fallback: every one of them contains var(), which defers the check until
         after substitution, where failure yields unset rather than the previous
         declaration — the tint did not fade, the fill disappeared entirely. This
         block is the one those browsers alone can see; the tint is what it gives
         up. Backticks are not allowed in here: this is a css template literal. */
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .mute-btn {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .source-pill {
          background: var(--ha-card-background, var(--card-background-color));
        }
      }
      `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-media-card": M3MediaCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-media-card",
  name: "M3 Media Card",
  description: "Control for media players with cover colours, progress and a volume slider.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
