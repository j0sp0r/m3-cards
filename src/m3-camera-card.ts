import { live } from "lit/directives/live.js";
import { TINT } from "./shared/tokens";
import { uses12Hour } from "./shared/ha-time";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { stateRadius } from "./shared/state-shape";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import { keyed } from "lit/directives/keyed.js";
import type {
  CameraActionConfig,
  HaActionConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3CameraCardConfig,
} from "./types";
import {
  CARD_VERSION,
  CAMERA_BATTERY_LOW,
  CAMERA_DEFAULT_ICON,
  CAMERA_DOOR_FEEDBACK_MS,
  CAMERA_DOOR_OPENING_MAX_MS,
  CAMERA_DOOR_OPENING_MIN_MS,
  CAMERA_DOOR_SPRING_EASING,
  CAMERA_DOOR_CLOSING_MS,
  CAMERA_LIVE_LINGER_MAX_MS,
  CAMERA_PENDING_MAX_MS,
  CAMERA_IMAGE_SOFT_FAILURES,
  CAMERA_STILL_SILENT_MS,
  CAMERA_STILL_TIMEOUT_MS,
  CAMERA_BOOT_MS,
  CAMERA_MOVE_HOLD_MS,
  CAMERA_MOVE_PRESS_MS,
  CAMERA_MOVE_SLOP_PX,
  CAMERA_RING_TALK_CHECK_MS,
  CAMERA_MOVE_REPEAT_MS,
  CAMERA_NOTICE_MS,
  CAMERA_THUMB_EVERY_MS,
  CAMERA_THUMB_WIDTH,
  CAMERA_SLIDE_HANDLE,
  CAMERA_SLIDE_HEIGHT,
  CAMERA_SLIDE_PAD,
  CAMERA_SLIDE_SPRING_MS,
  CAMERA_SLIDE_THRESHOLD,
  CAMERA_MAX_ICON_BUTTONS,
  CAMERA_MOTION_COLOR,
  CAMERA_PACKAGE_COLOR,
  CAMERA_PERSON_COLOR,
  CAMERA_RING_COLOR,
  CAMERA_STAGE_RADIUS,
  CAMERA_FULLSCREEN_SWITCH_MS,
  DEFAULT_CAMERA_EVENTS_HOURS,
  DEFAULT_CAMERA_LIVE_IDLE_S,
  DEFAULT_CAMERA_MAX_EVENTS,
  DEFAULT_CAMERA_RADIUS,
  DEFAULT_CAMERA_RING_TIMEOUT_S,
  DEFAULT_CAMERA_SNAPSHOT_REFRESH_S,
  APPLIANCE_PILL_HEIGHT,
  APPLIANCE_PILL_RADIUS,
  STATUS_PILL_TINT,
  resolveCornerRadius,
} from "./const";
import { buildCssVars, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintOn, tintInk } from "./shared/color-config";
import { homePath, readCollapsed, writeCollapsed, type CollapseTarget } from "./shared/collapse-state";
import { foldEaseMs, easeFoldHeight, foldArrowStyles, renderFoldArrow } from "./shared/fold-arrow";
import { foldLine, foldMark, midSentence } from "./shared/folded-row";
import { ScrollReveal } from "./shared/scroll-reveal";
import { loadingIndicatorStyles, renderLoadingIndicator } from "./shared/loading-indicator";
import { sinceParts } from "./shared/appliance";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { shouldAnimate, STANDARD_EASING } from "./shared/animation";
import { swipeProgress } from "./shared/checkin";
import { stopSwipe } from "./shared/swipe";
import { localize, type TranslationKey, localizeCount } from "./localize";
import { TemplatedCard } from "./shared/templated-card";
import { hassChangeMatters } from "./shared/should-update";
import { handleAction, navigateTo, safeActionUrl } from "./shared/actions";
import { openDropdownMenu } from "./shared/dropdown-menu";
import { showSnackbar } from "./shared/snackbar";
import { confirmDialogStyles, renderConfirmDialog, type ConfirmRequest } from "./shared/confirm-dialog";
import { syncDialogOpenState } from "./shared/popup-card";
import { ensureHaCardDefined } from "./shared/card-helpers";
import { openEntityDetail } from "./shared/entity-detail";
import { chipStateText } from "./shared/info-chips";
import {
  anyRunning,
  cameraDoors,
  cameraEntities,
  cameraSensors,
  eventEntities,
  initialCamera,
  normalizeCameras,
  presetLabels,
  type CameraDoor,
  type CameraEntry,
} from "./shared/camera-config";
import {
  currentDetection,
  eventFromChange,
  eventsFromHistory,
  fillEventTemplate,
  isEventClip,
  lastRingAt,
  mergeEvents,
  type CameraEvent,
  type CameraEventKind,
  type HistoryRow,
} from "./shared/camera-events";
import { findUnifiEventId, unifiConsole, type MediaNode } from "./shared/unifi-clips";
import { deviceSiblings } from "./shared/last-seen";
import { LiveController, imageRetryDelay, liveMode, playerShowsPicture, snapshotUrl } from "./shared/camera-stream";
import { panBy, toggleZoomAt, zoomAt, ZOOM_NONE, type ZoomState } from "./shared/zoom-pan";
import { errorNotice, errorReason, isConnectionLost } from "./shared/error-text";
import { opensInSheet, unfoldInSheet } from "./shared/expand-sheet";

