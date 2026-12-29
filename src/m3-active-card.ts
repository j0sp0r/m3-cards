import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { loadEditor } from "./shared/load-editor";
import type { ActiveKind, HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3ActiveCardConfig } from "./types";
import {
  ACTIVE_COLORS,
  ACTIVE_HISTORY_DAYS,
  ACTIVE_ICON_SIZE,
  ACTIVE_LINGER_MS,
  ACTIVE_LONG_COLOR,
  ACTIVE_OFF_TIMEOUT_MS,
  ACTIVE_TILE_HEIGHT,
  BUTTON_SHAPE_ON_RADIUS,
  CARD_VERSION,
  DEFAULT_ACTIVE_ICON,
  DEFAULT_ACTIVE_MAX_ITEMS,
  DEFAULT_ACTIVE_RADIUS,
  LIGHT_DRAG_SETTLE_MS,
  LIGHT_THROTTLE_MS,
  resolveCornerRadius,
} from "./const";
import { HEIGHT, PALETTE, TINT } from "./shared/tokens";
import { foregroundColor, buildCssVars, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintBackground, tintOn } from "./shared/color-config";
import { glassBackground, glassCardClass, glassCardStyles } from "./shared/glass-card";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { discoveryChangeMatters, hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { handleAction, isActionable } from "./shared/actions";
import { TapHoldGesture, type TapHoldListeners } from "./shared/gestures";
import { DragThrottle } from "./shared/drag-throttle";
import { capturePointer, INTENT_SLOP_PX, SLIDER_TOUCH_ACTION } from "./shared/slider-intent";
import { stopSwipe, SWIPE_PLUGIN_SKIP } from "./shared/swipe";
import { ShowMoreMotion } from "./shared/show-more";
import { holdBlocks } from "./shared/fold-arrow";
import { shouldAnimate } from "./shared/animation";
import { spring } from "./shared/motion";
import { FLOW, leaveTile, TileFlow } from "./shared/tile-flow";
import { VisibleTicker } from "./shared/visible-ticker";
import { confirmDialogStyles, openConfirmDialog } from "./shared/confirm-dialog";
import { showSnackbar } from "./shared/snackbar";
import { fetchRealChanges, formatHeldFor } from "./shared/state-since";
import { formatNumber } from "./shared/formatting";
import { areaInfo } from "./shared/ha-registry";
import {
  activeCandidates,
  activeItems,
  asList,
  byRoom,
  isActive,
  switchable,
  totalWatts,
  type ActiveCandidate,
  type ActiveItem,
} from "./shared/active-devices";
import { groupCalls, offCall, restoreCalls, runCall, type OffCall } from "./shared/active-off";
import { localize, localizeConfigError, localizeCount, type TranslationKey } from "./localize";
import { errorReason } from "./shared/error-text";
import { inCardDialog } from "./shared/picker-tile";
import { pickEntities } from "./shared/stub-entity";

// What is on right now, each device a tile as the button card draws one that is
// on; a tap switches it off. It then stands there a moment longer, round and
// grey as the off ones do, and goes — and with the last one the card. A computer's socket is on all day, so
// a device can carry a threshold: above it the device is in use, the button
// asks first and "All off" passes it by (shared/active-devices.ts).

console.info(
  `%c M3-ACTIVE-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #f0c46e; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #f0c46e; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const KIND_ICONS: Record<ActiveKind, string> = {
  light: "mdi:lightbulb-outline",
  switch: "mdi:power-socket-de",
  media_player: "mdi:television",
  climate: "mdi:thermostat",
  fan: "mdi:fan",
};
const KIND_KEYS: Record<ActiveKind, TranslationKey> = {
  light: "active_kind_light",
  switch: "active_kind_switch",
  media_player: "active_kind_media",
  climate: "active_kind_climate",
  fan: "active_kind_fan",
};
/** How much of its colour a lamp's brightness fill carries, in percent. */
const FILL_TINT = 34;
const KINDS = Object.keys(KIND_ICONS) as ActiveKind[];

@customElement("m3-active-card")
export class M3ActiveCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  /** Home Assistant sets these on the card, or on its wrapper, while the dashboard is edited. */
  @property({ type: Boolean }) public editMode = false;
  @property({ type: Boolean }) public preview = false;

  @state() private _config?: M3ActiveCardConfig;
  @state() private _filter?: ActiveKind;
  @state() private _expanded = false;
  @state() private _now = Date.now();
  /** Switched off a moment ago: gone from the card before the device answers. */
  @state() private _pending: ReadonlySet<string> = new Set();
  /** When each device really went on, seen through restarts by the recorder. */
  @state() private _since: ReadonlyMap<string, { state: string; at: number }> = new Map();
  /** The card is on its way out and still shows what it held. */
  @state() private _closing = false;

  /** A lamp's level under the finger, and until the lamp reports it. */
  @state() private _drag?: { id: string; pct: number };
  private _press?: { id: string; pointer: number; x: number; y: number; left: number; width: number; dragging: boolean };
  private _dragSettle?: number;
  private readonly _dim = new DragThrottle<{ id: string; pct: number }>(({ id, pct }) => {
    // Went off under the finger: a level sent now would switch it back on.
    if (this.hass?.states[id]?.state !== "on" || this._pending.has(id)) return;
    void this.hass.callService("light", "turn_on", { entity_id: id, brightness_pct: pct });
  }, LIGHT_THROTTLE_MS);

  /** What is drawn: the devices that are on, and those that just went off. */
  private _shown: ActiveItem[] = [];
  /** Just gone off, by this card or by anything else: drawn as off for ACTIVE_LINGER_MS. */
  private readonly _gone = new Map<string, number>();
  private _wasEmpty?: boolean;
  private _asked = "";
  private _candidates?: { entities: unknown; devices: unknown; config: unknown; list: ActiveCandidate[] };
  private readonly _timers = new Map<string, number>();
  private readonly _gestures = new Map<string, TapHoldGesture>();
  private readonly _ticker = new VisibleTicker(this, (now) => (this._now = now));

  constructor() {
    super();
    const toggles = (): string => String(this._expanded);
    const moves = (): boolean => this._animate && !this._closing;
    new ShowMoreMotion(this, toggles, moves);
    new TileFlow(this, () => `${this._filter ?? ""}|${this._shown.map((i) => i.id).join()}`, toggles, moves, ".tile, .room, .more", ".tile, .room, .more, .filters");
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-active-card-editor"));
    return document.createElement("m3-active-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3ActiveCardConfig {
    const entities = pickEntities(hass, { domains: ["light"], prefer: [(st) => st.state === "on"], count: 3 });
    return { type: "custom:m3-active-card", entities, glass_background: true };
  }

  public setConfig(config: M3ActiveCardConfig): void {
    if (!config) throw new Error("m3-active-card: " + localizeConfigError("config_invalid", this.hass));
    this._config = { glass_background: true, ...config };
    this._candidates = undefined;
  }

  public getCardSize(): number {
    return this._shown.length ? 1 + Math.ceil(this._shown.length / 2) : 1;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._ticker.connect();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ticker.disconnect();
    this._gestures.forEach((g) => g.cancel());
    this._dim.clear();
    this._endDrag();
    this._gone.forEach((timer) => window.clearTimeout(timer));
    this._gone.clear();
    this._exits.forEach((exit) => exit.cancel());
    this._exits.clear();
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey, values: Record<string, string> = {}): string {
    let text = localize(key, this._language);
    for (const [k, v] of Object.entries(values)) text = text.replace(`{${k}}`, () => v);
    return text;
  }

  private get _animate(): boolean {
    return shouldAnimate(this._config?.animation);
  }

  private _editing(): boolean {
    if (this.editMode || this.preview || inCardDialog(this)) return true;
    const wrapper = this.parentElement as unknown as { editMode?: boolean; preview?: boolean } | null;
    return !!(wrapper?.editMode || wrapper?.preview);
  }

  /** Worked out again only when the config, the registries or the number of entities (see shouldUpdate) change. */
  private _watched(): ActiveCandidate[] {
    const hass = this.hass;
    const cfg = this._config;
    if (!hass || !cfg) return [];
    const c = this._candidates;
    if (c && c.entities === hass.entities && c.devices === hass.devices && c.config === cfg) return c.list;
    const list = activeCandidates(hass, cfg);
    this._candidates = { entities: hass.entities, devices: hass.devices, config: cfg, list };
    return list;
  }

  private _items(): ActiveItem[] {
    const hass = this.hass;
    if (!hass || !this._config) return [];
    return activeItems(hass, this._config, this._watched(), this._now, (id) => {
      const known = this._since.get(id);
      return known && known.state === hass.states[id]?.state ? known.at : undefined;
    }).filter((i) => !this._pending.has(i.id));
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const before = changed.get("hass") as HomeAssistant | undefined;
    if (before && (before.entities !== this.hass?.entities || before.devices !== this.hass?.devices || before.areas !== this.hass?.areas)) return true;
    // An entity more or less: a device's power sensor may turn up after the
    // card did, while Home Assistant starts.
    if (before && !hassChangeMatters(changed, this.hass, []) && discoveryChangeMatters(changed, this.hass, [])) {
      this._candidates = undefined;
      return true;
    }
    return hassChangeMatters(
      changed,
      this.hass,
      this._watched().flatMap((c) => [c.id, c.powerId, c.config.in_use_entity]),
    );
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hass || !this._config) return;
    // A device that has answered is no longer waited for.
    const answered = [...this._pending].filter((id) => !isActive(this.hass!.states[id], this._config!.media_active_states));
    if (answered.length) this._release(answered);
    // On its way out the card holds what it last drew; that must not start over.
    if (this._drag && (this.hass.states[this._drag.id]?.state !== "on" || this._pending.has(this._drag.id))) {
      this._dim.clear();
      this._endDrag();
    }
    const items = this._closing ? this._items() : this._withGone(this._items());
    const empty = !items.length;
    const hides = this._config.when_empty !== "row" && !this._editing();
    if (empty && hides && this._wasEmpty === false && this._animate && this.isConnected) this._closing = true;
    else if (!empty || !hides) this._closing = false;
    if (!this._closing) this._shown = items;
    this._wasEmpty = empty;
    if (this._filter && !this._shown.some((i) => i.kind === this._filter)) this._filter = undefined;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.hass || !this._config) return;
    if (this._closing) this._leave();
    else this._syncHidden();
    void this._lookUpSince();
  }

  // ---- Coming and going ----

  /** The devices that are on, with the ones that just went off still in their places. */
  private _withGone(live: ActiveItem[]): ActiveItem[] {
    const on = new Set(live.map((i) => i.id));
    const watched = new Set(this._watched().map((c) => c.id));
    for (const [id, timer] of this._gone) {
      if (!on.has(id) && watched.has(id)) continue;
      window.clearTimeout(timer);
      this._gone.delete(id);
      // Back on while it was shrinking away.
      this._exits.get(id)?.cancel();
      this._exits.delete(id);
    }
    const out = [...live];
    this._shown.forEach((was, index) => {
      if (on.has(was.id) || !watched.has(was.id)) return;
      const st = this.hass!.states[was.id];
      if (!st || st.state === "unavailable") return;
      if (!this._gone.has(was.id)) {
        if (this._over.has(was.id)) return;
        this._gone.set(
          was.id,
          window.setTimeout(() => this._exit(was.id), ACTIVE_LINGER_MS),
        );
      }
      out.splice(Math.min(index, out.length), 0, was);
    });
    this._over.clear();
    return out;
  }

  private readonly _exits = new Map<string, Animation>();

  /** Its time as "off" is up: it shrinks away in its place, then the others close the gap. */
  private _exit(id: string): void {
    const drop = (ids: string[]): void => {
      for (const one of ids) {
        this._gone.delete(one);
        this._exits.delete(one);
        this._over.add(one);
      }
      this.requestUpdate();
    };
    if (this._shown.every((i) => this._gone.has(i.id))) {
      // Nothing left on: the tiles go with the card, once the last one is due.
      this._due.add(id);
      if (this._shown.every((i) => this._due.has(i.id) || this._exits.has(i.id))) {
        this._due.clear();
        drop(this._shown.map((i) => i.id));
      }
      return;
    }
    const due = [...this._due, id].filter((one) => this._gone.has(one));
    this._due.clear();
    for (const one of due) {
      const tile = this.renderRoot.querySelector<HTMLElement>(`.tile[data-id="${one}"]`);
      if (!tile || !this._animate || typeof tile.animate !== "function") {
        drop([one]);
        continue;
      }
      // The last one of a room takes the room's heading along.
      const room = tile.closest("section");
      // Every device of the room counts, not only the tiles on show: a filter or
      // max_items may hold back others, and the section stays for those.
      const areaId = this._shown.find((i) => i.id === one)?.areaId;
      const alone = room && this._shown.every((i) => i.areaId !== areaId || i.id === one || this._exits.has(i.id));
      const exit = leaveTile(alone ? room : tile);
      this._exits.set(one, exit);
      exit.onfinish = () => {
        drop([one]);
        // It ends invisible and stays that way; an element drawn again for
        // something else must not keep that.
        void this.updateComplete.then(() => exit.cancel());
      };
    }
  }

  /** Off for long enough, but waiting for the rest: the whole card is about to go. */
  private readonly _due = new Set<string>();

  private _isGone(id: string): boolean {
    return this._closing || this._gone.has(id);
  }

  /** Has stood there as off long enough: leaves with the next render. */
  private readonly _over = new Set<string>();

  /**
   * Home Assistant's card wrapper takes away a card whose element is `hidden`,
   * cell and gap included, in masonry and in sections alike, and listens for
   * this event to look again — as for its own conditional card.
   */
  private _syncHidden(): void {
    const hide = !this._shown.length && this._config?.when_empty !== "row" && !this._editing();
    if (this.hidden === hide) return;
    this.hidden = hide;
    this.dispatchEvent(new Event("card-visibility-changed", { bubbles: true, composed: true }));
    if (!hide && this.hasUpdated && this._animate) this._enter();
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
    this._leaving = this.animate(
      [
        { height: `${height}px`, opacity: 1, transform: "none", overflow: "clip" },
        { opacity: 0, offset: 0.7 },
        { height: "0px", opacity: 0, transform: "scale(0.94)", overflow: "clip" },
      ],
      { ...FLOW, fill: "forwards" },
    );
    const animation = this._leaving;
    animation.onfinish = () => {
      done();
      animation.cancel();
    };
    animation.oncancel = done;
  }

  private _enter(): void {
    requestAnimationFrame(() => {
      const height = this.offsetHeight;
      if (!height || typeof this.animate !== "function") return;
      holdBlocks(this.renderRoot.querySelector(".card-inner"), spring("default-spatial", this));
      this.animate([{ height: "0px", overflow: "clip" }, { height: `${height}px`, overflow: "clip" }], spring("default-spatial", this));
      this.animate([{ opacity: 0, transform: "scale(0.96)" }, { opacity: 1, transform: "none" }], spring("default-effects", this));
    });
  }

  /** Asks the recorder once for each device that has come on. */
  private async _lookUpSince(): Promise<void> {
    const hass = this.hass;
    if (!hass) return;
    const wanted = this._shown.filter((i) => this._since.get(i.id)?.state !== i.state.state);
    const key = wanted.map((i) => `${i.id}=${i.state.state}@${i.state.last_changed}`).join();
    if (!wanted.length || key === this._asked) return;
    this._asked = key;
    try {
      const found = await fetchRealChanges(hass, wanted.map((i) => ({ entity_id: i.id, state: i.state.state })), ACTIVE_HISTORY_DAYS);
      const next = new Map(this._since);
      for (const i of wanted) {
        const real = found.get(i.id);
        const at = real?.older ? Date.now() - ACTIVE_HISTORY_DAYS * 86_400_000 : real?.at;
        if (at) next.set(i.id, { state: i.state.state, at });
      }
      this._since = next;
    } catch {
      /* last_changed it is */
    }
  }

  // ---- Switching off ----

  private _release(ids: string[]): void {
    const next = new Set(this._pending);
    for (const id of ids) {
      next.delete(id);
      window.clearTimeout(this._timers.get(id));
      this._timers.delete(id);
      // Off and on again starts a new count.
      if (this._since.has(id)) {
        const since = new Map(this._since);
        since.delete(id);
        this._since = since;
      }
    }
    this._pending = next;
  }

  private async _switchOff(items: ActiveItem[], kept: string[] = []): Promise<void> {
    const hass = this.hass;
    if (!hass) return;
    const done = items
      .map((item) => ({ item, call: offCall(item.state, this._config?.media_off) }))
      .filter((x): x is { item: ActiveItem; call: OffCall } => !!x.call);
    if (!done.length) return;
    const nameOf = new Map(done.map(({ item }) => [item.id, this._name(item)]));
    const ids = [...nameOf.keys()];
    this._pending = new Set([...this._pending, ...ids]);
    for (const id of ids) {
      window.clearTimeout(this._timers.get(id));
      this._timers.set(id, window.setTimeout(() => this._unanswered(id, nameOf.get(id)!), ACTIVE_OFF_TIMEOUT_MS));
    }

    const failed = new Set<string>();
    let why: unknown;
    await Promise.all(
      groupCalls(done.map((x) => x.call)).map((c) => runCall(hass, c).catch((e) => {
        why = e;
        c.ids.forEach((id) => failed.add(id));
      })),
    );
    if (failed.size) {
      this._release([...failed]);
      showSnackbar({ title: this._t("active_failed", { names: [...failed].map((id) => nameOf.get(id)).join(", ") }), message: errorReason(why, this._language), tone: "error" });
    }
    const off = done.filter((x) => !failed.has(x.item.id));
    if (!off.length || failed.size) return;
    const message =
      off.length === 1
        ? this._t("active_off_single", { name: nameOf.get(off[0].item.id)! })
        : this._t("active_off_several", { n: String(off.length) });
    const undoable = off.some((x) => restoreCalls(x.item.state, x.call).length);
    showSnackbar({
      message: kept.length ? `${message} · ${this._t("active_kept", { names: kept.join(", ") })}` : message,
      action: undoable ? { label: this._t("avail_undo"), onAction: () => void this._restore(off) } : undefined,
    });
  }

  private _unanswered(id: string, name: string): void {
    if (!this._pending.has(id)) return;
    this._release([id]);
    showSnackbar({ message: this._t("active_no_answer", { name }), tone: "error" });
  }

  private async _restore(off: { item: ActiveItem; call: OffCall }[]): Promise<void> {
    const hass = this.hass;
    if (!hass) return;
    this._release(off.map((x) => x.item.id));
    const failed: string[] = [];
    let why: unknown;
    await Promise.all(
      off.map(async ({ item, call }) => {
        try {
          for (const c of restoreCalls(item.state, call)) await runCall(hass, c);
        } catch (e) {
          why = e;
          failed.push(this._name(item));
        }
      }),
    );
    if (failed.length) showSnackbar({ title: this._t("active_undo_failed", { names: failed.join(", ") }), message: errorReason(why, this._language), tone: "error" });
  }

  private _ask(title: string, message: string | undefined, run: () => void): void {
    openConfirmDialog(
      this,
      { title, message, confirmLabel: this._t("active_ask_confirm"), cancelLabel: this._t("plant_cancel"), icon: "mdi:power" },
      run,
    );
  }

  private _offOne(id: string): void {
    // As it stands at the tap, not at the last render.
    const item = this._items().find((i) => i.id === id);
    if (!item) return;
    const name = this._name(item);
    const watts = item.watts === undefined || item.config.in_use_entity ? undefined : this._watts(item.watts);
    if (item.usage === "used" && this._blocks(item)) {
      showSnackbar({ message: this._t("active_blocked", { name }) });
      return;
    }
    const run = (): void => void this._switchOff([item]);
    const why =
      item.usage === "used"
        ? watts
          ? this._t("active_ask_used_w", { name, w: watts })
          : this._t("active_ask_used", { name })
        : item.usage === "unknown"
          ? this._t("active_ask_unknown", { name })
          : item.protected
            ? this._t("active_ask_protected", { name })
            : undefined;
    if (why) this._ask(this._t("active_ask_title", { name }), why, run);
    else run();
  }

  private _offMany(ids: string[]): void {
    const wanted = new Set(ids);
    const items = this._items().filter((i) => wanted.has(i.id));
    const off = items.filter((i) => switchable(i) && offCall(i.state, this._config?.media_off));
    const kept = items.filter((i) => !off.includes(i)).map((i) => this._name(i));
    if (!off.length) {
      if (kept.length) showSnackbar({ message: this._t("active_kept", { names: kept.join(", ") }) });
      return;
    }
    const run = (): void => void this._switchOff(off, kept);
    if (this._config?.confirm_all)
      this._ask(
        this._t("active_ask_all", { n: String(off.length) }),
        kept.length ? this._t("active_kept", { names: kept.join(", ") }) : undefined,
        run,
      );
    else run();
  }

  private _blocks(i: ActiveItem): boolean {
    return (i.config.in_use_action ?? this._config?.in_use_action) === "block";
  }

  // ---- Words ----

  private _name(i: ActiveCandidate): string {
    return i.config.name || (this.hass?.states[i.id]?.attributes.friendly_name as string | undefined) || i.id;
  }

  private _watts(w: number): string {
    return `${formatNumber(this._language, w, { maximumFractionDigits: w < 10 ? 1 : 0 })} W`;
  }

  private _room(i: ActiveCandidate): string {
    return (i.areaId && this.hass && areaInfo(this.hass, i.areaId)?.name) || "";
  }

  /** Whole hours up to two days: a tile has no room for the minutes. */
  private _held(since: number): string {
    const hours = Math.floor((this._now - since) / 3_600_000);
    return hours >= 1 && hours < 48 ? this._t("active_hours", { h: String(hours) }) : formatHeldFor(since, this._now, this._language);
  }

  /** What the device is doing, in a word or two. */
  private _value(i: ActiveItem): string {
    const a = i.state.attributes as Record<string, unknown>;
    // The meter of another device says that it is used, not what it draws.
    const watts = i.watts === undefined ? undefined : this._watts(i.watts);
    // The watts first: in two columns there is no room for both.
    if (i.usage === "used") return watts && !i.config.in_use_entity ? `${watts} · ${this._t("active_in_use")}` : this._t("active_in_use");
    if (i.long) return this._t("active_since", { d: this._held(i.since) });
    switch (i.kind) {
      case "light":
        if (typeof a.brightness === "number") return `${Math.max(1, Math.round(a.brightness / 2.55))} %`;
        break;
      case "media_player": {
        const text = (a.media_title ?? a.app_name ?? a.source) as string | undefined;
        if (text) return text;
        break;
      }
      case "climate":
        if (typeof a.temperature === "number")
          return `${formatNumber(this._language, a.temperature, { maximumFractionDigits: 1 })} ${this.hass!.config.unit_system.temperature}`;
        break;
      case "fan":
        if (typeof a.percentage === "number") return `${a.percentage} %`;
        break;
    }
    return watts ?? this._t("active_on");
  }

  // ---- Render ----

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const items = this._shown;
    const long = items.filter((i) => i.long && !this._isGone(i.id)).length;
    const set = !!cfg.entities?.length || asList(cfg.label).length > 0;
    if (!items.length && cfg.when_empty !== "row" && !this._editing()) return nothing;

    const live = items.filter((i) => !this._isGone(i.id));
    const color = live.length ? (long ? ACTIVE_LONG_COLOR : (cfg.color ?? ACTIVE_COLORS.light)) : PALETTE.ok;
    const accent = resolveThemeColor(color);
    const well = tintOn(this, accent, undefined, live.length ? TINT.strong : TINT.low);
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const vars = buildCssVars({
      "m3p-icon-bg": well,
      "m3p-icon-color": foregroundOn(accent, well, 3, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "m3a-quiet": tintBackground("var(--primary-text-color)", undefined, 8),
      "m3a-line": tintBackground("var(--primary-text-color)", undefined, 18),
      "m3a-edge": tintBackground("var(--primary-text-color)", undefined, 10),
      "m3a-chip-on": accent,
      "m3a-chip-ink": inkOn(accent, this),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_ACTIVE_RADIUS, cfg.corners);
    const kinds = KINDS.filter((k) => items.some((i) => i.kind === k));
    const filtered = this._filter ? items.filter((i) => i.kind === this._filter) : items;
    const max = Math.max(1, cfg.max_items ?? DEFAULT_ACTIVE_MAX_ITEMS);
    const more = filtered.length - max;
    const visible = this._expanded || more <= 0 ? filtered : filtered.slice(0, max);

    return html`
      <ha-card style=${`${vars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${this._animate ? "" : "no-animations"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${cfg.show_header === false && items.length ? nothing : this._renderHeader(items, live, filtered.filter((i) => live.includes(i)), long, set)}
          ${kinds.length > 1 && cfg.show_filters !== false ? this._renderFilters(live, kinds) : nothing}
          ${!visible.length
            ? nothing
            : cfg.view === "rooms"
              ? this._renderRooms(visible, filtered)
              : this._renderGrid(visible, cfg.columns ?? 2)}
          ${more > 0
            ? html`<button class="more ${this._expanded ? "open" : ""}" aria-expanded=${this._expanded ? "true" : "false"} @click=${() => (this._expanded = !this._expanded)}>
                <span>${this._expanded ? this._t("plant_show_less") : this._t("active_show_more", { n: String(more) })}</span>
                <ha-icon icon="mdi:chevron-down"></ha-icon>
              </button>`
            : nothing}
        </div>
      </ha-card>
    `;
  }

  private _renderHeader(items: ActiveItem[], live: ActiveItem[], filtered: ActiveItem[], long: number, set: boolean) {
    const cfg = this._config!;
    const title = cfg.name || this._t("active_title");
    if (!items.length) {
      const row = cfg.when_empty === "row";
      return renderCardHeader({
        icon: !set ? "mdi:playlist-plus" : row ? "mdi:check" : "mdi:eye-off-outline",
        name: row && set ? this._t("active_none") : title,
        subtitle: this._t(!set ? "active_setup" : row ? "active_none_sub" : "active_hidden"),
      });
    }
    const watts = totalWatts(live);
    const parts = [
      live.length ? localizeCount("active_devices", live.length, this._language) : this._t("active_none_sub"),
      ...(watts === undefined ? [] : [this._t("active_power", { w: formatNumber(this._language, watts, { maximumFractionDigits: 0 }) })]),
      ...(long ? [this._t("active_long", { n: String(long) })] : []),
    ];
    const label = this._filter ? this._t("active_kind_off", { kind: this._t(KIND_KEYS[this._filter]) }) : this._t("active_all_off");
    return renderCardHeader({
      icon: cfg.icon ?? (items.every((i) => i.kind === "light") ? "mdi:lightbulb-on-outline" : DEFAULT_ACTIVE_ICON),
      name: title,
      subtitle: parts.join(" · "),
      right:
        cfg.show_all_off === false || !filtered.some(switchable)
          ? undefined
          : html`<button class="all-off" aria-label=${label} title=${label} @click=${() => this._offMany(filtered.map((i) => i.id))}>
              <ha-icon icon="mdi:power"></ha-icon><span>${label}</span>
            </button>`,
    });
  }

  private _renderFilters(items: ActiveItem[], kinds: ActiveKind[]) {
    const chip = (kind: ActiveKind | undefined): TemplateResult => {
      const on = this._filter === kind;
      const n = kind ? items.filter((i) => i.kind === kind).length : items.length;
      return html`<button
        class="filter ${on ? "on" : ""}"
        aria-pressed=${on ? "true" : "false"}
        @click=${() => (this._filter = kind)}
      >
        ${kind ? html`<ha-icon icon=${KIND_ICONS[kind]} style=${on ? nothing : `color: ${foregroundColor(this, resolveThemeColor(ACTIVE_COLORS[kind]), 3)};`}></ha-icon>` : nothing}
        <span>${this._t(kind ? KIND_KEYS[kind] : "active_all")}</span><span class="n">${n}</span>
      </button>`;
    };
    // `swiper` keeps the dashboard's swipe navigation off a row that scrolls.
    return html`<div class="filters swiper">${[undefined, ...kinds].map(chip)}</div>`;
  }

  private _renderGrid(items: ActiveItem[], columns: number, inRoom = false) {
    const n = Math.max(1, Math.min(3, Math.round(columns)));
    return html`<div class="grid c${n}">${repeat(items, (i) => i.id, (i) => this._renderTile(i, inRoom))}</div>`;
  }

  private _renderRooms(visible: ActiveItem[], all: ActiveItem[]) {
    const nameOf = (id: string): string => (this.hass && areaInfo(this.hass, id)?.name) || id;
    const full = new Map(byRoom(all, nameOf, this._language).map((r) => [r.areaId, r.items]));
    return repeat(byRoom(visible, nameOf, this._language), (room) => room.areaId, (room) => {
      const items = (full.get(room.areaId) ?? room.items).filter((i) => !this._isGone(i.id));
      return html`<section>
        <div class="room">
          <h3>${room.areaId ? nameOf(room.areaId) : this._t("active_no_room")}</h3>
          ${items.filter(switchable).length > 1
            ? html`<button class="room-off" @click=${() => this._offMany(items.map((i) => i.id))}>${this._t("active_room_off")}</button>`
            : nothing}
        </div>
        ${this._renderGrid(room.items, this._config?.columns ?? 1, true)}
      </section>`;
    });
  }

  private _gesture(id: string): TapHoldGesture {
    let g = this._gestures.get(id);
    if (!g) this._gestures.set(id, (g = new TapHoldGesture()));
    return g;
  }

  private _endDrag(): void {
    if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
    this._dragSettle = undefined;
    this._press = undefined;
    this._drag = undefined;
  }

  /**
   * A dimmable lamp's tile is its own slider, as on the lights overview card: a
   * sideways drag dims, an up or down one stays the page's scroll, and tap and
   * hold are untouched. It stops at 1 %: at 0 the tile would leave the card
   * under the finger.
   */
  private _dimListeners(id: string, level: number, base: TapHoldListeners): TapHoldListeners {
    const pctAt = (e: PointerEvent, p: { left: number; width: number }): number =>
      Math.min(100, Math.max(1, Math.round(((e.clientX - p.left) / (p.width || 1)) * 100)));
    const settle = (): void => {
      this._press = undefined;
      if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
      this._dragSettle = window.setTimeout(() => this._endDrag(), LIGHT_DRAG_SETTLE_MS * 4);
    };
    return {
      ...base,
      "@pointerdown": (e) => {
        const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
        this._press = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, left: box.left, width: box.width, dragging: false };
        base["@pointerdown"](e);
      },
      "@pointermove": (e) => {
        const p = this._press;
        if (!p || p.id !== id || p.pointer !== e.pointerId) return base["@pointermove"](e);
        if (!p.dragging) {
          const dx = Math.abs(e.clientX - p.x);
          const dy = Math.abs(e.clientY - p.y);
          if (Math.max(dx, dy) < INTENT_SLOP_PX) return base["@pointermove"](e);
          if (dy >= dx) {
            this._press = undefined;
            return base["@pointermove"](e);
          }
          p.dragging = true;
          if (this._dragSettle !== undefined) window.clearTimeout(this._dragSettle);
          this._dragSettle = undefined;
          this._gesture(id).cancel();
          capturePointer(e.currentTarget as Element, e);
        }
        const pct = pctAt(e, p);
        this._drag = { id, pct };
        this._dim.call({ id, pct });
      },
      "@pointerup": (e) => {
        const p = this._press;
        if (!p?.dragging || p.pointer !== e.pointerId) {
          this._press = undefined;
          return base["@pointerup"](e);
        }
        const pct = pctAt(e, p);
        this._drag = { id, pct };
        this._dim.flush({ id, pct });
        settle();
      },
      "@pointercancel": (e) => {
        const dragging = this._press?.dragging;
        this._press = undefined;
        if (!dragging) return base["@pointercancel"](e);
        if (this._drag) this._dim.flush(this._drag);
        settle();
      },
      "@keydown": (e) => {
        const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
        if (!dir) return base["@keydown"](e);
        e.preventDefault();
        const from = this._drag?.id === id ? this._drag.pct : level;
        const pct = Math.min(100, Math.max(1, from + dir * (e.shiftKey ? 1 : 10)));
        this._drag = { id, pct };
        this._dim.call({ id, pct });
        settle();
      },
    };
  }

  private _renderTile(i: ActiveItem, inRoom: boolean) {
    const cfg = this._config!;
    const gone = this._isGone(i.id);
    const name = this._name(i);
    const drag = !gone && this._drag?.id === i.id ? this._drag : undefined;
    const value = gone ? this._t("active_now_off") : drag ? `${drag.pct} %` : this._value(i);
    const room = this._room(i);
    const color = resolveThemeColor(i.config.color ?? cfg.color ?? ACTIVE_COLORS[i.kind]);
    const brightness = i.kind === "light" && !gone ? (i.state.attributes.brightness as number | undefined) : undefined;
    const tap = i.config.tap_action ?? cfg.tap_action;
    const hold = i.config.hold_action ?? cfg.hold_action;
    const call = offCall(i.state, cfg.media_off);
    const tapHold = this._gesture(i.id).listeners({
      onTap: () => {
        if (this._isGone(i.id)) {
          if (call) void this._restore([{ item: i, call }]);
        } else if (tap || !call) handleAction(this, this.hass, tap, i.id);
        else this._offOne(i.id);
      },
      onHold: isActionable(hold) ? () => handleAction(this, this.hass, hold, i.id) : undefined,
    });
    const dims = cfg.brightness_slider !== false && typeof brightness === "number";
    const level = drag?.pct ?? (typeof brightness === "number" ? Math.max(1, Math.round(brightness / 2.55)) : undefined);
    const on = dims ? this._dimListeners(i.id, level!, tapHold) : tapHold;
    const shield = dims ? stopSwipe : nothing;
    const locked = i.protected || (i.usage === "used" && this._blocks(i));
    const details = [value, room].filter(Boolean).join(", ");
    const words = { name, details };
    const label = gone ? this._t("active_on_label", words) : tap || !call ? `${name}, ${details}` : this._t("active_off_label", words);
    const surface = tintOn(this, color, undefined, brightness === undefined ? TINT.subtle : FILL_TINT);
    return html`
      <div
        class="tile m3-no-state ${gone ? "gone" : "on"} ${i.long && !gone ? "long" : ""} ${dims ? `dims ${SWIPE_PLUGIN_SKIP}` : ""}"
        style=${`--m3a: ${color}; --m3a-ink: ${inkOn(color, this)};${i.long ? ` --m3a-long: ${foregroundOn(ACTIVE_LONG_COLOR, surface, 4.5, this)};` : ""}`}
        data-id=${i.id}
        role="button"
        tabindex="0"
        aria-label=${label}
        @pointerdown=${on["@pointerdown"]}
        @pointermove=${on["@pointermove"]}
        @pointerup=${on["@pointerup"]}
        @pointercancel=${on["@pointercancel"]}
        @contextmenu=${on["@contextmenu"]}
        @keydown=${on["@keydown"]}
        @touchstart=${shield}
        @touchmove=${shield}
        @touchend=${shield}
        @mousedown=${shield}
        @mousemove=${shield}
        @mouseup=${shield}
      >
        ${i.kind === "light" ? html`<div class="fill ${drag && this._press?.dragging ? "dragging" : ""}" style=${`width: ${level === undefined ? 0 : Math.max(4, level)}%;`}></div>` : nothing}
        <div class="well" m3-icon>
          <ha-state-icon .hass=${this.hass} .stateObj=${this.hass!.states[i.id] ?? i.state} .icon=${i.config.icon}></ha-state-icon>
        </div>
        <div class="text">
          <div class="name">${name}</div>
          <div class="meta">
            ${gone ? nothing : i.long ? html`<ha-icon icon="mdi:clock-outline"></ha-icon>` : locked ? html`<ha-icon icon="mdi:lock-outline"></ha-icon>` : nothing}
            <span class="value">${value}</span>${room && !inRoom ? html`<span class="where">&nbsp;· ${room}</span>` : nothing}
          </div>
        </div>
      </div>
    `;
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    confirmDialogStyles,
    css`
      :host {
        display: block;
      }

      :host([hidden]) {
        display: none;
      }

      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
      }

      .card-inner {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        padding: var(--m3-group-padding, 12px);
        container-type: inline-size;
        position: relative;
      }

      .m3-header {
        cursor: default;
      }

      button {
        font-family: inherit;
        border: none;
        cursor: pointer;
        color: inherit;
        -webkit-tap-highlight-color: transparent;
      }

      button:focus-visible,
      .tile:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      ha-icon,
      ha-state-icon {
        display: flex;
        flex: none;
        width: var(--mdc-icon-size);
        height: var(--mdc-icon-size);
      }

      .all-off,
      .room-off {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: ${HEIGHT.chipAction}px;
        padding: 0 14px;
        border-radius: ${HEIGHT.chipAction / 2}px;
        background: var(--m3a-quiet);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 18px;
        transition: border-radius 0.2s ease;
      }

      .room-off {
        height: 30px;
        padding: 0 12px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      }

      .all-off:active,
      .room-off:active {
        border-radius: 12px;
      }

      .filters {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
      }

      .filters::-webkit-scrollbar {
        display: none;
      }

      .filter {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: ${HEIGHT.chipAction}px;
        padding: 0 12px;
        border-radius: 12px;
        background: none;
        box-shadow: inset 0 0 0 1px var(--m3a-line);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 16px;
        transition: border-radius 0.4s cubic-bezier(0.2, 0, 0, 1), background-color 0.3s ease, color 0.3s ease, box-shadow 0.3s ease;
      }

      .filter ha-icon {
        transition: color 0.3s ease;
      }

      .filter .n {
        opacity: 0.65;
      }

      .filter.on {
        border-radius: ${HEIGHT.chipAction / 2}px;
        background: var(--m3a-chip-on);
        color: var(--m3a-chip-ink);
        box-shadow: inset 0 0 0 1px transparent;
      }

      .grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }

      .grid.c2 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .grid.c3 {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }

      section {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .room {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 30px;
        padding: 0 4px;
      }

      h3 {
        margin: 0;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      /* As the button card draws a device that is on: squared off, its icon in a
         filled square. Off, it is a pill with a round, quiet icon. */
      .tile {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        height: ${ACTIVE_TILE_HEIGHT}px;
        box-sizing: border-box;
        padding: 0 8px 0 ${(ACTIVE_TILE_HEIGHT - ACTIVE_ICON_SIZE) / 2}px;
        border-radius: ${ACTIVE_TILE_HEIGHT / 2}px;
        overflow: hidden;
        background: ${glassBackground};
        box-shadow: inset 0 0 0 1px var(--m3a-edge);
        cursor: pointer;
        touch-action: manipulation;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        -webkit-tap-highlight-color: transparent;
        transition: border-radius 0.35s cubic-bezier(0.2, 0, 0, 1), background-color 0.25s ease, transform 0.2s ease;
      }

      .tile.dims {
        touch-action: ${unsafeCSS(SLIDER_TOUCH_ACTION)};
      }

      .tile.on {
        border-radius: ${BUTTON_SHAPE_ON_RADIUS}px;
        background: color-mix(in srgb, var(--m3a) ${TINT.subtle}%, ${glassBackground});
      }

      .tile:active {
        transform: scale(0.98);
      }

      .fill {
        position: absolute;
        inset: 0 auto 0 0;
        background: color-mix(in srgb, var(--m3a) ${FILL_TINT}%, transparent);
        transition: width 0.3s ease;
      }

      .fill.dragging {
        transition: none;
      }

      .well {
        position: relative;
        flex: none;
        width: ${ACTIVE_ICON_SIZE}px;
        height: ${ACTIVE_ICON_SIZE}px;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: var(--m3a-quiet);
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        --mdc-icon-size: 22px;
        transition: border-radius 0.35s cubic-bezier(0.2, 0, 0, 1), background-color 0.25s ease, color 0.25s ease;
      }

      .on .well {
        border-radius: 12px;
        background: var(--m3a);
        color: var(--m3a-ink);
      }

      .text {
        position: relative;
        min-width: 0;
        flex: 1;
      }

      .name {
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        line-height: 1.25;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* The room wraps out of sight where only a letter or two of it would fit. */
      .meta {
        display: flex;
        flex-wrap: wrap;
        height: 1.3em;
        overflow: hidden;
        align-items: center;
        min-width: 0;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: 1.3;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        --mdc-icon-size: 13px;
      }

      .meta ha-icon {
        margin-right: 4px;
      }

      .meta span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* The reading keeps its room; the room's name gives way first. */
      .value {
        flex: 0 1 auto;
      }

      .where {
        flex: 1 1 52px;
        min-width: 0;
      }

      .long .value,
      .long .meta ha-icon {
        color: var(--m3a-long);
      }

      .gone .name {
        opacity: 0.7;
      }

      /* Fades while it waits, so that its going does not come out of nowhere. */
      .tile.gone {
        animation: wait ${ACTIVE_LINGER_MS}ms cubic-bezier(0.6, 0, 1, 1) forwards;
      }

      @keyframes wait {
        to {
          opacity: 0.5;
        }
      }

      .more {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        height: ${HEIGHT.toggle}px;
        border-radius: ${HEIGHT.toggle / 2}px;
        background: var(--m3a-quiet);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 18px;
      }

      .more ha-icon {
        transition: transform 0.25s ease;
      }

      .more.open ha-icon {
        transform: rotate(180deg);
      }

      .no-animations *,
      .no-animations {
        transition: none !important;
        animation: none !important;
      }

      @media (prefers-reduced-motion: reduce) {
        * {
          transition: none !important;
          animation: none !important;
        }
      }

      @container (max-width: 480px) {
        .grid.c3 {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @container (max-width: 300px) {
        .grid.c2,
        .grid.c3 {
          grid-template-columns: minmax(0, 1fr);
        }
        .all-off span {
          display: none;
        }
        .all-off {
          padding: 0 9px;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-active-card": M3ActiveCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-active-card",
  name: "M3 Active Card",
  description: "The lamps, sockets and players that are on right now, one tap switches it off — and no card while nothing is on.",
  preview: true,
});
