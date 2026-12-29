import { LitElement, html, css, nothing, svg, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type { HomeAssistant, LovelaceCard, LovelaceCardEditor, LovelaceGridOptions, M3TimerCardConfig } from "./types";
import {
  CARD_VERSION,
  DEFAULT_TIMER_COLOR,
  DEFAULT_TIMER_RADIUS,
  TIMER_FINISHED_COLOR,
  TIMER_REFRESH_MS,
  DEFAULT_TIMER_TIME_BUTTONS,
  WAVE_AMPLITUDE,
  WAVE_WAVELENGTH,
  WAVE_PHASE_SPEED,
  WAVE_GAP,
  WAVE_DOT_RADIUS,
  resolveCornerRadius,
} from "./const";
import { RADIUS, TINT } from "./shared/tokens";
import { resolveThemeColor, buildCssVars, tintOn, foregroundOn, resolveCommonColors, tintBackground, inkOn } from "./shared/color-config";
import { glassCardStyles, glassCardClass, glassBackground } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { isBeingEdited, setCardHidden } from "./shared/card-hidden";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { handleAction, isActionable } from "./shared/actions";
import { activateOnKey } from "./shared/a11y";
import { VisibleTicker } from "./shared/visible-ticker";
import { FrameClock, buildWavePath } from "./shared/wave";
import { formatSpan } from "./shared/formatting";
import {
  fetchTimers,
  formatCountdown,
  nextFinish,
  timerProgress,
  timeButtonLabel, timeButtons, timerRemaining,
  visibleTimers,
  type ListTimer,
} from "./shared/timer-list";
import { localize, type TranslationKey } from "./localize";

// The timers of a `timer_list` entity (Home Assistant 2026.12): a voice
// satellite's "ten minutes for the pasta", each as a row with the time left,
// the wavy progress line the progress card draws, and pause / +1 min / cancel
// (#96). The entity's state is only how many are running, so the card asks
// for the list itself — whenever that count changes, after each of its own
// calls, when a timer reaches zero, and every TIMER_REFRESH_MS while it is on
// screen, since time added by voice changes no state at all. The countdown in
// between is worked out from each timer's finish time.

console.info(
  `%c M3-TIMER-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #5dcaa5; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #5dcaa5; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const BAR_HEIGHT = 24;
const DEFAULT_BAR_WIDTH = 240;

@customElement("m3-timer-card")
export class M3TimerCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  /** Home Assistant sets these on the card, or on its wrapper, while the dashboard is edited. */
  @property({ type: Boolean }) public editMode = false;
  @property({ type: Boolean }) public preview = false;

  @state() private _config?: M3TimerCardConfig;
  private readonly _frameClock = new FrameClock();
  @state() private _timers: ListTimer[] = [];
  @state() private _loaded = false;
  @state() private _failed = false;
  @state() private _now = Date.now();
  @state() private _barWidth = DEFAULT_BAR_WIDTH;
  /** A timer just acted on, shown as busy until the list comes back. */
  @state() private _busy?: string;

  private _phase = 0;
  private _lastFetch = 0;
  private _fetching = false;
  private _fetchedFor?: unknown;
  private _resize?: ResizeObserver;
  private readonly _ticker = new VisibleTicker(this, (now) => this._onTick(now));

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-timer-card-editor"));
    return document.createElement("m3-timer-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3TimerCardConfig {
    const entity = Object.keys(hass?.states ?? {}).find((id) => id.startsWith("timer_list."));
    return { type: "custom:m3-timer-card", ...(entity ? { entity } : {}), glass_background: true };
  }

  public setConfig(config: M3TimerCardConfig): void {
    this._config = { glass_background: true, ...config };
    this._fetchedFor = undefined;
  }

  public getCardSize(): number {
    return 2 + this._timers.length * 2;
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
    this._resize?.disconnect();
    this._resize = undefined;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _entity(): string | undefined {
    return this._config?.entity ?? Object.keys(this.hass?.states ?? {}).find((id) => id.startsWith("timer_list."));
  }

  /** Home Assistant before 2026.12 has no timer lists at all. */
  private get _supported(): boolean {
    return !!this.hass?.services?.timer_list?.get_timers;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, [this._entity]);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    // The entity's state object is replaced whenever its count changes: a
    // timer started, paused, resumed, finished or cancelled. Ask again then.
    const id = this._entity;
    const st = id ? this.hass?.states[id] : undefined;
    if (st && this._supported && st !== this._fetchedFor) {
      this._fetchedFor = st;
      void this._refresh();
    }
    setCardHidden(this, this._hides());
    this._observeBar();
    this._paint(this._animating ? Date.now() : this._now);
  }

  /**
   * `hide_when_empty`: nothing to show, and none while the first answer is on
   * its way, so the card does not flash up. What keeps it from working is said.
   */
  private _hides(): boolean {
    const cfg = this._config;
    const st = this._entity ? this.hass?.states[this._entity] : undefined;
    if (!cfg?.hide_when_empty || isBeingEdited(this)) return false;
    if (visibleTimers(this._timers, this._now, cfg.show_finished !== false).length) return false;
    return this._loaded || (this._supported && !!st && st.state !== "unavailable");
  }

  private _observeBar(): void {
    if (this._resize || typeof ResizeObserver === "undefined") return;
    const list = this.renderRoot.querySelector(".list");
    if (!list) return;
    this._resize = new ResizeObserver(() => {
      const bar = this.renderRoot.querySelector(".bar");
      const w = bar?.getBoundingClientRect().width;
      if (w && Math.abs(w - this._barWidth) > 0.5) this._barWidth = w;
    });
    this._resize.observe(list);
  }

  private async _refresh(): Promise<void> {
    const id = this._entity;
    if (!this.hass || !id || this._fetching) return;
    this._fetching = true;
    this._lastFetch = Date.now();
    try {
      this._timers = await fetchTimers(this.hass, id);
      this._failed = false;
    } catch {
      this._failed = true;
    } finally {
      this._fetching = false;
      this._loaded = true;
      this._busy = undefined;
      // At once, not on the next tick: with nothing running that is up to ten
      // seconds away, and a timer just started stood still until then.
      this._now = Date.now();
      this._syncCadence();
    }
  }

  private get _animating(): boolean {
    const cfg = this._config;
    if (!cfg || cfg.animation === "off" || cfg.wave_style === "flat") return false;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    return this._timers.some((t) => t.status === "active");
  }

  private _syncCadence(): void {
    const running = this._timers.some((t) => t.status === "active");
    this._ticker.setCadence(this._animating ? "frame" : running ? "second" : "ten-seconds");
  }

  private _onTick(now: number): void {
    this._syncCadence();
    if (this._animating) {
      this._phase -= WAVE_PHASE_SPEED * this._frameClock.frames();
      this._paint(now);
    }
    // A timer reaching zero changes the list without a word from the entity
    // until Home Assistant gets there too; a moment after, ask.
    const due = nextFinish(this._timers, this._now);
    const stale = now - this._lastFetch > TIMER_REFRESH_MS;
    if (this._loaded && (stale || (due !== undefined && now > due + 800))) void this._refresh();
    // Only a change of the shown time renders; the wave is drawn by _paint.
    if (this._shownAt(now) !== this._shownAt(this._now)) this._now = now;
  }

  /** What changes with the clock: the running countdowns, and once a second the rest. */
  private _shownAt(now: number): string {
    const running = this._timers.filter((t) => t.status === "active");
    return running.length ? running.map((t) => Math.ceil(timerRemaining(t, now))).join() : String(Math.floor(now / 1000));
  }

  /** Draws each bar at this moment, without rendering the card. */
  private _paint(now: number): void {
    const flat = this._config?.wave_style === "flat";
    const width = this._barWidth;
    const mid = BAR_HEIGHT / 2;
    const available = Math.max(0, width - WAVE_GAP - WAVE_DOT_RADIUS * 2);
    for (const svg of this.renderRoot.querySelectorAll<SVGElement>("svg[data-timer]")) {
      const t = this._timers.find((x) => x.timer_id === svg.dataset.timer);
      const [path, track] = [svg.querySelector<SVGElement>(".wave-active"), svg.querySelector<SVGElement>(".wave-track")];
      if (!t || !path || !track) continue;
      const active = available * timerProgress(t, now);
      const shown = active > 1;
      const from = shown ? active + WAVE_GAP : 0;
      const amplitude = t.status === "active" && !flat ? WAVE_AMPLITUDE : 0;
      path.setAttribute("d", shown ? buildWavePath(0, active, amplitude, WAVE_WAVELENGTH, this._phase, mid) : "");
      track.style.display = width - WAVE_DOT_RADIUS > from ? "" : "none";
      track.setAttribute("x1", String(from));
    }
  }

  private async _act(timer: ListTimer, service: string, data: Record<string, unknown> = {}): Promise<void> {
    const id = this._entity;
    if (!this.hass || !id) return;
    this._busy = timer.timer_id;
    try {
      await this.hass.callService("timer_list", service, { timer_id: timer.timer_id, ...data }, { entity_id: id });
    } catch {
      /* the list as it comes back says what happened */
    }
    await this._refresh();
  }

  private _timerName(t: ListTimer): string {
    if (t.name) return t.name;
    const d = t.created_duration >= 60 ? formatSpan(t.created_duration * 1000, this._language) : formatCountdown(t.created_duration);
    return this._t("timer_unnamed").replace("{d}", d);
  }

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const id = this._entity;
    const st = id ? this.hass.states[id] : undefined;
    const shown = visibleTimers(this._timers, this._now, cfg.show_finished !== false);
    if (this._hides()) return nothing;

    const accent = resolveThemeColor(cfg.color ?? DEFAULT_TIMER_COLOR);
    const done = resolveThemeColor(TIMER_FINISHED_COLOR);
    const active = shown.filter((t) => t.status === "active").length;
    const anyDone = shown.some((t) => t.status === "finished");
    const headerColor = anyDone ? done : accent;
    const well = tintOn(this, headerColor, undefined, active || anyDone ? TINT.strong : TINT.low);
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const vars = buildCssVars({
      "m3p-icon-bg": well,
      "m3p-icon-color": foregroundOn(headerColor, well, 3, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "m3t-accent": accent,
      "m3t-done": done,
      "m3t-accent-fg": foregroundOn(accent, tintOn(this, accent, undefined, TINT.subtle), 3, this),
      "m3t-done-fg": foregroundOn(done, tintOn(this, done, undefined, TINT.medium), 3, this),
      "m3t-on-accent": inkOn(accent, this),
      "m3t-on-paused": inkOn(secondaryTextColorCss || "var(--secondary-text-color)", this),
      "m3t-track": tintBackground("var(--primary-text-color)", undefined, 12),
      "m3t-dot": tintBackground("var(--primary-text-color)", undefined, 70),
    });
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_TIMER_RADIUS, cfg.corners);

    let message: string | undefined;
    if (!this._supported) message = this._t("timer_needs_ha");
    else if (!id || !st) message = this._t("timer_no_entity");
    else if (st.state === "unavailable" || (this._failed && !this._timers.length)) message = this._t("timer_unavailable");
    else if (this._loaded && !shown.length) message = this._t("timer_none");

    const subtitle = message && !shown.length ? message : this._t("timer_summary").replace("{n}", String(active));
    return html`
      <ha-card style=${`${vars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${cfg.show_header === false
            ? nothing
            : renderCardHeader({
                icon: cfg.icon ?? (anyDone ? "mdi:timer-check-outline" : "mdi:timer-outline"),
                name: cfg.name ?? st?.attributes.friendly_name ?? this._t("timer_default_name"),
                subtitle,
                onClick: id && st && isActionable(cfg.tap_action) ? () => handleAction(this, this.hass, cfg.tap_action, id) : undefined,
              })}
          ${shown.length
            ? html`<div class="list">${shown.map((t) => this._renderTimer(t))}</div>`
            : cfg.show_header === false && message
              ? html`<div class="empty">${message}</div>`
              : nothing}
        </div>
      </ha-card>
    `;
  }

  private _renderTimer(t: ListTimer) {
    const cfg = this._config!;
    const remaining = timerRemaining(t, this._now);
    const status = t.status === "finished" ? "timer_finished" : t.status === "paused" ? "timer_paused" : "timer_running";
    const busy = this._busy === t.timer_id;
    const icon = t.status === "finished" ? "mdi:bell-ring-outline" : t.status === "paused" ? "mdi:timer-pause-outline" : "mdi:timer-sand";
    const action = cfg.timer_tap_action;
    const tap = action && isActionable(action) ? () => handleAction(this, this.hass, action, this._entity) : undefined;
    return html`
      <div class="timer ${t.status} ${busy ? "busy" : ""}">
        <div
          class="top m3-no-state ${tap ? "tappable" : ""}"
          role=${tap ? "button" : nothing}
          tabindex=${tap ? "0" : nothing}
          @click=${tap}
          @keydown=${tap ? activateOnKey(tap) : undefined}
        >
          <div class="well" m3-icon><ha-icon icon=${icon}></ha-icon></div>
          <div class="text">
            <div class="name">${this._timerName(t)}</div>
            <div class="meta">${this._t(status)}</div>
          </div>
          <div class="clock" aria-live=${t.status === "finished" ? "polite" : "off"}>
            ${formatCountdown(remaining)}
          </div>
        </div>
        <div class="bar">${this._renderWave(t)}</div>
        ${cfg.show_controls === false ? nothing : this._renderControls(t, busy)}
      </div>
    `;
  }

  private _renderControls(t: ListTimer, busy: boolean) {
    if (t.status === "finished") {
      return html`<div class="controls">
        <button class="chip" ?disabled=${busy} @click=${() => this._act(t, "remove_timer")}>
          <ha-icon icon="mdi:close"></ha-icon><span>${this._t("timer_dismiss")}</span>
        </button>
      </div>`;
    }
    const paused = t.status === "paused";
    return html`<div class="controls">
      <button
        class="round primary"
        ?disabled=${busy}
        aria-label=${this._t(paused ? "timer_resume" : "timer_pause")}
        title=${this._t(paused ? "timer_resume" : "timer_pause")}
        @click=${() => this._act(t, paused ? "unpause_timer" : "pause_timer")}
      >
        <ha-icon icon=${paused ? "mdi:play" : "mdi:pause"}></ha-icon>
      </button>
      ${this._renderTimeButtons(t, busy)}
      <span class="spacer"></span>
      <button
        class="round"
        ?disabled=${busy}
        aria-label=${this._t("timer_cancel")}
        title=${this._t("timer_cancel")}
        @click=${() => this._act(t, "cancel_timer")}
      >
        <ha-icon icon="mdi:close"></ha-icon>
      </button>
    </div>`;
  }

  /** Time on and off. Taking off all that is left would finish the timer, so that button waits. */
  private _renderTimeButtons(t: ListTimer, busy: boolean) {
    const buttons = timeButtons(this._config?.time_buttons, DEFAULT_TIMER_TIME_BUTTONS);
    if (!buttons.length) return nothing;
    const left = timerRemaining(t, this._now);
    return html`<div class="times ${buttons.length > 2 ? "many" : ""}">
      ${buttons.map((m) => {
        const seconds = Math.round(Math.abs(m) * 60);
        const label =
          m === 1
            ? this._t("timer_add_label")
            : this._t(m < 0 ? "timer_subtract_n_label" : "timer_add_n_label").replace("{n}", String(Math.abs(m)));
        return html`<button
          class="chip"
          ?disabled=${busy || (m < 0 && left <= seconds)}
          aria-label=${label}
          @click=${() => this._act(t, m < 0 ? "subtract_time" : "add_time", { duration: seconds })}
        >
          <span>${timeButtonLabel(this._t("timer_add"), m, this._language)}</span>
        </button>`;
      })}
    </div>`;
  }

  /** The progress card's line: a travelling wave up to the progress, then the track. Drawn by _paint. */
  private _renderWave(t: ListTimer) {
    const width = this._barWidth;
    const mid = BAR_HEIGHT / 2;
    const endX = width - WAVE_DOT_RADIUS;
    return svg`<svg data-timer=${t.timer_id} viewBox="0 0 ${width} ${BAR_HEIGHT}" width="100%" height=${BAR_HEIGHT} preserveAspectRatio="none" aria-hidden="true">
      <path class="wave-active" fill="none"></path>
      <line class="wave-track" y1=${mid} x2=${endX} y2=${mid}></line>
      <circle class="wave-dot" cx=${endX} cy=${mid} r=${WAVE_DOT_RADIUS}></circle>
    </svg>`;
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    css`
      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
      }

      .card-inner {
        display: flex;
        flex-direction: column;
        gap: var(--m3-card-gap, 12px);
        padding: var(--m3-group-padding, 12px);
      }

      .list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .timer {
        --m3t-color: var(--m3t-accent);
        --m3t-text: var(--m3t-accent-fg);
        --m3t-on: var(--m3t-on-accent);
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px 14px;
        border-radius: ${RADIUS.row}px;
        background: color-mix(in srgb, var(--m3t-color) 6%, ${glassBackground});
        transition: opacity 0.2s ease;
      }

      .timer.finished {
        --m3t-color: var(--m3t-done);
        --m3t-text: var(--m3t-done-fg);
        background: color-mix(in srgb, var(--m3t-done) 16%, ${glassBackground});
      }

      .timer.paused {
        --m3t-color: var(--m3p-secondary-text, var(--secondary-text-color));
        --m3t-text: var(--m3t-color);
        --m3t-on: var(--m3t-on-paused);
      }

      .timer.busy {
        opacity: 0.6;
      }

      .top {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .top.tappable {
        cursor: pointer;
        border-radius: ${RADIUS.squircle32}px;
        -webkit-tap-highlight-color: transparent;
      }

      .top.tappable:focus-visible {
        outline: 2px solid var(--m3t-color);
        outline-offset: 4px;
      }

      .well {
        flex: none;
        width: 32px;
        height: 32px;
        border-radius: ${RADIUS.squircle32}px;
        display: grid;
        place-items: center;
        background: color-mix(in srgb, var(--m3t-color) 18%, transparent);
        color: var(--m3t-color);
        --mdc-icon-size: 18px;
        --ha-icon-display: flex;
      }

      .timer.paused .well {
        border-radius: 50%;
      }

      .text {
        flex: 1;
        min-width: 0;
      }

      .name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .meta {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      .clock {
        flex: none;
        font-size: calc(28px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        letter-spacing: -0.5px;
        font-variant-numeric: tabular-nums;
        color: var(--m3t-text);
      }

      .bar {
        height: ${BAR_HEIGHT}px;
      }

      .bar svg {
        display: block;
        overflow: visible;
      }

      .wave-active {
        stroke: var(--m3t-color);
        stroke-width: 6px;
        stroke-linecap: round;
      }

      .wave-track {
        stroke: var(--m3t-track);
        stroke-width: 6px;
        stroke-linecap: round;
      }

      .wave-dot {
        fill: var(--m3t-dot);
      }

      .controls {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .times {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        min-width: 0;
      }

      /* Four of them stay on one line of a phone. */
      .times.many {
        gap: 4px;
      }

      .times.many .chip {
        padding: 0 6px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        white-space: nowrap;
      }

      .spacer {
        flex: 1;
      }

      button {
        font-family: inherit;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      button:disabled {
        cursor: default;
      }

      .round {
        flex: none;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        border: none;
        padding: 0;
        display: grid;
        place-items: center;
        background: color-mix(in srgb, var(--m3p-text, var(--primary-text-color)) 8%, transparent);
        color: var(--m3p-text, var(--primary-text-color));
        --mdc-icon-size: 20px;
        --ha-icon-display: flex;
        transition: border-radius 0.2s ease;
      }

      /* ha-icon collapses in a grid cell without a size of its own. */
      .round ha-icon,
      .chip ha-icon,
      .well ha-icon {
        display: flex;
        width: var(--mdc-icon-size);
        height: var(--mdc-icon-size);
      }

      .round.primary {
        border-radius: 16px;
        background: var(--m3t-color);
        color: var(--m3t-on);
      }

      .round:active:not(:disabled) {
        border-radius: 12px;
      }

      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 36px;
        padding: 0 14px;
        border-radius: ${RADIUS.chip}px;
        border: 1px solid rgba(100, 100, 100, 0.35);
        background: none;
        color: var(--m3p-text, var(--primary-text-color));
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 18px;
        --ha-icon-display: flex;
      }

      .chip:active:not(:disabled) {
        background: color-mix(in srgb, var(--m3t-color) 14%, transparent);
      }

      .empty {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
      }

      button:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      @media (prefers-reduced-motion: reduce) {
        .timer,
        .round {
          transition: none;
        }
      }

      /* Half a phone's width. */
      .card-inner {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner .timer {
          padding: 10px;
        }
        .card-inner .top {
          flex-wrap: wrap;
        }
        .card-inner .text {
          flex: 1 1 calc(100% - 52px);
        }
        .card-inner .clock {
          flex: 1 1 100%;
          font-size: calc(26px * (1 + var(--m3-font-scale, 1)) / 2);
        }
        .card-inner .controls {
          gap: 4px;
          justify-content: space-between;
        }
        .card-inner .times {
          gap: 4px;
        }
        .card-inner .spacer {
          display: none;
        }
        .card-inner .round {
          width: 36px;
          height: 36px;
        }
        .card-inner .controls .chip {
          padding: 0 6px;
          font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
          white-space: nowrap;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-timer-card": M3TimerCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-timer-card",
  name: "M3 Timer Card",
  description: "The timers of a timer list (Home Assistant 2026.12), such as a voice assistant's: time left, a wavy progress line, pause, +1 min and cancel.",
  preview: true,
});