console.info(
  `%c M3-CAMERA-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #6ba7dc; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #6ba7dc; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const KIND_ICON: Record<CameraEventKind, string> = {
  ring: "mdi:bell-ring-outline",
  door: "mdi:door-open",
  person: "mdi:account-outline",
  package: "mdi:package-variant-closed",
  motion: "mdi:run",
  other: "mdi:motion-sensor",
};

const KIND_COLOR: Record<CameraEventKind, string> = {
  ring: CAMERA_RING_COLOR,
  door: CAMERA_PERSON_COLOR,
  person: CAMERA_PERSON_COLOR,
  package: CAMERA_PACKAGE_COLOR,
  motion: CAMERA_MOTION_COLOR,
  other: CAMERA_MOTION_COLOR,
};

/** States of a feedback entity that mean "the door is open". */
const DOOR_OPEN_STATES = new Set(["on", "open", "unlocked", "opening", "unlocking"]);

/** States in which a custom button's `entity` counts as on. */
const ACTION_ON_STATES = new Set(["on", "open", "unlocked", "home", "playing"]);

/**
 * Cameras and doorbells, any vendor: a still at rest, live on demand, a ring
 * that takes the card over, and the day's events underneath. The logic lives
 * in shared/camera-config.ts, camera-events.ts and camera-stream.ts; this
 * file wires it to Home Assistant and draws it.
 */
/** A tapped event's clip: being looked up, ready to play, or not to be had. */
interface EventClip {
  title: string;
  url?: string;
  image?: boolean;
  failed?: boolean;
}

@customElement("m3-camera-card")
export class M3CameraCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _clip?: EventClip;
  /** A clip starts without sound: with it, a browser or the app may refuse to start it at all (#200). */
  @state() private _clipMuted = true;
  @state() private _config?: M3CameraCardConfig;
  @state() private _selected?: string;
  /** Bumped to fetch a new still. */
  @state() private _tick = 0;
  @state() private _now = Date.now();
  @state() private _live = false;
  /** The live view's sound; starts muted unless `live_audio: on` and a tap started it (#92). */
  @state() private _muted = true;
  @state() private _folded = false;
  /**
   * A button with an `entity`, pressed and waiting for that entity to change:
   * cameras take half a minute to turn their heads and switch off, and a
   * button that only changes colour at the end looks as if it did nothing.
   */
  @state() private _pending = new Map<string, { from: string | undefined; until: number }>();
  private _pendingTimer?: number;
  /** Each camera's last picture, small, for a switch or a camera that is off. */
  private _thumbs = new Map<string, string>();
  private _thumbSavedAt = new Map<string, number>();
  /** The power entity's state at the last update, so a switch-off can fold the card once. */
  private _lastPower?: string;
  @state() private _streamReady = false;
  @state() private _imgError = false;
  /** When the still on screen was taken (loaded), epoch ms. */
  @state() private _stillAt?: number;
  @state() private _events = new Map<string, CameraEvent[]>();
  @state() private _ringCamera?: string;
  @state() private _ringAt = 0;
  @state() private _overlay = false;
  /** The stage fills the screen: its button then leaves full screen (#85). */
  @state() private _inFullscreen = false;
  @state() private _talk = false;
  /** Until when each door (by its key) shows as opened without a feedback entity. */
  @state() private _doorUntil: Record<string, number> = {};
  /** The doors that are opening: tapped, and not yet reported open. */
  @state() private _doorOpening: ReadonlySet<string> = new Set();
  /** The door that just locked again: its lock snaps shut. */
  @state() private _doorClosing?: string;
  /** A drag in progress on a door slider's handle. */
  @state() private _slide?: { door: string; pointerId: number; startX: number; travel: number; progress: number; moved: boolean };
  /** The door slider whose lock nudges after a tap. */
  @state() private _slideNudge?: string;
  @state() private _confirm?: ConfirmRequest;
  @state() private _menuOpen = false;

  private _cameras: CameraEntry[] = [];
  private _controller = new LiveController((live, reason) => {
    // Stopping live: the player stays up until the fresh still has loaded
    // under it, so the picture never drops to an empty stage in between.
    // Best of all, the stream's last frame becomes the still at once, and a
    // fresh one replaces it only once it has loaded — a camera busy streaming
    // may well fail its snapshot just then.
    let froze = false;
    if (!live && this._live && this._streamPlaying) {
      const frame = this._grabFrame();
      if (frame) {
        this._frozen = frame;
        this._stillAt = Date.now();
        this._imgError = false;
        this._streamPlaying = false;
        froze = true;
      } else {
        this._lingering = true;
        if (this._lingerTimer !== undefined) window.clearTimeout(this._lingerTimer);
        this._lingerTimer = window.setTimeout(() => this._endLinger(), CAMERA_LIVE_LINGER_MAX_MS);
      }
    }
    // Sound only on a tap: a ring or motion starting live unmuted would be
    // refused by the browser's autoplay rules, and no picture would play.
    if (live && !this._live) this._muted = !(this._config?.live_audio === "on" && reason === "user");
    this._live = live;
    if (live) this._endLinger();
    else this._tick++;
    if (froze) this._preloadStill();
  }, DEFAULT_CAMERA_LIVE_IDLE_S * 1000);
  /** The stream's last frame, shown as the still until a fresh one has loaded. */
  @state() private _frozen?: string;
  /** The live player shows a picture; until then the still stays on top. */
  @state() private _streamPlaying = false;
  /** Live has stopped, and the player waits for the new still to load under it. */
  @state() private _lingering = false;
  private _lingerTimer?: number;
  private _playWatch?: number;
  private _historyLoaded = new Set<string>();
  private _historyLoading = new Set<string>();
  /** The ring each camera last acted on, so a ring is handled once. */
  private _handledRing = new Map<string, number>();
  private _handledDetection = new Map<string, number>();
  private _ignoredAt = 0;
  private _imgFailures = 0;
  /** When the current still was asked for, to tell a busy camera from a silent one. */
  private _stillAskedAt = Date.now();
  /** The selected camera has delivered a picture since it was chosen. */
  @state() private _everLoaded = false;
  /** The last failure took as long as a camera that does not answer at all. */
  @state() private _slowFail = false;
  private _refreshTimer?: number;
  private _clockTimer?: number;
  private _ringTimer?: number;
  private _retryTimer?: number;
  private _doorTimers = new Map<string, number>();
  private _openingTimers = new Map<string, number>();
  private _closingTimer?: number;
  private _lastDoorPhase = new Map<string, string>();
  private _observer?: IntersectionObserver;
  private _onScreen = true;
  private _tabVisible = true;
  /** Until when a switch into or out of full screen is under way (#175). */
  private _fsSwitchUntil = 0;
  private _fsSwitchTimer?: number;

  public setConfig(config: M3CameraCardConfig): void {
    const cameras = normalizeCameras(config);
    if (!cameras.length) return this.askFor("entity");
    this._config = config;
    this._cameras = cameras;
    this._folded = config.collapsible ? readCollapsed(this.hass, this._foldTarget) : false;
    if (!this._selected || !cameras.some((c) => c.id === this._selected)) {
      this._selected = initialCamera(cameras, config.default_camera);
    }
    this._controller.setIdle((config.live_idle_timeout ?? DEFAULT_CAMERA_LIVE_IDLE_S) * 1000);
    this._historyLoaded.clear();
    this._events = new Map();
    this._restartRefresh();
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-camera-card-editor"));
    return document.createElement("m3-camera-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3CameraCardConfig {
    const camera = Object.keys(hass?.states ?? {}).find((id) => id.startsWith("camera.")) ?? "camera.front_door";
    return { type: "custom:m3-camera-card", cameras: [camera], glass_background: true };
  }

  public getCardSize(): number {
    return 6;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  private get _lang(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey, vars?: Record<string, string | number>): string {
    let s = localize(key, this._lang);
    for (const [k, v] of Object.entries(vars ?? {})) s = s.replace(`{${k}}`, String(v));
    return s;
  }

  private get _camera(): CameraEntry | undefined {
    return this._cameras.find((c) => c.id === this._selected) ?? this._cameras[0];
  }

  private get _ringTimeoutMs(): number {
    return (this._config?.ring_timeout ?? DEFAULT_CAMERA_RING_TIMEOUT_S) * 1000;
  }

  // ---- lifetime --------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._tabVisible = !document.hidden;
    document.addEventListener("visibilitychange", this._onDocVisibility);
    document.addEventListener("fullscreenchange", this._onFullscreenChange);
    if (typeof IntersectionObserver !== "undefined") {
      this._observer = new IntersectionObserver((entries) => {
        this._onScreen = entries.some((e) => e.isIntersecting);
        this._syncVisibility();
      });
      this._observer.observe(this);
    }
    // "just now", "3 min ago" and the end of a detection move on with the clock.
    this._clockTimer = window.setInterval(() => {
      if (this._visibleNow) this._now = Date.now();
    }, 15_000);
    this._restartRefresh();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("visibilitychange", this._onDocVisibility);
    document.removeEventListener("fullscreenchange", this._onFullscreenChange);
    this._inFullscreen = false;
    if (this._fsSwitchTimer !== undefined) window.clearTimeout(this._fsSwitchTimer);
    this._fsSwitchTimer = undefined;
    this._observer?.disconnect();
    this._observer = undefined;
    this._stopTalk();
    this._controller.stop();
    this._endLinger();
    if (this._playWatch !== undefined) window.clearInterval(this._playWatch);
    if (this._pendingTimer !== undefined) window.clearTimeout(this._pendingTimer);
    this._pendingTimer = undefined;
    if (this._revealTimer !== undefined) window.clearTimeout(this._revealTimer);
    this._revealTimer = undefined;
    this._stopMove();
    if (this._noticeTimer !== undefined) window.clearTimeout(this._noticeTimer);
    this._notice = undefined;
    this._doorClosing = undefined;
    if (this._stillWatch !== undefined) window.clearTimeout(this._stillWatch);
    this._stillWatch = undefined;
    this._reveal.cancel();
    this._playWatch = undefined;
    for (const t of [this._refreshTimer, this._clockTimer]) if (t !== undefined) window.clearInterval(t);
    for (const t of [this._ringTimer, this._retryTimer, this._closingTimer]) if (t !== undefined) window.clearTimeout(t);
    for (const t of [...this._doorTimers.values(), ...this._openingTimers.values()]) window.clearTimeout(t);
    this._doorTimers.clear();
    this._openingTimers.clear();
    this._refreshTimer = this._clockTimer = this._ringTimer = this._retryTimer = this._closingTimer = undefined;
    this._doorOpening = new Set();
  }

  private _onDocVisibility = (): void => {
    this._tabVisible = !document.hidden;
    this._syncVisibility();
  };

  /**
   * Whether the card can be seen. In full screen the card's own box may not
   * intersect anything, so it counts as on screen; while full screen opens or
   * closes, a hidden page is not believed either (#175).
   */
  private get _visibleNow(): boolean {
    const switching = Date.now() < this._fsSwitchUntil;
    return (this._onScreen || this._inFullscreen || switching) && (this._tabVisible || switching);
  }

  /** A switch into or out of full screen begins: hold off, then look again. */
  private _markFullscreenSwitch(): void {
    this._fsSwitchUntil = Date.now() + CAMERA_FULLSCREEN_SWITCH_MS;
    if (this._fsSwitchTimer !== undefined) window.clearTimeout(this._fsSwitchTimer);
    this._fsSwitchTimer = window.setTimeout(() => {
      this._fsSwitchTimer = undefined;
      this._syncVisibility();
    }, CAMERA_FULLSCREEN_SWITCH_MS + 50);
  }

  /** Off screen or in a background tab: no stream, no refresh. */
  private _syncVisibility(): void {
    const visible = this._visibleNow;
    this._controller.setVisible(visible);
    if (visible) {
      this._now = Date.now();
      this._tick++;
    }
  }

  private _restartRefresh(): void {
    if (this._refreshTimer !== undefined) window.clearInterval(this._refreshTimer);
    this._refreshTimer = undefined;
    if (!this.isConnected) return;
    const seconds = this._config?.snapshot_refresh ?? DEFAULT_CAMERA_SNAPSHOT_REFRESH_S;
    if (seconds <= 0) return;
    this._refreshTimer = window.setInterval(() => {
      if (!this._visibleNow || this._live) return;
      if (this._frozen) {
        this._tick++;
        this._preloadStill();
      } else if (!this._imgError && !this._stillLoading()) {
        // Never over a still that is still on its way: Home Assistant waits
        // ten seconds for a camera that does not answer, as long as this
        // interval, and a new request each time meant the old one never
        // got to fail — the ring turned for ever.
        this._stillAskedAt = Date.now();
        this._tick++;
      }
    }, seconds * 1000);
  }

  // ---- updates ---------------------------------------------------------

  protected shouldUpdate(changed: PropertyValues): boolean {
    const own = [this._config?.power_entity, this._config?.collapse_state_entity].filter((e): e is string => !!e);
    return hassChangeMatters(changed, this.hass, [...this._cameras.flatMap(cameraEntities), ...own]);
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!changed.has("hass") || !this.hass) return;
    const before = changed.get("hass") as HomeAssistant | undefined;
    const now = Date.now();
    this._now = now;
    this._trackStopping();

    // New events go onto the timeline without asking the history again, and
    // fetch a fresh still of the camera they belong to.
    for (const cam of this._cameras) {
      for (const entity of eventEntities(cam)) {
        const prev = before?.states[entity];
        const next = this.hass.states[entity];
        if (!before || prev === next) continue;
        const event = eventFromChange(cam, entity, prev, next);
        if (!event) continue;
        if (this._historyLoaded.has(cam.id)) {
          const list = mergeEvents(this._events.get(cam.id) ?? [], [event], this._windowStart());
          this._events = new Map(this._events).set(cam.id, list);
        }
        if (cam.id === this._selected) {
          this._imgFailures = 0;
          this._imgError = false;
          this._tick++;
        }
      }
    }

    // A feedback entity that is an event (an intercom's "unlocked"): the door
    // shows as opened for a moment after each one.
    for (const door of this._cameras.flatMap((c) => cameraDoors(c))) {
      const fb = door.feedback_entity;
      if (fb?.startsWith("event.") && before && before.states[fb] !== this.hass.states[fb]) {
        const at = Date.parse(this.hass.states[fb]?.state ?? "");
        if (!isNaN(at) && now - at < CAMERA_DOOR_FEEDBACK_MS) {
          this._stopOpening(door.key);
          this._showDoorOpened(door.key, at + CAMERA_DOOR_FEEDBACK_MS - now);
        }
      }
      // A feedback entity with a state ends "opening" as soon as it reports open.
      if (this._doorOpening.has(door.key) && this._doorOpen(door)) this._stopOpening(door.key);
    }

    this._checkRing(now);
    this._checkDetection(now);
  }

  /** A fresh ring switches to its camera, goes live and, if asked, opens the overlay. */
  private _checkRing(now: number): void {
    for (const cam of this._cameras) {
      const at = lastRingAt(cam, this.hass!.states);
      if (!at || now - at >= this._ringTimeoutMs || at <= (this._handledRing.get(cam.id) ?? 0)) continue;
      this._handledRing.set(cam.id, at);
      if (at <= this._ignoredAt) continue;
      if (this._selected !== cam.id) this._select(cam.id);
      this._ringCamera = cam.id;
      this._ringAt = at;
      if (liveMode(cam.live_provider, this._featuresOf(cam)) !== "image") this._controller.start("ring");
      if (this._config?.ring_overlay === "fullscreen") this._overlay = true;
      if (this._ringTimer !== undefined) window.clearTimeout(this._ringTimer);
      this._ringTimer = window.setTimeout(() => this._endRing(), at + this._ringTimeoutMs - now + 50);
    }
  }

  private _checkDetection(now: number): void {
    const cam = this._camera;
    if (!cam || !this._config?.auto_live_on_motion || this._ringing) return;
    const det = currentDetection(cam, this.hass!.states, now, this._ringTimeoutMs);
    if (!det || det.at <= (this._handledDetection.get(cam.id) ?? 0)) return;
    this._handledDetection.set(cam.id, det.at);
    if (liveMode(cam.live_provider, this._featuresOf(cam)) !== "image") this._controller.start("motion");
  }

  /** A ring that is being answered lasts as long as the talk does. */
  private get _ringing(): boolean {
    return !!this._ringCamera && (this._talk || this._now < this._ringAt + this._ringTimeoutMs) && this._ringAt > this._ignoredAt;
  }

  private _endRing(): void {
    this._ringTimer = undefined;
    if (this._talk) {
      // Someone is speaking: with the ring's buttons gone the audio stayed on
      // and nothing was left to end it.
      this._ringTimer = window.setTimeout(() => this._endRing(), CAMERA_RING_TALK_CHECK_MS);
      return;
    }
    this._ringCamera = undefined;
    this._overlay = false;
    this._now = Date.now();
    if (this._controller.reason === "ring") this._controller.stop();
  }

  private _ignore = (): void => {
    this._ignoredAt = this._ringAt;
    this._stopTalk();
    if (this._ringTimer !== undefined) window.clearTimeout(this._ringTimer);
    this._endRing();
  };

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._syncFold();
    if (changed.has("_selected") || changed.has("_ringCamera")) this._showActiveChip();
    this._watchStill();
    const cam = this._camera;
    if (cam && this._config?.show_events !== false) void this._loadHistory(cam);
    for (const door of cam ? cameraDoors(cam) : []) {
      const phase = this._doorPhase(door);
      if (this._lastDoorPhase.get(door.key) === "open" && phase === "locked") {
        this._doorClosing = door.key;
        if (this._closingTimer !== undefined) window.clearTimeout(this._closingTimer);
        this._closingTimer = window.setTimeout(() => {
          this._closingTimer = undefined;
          this._doorClosing = undefined;
        }, CAMERA_DOOR_CLOSING_MS);
      }
      this._lastDoorPhase.set(door.key, phase);
    }
    if (this._live && !this._streamReady) void this._ensureStream();
    this._watchPlayer();
    // A still that is already in (same picture, nothing to fetch) fires no
    // load: the lingering player can go now.
    if (this._lingering) {
      const still = this.renderRoot.querySelector<HTMLImageElement>(".stage .still");
      if (still?.complete && still.naturalWidth > 0) this._endLinger();
    }
    syncDialogOpenState(this.renderRoot.querySelector<HTMLDialogElement>("dialog.m3-confirm"), !!this._confirm);
    syncDialogOpenState(this.renderRoot.querySelector<HTMLDialogElement>("dialog.clip"), !!this._clip);
    const overlay = this.renderRoot.querySelector<HTMLDialogElement>("dialog.ring-overlay");
    if (overlay) {
      if (this._overlay && this._ringing && !overlay.open && overlay.isConnected) overlay.showModal();
      else if ((!this._overlay || !this._ringing) && overlay.open) overlay.close();
    }
  }

  private _featuresOf(cam: CameraEntry): number {
    return cam.camera ? Number(this.hass?.states[cam.camera]?.attributes.supported_features) || 0 : 0;
  }

  private _windowStart(): number {
    return Date.now() - (this._config?.events_hours ?? DEFAULT_CAMERA_EVENTS_HOURS) * 3600_000;
  }

  /** The events of the last hours, once per camera; afterwards only added to. */
  private async _loadHistory(cam: CameraEntry): Promise<void> {
    if (!this.hass || this._historyLoaded.has(cam.id) || this._historyLoading.has(cam.id)) return;
    const ids = eventEntities(cam).filter((id) => this.hass!.states[id]);
    this._historyLoading.add(cam.id);
    const start = this._windowStart();
    const ask = async (entityIds: string[], withAttributes: boolean): Promise<Record<string, HistoryRow[]>> => {
      if (!entityIds.length) return {};
      return this.hass!.callWS<Record<string, HistoryRow[]>>({
        type: "history/history_during_period",
        start_time: new Date(start).toISOString(),
        entity_ids: entityIds,
        // An event entity's kind sits in its `event_type` attribute, which a
        // minimal response leaves out; a binary sensor needs only its state.
        minimal_response: !withAttributes,
        no_attributes: !withAttributes,
        significant_changes_only: false,
      });
    };
    try {
      const [withAttrs, plain] = await Promise.all([
        ask(ids.filter((id) => id.startsWith("event.")), true),
        ask(ids.filter((id) => !id.startsWith("event.")), false),
      ]);
      const found: CameraEvent[] = [];
      for (const [entity, rows] of Object.entries({ ...withAttrs, ...plain })) {
        found.push(...eventsFromHistory(cam, entity, rows ?? [], start));
      }
      // The latest event of each entity is still its state, with every
      // attribute: also the id an integration keeps out of the recorder.
      for (const entity of ids.filter((id) => id.startsWith("event."))) {
        const latest = eventFromChange(cam, entity, undefined, this.hass.states[entity]);
        if (latest) found.push(latest);
      }
      const merged = mergeEvents(this._events.get(cam.id) ?? [], found, start);
      this._events = new Map(this._events).set(cam.id, merged);
    } catch (e) {
      console.warn("m3-camera-card: could not read the event history", e);
    } finally {
      this._historyLoading.delete(cam.id);
      this._historyLoaded.add(cam.id);
    }
  }

  /** Home Assistant defines its stream element only once a camera view needs it. */
  private async _ensureStream(): Promise<void> {
    if (customElements.get("ha-camera-stream")) {
      this._streamReady = true;
      return;
    }
    const cam = this._camera;
    if (!cam) return;
    if (!cam.camera) return;
    await ensureHaCardDefined("hui-picture-entity-card", { type: "picture-entity", entity: cam.camera, camera_view: "live" });
    const ok = await Promise.race([
      customElements.whenDefined("ha-camera-stream").then(() => true),
      new Promise<boolean>((r) => window.setTimeout(() => r(false), 8000)),
    ]);
    if (ok) this._streamReady = true;
    else console.warn("m3-camera-card: ha-camera-stream is not available; showing stills");
  }

  // ---- actions ---------------------------------------------------------

  private _select(camera: string): void {
    if (camera === this._selected) return;
    this._stopTalk();
    this._controller.stop();
    this._endLinger();
    this._frozen = undefined;
    this._selected = camera;
    this._resetZoom();
    this._everLoaded = false;
    this._slowFail = false;
    this._stillAskedAt = Date.now();
    this._imgFailures = 0;
    this._imgError = false;
    this._stillAt = undefined;
    this._tick++;
  }

  private _toggleLive = (): void => {
    if (this._live) this._controller.stop();
    else this._controller.start("user");
  };

  private _touch = (): void => this._controller.touch();

  /**
   * Runs an action from a button the user pressed. A service call is awaited
   * so a failure can say so; the rest go through the suite's action handler.
   * Confirmation has been asked by then, in the card's own dialog.
   */
  private async _run(action: HaActionConfig | undefined, name?: string, entityId?: string): Promise<boolean> {
    if (!this.hass || !action) return false;
    const plain = { ...action, confirmation: undefined } as HaActionConfig;
    if (plain.action === "perform-action" || plain.action === "call-service") {
      const [domain, service] = (plain.perform_action ?? plain.service ?? "").split(".");
      if (!domain || !service) return false;
      try {
        await this.hass.callService(domain, service, {
          ...(plain.target ? {} : entityId ? { entity_id: entityId } : {}),
          ...(plain.target ?? {}),
          ...(plain.data ?? plain.service_data ?? {}),
        }, undefined, false);
        return true;
      } catch (e) {
        showSnackbar({ ...errorNotice(name || `${domain}.${service}`, e, this._lang), tone: "error" });
        return false;
      }
    }
    handleAction(this, this.hass, plain, entityId);
    return true;
  }

  /** Never without a tap: the door only opens from its button, after the question unless it is turned off. */
  /** Whether what opens this door does not answer: a slide or a tap would do nothing. */
  private _doorGone(door: CameraDoor): boolean {
    const action = door.tap_action as { target?: { entity_id?: string | string[] }; data?: { entity_id?: string | string[] } } | undefined;
    const ids = [action?.target?.entity_id ?? action?.data?.entity_id ?? []].flat();
    return ids.length > 0 && ids.every((id) => this.hass?.states[id]?.state === "unavailable");
  }

  private _requestDoor(door: CameraDoor): void {
    const cam = this._camera;
    if (!cam || this._doorGone(door)) return;
    const open = () => void this._openDoor(door);
    // A slide is its own question. Where it cannot be slid — the keyboard,
    // reduced motion — the button asks whatever `confirmation` says.
    if (door.confirmation === false && door.style !== "slide") {
      open();
      return;
    }
    this._confirm = {
      title: door.name ?? this._t("camera_door_confirm_title"),
      message: this._t("camera_door_confirm_text", { camera: this._cameraName(cam) }),
      confirmLabel: door.name ?? this._t("camera_open_door"),
      cancelLabel: this._t("camera_cancel"),
      icon: door.icon ?? "mdi:door-open",
      destructive: false,
      onConfirm: open,
    };
  }

  /**
   * The button shows the door's way from locked to open: "opening" from the
   * tap until the door is reported open, then "opened". Without a feedback
   * entity "opening" lasts a moment, so the change can be seen; with one it
   * lasts until the entity says so, at most CAMERA_DOOR_OPENING_MAX_MS. An
   * event feedback that never comes still ends in "opened" — the call went
   * through — while a state one that never turns says nothing it cannot know.
   * Each door goes its own way: a gate can open while the wicket gate beside
   * it is still on its way.
   */
  private async _openDoor(door: CameraDoor): Promise<void> {
    if (this._doorOpening.has(door.key)) return;
    const fb = door.feedback_entity;
    const started = Date.now();
    this._doorOpening = new Set([...this._doorOpening, door.key]);
    const ok = await this._run(door.tap_action, door.name);
    if (!this._doorOpening.has(door.key)) return;
    if (!ok) {
      this._stopOpening(door.key);
      return;
    }
    if (fb && !fb.startsWith("event.")) {
      if (this._doorOpen(door)) this._stopOpening(door.key);
      else this._holdOpening(door.key, CAMERA_DOOR_OPENING_MAX_MS - (Date.now() - started), false);
      return;
    }
    if (fb) this._holdOpening(door.key, CAMERA_DOOR_OPENING_MAX_MS - (Date.now() - started), true);
    else this._holdOpening(door.key, CAMERA_DOOR_OPENING_MIN_MS - (Date.now() - started), true);
  }

  /** Keeps "opening" for `ms` more, then shows "opened" or goes back to locked. */
  private _holdOpening(key: string, ms: number, thenOpened: boolean): void {
    const t = this._openingTimers.get(key);
    if (t !== undefined) window.clearTimeout(t);
    this._openingTimers.set(
      key,
      window.setTimeout(() => {
        this._stopOpening(key);
        if (thenOpened) this._showDoorOpened(key, CAMERA_DOOR_FEEDBACK_MS);
      }, Math.max(0, ms)),
    );
  }

  private _stopOpening(key: string): void {
    const t = this._openingTimers.get(key);
    if (t !== undefined) window.clearTimeout(t);
    this._openingTimers.delete(key);
    if (!this._doorOpening.has(key)) return;
    const next = new Set(this._doorOpening);
    next.delete(key);
    this._doorOpening = next;
  }

  private _doorPhase(door: CameraDoor): "locked" | "opening" | "open" {
    if (this._doorOpen(door)) return "open";
    return this._doorOpening.has(door.key) ? "opening" : "locked";
  }

  /** The time left on a door's "opened" when nothing reports it closing: a feedback entity with a state says so itself. */
  private _doorLeft(door: CameraDoor, phase: string): number {
    const fb = door.feedback_entity;
    if (phase !== "open" || (fb && !fb.startsWith("event."))) return 0;
    return Math.max(0, (this._doorUntil[door.key] ?? 0) - Date.now());
  }

  private _doorIcon(door: CameraDoor, phase: string): string {
    if (phase === "open") return door.icon ? "mdi:check" : "mdi:lock-open-variant";
    if (phase === "opening") return door.icon ?? "mdi:lock-open-variant-outline";
    return door.icon ?? "mdi:lock-outline";
  }

  /**
   * The door button, wide or round: a closed lock at rest; on a tap it takes
   * a squarer shape and the lock opens while it waits; once the door is open
   * it stays square in a lighter tone until the door closes again.
   */
  private _renderDoorButton(door: CameraDoor, variant: "primary" | "round", extra = ""): TemplateResult {
    const phase = this._doorPhase(door);
    const name = door.name ?? this._t("camera_open_door");
    const icon = this._doorIcon(door, phase);
    const gone = this._doorGone(door);
    const label = gone
      ? `${name} · ${this._t("occupancy_unavailable")}`
      : phase === "open"
        ? this._doorOpenedLabel(door)
        : phase === "opening"
          ? this._t("camera_door_opening")
          : name;
    const closing = phase === "locked" && this._doorClosing === door.key;
    // While open on a timer, a fill drains over the time that is left.
    const left = this._doorLeft(door, phase);
    return html`<button
      class="${variant} door-button ${phase} ${gone ? "gone" : ""} ${closing ? "closing" : ""} ${left ? "timed" : ""} ${extra}"
      style=${left ? `--door-left: ${left}ms;` : nothing}
      aria-label=${label}
      title=${variant === "round" ? label : nothing}
      aria-busy=${phase === "opening" ? "true" : "false"}
      aria-disabled=${phase === "locked" && !gone ? "false" : "true"}
      @click=${() => {
        if (phase === "locked") this._requestDoor(door);
      }}
    >
      <ha-icon icon=${icon}></ha-icon>
      ${variant === "primary" ? html`<span aria-live="polite">${label}</span>` : nothing}
    </button>`;
  }

  /**
   * "Opened", or with several doors "Gate opened": the button of one of two
   * doors has to say which one it was.
   */
  private _doorOpenedLabel(door: CameraDoor): string {
    const cam = this._camera;
    const several = cam ? cameraDoors(cam).length > 1 : false;
    return several && door.name ? this._t("camera_door_named_opened", { name: door.name }) : this._t("camera_door_opened");
  }

  /** `style: slide`, unless motion is reduced: then there is nothing to slide, and the button asks. */
  private _slideStyle(door: CameraDoor): boolean {
    return door.style === "slide" && shouldAnimate(this._config?.animation);
  }

  /**
   * The door as a lock to slide across a track. Past the threshold it opens,
   * without a question: the slide is one. Short of it the lock springs back.
   * Then it shows the same way as the button — the handle waits at the end
   * while the door opens and is open, and springs home as it locks again.
   * The keyboard gets the button's way: Enter, then the question.
   */
  private _renderDoorSlide(door: CameraDoor): TemplateResult {
    const phase = this._doorPhase(door);
    const drag = phase === "locked" && this._slide?.door === door.key ? this._slide : undefined;
    const p = phase === "locked" ? (drag?.progress ?? 0) : 1;
    const closing = phase === "locked" && this._doorClosing === door.key;
    const left = this._doorLeft(door, phase);
    const icon = this._doorIcon(door, phase);
    const gone = this._doorGone(door);
    const label = gone
      ? `${door.name ?? this._t("camera_open_door")} · ${this._t("occupancy_unavailable")}`
      : phase === "open"
        ? this._doorOpenedLabel(door)
        : phase === "opening"
          ? this._t("camera_door_opening")
          : door.name ?? this._t("camera_door_slide");
    const handleStyle = drag ? `left: ${CAMERA_SLIDE_PAD + drag.travel * drag.progress}px;` : "";
    return html`<div
      class="door-slide ${phase} ${gone ? "gone" : ""} ${drag ? "dragging" : ""} ${closing ? "closing" : ""} ${left ? "timed" : ""} ${this._slideNudge === door.key ? "nudge" : ""}"
      role="button"
      tabindex=${phase === "locked" ? "0" : "-1"}
      aria-label=${label}
      aria-busy=${phase === "opening" ? "true" : "false"}
      aria-disabled=${phase === "locked" && !gone ? "false" : "true"}
      style=${`--p: ${p};${left ? ` --door-left: ${left}ms;` : ""}`}
      @keydown=${(e: KeyboardEvent) => {
        if ((e.key !== " " && e.key !== "Enter") || phase !== "locked") return;
        e.preventDefault();
        this._requestDoor(door);
      }}
    >
      <span class="slide-label" aria-live="polite">${label}</span>
      <div
        class="swiper slide-handle"
        style=${handleStyle}
        @pointerdown=${(e: PointerEvent) => this._slideStart(e, door, phase === "locked" && !gone)}
        @pointermove=${this._slideMove}
        @pointerup=${(e: PointerEvent) => this._slideEnd(e, door, false)}
        @pointercancel=${(e: PointerEvent) => this._slideEnd(e, door, true)}
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        <ha-icon icon=${icon}></ha-icon>
      </div>
    </div>`;
  }

  private _slideStart(e: PointerEvent, door: CameraDoor, allowed: boolean): void {
    if (!allowed || this._slide) return;
    const handle = e.currentTarget as HTMLElement;
    const track = handle.parentElement;
    if (!track) return;
    e.preventDefault();
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser no longer knows; the drag still works while the finger stays on.
    }
    this._touch();
    this._slide = {
      door: door.key,
      pointerId: e.pointerId,
      startX: e.clientX,
      travel: track.clientWidth - 2 * CAMERA_SLIDE_PAD - CAMERA_SLIDE_HANDLE,
      progress: 0,
      moved: false,
    };
  }

  private _slideMove = (e: PointerEvent): void => {
    const drag = this._slide;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    const progress = swipeProgress(dx, drag.travel, false);
    if (progress === drag.progress && drag.moved) return;
    this._slide = { ...drag, progress, moved: drag.moved || Math.abs(dx) > 4 };
  };

  private _slideEnd(e: PointerEvent, door: CameraDoor, cancelled: boolean): void {
    const drag = this._slide;
    if (!drag || e.pointerId !== drag.pointerId || drag.door !== door.key) return;
    this._slide = undefined;
    if (!cancelled && drag.progress >= CAMERA_SLIDE_THRESHOLD) {
      void this._openDoor(door);
      return;
    }
    // A tap, not a slide: nudge the lock the way it goes, so the gesture explains itself.
    if (!cancelled && !drag.moved) {
      this._slideNudge = door.key;
      window.setTimeout(() => {
        if (this._slideNudge === door.key) this._slideNudge = undefined;
      }, 180);
    }
  }

  private _showDoorOpened(key: string, ms: number): void {
    const until = Math.max(this._doorUntil[key] ?? 0, Date.now() + ms);
    this._doorUntil = { ...this._doorUntil, [key]: until };
    const t = this._doorTimers.get(key);
    if (t !== undefined) window.clearTimeout(t);
    this._doorTimers.set(
      key,
      window.setTimeout(() => {
        this._doorTimers.delete(key);
        this._now = Date.now();
      }, until - Date.now() + 30),
    );
  }

  /** Whether a pressed button still waits for its entity to change. */
  private _isPending(entity: string): boolean {
    const p = this._pending.get(entity);
    if (!p) return false;
    return Date.now() < p.until && this.hass?.states[entity]?.state === p.from;
  }

  private _markPending(entity: string): void {
    this._pending = new Map(this._pending).set(entity, {
      from: this.hass?.states[entity]?.state,
      until: Date.now() + CAMERA_PENDING_MAX_MS,
    });
    // Nothing else may render when the wait runs out without a change.
    if (this._pendingTimer !== undefined) window.clearTimeout(this._pendingTimer);
    this._pendingTimer = window.setTimeout(() => {
      this._pendingTimer = undefined;
      this._pending = new Map();
    }, CAMERA_PENDING_MAX_MS + 50);
  }

  private _runCustom(action: CameraActionConfig): void {
    const go = () => {
      if (action.entity) this._markPending(action.entity);
      void this._run(action.tap_action, action.name).then((ok) => {
        if (!ok && action.entity) {
          const next = new Map(this._pending);
          next.delete(action.entity);
          this._pending = next;
        }
      });
    };
    if (!action.confirmation) {
      go();
      return;
    }
    const text = typeof action.confirmation === "object" ? action.confirmation.text : undefined;
    this._confirm = {
      title: text ?? this._t("camera_confirm_title", { name: action.name ?? action.icon }),
      confirmLabel: this._t("camera_confirm_ok"),
      cancelLabel: this._t("camera_cancel"),
      icon: action.icon,
      destructive: false,
      onConfirm: go,
    };
  }

  private _toggleTalk = (): void => {
    const talk = this._camera?.talk_action;
    if (!talk) return;
    this._controller.touch();
    if (this._talk) {
      this._stopTalk();
    } else {
      this._talk = true;
      void this._run(talk.tap_action, this._t("camera_talk"));
    }
  };

  /** Ends the talk, and says so to the door: also on Ignore, another camera or leaving the page. */
  private _stopTalk(): void {
    if (!this._talk) return;
    this._talk = false;
    const stop = this._camera?.talk_action?.stop_action;
    if (stop) void this._run(stop, this._t("camera_talk"));
  }

  private _onFullscreenChange = (): void => {
    this._markFullscreenSwitch();
    this._inFullscreen = !!this.shadowRoot?.fullscreenElement;
    if (!this._inFullscreen) this._resetZoom();
  };

  // ---- zoom in full screen ----------------------------------------------
  // Two fingers pinch, one finger drags a zoomed picture, a double tap goes
  // in at that point and out again, the mouse wheel zooms on a desktop. The
  // picture is moved with a transform from a custom property on the host,
  // so a frame of the live video is never re-rendered for it.

  private _zoom: ZoomState = ZOOM_NONE;
  private _pointers = new Map<number, { x: number; y: number; downX: number; downY: number }>();
  private _pinch?: { d: number; mx: number; my: number };
  private _lastTap?: { at: number; x: number; y: number };

  private _applyZoom(): void {
    const z = this._zoom;
    if (z.s === 1) this.style.removeProperty("--m3-cam-zoom");
    else this.style.setProperty("--m3-cam-zoom", `translate(${z.x}px, ${z.y}px) scale(${z.s})`);
  }

  private _resetZoom(): void {
    this._zoom = ZOOM_NONE;
    this._pointers.clear();
    this._pinch = undefined;
    this._lastTap = undefined;
    this._applyZoom();
  }

  private _pinchOf(rect: DOMRect): { d: number; mx: number; my: number } {
    const [a, b] = [...this._pointers.values()];
    return {
      d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mx: (a.x + b.x) / 2 - rect.left,
      my: (a.y + b.y) / 2 - rect.top,
    };
  }

  private _zoomDown = (e: PointerEvent): void => {
    if (!this._inFullscreen || (e.target as Element | null)?.closest?.("button")) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer that is already gone cannot be captured; the zoom works without.
    }
    this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, downX: e.clientX, downY: e.clientY });
    if (this._pointers.size === 2) this._pinch = this._pinchOf((e.currentTarget as HTMLElement).getBoundingClientRect());
  };

  private _zoomMove = (e: PointerEvent): void => {
    const p = this._pointers.get(e.pointerId);
    if (!this._inFullscreen || !p) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this._pointers.size >= 2 && this._pinch) {
      const now = this._pinchOf(rect);
      let z = zoomAt(this._zoom, now.d / this._pinch.d, now.mx, now.my, rect.width, rect.height);
      z = panBy(z, now.mx - this._pinch.mx, now.my - this._pinch.my, rect.width, rect.height);
      this._pinch = now;
      this._zoom = z;
    } else if (this._zoom.s > 1) {
      this._zoom = panBy(this._zoom, dx, dy, rect.width, rect.height);
    } else {
      return;
    }
    e.preventDefault();
    this._applyZoom();
  };

  private _zoomUp = (e: PointerEvent): void => {
    const p = this._pointers.get(e.pointerId);
    if (!p) return;
    const wasSingle = this._pointers.size === 1;
    this._pointers.delete(e.pointerId);
    if (this._pointers.size < 2) this._pinch = undefined;
    if (!wasSingle || e.type === "pointercancel") return;
    // A tap that did not move: two of them close together toggle the zoom.
    if (Math.hypot(e.clientX - p.downX, e.clientY - p.downY) > 10) return;
    const now = Date.now();
    const last = this._lastTap;
    if (last && now - last.at < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 40) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      this._zoom = toggleZoomAt(this._zoom, e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
      this._applyZoom();
      this._lastTap = undefined;
    } else {
      this._lastTap = { at: now, x: e.clientX, y: e.clientY };
    }
  };

  private _zoomWheel = (e: WheelEvent): void => {
    this._touch();
    if (!this._inFullscreen) return;
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this._zoom = zoomAt(this._zoom, Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    this._applyZoom();
  };

  /**
   * One button in and out: on a touch-only tablet there is no Esc key, so the
   * button that filled the screen is the way back (#85).
   */
  private _toggleSound = (e: Event): void => {
    e.stopPropagation();
    this._muted = !this._muted;
    this._controller.touch();
  };

  private _fullscreen = (e: Event): void => {
    e.stopPropagation();
    this._markFullscreenSwitch();
    if (this.shadowRoot?.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    const stage = (e.currentTarget as HTMLElement).closest<HTMLElement>(".stage");
    if (stage?.requestFullscreen && document.fullscreenEnabled) {
      void stage.requestFullscreen().catch(() => this._moreInfo());
    } else {
      this._moreInfo();
    }
  };

  private _moreInfo(entityId = this._camera?.camera): void {
    openEntityDetail(this, entityId);
  }

  private _openEvent(cam: CameraEntry, event: CameraEvent): void {
    const tap = cam.event_tap ?? "more-info";
    if (tap === "more-info") return this._moreInfo(event.entity);
    if ("url_template" in tap) {
      // Through the same gate as a url action: the template can come from a
      // resolved config, and javascript: must never reach window.open.
      const raw = fillEventTemplate(tap.url_template, cam, event);
      const url = raw ? safeActionUrl(raw) : undefined;
      if (url) window.open(url, "_blank", "noopener");
      return;
    }
    if (!("media_path" in tap)) return;
    // A media source with a placeholder names this one event's clip: play it
    // here (#200). Anything else is a place in the media browser.
    if (isEventClip(tap.media_path)) {
      const title = `${this._kindLabel(event.kind)} · ${this._time(event.at)}`;
      const id = fillEventTemplate(tap.media_path, cam, event);
      const unifi = id ? undefined : unifiConsole(tap.media_path);
      if (id) void this._playClip(id, title);
      else if (unifi) void this._playUnifiClip(unifi, tap.media_path, cam, event, title);
      else this._moreInfo(event.entity);
      return;
    }
    navigateTo(this, `/media-browser/browser/${encodeURIComponent(tap.media_path)}`);
  }

  /** An event from the history has no id of its own: look it up in the media source first (#200). */
  private async _playUnifiClip(console_: string, path: string, cam: CameraEntry, event: CameraEvent, title: string): Promise<void> {
    const hass = this.hass!;
    const clip: EventClip = { title };
    this._clip = clip;
    this._clipMuted = true;
    const seed = cam.camera ?? event.entity;
    const entities = [seed, ...deviceSiblings(hass, seed)].filter((id) => id.startsWith("camera."));
    const deviceId = (hass.entities as Record<string, { device_id?: string | null }> | undefined)?.[seed]?.device_id;
    const device = deviceId ? (hass.devices as Record<string, { name?: string | null; name_by_user?: string | null }> | undefined)?.[deviceId] : undefined;
    let id: string | undefined;
    try {
      id = await findUnifiEventId({
        browse: (media_content_id) => hass.callWS<MediaNode>({ type: "media_source/browse_media", media_content_id }),
        console: console_,
        event,
        entities,
        names: [device?.name, device?.name_by_user].filter((n): n is string => !!n),
        now: Date.now(),
        zone: hass.config.time_zone,
      });
    } catch (e) {
      console.warn("m3-camera-card: could not look up the event's clip", e);
    }
    // Closed, or another event tapped, in the meantime.
    if (this._clip !== clip) return;
    if (!id) {
      this._clip = { title, failed: true };
      return;
    }
    const known = { ...event, id };
    this._events = new Map(this._events).set(cam.id, mergeEvents([known], this._events.get(cam.id) ?? []));
    void this._playClip(fillEventTemplate(path, cam, known)!, title);
  }

  /** Home Assistant turns the media id into a signed address; without it the video asks for a login. */
  private async _playClip(mediaId: string, title: string): Promise<void> {
    const clip: EventClip = { title };
    this._clip = clip;
    this._clipMuted = true;
    let next: EventClip;
    try {
      const media = await this.hass!.callWS<{ url: string; mime_type?: string }>({
        type: "media_source/resolve_media",
        media_content_id: mediaId,
      });
      const url = safeActionUrl(media.url);
      next = url ? { title, url, image: media.mime_type?.startsWith("image/") } : { title, failed: true };
    } catch {
      next = { title, failed: true };
    }
    // Closed, or another event tapped, while this one was being looked up.
    if (this._clip === clip) this._clip = next;
  }

  private _renderClip(): TemplateResult {
    const clip = this._clip;
    const close = () => (this._clip = undefined);
    return html`<dialog
      class="clip"
      aria-label=${clip?.title ?? nothing}
      @close=${close}
      @click=${(e: Event) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      ${clip
        ? html`<div class="clip-sheet">
            <div class="clip-head">
              <span>${clip.title}</span>
              ${clip.url && !clip.image && !clip.failed
                ? html`<button
                    class="clip-sound"
                    aria-pressed=${this._clipMuted ? "false" : "true"}
                    @click=${() => (this._clipMuted = !this._clipMuted)}
                  >
                    <ha-icon icon=${this._clipMuted ? "mdi:volume-off" : "mdi:volume-high"}></ha-icon>${this._t(this._clipMuted ? "camera_sound_on" : "camera_sound_off")}
                  </button>`
                : nothing}
              <button class="clip-close" @click=${close} aria-label=${this._t("dialog_close")}><ha-icon icon="mdi:close"></ha-icon></button>
            </div>
            <div class="clip-stage">
              ${clip.failed
                ? html`<span role="alert">${this._t("camera_clip_failed")}</span>`
                : !clip.url
                  ? html`<span>${this._t("camera_clip_loading")}</span>`
                  : clip.image
                    ? html`<img
                        src=${clip.url}
                        alt=${clip.title}
                        @error=${() => (this._clip = { title: clip.title, failed: true })}
                      />`
                    : html`<video
                        .muted=${live(this._clipMuted)}
                        @volumechange=${(e: Event) => (this._clipMuted = (e.target as HTMLVideoElement).muted)}
                        src=${clip.url}
                        controls
                        autoplay
                        playsinline
                        @error=${() => (this._clip = { title: clip.title, failed: true })}
                      ></video>`}
            </div>
          </div>`
        : nothing}
    </dialog>`;
  }

  // ---- image -----------------------------------------------------------

  private _imgLoaded = (e: Event): void => {
    const img = e.target as HTMLImageElement;
    const id = this._camera?.camera;
    if (id && !this._frozen && img.naturalWidth) this._keepThumb(id, img, img.naturalWidth, img.naturalHeight);
    this._imgFailures = 0;
    this._everLoaded = true;
    this._slowFail = false;
    this._imgError = false;
    this._stillAt = Date.now();
    if (this._lingering) this._endLinger();
  };

  private _thumbKey(camera: string): string {
    return `m3-camera-thumb:${camera}`;
  }

  /** The last picture this browser saw of a camera, if any. */
  private _thumbFor(camera: string): string | undefined {
    const known = this._thumbs.get(camera);
    if (known) return known;
    try {
      const stored = window.localStorage.getItem(this._thumbKey(camera));
      if (stored) this._thumbs.set(camera, stored);
      return stored ?? undefined;
    } catch {
      return undefined;
    }
  }

  /** Keeps a small copy of a picture, at most once a minute per camera. */
  private _keepThumb(camera: string, source: CanvasImageSource, width: number, height: number): void {
    const last = this._thumbSavedAt.get(camera) ?? 0;
    if (this._thumbs.has(camera) && Date.now() - last < CAMERA_THUMB_EVERY_MS) return;
    try {
      const scale = Math.min(1, CAMERA_THUMB_WIDTH / width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.7);
      this._thumbs.set(camera, url);
      this._thumbSavedAt.set(camera, Date.now());
      window.localStorage.setItem(this._thumbKey(camera), url);
    } catch {
      // A picture from another origin cannot be read, or storage is full or
      // blocked: the copy in memory, if any, still serves this page.
    }
  }

  /** The live video's current frame as an image, if there is one to take. */
  private _grabFrame(): string | undefined {
    const player = this.renderRoot.querySelector(".stage .live");
    let video: HTMLVideoElement | undefined;
    const walk = (n: Element | ShadowRoot | null | undefined, depth: number): void => {
      if (!n || video || depth > 12) return;
      if (n instanceof HTMLVideoElement) {
        video = n;
        return;
      }
      if (n instanceof Element && n.shadowRoot) walk(n.shadowRoot, depth + 1);
      for (const child of Array.from(n.children)) walk(child, depth + 1);
    };
    walk(player, 0);
    const v = video as HTMLVideoElement | undefined;
    if (!v || !v.videoWidth) return undefined;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext("2d")?.drawImage(v, 0, 0);
      const id = this._camera?.camera;
      if (id) this._keepThumb(id, v, v.videoWidth, v.videoHeight);
      return canvas.toDataURL("image/jpeg", 0.85);
    } catch {
      // A video from another origin cannot be read; the player lingers instead.
      return undefined;
    }
  }

  /** Loads the current still out of sight; once it is in, it replaces the frozen frame. */
  private _preloadStill(): void {
    const frozen = this._frozen;
    const url = snapshotUrl(this.hass?.states[this._camera?.camera ?? ""]?.attributes.entity_picture as string | undefined, this._tick);
    if (!frozen || !url) return;
    const img = new Image();
    img.onload = () => {
      if (this._frozen === frozen) this._frozen = undefined;
    };
    img.src = url;
  }

  private _endLinger(): void {
    if (this._lingerTimer !== undefined) window.clearTimeout(this._lingerTimer);
    this._lingerTimer = undefined;
    this._lingering = false;
    if (!this._live) this._streamPlaying = false;
  }

  /** Watches a starting player until it shows a picture, then lets it fade in over the still. */
  private _watchPlayer(): void {
    const player = this.renderRoot.querySelector(".stage .live");
    if (!player || this._streamPlaying) {
      if (this._playWatch !== undefined) window.clearInterval(this._playWatch);
      this._playWatch = undefined;
      return;
    }
    if (this._playWatch !== undefined) return;
    this._playWatch = window.setInterval(() => {
      // No time limit: a player without a frame would only show an empty
      // stage, so the still stays, with "Starting live view …", until it has one.
      const el = this.renderRoot.querySelector(".stage .live");
      if (!el || playerShowsPicture(el as never, true)) {
        window.clearInterval(this._playWatch);
        this._playWatch = undefined;
        if (el) this._streamPlaying = true;
      }
    }, 150);
  }

  /** A still that will not load: try again later, slower each time, then wait for an event. */
  /** A still is in the stage and has not finished loading. */
  private _stillLoading(): boolean {
    const still = this.renderRoot?.querySelector<HTMLImageElement>(".stage .still");
    return !!still && !still.complete;
  }

  private _stillWatch?: number;

  /** A still that has not arrived after a while counts as failed, like one that errors. */
  private _watchStill(): void {
    if (this._stillWatch !== undefined || !this._stillLoading()) return;
    const check = (): void => {
      this._stillWatch = undefined;
      if (!this._stillLoading()) return;
      const waited = Date.now() - this._stillAskedAt;
      if (waited >= CAMERA_STILL_TIMEOUT_MS) this._imgFailed();
      else this._stillWatch = window.setTimeout(check, CAMERA_STILL_TIMEOUT_MS - waited);
    };
    this._stillWatch = window.setTimeout(check, CAMERA_STILL_TIMEOUT_MS);
  }

  private _imgFailed = (): void => {
    this._imgFailures++;
    this._imgError = true;
    this._slowFail = Date.now() - this._stillAskedAt >= CAMERA_STILL_SILENT_MS;
    const delay = imageRetryDelay(this._imgFailures);
    if (delay === undefined) return;
    if (this._retryTimer !== undefined) window.clearTimeout(this._retryTimer);
    this._retryTimer = window.setTimeout(() => {
      this._retryTimer = undefined;
      this._imgError = false;
      this._stillAskedAt = Date.now();
      this._tick++;
    }, delay);
  };

  // ---- text ------------------------------------------------------------

  private _cameraName(cam: CameraEntry): string {
    return cam.name ?? (this.hass?.states[cam.camera ?? cam.id]?.attributes.friendly_name as string | undefined) ?? cam.id;
  }

  private _time(ms: number): string {
    return new Date(ms).toLocaleTimeString(this._lang, { hour: "2-digit", minute: "2-digit", hour12: uses12Hour(this.hass) });
  }

  private _ago(ms: number): string {
    const minutes = Math.floor((this._now - ms) / 60_000);
    if (minutes < 1) return this._t("camera_just_now");
    if (minutes < 60) return this._t("camera_minutes_ago", { n: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return this._t("camera_hours_ago", { n: hours });
    return this._t("camera_days_ago", { n: Math.floor(hours / 24) });
  }

  private _defaultIcon(cam: CameraEntry): string {
    if (!cam.camera) return "mdi:doorbell";
    return cam.doorbell ? "mdi:doorbell-video" : CAMERA_DEFAULT_ICON;
  }

  private _kindLabel(kind: CameraEventKind): string {
    return this._t(`camera_kind_${kind}` as TranslationKey);
  }

  // ---- render ----------------------------------------------------------

  private get _foldTarget(): CollapseTarget {
    return {
      entity: this._config?.collapse_state_entity,
      storageKey: `m3-camera-folded:${homePath(this)}:${this._cameras.map((c) => c.id).join(",")}`,
      defaultCollapsed: this._config?.default_collapsed,
      memory: this._config?.collapse_memory,
      always: opensInSheet(this._config),
    };
  }

  /**
   * An entity-backed fold can change elsewhere, so it is re-read. And when the
   * power entity goes from on to off the card folds by itself: cameras that
   * are off have nothing to show. Only on that change, so a card opened while
   * the cameras are off stays open.
   */
  /**
   * Which cameras are being switched off. Noted the moment an off
   * automation (busy_off) runs, and kept until that camera's plug is
   * really off — the automation may end, or the camera drop off the
   * network, a moment before. A plug that comes back on, or two minutes,
   * clears it.
   */
  private _stopping = new Map<string, number>();

  private _trackStopping(): void {
    const states = this.hass?.states ?? {};
    const now = Date.now();
    for (const cam of this._cameras) {
      const running = (cam.actions ?? []).some((a) => anyRunning(states, a.busy_off));
      const plug = cam.power ? states[cam.power]?.state : undefined;
      if (running && plug !== "off") {
        if (!this._stopping.has(cam.id)) this._stopping.set(cam.id, now);
        continue;
      }
      const since = this._stopping.get(cam.id);
      if (since === undefined) continue;
      // Without a plug to watch, the automation ending is the end.
      if (plug === "off" || plug === undefined || now - since > CAMERA_PENDING_MAX_MS) this._stopping.delete(cam.id);
    }
  }

  /**
   * The cameras are being switched on or off — a pressed button still waits,
   * or one of its busy / busy_off automations runs. The controls stand still
   * meanwhile: a move or a second press would cut into the automation.
   */
  private get _working(): boolean {
    const states = this.hass?.states ?? {};
    return this._cameras.some((cam) =>
      (cam.actions ?? []).some(
        (a) => (a.entity ? this._isPending(a.entity) : false) || anyRunning(states, a.busy) || anyRunning(states, a.busy_off),
      ),
    );
  }

  /** An off automation is still running: folding waits for it, so the cameras can be seen going off. */
  private get _offRunning(): boolean {
    const states = this.hass?.states ?? {};
    return this._cameras.some((cam) => (cam.actions ?? []).some((a) => anyRunning(states, a.busy_off)));
  }

  private _foldWhenIdle = false;

  private _syncFold(): void {
    const cfg = this._config;
    if (!cfg?.collapsible) return;
    if (cfg.collapse_state_entity) {
      const wanted = readCollapsed(this.hass, this._foldTarget);
      if (wanted !== this._folded) this._folded = wanted;
    }
    const power = cfg.power_entity ? this.hass?.states[cfg.power_entity]?.state : undefined;
    // A group of plugs reads "off" when the first one goes, while the others
    // are still turning: the fold waits until the off automation is done.
    if (this._lastPower === "on" && power === "off") this._foldWhenIdle = true;
    if (power === "on") this._foldWhenIdle = false;
    if (this._foldWhenIdle && !this._offRunning) {
      this._foldWhenIdle = false;
      if (!this._folded) {
        this._folded = true;
        writeCollapsed(this.hass, this._foldTarget, true);
      }
    }
    this._lastPower = power;
  }

  private _reveal = new ScrollReveal(this);
  private _revealTimer?: number;

  private _toggleFold = (e: Event): void => {
    e.stopPropagation();
    if (unfoldInSheet(this)) return;
    const inner = this.renderRoot.querySelector(".card-inner") as HTMLElement | null;
    const before = inner?.offsetHeight ?? 0;
    this._folded = !this._folded;
    writeCollapsed(this.hass, this._foldTarget, this._folded);
    const opening = !this._folded;
    const animate = shouldAnimate(this._config?.animation);
    void this.updateComplete.then(() => {
      const after = inner?.offsetHeight ?? 0;
      easeFoldHeight(inner, before, animate);
      // As the room card does: the scroll runs alongside the unfolding, aimed
      // at the final height, and once more when the card has grown into it.
      if (!opening || this._config?.scroll_on_expand !== true) return;
      const reveal = (growth: number) =>
        this._reveal.reveal(growth, { duration: this._config?.scroll_duration, animate });
      reveal(after - before);
      if (this._revealTimer !== undefined) window.clearTimeout(this._revealTimer);
      this._revealTimer = window.setTimeout(() => {
        this._revealTimer = undefined;
        if (!this._folded) reveal(0);
      }, foldEaseMs(this) + 40);
    });
  };

  /** On or Off, as the dryer says it, and the chevron of a folding card. */
  private _renderPower(folded: boolean, name: string): TemplateResult | undefined {
    const cfg = this._config;
    const st = cfg?.power_entity ? this.hass?.states[cfg.power_entity] : undefined;
    const arrow = cfg?.collapsible
        ? renderFoldArrow({ folded, host: this, label: name, onToggle: this._toggleFold })
        : undefined;
    // Folded, the line under the name says on or off.
    if (!cfg?.power_entity || folded) return arrow;
    const on = st?.state === "on";
    const text = this._t(on ? "camera_power_on" : "camera_power_off");
    // The appliance cards' pill in both states — tinted, with the colour as ink —
    // so the camera card sits in a column of them without shouting. The word
    // says on or off; the button under the picture carries the solid green.
    // The appliance cards' colour too: the theme's primary unless the card
    // names an accent, so a column of status pills is one green.
    const accent = resolveThemeColor(cfg.accent_color ?? "primary");
    const bg = tintOn(this, accent, undefined, STATUS_PILL_TINT);
    const ink = foregroundOn(accent, bg, 4.5, this);
    const style = `background: ${bg}; color: ${ink};`;
    const body = html`<ha-icon icon="mdi:power"></ha-icon>${text}`;
    return html`<span class="power-pill ${on ? "on" : ""}" style=${style}>${body}</span>${arrow ?? nothing}`;
  }

  /** "Since 2 h" under the name of a folded card: how long the cameras have been on or off. */
  private _powerSince(): string | undefined {
    const id = this._config?.power_entity;
    const changed = id ? Date.parse(this.hass?.states[id]?.last_changed ?? "") : NaN;
    if (!Number.isFinite(changed)) return undefined;
    const parts = sinceParts(changed, this._now);
    return "m" in parts
      ? this._t("appliance_since_m").replace("{m}", String(parts.m))
      : this._t("appliance_since_h").replace("{h}", String(parts.h));
  }

  protected render() {
    const cfg = this._config;
    const cam = this._camera;
    if (!cfg || !cam || !this.hass) return nothing;
    // An intercom without a camera has no picture: it is never "unavailable" for want of one.
    const st = cam.camera ? this.hass.states[cam.camera] : undefined;
    // Switched off at the plug, a camera's entity can stay "idle" for minutes:
    // its plug says so first, and then nothing is loaded or offered.
    const poweredOff = !!cam.power && this.hass.states[cam.power]?.state === "off";
    const unavailable = !!cam.camera && (poweredOff || !st || st.state === "unavailable");
    const ringing = this._ringing && this._ringCamera === cam.id;
    const det = ringing ? undefined : currentDetection(cam, this.hass.states, this._now, this._ringTimeoutMs);
    const events = (this._events.get(cam.id) ?? []).filter((e) => e.at >= this._windowStart());
    const name = this._cameraName(cam);
    const powered = !!cfg.power_entity && this.hass.states[cfg.power_entity]?.state === "on";
    const radius = resolveCornerRadius(stateRadius(cfg, powered, DEFAULT_CAMERA_RADIUS), cfg.corners);
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const animate = shouldAnimate(cfg.animation);

    const stateColor = ringing ? CAMERA_RING_COLOR : det ? KIND_COLOR[det.kind] : undefined;
    // A colour of its own for the icon, on or off, as the power pill has it.
    const accent = cfg.accent_color ? resolveThemeColor(cfg.accent_color) : undefined;
    const accentBg = accent && tintOn(this, accent, undefined, STATUS_PILL_TINT);
    const cssVars = buildCssVars({
      "cam-text": textColorCss,
      "cam-secondary": secondaryTextColorCss,
      "cam-state": stateColor,
      "m3p-text": textColorCss,
      "m3p-icon-bg": stateColor
        ? `color-mix(in srgb, ${stateColor} 26%, transparent)`
        : (accentBg ?? "color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent)"),
      "m3p-icon-color": stateColor ?? (accent ? foregroundOn(accent, accentBg!, 3, this) : textColorCss),
      // live_button_color (#105): the Watch live button's fill and its ink.
      "cam-live": cfg.live_button_color ? resolveThemeColor(cfg.live_button_color) : undefined,
      "cam-live-ink": cfg.live_button_color ? inkOn(resolveThemeColor(cfg.live_button_color), this) : undefined,
    });

    const latest = events[0];
    const subtitle = ringing
      ? `${name} · ${this._ago(this._ringAt)}`
      : !poweredOff && this._stopping.has(cam.id)
        ? this._t("camera_stopping")
        : unavailable
          ? poweredOff
            ? this._t("camera_off")
            : this._booting(cam)
              ? this._t("camera_starting")
              : this._t("camera_unavailable")
        : det
          ? this._t("camera_detected", { event: this._kindLabel(det.kind), when: this._ago(det.at) })
          : latest
            ? this._t("camera_last", { event: this._kindLabel(latest.kind), time: this._time(latest.at) })
            : cfg.show_events === false
              ? ""
              : this._t("camera_no_events");

    const overlayMode = cfg.ring_overlay === "fullscreen" && ringing && this._overlay;
    // A ring opens a folded card: it is the one thing that must not stay hidden.
    const folded = !!cfg.collapsible && this._folded && !ringing;
    const headerName = folded ? (cfg.name ?? name) : name;
    const power = this._renderPower(folded, headerName);
    const pills = this._renderHeaderPills(cam);
    const right = power ? html`<div class="header-pills">${folded ? nothing : (pills ?? nothing)}${power}</div>` : pills;
    // show_header: false (#105) — the picture alone, its name already in the
    // chips. A ring, a fold or the power pill still need the header.
    const headerless = cfg.show_header === false && !ringing && !cfg.collapsible && !power;
    const body = (inOverlay: boolean) => html`
      ${headerless ? nothing : renderCardHeader({
        icon: ringing ? "mdi:bell-ring-outline" : cam.icon ?? this._defaultIcon(cam),
        name: ringing ? this._t("camera_ringing") : headerName,
        subtitle: folded && cfg.power_entity
          ? foldLine(this._t(powered ? "camera_power_on" : "camera_power_off"), midSentence(this._powerSince(), this._lang))
          : subtitle,
        mark: cfg.collapsible && !ringing && !(accent && cfg.power_entity) && (cfg.power_entity ? !powered : unavailable) ? foldMark(this, "off") : undefined,
        right,
      })}
      ${folded
        ? nothing
        : cam.camera
          ? this._renderStage(cam, st, unavailable, ringing, det?.kind, inOverlay || !overlayMode)
          : this._renderStatus()}
      ${folded ? nothing : ringing ? this._renderRingActions(cam) : this._renderActions(cam, unavailable)}
      ${folded || ringing || unavailable ? nothing : this._renderControls(cam)}
    `;

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${ringing ? "ringing" : ""}"
          style=${`border-radius: ${radius};${cardBackgroundCss && !ringing ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          <div class="sr-only" aria-live="assertive">${ringing ? `${this._t("camera_ringing")}: ${name}` : ""}</div>
          ${body(false)}
          ${!ringing && !folded && this._cameras.length > 1 ? this._renderChips() : nothing}
          ${!ringing && !folded && cfg.show_events !== false ? this._renderTimeline(cam, events) : nothing}
        </div>
        ${cfg.ring_overlay === "fullscreen"
          ? html`<dialog
              class="ring-overlay"
              aria-label=${this._t("camera_ring_view")}
              @cancel=${() => (this._overlay = false)}
              @click=${(e: Event) => {
                if (e.target === e.currentTarget) this._overlay = false;
              }}
            >
              ${overlayMode
                ? html`<div class="overlay-sheet card-inner ringing" style=${`${cssVars} border-radius: ${radius};`}>${body(true)}</div>`
                : nothing}
            </dialog>`
          : nothing}
        ${this._renderClip()}
        ${renderConfirmDialog({ request: this._confirm, host: this, onCancel: () => (this._confirm = undefined) })}
      </ha-card>
    `;
  }

  /** The camera's own readings, then its battery, as pills beside the name. */
  private _renderHeaderPills(cam: CameraEntry): TemplateResult | undefined {
    const sensors = cameraSensors(cam)
      .map((id) => this._renderSensor(id))
      .filter((t): t is TemplateResult => !!t);
    const battery = this._renderBattery(cam);
    if (!sensors.length && !battery) return undefined;
    if (!sensors.length) return battery;
    return html`<div class="header-pills">${sensors}${battery ?? nothing}</div>`;
  }

  private _renderSensor(entityId: string): TemplateResult | undefined {
    const st = this.hass?.states[entityId];
    if (!st || st.state === "unavailable" || st.state === "unknown") return undefined;
    const dc = st.attributes.device_class as string | undefined;
    const icon =
      (st.attributes.icon as string | undefined) ??
      (dc === "temperature"
        ? "mdi:thermometer"
        : dc === "humidity"
          ? "mdi:water-percent"
          : dc === "carbon_dioxide"
            ? "mdi:molecule-co2"
            : dc === "illuminance"
              ? "mdi:brightness-5"
              : "mdi:gauge");
    const text = chipStateText(this.hass, this._lang, st, st.state);
    const label = `${(st.attributes.friendly_name as string | undefined) ?? entityId}: ${text}`;
    return html`<button
      class="battery sensor"
      aria-label=${label}
      title=${label}
      @click=${(e: Event) => {
        e.stopPropagation();
        this._moreInfo(entityId);
      }}
    >
      <ha-icon icon=${icon}></ha-icon>${text}
    </button>`;
  }

  private _renderBattery(cam: CameraEntry): TemplateResult | undefined {
    if (!cam.battery) return undefined;
    const value = Number(this.hass?.states[cam.battery]?.state);
    if (!Number.isFinite(value)) return undefined;
    const low = value < CAMERA_BATTERY_LOW;
    const step = Math.round(value / 10) * 10;
    const icon = low ? "mdi:battery-alert-variant-outline" : step >= 100 ? "mdi:battery" : `mdi:battery-${Math.max(10, step)}`;
    return html`<span class="battery ${low ? "low" : ""}" aria-label=${this._t("camera_battery", { n: Math.round(value) })}>
      <ha-icon icon=${icon}></ha-icon>${Math.round(value)} %
    </span>`;
  }

  /**
   * The picture: live when asked for and possible, else the still. The live
   * element is only placed while the view runs, so nothing streams at rest;
   * inside the overlay's card the still stands in, so one stream runs at once.
   */
  private _renderStage(
    cam: CameraEntry,
    st: HomeAssistant["states"][string] | undefined,
    unavailable: boolean,
    ringing: boolean,
    detection: CameraEventKind | undefined,
    mayStream: boolean,
  ): TemplateResult {
    const mode = liveMode(cam.live_provider, this._featuresOf(cam));
    const streaming = mayStream && this._live && mode !== "image" && !unavailable;
    // Off at its plug is not a fault: the card says the camera is off.
    const offAtPlug = !!cam.power && this.hass?.states[cam.power]?.state === "off";
    const booting = this._booting(cam);
    // Being switched off: the automation that does it is running and the
    // plug still has power — the camera is turning to its rest position.
    const stopping = !offAtPlug && this._stopping.has(cam.id);
    const url = snapshotUrl(st?.attributes.entity_picture as string | undefined, this._tick);
    const openDoors = cameraDoors(cam).filter((d) => this._doorOpen(d));
    // Layers, so a change never shows an empty stage: the still at the bottom
    // whenever there is one, and the player over it, see-through until it
    // shows a picture. Stopping, the player stays until the new still is in.
    const showPlayer = mayStream && !unavailable && mode !== "image" && this._streamReady && (streaming || this._lingering);
    const showStill = !unavailable && (!!this._frozen || (!!url && !this._imgError));
    // A snapshot that fails while the camera's entity is there is a camera
    // too busy to hand over a frame — a Tapo answers one request in three
    // with an error while it streams — not a missing one. The card never
    // calls such a camera unavailable: the last picture stays, with the ring
    // for the first quick retries and a "no current picture" pill after.
    // A camera that has not delivered a single picture since it was chosen,
    // and fails slowly or again and again, is one that does not answer: an
    // MJPEG camera that is switched off stays "idle" in Home Assistant, and
    // each request waits ten seconds before it fails. That one is offline;
    // the card keeps asking in the background and shows it once it answers.
    // A camera whose plug the card knows and sees on is there, however slowly
    // its stills come: a Tapo's grab can take the full ten seconds and fail
    // while it streams. Only a camera without that knowledge can be judged
    // silent by its stills alone.
    const plugOn = !!cam.power && this.hass?.states[cam.power]?.state === "on";
    const silent =
      !unavailable &&
      !plugOn &&
      !this._everLoaded &&
      (this._slowFail || this._imgFailures >= CAMERA_IMAGE_SOFT_FAILURES) &&
      this._imgFailures > 0;
    const retrying = !unavailable && this._imgError && !silent;
    const stale = retrying && this._imgFailures >= CAMERA_IMAGE_SOFT_FAILURES;
    const playerClass = `live ${this._streamPlaying ? "playing" : ""}`;
    // The last picture this browser saw, under everything: on a switch it
    // fills the stage until the camera's own still is in, and for a camera
    // that is off it stays, dimmed, under the notice.
    const thumb = cam.camera ? this._thumbFor(cam.camera) : undefined;
    const stillPending = !silent && ((showStill && !this._frozen && !this._stillAt) || (retrying && !stale));
    // Just switched on and not answering yet: starting, with the ring, not a fault.
    const starting = booting && (unavailable || silent);
    const loading = starting || (stillPending && !showPlayer) || (streaming && !this._streamPlaying);
    const picture = html`
      ${thumb
        ? // Always at the bottom, under the still and the player: whatever is
          // between two pictures — a new still on its way, a retry, the video
          // starting — shows the last one instead of an empty grey stage.
          html`<img class="last-picture ${(unavailable || silent) && !starting ? "off" : ""}" src=${thumb} alt="" aria-hidden="true" />`
        : nothing}
      ${showStill
        ? keyed(
            cam.id,
            html`<img
              class="still ${silent ? "probing" : ""}"
              src=${this._frozen ?? url!}
              alt=${this._cameraName(cam)}
              @load=${this._imgLoaded}
              @error=${this._imgFailed}
            />`,
          )
        : showPlayer || silent || starting || stopping || (retrying && (thumb || !stale))
          ? nothing
          : html`<div class="placeholder ${thumb ? "over" : ""}">
              <ha-icon icon=${offAtPlug ? "mdi:power-plug-off-outline" : unavailable ? "mdi:video-off-outline" : "mdi:image-off-outline"}></ha-icon>
              <span>${offAtPlug ? this._t("camera_off") : unavailable ? this._t("camera_unavailable") : this._t("camera_no_current_picture")}</span>
            </div>`}
      ${starting || stopping
        ? html`<div class="busy ${stopping ? "dim" : ""}" role="status">
            ${renderLoadingIndicator({ contained: true, size: 56 })}
            <span>${stopping ? this._t("camera_stopping") : this._t("camera_starting")}</span>
          </div>`
        : nothing}
      ${silent && !starting && !stopping
        ? html`<div class="placeholder ${thumb ? "over" : ""}">
            <ha-icon icon="mdi:video-off-outline"></ha-icon>
            <span>${this._t("camera_unavailable")}</span>
          </div>`
        : nothing}
      ${loading && !starting && !stopping
        ? html`<div class="loading">${renderLoadingIndicator({ contained: true, size: 56, label: this._t("camera_loading_live") })}</div>`
        : nothing}
      ${showPlayer
        ? mode === "webrtc" && customElements.get("ha-web-rtc-player")
          ? html`<ha-web-rtc-player class=${playerClass} .hass=${this.hass} .entityid=${cam.camera} .muted=${this._muted} .playsInline=${true} .controls=${false}></ha-web-rtc-player>`
          : html`<ha-camera-stream class=${playerClass} .hass=${this.hass} .stateObj=${st} .muted=${this._muted} .controls=${false} allow-exoplayer></ha-camera-stream>`
        : nothing}
    `;
    const kindColor = detection ? KIND_COLOR[detection] : undefined;
    return html`
      <div
        class="swiper stage"
        style=${`border-radius: ${CAMERA_STAGE_RADIUS}px;`}
        @pointerdown=${(e: PointerEvent) => {
          this._touch();
          this._zoomDown(e);
        }}
        @pointermove=${(e: PointerEvent) => {
          this._touch();
          this._zoomMove(e);
        }}
        @pointerup=${this._zoomUp}
        @pointercancel=${this._zoomUp}
        @wheel=${this._zoomWheel}
        @keydown=${this._touch}
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        ${picture}
        <div class="pills top-left">
          ${streaming
            ? html`<span class="pill live-pill"><span class="dot"></span>${this._streamPlaying ? this._t("camera_live") : this._t("camera_loading_live")}</span>`
            : stale
              ? html`<span class="pill"><ha-icon icon="mdi:image-off-outline"></ha-icon>${this._t("camera_no_current_picture")}</span>`
              : !unavailable && this._stillAt && this._config?.show_still_time !== false
                ? html`<span
                    class="pill compact"
                    title=${this._t("camera_still", { time: this._time(this._stillAt) })}
                    aria-label=${this._t("camera_still", { time: this._time(this._stillAt) })}
                    ><ha-icon icon="mdi:image-outline"></ha-icon>${this._time(this._stillAt)}</span
                  >`
                : nothing}
        </div>
        <div class="pills top-right">
          ${detection && !ringing
            ? html`<span class="pill kind" style=${`--kind: ${kindColor};`}><ha-icon icon=${KIND_ICON[detection]}></ha-icon>${this._kindLabel(detection)}</span>`
            : nothing}
        </div>
        ${this._notice ? html`<div class="notice" role="status">${this._notice}</div>` : nothing}
        <div class="pills bottom-left">
          ${this._talk ? html`<span class="pill talk"><ha-icon icon="mdi:microphone"></ha-icon>${this._t("camera_talk_active")}</span>` : nothing}
          ${openDoors.map(
            (d) => html`<span class="pill door"><ha-icon icon="mdi:door-open"></ha-icon>${this._doorOpenedLabel(d)}</span>`,
          )}
        </div>
        ${streaming && (this._config?.live_audio === "button" || this._config?.live_audio === "on")
          ? html`<button
              class="fs-button audio-button"
              aria-label=${this._t(this._muted ? "camera_sound_on" : "camera_sound_off")}
              aria-pressed=${this._muted ? "false" : "true"}
              title=${this._t(this._muted ? "camera_sound_on" : "camera_sound_off")}
              @click=${this._toggleSound}
            >
              <ha-icon icon=${this._muted ? "mdi:volume-off" : "mdi:volume-high"}></ha-icon>
            </button>`
          : nothing}
        ${unavailable
          ? nothing
          : html`<button
              class="fs-button"
              aria-label=${this._t(this._inFullscreen ? "camera_fullscreen_exit" : "camera_fullscreen")}
              title=${this._t(this._inFullscreen ? "camera_fullscreen_exit" : "camera_fullscreen")}
              @click=${this._fullscreen}
            >
              <ha-icon icon=${this._inFullscreen ? "mdi:fullscreen-exit" : "mdi:fullscreen"}></ha-icon>
            </button>`}
      </div>
    `;
  }

  /**
   * Pan and tilt, and the saved positions, under the buttons. Only for a
   * camera that is there: a camera that is off cannot turn its head. A press
   * keeps a live view going, as a touch on the picture does.
   */
  private _renderControls(cam: CameraEntry): TemplateResult | typeof nothing {
    const ptz = cam.ptz;
    const presetState = cam.presets ? this.hass?.states[cam.presets] : undefined;
    const options = presetState && presetState.state !== "unavailable" ? ((presetState.attributes.options as string[] | undefined) ?? []) : [];
    const hasPad = !!(ptz?.left || ptz?.right || ptz?.up || ptz?.down);
    if (!hasPad && !options.length) return nothing;
    const { prefix, labels } = presetLabels(options);
    const working = this._working;
    const choose = (option: string) => {
      this._controller.touch();
      void this._quietCall("select", "select_option", cam.presets!, { option });
    };
    // A cross, as on a remote: up above, down below, left and right beside.
    const arrow = (dir: "up" | "down" | "left" | "right", area: string) =>
      ptz?.[dir]
        ? html`<button
            class="pad-button"
            ?disabled=${working}
            style=${`grid-area: ${area};`}
            aria-label=${this._t(`camera_move_${dir}` as TranslationKey)}
            title=${this._t(`camera_move_${dir}` as TranslationKey)}
            @pointerdown=${(e: PointerEvent) => this._startMove(e, ptz[dir]!)}
            @pointermove=${this._watchMove}
            @pointerup=${() => this._endMove(ptz[dir]!)}
            @pointercancel=${this._stopMove}
            @pointerleave=${this._stopMove}
            @contextmenu=${(e: Event) => e.preventDefault()}
            @keydown=${(e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                this._move(ptz[dir]!);
              }
            }}
          >
            <ha-icon icon=${`mdi:chevron-${dir}`}></ha-icon>
          </button>`
        : nothing;
    return html`
      <div class="controls">
        ${hasPad
          ? html`<div class="pad" role="group" aria-label=${this._t("camera_ptz")}>
              ${arrow("up", "u")}${arrow("left", "l")}<span class="pad-hub" style="grid-area: c;"></span>${arrow("right", "r")}${arrow("down", "d")}
            </div>`
          : nothing}
        ${options.length
          ? html`<div
              class="presets"
              role="group"
              aria-label=${prefix ?? this._t("camera_presets")}
              style=${`--m3-camera-presets-min: calc(${Math.max(...labels.map((l) => l.trim().length))}ch + 30px);`}
            >
              <span class="presets-label">${prefix ?? this._t("camera_presets")}</span>
              <div class="preset-grid">
                ${options.map(
                  (o, i) => html`<button
                    class="preset ${presetState?.state === o ? "active" : ""}"
                    ?disabled=${working}
                    aria-label=${o}
                    title=${o}
                    @click=${() => choose(o)}
                  >
                    ${labels[i]}
                  </button>`,
                )}
              </div>
            </div>`
          : nothing}
      </div>
    `;
  }

  private _moveTimer?: number;

  /** Where the finger went down, until it is known to be a press and not a scroll. */
  private _movePress?: { x: number; y: number };

  /**
   * Held down, an arrow keeps the camera turning, a step at a time. A finger
   * gets a moment first: one that starts a scroll on an arrow is gone by then
   * and must not turn the camera. One that lifts before that was a tap.
   */
  private _startMove(e: PointerEvent, entity: string): void {
    if (e.button !== 0) return;
    this._stopMove();
    const repeat = (): void => {
      this._move(entity);
      this._moveTimer = window.setTimeout(repeat, CAMERA_MOVE_REPEAT_MS);
    };
    const step = (): void => {
      this._movePress = undefined;
      this._move(entity);
      this._moveTimer = window.setTimeout(repeat, CAMERA_MOVE_HOLD_MS);
    };
    if (e.pointerType === "mouse") {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      step();
      return;
    }
    this._movePress = { x: e.clientX, y: e.clientY };
    this._moveTimer = window.setTimeout(step, CAMERA_MOVE_PRESS_MS);
  }

  private _watchMove = (e: PointerEvent): void => {
    const p = this._movePress;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > CAMERA_MOVE_SLOP_PX) this._stopMove();
  };

  private _endMove(entity: string): void {
    const tap = !!this._movePress;
    this._stopMove();
    if (tap) this._move(entity);
  }

  private _stopMove = (): void => {
    this._movePress = undefined;
    if (this._moveTimer !== undefined) window.clearTimeout(this._moveTimer);
    this._moveTimer = undefined;
  };

  private _move(entity: string): void {
    this._controller.touch();
    void this._quietCall("button", "press", entity).then((ok) => {
      // At the end of its travel a camera answers with an error each step: stop asking.
      if (!ok) this._stopMove();
    });
  }

  /**
   * A service call without Home Assistant's own error toast, which for a
   * camera at the end of its travel is a paragraph of JSON — twice, when held.
   * The card says it in a few words on the picture instead.
   */
  private async _quietCall(domain: string, service: string, entity: string, data: Record<string, unknown> = {}): Promise<boolean> {
    if (!this.hass) return false;
    try {
      await this.hass.callWS({ type: "call_service", domain, service, service_data: data, target: { entity_id: entity } });
      return true;
    } catch (e) {
      const msg = errorReason(e, this._lang);
      this._notice = isConnectionLost(e)
        ? msg
        : /range|LOCKED_ROTOR/i.test(msg)
          ? this._t("camera_move_limit")
          : /BUSY/i.test(msg)
            ? this._t("camera_move_busy")
            : this._t("camera_move_failed");
      if (this._noticeTimer !== undefined) window.clearTimeout(this._noticeTimer);
      this._noticeTimer = window.setTimeout(() => (this._notice = undefined), CAMERA_NOTICE_MS);
      return false;
    }
  }

  @state() private _notice?: string;
  private _noticeTimer?: number;

  /**
   * The camera's plug came on a short while ago: a camera that does not
   * answer yet is starting, not missing. A Tapo takes half a minute to join
   * the network and Home Assistant longer to notice.
   */
  private _booting(cam: CameraEntry): boolean {
    const plug = cam.power ? this.hass?.states[cam.power] : undefined;
    if (!plug || plug.state !== "on") return false;
    return this._now - Date.parse(plug.last_changed) < CAMERA_BOOT_MS;
  }

  /** Without a camera there is no picture to carry Talk's pill: it gets a row of its own. */
  private _renderStatus(): TemplateResult | typeof nothing {
    // The door button shows its own state; only Talk needs a pill here.
    if (!this._talk) return nothing;
    return html`<div class="status-row">
      <span class="pill talk"><ha-icon icon="mdi:microphone"></ha-icon>${this._t("camera_talk_active")}</span>
    </div>`;
  }

  private _doorOpen(door: CameraDoor): boolean {
    const fb = door.feedback_entity;
    if (fb && !fb.startsWith("event.")) return DOOR_OPEN_STATES.has(this.hass?.states[fb]?.state ?? "");
    const until = this._doorUntil[door.key] ?? 0;
    return this._now < until || Date.now() < until;
  }

  private _renderActions(cam: CameraEntry, unavailable: boolean): TemplateResult {
    const working = this._working;
    const mode = cam.camera ? liveMode(cam.live_provider, this._featuresOf(cam)) : "image";
    const doors = cameraDoors(cam);
    // Without a camera there is nothing to watch: opening a door takes a wide button.
    const doorWide = !cam.camera && doors.length > 0;
    // A slider needs the width: each takes a row of its own under the buttons.
    const slides = doors.filter((d) => this._slideStyle(d));
    const tapDoors = doors.filter((d) => !this._slideStyle(d));
    const icons: Array<{ key: string; icon: string; label: string; run: () => void; door?: CameraDoor; on?: boolean; pending?: boolean }> = [];
    if (!doorWide) {
      for (const d of tapDoors) {
        icons.push({ key: d.key, icon: d.icon ?? "mdi:lock-outline", label: d.name ?? this._t("camera_open_door"), run: () => this._requestDoor(d), door: d });
      }
    }
    const custom = [...(cam.actions ?? [])].sort((a, b) => Number(!!b.primary) - Number(!!a.primary));
    custom.forEach((a, i) =>
      icons.push({
        key: `a${i}`,
        icon: a.icon,
        label: a.name ?? a.icon,
        run: () => this._runCustom(a),
        on: a.entity ? ACTION_ON_STATES.has(this.hass?.states[a.entity]?.state ?? "") : undefined,
        pending:
          (a.entity ? this._isPending(a.entity) : false) ||
          anyRunning(this.hass?.states ?? {}, a.busy) ||
          anyRunning(this.hass?.states ?? {}, a.busy_off),
      }),
    );
    const overflow = icons.length > CAMERA_MAX_ICON_BUTTONS;
    const shown = overflow ? icons.slice(0, CAMERA_MAX_ICON_BUTTONS - 1) : icons;
    const rest = overflow ? icons.slice(CAMERA_MAX_ICON_BUTTONS - 1) : [];
    const slider = slides.map((d) => html`<div class="actions">${this._renderDoorSlide(d)}</div>`);
    const wide = doorWide ? tapDoors : [];
    if (mode === "image" && !icons.length && !wide.length) return html`${slider}`;
    return html`
      <div class="actions">
        ${wide.map((d) => this._renderDoorButton(d, "primary"))}
        ${mode !== "image"
          ? html`<button class="primary watch-live ${this._live ? "on" : ""}" ?disabled=${unavailable || working} @click=${this._toggleLive}>
              <ha-icon icon=${this._live ? "mdi:stop" : "mdi:play"}></ha-icon>
              <span>${this._live ? this._t("camera_stop_live") : this._t("camera_watch_live")}</span>
            </button>`
          : nothing}
        ${shown.map((b) =>
          b.door
            ? this._renderDoorButton(b.door, "round")
            : html`<button
                class="round ${b.on ? "on" : ""} ${b.pending ? "pending" : ""}"
                ?disabled=${working}
                aria-label=${b.label}
                title=${b.label}
                aria-busy=${b.pending ? "true" : nothing}
                aria-pressed=${b.on === undefined ? nothing : String(b.on)}
                @click=${b.run}
              ><ha-icon icon=${b.icon}></ha-icon></button>`,
        )}
        ${rest.length
          ? html`<button
              class="round"
              aria-label=${this._t("camera_more")}
              title=${this._t("camera_more")}
              aria-haspopup="listbox"
              aria-expanded=${String(this._menuOpen)}
              @click=${(e: Event) => {
                this._menuOpen = true;
                openDropdownMenu({
                  anchor: e.currentTarget as HTMLElement,
                  label: this._t("camera_more"),
                  items: rest.map((b) => ({ value: b.key, label: b.label, icon: b.icon })),
                  onSelect: (key) => rest.find((b) => b.key === key)?.run(),
                  onClose: () => (this._menuOpen = false),
                });
              }}
            >
              <ha-icon icon="mdi:dots-horizontal"></ha-icon>
            </button>`
          : nothing}
      </div>
      ${slider}
    `;
  }

  /**
   * While it rings: Talk (with a talk action) | Open door (with a door action) | Ignore.
   * A door slider takes a row of its own under Talk, with Ignore beside it when there is no Talk.
   */
  private _renderRingActions(cam: CameraEntry): TemplateResult {
    const talk = cam.talk_action
      ? html`<button class="tonal talk ${this._talk ? "on" : ""}" aria-pressed=${String(this._talk)} @click=${this._toggleTalk}>
          <ha-icon icon=${cam.talk_action.icon ?? "mdi:microphone"}></ha-icon>
          <span>${cam.talk_action.name ?? this._t("camera_talk")}</span>
        </button>`
      : nothing;
    const ignore = html`<button class="round ignore" aria-label=${this._t("camera_ignore")} title=${this._t("camera_ignore")} @click=${this._ignore}>
      <ha-icon icon="mdi:close"></ha-icon>
    </button>`;
    const doors = cameraDoors(cam);
    const slides = doors.filter((d) => this._slideStyle(d));
    const tapDoors = doors.filter((d) => !this._slideStyle(d));
    if (slides.length || tapDoors.length > 1) {
      // Sliders, or two doors: Talk and Ignore keep their row, and the doors
      // get a row under it, side by side, each slider a row of its own.
      // Ignore goes with the last door when there is no Talk.
      const ignoreUp = !!cam.talk_action;
      return html`
        ${ignoreUp ? html`<div class="actions ring-actions">${talk}${ignore}</div>` : nothing}
        ${tapDoors.length
          ? html`<div class="actions ring-actions">
              ${tapDoors.map((d) => this._renderDoorButton(d, "primary", "door"))}${!ignoreUp && !slides.length ? ignore : nothing}
            </div>`
          : nothing}
        ${slides.map(
          (d, i) => html`<div class="actions ring-actions">
            ${this._renderDoorSlide(d)}${!ignoreUp && i === slides.length - 1 ? ignore : nothing}
          </div>`,
        )}
      `;
    }
    return html`
      <div class="actions ring-actions">
        ${talk}
        ${tapDoors.map((d) => this._renderDoorButton(d, "primary", "door"))}
        ${ignore}
      </div>
    `;
  }

  /** In a row that scrolls, the chosen chip is brought into it — a ring or `default_camera` picks one the finger did not. */
  private _showActiveChip(): void {
    const row = this.renderRoot.querySelector<HTMLElement>(".chips:not(.wrap)");
    const chip = row?.querySelector<HTMLElement>(".chip.active");
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    const left = chip.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
    row.scrollTo({ left: left - (row.clientWidth - chip.offsetWidth) / 2, behavior: shouldAnimate(this._config?.animation) ? "smooth" : "auto" });
  }

  private _renderChips(): TemplateResult {
    const layout = this._config?.chip_layout;
    return html`
      <!-- Scrolls sideways: a swipe here must not change the dashboard view. -->
      <div
        class="swiper chips ${layout === "wrap" || layout === "icons" ? "wrap" : ""}"
        role="tablist"
        aria-label=${this._t("camera_cameras")}
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        ${this._cameras.map((c) => {
          const active = c.id === this._selected;
          return html`<button
            class="chip ${active ? "active" : ""}"
            role="tab"
            aria-selected=${String(active)}
            aria-label=${this._cameraName(c)}
            title=${layout === "icons" ? this._cameraName(c) : nothing}
            @click=${() => this._select(c.id)}
          >
            <ha-icon icon=${c.icon ?? this._defaultIcon(c)}></ha-icon>
            ${layout === "icons" && !active ? nothing : html`<span>${this._cameraName(c)}</span>`}
          </button>`;
        })}
      </div>
    `;
  }

  private _renderTimeline(cam: CameraEntry, events: CameraEvent[]): TemplateResult {
    const hours = this._config?.events_hours ?? DEFAULT_CAMERA_EVENTS_HOURS;
    const max = this._config?.max_events ?? DEFAULT_CAMERA_MAX_EVENTS;
    const midnight = new Date(this._now);
    midnight.setHours(0, 0, 0, 0);
    // "Today" only while every event shown is from today; once yesterday's
    // evening is in the row too, the heading names the hours it covers.
    const today = events.filter((e) => e.at >= midnight.getTime()).length;
    const heading =
      hours <= 24 && today === events.length
        ? localizeCount("camera_events_today", today, this._lang)
        : localizeCount("camera_events_hours", events.length, this._lang, { h: hours });
    if (!events.length) return html``;
    const all = this._config?.events_all_action;
    return html`
      <div class="timeline-head">
        <span>${heading}</span>
        ${all ? html`<button class="link" @click=${() => void this._run(all)}>${this._t("camera_events_all")}</button>` : nothing}
      </div>
      <div
        class="swiper timeline"
        role="list"
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        ${events.slice(0, max).map((e) => {
          const preview = cam.snapshot_url_template ? fillEventTemplate(cam.snapshot_url_template, cam, e) : undefined;
          return html`<button class="event m3-no-state" role="listitem" @click=${() => this._openEvent(cam, e)} aria-label=${`${this._kindLabel(e.kind)} ${this._time(e.at)}`}>
            <span class="thumb" style=${`--kind: ${KIND_COLOR[e.kind]}; --kind-fg: ${tintInk(this, KIND_COLOR[e.kind], undefined, TINT.container, 3)};`}>
              <ha-icon class="big" icon=${KIND_ICON[e.kind]}></ha-icon>
              ${preview
                ? html`<img src=${preview} alt="" loading="lazy" @error=${(ev: Event) => ((ev.target as HTMLElement).parentElement!.classList.remove("has-picture"))} @load=${(ev: Event) => (ev.target as HTMLElement).parentElement!.classList.add("has-picture")} />
                    <span class="badge"><ha-icon icon=${KIND_ICON[e.kind]}></ha-icon></span>`
                : nothing}
            </span>
            <span class="event-kind">${this._kindLabel(e.kind)}</span>
            <span class="event-time">${this._time(e.at)}</span>
          </button>`;
        })}
      </div>
    `;
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    confirmDialogStyles,
    foldArrowStyles,
    
    loadingIndicatorStyles,
    css`
      /* The dryer's pill: the same size, so a camera card beside an appliance card matches. */
      .power-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        height: ${APPLIANCE_PILL_HEIGHT}px;
        padding: 0 10px 0 8px;
        border-radius: ${APPLIANCE_PILL_RADIUS}px;
        line-height: 1;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
      }
      .power-pill ha-icon {
        display: flex;
        --mdc-icon-size: 15px;
        width: 15px;
        height: 15px;
      }
      .card-inner {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        padding: var(--m3-group-padding, 12px);
        color: var(--cam-text);
        transition: background 300ms ease;
      }
      /* A ring turns the card into the info container. */
      .card-inner.ringing {
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_RING_COLOR)} 20%, var(--ha-card-background, var(--card-background-color)));
      }
      .card-inner.ringing .m3-icon-swatch {
        animation: cam-ring 1.6s ${unsafeCSS(STANDARD_EASING)} infinite;
      }
      @keyframes cam-ring {
        0% { box-shadow: 0 0 0 0 color-mix(in srgb, ${unsafeCSS(CAMERA_RING_COLOR)} 55%, transparent); }
        70% { box-shadow: 0 0 0 12px transparent; }
        100% { box-shadow: 0 0 0 0 transparent; }
      }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
      }

      .battery {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 32px;
        padding: 0 12px;
        border-radius: 16px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
      }
      .battery ha-icon {
        --mdc-icon-size: 18px;
      }
      /* Readings beside the name; where the name would be cut short, they
         take a line of their own under it instead. */
      .m3-header {
        flex-wrap: wrap;
        row-gap: 8px;
      }
      .m3-header .m3-text-block {
        flex: 1 1 120px;
      }
      .header-pills {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .battery.sensor {
        border: none;
        font: inherit;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: inherit;
        cursor: pointer;
      }
      .battery.sensor:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .battery.low {
        color: var(--error-color, #db4437);
        background: color-mix(in srgb, var(--error-color, #db4437) 16%, transparent);
      }

      .stage {
        position: relative;
        aspect-ratio: 16 / 9;
        overflow: hidden;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
      }
      .stage:fullscreen {
        border-radius: 0 !important;
        background: #000;
        /* The fingers zoom the picture, not the page. */
        touch-action: none;
      }
      /* In full screen every layer shows the whole picture, black around it
         (not a blown-up copy behind it), and they zoom and move together. */
      .stage:fullscreen .still,
      .stage:fullscreen .last-picture,
      .stage:fullscreen .live {
        object-fit: contain;
        transform: var(--m3-cam-zoom, none);
        transform-origin: 0 0;
      }
      .still,
      .live {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .stage:fullscreen .still {
        object-fit: contain;
      }
      .last-picture {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      /* Off: the last picture, dimmed and grey, so it reads as the past. */
      /* Still asked for behind the notice, so the camera shows once it answers. */
      .still.probing {
        opacity: 0;
      }
      .last-picture.off {
        filter: grayscale(1) brightness(0.45);
      }
      .placeholder.over {
        color: #fff;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
      }
      @keyframes cam-dim {
        from {
          background: transparent;
        }
      }
      .placeholder.over ha-icon {
        opacity: 0.9;
      }
      /* Loading: Material's expressive indicator, in the middle of the picture. */
      .loading,
      .busy {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        pointer-events: none;
      }
      /* Starting or switching off: the indicator with the word under it, one block. */
      .busy {
        color: #fff;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
      }
      .busy.dim {
        background: color-mix(in srgb, #000 45%, transparent);
        animation: cam-dim 400ms ease-out;
      }
      @keyframes cam-spin {
        to {
          transform: rotate(360deg);
        }
      }
      /* The player fades in over the still once it shows a picture. */
      .live {
        opacity: 0;
        transition: opacity 280ms ${unsafeCSS(STANDARD_EASING)};
      }
      .live.playing {
        opacity: 1;
        /* A stream that is not 16:9 is letterboxed inside the player; the bars
           are black, not the still showing through at the sides (#91). */
        background: #000;
      }
      .placeholder {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        color: var(--cam-secondary);
        font-size: calc(14px * var(--m3-font-scale, 1));
      }
      .placeholder ha-icon {
        --mdc-icon-size: 36px;
        opacity: 0.6;
      }
      .pills {
        position: absolute;
        display: flex;
        flex-direction: column;
        gap: 6px;
        pointer-events: none;
      }
      .top-left { top: 10px; left: 10px; align-items: flex-start; }
      .top-right { top: 10px; right: 10px; align-items: flex-end; }
      .bottom-left { bottom: 10px; left: 10px; align-items: flex-start; }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 30px;
        padding: 0 12px;
        border-radius: 15px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: #fff;
        background: color-mix(in srgb, #000 55%, transparent);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        white-space: nowrap;
      }
      .pill ha-icon {
        --mdc-icon-size: 16px;
      }
      /* The still's time: small, so it hides as little of the picture as it can. */
      .pill.compact {
        gap: 4px;
        height: 22px;
        padding: 0 8px;
        border-radius: 11px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        background: color-mix(in srgb, #000 45%, transparent);
      }
      .pill.compact ha-icon {
        --mdc-icon-size: 13px;
      }
      .pill.kind {
        color: #1c1c1c;
        background: color-mix(in srgb, var(--kind) 88%, transparent);
      }
      .pill.door {
        color: #1c1c1c;
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 90%, transparent);
      }
      .live-pill .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #ef5350;
        animation: cam-dot 1.4s ease-in-out infinite;
      }
      @keyframes cam-dot {
        50% { opacity: 0.35; }
      }
      .status-row {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .fs-button {
        position: absolute;
        right: 10px;
        bottom: 10px;
        width: 40px;
        height: 40px;
        border-radius: 12px;
        border: none;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #fff;
        background: color-mix(in srgb, #000 45%, transparent);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        cursor: pointer;
      }
      .audio-button {
        right: 58px;
      }

      .actions {
        display: flex;
        gap: 8px;
      }
      /* Narrow (a phone): the round buttons give the label its room. */
      .card-inner {
        container-type: inline-size;
      }
      @container (max-width: 400px) {
        .round {
          width: 48px !important;
          height: 48px !important;
          align-self: center;
        }
        .primary,
        .tonal {
          padding: 0 14px;
          gap: 6px;
        }
      }
      /* A half column: the button with the words gets a row to itself, the
         round ones share the one below it. */
      @container (max-width: 260px) {
        .card-inner .actions {
          flex-wrap: wrap;
          justify-content: center;
        }
        .card-inner .actions .primary,
        .card-inner .actions .tonal {
          flex: 1 1 100%;
          height: 48px;
          font-size: calc(14px * var(--m3-font-scale, 1));
          padding: 0 10px;
        }
        .card-inner .slide-label {
          display: none;
        }
        .card-inner .actions .round {
          width: 44px !important;
          height: 44px !important;
        }
      }
      .actions button {
        font: inherit;
        cursor: pointer;
        border: none;
        -webkit-tap-highlight-color: transparent;
        transition: border-radius 200ms ${unsafeCSS(STANDARD_EASING)}, background 200ms ease, transform 120ms ease;
      }
      .actions button:active {
        border-radius: 16px;
      }
      .actions button[disabled] {
        opacity: 0.5;
        cursor: default;
      }
      .actions .primary,
      .actions .tonal {
        font-size: calc(16px * (1 + var(--m3-font-scale, 1)) / 2);
        padding: 0 12px;
      }
      .primary ha-icon {
        flex: none;
      }
      .primary,
      .tonal {
        flex: 1;
        min-width: 0;
        height: 56px;
        border-radius: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 0 18px;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
      }
      .primary span,
      .tonal span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .primary {
        background: ${unsafeCSS(CAMERA_PERSON_COLOR)};
        color: #1c1c1c;
      }
      /* Not ".live": that is the player, positioned over the stage. */
      .primary.watch-live:not(.on) {
        background: var(--cam-live, ${unsafeCSS(CAMERA_PERSON_COLOR)});
        color: var(--cam-live-ink, #1c1c1c);
      }
      .primary.on {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
        color: var(--cam-text);
      }
      .tonal {
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_RING_COLOR)} 85%, white 15%);
        color: #1c1c1c;
      }
      .tonal.on {
        background: ${unsafeCSS(CAMERA_RING_COLOR)};
        box-shadow: inset 0 0 0 2px color-mix(in srgb, #fff 60%, transparent);
      }
      .round {
        flex: 0 0 auto;
        width: 56px;
        height: 56px;
        border-radius: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--cam-text);
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
      }
      .round:hover {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
      }
      .round.on {
        background: ${unsafeCSS(CAMERA_PERSON_COLOR)};
        color: #1c1c1c;
      }
      /* Pan and tilt on the left as a cross, the saved positions beside it;
         when their names need more room than is left there, they go below. */
      .controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 16px;
        padding: 4px 0;
      }
      .pad {
        flex: 0 0 auto;
        display: grid;
        grid-template-areas: ". u ." "l c r" ". d .";
        grid-template-columns: repeat(3, 44px);
        grid-template-rows: repeat(3, 44px);
        gap: 2px;
        padding: 6px;
        border-radius: 50%;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
      }
      .pad-button {
        width: 44px;
        height: 44px;
        border: none;
        border-radius: 22px;
        padding: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        color: var(--cam-text);
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
        --mdc-icon-size: 26px;
        touch-action: manipulation;
        user-select: none;
        -webkit-user-select: none;
        -webkit-tap-highlight-color: transparent;
        transition: background 160ms ease, transform 120ms ease;
      }
      .pad-button:active {
        background: ${unsafeCSS(CAMERA_PERSON_COLOR)};
        color: #1c1c1c;
        transform: scale(0.94);
      }
      .pad-hub {
        width: 14px;
        height: 14px;
        margin: auto;
        border-radius: 50%;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
      }
      .presets {
        flex: 1 1 0;
        min-width: min(100%, var(--m3-camera-presets-min, 120px));
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .presets-label {
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--cam-secondary);
      }
      /* Each position as wide as its name: short ones stay round, long ones
         become pills, and a row shares out what is left over. */
      .preset-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .preset {
        flex: 1 0 auto;
        min-width: 44px;
        max-width: 100%;
        height: 44px;
        padding: 0 14px;
        border-radius: 22px;
        border: none;
        font: inherit;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        cursor: pointer;
        color: var(--cam-text);
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
        -webkit-tap-highlight-color: transparent;
        transition: border-radius 200ms ${unsafeCSS(STANDARD_EASING)}, background 200ms ease;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .preset:active {
        border-radius: 12px;
      }
      .preset:hover {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
      }
      .preset.active {
        background: ${unsafeCSS(CAMERA_PERSON_COLOR)};
        color: #1c1c1c;
      }
      /* A short word on the picture when a move did not work. */
      .notice {
        position: absolute;
        left: 50%;
        bottom: 14px;
        transform: translateX(-50%);
        padding: 8px 14px;
        border-radius: 16px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: #fff;
        background: color-mix(in srgb, #000 62%, transparent);
        width: max-content;
        max-width: calc(100% - 24px);
        box-sizing: border-box;
        text-align: center;
        pointer-events: none;
        animation: cam-fade 180ms ease-out;
      }
      @keyframes cam-fade {
        from {
          opacity: 0;
          transform: translate(-50%, 6px);
        }
      }
      /* Standing still while the cameras switch on or off. */
      .pad-button[disabled],
      .preset[disabled] {
        opacity: 0.38;
        cursor: default;
        pointer-events: none;
      }
      /* The button that started it keeps its colour and ring, only dimmed. */
      .actions button.round.pending[disabled] {
        opacity: 0.75;
      }
      .preset:focus-visible,
      .pad-button:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      /* Pressed, waiting for the entity: a ring runs round the button and the
         icon breathes, until the state changes. */
      .round.pending {
        position: relative;
      }
      .round.pending::after {
        content: "";
        position: absolute;
        inset: -4px;
        border-radius: 50%;
        border: 3px solid transparent;
        border-top-color: ${unsafeCSS(CAMERA_PERSON_COLOR)};
        border-right-color: ${unsafeCSS(CAMERA_PERSON_COLOR)};
        animation: cam-spin 1s linear infinite;
      }
      .round.pending ha-icon {
        animation: cam-breathe 1.2s ease-in-out infinite;
      }
      @keyframes cam-breathe {
        50% {
          opacity: 0.35;
        }
      }

      /* The door button: a pill with a closed lock; squarer while the door
         opens, with a sweep and a nudging lock; square and lighter once open. */
      .door-button {
        position: relative;
        overflow: hidden;
        isolation: isolate;
        transition:
          border-radius 420ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)},
          background 260ms ease,
          color 260ms ease !important;
      }
      .door-button.opening,
      .door-button.open {
        border-radius: 16px;
        cursor: default;
      }
      /* The lock does not answer. */
      .door-button.gone,
      .door-slide.gone {
        opacity: 0.45;
        cursor: default;
      }
      .door-button.opening::before {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        background: linear-gradient(
          90deg,
          transparent 0%,
          color-mix(in srgb, #fff 45%, transparent) 50%,
          transparent 100%
        );
        transform: translateX(-100%);
        animation: cam-door-sweep 1.1s ${unsafeCSS(STANDARD_EASING)} infinite;
      }
      .door-button.round.opening {
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 35%, transparent);
      }
      .door-button.opening ha-icon {
        animation: cam-door-nudge 0.9s ease-in-out infinite;
      }
      .door-button.open {
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 26%, transparent);
        color: var(--cam-text);
        box-shadow: inset 0 0 0 1.5px color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 70%, transparent);
      }
      .door-button.open.timed::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 55%, transparent);
        transform-origin: left center;
        animation: cam-door-drain var(--door-left, 3000ms) linear forwards;
      }
      .door-button.closing ha-icon {
        animation: cam-door-snap 480ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)};
      }
      @keyframes cam-door-drain {
        from { transform: scaleX(1); }
        to { transform: scaleX(0); }
      }
      @keyframes cam-door-snap {
        0% { transform: translateY(-5px) rotate(-14deg) scale(1.2); }
        55% { transform: translateY(1px) rotate(3deg) scale(0.95); }
        100% { transform: none; }
      }
      .door-button.open ha-icon {
        animation: cam-door-pop 360ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)};
      }
      .door-button.opening:active,
      .door-button.open:active {
        border-radius: 16px;
      }
      /* The door slider: a track with the lock as its handle. */
      .door-slide {
        position: relative;
        flex: 1;
        min-width: 0;
        height: ${CAMERA_SLIDE_HEIGHT}px;
        border-radius: ${CAMERA_SLIDE_HEIGHT / 2}px;
        overflow: hidden;
        isolation: isolate;
        display: flex;
        align-items: center;
        justify-content: center;
        /* Less on the far side as the text grows: the handle stands on the left. */
        padding: 0 max(16px, calc(${CAMERA_SLIDE_HANDLE + CAMERA_SLIDE_PAD + 8}px - 200px * max(0, var(--m3-font-scale, 1) - 1))) 0 ${CAMERA_SLIDE_HANDLE + CAMERA_SLIDE_PAD + 8}px;
        box-sizing: border-box;
        user-select: none;
        -webkit-user-select: none;
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} calc(18% + var(--p) * 40%), transparent);
        transition:
          border-radius 420ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)},
          background 260ms ease;
      }
      .door-slide.dragging {
        transition: border-radius 420ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)};
      }
      .door-slide.opening,
      .door-slide.open {
        border-radius: 16px;
      }
      .door-slide.open {
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 26%, transparent);
        box-shadow: inset 0 0 0 1.5px color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 70%, transparent);
      }
      .door-slide:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .slide-label {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--cam-text);
        opacity: calc(0.9 - var(--p) * 1.3);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        pointer-events: none;
        transition: opacity 200ms ease;
      }
      .door-slide.opening .slide-label,
      .door-slide.open .slide-label {
        opacity: 1;
      }
      .slide-handle {
        position: absolute;
        top: ${CAMERA_SLIDE_PAD}px;
        left: ${CAMERA_SLIDE_PAD}px;
        width: ${CAMERA_SLIDE_HANDLE}px;
        height: ${CAMERA_SLIDE_HANDLE}px;
        border-radius: ${CAMERA_SLIDE_HANDLE / 2}px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: ${unsafeCSS(CAMERA_PERSON_COLOR)};
        color: #1c1c1c;
        /* Only the handle claims the touch: the rest of the card still scrolls. */
        touch-action: none;
        cursor: grab;
        transition:
          left ${CAMERA_SLIDE_SPRING_MS}ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)},
          border-radius 300ms ${unsafeCSS(STANDARD_EASING)},
          transform 180ms ${unsafeCSS(STANDARD_EASING)};
      }
      .door-slide.dragging .slide-handle {
        border-radius: 16px;
        cursor: grabbing;
        transition: border-radius 300ms ${unsafeCSS(STANDARD_EASING)};
      }
      .door-slide.opening .slide-handle,
      .door-slide.open .slide-handle {
        left: calc(100% - ${CAMERA_SLIDE_PAD + CAMERA_SLIDE_HANDLE}px);
        border-radius: 12px;
        cursor: default;
      }
      .door-slide.nudge .slide-handle {
        transform: translateX(10px);
      }
      .slide-handle ha-icon {
        --mdc-icon-size: 22px;
        display: flex;
        pointer-events: none;
      }
      .door-slide.opening::before {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, #fff 30%, transparent) 50%, transparent 100%);
        transform: translateX(-100%);
        animation: cam-door-sweep 1.1s ${unsafeCSS(STANDARD_EASING)} infinite;
      }
      .door-slide.open.timed::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: -1;
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_PERSON_COLOR)} 55%, transparent);
        transform-origin: left center;
        animation: cam-door-drain var(--door-left, 3000ms) linear forwards;
      }
      .door-slide.opening .slide-handle ha-icon {
        animation: cam-door-nudge 0.9s ease-in-out infinite;
      }
      .door-slide.open .slide-handle ha-icon {
        animation: cam-door-pop 360ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)};
      }
      .door-slide.closing .slide-handle ha-icon {
        animation: cam-door-snap 480ms ${unsafeCSS(CAMERA_DOOR_SPRING_EASING)};
      }
      @keyframes cam-door-sweep {
        to { transform: translateX(100%); }
      }
      @keyframes cam-door-nudge {
        0%, 100% { transform: rotate(0deg); }
        30% { transform: rotate(-12deg); }
        60% { transform: rotate(8deg); }
      }
      @keyframes cam-door-pop {
        0% { transform: scale(0.6); }
        100% { transform: scale(1); }
      }
      .actions ha-icon {
        --mdc-icon-size: 22px;
      }
      .actions button:focus-visible,
      .chip:focus-visible,
      .event:focus-visible,
      .fs-button:focus-visible,
      .link:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      .chips {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        scrollbar-width: none;
        margin: 0 calc(-1 * var(--m3-group-padding, 12px));
        padding: 0 var(--m3-group-padding, 12px);
      }
      .chips.wrap {
        flex-wrap: wrap;
        overflow-x: visible;
      }
      .chips.wrap .chip {
        max-width: 100%;
        box-sizing: border-box;
      }
      .chips.wrap .chip span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .chips::-webkit-scrollbar {
        display: none;
      }
      .chip {
        flex: 0 0 auto;
        height: 36px;
        padding: 0 14px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border-radius: 18px;
        border: 1px solid color-mix(in srgb, var(--primary-text-color) 18%, transparent);
        background: transparent;
        color: var(--cam-text);
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        transition: border-radius 220ms ${unsafeCSS(STANDARD_EASING)}, background 220ms ease;
      }
      .chip ha-icon {
        --mdc-icon-size: 18px;
      }
      .chip.active {
        border-radius: 12px;
        border-color: transparent;
        background: color-mix(in srgb, var(--primary-color) 22%, var(--ha-card-background, var(--card-background-color)));
      }

      .timeline-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--cam-secondary);
      }
      .link {
        border: none;
        background: none;
        font: inherit;
        font-weight: 700;
        color: var(--primary-color);
        cursor: pointer;
        padding: 4px 6px;
        border-radius: 8px;
      }
      .timeline {
        display: flex;
        gap: 10px;
        overflow-x: auto;
        scrollbar-width: none;
        margin: 0 calc(-1 * var(--m3-group-padding, 12px));
        padding: 0 var(--m3-group-padding, 12px) 2px;
      }
      .timeline::-webkit-scrollbar {
        display: none;
      }
      .event {
        flex: 0 0 auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
        align-items: flex-start;
        border: none;
        background: none;
        padding: 0;
        color: var(--cam-text);
        font: inherit;
        cursor: pointer;
        text-align: start;
      }
      .thumb {
        position: relative;
        width: 92px;
        height: 56px;
        border-radius: 16px;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        background: color-mix(in srgb, var(--kind) 18%, transparent);
        margin-bottom: 4px;
      }
      /* The picture covers the big icon once it has loaded; the small badge
         then says the kind. A picture that fails leaves the tonal tile. */
      .thumb img,
      .thumb .badge {
        visibility: hidden;
      }
      .thumb.has-picture img,
      .thumb.has-picture .badge {
        visibility: visible;
      }
      .thumb img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .thumb .big {
        --mdc-icon-size: 26px;
        color: var(--kind-fg, var(--kind));
      }
      .badge {
        position: absolute;
        left: 6px;
        bottom: 6px;
        width: 22px;
        height: 22px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--kind);
        background: color-mix(in srgb, #000 55%, transparent);
      }
      .badge ha-icon {
        --mdc-icon-size: 14px;
      }
      .event-kind {
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
      }
      .event-time {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--cam-secondary);
      }

      /* One event's clip, over the dashboard (#200). */
      dialog.clip {
        border: none;
        padding: 0;
        background: transparent;
        width: min(860px, 94vw);
        max-width: none;
        overflow: visible;
      }
      dialog.clip::backdrop {
        background: rgba(0, 0, 0, 0.55);
      }
      .clip-sheet {
        border-radius: 28px;
        padding: 12px;
        color: var(--primary-text-color);
        background: var(--card-background-color, #1c1b1f);
      }
      .clip-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 0 8px 8px;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
      }
      .clip-head > span {
        flex: 1;
        min-width: 0;
      }
      .clip-sound {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 40px;
        padding: 0 16px 0 12px;
        margin-right: 4px;
        border: none;
        border-radius: 20px;
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        white-space: nowrap;
        color: inherit;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
        cursor: pointer;
        --mdc-icon-size: 20px;
      }
      .clip-sound:focus-visible,
      .clip-close:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .clip-close {
        width: 40px;
        height: 40px;
        border: none;
        border-radius: 50%;
        padding: 0;
        display: grid;
        place-items: center;
        background: none;
        color: inherit;
        cursor: pointer;
      }
      .clip-stage {
        display: grid;
        place-items: center;
        min-height: 160px;
        border-radius: 16px;
        overflow: hidden;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);
        font-size: calc(14px * var(--m3-font-scale, 1));
      }
      .clip-stage video,
      .clip-stage img {
        display: block;
        width: 100%;
        max-height: 75dvh;
        object-fit: contain;
      }

      /* ring_overlay: fullscreen. A modal dialog sits in the top layer, above
         every container of the dashboard, without a Browser Mod. On a phone
         it rises from the bottom as a sheet. */
      dialog.ring-overlay {
        border: none;
        padding: 0;
        background: transparent;
        width: min(560px, 92vw);
        max-width: none;
        overflow: visible;
      }
      dialog.ring-overlay::backdrop {
        background: rgba(0, 0, 0, 0.55);
      }
      .overlay-sheet {
        background: color-mix(in srgb, ${unsafeCSS(CAMERA_RING_COLOR)} 20%, var(--ha-card-background, var(--card-background-color, #1c1b1f)));
        box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45);
      }
      @media (max-width: 600px) {
        dialog.ring-overlay {
          width: 100vw;
          margin: auto 0 0;
        }
        dialog.ring-overlay .overlay-sheet {
          border-bottom-left-radius: 0 !important;
          border-bottom-right-radius: 0 !important;
          padding-bottom: calc(var(--m3-group-padding, 12px) + env(safe-area-inset-bottom, 0px));
        }
      }

      .no-animations *,
      .no-animations .m3-icon-swatch {
        animation: none !important;
        transition: none !important;
      }
      @media (prefers-reduced-motion: reduce) {
        .card-inner *,
        .card-inner.ringing .m3-icon-swatch,
        .live-pill .dot {
          animation: none !important;
          transition: none !important;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-camera-card": M3CameraCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-camera-card",
  name: "M3 Camera Card",
  description: "Cameras and doorbells: a still at rest, live on demand, a ring that takes the card over, and the day's events.",
  preview: false,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
