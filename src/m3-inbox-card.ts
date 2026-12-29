import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { HassEntity, HomeAssistant, InboxActionConfig, InboxRuleConfig, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3InboxCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_INBOX_ICON,
  DEFAULT_INBOX_MAX_ITEMS,
  DEFAULT_INBOX_RADIUS,
  INBOX_BUSY_MS,
  INBOX_BUTTON_HEIGHT,
  INBOX_CLAMP_PX,
  INBOX_HISTORY_DAYS,
  INBOX_LINGER_MS,
  INBOX_LONG_PX,
  INBOX_MORE_HEIGHT,
  INBOX_PILL_HEIGHT,
  INBOX_ROW_GAP,
  INBOX_SHAPE,
  INBOX_STACK_HEIGHT,
  INBOX_STACK_TEXT_PX,
  INBOX_UNDO_MS,
  INBOX_URGENT_HIDE_MS,
  resolveCornerRadius,
} from "./const";
import { localize, localizeCount, type TranslationKey } from "./localize";
import { handleAction } from "./shared/actions";
import { shouldAnimate } from "./shared/animation";
import { CardFold, foldKey } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintInk, tintOn } from "./shared/color-config";
import { CompactCard, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { closeDropdownMenu, openDropdownMenu } from "./shared/dropdown-menu";
import { errorReason } from "./shared/error-text";
import { foldArrowStyles, holdBlocks } from "./shared/fold-arrow";
import { foldChip, foldMark, foldReading, foldedRowStyles } from "./shared/folded-row";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import {
  applyNotifications,
  conditionEntities,
  datingEntities,
  inboxItems,
  nextMorning,
  notificationText,
  parseHidden,
  pruneHidden,
  ruleEnded,
  ruleHolds,
  trackRules,
  type HaNotification,
  type HiddenItem,
  type HiddenRule,
  type HiddenRules,
  type InboxItem,
  type InboxLevel,
} from "./shared/inbox";
import { loadEditor } from "./shared/load-editor";
import { spring, springTransition } from "./shared/motion";
import { inCardDialog } from "./shared/picker-tile";
import { hassChangeMatters } from "./shared/should-update";
import { ShowMoreMotion } from "./shared/show-more";
import { showSnackbar } from "./shared/snackbar";
import { fetchRealChanges, formatHeldFor } from "./shared/state-since";
import { stopSwipe } from "./shared/swipe";
import { SwipeAway } from "./shared/swipe-away";
import { TemplatedCard } from "./shared/templated-card";
import { FLOW } from "./shared/tile-flow";
import { PALETTE, TINT } from "./shared/tokens";
import { loadUserData, saveUserData } from "./shared/user-data";
import { VisibleTicker } from "./shared/visible-ticker";

console.info(
  `%c M3-INBOX-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #e57368; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #e57368; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
/** Where the rules a user has put away are kept, and how cards on one page tell each other. */
const HIDDEN_KEY = "m3_inbox_hidden";
const HIDDEN_EVENT = "m3-inbox-hidden";
/** Yellow must not turn to brown on a light theme; its ink is dark either way. */
const FILL_CONTRAST = 1.9;

type Group = "now" | "own" | "ha";
const GROUPS: Group[] = ["now", "own", "ha"];
const groupOf = (row: Row): Group => (row.level !== "info" ? "now" : row.rule ? "own" : "ha");

type HideFor = "over" | "hour" | "morning";
interface Row extends InboxItem<InboxRuleConfig> {
  /** Its reason has ended: it says so for a moment. */
  done?: boolean;
  /** Gone at its source: the gap closes. */
  leaving?: boolean;
}

// ---- the shape says how urgent it is -----------------------------------------

/** 96 points each, so that one can turn into another. */
function outline(radius: (t: number) => number): string {
  const points = Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * 2 * Math.PI;
    return [radius(t) * Math.sin(t), -radius(t) * Math.cos(t)];
  });
  const [xs, ys] = [0, 1].map((k) => points.map((p) => p[k]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(x1 - x0, y1 - y0);
  const at = (v: number, a: number, b: number): string => `${(50 + ((v - (a + b) / 2) / size) * 100).toFixed(1)}%`;
  return `polygon(${points.map(([x, y]) => `${at(x, x0, x1)} ${at(y, y0, y1)}`).join(",")})`;
}
const SHAPES = {
  critical: outline((t) => 1 - 0.2 * Math.abs(Math.sin(6 * t))),
  warning: outline((t) => 1 + 0.17 * Math.cos(3 * t)),
  info: outline(() => 1),
} as const;
const LEVEL_COLOR: Record<InboxLevel, string | undefined> = { critical: PALETTE.heat, warning: PALETTE.light, info: undefined };
const LEVEL_ICON: Record<InboxLevel, string> = { critical: "mdi:alert", warning: "mdi:alert-outline", info: "mdi:information-outline" };

// ---- said aloud --------------------------------------------------------------

/** Outside the card: an empty card is not on the page, and a region has to be there before it speaks. */
function announce(text: string, urgent: boolean): void {
  const id = `m3-inbox-live-${urgent ? "assertive" : "polite"}`;
  let region = document.getElementById(id);
  if (!region) {
    region = document.createElement("div");
    region.id = id;
    region.setAttribute("aria-live", urgent ? "assertive" : "polite");
    region.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;";
    document.body.appendChild(region);
  }
  const target = region;
  window.setTimeout(() => (target.textContent = text), 100);
}

let markdownAsked = false;
/** `<ha-markdown>` comes with the first card that needs it. */
function loadMarkdown(): void {
  if (markdownAsked || customElements.get("ha-markdown") || !window.loadCardHelpers) return;
  markdownAsked = true;
  void window
    .loadCardHelpers()
    .then((helpers) => helpers.createCardElement({ type: "markdown", content: " " }))
    .catch(() => undefined);
}

/**
 * What needs looking at: Home Assistant's notifications and the card's own
 * rules, the most urgent first and open. With nothing to show there is no card.
 */
@customElement("m3-inbox-card")
export class M3InboxCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  /** Home Assistant sets these on the card, or on its wrapper, while the dashboard is edited. */
  @property({ type: Boolean }) public editMode = false;
  @property({ type: Boolean }) public preview = false;
  /** Home Assistant takes a hidden card off the page unless it asks to stay; off the page nothing would arrive. */
  public readonly connectedWhileHidden = true;

  @state() private _config?: M3InboxCardConfig;
  @state() private _notifications: Record<string, HaNotification> = {};
  @state() private _hidden: HiddenRules = {};
  @state() private _now = Date.now();
  @state() private _expanded = false;
  @state() private _hiddenOpen = false;
  /** Opened or closed by hand. */
  @state() private _user: ReadonlyMap<string, boolean> = new Map();
  @state() private _long: ReadonlySet<string> = new Set();
  @state() private _full: ReadonlySet<string> = new Set();
  @state() private _busy: ReadonlyMap<string, number> = new Map();
  @state() private _closing = false;
  /** Both sources have answered; until then nothing is shown, rather than something that goes again. */
  @state() private _notesReady = false;
  @state() private _hiddenReady = false;

  private _shown: Row[] = [];
  private _putAway: HiddenItem<InboxRuleConfig>[] = [];
  /** Rows that are drawn, as opposed to those behind "show more". */
  private _drawn: ReadonlySet<string> = new Set();
  private _headings: ReadonlySet<string> = new Set();
  /** Rows that were there before: only what is new is said aloud. */
  private _told: ReadonlySet<string> = new Set();
  /** The stack's "Later", in the order it was pressed. */
  private _later: string[] = [];
  private _started = false;
  private _wasEmpty?: boolean;
  private readonly _ghosts = new Map<string, Row>();
  private readonly _lingers = new Map<string, number>();
  /** On their way out by the user's hand: animated already. */
  private readonly _flying = new Set<string>();
  private readonly _taken = new Set<string>();
  private readonly _moves = new Map<string, Animation[]>();
  private readonly _seen = new Map<string, number>();
  /** Notifications deleted here, by id: sent after the time to undo it, gone once Home Assistant says so. */
  private readonly _trash = new Set<string>();
  private readonly _undoable = { notes: new Set<string>(), rules: new Map<string, HiddenRule | undefined>(), timer: 0 };
  private readonly _busyTimers = new Map<string, number>();
  private readonly _real = new Map<string, { state: string; at?: number }>();
  private _wake = 0;
  private _connection?: unknown;
  private _stop?: () => void;
  private _sizes?: ResizeObserver;
  private _menuOpen = false;

  private readonly _compact = new CompactCard(this, () => this._config);
  private readonly _fold = new CardFold(this, "m3-inbox-folded", () => false);
  private readonly _ticker = new VisibleTicker(this, (now) => (this._now = now));
  private readonly _swipe = new SwipeAway({
    allowed: (slot) => {
      const row = this._rowOf(slot);
      return this._config?.swipe !== false && !!row && !row.done && !row.leaving && !this._flying.has(row.key);
    },
    away: (slot, direction) => {
      const row = this._rowOf(slot);
      if (row) void this._remove([row], "over", direction);
    },
    // In a stack the neighbours lie behind, not beside.
    still: () => !this._animate || this._layout === "stack",
    armed: () => navigator.vibrate?.(8),
  });

  constructor() {
    super();
    new ShowMoreMotion(this, () => this._frame(), () => this._animate && !this._closing && this._started);
  }

  /** What changes the card's height at once; rows move by themselves. */
  private _frame(): string {
    return [this._expanded, this._hiddenOpen, this._putAway.length > 0, this._withHeader(), this._shown.length > 0].join();
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-inbox-card-editor"));
    return document.createElement("m3-inbox-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3InboxCardConfig {
    return { type: "custom:m3-inbox-card", glass_background: true };
  }

  public setConfig(config: M3InboxCardConfig): void {
    if (!config) throw new Error("m3-inbox-card: config missing");
    this._config = { glass_background: true, ...config };
    this._fold.configure(config, foldKey(config));
    this._subscribe();
  }

  public getCardSize(): number {
    if (!this._shown.length) return 1;
    return this._compact.masonrySize(this._fold.folded ? 1 : 1 + Math.min(this._shown.length, this._max));
  }

  public getGridOptions(): LovelaceGridOptions {
    return this._compact.gridOptions({ columns: 12, rows: "auto", min_columns: 6 });
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._now = Date.now();
    this._real.clear();
    this._ticker.connect();
    this._sizes = new ResizeObserver((entries) => this._measured(entries));
    window.addEventListener(HIDDEN_EVENT, this._onHiddenElsewhere);
    window.addEventListener("pagehide", this._flush);
    this._subscribe();
    if (this.hasUpdated) this.requestUpdate();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ticker.disconnect();
    this._sizes?.disconnect();
    window.removeEventListener(HIDDEN_EVENT, this._onHiddenElsewhere);
    window.removeEventListener("pagehide", this._flush);
    window.clearTimeout(this._wake);
    this._swipe.reset();
    if (this._menuOpen) closeDropdownMenu();
    this._stop?.();
    this._stop = undefined;
    this._connection = undefined;
    // Mid-way out: taken as done. What waits to be deleted keeps its time to undo.
    if (this._flying.size) this._commit(this._shown.filter((r) => this._flying.has(r.key)), "over");
    this._lingers.forEach((t) => window.clearTimeout(t));
    this._lingers.clear();
    this._ghosts.clear();
    this._leaving?.cancel();
  }

  /** Home Assistant's notifications, and what this user has put away. */
  private _subscribe(): void {
    const hass = this.hass;
    if (!hass || !this._config || !this.isConnected) return;
    const wanted = this._config.notifications !== false;
    const connection = (hass as unknown as { connection?: { subscribeMessage?: (cb: (msg: never) => void, msg: object) => Promise<() => void> } }).connection;
    if (!this._hiddenReady) this._loadHidden();
    if (!wanted || !connection?.subscribeMessage) {
      this._stop?.();
      this._stop = undefined;
      this._connection = undefined;
      this._notifications = {};
      this._notesReady = true;
      return;
    }
    if (connection === this._connection) return;
    this._stop?.();
    this._stop = undefined;
    this._connection = connection;
    connection
      .subscribeMessage((event: Parameters<typeof applyNotifications>[1]) => {
        for (const id of Object.keys(event.notifications ?? {})) {
          // Renewed meanwhile: that is news, and not what was deleted.
          if (event.type !== "current" || !this._undoable.notes.has(id)) this._trash.delete(id);
          if (event.type !== "current") this._undoable.notes.delete(id);
        }
        this._notifications = applyNotifications(this._notifications, event);
        this._notesReady = true;
      }, { type: "persistent_notification/subscribe" })
      .then((stop) => {
        if (this._connection === connection) this._stop = stop;
        else stop();
      })
      .catch(() => {
        if (this._connection === connection) this._notesReady = true;
      });
  }

  private _loading = false;
  private _loadHidden(): void {
    if (this._loading) return;
    this._loading = true;
    const done = (raw?: unknown): void => {
      this._loading = false;
      this._hidden = pruneHidden({ ...parseHidden(raw), ...this._hidden }, Date.now());
      this._hiddenReady = true;
    };
    if (!this._config?.rules?.length) return done();
    void loadUserData(this.hass, HIDDEN_KEY).then(done, () => done());
  }

  private readonly _onHiddenElsewhere = (e: Event): void => {
    const { from, hidden } = (e as CustomEvent<{ from: unknown; hidden: HiddenRules }>).detail;
    if (from !== this) this._hidden = hidden;
  };

  private _saveHidden(next: HiddenRules): void {
    this._hidden = pruneHidden(next, Date.now());
    void saveUserData(this.hass, HIDDEN_KEY, this._hidden);
    window.dispatchEvent(new CustomEvent(HIDDEN_EVENT, { detail: { from: this, hidden: this._hidden } }));
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, this._entities());
  }

  private _entityCache?: { rules: unknown; ids: string[] };
  private _entities(): string[] {
    const rules = this._config?.rules;
    if (!this._entityCache || this._entityCache.rules !== rules) this._entityCache = { rules, ids: (rules ?? []).flatMap((r) => conditionEntities(r?.conditions)) };
    return this._entityCache.ids;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const hass = this.hass;
    const cfg = this._config;
    if (!hass || !cfg) return;
    this._subscribe();
    if (!this._notesReady || !this._hiddenReady) return;

    const now = Date.now();
    const ended = trackRules(cfg.rules, hass.states, this._seen, this._hidden, now);
    if (ended.length) {
      const next = { ...this._hidden };
      for (const key of ended) delete next[key];
      this._saveHidden(next);
    }
    // Left its state for good: the recorder is asked again next time.
    for (const [id, r] of this._real) {
      const is = hass.states[id]?.state;
      if (is !== r.state && is !== "unavailable" && is !== "unknown") this._real.delete(id);
    }
    const { items, hidden, next } = inboxItems(hass.states, {
      rules: cfg.rules,
      notifications: cfg.notifications === false ? undefined : this._notifications,
      exclude: cfg.notifications_exclude,
      hidden: this._hidden,
      seen: this._seen,
      changedAt: this._changedAt,
      now,
    });
    window.clearTimeout(this._wake);
    if (next) this._wake = window.setTimeout(() => this.requestUpdate(), Math.min(next - now + 50, 2 ** 31 - 1));
    this._putAway = hidden;
    const live = items.filter((i) => !i.notification || !this._trash.has(i.notification.notification_id));
    this._arrange(this._ordered(live), hidden);
  }

  private get _layout(): "groups" | "list" | "stack" {
    const wanted = this._config?.layout;
    return wanted === "list" || wanted === "stack" ? wanted : "groups";
  }

  /** The order the layout shows them in; they come with the most urgent first. */
  private _ordered(live: Row[]): Row[] {
    if (this._layout === "groups") return GROUPS.flatMap((g) => live.filter((r) => groupOf(r) === g));
    if (this._layout === "list") return live;
    this._later = this._later.filter((key) => live.some((r) => r.key === key));
    // Once through, from the top again.
    if (this._later.length === live.length) this._later = [];
    const later = this._later.map((key) => live.find((r) => r.key === key)!);
    return [...live.filter((r) => !this._later.includes(r.key)), ...later];
  }

  /** What is drawn: what stands, with what just ended still in its place. */
  private _arrange(live: Row[], hidden: HiddenItem[]): void {
    const keys = new Set(live.map((i) => i.key));
    const listed = !this._compact.size && !this._fold.folded && !this._closing;
    for (const key of [...this._ghosts.keys()]) if (!listed || keys.has(key) || this._taken.has(key)) this._dropGhost(key);
    if (listed && this._started) {
      const away = new Set(hidden.map((h) => h.key));
      for (const was of this._shown) {
        if (keys.has(was.key) || this._ghosts.has(was.key) || this._taken.has(was.key) || !this._drawn.has(was.key)) continue;
        // Behind the front card of a stack nobody would see it.
        if (this._layout === "stack" && was !== this._shown[0]) continue;
        const done = !!was.rule && !away.has(was.key) && this._stillConfigured(was.rule) && ruleEnded(was.rule, this.hass!.states);
        this._ghosts.set(was.key, { ...was, done, leaving: !done });
        if (done) this._lingers.set(was.key, window.setTimeout(() => this._endLinger(was.key), INBOX_LINGER_MS));
      }
    }
    // Back again, by an undo say: whatever took the row away is taken back.
    for (const key of keys) if (!this._flying.has(key) && this._moves.has(key)) this._settle(key);

    const rows: Row[] = [...live];
    this._shown.forEach((was, index) => {
      const ghost = this._ghosts.get(was.key);
      if (ghost && !keys.has(was.key)) rows.splice(Math.min(index, rows.length), 0, ghost);
    });
    this._taken.clear();

    const empty = !rows.some((r) => !r.leaving);
    if (empty) [...this._ghosts.keys()].forEach((key) => this._dropGhost(key));
    const hides = this._hidesEmpty();
    if (empty && hides && this._wasEmpty === false && this._animate && this.isConnected) this._closing = true;
    else if (!empty || !hides) this._closing = false;
    if (!this._closing) this._shown = empty ? [] : rows;
    this._wasEmpty = empty;
  }

  private _stillConfigured(rule: InboxRuleConfig): boolean {
    const text = JSON.stringify(rule.conditions);
    return !!this._config?.rules?.some((r) => JSON.stringify(r?.conditions) === text);
  }

  private _endLinger(key: string): void {
    this._lingers.delete(key);
    const ghost = this._ghosts.get(key);
    if (ghost) this._ghosts.set(key, { ...ghost, leaving: true });
    this.requestUpdate();
  }

  private _dropGhost(key: string): void {
    window.clearTimeout(this._lingers.get(key));
    this._lingers.delete(key);
    this._ghosts.delete(key);
  }

  private readonly _changedAt = (st: HassEntity): { at: number; sure: boolean } => {
    const known = this._real.get(st.entity_id);
    const at = known?.state === st.state ? known.at : undefined;
    return { at: at ?? Date.parse(st.last_changed ?? ""), sure: at !== undefined };
  };

  /** Asks the recorder since when the states of the rules in force really stand. */
  private async _lookUpSince(): Promise<void> {
    const hass = this.hass;
    if (!hass?.callWS) return;
    const wanted = (this._config?.rules ?? [])
      .filter((r) => r && ruleHolds(r, hass.states))
      .flatMap((r) => datingEntities(r))
      .filter((id, i, all) => all.indexOf(id) === i && !this._real.has(id))
      .map((id) => hass.states[id])
      .filter((st) => st && st.state !== "unavailable" && st.state !== "unknown");
    if (!wanted.length) return;
    for (const st of wanted) this._real.set(st.entity_id, { state: st.state });
    let found: Awaited<ReturnType<typeof fetchRealChanges>> | undefined;
    try {
      found = await fetchRealChanges(hass, wanted.map((st) => ({ entity_id: st.entity_id, state: st.state })), INBOX_HISTORY_DAYS);
    } catch {
      /* last_changed it is */
    }
    for (const st of wanted) {
      if (this._real.get(st.entity_id)?.state !== st.state) continue;
      const real = found?.get(st.entity_id);
      const at = real?.older ? Date.now() - INBOX_HISTORY_DAYS * 86_400_000 : (real?.at ?? Date.parse(st.last_changed ?? ""));
      this._real.set(st.entity_id, { state: st.state, at });
    }
    this.requestUpdate();
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.hass || !this._config) return;
    const ready = this._notesReady && this._hiddenReady;
    if (this._closing) this._leave();
    else this._syncHidden();
    if (!ready) return;
    void this._lookUpSince();
    this._moveRows();
    this._sizes?.disconnect();
    this.renderRoot.querySelectorAll(".md-in").forEach((el) => this._sizes?.observe(el));
    this._started = true;
  }

  private get _animate(): boolean {
    return shouldAnimate(this._config?.animation);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey, values: Record<string, string> = {}): string {
    let text = localize(key, this._language);
    for (const [k, v] of Object.entries(values)) text = text.replace(`{${k}}`, () => v);
    return text;
  }

  private get _max(): number {
    return Math.max(1, this._config?.max_items ?? DEFAULT_INBOX_MAX_ITEMS);
  }

  // ---- The card itself, coming and going -------------------------------------

  private _editing(): boolean {
    if (this.editMode || this.preview || inCardDialog(this)) return true;
    const wrapper = this.parentElement as unknown as { editMode?: boolean; preview?: boolean } | null;
    return !!(wrapper?.editMode || wrapper?.preview);
  }

  private _hidesEmpty(): boolean {
    // In the sheet an empty card would leave an empty sheet.
    const root = this.getRootNode();
    const inSheet = root instanceof ShadowRoot && root.host.localName.includes("sheet");
    return this._config?.when_empty !== "row" && !this._editing() && !inSheet;
  }

  private _syncHidden(): void {
    const hide = !this._shown.length && this._hidesEmpty();
    if (this.hidden === hide) return;
    this.hidden = hide;
    this.dispatchEvent(new Event("card-visibility-changed", { bubbles: true, composed: true }));
    if (hide || !this._started || !this._animate) return;
    requestAnimationFrame(() => {
      const height = this.offsetHeight;
      if (!height || typeof this.animate !== "function") return;
      holdBlocks(this.renderRoot.querySelector(".card-inner"), spring("default-spatial", this));
      this.animate([{ height: "0px", overflow: "clip" }, { height: `${height}px`, overflow: "clip" }], spring("default-spatial", this));
      this.animate([{ opacity: 0, transform: "scale(0.96)" }, { opacity: 1, transform: "none" }], spring("default-effects", this));
    });
  }

  private _leaving?: Animation;
  private _leave(): void {
    if (this._leaving) return;
    const done = (): void => {
      this._leaving = undefined;
      if (!this._closing) return;
      this._closing = false;
      this._shown = [];
      this._syncHidden();
    };
    const height = this.offsetHeight;
    if (!height || typeof this.animate !== "function") return done();
    holdBlocks(this.renderRoot.querySelector(".card-inner"), FLOW);
    const animation = (this._leaving = this.animate(
      [
        { height: `${height}px`, opacity: 1, transform: "none", overflow: "clip" },
        { opacity: 0, offset: 0.7 },
        { height: "0px", opacity: 0, transform: "scale(0.94)", overflow: "clip" },
      ],
      { ...FLOW, fill: "forwards" },
    ));
    animation.onfinish = () => {
      done();
      animation.cancel();
    };
    animation.oncancel = done;
  }

  // ---- Rows, coming and going -------------------------------------------------

  private _slot(key: string): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(`.slot[data-key="${CSS.escape(key)}"]`);
  }

  private _rowOf(slot: HTMLElement): Row | undefined {
    return this._shown.find((r) => r.key === slot.dataset.key);
  }

  private _settle(key: string): void {
    this._moves.get(key)?.forEach((a) => a.cancel());
    this._moves.delete(key);
    const slot = this._slot(key);
    slot?.removeAttribute("data-drag");
    slot?.removeAttribute("data-armed");
    slot?.querySelector<HTMLElement>(".row")?.style.removeProperty("transform");
  }

  private _lastFrame = "";
  private _lastFolded = false;
  /** New rows open their gap, those gone at the source close it. */
  private _moveRows(): void {
    const slots = Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".slot"));
    const drawn = new Set(slots.map((s) => s.dataset.key!));
    const frame = this._frame();
    // A fold too: it measures the card's new height, which rows still opening
    // from nothing would make too small.
    const eased = frame !== this._lastFrame || this._fold.folded !== this._lastFolded;
    this._lastFolded = this._fold.folded;
    this._lastFrame = frame;
    const known = this._drawn;
    this._drawn = drawn;
    this._tell();
    const headings = Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".group"));
    for (const h of headings) {
      if (this._headings.has(h.dataset.group!) || !this._started || eased || this.hidden || !this._animate || typeof h.animate !== "function") continue;
      h.animate([{ height: "0px", margin: "0px", opacity: 0, overflow: "clip" }, { height: `${h.offsetHeight}px`, opacity: 1, overflow: "clip" }], spring("default-spatial", h));
    }
    this._headings = new Set(headings.map((h) => h.dataset.group!));
    const stack = this._layout === "stack";
    for (const slot of slots) {
      const row = this._rowOf(slot);
      if (!row) continue;
      if (row.leaving && !this._moves.has(row.key)) {
        this._shrink(slot, row.key, () => {
          this._taken.add(row.key);
          this.requestUpdate();
        });
      }
      if (known.has(row.key) || !this._started || row.leaving || this.hidden) continue;
      if (!this._animate || typeof slot.animate !== "function") continue;
      // The card's own height already moves when more than the rows changes.
      if (!eased && !stack) slot.animate([{ height: "0px", marginBottom: "0px", overflow: "clip" }, { height: `${slot.offsetHeight}px`, overflow: "clip" }], spring("default-spatial", slot));
      slot.animate({ opacity: [0, 1] }, spring("slow-effects", slot));
      const urgent = row.level === "critical";
      slot
        .querySelector(".shape")
        ?.animate({ transform: [urgent ? "scale(0.3) rotate(-150deg)" : "scale(0.5)", "none"] }, { ...spring(urgent ? "slow-spatial" : "default-spatial", slot), delay: 90, fill: "backwards" });
    }
  }

  private _tell(): void {
    const told = this._told;
    this._told = new Set(this._shown.map((r) => r.key));
    if (!this._started || this.hidden) return;
    for (const row of this._shown) {
      if (told.has(row.key) || row.leaving || (row.notification && Date.now() - (row.at ?? 0) >= 60_000)) continue;
      const { title } = this._words(row);
      announce(row.level === "info" ? title : `${this._t(`inbox_${row.level}`)}: ${title}`, row.level === "critical");
    }
  }

  /** The heading above a row, if all that stands under it is on its way out. */
  private _lonelyHeading(slot: HTMLElement): HTMLElement | undefined {
    let first: Element = slot;
    while (first.previousElementSibling?.classList.contains("slot")) first = first.previousElementSibling;
    const heading = first.previousElementSibling;
    if (!heading?.classList.contains("group") || first !== slot) return undefined;
    for (let s: Element | null = first; s?.classList.contains("slot"); s = s.nextElementSibling) {
      const row = this._rowOf(s as HTMLElement);
      if (row && !row.leaving && !this._flying.has(row.key)) return undefined;
    }
    return heading as HTMLElement;
  }

  private _shrink(slot: HTMLElement, key: string, then: () => void): void {
    if (!this._animate || typeof slot.animate !== "function") return void window.setTimeout(then, 0);
    if (this._layout === "stack") {
      const gone = slot.animate({ opacity: [1, 0], scale: [1, 0.94] }, { ...spring("slow-effects", slot), fill: "forwards" });
      this._moves.set(key, [...(this._moves.get(key) ?? []), gone]);
      gone.onfinish = then;
      return;
    }
    const heading = this._lonelyHeading(slot);
    const b = heading?.animate([{ height: `${heading.offsetHeight}px`, opacity: 1, overflow: "clip" }, { height: "0px", margin: "0px", opacity: 0, overflow: "clip" }], {
      ...spring("slow-effects", slot),
      fill: "forwards",
    });
    const a = slot.animate(
      [
        { height: `${slot.offsetHeight}px`, marginBottom: getComputedStyle(slot).marginBottom, opacity: 1, overflow: "clip" },
        { height: "0px", marginTop: "0px", marginBottom: "0px", opacity: 0, overflow: "clip" },
      ],
      { ...spring("slow-effects", slot), fill: "forwards" },
    );
    this._moves.set(key, [...(this._moves.get(key) ?? []), a, ...(b ? [b] : [])]);
    a.onfinish = then;
  }

  // ---- Deleting, putting away, undoing -----------------------------------------

  private async _remove(rows: Row[], how: HideFor = "over", direction: 1 | -1 = 1): Promise<void> {
    const going = rows.filter((r) => !this._flying.has(r.key) && !r.done && !r.leaving);
    if (!going.length) return;
    going.forEach((r) => this._flying.add(r.key));
    const slots = going.map((r) => this._slot(r.key)).filter((s): s is HTMLElement => !!s);
    const mains = Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".main"));
    const focused = (this.renderRoot as ShadowRoot).activeElement;
    const at = slots.some((s) => s.contains(focused)) ? mains.findIndex((m) => slots[0].contains(m)) : -1;
    if (this._animate) {
      const last = this._shown.every((r) => this._flying.has(r.key));
      await Promise.all(
        slots.map(async (slot, k) => {
          const row = slot.querySelector<HTMLElement>(".row")!;
          const key = slot.dataset.key!;
          if (typeof row.animate !== "function") return;
          slot.dataset.drag ??= "";
          slot.toggleAttribute("data-left", direction < 0);
          const from = new DOMMatrix(getComputedStyle(row).transform).m41;
          const fly = row.animate(
            { transform: [`translateX(${from}px)`, `translateX(${direction * (this.offsetWidth + 20)}px)`] },
            { duration: 180, delay: k * 40, easing: "cubic-bezier(0.3, 0, 1, 1)", fill: "forwards" },
          );
          this._moves.set(key, [fly]);
          await fly.finished.catch(() => undefined);
          // The last ones go with the card.
          if (!last && this.isConnected && this._layout !== "stack") await new Promise<void>((done) => this._shrink(slot, key, done));
        }),
      );
    }
    // Off the page meanwhile, disconnectedCallback has settled it.
    const left = going.filter((r) => this._flying.has(r.key));
    if (!left.length) return;
    this._commit(left, how);
    if (at < 0) return;
    await this.updateComplete;
    if (this._layout === "stack") return this._front(".main")?.focus();
    const rest = Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".main"));
    rest[Math.min(at, rest.length - 1)]?.focus();
  }

  private _front(selector: string): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(`.slot[data-k="0"] ${selector}`);
  }

  /** The stack: to the back of the pile, nothing is deleted or put away. */
  private async _putBack(row: Row): Promise<void> {
    if (this._flying.has(row.key) || row.done || row.leaving) return;
    const slot = this._slot(row.key);
    const el = slot?.querySelector<HTMLElement>(".row");
    let fly: Animation | undefined;
    if (el && this._animate && typeof el.animate === "function") {
      slot!.dataset.drag = "";
      fly = el.animate(
        { transform: ["none", `translateX(-${this.offsetWidth + 20}px)`] },
        { duration: 180, easing: "cubic-bezier(0.3, 0, 1, 1)", fill: "forwards" },
      );
      await fly.finished.catch(() => undefined);
    }
    this._later = [...this._later.filter((key) => key !== row.key), row.key];
    this._full = new Set([...this._full].filter((key) => key !== row.key));
    this.requestUpdate();
    await this.updateComplete;
    slot?.removeAttribute("data-drag");
    fly?.cancel();
    if (fly && el?.isConnected) el.animate({ opacity: [0, 1] }, spring("default-effects", el));
    this._front(".later")?.focus();
  }

  private _commit(rows: Row[], how: HideFor): void {
    const now = Date.now();
    const u = this._undoable;
    const hidden = { ...this._hidden };
    let until: number | null = null;
    for (const r of rows) {
      this._flying.delete(r.key);
      this._taken.add(r.key);
      if (r.notification) {
        this._trash.add(r.notification.notification_id);
        u.notes.add(r.notification.notification_id);
        continue;
      }
      until = how === "hour" || (how === "over" && r.level === "critical") ? now + INBOX_URGENT_HIDE_MS : how === "morning" ? nextMorning(now) : null;
      if (!u.rules.has(r.key)) u.rules.set(r.key, hidden[r.key]);
      hidden[r.key] = { at: now, until };
    }
    if (rows.some((r) => r.rule)) this._saveHidden(hidden);
    window.clearTimeout(u.timer);
    u.timer = window.setTimeout(this._flush, INBOX_UNDO_MS);
    this.requestUpdate();

    const [notes, rules] = [u.notes.size, u.rules.size];
    const message = !rules
      ? localizeCount("inbox_deleted", notes, this._language)
      : notes || rules > 1
        ? localizeCount("inbox_removed", notes + rules, this._language)
        : until === null
          ? this._t("inbox_hidden_over")
          : this._t("inbox_hidden_until", { t: this._clock(until) });
    showSnackbar({ message, durationMs: INBOX_UNDO_MS, action: { label: this._t("avail_undo"), onAction: this._undo } });
  }

  private readonly _undo = (): void => {
    const u = this._undoable;
    window.clearTimeout(u.timer);
    u.notes.forEach((id) => this._trash.delete(id));
    if (u.rules.size) {
      const hidden = { ...this._hidden };
      for (const [key, before] of u.rules) {
        if (before) hidden[key] = before;
        else delete hidden[key];
      }
      this._saveHidden(hidden);
    }
    u.notes.clear();
    u.rules.clear();
    this.requestUpdate();
  };

  /** The time to undo is over: now Home Assistant deletes. One by one, as `dismiss_all` would take what came since. */
  private readonly _flush = (): void => {
    const u = this._undoable;
    window.clearTimeout(u.timer);
    const ids = [...u.notes];
    u.notes.clear();
    u.rules.clear();
    const hass = this.hass;
    if (!hass || !ids.length) return;
    let why: unknown;
    let failed = 0;
    void Promise.all(
      ids.map((notification_id) =>
        Promise.resolve(hass.callService("persistent_notification", "dismiss", { notification_id })).catch((e) => {
          why = e;
          failed++;
          this._trash.delete(notification_id);
        }),
      ),
    ).then(() => {
      if (!failed) return;
      this.requestUpdate();
      showSnackbar({ title: this._t("inbox_failed"), message: errorReason(why, this._language), tone: "error" });
    });
  };

  private _openHideMenu(anchor: HTMLElement, row: Row): void {
    this._menuOpen = true;
    openDropdownMenu({
      anchor,
      label: this._t("inbox_hide"),
      items: [
        // An urgent one is never put away for good while it stands.
        ...(row.level === "critical" ? [] : [{ value: "over", label: this._t("inbox_hide_over"), icon: "mdi:eye-off-outline" }]),
        { value: "hour", label: this._t("inbox_hide_hour"), icon: "mdi:clock-outline" },
        { value: "morning", label: this._t("inbox_hide_morning"), icon: "mdi:weather-sunset-up" },
      ],
      onSelect: (value) => void this._remove([row], value as HideFor),
      onClose: () => (this._menuOpen = false),
    });
  }

  private _run(row: Row, action: InboxActionConfig, index: number): void {
    const tap = action.tap_action;
    if (!tap) return;
    // "More info" without an entity of its own opens what the notice is about.
    handleAction(this, this.hass, tap, tap.action === "more-info" ? conditionEntities(row.rule?.conditions)[0] : undefined);
    // The entry goes when its reason does; until then the button turns. Not
    // behind a question, whose answer the card does not hear.
    if (tap.confirmation || !["perform-action", "call-service", "toggle"].includes(tap.action)) return;
    const set = (on: boolean): void => {
      const busy = new Map(this._busy);
      if (on) busy.set(row.key, index);
      else busy.delete(row.key);
      this._busy = busy;
    };
    set(true);
    window.clearTimeout(this._busyTimers.get(row.key));
    this._busyTimers.set(row.key, window.setTimeout(() => set(false), INBOX_BUSY_MS));
  }

  // ---- Reading ----------------------------------------------------------------

  private _words(row: Row): { title: string; preview: string } {
    if (row.notification) return notificationText(row.notification);
    return { title: row.rule!.title || this._t("inbox_rule"), preview: row.rule!.text ?? "" };
  }

  private _clock(at: number): string {
    const time = new Date(at).toLocaleTimeString(this._language, { hour: "numeric", minute: "2-digit" });
    return new Date(at).getDate() === new Date().getDate() ? time : `${this._t("inbox_tomorrow")}, ${time}`;
  }

  /** "since 12 min" for what stands, "1 h ago" for what was sent. */
  private _when(row: Row): string {
    if (row.at === undefined) return "";
    const minutes = Math.floor((this._now - row.at) / 60_000);
    if (minutes < 1) return this._t("inbox_now");
    const [n, unit] = minutes < 60 ? ([minutes, "minute"] as const) : minutes < 1440 ? ([Math.floor(minutes / 60), "hour"] as const) : ([Math.floor(minutes / 1440), "day"] as const);
    if (row.notification) return new Intl.RelativeTimeFormat(this._language, { style: "short" }).format(-n, unit);
    const held = unit === "hour" ? this._t("active_hours", { h: String(n) }) : formatHeldFor(this._now - n * (unit === "day" ? 86_400_000 : 60_000), this._now, this._language);
    return this._t("inbox_since", { d: held });
  }

  private _isOpen(row: Row, first: Row | undefined): boolean {
    if (row.done || row.leaving) return false;
    const mode = this._config?.open_first ?? (this._layout === "list" ? "urgent" : "never");
    return this._user.get(row.key) ?? (row.key === first?.key && (mode === "always" || (mode === "urgent" && row.level !== "info")));
  }

  private _measured(entries: ResizeObserverEntry[]): void {
    const next = new Set(this._long);
    for (const e of entries) {
      const key = (e.target.closest(".slot") as HTMLElement | null)?.dataset.key;
      if (!key || !e.contentRect.height) continue;
      if (e.contentRect.height > (this._layout === "stack" ? INBOX_STACK_TEXT_PX : INBOX_LONG_PX)) next.add(key);
      else next.delete(key);
    }
    if (next.size !== this._long.size || [...next].some((k) => !this._long.has(k))) this._long = next;
  }

  private _color(row: Row): string {
    if (row.done) return PALETTE.ok;
    if (row.rule?.color) return resolveThemeColor(row.rule.color);
    return LEVEL_COLOR[row.level] ?? (row.rule ? this._accent : TEXT);
  }

  private get _accent(): string {
    return resolveThemeColor(this._config?.accent_color ?? "primary");
  }

  private _withHeader(): boolean {
    const wanted = this._config?.show_header ?? "auto";
    if (wanted !== "auto") return wanted || !this._shown.length || this._fold.enabled || this._compact.opened;
    return this._shown.length !== 1 || this._fold.enabled || this._compact.opened;
  }

  // ---- Render -----------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass || !this._notesReady || !this._hiddenReady) return nothing;
    const rows = this._shown;
    if (!rows.length && this._hidesEmpty()) return nothing;
    if (rows.some((r) => r.notification)) loadMarkdown();

    const live = rows.filter((r) => !r.done && !r.leaving);
    const top = live[0];
    const urgent = live.filter((r) => r.level === "critical").length;
    const headColor = !live.length ? PALETTE.ok : (LEVEL_COLOR[top.level] ?? this._accent);
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const tone = tintOn(this, TEXT, undefined, TINT.subtle);
    const vars = buildCssVars({
      "m3p-icon-bg": tintOn(this, headColor, undefined, TINT.container),
      "m3p-icon-color": tintInk(this, headColor, undefined, TINT.container, 3),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "in-tone": tone,
      "in-quiet": foregroundOn(secondaryTextColorCss, tone, 4.5, this),
      "in-ground": tintOn(this, TEXT, undefined, TINT.medium),
      "in-acc": fillColor(this, this._accent),
      "in-acc-ink": inkOn(fillColor(this, this._accent), this),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_INBOX_RADIUS, cfg.corners);
    const surface = cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "";
    const name = cfg.name || this._t("inbox_title");
    const count = !live.length
      ? this._t("inbox_empty_sub")
      : urgent && live.length > urgent
        ? this._t("inbox_urgent_more", { n: String(urgent), m: String(live.length - urgent) })
        : urgent
          ? this._t("inbox_urgent", { n: String(urgent) })
          : localizeCount("inbox_count", live.length, this._language);

    const size = this._compact.size;
    if (size) return this._renderCompact(size, { live, top, urgent, count, vars, radius, surface });

    const folded = this._fold.folded && rows.length > 0;
    return html`
      <ha-card style=${`${vars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${this._animate ? "" : "no-animations"} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
          lang=${this._language}
        >
          ${this._withHeader() ? this._renderHeader(name, count, live, top, urgent, headColor, folded) : nothing}
          ${folded || !rows.length ? nothing : this._renderList(rows, top)}
        </div>
      </ha-card>
    `;
  }

  private _renderHeader(name: string, count: string, live: Row[], top: Row | undefined, urgent: number, color: string, folded: boolean): TemplateResult {
    const cfg = this._config!;
    const close = this._compact.opened ? this._compact.close : undefined;
    if (!live.length) {
      const calm = cfg.when_empty === "row" || !this._editing();
      return renderCardHeader({
        icon: calm ? "mdi:check" : (cfg.icon ?? DEFAULT_INBOX_ICON),
        name: calm ? this._t("inbox_empty") : name,
        subtitle: calm ? count : this._t("inbox_empty_hidden"),
        onClick: close,
        right: this._shown.length ? this._fold.right(undefined, name) : undefined,
        shape: calm ? false : undefined,
      });
    }
    const notes = live.filter((r) => r.notification);
    const clear =
      cfg.show_clear_all !== false && notes.length > 1
        ? html`<button
            class="clear"
            aria-label=${this._t("inbox_clear_label")}
            title=${this._t("inbox_clear_label")}
            @click=${(e: Event) => {
              e.stopPropagation();
              void this._remove(this._shown.filter((r) => r.notification));
            }}
            @keydown=${(e: Event) => e.stopPropagation()}
          >
            <ha-icon icon="mdi:delete-sweep-outline"></ha-icon><span>${this._t("inbox_clear")}</span>
          </button>`
        : undefined;
    const reading = top!.level === "info" ? foldReading(live.length) : foldChip(this, color, urgent ? "mdi:alert-circle-outline" : "mdi:alert-outline", String(live.length));
    return renderCardHeader({
      icon: cfg.icon ?? DEFAULT_INBOX_ICON,
      name,
      subtitle: folded ? this._words(top!).title : this._layout === "stack" && live.length > 1 ? this._place(live, urgent) : count,
      onClick: close,
      mark: folded && top!.level !== "info" ? foldMark(this, "attention", color) : undefined,
      right: this._fold.right(folded ? reading : clear, name),
    });
  }

  /** "2 of 6": how far "Later" has gone through the pile. */
  private _place(live: Row[], urgent: number): string {
    const at = this._t("inbox_of", { n: String(this._later.length + 1), m: String(live.length) });
    return urgent > 1 ? `${at}, ${this._t("inbox_urgent", { n: String(urgent) })}` : at;
  }

  private _renderList(rows: Row[], top: Row | undefined): unknown {
    if (this._layout === "stack") return this._renderStack(rows);
    const over = rows.length - this._max;
    // Never a button for a single one: it might as well stand there.
    const visible = this._expanded || over <= 1 ? rows : rows.slice(0, this._max);
    const grouped = this._layout === "groups";
    const headed = grouped && this._withHeader();
    const entries = visible.flatMap((row, i): Array<{ key: string; heading?: Group; row?: Row; ends?: string }> => {
      const group = groupOf(row);
      const first = !i || (headed && groupOf(visible[i - 1]) !== group);
      const last = i === visible.length - 1 || (headed && groupOf(visible[i + 1]) !== group);
      return [...(headed && first ? [{ key: `heading:${group}`, heading: group }] : []), { key: row.key, row, ends: `${first ? "first" : ""} ${last ? "last" : ""}` }];
    });
    return html`
      <ul class="list ${grouped ? "groups" : ""}">
        ${repeat(
          entries,
          (e) => e.key,
          (e) => (e.heading ? html`<li class="group" data-group=${e.heading}>${e.heading === "ha" ? "Home Assistant" : this._t(`inbox_group_${e.heading}`)}</li>` : this._renderRow(e.row!, top, e.ends!)),
        )}
      </ul>
      ${over > 1
        ? html`<button class="more ${this._expanded ? "open" : ""}" aria-expanded=${this._expanded ? "true" : "false"} @click=${() => (this._expanded = !this._expanded)}>
            <span>${this._expanded ? this._t("plant_show_less") : this._t("active_show_more", { n: String(over) })}</span>
            <ha-icon icon="mdi:chevron-down"></ha-icon>
          </button>`
        : nothing}
      ${this._putAway.length ? this._renderPutAway() : nothing}
    `;
  }

  /** One at a time, the next two showing below its edge. */
  private _renderStack(rows: Row[]): unknown {
    const pile = rows.slice(0, 3).map((row, k) => ({ row, k }));
    // By key and not by place: a node that is moved loses its transition.
    const still = [...pile].sort((a, b) => (a.row.key < b.row.key ? -1 : 1));
    return html`
      <ul class="stack" style=${`--in-behind:${pile.length - 1};`}>
        ${repeat(still, (p) => p.row.key, (p) => this._renderCard(p.row, p.k, rows.length))}
      </ul>
      ${this._putAway.length ? this._renderPutAway() : nothing}
    `;
  }

  private _renderCard(row: Row, k: number, total: number): TemplateResult {
    const { title, preview } = this._words(row);
    const rule = row.rule;
    const gone = !!row.done || !!row.leaving;
    const when = this._when(row);
    const from = rule ? this._t("inbox_own_rule") : "Home Assistant";
    const second = row.done ? this._t("inbox_done") : [from, when].filter(Boolean).join(", ");
    const actions = (rule?.actions ?? []).filter((a) => a?.tap_action).slice(0, 2);
    const away = this._t(rule ? "inbox_hide" : "inbox_delete");
    const awayIcon = rule ? "mdi:eye-off-outline" : "mdi:delete-outline";
    const level = row.level === "info" ? "" : this._t(`inbox_${row.level}`);
    const dragged = this._config?.swipe !== false && !k;
    const busy = this._busy.get(row.key);
    // Read whole only in front: behind, a long one would hold the pile open.
    const cut = this._long.has(row.key) && (k > 0 || !this._full.has(row.key));
    const hide = (e: Event): void => (rule ? this._openHideMenu(e.currentTarget as HTMLElement, row) : void this._remove([row]));
    return html`<li class="slot card ${gone ? "gone" : ""}" data-key=${row.key} data-k=${k} style=${this._rowVars(row, false)} ?inert=${k > 0}>
      <div
        class="row ${dragged ? "swiper" : ""}"
        @pointerdown=${this._swipe.down}
        @pointermove=${this._swipe.move}
        @pointerup=${this._swipe.up}
        @pointercancel=${this._swipe.cancel}
        @touchstart=${dragged ? stopSwipe : nothing}
        @touchmove=${dragged ? stopSwipe : nothing}
        @touchend=${dragged ? stopSwipe : nothing}
        @mousedown=${dragged ? stopSwipe : nothing}
        @mousemove=${dragged ? stopSwipe : nothing}
        @mouseup=${dragged ? stopSwipe : nothing}
      >
        <div class="top">
          <div class="main" role="group" tabindex=${k ? "-1" : "0"} aria-label=${[level, title, second].filter(Boolean).join(", ")} @keydown=${(e: KeyboardEvent) => this._key(e, row)}>
            ${this._renderShape(row)}<span class="title">${title}</span><span class="preview">${second}</span>
          </div>
          ${actions.length && !gone
            ? html`<button class="out" aria-haspopup="menu" aria-label=${`${away}: ${title}`} title=${away} @click=${hide}><ha-icon icon=${awayIcon}></ha-icon></button>`
            : nothing}
        </div>
        ${rule && preview && !row.done
          ? html`<div class="md ${cut ? "cut" : ""}"><div class="md-in">${preview}</div></div>`
          : row.notification
            ? this._renderMessage(row, preview, cut)
            : nothing}
        ${cut && !gone ? html`<button class="all" @click=${() => this._readAll(row.key)}>${this._t("inbox_read_all")}<ha-icon icon="mdi:chevron-down"></ha-icon></button>` : nothing}
        ${gone
          ? nothing
          : html`<div class="buttons ${actions.length > 1 ? "two" : ""}">
              ${this._renderActions(row, actions, busy)}
              ${actions.length ? nothing : html`<button class="act" aria-haspopup=${rule ? "menu" : nothing} aria-label=${`${away}: ${title}`} @click=${hide}><ha-icon icon=${awayIcon}></ha-icon><span>${away}</span></button>`}
              ${total > 1
                ? html`<button class="act later ${actions.length > 1 ? "round" : ""}" aria-label=${this._t("inbox_later")} title=${this._t("inbox_later")} @click=${() => void this._putBack(row)}>
                    <ha-icon icon="mdi:arrow-u-down-left"></ha-icon>${actions.length > 1 ? nothing : html`<span>${this._t("inbox_later")}</span>`}
                  </button>`
                : nothing}
            </div>`}
      </div>
    </li>`;
  }

  private _renderActions(row: Row, actions: InboxActionConfig[], busy: number | undefined): unknown {
    return actions.map(
      (a, i) => html`<button class="act ${i ? "" : "go"} ${busy === i ? "busy" : ""}" ?disabled=${busy !== undefined} aria-busy=${busy === i ? "true" : "false"} @click=${() => this._run(row, a, i)}>
        ${busy === i || a.icon ? html`<ha-icon icon=${busy === i ? "mdi:loading" : a.icon!}></ha-icon>` : nothing}<span>${a.name || this._t("inbox_run")}</span>
      </button>`,
    );
  }

  private _renderPutAway(): TemplateResult {
    return html`<div class="away">
      <button class="away-chip" aria-expanded=${this._hiddenOpen ? "true" : "false"} @click=${() => (this._hiddenOpen = !this._hiddenOpen)}>
        <ha-icon icon="mdi:eye-off-outline"></ha-icon><span>${this._t("inbox_away", { n: String(this._putAway.length) })}</span>
      </button>
      ${this._hiddenOpen
        ? this._putAway.map(
            (h) => html`<div class="away-row">
              <ha-icon icon=${h.rule.icon ?? LEVEL_ICON[h.rule.level ?? "warning"]}></ha-icon>
              <span>${h.rule.title}</span>
              <small>${h.until === null ? this._t("inbox_until_over") : this._t("inbox_until", { t: this._clock(h.until) })}</small>
              <button
                aria-label=${this._t("inbox_show_again", { name: h.rule.title })}
                @click=${() => {
                  const { [h.key]: _back, ...rest } = this._hidden;
                  this._undoable.rules.delete(h.key);
                  this._saveHidden(rest);
                }}
              >
                <ha-icon icon="mdi:eye-outline"></ha-icon>
              </button>
            </div>`,
          )
        : nothing}
    </div>`;
  }

  private _renderShape(row: Row | undefined): TemplateResult {
    const kind = !row || row.done ? "info" : row.rule || row.level !== "info" ? row.level : "note";
    const icon = !row || row.done ? "mdi:check" : (row.rule?.icon ?? (row.notification ? "mdi:bell-outline" : LEVEL_ICON[row.level]));
    return html`<span class="shape ${kind}" aria-hidden="true"
      ><i style=${kind === "note" ? nothing : `clip-path: ${SHAPES[kind as InboxLevel]};`}></i><ha-icon icon=${icon}></ha-icon
    ></span>`;
  }

  /** The colours of an entry's shape: full for what is urgent, a tint for the rest. */
  private _shapeColors(row: Row | undefined): Record<string, string> {
    const loud = !row || row.done || row.level !== "info";
    const own = row ? this._color(row) : PALETTE.ok;
    if (loud) {
      const fill = fillColor(this, own, FILL_CONTRAST);
      return { "in-shape": fill, "in-shape-ink": inkOn(fill, this) };
    }
    const tint = row!.rule ? TINT.strong : TINT.medium;
    return { "in-shape": tintOn(this, own, undefined, tint), "in-shape-ink": tintInk(this, own, undefined, tint, 3) };
  }

  private _rowVars(row: Row, open: boolean): string {
    const loud = row.done || row.level !== "info";
    const own = this._color(row);
    const bg = loud ? tintOn(this, own, undefined, TINT.subtle) : tintOn(this, TEXT, undefined, open ? TINT.low : TINT.subtle);
    const quiet = foregroundOn("var(--secondary-text-color)", bg, 4.5, this);
    const fill = fillColor(this, own, FILL_CONTRAST);
    const second = loud ? own : TEXT;
    const secondTint = loud ? TINT.medium : TINT.container;
    const go = row.rule?.color ? own : this._accent;
    return buildCssVars({
      ...this._shapeColors(row),
      "in-bg": bg,
      "in-row-quiet": quiet,
      "in-when": loud ? foregroundOn(own, bg, 4.5, this) : quiet,
      "in-link": foregroundOn(this._accent, bg, 4.5, this),
      "in-code": tintOn(this, TEXT, undefined, TINT.container),
      "in-go": loud ? fill : tintOn(this, go, undefined, TINT.strong),
      "in-go-ink": loud ? inkOn(fill, this) : tintInk(this, go, undefined, TINT.strong),
      "in-button": tintOn(this, second, undefined, secondTint),
      "in-button-ink": tintInk(this, second, undefined, secondTint),
    });
  }

  private _renderRow(row: Row, top: Row | undefined, ends: string): TemplateResult {
    const { title, preview } = this._words(row);
    const open = this._isOpen(row, top);
    const rule = row.rule;
    const when = row.done ? "" : this._when(row);
    // In groups the end of the row is the way out, and the time comes first in the line.
    const inline = this._layout === "groups" && !open;
    const text = open && !rule ? "Home Assistant" : preview || (rule || inline ? "" : "Home Assistant");
    const second = row.done ? this._t("inbox_done") : [inline ? when : "", text].filter(Boolean).join(" · ");
    const away = this._t(rule ? "inbox_hide" : "inbox_delete");
    const awayIcon = rule ? "mdi:eye-off-outline" : "mdi:delete-outline";
    const level = row.level === "info" ? "" : this._t(`inbox_${row.level}`);
    const dragged = this._config?.swipe !== false;
    const gone = row.done || row.leaving;
    return html`<li
      class="slot ${ends} ${open ? "open" : ""} ${rule ? "rule" : "note"} ${row.level !== "info" ? "loud" : ""} ${gone ? "gone" : ""}"
      data-key=${row.key}
      style=${this._rowVars(row, open)}
    >
      <div class="under" aria-hidden="true"><ha-icon icon=${awayIcon}></ha-icon><span>${away}</span></div>
      <div
        class="row ${dragged ? "swiper" : ""}"
        @pointerdown=${this._swipe.down}
        @pointermove=${this._swipe.move}
        @pointerup=${this._swipe.up}
        @pointercancel=${this._swipe.cancel}
        @touchstart=${dragged ? stopSwipe : nothing}
        @touchmove=${dragged ? stopSwipe : nothing}
        @touchend=${dragged ? stopSwipe : nothing}
        @mousedown=${dragged ? stopSwipe : nothing}
        @mousemove=${dragged ? stopSwipe : nothing}
        @mouseup=${dragged ? stopSwipe : nothing}
      >
        <button
          class="main"
          ?disabled=${gone}
          aria-expanded=${open ? "true" : "false"}
          aria-label=${[level, title, row.done ? second : when].filter(Boolean).join(", ")}
          @click=${() => {
            if (this._swipe.moved || gone) return;
            this._user = new Map(this._user).set(row.key, !open);
          }}
          @keydown=${(e: KeyboardEvent) => this._key(e, row)}
        >
          ${this._renderShape(row)}<span class="title">${title}</span><time>${inline ? "" : when}</time><span class="preview">${second}</span>
        </button>
        ${gone
          ? nothing
          : html`<button class="x" tabindex="-1" aria-label=${`${away}: ${title}`} title=${away} @click=${() => this._swipe.moved || void this._remove([row])}>
              <ha-icon icon=${rule ? awayIcon : "mdi:close"}></ha-icon>
            </button>`}
        <div class="body" ?inert=${!open}>
          <div class="clip"><div class="in">${row.notification ? this._renderMessage(row, preview) : nothing}${this._renderButtons(row, title, away, awayIcon)}</div></div>
        </div>
      </div>
    </li>`;
  }

  private _renderMessage(row: Row, preview: string, cut = this._long.has(row.key) && !this._full.has(row.key)): TemplateResult | typeof nothing {
    if (!preview) return nothing;
    const n = row.notification!;
    // Without a title the first line stands above already.
    const text = n.title ? n.message : n.message.replace(/^\s*[^\n]*\n?/, "");
    return html`<div class="md ${cut ? "cut" : ""}">
      <div class="md-in">
        ${customElements.get("ha-markdown") ? html`<ha-markdown breaks .content=${text}></ha-markdown>` : html`<ha-markdown breaks .content=${text}>${preview}</ha-markdown>`}
      </div>
    </div>`;
  }

  private _renderButtons(row: Row, title: string, away: string, awayIcon: string): TemplateResult {
    const actions = (row.rule?.actions ?? []).filter((a) => a?.tap_action).slice(0, 2);
    const busy = this._busy.get(row.key);
    const cut = this._long.has(row.key) && !this._full.has(row.key);
    return html`<div class="buttons ${actions.length > 1 ? "two" : ""}">
      ${this._renderActions(row, actions, busy)}
      ${cut
        ? html`<button class="act" @click=${() => this._readAll(row.key)}><ha-icon icon="mdi:chevron-down"></ha-icon><span>${this._t("inbox_read_all")}</span></button>`
        : nothing}
      ${row.rule
        ? html`<button
            class="act ${actions.length ? "round" : ""}"
            aria-haspopup="menu"
            aria-label=${`${away}: ${title}`}
            title=${away}
            @click=${(e: Event) => this._openHideMenu(e.currentTarget as HTMLElement, row)}
          >
            <ha-icon icon=${awayIcon}></ha-icon>${actions.length ? nothing : html`<span>${away}</span>`}
          </button>`
        : html`<button class="act" aria-label=${`${away}: ${title}`} @click=${() => void this._remove([row])}><ha-icon icon=${awayIcon}></ha-icon><span>${away}</span></button>`}
    </div>`;
  }

  private _readAll(key: string): void {
    const md = this._slot(key)?.querySelector<HTMLElement>(".md");
    const before = md?.offsetHeight ?? 0;
    this._full = new Set(this._full).add(key);
    void this.updateComplete.then(() => {
      if (md && before && this._animate && typeof md.animate === "function")
        md.animate([{ height: `${before}px`, overflow: "hidden" }, { height: `${md.offsetHeight}px`, overflow: "hidden" }], spring("default-spatial", md));
    });
  }

  private _key(e: KeyboardEvent, row: Row): void {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      void this._remove([row]);
      return;
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    const mains = Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".main"));
    const next = mains[mains.indexOf(e.currentTarget as HTMLElement) + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
  }

  /** `size`: the most urgent entry's shape, and how many there are. */
  private _renderCompact(
    size: Exclude<CardSize, "full">,
    c: { live: Row[]; top: Row | undefined; urgent: number; count: string; vars: string; radius: string; surface: string },
  ): TemplateResult {
    const n = c.live.length;
    const loud = !!c.top && c.top.level !== "info";
    const color = c.top ? this._color(c.top) : PALETTE.ok;
    const name = c.top ? this._words(c.top).title : this._t("inbox_empty");
    const others = n - 1;
    const some = this._t("inbox_urgent", { n: String(c.urgent) });
    return renderCompactCard({
      size,
      icon: DEFAULT_INBOX_ICON,
      figure: this._renderShape(c.top),
      name,
      sub: size === "row" ? (!n ? c.count : others > 0 ? localizeCount("inbox_others", others, this._language) : this._when(c.top!) || c.count) : !n ? this._t("inbox_empty_sub") : c.urgent ? some : this._config!.name || this._t("inbox_title"),
      big: { value: n ? String(n) : this._t("inbox_none"), figure: n > 0 },
      short: !n ? this._t("inbox_none") : c.urgent ? some : c.count,
      onTap: n ? this._compact.open : () => undefined,
      expands: n > 0,
      hostClass: "inbox",
      cssVars: `${c.vars} ${buildCssVars({ ...this._shapeColors(c.top), "m3c-value": loud || !n ? foregroundColor(this, color) : TEXT })}`,
      radius: c.radius,
      surface: c.surface,
      glass: this._config!.glass_background,
      animate: this._animate,
    });
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    foldedRowStyles,
    css`
      :host {
        display: block;
        -webkit-tap-highlight-color: transparent;
      }
      :host([hidden]) {
        display: none;
      }
      ha-card {
        color: var(--m3p-text);
      }
      .card-inner {
        gap: var(--m3-card-gap, 12px);
        container-type: inline-size;
        /* A row on its way out ends at the card's edge. */
        overflow: hidden;
      }
      .card-inner:not(.opened) .m3-header:not([role]) {
        cursor: default;
      }
      button {
        font: inherit;
        border: none;
        padding: 0;
        margin: 0;
        background: none;
        color: inherit;
        cursor: pointer;
      }
      button:disabled {
        cursor: default;
      }
      button:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: -2px;
      }

      .clear {
        position: relative;
        flex: none;
        height: ${INBOX_PILL_HEIGHT}px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 0 14px 0 12px;
        border-radius: ${INBOX_PILL_HEIGHT / 2}px;
        background: var(--in-tone);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 18px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .clear::after,
      .away-chip::after {
        content: "";
        position: absolute;
        inset: -6px 0;
      }
      .clear:active,
      .act:active {
        border-radius: 12px;
      }

      /* ---- the list ---- */
      .list {
        list-style: none;
        margin: 0 0 -${INBOX_ROW_GAP}px;
        padding: 0;
        display: flex;
        flex-direction: column;
      }
      .slot {
        --rt: 4px;
        --rb: 4px;
        position: relative;
        flex: none;
        margin-bottom: ${INBOX_ROW_GAP}px;
        transition: ${unsafeCSS(springTransition(["margin"], "default-spatial"))};
      }
      /* Round where a run of rows ends: at the ends of the list, beside an
         open row and beside one under the finger. */
      .slot.first,
      .slot.open,
      .slot[data-drag],
      .slot.open + .slot,
      .slot[data-drag] + .slot {
        --rt: 16px;
      }
      .slot.last,
      .slot.open,
      .slot[data-drag] {
        --rb: 16px;
      }
      .slot:has(+ .slot.open),
      .slot:has(+ .slot[data-drag]) {
        --rb: 16px;
      }
      .slot.open:not(:last-child) {
        margin-bottom: 8px;
      }
      .slot.open:not(:first-child) {
        margin-top: ${8 - INBOX_ROW_GAP}px;
      }
      .under {
        position: absolute;
        inset: 0;
        display: flex;
        visibility: hidden;
        align-items: center;
        gap: 8px;
        padding: 0 18px;
        border-radius: 16px;
        background: var(--in-ground);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 22px;
        transition: ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .slot[data-drag] > .under {
        visibility: visible;
      }
      .slot[data-left] > .under {
        flex-direction: row-reverse;
      }
      .under ha-icon {
        transform: scale(0.8);
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .slot[data-armed] > .under {
        background: var(--in-acc);
        color: var(--in-acc-ink);
      }
      .slot[data-armed] > .under ha-icon {
        transform: scale(1.15);
      }
      .row {
        position: relative;
        overflow: clip;
        border-radius: var(--rt) var(--rt) var(--rb) var(--rb);
        background: var(--in-bg);
        touch-action: pan-y;
        transition:
          ${unsafeCSS(springTransition(["border-radius", "transform"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      /* Under the finger there is nothing to spring. */
      .slot[data-drag=""] > .row {
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .main {
        display: grid;
        grid-template-columns: ${INBOX_SHAPE}px minmax(0, 1fr) auto;
        column-gap: 12px;
        row-gap: 1px;
        align-content: start;
        align-items: start;
        width: 100%;
        min-height: 60px;
        padding: 10px 12px 10px 10px;
        border-radius: inherit;
        text-align: left;
        user-select: none;
        -webkit-user-select: none;
        touch-action: pan-y;
      }
      .main:active:not(:disabled) {
        background: color-mix(in srgb, currentColor 6%, transparent);
      }
      .main > .shape {
        grid-row: 1 / 3;
      }
      .shape {
        position: relative;
        flex: none;
        width: ${INBOX_SHAPE}px;
        height: ${INBOX_SHAPE}px;
        display: grid;
        place-items: center;
        color: var(--in-shape-ink);
        --mdc-icon-size: 22px;
      }
      .shape i {
        position: absolute;
        inset: 0;
        background: var(--in-shape);
        transition:
          ${unsafeCSS(springTransition(["clip-path"], "default-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .shape.note i {
        border-radius: 12px;
      }
      .shape ha-icon {
        position: relative;
        display: flex;
      }
      .shape.critical {
        --mdc-icon-size: 20px;
      }
      .shape.warning {
        --mdc-icon-size: 18px;
      }
      .shape.warning ha-icon {
        top: 2px;
      }
      .title {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        line-height: 1.3;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .preview {
        grid-column: 2 / 4;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: 1.35;
        color: var(--in-row-quiet);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .open .title,
      .open.rule .preview {
        white-space: normal;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .open.rule .preview {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: 1.45;
        color: var(--m3p-text);
        text-wrap: pretty;
      }
      time {
        margin-top: 3px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: 1.3;
        color: var(--in-when);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .loud time {
        font-weight: 600;
      }
      /* With a mouse the way out shows where the time is. */
      .x {
        display: none;
        position: absolute;
        right: 6px;
        top: 8px;
        width: 44px;
        height: 44px;
        place-items: center;
        border-radius: 12px;
        background: var(--in-bg);
        --mdc-icon-size: 20px;
        opacity: 0;
        transition: ${unsafeCSS(springTransition(["opacity"], "default-effects"))};
      }
      @media (hover: hover) and (pointer: fine) {
        .x {
          display: grid;
        }
        .row:hover > .x {
          opacity: 1;
        }
      }

      /* ---- groups ---- */
      .group {
        flex: none;
        margin: 9px 0 6px;
        padding: 0 4px;
        color: var(--in-quiet);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        line-height: 1.3;
      }
      .group:first-child {
        margin-top: 0;
      }
      .groups > .slot:not(.open):not(.gone) .main {
        padding-right: 52px;
      }
      .groups > .slot:not(.open) .x {
        display: grid;
        opacity: 1;
        color: var(--in-row-quiet);
      }

      /* ---- one at a time ---- */
      .stack {
        list-style: none;
        margin: 0;
        padding: 0 0 calc(var(--in-behind) * 8px);
        display: grid;
        min-height: ${INBOX_STACK_HEIGHT}px;
      }
      .card {
        grid-area: 1 / 1;
        display: grid;
        min-width: 0;
        margin: 0;
        z-index: 3;
        transform-origin: 50% 100%;
        transition: ${unsafeCSS(springTransition(["transform"], "default-spatial"))};
      }
      .card[data-k="1"] {
        z-index: 2;
        transform: translateY(8px) scale(0.95);
      }
      .card[data-k="2"] {
        z-index: 1;
        transform: translateY(16px) scale(0.9);
      }
      .card > .row {
        display: flex;
        flex-direction: column;
        min-width: 0;
        padding: 14px;
        border-radius: 20px;
        /* The gap between two rows, as an edge below a card on the pile. */
        box-shadow: 0 ${INBOX_ROW_GAP}px 0 var(--ha-card-background, var(--card-background-color));
      }
      /* Behind the front card only an edge, until that one is pulled aside. */
      .card > .row > * {
        transition: ${unsafeCSS(springTransition(["opacity"], "default-effects"))};
      }
      .card:not([data-k="0"]) > .row > * {
        opacity: 0;
      }
      .stack:has(> [data-k="0"][data-drag]) > [data-k="1"] > .row > * {
        opacity: 1;
      }
      .card .top {
        display: flex;
        align-items: flex-start;
      }
      .card .main {
        flex: 1;
        min-width: 0;
        min-height: 48px;
        padding: 0;
        grid-template-columns: 48px minmax(0, 1fr);
        align-content: center;
      }
      .card .main:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
        border-radius: 12px;
      }
      .card .shape {
        width: 48px;
        height: 48px;
      }
      .card .title {
        align-self: end;
        font-size: calc(17px * var(--m3-font-scale, 1));
        font-weight: 700;
        white-space: normal;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .card .preview {
        grid-column: 2;
      }
      .card .out {
        flex: none;
        width: 48px;
        height: 48px;
        margin: -6px -8px 0 0;
        display: grid;
        place-items: center;
        color: var(--in-row-quiet);
        --mdc-icon-size: 20px;
      }
      .card .md {
        margin-top: 10px;
      }
      .card .md.cut {
        max-height: ${INBOX_STACK_TEXT_PX}px;
      }
      .card .all {
        align-self: flex-start;
        height: 36px;
        margin: -8px 0 -6px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        color: var(--in-link);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 18px;
      }
      .card .buttons {
        margin: auto 0 0;
        padding-top: 14px;
      }

      /* ---- an open entry ---- */
      .body {
        display: grid;
        grid-template-rows: 0fr;
        visibility: hidden;
        transition:
          ${unsafeCSS(springTransition(["grid-template-rows"], "slow-effects"))},
          visibility 0s 300ms;
      }
      .open .body {
        grid-template-rows: 1fr;
        visibility: visible;
        transition: ${unsafeCSS(springTransition(["grid-template-rows"], "default-spatial"))};
      }
      .clip {
        min-height: 0;
        overflow: hidden;
        opacity: 0;
        transition: ${unsafeCSS(springTransition(["opacity"], "default-effects"))};
      }
      .open .clip {
        opacity: 1;
      }
      .in {
        padding: 0 12px 12px ${INBOX_SHAPE + 22}px;
      }
      .md {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: 1.45;
        overflow-wrap: anywhere;
      }
      .md-in {
        display: flow-root;
      }
      .md.cut {
        max-height: ${INBOX_CLAMP_PX}px;
        overflow: hidden;
        -webkit-mask: linear-gradient(#000 70%, transparent);
        mask: linear-gradient(#000 70%, transparent);
      }
      ha-markdown {
        display: block;
        --markdown-link-color: var(--in-link);
        --markdown-code-background-color: var(--in-code);
        --code-editor-background-color: var(--in-code);
        --markdown-image-border-radius: 12px;
      }
      .buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 12px 0 0 -${INBOX_SHAPE + 10}px;
      }
      .rule .buttons {
        margin-top: 2px;
      }
      .act {
        flex: 1 1 auto;
        min-width: 0;
        height: ${INBOX_BUTTON_HEIGHT}px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 0 14px;
        border-radius: ${INBOX_BUTTON_HEIGHT / 2}px;
        background: var(--in-button);
        color: var(--in-button-ink);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 20px;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .act span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .act.go {
        background: var(--in-go);
        color: var(--in-go-ink);
      }
      .act.round {
        flex: 0 0 ${INBOX_BUTTON_HEIGHT}px;
        padding: 0;
      }
      .two .act:not(.round) {
        flex-basis: 0;
        padding: 0 10px;
        gap: 6px;
        --mdc-icon-size: 18px;
      }
      .busy ha-icon {
        animation: turn 1s linear infinite;
      }
      .no-animations .busy ha-icon {
        animation: none;
      }
      @keyframes turn {
        to {
          transform: rotate(1turn);
        }
      }

      /* ---- below the list ---- */
      .more {
        height: ${INBOX_MORE_HEIGHT}px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        border-radius: ${INBOX_MORE_HEIGHT / 2}px;
        background: var(--in-tone);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 18px;
      }
      .more ha-icon {
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .more.open ha-icon {
        transform: rotate(180deg);
      }
      .away {
        display: grid;
        gap: 4px;
      }
      .away-chip {
        position: relative;
        justify-self: start;
        height: ${INBOX_PILL_HEIGHT}px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 0 14px 0 12px;
        border-radius: ${INBOX_PILL_HEIGHT / 2}px;
        background: var(--in-tone);
        color: var(--in-quiet);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 18px;
      }
      .away-row {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 48px;
        padding-left: 12px;
        border-radius: 16px;
        background: var(--in-tone);
        font-size: calc(14px * var(--m3-font-scale, 1));
        --mdc-icon-size: 18px;
      }
      .away-row span {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .away-row small {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--in-quiet);
        white-space: nowrap;
      }
      .away-row button {
        width: 48px;
        height: 48px;
        display: grid;
        place-items: center;
      }

      .inbox .shape {
        width: 44px;
        height: 44px;
      }
      .inbox .pill .shape {
        width: 32px;
        height: 32px;
        --mdc-icon-size: 16px;
      }

      @container (max-width: 320px) {
        .in {
          padding-left: 12px;
        }
        .buttons {
          margin-left: 0;
        }
        .clear {
          width: ${INBOX_PILL_HEIGHT}px;
          padding: 0;
          justify-content: center;
        }
        .clear span {
          display: none;
        }
        .two .act.go {
          flex-basis: 100%;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .busy ha-icon {
          animation: none;
        }
      }
    `,
    compactCardStyles,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-inbox-card": M3InboxCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-inbox-card",
  name: "M3 Inbox Card",
  description: "Home Assistant's notifications and your own notices, such as \"window open and it rains\", in one list: the most urgent first and open, swiped away with an undo. With nothing to show there is no card.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
