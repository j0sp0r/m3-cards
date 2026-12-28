import { LitElement, html, svg, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3SceneCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_SCENE_ICON,
  DEFAULT_SCENE_RADIUS,
  SCENE_ANSWER_MS,
  SCENE_CHECK_MS,
  SCENE_FILL_CONTRAST,
  SCENE_MAX,
  SCENE_RUN_MS,
  SCENE_SHAPE_LARGE,
  SCENE_SHAPE_MAX,
  SCENE_SHAPE_STAGE,
  SCENE_SHAPE_STRIP,
  SCENE_SHAPE_TILE,
  SCENE_SHAPE_TILE_SLIM,
  SCENE_SLIM,
  SCENE_TAB_HEIGHT,
  SCENE_TURN_MS,
  SCENE_UNDO_MS,
  SCENE_WIDE,
  resolveCornerRadius,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { shouldAnimate } from "./shared/animation";
import { moveBlocks, snapBlocks, type BlockShots } from "./shared/block-motion";
import { CardFold } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { homePath } from "./shared/collapse-state";
import { buildCssVars, fillColor, foregroundColor, foregroundOn, inkOn, resolveCommonColors, resolveThemeColor, tintInk, tintOn } from "./shared/color-config";
import { CompactCard, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { openConfirmDialog } from "./shared/confirm-dialog";
import { openEntityDetail } from "./shared/entity-detail";
import { errorNotice, errorReason, isConnectionLost } from "./shared/error-text";
import { foldArrowStyles } from "./shared/fold-arrow";
import { formatClock, formatWhen } from "./shared/formatting";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { loadEditor } from "./shared/load-editor";
import { spring, springTransition } from "./shared/motion";
import { sceneLayers, sceneRim, sceneShape, sceneStep } from "./shared/scene-shape";
import {
  goneEverywhere,
  lampColor,
  lampsBefore,
  lampsGone,
  lastScene,
  sceneDead,
  sceneRooms,
  sceneTone,
  startCall,
  undoCall,
  type LastScene,
  type SceneCall,
  type SceneItem,
  type SceneRoom,
} from "./shared/scenes";
import { discoveryChangeMatters } from "./shared/should-update";
import { showSnackbar } from "./shared/snackbar";
import { TapHold } from "./shared/tap-hold";
import { TemplatedCard } from "./shared/templated-card";
import { PALETTE, TINT } from "./shared/tokens";
import { VisibleTicker } from "./shared/visible-ticker";

console.info(
  `%c M3-SCENE-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #f0a24a; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #f0a24a; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
/** Names in a message before it is only a number. */
const MAX_NAMES = 2;
const MAX_LAMPS = 7;

interface Paint {
  layers: string[];
  main: string;
  ink: string;
}

/**
 * The scenes of every room, each as a shape in the colours of its lamps. It
 * says which one was started last and whether a lamp has changed since, not
 * that one is active: Home Assistant does not know that.
 */
@customElement("m3-scene-card")
export class M3SceneCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3SceneCardConfig;
  @state() private _room?: string;
  @state() private _all = false;
  /** The scene that was sent and not answered yet. */
  @state() private _busy?: string;
  @state() private _done?: string;
  @state() private _w = 0;

  private readonly _compact = new CompactCard(this, () => this._config);
  private readonly _fold = new CardFold(this, "m3-scene-folded", () => false);
  private readonly _clock = new VisibleTicker(this, () => this.requestUpdate());
  private readonly _holds = new Map<string, TapHold>();
  /** The start times this browser saw fail. */
  private readonly _failed = new Map<string, number>();
  private _rooms: SceneRoom[] = [];
  private _roomsOf: unknown[] = [];
  private _paints = new Map<string, Paint>();
  private _shots?: BlockShots;
  private _shape = "";
  private _way = 0;
  private _resize?: ResizeObserver;
  private _doneTimer?: number;

  public static getStubConfig(): M3SceneCardConfig {
    return { type: "custom:m3-scene-card", glass_background: true };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-scene-card-editor"));
    return document.createElement("m3-scene-card-editor") as unknown as LovelaceCardEditor;
  }

  public setConfig(config: M3SceneCardConfig): void {
    if (config.scenes !== undefined && !Array.isArray(config.scenes)) throw new Error(localize("config_scene_list", this._language));
    this._config = { glass_background: true, animation: "auto", ...config };
    this._roomsOf = [];
    this._fold.configure(config, config.name ?? "");
    try {
      this._room = localStorage.getItem(this._roomKey) ?? undefined;
    } catch {
      // Site data is blocked: the first room it is.
    }
  }

  public getCardSize(): number {
    return this._compact.masonrySize(this._fold.folded ? 1 : 6);
  }

  public getGridOptions(): LovelaceGridOptions {
    const options = this._compact.gridOptions({ columns: "full", rows: "auto", min_rows: 1 });
    return this._config?.size === "pill" ? { ...options, columns: 6 } : options;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const c = this._config;
    if (!c || !this.hass) return true;
    const before = changed.get("hass") as HomeAssistant | undefined;
    if (before && (before.entities !== this.hass.entities || before.areas !== this.hass.areas || before.floors !== this.hass.floors)) return true;
    return discoveryChangeMatters(changed, this.hass, [...this._rooms.flatMap((r) => r.scenes.flatMap((s) => [s.entity, ...s.lamps])), c.collapse_state_entity]);
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize = new ResizeObserver(() => this._measure());
    this._resize.observe(this);
    this._clock.setCadence("minute");
    this._clock.connect();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._clock.disconnect();
    this._holds.forEach((h) => h.destroy());
    window.clearTimeout(this._doneTimer);
    this._done = undefined;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hass || !this._config) return;
    this._read();
    const shape = [this._folding, this._layout, this._all, this._current?.key].join("|");
    this._shots = undefined;
    // Folding has its own movement.
    if (this._shape && this._shape !== shape && this._shape.split("|")[0] === this._folding) this._shots = snapBlocks(this, this._animate);
    this._shape = shape;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._measure();
    if (this._shots) moveBlocks(this, this._shots);
    this._shots = undefined;
    if (this._way && this._animate) this._slide(this._way);
    this._way = 0;
    this._spin();
  }

  private _measure(): void {
    const inner = this.renderRoot.querySelector<HTMLElement>(".card-inner:not(.compact)");
    if (!inner) return;
    const pad = getComputedStyle(inner);
    const w = Math.round(inner.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight));
    if (w > 0 && w !== this._w) this._w = w;
  }

  // ---- What Home Assistant knows ----------------------------------------------

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }

  private get _animate(): boolean {
    return shouldAnimate(this._config?.animation);
  }

  private get _folding(): string {
    return `${this._fold.folded}${this._compact.size ?? ""}`;
  }

  private get _layout(): "shapes" | "tiles" | "stage" {
    const l = this._config?.layout;
    return l === "tiles" || l === "stage" ? l : "shapes";
  }

  private get _slim(): boolean {
    return this._w > 0 && this._w < SCENE_SLIM;
  }

  private get _roomKey(): string {
    return `m3-scene-room:${homePath(this)}:${this._config?.name ?? ""}`;
  }

  private _read(): void {
    const hass = this.hass!;
    // A scene's own entry changes when it is edited or reloaded; its time does not matter here.
    const of = [hass.entities, hass.devices, hass.areas, hass.floors, this._config, this._language, Object.keys(hass.states).length, ...this._rooms.flatMap((r) => r.scenes.map((s) => JSON.stringify(hass.states[s.entity]?.attributes)))];
    if (of.length === this._roomsOf.length && of.every((x, i) => x === this._roomsOf[i])) return;
    this._rooms = sceneRooms(hass, this._config!, this._t("scene_home"));
    this._roomsOf = [...of.slice(0, 7), ...this._rooms.flatMap((r) => r.scenes.map((s) => JSON.stringify(hass.states[s.entity]?.attributes)))];
  }

  private get _current(): SceneRoom | undefined {
    return this._rooms.find((r) => r.key === this._room) ?? this._rooms[0];
  }

  private _last(): LastScene | undefined {
    const room = this._current;
    return room && lastScene(this.hass!, room, this._failed);
  }

  private _name(id: string): string {
    return (this.hass!.states[id]?.attributes?.friendly_name as string | undefined) ?? id;
  }

  private _runs(s: SceneItem): boolean {
    return s.script && this.hass!.states[s.entity]?.state === "on";
  }

  // ---- Words ----------------------------------------------------------------

  /** The time alone for today. */
  private _when(ms: number): string {
    const now = Date.now();
    return new Date(ms).toDateString() === new Date(now).toDateString() ? (formatClock(new Date(ms).toISOString(), this._language) ?? "") : formatWhen(ms, now, this._language);
  }

  private _missing(n: number): string {
    return n === 1 ? this._t("scene_lamp_missing") : this._t("scene_lamps_missing", { n: String(n) });
  }

  private _line(last: LastScene | undefined): string {
    const room = this._current;
    if (!room) return this._t("scene_none");
    const busy = room.scenes.find((s) => s.entity === this._busy);
    if (busy) return this._t("scene_starting", { name: busy.name });
    const lamps = this._lampsOf(room);
    const gone = goneEverywhere(this.hass!, room).length;
    if (lamps.length && lamps.every((id) => !this.hass!.states[id] || this.hass!.states[id].state === "unavailable")) return this._t("scene_none_reachable");
    const missing = gone ? this._missing(gone) : "";
    if (!last) return missing || this._t("scene_never");
    if (this._layout === "stage" && !this._fold.folded && !this._compact.size && lamps.length) return [this._count(lamps), missing].filter(Boolean).join(" · ");
    return [`${last.scene.name}, ${this._when(last.at)}`, last.same === false ? this._t("scene_changed") : missing].filter(Boolean).join(" · ");
  }

  private _lampsOf(room: SceneRoom): string[] {
    return [...new Set(room.scenes.flatMap((s) => s.lamps))];
  }

  private _count(lamps: string[]): string {
    const on = lamps.filter((id) => this.hass!.states[id]?.state === "on").length;
    return on ? this._t("scene_lamps_on", { n: String(on), total: String(lamps.length) }) : this._t("scene_lamps_off");
  }

  private _label(s: SceneItem, last: LastScene | undefined): string {
    const gone = lampsGone(this.hass!, s).length;
    return [
      s.name,
      last?.scene.entity === s.entity ? this._t("scene_last_started", { t: this._when(last.at) }) : "",
      this._runs(s) ? this._t("scene_running") : "",
      gone ? this._missing(gone) : "",
    ]
      .filter(Boolean)
      .join(", ");
  }

  // ---- Start, and put the light back -------------------------------------------------

  private _go(room: SceneRoom, i: number, target: HTMLElement): void {
    const from = this._rooms.findIndex((r) => r.key === this._current?.key);
    if (from === i) return;
    this._way = Math.sign(i - from);
    this._room = room.key;
    this._all = false;
    try {
      localStorage.setItem(this._roomKey, room.key);
    } catch {
      // Then it is not remembered.
    }
    target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: this._animate ? "smooth" : "auto" });
  }

  private _call(c: SceneCall): Promise<unknown> {
    return Promise.resolve(this.hass!.callService(c.domain, c.service, c.data, c.target, false));
  }

  private _tap(s: SceneItem): void {
    if (this._config?.read_only || this._busy || sceneDead(this.hass!, s)) return;
    if (this._runs(s)) {
      showSnackbar({
        message: this._t("scene_still_running", { name: s.name }),
        action: {
          label: this._t("media_stop"),
          onAction: () => {
            this._call({ domain: "script", service: "turn_off", data: {}, target: { entity_id: s.entity } }).catch((e) =>
              showSnackbar({ ...errorNotice(this._t("scene_not_stopped", { name: s.name }), e, this._language), tone: "error" }),
            );
          },
        },
      });
      return;
    }
    if (!this._config?.confirm_scenes?.includes(s.entity)) return void this._start(s);
    openConfirmDialog(
      this,
      { title: this._t("scene_ask", { name: s.name }), confirmLabel: this._t("scene_start"), cancelLabel: this._t("action_confirm_cancel"), icon: s.icon, destructive: false },
      () => void this._start(s),
    );
  }

  private async _start(s: SceneItem): Promise<void> {
    if (this._busy || !this.hass) return;
    const before = this._config?.undo === false || s.script ? undefined : lampsBefore(this.hass, s);
    const undo = before && undoCall(s, before);
    const action = undo ? { label: this._t("aq_undo"), onAction: () => void this._undo(s, undo) } : undefined;
    this._busy = s.entity;
    let timer: number | undefined;
    const late = new Promise<never>((_, no) => (timer = window.setTimeout(() => no({ code: "timeout" }), SCENE_ANSWER_MS)));
    try {
      await Promise.race([this._call(startCall(s)), late]);
    } catch (e) {
      this._busy = undefined;
      this._gaveUp(s);
      const code = (e as { code?: unknown } | undefined)?.code;
      const refused = code === "unauthorized" || s.script;
      if (isConnectionLost(e)) return showSnackbar({ ...errorNotice(this._t("scene_not_started", { name: s.name }), e, this._language), tone: "error" });
      return showSnackbar({
        title: this._t(refused || code === "timeout" ? "scene_not_started" : "scene_partly", { name: s.name }),
        message: errorReason(e, this._language),
        icon: refused ? "mdi:lock-outline" : "mdi:lightbulb-alert-outline",
        tone: "error",
        ...(refused ? {} : { action }),
      });
    } finally {
      window.clearTimeout(timer);
    }
    this._busy = undefined;
    this._failed.delete(s.entity);
    if (s.script) return;
    this._done = s.entity;
    window.clearTimeout(this._doneTimer);
    this._doneTimer = window.setTimeout(() => (this._done = undefined), SCENE_CHECK_MS);
    const gone = lampsGone(this.hass, s);
    const list = gone.length > MAX_NAMES ? this._t("scene_n_lamps", { n: String(gone.length) }) : gone.map((id) => this._name(id)).join(", ");
    showSnackbar({ message: gone.length ? this._t("scene_started_without", { name: s.name, list }) : this._t("scene_started", { name: s.name }), durationMs: SCENE_UNDO_MS, action });
  }

  /** Home Assistant sets the time before it switches anything, and keeps it after an undo. */
  private _gaveUp(s: SceneItem): void {
    const at = Date.parse(this.hass!.states[s.entity]?.state ?? "");
    if (Number.isFinite(at)) this._failed.set(s.entity, at);
    this.requestUpdate();
  }

  private async _undo(s: SceneItem, call: SceneCall): Promise<void> {
    try {
      await this._call(call);
      this._gaveUp(s);
      showSnackbar({ message: this._t(s.others ? "scene_undone_lamps" : "scene_undone") });
    } catch (e) {
      showSnackbar({ ...errorNotice(this._t("scene_not_undone"), e, this._language), tone: "error" });
    }
  }

  private _hold(s: SceneItem): TapHold {
    let h = this._holds.get(s.entity);
    if (!h) {
      const id = s.entity;
      const now = (): SceneItem | undefined => this._rooms.flatMap((r) => r.scenes).find((x) => x.entity === id);
      h = new TapHold({
        onTap: () => {
          const scene = now();
          if (scene) this._tap(scene);
        },
        onHold: () => openEntityDetail(this, id),
        hasHold: () => true,
      });
      this._holds.set(id, h);
    }
    return h;
  }

  // ---- Movement --------------------------------------------------------------------

  /** The scenes of the next room come from its side. */
  private _slide(way: number): void {
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>("[data-k=main] > *, [data-k=stage] > *")) {
      if (el.closest(".ghost")) continue;
      el.animate({ transform: [`translateX(${32 * way}px)`, "none"] }, spring("default-spatial", this));
      el.animate({ opacity: [0, 1] }, spring("default-effects", this));
    }
  }

  /**
   * The shape turns while Home Assistant works, then springs on to the next
   * place where it looks the same. A script turns slowly as long as it runs.
   */
  private _spin(): void {
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>(".turn")) {
      if (el.closest(".ghost")) continue;
      const wanted = !this._animate ? "" : el.dataset.turn === "busy" ? "busy" : el.dataset.turn === "runs" ? "runs" : "";
      const now = el.getAnimations().find((a) => a.id === "busy" || a.id === "runs");
      if ((now?.id ?? "") === wanted) continue;
      let angle = 0;
      if (now) {
        const length = now.id === "busy" ? SCENE_TURN_MS : SCENE_RUN_MS;
        angle = ((Number(now.currentTime ?? 0) / length) * 360) % 360;
        now.cancel();
      }
      if (wanted) {
        const a = el.animate({ rotate: [`${angle}deg`, `${angle + 360}deg`] }, { duration: wanted === "busy" ? SCENE_TURN_MS : SCENE_RUN_MS, iterations: Infinity });
        a.id = wanted;
      } else if (this._animate) {
        const step = Number(el.dataset.step) || 360;
        el.animate({ rotate: [`${angle}deg`, `${(Math.floor(angle / step) + 1) * step}deg`] }, spring("default-spatial", this));
      }
    }
  }

  // ---- Colours --------------------------------------------------------------------------

  private get _accent(): string {
    return resolveThemeColor(this._config?.accent_color ?? "primary");
  }

  private _fill(color: string): string {
    return fillColor(this, sceneTone(resolveThemeColor(color)), SCENE_FILL_CONTRAST);
  }

  /** Without known colours the accent; nothing is guessed. */
  private _paint(s: SceneItem | undefined): Paint {
    const key = s ? s.entity : "";
    let p = this._paints.get(key);
    if (!p) {
      const colors = s?.look?.colors;
      if (s?.look?.brightness === 0 || !s) {
        const off = tintOn(this, TEXT, undefined, TINT.container);
        p = { layers: [off], main: off, ink: foregroundOn(TEXT, off, 4.5, this) };
      } else if (colors?.length) {
        const layers = colors.map((c) => this._fill(c));
        p = { layers, main: layers[0], ink: inkOn(layers[0], this) };
      } else {
        const tint = tintOn(this, this._accent, undefined, TINT.strong);
        p = { layers: [tint], main: tint, ink: tintInk(this, this._accent, undefined, TINT.strong) };
      }
      this._paints.set(key, p);
    }
    return p;
  }

  /** The colour a tile or the stage takes when its scene was started last. */
  private _toneOf(s: SceneItem): string {
    return s.look?.brightness === 0 ? TEXT : s.look?.colors?.length ? sceneTone(resolveThemeColor(s.look.colors[0])) : this._accent;
  }

  private _colors(marked: SceneItem | undefined, text: string, secondary: string): string {
    const neutral = (percent: number): string => tintOn(this, TEXT, undefined, percent);
    const [subtle, low] = [neutral(TINT.subtle), neutral(TINT.low)];
    const lit = marked && marked.look?.brightness !== 0 ? this._paint(marked) : undefined;
    const warn = fillColor(this, PALETTE.solar);
    return buildCssVars({
      "m3p-text": text,
      "m3p-secondary-text": secondary,
      "m3p-icon-bg": lit?.main ?? low,
      "m3p-icon-color": lit?.ink ?? foregroundOn(secondary, low, 4.5, this),
      "t-low": subtle,
      "t-mid": low,
      quiet: foregroundOn(secondary, low, 4.5, this),
      picked: tintOn(this, this._accent, undefined, TINT.strong),
      "picked-ink": tintInk(this, this._accent, undefined, TINT.strong),
      ring: foregroundColor(this, TEXT),
      warn,
      "warn-ink": inkOn(warn, this),
      "warn-text": foregroundOn(PALETTE.solar, subtle, 4.5, this),
    });
  }

  // ---- Render --------------------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    this._paints = new Map();
    const room = this._current;
    const last = this._last();
    const marked = last?.same ? last.scene : undefined;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_SCENE_RADIUS, cfg.corners);
    const cssVars = this._colors(marked, textColorCss, secondaryTextColorCss);
    const animate = this._animate;
    const many = this._rooms.length > 1;
    const name = cfg.name || (room && !many && room.key !== "home" ? this._t("scene_title_room", { room: room.name }) : this._t("scene_title"));
    const icon = cfg.icon || DEFAULT_SCENE_ICON;
    const surface = cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "";
    const size = this._compact.size;
    if (size) return this._renderCompact(size, { name, icon, cssVars, radius, surface, animate, last, marked });

    const folded = this._fold.folded;
    const quick = folded && room ? this._renderQuick(room, last, this._slim ? 1 : 2) : undefined;
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner lay-${this._layout} ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._slim ? "slim" : ""} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
          lang=${this._language}
        >
          ${renderCardHeader({
            icon,
            name,
            subtitle: this._line(last),
            onClick: this._compact.opened ? () => this._compact.close() : undefined,
            right: this._fold.right(quick, name),
          })}
          ${folded ? nothing : !room ? html`<p class="hint">${this._t("scene_empty")}</p>` : html`${many ? this._renderTabs() : nothing}${this._renderRoom(room, last)}`}
        </div>
      </ha-card>
    `;
  }

  private _renderTabs(): TemplateResult {
    return html`<div class="rooms swiper" role="tablist" aria-label=${this._t("air_rooms")} @keydown=${this._arrow}>
      ${this._rooms.map((r, i) => {
        const on = r.key === this._current?.key;
        return html`<button class="room-tab ${on ? "on" : ""}" role="tab" tabindex=${on ? "0" : "-1"} aria-selected=${String(on)} @click=${(e: Event) => this._go(r, i, e.currentTarget as HTMLElement)}>${r.name}</button>`;
      })}
    </div>`;
  }

  private _arrow = (e: KeyboardEvent): void => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const tabs = [...this.renderRoot.querySelectorAll<HTMLElement>(".room-tab")];
    const next = tabs[(tabs.indexOf(e.target as HTMLElement) + step + tabs.length) % tabs.length];
    next?.focus();
    next?.click();
  };

  private _renderRoom(room: SceneRoom, last: LastScene | undefined): TemplateResult {
    if (this._layout === "stage")
      return html`${this._renderStage(room, last)}
        <div class="strip swiper" data-k="main" role="group" aria-label=${room.name}>${repeat(room.scenes, (s) => s.entity, (s) => this._renderScene(room, s, last, SCENE_SHAPE_STRIP))}</div>`;
    const max = Math.max(1, this._config!.max ?? SCENE_MAX);
    const more = room.scenes.length > max;
    // In tiles an even number fills the rows.
    const shown = !more || this._all ? room.scenes : room.scenes.slice(0, this._layout === "tiles" && max % 2 ? max - 1 || 1 : max);
    return html`${this._layout === "tiles" ? this._renderTiles(room, shown, last) : this._renderShapes(room, shown, last)}
      ${more
        ? html`<button class="show-more" aria-expanded=${String(this._all)} @click=${() => (this._all = !this._all)}>
            ${this._all ? this._t("air_less") : this._t("air_more", { n: String(room.scenes.length - shown.length) })}
          </button>`
        : nothing}`;
  }

  /** The shape with its colours, its outline for "started last", and a check once it is done. */
  private _renderShape(s: SceneItem | undefined, size: number, icon?: string): TemplateResult {
    const p = this._paint(s);
    const kind = s ? sceneShape(s.look) : "off";
    const cuts = sceneLayers(kind, p.layers.length);
    const done = !!s && this._done === s.entity;
    const turn = !s ? "" : this._busy === s.entity ? "busy" : this._runs(s) ? "runs" : "";
    return html`<span class="shp" style=${`--s: ${size}px; --shape-ink: ${p.ink}; --main: ${p.main}`}>
      <span class="turn" data-turn=${turn} data-step=${sceneStep(kind)}>${p.layers.map((c, i) => html`<i style=${`background: ${c}; clip-path: ${cuts[i]}`}></i>`).reverse()}</span>
      <svg class="rim" viewBox="0 0 100 100" aria-hidden="true">${svg`<path d=${sceneRim(kind, p.layers.length)}></path>`}</svg>
      <span class="core"><ha-icon class=${done ? "away" : ""} icon=${icon ?? s?.icon ?? DEFAULT_SCENE_ICON}></ha-icon><ha-icon class=${done ? "" : "away"} icon="mdi:check"></ha-icon></span>
    </span>`;
  }

  private _button(s: SceneItem, last: LastScene | undefined, cls: string, style: string, body: TemplateResult): TemplateResult {
    const dead = sceneDead(this.hass!, s);
    const h = this._hold(s);
    const marked = last?.same === true && last.scene.entity === s.entity;
    return html`<button
      class="${cls} ${marked ? "marked" : ""} ${dead ? "dead" : ""}"
      style=${style || nothing}
      data-scene=${s.entity}
      aria-label=${this._label(s, last)}
      aria-busy=${String(this._busy === s.entity)}
      aria-disabled=${String(dead || !!this._config?.read_only)}
      @pointerdown=${h.down}
      @pointermove=${h.move}
      @pointerup=${h.up}
      @pointercancel=${h.up}
      @pointerleave=${h.up}
      @contextmenu=${(e: Event) => e.preventDefault()}
      @click=${h.click}
    >
      ${body}
    </button>`;
  }

  private _alone(room: SceneRoom, s: SceneItem): number {
    return sceneDead(this.hass!, s) ? 0 : lampsGone(this.hass!, s).length - goneEverywhere(this.hass!, room).filter((id) => s.lamps.includes(id)).length;
  }

  private _renderScene(room: SceneRoom, s: SceneItem, last: LastScene | undefined, size: number, cls = ""): TemplateResult {
    return this._button(
      s,
      last,
      `scene m3-no-state ${cls}`,
      "",
      html`<span class="holds">${this._renderShape(s, size)}${this._alone(room, s) ? html`<span class="miss"><ha-icon icon="mdi:lightbulb-off-outline"></ha-icon></span>` : nothing}</span><span class="scene-name">${s.name}</span>`,
    );
  }

  private _renderQuick(room: SceneRoom, last: LastScene | undefined, n: number): TemplateResult {
    return html`<div class="quick">${room.scenes.slice(0, n).map((s) => this._button(s, last, "quick-scene m3-no-state", "", this._renderShape(s, SCENE_SHAPE_TILE)))}</div>`;
  }

  // ---- A: shapes

  private _renderShapes(room: SceneRoom, list: SceneItem[], last: LastScene | undefined): TemplateResult {
    const n = list.length;
    const w = this._w || 360;
    if (n === 1) return html`<div class="shapes one" data-k="main">${this._renderScene(room, list[0], last, SCENE_SHAPE_MAX, "solo")}</div>`;
    const cols = w >= SCENE_WIDE ? Math.min(6, n) : n === 2 || n === 4 ? 2 : 3;
    const size = cols === 2 ? SCENE_SHAPE_LARGE : Math.min(SCENE_SHAPE_MAX, Math.floor((w - 4 * (cols - 1)) / cols / 4) * 4 - 20);
    return html`<div class="shapes" data-k="main" role="group" aria-label=${room.name} style=${`grid-template-columns: repeat(${cols}, minmax(0, 1fr))`}>
      ${repeat(list, (s) => s.entity, (s) => this._renderScene(room, s, last, size))}
    </div>`;
  }

  // ---- B: tiles

  private _renderTiles(room: SceneRoom, list: SceneItem[], last: LastScene | undefined): TemplateResult {
    const n = list.length;
    const cols = Math.min(this._w >= SCENE_WIDE ? 3 : 2, n);
    const rest = n % cols;
    const rows = Math.ceil(n / cols);
    return html`<div class="scene-tiles" data-k="main" role="group" aria-label=${room.name} style=${`grid-template-columns: repeat(${cols}, minmax(0, 1fr))`}>
      ${repeat(
        list,
        (s) => s.entity,
        (s, i) => {
          const [y, x] = [Math.floor(i / cols), i % cols];
          const end = x === cols - 1 || i === n - 1;
          const c = (out: boolean): string => `${out ? 20 : 8}px`;
          const tint = tintOn(this, this._toneOf(s), undefined, s.look?.brightness === 0 ? TINT.medium : TINT.container);
          const missing = this._alone(room, s);
          return this._button(
            s,
            last,
            "scene-tile",
            `grid-column: span ${i === n - 1 && rest ? cols - rest + 1 : 1}; --r: ${c(!y && !x)} ${c(!y && end)} ${c(y === rows - 1 && end)} ${c(y === rows - 1 && !x)}; --tint: ${tint}; --tint-ink: ${foregroundOn(TEXT, tint, 4.5, this)}`,
            html`${this._renderShape(s, this._slim ? SCENE_SHAPE_TILE_SLIM : SCENE_SHAPE_TILE)}
              <span class="two"><b>${s.name}</b><small class=${missing ? "bad" : ""}>${this._second(s, last, missing)}</small></span>`,
          );
        },
      )}
    </div>`;
  }

  private _second(s: SceneItem, last: LastScene | undefined, missing: number): string {
    const b = s.look?.brightness;
    if (this._busy === s.entity) return this._t("scene_starts");
    if (sceneDead(this.hass!, s)) return this._t("air_unreachable");
    if (this._runs(s)) return this._t("scene_running");
    if (missing) return this._missing(missing);
    if (last && last.same !== false && last.scene.entity === s.entity) return this._when(last.at);
    if (s.script) return this._t("scene_script");
    return b === undefined ? this._t("scene_scene") : b === 0 ? this._t("air_off") : this._t("scene_bright", { n: String(Math.round(b)) });
  }

  // ---- C: the last one large, with the lamps as they are now

  private _renderStage(room: SceneRoom, last: LastScene | undefined): TemplateResult {
    const s = last?.scene;
    const there = last && last.same !== false ? s : undefined;
    const lit = there && there.look?.brightness !== 0;
    const bg = tintOn(this, lit ? this._toneOf(there) : TEXT, undefined, lit ? TINT.container : TINT.subtle);
    const ink = foregroundOn(TEXT, bg, 4.5, this);
    const lamps = this._lampsOf(room);
    const when = !last ? this._t("scene_never_yet") : last.same === false ? this._t("scene_changed_at", { t: this._when(last.at) }) : this._t("scene_started_at", { t: this._when(last.at) });
    return html`<div class="stage" data-k="stage" style=${`background: ${bg}; color: ${ink}; --stage-ink: ${ink}`}>
      ${this._renderShape(there, this._slim ? SCENE_SHAPE_MAX : SCENE_SHAPE_STAGE, s?.icon)}
      <div class="stage-text">
        <div class="when">${when}</div>
        <div class="stage-name">${s?.name ?? this._t("scene_choose")}</div>
        ${lamps.length
          ? html`<div class="lamps" role="img" aria-label=${this._t("scene_lamps_now", { t: this._count(lamps) })}>
              ${lamps.slice(0, MAX_LAMPS).map((id) => {
                const st = this.hass!.states[id];
                const gone = !st || st.state === "unavailable";
                const on = st?.state === "on";
                return html`<span class="lamp ${gone ? "gone" : on ? "on" : ""}" style=${on ? `background: ${this._fill(lampColor(st.attributes))}` : nothing}>${gone ? html`<ha-icon icon="mdi:close"></ha-icon>` : nothing}</span>`;
              })}
            </div>`
          : nothing}
      </div>
    </div>`;
  }

  // ---- Compact ----------------------------------------------------------------------------

  private _renderCompact(
    size: Exclude<CardSize, "full">,
    c: { name: string; icon: string; cssVars: string; radius: string; surface: string; animate: boolean; last?: LastScene; marked?: SceneItem },
  ): TemplateResult {
    const room = this._current;
    const { last, marked } = c;
    const lit = marked && marked.look?.brightness !== 0;
    return renderCompactCard({
      size,
      icon: marked?.icon ?? c.icon,
      name: c.name,
      sub: size !== "tile" ? this._line(last) : last ? [this._when(last.at), last.same === false ? this._t("scene_changed") : ""].filter(Boolean).join(" · ") : this._line(last),
      big: { value: last?.scene.name ?? this._t("scene_title") },
      short: last?.scene.name ?? this._t("scene_title"),
      trailing: size === "row" && room ? this._renderQuick(room, last, 2) : nothing,
      onTap: this._compact.open,
      expands: true,
      cssVars: `${c.cssVars} --m3c-icon-bg: ${lit ? "var(--m3p-icon-bg)" : "var(--t-mid)"}; --m3c-icon-ink: var(--m3p-icon-color); --m3c-value: var(--m3p-text); --m3c-text: var(--m3p-text); ${this._config?.secondary_text_color ? "--m3c-secondary: var(--m3p-secondary-text); " : ""}`,
      radius: c.radius,
      surface: c.surface,
      glass: this._config?.glass_background,
      animate: c.animate,
    });
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    compactCardStyles,
    css`
      ha-card {
        color: var(--m3p-text);
      }
      .card-inner:not(.compact) {
        gap: var(--m3-card-gap, 12px);
      }
      .card-inner:not(.compact) > * {
        flex: none;
        box-sizing: border-box;
      }
      .m3-icon-swatch {
        transition: ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      button {
        font: inherit;
        border: none;
        padding: 0;
        margin: 0;
        color: inherit;
        background: none;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        -webkit-touch-callout: none;
        user-select: none;
      }
      button[aria-disabled="true"] {
        cursor: default;
      }
      button:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .no-animations *,
      .no-animations *::before {
        transition: none !important;
        animation: none !important;
      }
      .ghost {
        pointer-events: none;
      }
      .hint {
        margin: 0;
        padding: 0 4px 4px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(19px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }

      /* ---- the rooms, as on the schedule card ---- */
      .rooms {
        display: flex;
        gap: 3px;
        overflow-x: auto;
        scrollbar-width: none;
        border-radius: ${SCENE_TAB_HEIGHT / 2}px;
      }
      .rooms::-webkit-scrollbar,
      .strip::-webkit-scrollbar {
        display: none;
      }
      .room-tab {
        flex: 1 0 auto;
        height: ${SCENE_TAB_HEIGHT}px;
        padding: 0 16px;
        border-radius: 8px;
        background: var(--t-mid);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .room-tab.on {
        border-radius: ${SCENE_TAB_HEIGHT / 2}px;
        background: var(--picked);
        color: var(--picked-ink);
      }
      .room-tab:active {
        border-radius: 12px;
      }

      /* ---- the shape ---- */
      .shp {
        position: relative;
        flex: none;
        width: var(--s);
        height: var(--s);
        display: grid;
        place-items: center;
        color: var(--shape-ink);
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .turn,
      .turn i {
        position: absolute;
        inset: 0;
      }
      .turn i {
        transition:
          ${unsafeCSS(springTransition(["clip-path"], "default-spatial"))},
          ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .core {
        position: relative;
        display: grid;
        place-items: center;
        width: 46%;
        height: 46%;
        border-radius: 50%;
        background: var(--main);
        --mdc-icon-size: calc(var(--s) * 0.34);
      }
      .core ha-icon {
        grid-area: 1 / 1;
        transition:
          ${unsafeCSS(springTransition(["opacity"], "default-effects"))},
          ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .core .away {
        opacity: 0;
        transform: scale(0.5);
      }
      .rim {
        position: absolute;
        inset: -7px;
        width: calc(100% + 14px);
        height: calc(100% + 14px);
        overflow: visible;
        pointer-events: none;
        opacity: 0;
        transform: scale(0.88);
        transition:
          ${unsafeCSS(springTransition(["opacity"], "default-effects"))},
          ${unsafeCSS(springTransition(["transform"], "default-spatial"))};
      }
      .rim path {
        fill: none;
        stroke: var(--ring);
        stroke-width: 3;
        stroke-linejoin: round;
        vector-effect: non-scaling-stroke;
      }
      .shapes .marked .rim {
        opacity: 1;
        transform: none;
      }
      .dead .shp {
        opacity: 0.4;
      }
      .holds {
        position: relative;
        display: grid;
      }
      .miss {
        position: absolute;
        right: -2px;
        bottom: -2px;
        width: 24px;
        height: 24px;
        border-radius: 12px;
        display: grid;
        place-items: center;
        background: var(--warn);
        color: var(--warn-ink);
        --mdc-icon-size: 16px;
      }

      /* ---- shapes ---- */
      .shapes {
        display: grid;
        gap: 12px 4px;
        padding: 6px 0 2px;
      }
      .scene {
        display: grid;
        justify-items: center;
        align-content: start;
        gap: 12px;
        min-width: 0;
        padding: 4px 2px;
        border-radius: 20px;
        text-align: center;
      }
      .scene:not([aria-disabled="true"]):active .shp,
      .quick-scene:not([aria-disabled="true"]):active .shp {
        transform: scale(0.9);
      }
      .scene-name {
        max-width: 100%;
        min-width: 0;
        /* Half the step: a longer name would lose its second word. */
        font-size: calc(13px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--quiet);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        hyphens: auto;
        transition: ${unsafeCSS(springTransition(["color"], "default-effects"))};
      }
      .marked .scene-name {
        color: var(--m3p-text);
        font-weight: 700;
      }
      .solo {
        display: flex;
        align-items: center;
        gap: 18px;
        width: 100%;
        padding: 4px 8px;
        text-align: left;
      }
      .solo .scene-name {
        font-size: calc(22px * var(--m3-font-scale, 1));
        line-height: calc(26px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
        color: var(--m3p-text);
      }
      .show-more {
        width: 100%;
        height: 48px;
        border-radius: 24px;
        background: var(--t-mid);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .show-more:active {
        border-radius: 16px;
      }
      .quick {
        display: flex;
        gap: 4px;
      }
      .quick-scene {
        padding: 2px;
        border-radius: ${SCENE_SHAPE_TILE / 2}px;
      }

      /* ---- tiles ---- */
      .scene-tiles {
        display: grid;
        gap: 4px;
      }
      .scene-tile {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        min-height: 64px;
        padding: 8px 10px;
        border-radius: var(--r);
        background: var(--t-low);
        text-align: left;
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "default-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .scene-tile.marked {
        border-radius: 32px;
        background: var(--tint);
        color: var(--tint-ink);
      }
      .scene-tile:not([aria-disabled="true"]):active {
        border-radius: 20px;
      }
      .two {
        flex: 1;
        min-width: 0;
      }
      .two b {
        font-size: calc(14px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(17px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .two small {
        display: block;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-variant-numeric: tabular-nums;
      }
      .two .bad {
        color: var(--warn-text);
      }
      .marked .two small {
        color: inherit;
      }
      .slim .scene-tile {
        gap: 8px;
      }
      .slim .two b {
        -webkit-line-clamp: 3;
      }

      /* ---- stage ---- */
      .stage {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: center;
        gap: 0 18px;
        padding: 16px;
        border-radius: 20px;
        transition: ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .stage-text {
        min-width: 0;
      }
      .when {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        font-weight: 500;
      }
      .stage-name {
        margin-top: 2px;
        font-size: calc(24px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.01em;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .slim .stage-name {
        font-size: calc(20px * var(--m3-font-scale, 1));
        line-height: calc(24px * max(1, var(--m3-font-scale, 1)));
      }
      .lamps {
        display: flex;
        gap: 4px;
        margin-top: 10px;
        height: 24px;
        overflow: hidden;
      }
      .lamp {
        flex: none;
        box-sizing: border-box;
        width: 24px;
        height: 24px;
        border-radius: 12px;
        display: grid;
        place-items: center;
        border: 2px solid var(--stage-ink);
        --mdc-icon-size: 14px;
        transition: ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .lamp.gone {
        border-style: dashed;
      }
      .strip {
        display: flex;
        gap: 4px;
        overflow-x: auto;
        scrollbar-width: none;
        margin: 0 -12px;
        padding: 4px 12px 0;
        scroll-snap-type: x proximity;
        scroll-padding: 0 12px;
      }
      .strip .scene {
        flex: 0 0 calc(80px * max(1, var(--m3-font-scale, 1)));
        gap: 8px;
        padding: 4px 0;
        scroll-snap-align: start;
      }
      .strip .scene-name {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(15px * max(1, var(--m3-font-scale, 1)));
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-scene-card": M3SceneCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-scene-card",
  name: "M3 Scene Card",
  description:
    "The scenes of every room as shapes in the colors of their lamps. Says which was started last and whether a lamp has changed since, names lamps that do not answer, and puts the light back with one tap. As shapes, tiles or one large scene.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
