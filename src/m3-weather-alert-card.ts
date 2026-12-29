import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import type { HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3WeatherAlertCardConfig } from "./types";
import {
  ALERT_ADVICE,
  ALERT_BUTTON_HEIGHT,
  ALERT_BUTTON_WASH,
  ALERT_SLIM,
  ALERT_WIDE,
  CARD_VERSION,
  DEFAULT_ALERT_ICON,
  DEFAULT_ALERT_RADIUS,
  WEATHER_ALERT_COLORS,
  resolveCornerRadius,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { shouldAnimate } from "./shared/animation";
import { moveBlocks, snapBlocks, type BlockShots } from "./shared/block-motion";
import { CardFold, foldKey } from "./shared/card-fold";
import { cardHeaderStyles, renderCardHeader } from "./shared/card-header";
import { inCardDialog } from "./shared/picker-tile";
import { buildCssVars, foregroundColor, foregroundOn, resolveCommonColors, tintOn } from "./shared/color-config";
import { CompactCard, compactCardStyles, renderCompactCard, type CardSize } from "./shared/compact-card";
import { foldArrowStyles, holdBlocks } from "./shared/fold-arrow";
import { glassCardClass, glassCardStyles } from "./shared/glass-card";
import { loadEditor } from "./shared/load-editor";
import { spring, springTransition } from "./shared/motion";
import { hassChangeMatters } from "./shared/should-update";
import { showSnackbar } from "./shared/snackbar";
import { FLOW } from "./shared/tile-flow";
import { TINT } from "./shared/tokens";
import { VisibleTicker } from "./shared/visible-ticker";
import { alertCells, alertLeft, alertPeriod, alertSpan, at, clock, dayName } from "./shared/weather-alert-time";
import { AlertHiding, alertLadder, alertLevelText, alertMark, alertPartStyles, alertSkin, alertTitle, alertWash, alertWhen } from "./shared/weather-alert-view";
import {
  ALERT_ICONS,
  alertEntities,
  alertLive,
  alertLoud,
  canHide,
  feedGone,
  isHidden,
  newAlertMemory,
  nextAlertChange,
  readAlerts,
  splitAdvice,
  type AlertFeed,
  type AlertReading,
  type WeatherAlert,
} from "./shared/weather-alerts";

console.info(
  `%c M3-WEATHER-ALERT-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #f2d54b; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #f2d54b; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const TEXT = "var(--primary-text-color)";
const HOUR = 3_600_000;
/** setTimeout takes no more than this. */
const MAX_WAIT = 2 ** 31 - 1;

/**
 * Official weather warnings: what, how severe, for how long, what to do. Gone
 * while there is none, but never when its source does not answer: then it is
 * not known whether there is one.
 */
@customElement("m3-weather-alert-card")
export class M3WeatherAlertCard extends LitElement implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public editMode?: boolean;
  @property({ type: Boolean }) public preview?: boolean;

  @state() private _config?: M3WeatherAlertCardConfig;
  /** The warning whose text is open. */
  @state() private _open?: string;
  /** Chosen on the time line. */
  @state() private _sel?: string;
  @state() private _w = 0;

  private readonly _compact = new CompactCard(this, () => this._config);
  private readonly _fold = new CardFold(this, "m3-weather-alert-folded", () => false);
  private readonly _hiding = new AlertHiding(this);
  private readonly _ticker = new VisibleTicker(this, () => this.requestUpdate());
  private readonly _memory = newAlertMemory();
  private _now = Date.now();
  private _reading: AlertReading = { feeds: [], alerts: [], below: 0 };
  private _shown: WeatherAlert[] = [];
  private _shots?: BlockShots;
  private _shape = "";
  private _wake = 0;
  private _empty?: boolean;
  private _closing = false;
  private _leaving?: Animation;
  private _resize?: ResizeObserver;
  private _skins = new Map<string, string>();

  public static getStubConfig(): M3WeatherAlertCardConfig {
    return { type: "custom:m3-weather-alert-card", glass_background: true };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-weather-alert-card-editor"));
    return document.createElement("m3-weather-alert-card-editor") as unknown as LovelaceCardEditor;
  }

  public setConfig(config: M3WeatherAlertCardConfig): void {
    if (config.entities !== undefined && !Array.isArray(config.entities)) throw new Error(localize("config_alert_entities", this._language));
    this._config = { glass_background: true, animation: "auto", ...config };
    this._fold.configure(config, foldKey(config));
  }

  public getCardSize(): number {
    if (this.hidden) return 0;
    return this._compact.masonrySize(this._fold.folded ? 1 : 2 + 3 * Math.min(2, this._shown.length));
  }

  public getGridOptions(): LovelaceGridOptions {
    const options = this._compact.gridOptions({ columns: "full", rows: "auto", min_rows: 1 });
    return this._config?.size === "pill" ? { ...options, columns: 6 } : options;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (!this._config || !this.hass) return true;
    const before = changed.get("hass") as HomeAssistant | undefined;
    // An integration set up or renamed.
    if (before && before.entities !== this.hass.entities) return true;
    return hassChangeMatters(changed, this.hass, [...alertEntities(this.hass, this._config), this._config.collapse_state_entity]);
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize = new ResizeObserver(() => this._measure());
    this._resize.observe(this);
    this._ticker.setCadence("minute");
    this._ticker.connect();
    if (this.hasUpdated) this.requestUpdate();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._ticker.disconnect();
    window.clearTimeout(this._wake);
    this._leaving?.cancel();
  }

  protected willUpdate(): void {
    if (!this.hass || !this._config) return;
    this._now = Date.now();
    const reading = readAlerts(this.hass, this._config, this._now, this._memory);
    if (reading.alerts.length) this._hiding.load();
    const shown = reading.alerts.filter((w) => !isHidden(this._hiding.hidden, w));
    const empty = !reading.alerts.length && !this._trouble(reading).length && reading.feeds.length > 0;
    const hides = this._hidesEmpty();
    if (empty && hides && this._empty === false && this._animate && this.isConnected) this._closing = true;
    else if (!empty || !hides) this._closing = false;
    if (!this._closing) {
      this._reading = reading;
      this._shown = shown;
    }
    this._empty = empty;
    if (!shown.some((w) => w.key === this._open)) this._open = undefined;
    this._skins.clear();
    // The layout as it stands; the first draw and a fold have their own movement.
    const shape = [`${this._fold.folded}${this._compact.size ?? ""}`, this._layout, this._open, this._sel, this._shown.map((w) => `${w.key}${w.level}${alertLive(w, this._now)}`), this._trouble(this._reading).length].join("~");
    this._shots = undefined;
    if (this._shape && this._shape !== shape && this._shape.split("~")[0] === shape.split("~")[0]) this._shots = snapBlocks(this, this._animate);
    this._shape = shape;
  }

  protected updated(): void {
    if (!this.hass || !this._config) return;
    this._measure();
    if (this._shots) moveBlocks(this, this._shots);
    this._shots = undefined;
    if (this._closing) this._leave();
    else this._syncHidden();
    // Also while the card is gone, when the visible ticker rests.
    window.clearTimeout(this._wake);
    const next = this.isConnected ? nextAlertChange(readAlerts(this.hass, this._config, this._now, this._memory), this._config, this._now) : undefined;
    if (next) this._wake = window.setTimeout(() => this.requestUpdate(), Math.min(MAX_WAIT, next - Date.now() + 200));
  }

  private _measure(): void {
    const inner = this.renderRoot.querySelector<HTMLElement>(".card-inner:not(.compact)");
    if (!inner) return;
    const pad = getComputedStyle(inner);
    const w = Math.round(inner.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight));
    if (w > 0 && w !== this._w) this._w = w;
  }

  // ---- Coming and going ---------------------------------------------------------

  private _editing(): boolean {
    if (this.editMode || this.preview || inCardDialog(this)) return true;
    const wrapper = this.parentElement as unknown as { editMode?: boolean; preview?: boolean } | null;
    return !!(wrapper?.editMode || wrapper?.preview);
  }

  private _hidesEmpty(): boolean {
    // In a sheet an empty card would leave an empty sheet.
    const root = this.getRootNode();
    const inSheet = root instanceof ShadowRoot && root.host.localName.includes("sheet");
    return this._config?.when_empty !== "row" && !this._editing() && !inSheet;
  }

  /** Home Assistant's wrapper takes a `hidden` card away, gap included, and looks again on this event. */
  private _syncHidden(): void {
    const hide = !!this._empty && this._hidesEmpty();
    if (this.hidden === hide) return;
    this.hidden = hide;
    this.dispatchEvent(new Event("card-visibility-changed", { bubbles: true, composed: true }));
    if (hide || !this.hasUpdated || !this._animate) return;
    requestAnimationFrame(() => {
      const height = this.offsetHeight;
      if (!height || typeof this.animate !== "function") return;
      holdBlocks(this.renderRoot.querySelector(".card-inner"), spring("default-spatial", this));
      this.animate([{ height: "0px", overflow: "clip" }, { height: `${height}px`, overflow: "clip" }], spring("default-spatial", this));
      this.animate([{ opacity: 0, transform: "scale(0.96)" }, { opacity: 1, transform: "none" }], spring("default-effects", this));
    });
  }

  private _leave(): void {
    if (this._leaving) return;
    const done = (): void => {
      this._leaving = undefined;
      if (!this._closing) return;
      this._closing = false;
      this._syncHidden();
      this.requestUpdate();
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

  // ---- Words -------------------------------------------------------------------------

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }

  private get _animate(): boolean {
    return shouldAnimate(this._config?.animation);
  }

  private get _layout(): "lead" | "list" | "timeline" {
    const l = this._config?.layout;
    return l === "list" || l === "timeline" ? l : "lead";
  }

  /** The sources that cannot be relied on right now. */
  private _trouble(r: AlertReading): AlertFeed[] {
    return r.feeds.filter((f) => f.state === "stale" || feedGone(f, this._now));
  }

  /** Not one source answers, and nothing is known from before. */
  private get _blind(): boolean {
    return !this._reading.alerts.length && this._trouble(this._reading).length > 0;
  }

  private get _away(): WeatherAlert[] {
    return this._reading.alerts.filter((w) => isHidden(this._hiding.hidden, w));
  }

  private get _area(): string {
    const areas = [...new Set((this._shown.length ? this._shown : this._reading.feeds).map((x) => x.area).filter(Boolean))];
    return areas.length === 1 ? areas[0]! : "";
  }

  private _title(w: WeatherAlert): string {
    return alertTitle(w, this._language);
  }

  private get _stamp(): string {
    const at0 = this._reading.feeds.map((f) => f.checked).filter((t): t is number => t !== undefined);
    return at0.length ? this._t("alert_as_of", { t: at(Math.min(...at0), this._now, this._language) }) : "";
  }

  /** What stands where a warning would. */
  private get _calm(): string {
    if (this._blind) return this._stamp && this._trouble(this._reading).every((f) => f.state === "stale") ? this._stamp : this._t("alert_no_data");
    if (this._away.length) return this._t("alert_hidden_n", { n: String(this._away.length) });
    if (this._reading.below) return this._t("alert_below", { n: String(this._reading.below) });
    return this._t("alert_none");
  }

  private _line(folded: boolean): string {
    const L = this._shown;
    const top = L[0];
    if (!this._reading.feeds.length) return this._t("alert_no_source");
    if (!top) return [folded ? "" : this._area, this._calm, folded ? this._stamp : ""].filter(Boolean).join(" · ");
    if (folded) return [this._title(top), alertLeft(top, this._now, this._language), L.length > 1 ? this._t("alert_more", { n: String(L.length - 1) }) : ""].filter(Boolean).join(" · ");
    const now = L.filter((w) => alertLive(w, this._now)).length;
    const later = L.length - now;
    const count = [now ? this._t("alert_n_now", { n: String(now) }) : "", later ? this._t(later === 1 ? "alert_one_next" : "alert_n_next", { n: String(later) }) : ""].filter(Boolean).join(", ");
    return [this._area, count].filter(Boolean).join(" · ");
  }

  // ---- What a tap does -----------------------------------------------------------------------

  private _toggle(w: WeatherAlert): void {
    this._open = this._open === w.key ? undefined : w.key;
  }

  private _hide(w: WeatherAlert): void {
    this._sel = undefined;
    this._hiding.hide(w);
    showSnackbar({ message: this._t("alert_hidden_done", { name: this._title(w) }), action: { label: this._t("aq_undo"), onAction: () => this._hiding.show([w]) } });
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".panel .act, .alert-head")?.focus({ preventScroll: true }));
  }

  private _arrow = (e: KeyboardEvent): void => {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const lanes = [...this.renderRoot.querySelectorAll<HTMLElement>(".lane")];
    const next = lanes[(lanes.indexOf(e.target as HTMLElement) + step + lanes.length) % lanes.length];
    next?.focus();
    next?.click();
  };

  // ---- Render -----------------------------------------------------------------------------------

  private _skin(w: WeatherAlert): string {
    const key = `${w.level}|${alertLoud(w, this._now)}`;
    let s = this._skins.get(key);
    if (!s) this._skins.set(key, (s = alertSkin(this, w, this._now)));
    return s;
  }

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass || (this._empty && !this._closing && this._hidesEmpty())) return nothing;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_ALERT_RADIUS, cfg.corners);
    const top = this._shown[0];
    const color = top && WEATHER_ALERT_COLORS[top.level];
    const loud = !!top && alertLoud(top, this._now);
    const low = tintOn(this, TEXT, undefined, TINT.low);
    const well = !color ? low : loud ? color : alertWash(this, color, ALERT_BUTTON_WASH);
    const cssVars = buildCssVars({
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "m3p-icon-bg": well,
      "m3p-icon-color": loud ? "#1c1c1c" : foregroundOn(color ?? secondaryTextColorCss, well, color ? 3 : 4.5, this),
      "t-low": tintOn(this, TEXT, undefined, TINT.subtle),
      "t-mid": low,
      quiet: foregroundOn(secondaryTextColorCss, low, 4.5, this),
      line: foregroundOn(secondaryTextColorCss, tintOn(this, TEXT, undefined, TINT.subtle), 3, this),
    });
    const name = cfg.name || this._t("alert_title");
    const icon = top ? ALERT_ICONS[top.kind] : this._blind ? "mdi:cloud-question-outline" : cfg.icon || DEFAULT_ALERT_ICON;
    const surface = cardBackgroundCss ? ` background: ${cardBackgroundCss};` : "";
    const animate = this._animate;
    const size = this._compact.size;
    if (size) return this._renderCompact(size, { name, icon, cssVars, radius, surface, animate });

    const folded = this._fold.folded;
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner lay-${this._layout} ${glassCardClass(cfg.glass_background)} ${animate ? "" : "no-animations"} ${this._w >= ALERT_WIDE ? "broad" : ""} ${this._w && this._w < ALERT_SLIM ? "slim" : ""} ${this._compact.opened ? "opened" : ""}"
          style=${`border-radius: ${radius};${surface}`}
          lang=${this._language}
        >
          ${renderCardHeader({ icon, name, subtitle: this._line(folded), onClick: this._compact.opened ? () => this._compact.close() : undefined, right: this._fold.right(undefined, name) })}
          ${folded ? nothing : this._renderBody()}
          ${this._renderSpoken(top)}
        </div>
      </ha-card>
    `;
  }

  /** Said once when something severe begins, never by the minute. */
  private _renderSpoken(top: WeatherAlert | undefined): TemplateResult {
    return html`<div class="sr" role="status">${top && alertLoud(top, this._now) ? `${alertLevelText(top, this._language)}: ${this._title(top)}` : ""}</div>`;
  }

  private _renderBody(): unknown {
    const L = this._shown;
    if (!this._reading.feeds.length) return html`<p class="hint">${this._t("alert_empty")}</p>`;
    const calm = !L.length && !this._blind && !this._away.length;
    return html`${this._renderTrouble()}
      ${calm
        ? html`<div class="calm" data-k="calm"><ha-icon icon="mdi:shield-check-outline"></ha-icon><span>${this._area ? this._t("alert_none_for", { area: this._area }) : this._t("alert_none")}</span></div>`
        : !L.length
          ? nothing
          : this._layout === "list"
            ? html`${this._renderGroup("alert_now", L.filter((w) => alertLive(w, this._now)))}${this._renderGroup("alert_next", L.filter((w) => !alertLive(w, this._now)))}`
            : this._layout === "timeline"
              ? this._renderTimeline(L)
              : this._renderLead(L)}
      ${this._renderFoot()}`;
  }

  /** Neutral, not amber: on this card a colour is a level. */
  private _renderTrouble(): unknown {
    const bad = this._trouble(this._reading);
    if (!bad.length) return nothing;
    const f = bad.find((x) => x.state === "lost") ?? bad[0];
    const some = this._reading.alerts.length > 0;
    const title = f.state === "lost" ? this._t("alert_lost", { name: f.source }) : this._t("alert_stale", { name: f.source, t: at(f.checked ?? this._now, this._now, this._language) });
    return html`<div class="trouble" data-k="trouble">
      <ha-icon icon=${f.state === "lost" ? "mdi:cloud-off-outline" : "mdi:clock-alert-outline"}></ha-icon>
      <div><b>${title}</b><span>${this._t(some ? "alert_may_be_more" : f.state === "lost" ? "alert_unknown" : "alert_stale_calm")}</span></div>
    </div>`;
  }

  private _renderFoot(): unknown {
    const feeds = this._reading.feeds.filter((f) => !feedGone(f, this._now) || this._shown.some((w) => w.entity === f.entity));
    const away = this._away;
    if (!feeds.length && !away.length) return nothing;
    const words = feeds.map((f) => {
      const sent = f.alerts.length === 1 ? f.alerts[0].sent : undefined;
      return [f.source, f.checked !== undefined ? this._t("alert_as_of", { t: at(f.checked, this._now, this._language) }) : sent !== undefined ? this._t("alert_issued", { t: at(sent, this._now, this._language) }) : "", f.partial && f.alerts.length ? this._t("alert_only_worst") : ""].filter(Boolean).join(", ");
    });
    if (this._reading.below && this._shown.length) words.push(this._t("alert_below", { n: String(this._reading.below) }));
    return html`<div class="foot" data-k="foot">
      <span>${words.join(" · ")}</span>
      ${away.length ? html`<button class="show-hidden" @click=${() => this._hiding.show(away)}>${this._t("alert_show_hidden", { n: String(away.length) })}</button>` : nothing}
    </div>`;
  }

  // ---- Parts

  private _renderCells(w: WeatherAlert, width: number): TemplateResult {
    const c = alertCells(w, this._now);
    const many = c.days.length > 1;
    const label = (t: number): string => dayName(t, this._now, this._language);
    return html`<div class="time" aria-hidden="true">
      <div class="days">
        ${c.days.map(
          (d) => html`<div class="day" style=${`flex: ${d.cells.length} 1 0`}>
            <div class="cells">${d.cells.map((x) => html`<i class="${x.on ? (x.past ? "past" : "on") : ""} ${x.now ? "here" : ""}" style=${x.on && !x.past && x.fade < 1 ? `opacity: ${x.fade.toFixed(2)}` : nothing}></i>`)}</div>
            ${many ? html`<small>${(d.cells.length / c.count) * width > label(d.at).length * 7 ? label(d.at) : ""}</small>` : nothing}
          </div>`,
        )}
      </div>
      ${many ? nothing : html`<div class="ends"><small>${clock(c.from, this._language)}</small><small>${c.to === undefined ? this._t("alert_open") : clock(c.to, this._language)}</small></div>`}
    </div>`;
  }

  private _renderTodo(list: string[], lang: string | undefined): unknown {
    return list.length ? html`<ul class="todo" lang=${lang ?? nothing}>${list.map((x) => html`<li>${x}</li>`)}</ul>` : nothing;
  }

  /** The official wording, untouched. */
  private _renderDetails(w: WeatherAlert, said: number): TemplateResult {
    const advice = splitAdvice(w.advice);
    const more = advice.todo.slice(said);
    const lang = w.lang ?? nothing;
    const foreign = w.lang && w.lang.slice(0, 2).toLowerCase() !== this._language.slice(0, 2).toLowerCase();
    const where = [w.area, [w.source, w.sent !== undefined ? this._t("alert_issued", { t: at(w.sent, this._now, this._language) }) : ""].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
    return html`<div class="details" data-k=${`d${w.key}`}><div class="wording">
      ${more.length ? html`${said ? html`<h4>${this._t("alert_also")}</h4>` : nothing}${this._renderTodo(more, w.lang)}` : nothing}
      ${w.text || w.parts
        ? html`<h4>${this._t("alert_what")}${foreign ? html`<span class="foreign"><ha-icon icon="mdi:translate"></ha-icon>${this._t("alert_in_language", { lang: this._languageName(w.lang!) })}</span>` : nothing}</h4>`
        : nothing}
      ${w.parts
        ? w.parts.map((p) => html`<p lang=${lang}><b>${p.start !== undefined && p.end !== undefined ? alertSpan(p.start, p.end, this._now, this._language) : ""}</b><br />${p.text}</p>`)
        : w.text
          ? html`<p lang=${lang}>${w.text}</p>`
          : nothing}
      ${advice.rest ? html`<h4>${this._t("alert_do")}</h4><p lang=${lang}>${advice.rest}</p>` : nothing}
      ${advice.danger.length ? html`<h4>${this._t("alert_danger")}</h4><p lang=${lang}>${advice.danger.join(", ")}</p>` : nothing}
      ${w.headline ? html`<h4>${this._t("alert_headline")}</h4><p lang=${lang}>${w.headline}</p>` : nothing}
      <h4>${this._t("alert_source")}</h4>
      <p>${where}${w.url ? html`<br /><a href=${w.url} target="_blank" rel="noopener noreferrer">${new URL(w.url).hostname}</a>` : nothing}</p>
    </div></div>`;
  }

  private _languageName(code: string): string {
    try {
      return new Intl.DisplayNames([this._language], { type: "language" }).of(code.slice(0, 2)) ?? code;
    } catch {
      return code;
    }
  }

  /** The most severe one, or the one chosen on the time line. */
  private _renderPanel(w: WeatherAlert, key: string, width: number): TemplateResult {
    const open = this._open === w.key;
    const max = Math.max(0, this._config!.advice ?? ALERT_ADVICE);
    const hide = !this._config!.read_only && canHide(w);
    const advice = splitAdvice(w.advice);
    return html`<section class="panel ${alertLoud(w, this._now) ? "loud" : ""}" data-k=${key} style=${this._skin(w)}>
      <div class="top">
        ${alertMark(w, 56)}
        <div class="who">
          <h3>${this._title(w)}</h3>
          <div class="level">${alertLadder(w)}<span>${alertLevelText(w, this._language)}</span></div>
        </div>
      </div>
      <div class="when"><b>${alertLeft(w, this._now, this._language)}</b><span>${alertPeriod(w, this._now, this._language)}</span></div>
      ${this._renderCells(w, width)}
      ${this._renderTodo(advice.todo.slice(0, max), w.lang)}
      ${open ? this._renderDetails(w, max) : nothing}
      <div class="acts">
        <button class="act wide-act" aria-expanded=${String(open)} @click=${() => this._toggle(w)}>
          <span>${this._t(open ? "alert_less" : "alert_full_text")}</span><ha-icon class=${open ? "up" : ""} icon="mdi:chevron-down"></ha-icon>
        </button>
        ${hide ? html`<button class="act eye" aria-label=${this._t("alert_hide_label", { name: this._title(w) })} @click=${() => this._hide(w)}><ha-icon icon="mdi:eye-off-outline"></ha-icon></button>` : nothing}
      </div>
    </section>`;
  }

  private _renderRow(w: WeatherAlert, i: number, n: number): TemplateResult {
    const open = this._open === w.key;
    const hide = !this._config!.read_only && canHide(w);
    return html`<li class="alert-row ${alertLoud(w, this._now) ? "loud" : ""}" data-k=${`r${w.key}`} style=${`${this._skin(w)}; --rt: ${i ? 8 : 20}px; --rb: ${i === n - 1 ? 20 : 8}px`}>
      <button class="alert-head" aria-expanded=${String(open)} @click=${() => this._toggle(w)}>
        ${alertMark(w, 40)}
        <span class="words"><b>${this._title(w)}</b><span>${alertWhen(w, this._now, this._language)}</span></span>
        ${alertLadder(w)}<ha-icon class="chev ${open ? "up" : ""}" icon="mdi:chevron-down"></ha-icon>
      </button>
      ${open
        ? html`<div class="row-body" data-k=${`o${w.key}`}>
            <div class="level">${alertLevelText(w, this._language)}</div>
            ${this._renderCells(w, this._w - 32)}${this._renderDetails(w, 0)}
            ${hide
              ? html`<div class="acts"><button class="act wide-act centred" @click=${() => this._hide(w)}><ha-icon icon="mdi:eye-off-outline"></ha-icon><span>${this._t("alert_hide")}</span></button></div>`
              : nothing}
          </div>`
        : nothing}
    </li>`;
  }

  private _renderRows(list: WeatherAlert[]): TemplateResult {
    return html`<ul class="alert-rows">${repeat(list, (w) => w.key, (w, i) => this._renderRow(w, i, list.length))}</ul>`;
  }

  // ---- A: the most severe large

  private _renderLead(L: WeatherAlert[]): TemplateResult {
    const beside = this._w >= ALERT_WIDE && L.length > 1;
    return html`<div class="pair ${beside ? "beside" : ""}">${keyed(L[0].key, this._renderPanel(L[0], `l${L[0].key}`, beside ? this._w / 2 - 30 : this._w - 24))}${this._renderRows(L.slice(1))}</div>`;
  }

  // ---- B: all as rows

  private _renderGroup(title: TranslationKey, list: WeatherAlert[]): unknown {
    return list.length ? html`<div class="group"><h4 class="group-name">${this._t(title)}</h4>${this._renderRows(list)}</div>` : nothing;
  }

  // ---- C: one time line for all

  private _renderTimeline(L: WeatherAlert[]): TemplateResult {
    const now = this._now;
    const w0 = this._w || 340;
    const from = now - HOUR;
    const to = Math.min(from + 72 * HOUR, Math.max(from + 12 * HOUR, ...L.map((w) => (w.end ?? (w.start ?? now) + 12 * HOUR) + HOUR / 2)));
    const px = (t: number): number => ((t - from) / (to - from)) * w0;
    const hours = (to - from) / HOUR;
    const step = (hours <= 14 ? 3 : hours <= 26 ? 6 : hours <= 50 ? 12 : 24) * HOUR;
    const base = new Date(from).setHours(0, 0, 0, 0);
    const ticks: number[] = [];
    for (let t = base; t < to; t += step) if (t > from && Math.abs(px(t) - px(now)) > 44 && px(t) < w0 - 16) ticks.push(t);
    const isMidnight = (t: number): boolean => new Date(t).getHours() === 0;
    const sel = L.find((w) => w.key === this._sel) ?? L[0];
    return html`<div class="axis" data-k="axis">
        <div class="ticks" aria-hidden="true">
          <b style=${`left: max(15px, ${px(now)}px)`}>${this._t("alert_now")}</b>
          ${ticks.map((t) => html`<span style=${`left: ${px(t)}px`}>${isMidnight(t) ? dayName(t, now, this._language) : clock(t, this._language)}</span>`)}
        </div>
        <div class="lanes" role="radiogroup" aria-label=${this._t("alert_title")} @keydown=${this._arrow}>
          ${ticks.filter(isMidnight).map((t) => html`<i class="midnight" style=${`left: ${px(t)}px`}></i>`)}<i class="now-line" style=${`left: ${px(now)}px`}></i>
          ${repeat(
            L,
            (w) => w.key,
            (w) => {
              const start = w.start ?? from;
              const a = Math.min(Math.max(px(start), 0), w0 - 40);
              const width = Math.max(40, Math.min(w0, px(Math.min(w.end ?? to, to))) - a);
              const name = this._title(w);
              const need = name.length * 7.6 + 48;
              const inside = width >= need;
              const right = w0 - a - width > need - 34;
              return html`<button
                class="lane ${sel === w ? "sel" : ""}"
                role="radio"
                tabindex=${sel === w ? "0" : "-1"}
                aria-checked=${String(sel === w)}
                aria-label=${`${name}, ${alertLevelText(w, this._language)}, ${alertPeriod(w, now, this._language)}`}
                style=${this._skin(w)}
                @click=${() => {
                  this._sel = w.key;
                  this._open = undefined;
                }}
              >
                <span class="bar ${start < from ? "cut-left" : ""} ${w.end === undefined || w.end > to ? "cut-right" : ""}" style=${`left: ${a}px; width: ${width}px; --c: ${WEATHER_ALERT_COLORS[w.level]}`}>
                  <ha-icon icon=${ALERT_ICONS[w.kind]}></ha-icon>${inside ? html`<span>${name}</span>` : nothing}
                </span>
                ${inside ? nothing : html`<span class="outside" style=${right ? `left: ${a + width + 8}px` : `right: ${w0 - a + 8}px`}>${name}</span>`}
              </button>`;
            },
          )}
        </div>
      </div>
      ${this._renderPanel(sel, "sel", w0 - 24)}`;
  }

  // ---- Compact

  private _renderCompact(size: Exclude<CardSize, "full">, c: { name: string; icon: string; cssVars: string; radius: string; surface: string; animate: boolean }): TemplateResult {
    const w = this._shown[0];
    const more = this._shown.length - 1;
    const left = w ? alertLeft(w, this._now, this._language) : "";
    const title = w ? this._title(w) : c.name;
    const calm = this._calm;
    const trouble = this._trouble(this._reading)[0];
    return renderCompactCard({
      size,
      icon: c.icon,
      figure: w ? alertMark(w, size === "pill" ? 36 : 44) : undefined,
      name: title,
      sub: w
        ? size === "tile"
          ? [title, more ? this._t("alert_more", { n: String(more) }) : ""].filter(Boolean).join(", ")
          : `${alertWhen(w, this._now, this._language)}${more ? ` · +${more}` : ""}`
        : trouble
          ? trouble.source
          : [size === "tile" || calm === this._stamp ? "" : calm, this._stamp].filter(Boolean).join(" · "),
      big: { value: w ? left : calm },
      short: w ? `${title}${more ? ` +${more}` : ""}` : calm,
      onTap: this._compact.open,
      expands: true,
      cssVars: `${c.cssVars} ${w ? alertSkin(this, w, this._now, true) : ""}; --m3c-icon-bg: ${w ? "transparent" : "var(--m3p-icon-bg)"}; --m3c-icon-ink: var(--m3p-icon-color); --m3c-value: ${w ? foregroundColor(this, WEATHER_ALERT_COLORS[w.level]) : "var(--m3p-text)"}; --m3c-text: var(--m3p-text); ${this._config?.secondary_text_color ? "--m3c-secondary: var(--m3p-secondary-text); " : ""}`,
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
    alertPartStyles,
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
      }
      button:focus-visible,
      a:focus-visible {
        outline: 2px solid var(--primary-text-color);
        outline-offset: 2px;
      }
      h3,
      h4,
      p,
      ul {
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .no-animations *,
      .no-animations *::before {
        transition: none !important;
        animation: none !important;
      }
      .ghost {
        pointer-events: none;
      }
      .sr {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
      .hint {
        padding: 0 4px 4px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(19px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }
      .trouble,
      .calm {
        display: flex;
        align-items: center;
        gap: 12px;
        border-radius: 20px;
      }
      .trouble {
        padding: 12px 14px;
        background: var(--t-mid);
        --mdc-icon-size: 24px;
      }
      .trouble b {
        display: block;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
      }
      .trouble span {
        display: block;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }
      .calm {
        min-height: 56px;
        box-sizing: border-box;
        padding: 0 16px;
        background: var(--t-low);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 22px;
      }
      .calm ha-icon {
        color: var(--quiet);
      }

      /* ---- one warning, large ---- */
      .pair,
      .panel {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .pair.beside {
        display: grid;
        grid-template-columns: 1fr 1fr;
        align-items: start;
      }
      .panel {
        padding: 12px;
        border-radius: 20px;
        background: var(--a-bg);
        color: var(--a-ink);
        transition: ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .panel > * {
        flex: none;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .who {
        flex: 1;
        min-width: 0;
      }
      .who h3 {
        font-size: calc(18px * var(--m3-font-scale, 1));
        line-height: calc(22px * max(1, var(--m3-font-scale, 1)));
        font-weight: 700;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .level {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        color: var(--a-soft);
        text-wrap: balance;
      }
      .who .level {
        margin-top: 4px;
      }
      .when {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 0 12px;
        padding: 0 4px;
        font-variant-numeric: tabular-nums;
      }
      .when b {
        font-size: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        line-height: calc(34px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .slim .when b {
        font-size: calc(24px * (1 + var(--m3-font-scale, 1)) / 2);
      }
      .when span {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
      }
      .time {
        padding: 10px 4px 0;
      }
      .days {
        display: flex;
        gap: 8px;
      }
      .day {
        min-width: 0;
      }
      .cells {
        display: flex;
        gap: 2px;
      }
      .cells i {
        position: relative;
        flex: 1;
        height: 16px;
        border-radius: 4px;
        background: var(--a-track);
        transition: ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
      }
      .cells .past {
        background: var(--a-past);
      }
      .cells .on {
        background: var(--a-bar);
      }
      .cells .here::before {
        content: "";
        position: absolute;
        left: 50%;
        top: -9px;
        translate: -50% 0;
        border: 5px solid transparent;
        border-top: 6px solid var(--a-ink);
        border-bottom: 0;
      }
      .time small {
        display: block;
        margin-top: 4px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
        color: var(--a-soft);
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      .ends {
        display: flex;
        justify-content: space-between;
      }
      .todo {
        display: grid;
        gap: 4px;
        padding: 0 4px;
      }
      .todo li {
        position: relative;
        padding-left: 16px;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
      }
      .todo li::before {
        content: "";
        position: absolute;
        left: 2px;
        top: 8px;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
      }
      .wording {
        display: grid;
        gap: 4px;
        padding: 0 4px;
      }
      .wording .todo {
        padding: 0;
      }
      .wording h4 {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 10px;
        margin-top: 8px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--a-soft);
      }
      .wording h4:first-child {
        margin-top: 0;
      }
      .wording p {
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
        white-space: pre-line;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .wording a {
        color: inherit;
      }
      .foreign {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        --mdc-icon-size: 14px;
      }
      .acts {
        display: flex;
        gap: 4px;
      }
      .act {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        height: ${ALERT_BUTTON_HEIGHT}px;
        border-radius: 8px;
        background: var(--a-btn);
        color: var(--a-btn-ink);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 20px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .act:first-child {
        border-top-left-radius: ${ALERT_BUTTON_HEIGHT / 2}px;
        border-bottom-left-radius: ${ALERT_BUTTON_HEIGHT / 2}px;
      }
      .act:last-child {
        border-top-right-radius: ${ALERT_BUTTON_HEIGHT / 2}px;
        border-bottom-right-radius: ${ALERT_BUTTON_HEIGHT / 2}px;
      }
      .act:active {
        border-radius: 12px;
      }
      .wide-act {
        flex: 1;
        justify-content: space-between;
        padding: 0 16px;
      }
      .centred {
        justify-content: center;
      }
      .eye {
        flex: none;
        width: 56px;
      }
      .act ha-icon,
      .chev {
        transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
      }
      .up {
        transform: rotate(180deg);
      }

      /* ---- rows ---- */
      .alert-rows {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .alert-rows:empty {
        display: none;
      }
      .alert-row {
        flex: none;
        display: flex;
        flex-direction: column;
        border-radius: var(--rt) var(--rt) var(--rb) var(--rb);
        background: var(--a-bg);
        color: var(--a-ink);
        transition:
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))},
          ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
      }
      .alert-head {
        display: flex;
        align-items: center;
        gap: 12px;
        box-sizing: border-box;
        width: 100%;
        min-height: 64px;
        padding: 8px 12px;
        border-radius: inherit;
        text-align: left;
      }
      .slim .alert-head {
        gap: 10px;
        padding: 8px 10px;
      }
      .alert-head .words {
        flex: 1;
        min-width: 0;
      }
      .alert-head .words > * {
        display: block;
      }
      .alert-head b {
        font-size: calc(15px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        overflow-wrap: anywhere;
        hyphens: auto;
      }
      .alert-head .words span {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        color: var(--a-soft);
        font-variant-numeric: tabular-nums;
        text-wrap: balance;
      }
      .chev {
        --mdc-icon-size: 20px;
        color: var(--a-soft);
      }
      .row-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 0 12px 12px;
      }
      .row-body > * {
        flex: none;
      }
      .row-body > .level {
        padding: 0 4px;
      }
      .group {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .group-name {
        padding: 0 4px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--quiet);
      }

      /* ---- time line ---- */
      .ticks {
        position: relative;
        height: 18px;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        line-height: calc(14px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
        font-variant-numeric: tabular-nums;
      }
      .ticks > * {
        position: absolute;
        translate: -50% 0;
        white-space: nowrap;
      }
      .ticks b {
        color: var(--m3p-text);
      }
      .lanes {
        position: relative;
        display: flex;
        flex-direction: column;
      }
      .midnight,
      .now-line {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 1px;
        background: repeating-linear-gradient(var(--line) 0 4px, transparent 4px 44px, var(--line) 44px 48px);
      }
      .now-line {
        width: 2px;
        translate: -1px 0;
        background: var(--m3p-text);
      }
      .lane {
        position: relative;
        height: 48px;
        width: 100%;
        border-radius: 12px;
      }
      .bar {
        position: absolute;
        top: 4px;
        height: 40px;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 9px;
        overflow: hidden;
        border: 1px solid var(--a-edge);
        border-radius: 12px;
        background: var(--c);
        color: #1c1c1c;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 20px;
      }
      .cut-left {
        border-top-left-radius: 0;
        border-bottom-left-radius: 0;
      }
      .cut-right {
        border-top-right-radius: 0;
        border-bottom-right-radius: 0;
      }
      .sel .bar {
        outline: 2px solid var(--m3p-text);
        outline-offset: 2px;
      }
      .outside {
        position: absolute;
        top: 14px;
        font-size: calc(14px * var(--m3-font-scale, 1));
        line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
        font-weight: 600;
        white-space: nowrap;
        color: var(--m3p-text);
      }

      .foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 4px 8px;
        padding: 0 4px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
        color: var(--quiet);
      }
      .show-hidden {
        position: relative;
        height: 32px;
        padding: 0 12px;
        border-radius: 16px;
        background: var(--t-mid);
        color: var(--m3p-text);
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
      }
      .show-hidden::after {
        content: "";
        position: absolute;
        inset: -8px 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-weather-alert-card": M3WeatherAlertCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-weather-alert-card",
  name: "M3 Weather Alert Card",
  description:
    "Official weather warnings from Deutscher Wetterdienst, MeteoAlarm, MeteoSwiss and Alertswiss: what, how severe, for how long and what to do. Gone while there is none, and says so when its source does not answer. As one large warning, a list or a time line.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
