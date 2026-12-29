import { weekStart } from "./shared/week-start";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles, easeFoldHeight, pillChevronStyles, renderPillChevron } from "./shared/fold-arrow";
import { openDropdownMenu } from "./shared/dropdown-menu";
import "./shared/m3-switch";
import type { M3Switch } from "./shared/m3-switch";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3CalendarCardConfig,
  CalendarSourceConfig,
  CalendarView,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_CALENDAR_RADIUS,
  DEFAULT_CALENDAR_ICON,
  CALENDAR_DAYS_AHEAD,
  CALENDAR_DAYS_AHEAD_MIN,
  CALENDAR_DAYS_AHEAD_MAX,
  CALENDAR_REFRESH_MS,
  CALENDAR_PALETTE,
  CALENDAR_SWITCH_RADIUS,
  CALENDAR_SWITCH_PAD,
  CALENDAR_SWITCH_TINT,
  CALENDAR_SWITCH_BTN,
  CALENDAR_SWITCH_BTN_RADIUS,
  CALENDAR_SWITCH_BTN_RADIUS_ACTIVE,
  CALENDAR_DAY_LABEL_SIZE,
  CALENDAR_DAY_DATE_SIZE,
  CALENDAR_ROW_RADIUS,
  CALENDAR_ROW_RADIUS_ACTIVE,
  CALENDAR_ROW_TINT,
  CALENDAR_TIME_COL,
  CALENDAR_TIME_COL_12H,
  CALENDAR_TIME_SIZE,
  CALENDAR_TIME_END_SIZE,
  CALENDAR_BAR_WIDTH,
  CALENDAR_BAR_RADIUS,
  CALENDAR_TITLE_SIZE,
  CALENDAR_LOCATION_SIZE,
  CALENDAR_PAST_OPACITY,
  CALENDAR_RUNNING_TINT,
  CALENDAR_NOW_BADGE_HEIGHT,
  CALENDAR_NOW_BADGE_RADIUS,
  CALENDAR_FONT_SCALE_MIN,
  CALENDAR_FONT_SCALE_MAX,
  CALENDAR_NAV_BTN,
  CALENDAR_NAV_RADIUS,
  CALENDAR_NAV_TINT,
  CALENDAR_MONTH_TITLE_SIZE,
  CALENDAR_WEEKDAY_SIZE,
  CALENDAR_GRID_GAP,
  CALENDAR_CELL_NUM_SIZE,
  CALENDAR_DOT_SIZE,
  CALENDAR_DOTS_MAX,
  CALENDAR_TODAY_TINT,
  CALENDAR_TODAY_RADIUS,
  CALENDAR_SELECTED_RADIUS,
  CALENDAR_ADJACENT_OPACITY,
  CALENDAR_DAY_ROW_HEIGHT,
  CALENDAR_DAY_ROW_RADIUS,
  resolveCornerRadius,
} from "./const";
import { resolveThemeColor, buildCssVars, resolveCommonColors, tintOn, inkOn, tintInk, foregroundColor } from "./shared/color-config";
import { glassCardStyles, glassCardClass } from "./shared/glass-card";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { stopSwipe } from "./shared/swipe";
import { isReducedMotion, shouldAnimate, STANDARD_EASING } from "./shared/animation";
import { activateOnKey } from "./shared/a11y";
import { VisibleTicker } from "./shared/visible-ticker";
import {
  fetchCalendarEvents,
  clearCalendarCache,
  startOfDay,
  addDays,
  sameDay,
  occursOn,
  isRunning,
  isPast,
  daysSpanned,
  dayIndexOf,
  type CalendarEvent,
} from "./shared/ha-calendar";
import { localize, type TranslationKey, localizeCount } from "./localize";
import { hassChangeMatters, listEntities } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { allDayOver, resolveLabel, titlePasses } from "./shared/calendar-source";
import { errorReason } from "./shared/error-text";
import { pickEntities } from "./shared/stub-entity";

console.info(
  `%c M3-CALENDAR-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const EASING = unsafeCSS(STANDARD_EASING);
const DAY_MS = 86400000;

interface ResolvedCalendar {
  entity: string;
  name: string;
  color: string;
  textColor: string | undefined;
  available: boolean;
  source: CalendarSourceConfig;
}

/** The new-event form (#109). */
interface EventDraft {
  summary: string;
  calendar: string;
  allDay: boolean;
  date: string;
  start: string;
  end: string;
  saving?: boolean;
  error?: string;
}

/** Home Assistant's CalendarEntityFeature.CREATE_EVENT. */
const CALENDAR_CREATE_EVENT = 1;

/** One day's worth of the agenda. */
interface DayGroup {
  day: Date;
  events: CalendarEvent[];
}

function hiddenKey(config: M3CalendarCardConfig): string {
  const ids = (config.entities ?? []).map((e) => (typeof e === "string" ? e : e.entity));
  return `m3-calendar-hidden:${ids.join(",")}`;
}

function readHidden(config: M3CalendarCardConfig): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(hiddenKey(config)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

@customElement("m3-calendar-card")
export class M3CalendarCard extends TemplatedCard(LitElement) implements LovelaceCard {
  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-calendar-folded", () => false);

  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3CalendarCardConfig;
  @state() private _events: CalendarEvent[] = [];
  @state() private _failed: string[] = [];
  @state() private _loading = false;
  @state() private _view: CalendarView = "agenda";
  /** First of the month the grid is showing. */
  @state() private _monthAnchor = startOfDay(new Date());
  @state() private _selectedDay?: Date;
  @state() private _dialogEvent?: CalendarEvent;
  @state() private _dialogClosing = false;
  /** Calendars switched off with the filter chips (#109), remembered per device. */
  @state() private _hidden = new Set<string>();
  /** The new-event form (#109), while it is open. */
  @state() private _draft?: EventDraft;
  /** The list of calendars in the new-event form is open. */
  @state() private _pickingCalendar = false;
  /** Advanced by the minute ticker, so "now" is never stale on screen. */
  @state() private _now = Date.now();

  private _ticker?: VisibleTicker;
  private _lastFetch = 0;
  /** Guards against an older response landing after a newer one. */
  private _fetchToken = 0;
  private _dialogTimer?: number;

  public static getStubConfig(hass: HomeAssistant): M3CalendarCardConfig {
    const calendars = pickEntities(hass, { domains: ["calendar"], count: 4 });
    return {
      type: "custom:m3-calendar-card",
      entities: calendars,
      view: "agenda",
      glass_background: true,
    };
  }

  public setConfig(config: M3CalendarCardConfig): void {
    this._fold.configure(config, foldKey(config));
    if (!config?.entities?.length) return this.askFor("entity");
    this._config = { glass_background: true, animation: "auto", ...config };
    this._hidden = new Set(config.show_calendar_filter ? readHidden(config) : []);
    this._view = config.view ?? "agenda";
    this._monthAnchor = this._firstOfMonth(new Date());
  }

  public getCardSize(): number {
    return this._view === "month" ? 8 : 6;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: "full", rows: "auto", min_rows: 4 };
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-calendar-card-editor"));
    return document.createElement("m3-calendar-card-editor") as unknown as LovelaceCardEditor;
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const labels = (this._config?.entities ?? []).flatMap((e) =>
      typeof e !== "string" && e.label && /^[a-z_]+\.[a-z0-9_]+$/.test(e.label) ? [e.label] : [],
    );
    return hassChangeMatters(changed, this.hass, [...listEntities(this._config?.entities), ...labels]);
  }

  // ---- Lifecycle ------------------------------------------------------------

  public connectedCallback(): void {
    super.connectedCallback();
    // One minute is enough for both jobs this card has on a timer: moving the
    // "now" line — which decides the running badge and what counts as past —
    // and noticing that the five-minute refetch is due. It also stops entirely
    // while the card is off screen or the tab is in the background.
    this._ticker = new VisibleTicker(this, (now) => this._tick(now));
    this._ticker.connect();
    this._ticker.setCadence("minute");
    void this._load();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ticker?.disconnect();
    this._ticker = undefined;
    window.clearTimeout(this._dialogTimer);
    // Its timer would have ended this; left set, the same event never opens again.
    this._dialogEvent = undefined;
    this._dialogClosing = false;
  }

  /** What had the focus before a dialog opened, to hand it back to. */
  private _focusBefore?: HTMLElement;

  /**
   * Both dialogs are native modal ones: in the top layer, so a tall agenda
   * cannot put them off screen (#115), with the keyboard kept inside. Their
   * element comes and goes with the template, so opening it and giving the
   * focus back are done here.
   */
  private _syncDialog(): void {
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>("dialog.scrim");
    if (dialog && !dialog.open && dialog.isConnected) {
      this._focusBefore = (this.shadowRoot?.activeElement as HTMLElement | null) ?? undefined;
      dialog.showModal();
    } else if (!dialog && this._focusBefore) {
      this._focusBefore.focus({ preventScroll: true });
      this._focusBefore = undefined;
    }
  }

  private _tick(now: number): void {
    // Only assign when the minute actually changed, so an off-by-a-second tick
    // does not cost a render.
    if (Math.floor(now / 60000) !== Math.floor(this._now / 60000)) this._now = now;
    if (now - this._lastFetch >= CALENDAR_REFRESH_MS) void this._load();
  }

  /** The card's height before a tap changed what it lists. */
  private _heightBefore?: number;

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated && ["_view", "_hidden", "_selectedDay", "_monthAnchor"].some((k) => changed.has(k))) {
      this._heightBefore = this.renderRoot.querySelector<HTMLElement>(".card-inner")?.offsetHeight;
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has("_dialogEvent") || changed.has("_draft")) {
      this._syncDialog();
    }
    if (this._heightBefore !== undefined) {
      easeFoldHeight(this.renderRoot.querySelector<HTMLElement>(".card-inner"), this._heightBefore, shouldAnimate(this._config?.animation));
      this._heightBefore = undefined;
    }
    if (changed.has("_config") || changed.has("_view") || changed.has("_monthAnchor")) {
      void this._load();
    }
    // A calendar entity's state flipping means something changed in it; the
    // cache would otherwise hand back the old window for up to five minutes.
    const previous = changed.get("hass") as HomeAssistant | undefined;
    if (previous && this.hass) {
      for (const id of this._calendars().map((c) => c.entity)) {
        if (previous.states[id] !== this.hass.states[id]) {
          clearCalendarCache();
          void this._load();
          break;
        }
      }
    }
  }

  // ---- Data -----------------------------------------------------------------

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _calendars(): ResolvedCalendar[] {
    const list = this._config?.entities ?? [];
    return list.map((item, index) => {
      const cfg: CalendarSourceConfig = typeof item === "string" ? { entity: item } : item;
      const st = this.hass?.states[cfg.entity];
      return {
        entity: cfg.entity,
        name: cfg.name ?? (st?.attributes?.friendly_name as string) ?? cfg.entity,
        color: resolveThemeColor(cfg.color ?? CALENDAR_PALETTE[index % CALENDAR_PALETTE.length]),
        textColor: cfg.text_color ? resolveThemeColor(cfg.text_color) : undefined,
        available: !!st && st.state !== "unavailable",
        source: cfg,
      };
    });
  }

  /** The events' own scale; without one they follow the theme's `m3-font-scale`. */
  private get _fontScale(): number | undefined {
    const set = this._config?.font_scale;
    const f = Number(set);
    if (set === undefined || set === null || !Number.isFinite(f) || f <= 0) return undefined;
    return Math.min(CALENDAR_FONT_SCALE_MAX, Math.max(CALENDAR_FONT_SCALE_MIN, f));
  }

  private _calendarOf(calendarId: string): ResolvedCalendar | undefined {
    return this._calendars().find((c) => c.entity === calendarId);
  }

  /** The events of the calendars not switched off with the filter chips. */
  private get _shown(): CalendarEvent[] {
    return this._hidden.size ? this._events.filter((e) => !this._hidden.has(e.calendarId)) : this._events;
  }

  private _toggleCalendar(entity: string): void {
    const next = new Set(this._hidden);
    if (next.has(entity)) next.delete(entity);
    else next.add(entity);
    this._hidden = next;
    try {
      localStorage.setItem(hiddenKey(this._config!), JSON.stringify([...next]));
    } catch {
      // Private mode: the choice lasts until the page reloads.
    }
  }

  /** Calendars that take new events: the integration supports it and the calendar is shown. */
  private _writable(): ResolvedCalendar[] {
    return this._calendars().filter((c) => {
      const features = Number(this.hass?.states[c.entity]?.attributes?.supported_features ?? 0);
      return c.available && (features & CALENDAR_CREATE_EVENT) !== 0;
    });
  }

  private _openDraft(day?: Date): void {
    const writable = this._writable();
    if (!writable.length) return;
    const now = new Date(this._now);
    const base = day ?? now;
    const startHour = day && !sameDay(day, now) ? 9 : Math.min(22, now.getHours() + 1);
    this._draft = {
      summary: "",
      calendar: writable.find((c) => !this._hidden.has(c.entity))?.entity ?? writable[0].entity,
      allDay: false,
      date: isoDate(base),
      start: `${pad2(startHour)}:00`,
      end: `${pad2(startHour + 1)}:00`,
    };
  }

  private async _saveDraft(): Promise<void> {
    const d = this._draft;
    if (!d || !this.hass || !d.summary.trim() || d.saving) return;
    const data: Record<string, unknown> = { summary: d.summary.trim() };
    if (d.allDay) {
      const next = new Date(`${d.date}T12:00`);
      next.setDate(next.getDate() + 1);
      data.start_date = d.date;
      data.end_date = isoDate(next);
    } else {
      if (d.end <= d.start) {
        this._draft = { ...d, error: this._t("calendar_add_error_time") };
        return;
      }
      data.start_date_time = `${d.date} ${d.start}:00`;
      data.end_date_time = `${d.date} ${d.end}:00`;
    }
    this._draft = { ...d, saving: true, error: undefined };
    try {
      await this.hass.callService("calendar", "create_event", data, { entity_id: d.calendar });
      this._draft = undefined;
      this._lastFetch = 0;
      void this._load();
    } catch (e) {
      this._draft = { ...d, saving: false, error: errorReason(e, this._language) };
    }
  }

  private _colorOf(calendarId: string): string {
    return this._calendars().find((c) => c.entity === calendarId)?.color ?? "#888780";
  }

  private _range(): { start: Date; end: Date } {
    if (this._view === "month") {
      // Padded to whole weeks, because the grid draws the neighbouring months'
      // days and they need their dots too.
      const first = this._firstOfMonth(this._monthAnchor);
      const start = addDays(first, -((first.getDay() - this._weekStart() + 7) % 7) - 7);
      const end = addDays(start, 7 * 7);
      return { start, end };
    }
    const start = startOfDay(new Date());
    const days = Math.min(
      CALENDAR_DAYS_AHEAD_MAX,
      Math.max(CALENDAR_DAYS_AHEAD_MIN, this._config?.days_ahead ?? CALENDAR_DAYS_AHEAD),
    );
    return { start, end: addDays(start, days) };
  }

  private async _load(): Promise<void> {
    const hass = this.hass;
    const calendars = this._calendars();
    if (!hass || calendars.length === 0) return;
    const token = ++this._fetchToken;
    this._loading = this._events.length === 0;
    this._lastFetch = Date.now();
    const { start, end } = this._range();
    const result = await fetchCalendarEvents(
      hass,
      calendars.map((c) => c.entity),
      start,
      end,
    );
    if (token !== this._fetchToken) return;
    // A calendar's title filter (#109) applies once, at the source.
    const sources = new Map(calendars.map((c) => [c.entity, c.source]));
    this._events = result.events.filter((e) => {
      const src = sources.get(e.calendarId);
      return !src || titlePasses(e.summary, src.include, src.exclude);
    });
    this._failed = result.failed;
    this._loading = false;
  }

  // ---- Formatting -----------------------------------------------------------

  private get _use12h(): boolean {
    const fmt = (this.hass?.locale as { time_format?: string } | undefined)?.time_format;
    if (fmt === "12") return true;
    if (fmt === "24") return false;
    // "language" and "system" both mean "ask the locale".
    return !!new Intl.DateTimeFormat(this._language, { hour: "numeric" })
      .formatToParts(new Date())
      .find((p) => p.type === "dayPeriod");
  }

  private _time(d: Date): string {
    return new Intl.DateTimeFormat(this._language, {
      hour: this._use12h ? "numeric" : "2-digit",
      minute: "2-digit",
      hour12: this._use12h,
    }).format(d);
  }

  private _dayDate(d: Date): string {
    return new Intl.DateTimeFormat(this._language, { day: "numeric", month: "short" }).format(d);
  }

  private _weekday(d: Date): string {
    return new Intl.DateTimeFormat(this._language, { weekday: "long" }).format(d);
  }

  private _monthTitle(d: Date): string {
    return new Intl.DateTimeFormat(this._language, { month: "long", year: "numeric" }).format(d);
  }

  private _dayLabel(d: Date): string {
    const today = new Date(this._now);
    if (sameDay(d, today)) return this._t("calendar_today");
    if (sameDay(d, addDays(today, 1))) return this._t("calendar_tomorrow");
    return this._weekday(d);
  }

  /** "in 2 hrs" / "in 20 min", for the header chip. */
  private _relative(d: Date): string {
    const diff = d.getTime() - this._now;
    const rtf = new Intl.RelativeTimeFormat(this._language, { numeric: "auto" });
    const minutes = Math.round(diff / 60000);
    if (Math.abs(minutes) < 60) return rtf.format(minutes, "minute");
    const hours = Math.round(diff / 3600000);
    if (Math.abs(hours) < 24) return rtf.format(hours, "hour");
    return rtf.format(Math.round(diff / DAY_MS), "day");
  }

  private _weekStart(): number {
    return weekStart(this.hass, this._language);
  }

  private _firstOfMonth(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }

  // ---- Grouping -------------------------------------------------------------

  /**
   * The agenda, day by day. A multi-day event appears under every day it
   * touches rather than only its first, because "Tuesday" showing nothing while
   * a three-day trip is running would be wrong.
   */
  private _agenda(): { groups: DayGroup[]; hidden: number } {
    const cfg = this._config;
    const { start, end } = this._range();
    const now = new Date(this._now);
    const groups: DayGroup[] = [];

    for (let day = new Date(start); day < end; day = addDays(day, 1)) {
      const events = this._shown
        .filter((e) => occursOn(e, day) && !this._allDayOver(e, day, now))
        .filter((e) => {
          if (!cfg?.hide_past_today) return true;
          return !(sameDay(day, now) && isPast(e, now));
        })
        .sort((a, b) => {
          if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
          return a.start.getTime() - b.start.getTime();
        });
      if (events.length) groups.push({ day: new Date(day), events });
    }

    const limit = cfg?.max_events ?? 0;
    if (limit <= 0) return { groups, hidden: 0 };

    let kept = 0;
    const trimmed: DayGroup[] = [];
    for (const group of groups) {
      if (kept >= limit) break;
      const slice = group.events.slice(0, limit - kept);
      kept += slice.length;
      trimmed.push({ day: group.day, events: slice });
    }
    const total = groups.reduce((n, g) => n + g.events.length, 0);
    return { groups: trimmed, hidden: Math.max(0, total - kept) };
  }

  /** Today's all-day event past its calendar's `all_day_until` (#109). */
  private _allDayOver(event: CalendarEvent, day: Date, now: Date): boolean {
    return allDayOver(event, day, now, this._calendarOf(event.calendarId)?.source.all_day_until);
  }

  /** The calendar's marker before a title (#108), or nothing. */
  private _label(calendar: ResolvedCalendar | undefined): TemplateResult | typeof nothing {
    const label = resolveLabel(calendar?.source.label, this.hass?.states);
    if (!label) return nothing;
    if (label.kind === "icon") return html`<ha-icon class="label" icon=${label.icon}></ha-icon>`;
    if (label.kind === "picture") return html`<img class="label pic" src=${label.url} alt=${label.alt} />`;
    return html`<span class="label">${label.text}</span>`;
  }

  private _eventsOn(day: Date): CalendarEvent[] {
    const now = new Date(this._now);
    return this._shown
      .filter((e) => occursOn(e, day) && !this._allDayOver(e, day, now))
      .sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return a.start.getTime() - b.start.getTime();
      });
  }

  private _nextEvent(): CalendarEvent | undefined {
    return this._shown.find((e) => e.start.getTime() > this._now);
  }

  // ---- Interaction ----------------------------------------------------------

  private _setView(view: CalendarView): void {
    if (this._view === view) return;
    this._view = view;
    if (view === "month") this._monthAnchor = this._firstOfMonth(new Date(this._now));
  }

  private _shiftMonth(delta: number): void {
    const a = this._monthAnchor;
    this._monthAnchor = new Date(a.getFullYear(), a.getMonth() + delta, 1);
    this._selectedDay = undefined;
  }

  private _openEvent(event: CalendarEvent): void {
    const action = this._config?.tap_action ?? "detail";
    if (action === "none") return;
    if (action === "more-info") {
      openEntityDetail(this, event.calendarId);
      return;
    }
    if (action === "navigate") {
      this._navigate();
      return;
    }
    this._dialogClosing = false;
    this._dialogEvent = event;
  }

  private _closeDialog = (): void => {
    if (!this._dialogEvent) return;
    this._dialogClosing = true;
    window.clearTimeout(this._dialogTimer);
    // The closing animation's length; with animation off or reduced motion
    // there is none to wait for.
    const wait = shouldAnimate(this._config?.animation) && !isReducedMotion() ? 220 : 0;
    this._dialogTimer = window.setTimeout(() => {
      this._dialogEvent = undefined;
      this._dialogClosing = false;
    }, wait);
  };

  private _navigate(): void {
    const path = this._config?.navigation_path ?? "/calendar";
    history.pushState(null, "", path);
    this.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true }));
  }

  // ---- Render ---------------------------------------------------------------

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;

    const accent = resolveThemeColor(cfg.accent_color ?? CALENDAR_PALETTE[0]);
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(cfg.radius ?? DEFAULT_CALENDAR_RADIUS, cfg.corners);
    const iconBg = tintOn(this, accent, undefined, CALENDAR_TODAY_TINT);

    const cssVars = buildCssVars({
      "m3c-accent": accent,
      // The accent as text: on the card, and on the today/icon tint.
      "m3c-accent-fg": tintInk(this, accent, undefined, CALENDAR_TODAY_TINT),
      "m3c-ink": inkOn(accent, this),
      "m3c-icon-bg": iconBg,
      "m3c-text": textColorCss,
      "m3c-secondary": secondaryTextColorCss,
      "m3c-switch-tint": tintOn(this, accent, undefined, CALENDAR_SWITCH_TINT),
      "m3c-nav-tint": tintOn(this, accent, undefined, CALENDAR_NAV_TINT),
      "m3c-today-tint": tintOn(this, accent, undefined, CALENDAR_TODAY_TINT),
      // A 12-hour locale needs room for "10:30 AM"; the 24-hour column would
      // wrap it onto two lines, which is what it did before this existed.
      // The time column grows with the text in it.
      "m3c-time-col": `calc(${this._use12h ? CALENDAR_TIME_COL_12H : CALENDAR_TIME_COL}px * ${this._fontScale ?? "var(--m3-font-scale, 1)"})`,
      "m3c-scale": this._fontScale === undefined ? undefined : String(this._fontScale),
    });

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${
            shouldAnimate(cfg.animation) ? "" : "no-animations"
          }"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${renderCardHeader({
            icon: cfg.icon ?? DEFAULT_CALENDAR_ICON,
            name: cfg.name ?? this._t("calendar_default_name"),
            subtitle: this._subtitle(),
            right: this._fold.right(this._renderHeaderRight(), String(cfg.name ?? this._t("calendar_default_name"))),
          })}
          ${this._fold.folded
            ? nothing
            : html`
          ${this._failed.length ? html`<div class="warn">${this._failedText()}</div>` : nothing}
          ${this._renderFilter()}
          ${this._view === "month" ? this._renderMonth() : this._renderAgenda()}
              `}
          ${this._renderDialog()} ${this._renderDraft()}
        </div>
      </ha-card>
    `;
  }

  private _subtitle(): string {
    if (this._view === "month") return this._monthTitle(this._monthAnchor);
    const today = this._eventsOn(new Date(this._now));
    if (today.length === 0) {
      const next = this._nextEvent();
      return next
        ? this._t("calendar_next").replace("{t}", this._relative(next.start))
        : this._t("calendar_no_events_today");
    }
    if (today.length === 1) return this._t("calendar_one_event_today");
    return this._t("calendar_events_today").replace("{n}", String(today.length));
  }

  private _failedText(): string {
    return this._failed.length === 1
      ? this._t("calendar_unavailable")
      : localizeCount("calendar_unavailable_many", this._failed.length, this._language);
  }

  private _renderHeaderRight(): TemplateResult | undefined {
    const cfg = this._config;
    if (!cfg) return undefined;
    const chip = cfg.show_next_chip ? this._nextEvent() : undefined;
    const showSwitch = cfg.show_view_switch ?? true;
    const add = cfg.show_add_event && this._writable().length > 0;
    if (!chip && !showSwitch && !add) return undefined;

    return html`
      <div class="header-right">
        ${add
          ? html`<button class="add-btn m3-target" aria-label=${this._t("calendar_add")} title=${this._t("calendar_add")}
              @click=${() => this._openDraft(this._view === "month" ? this._selectedDay : undefined)}>
              <ha-icon icon="mdi:plus"></ha-icon>
            </button>`
          : nothing}
        ${chip
          ? html`
              <span class="next-chip">
                <ha-icon icon="mdi:clock-outline"></ha-icon>
                <span>${chip.summary}</span>
                <span class="next-when">${this._relative(chip.start)}</span>
              </span>
            `
          : nothing}
        ${showSwitch
          ? html`
              <div class="view-switch" role="group">
                ${(["agenda", "month"] as CalendarView[]).map((view) => {
                  const onTap = (): void => this._setView(view);
                  return html`
                    <button
                      class="view-btn ${this._view === view ? "active" : ""}"
                      aria-pressed=${this._view === view ? "true" : "false"}
                      @click=${onTap}
                      @keydown=${activateOnKey(onTap)}
                    >
                      ${this._t(view === "agenda" ? "calendar_agenda" : "calendar_month")}
                    </button>
                  `;
                })}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  /** One chip per calendar, to switch it off and on (#109). */
  private _renderFilter(): TemplateResult | typeof nothing {
    if (!this._config?.show_calendar_filter) return nothing;
    const calendars = this._calendars();
    if (calendars.length < 2) return nothing;
    return html`
      <div class="cal-filter swiper" role="group" aria-label=${this._t("calendar_filter")} @touchstart=${stopSwipe} @touchmove=${stopSwipe} @touchend=${stopSwipe}>
        ${calendars.map((c) => {
          const on = !this._hidden.has(c.entity);
          return html`<button class="cal-chip ${on ? "on" : ""}" aria-pressed=${on ? "true" : "false"} style=${`--chip-color: ${c.color};`}
            @click=${() => this._toggleCalendar(c.entity)}>
            <span class="dot"></span><span>${c.name}</span>
          </button>`;
        })}
      </div>
    `;
  }

  /** The new-event form (#109): title, calendar, day, all-day or a time. */
  private _renderDraft(): TemplateResult | typeof nothing {
    const d = this._draft;
    if (!d) return nothing;
    const writable = this._writable();
    const calendar = writable.find((c) => c.entity === d.calendar)?.name ?? "—";
    const set = (patch: Partial<EventDraft>): void => {
      this._draft = { ...this._draft!, ...patch, error: undefined };
    };
    const val = (e: Event): string => (e.target as HTMLInputElement).value;
    return html`
      <dialog class="scrim" aria-label=${this._t("calendar_add")} @click=${() => (this._draft = undefined)}
        @cancel=${(e: Event) => { e.preventDefault(); this._draft = undefined; }}>
        <div class="sheet" @click=${(e: Event) => e.stopPropagation()}>
          <div class="sheet-head">
            <span class="sheet-title">${this._t("calendar_add")}</span>
            <button class="sheet-close" aria-label=${this._t("calendar_close")} @click=${() => (this._draft = undefined)}>
              <ha-icon icon="mdi:close"></ha-icon>
            </button>
          </div>
          <input class="field" type="text" .value=${d.summary} placeholder=${this._t("calendar_add_title")} aria-label=${this._t("calendar_add_title")}
            @input=${(e: Event) => set({ summary: val(e) })}
            autofocus
            @keydown=${(e: KeyboardEvent) => {
              if (e.key !== "Enter") return;
              // The form closes and the focus goes back to the + button, which
              // the same press would open again.
              e.preventDefault();
              void this._saveDraft();
            }} />
          ${writable.length > 1
            ? html`<button
                class="field pick"
                type="button"
                aria-haspopup="listbox"
                aria-expanded=${this._pickingCalendar ? "true" : "false"}
                aria-label=${`${this._t("calendar_add_calendar")}: ${calendar}`}
                @click=${(e: Event) => {
                  this._pickingCalendar = true;
                  openDropdownMenu({
                    anchor: e.currentTarget as HTMLElement,
                    label: this._t("calendar_add_calendar"),
                    items: writable.map((c) => ({ value: c.entity, label: c.name, selected: c.entity === d.calendar })),
                    onSelect: (value) => set({ calendar: value }),
                    onClose: () => (this._pickingCalendar = false),
                  });
                }}
              >
                <span>${calendar}</span>${renderPillChevron(!this._pickingCalendar)}
              </button>`
            : nothing}
          <div class="field-row">
            <input class="field" type="date" .value=${d.date} aria-label=${this._t("calendar_add_date")} @change=${(e: Event) => set({ date: val(e) })} />
            <div class="all-day-toggle">
              <span @click=${() => set({ allDay: !d.allDay })}>${this._t("calendar_add_all_day")}</span>
              <m3-switch
                .label=${this._t("calendar_add_all_day")}
                .checked=${d.allDay}
                @change=${(e: Event) => set({ allDay: (e.target as M3Switch).checked })}
              ></m3-switch>
            </div>
          </div>
          ${d.allDay
            ? nothing
            : html`<div class="field-row">
                <input class="field" type="time" .value=${d.start} aria-label=${this._t("calendar_add_start")} @change=${(e: Event) => set({ start: val(e) })} />
                <span class="dash">–</span>
                <input class="field" type="time" .value=${d.end} aria-label=${this._t("calendar_add_end")} @change=${(e: Event) => set({ end: val(e) })} />
              </div>`}
          ${d.error ? html`<div class="field-error" role="alert">${d.error}</div>` : nothing}
          <div class="sheet-actions">
            <button class="sheet-btn primary" ?disabled=${!d.summary.trim() || d.saving} @click=${() => void this._saveDraft()}>
              ${this._t("calendar_add_save")}
            </button>
            <button class="sheet-btn" @click=${() => (this._draft = undefined)}>${this._t("calendar_close")}</button>
          </div>
        </div>
      </dialog>
    `;
  }

  // ---- Agenda ---------------------------------------------------------------

  private _renderAgenda(): TemplateResult {
    const { groups, hidden } = this._agenda();
    if (groups.length === 0) {
      const days = this._config?.days_ahead ?? CALENDAR_DAYS_AHEAD;
      return html`
        <div class="empty">
          ${this._loading
            ? this._t("calendar_loading")
            : this._t("calendar_empty").replace("{n}", String(days))}
        </div>
      `;
    }

    return html`
      <div class="agenda">
        ${groups.map(
          (group, index) => html`
            <div class="day-head ${index === 0 ? "first" : ""}">
              <span class="day-label ${sameDay(group.day, new Date(this._now)) ? "today" : ""}">
                ${this._dayLabel(group.day)}
              </span>
              <span class="day-date">${this._dayDate(group.day)}</span>
            </div>
            ${group.events.map((event) => this._renderEventRow(event, group.day))}
          `,
        )}
        ${hidden > 0
          ? html`<div class="more">${this._t("calendar_more").replace("{n}", String(hidden))}</div>`
          : nothing}
      </div>
    `;
  }

  private _renderEventRow(event: CalendarEvent, day: Date): TemplateResult {
    const calendar = this._calendarOf(event.calendarId);
    const color = calendar?.color ?? this._colorOf(event.calendarId);
    const now = new Date(this._now);
    const running = isRunning(event, now);
    const past = isPast(event, now);
    const span = daysSpanned(event);
    const calendarName = this._config?.show_calendar_name ? calendar?.name : undefined;
    const subParts = [
      span > 1
        ? this._t("calendar_day_of").replace("{n}", String(dayIndexOf(event, day))).replace("{m}", String(span))
        : event.location,
      calendarName,
    ].filter(Boolean);
    const onTap = (): void => this._openEvent(event);
    const compact = event.allDay && this._config?.all_day_style === "compact";

    return html`
      <div
        class="event ${past ? "past" : ""} ${running ? "running" : ""} ${compact ? "compact" : ""}"
        style=${buildCssVars({
          "m3c-bar": color,
          "m3c-bar-fg": foregroundColor(this, color, 3),
          "m3c-bar-text": foregroundColor(this, color),
          "m3c-run-tint": running ? tintOn(this, color, undefined, CALENDAR_RUNNING_TINT) : undefined,
          "m3c-run-ink": running ? inkOn(color, this) : undefined,
          "m3c-title": calendar?.textColor,
        })}
        role="button"
        tabindex="0"
        @click=${onTap}
        @keydown=${activateOnKey(onTap)}
      >
        <div class="time" ?hidden=${compact}>
          ${event.allDay
            ? html`<span class="all-day">${this._t("calendar_all_day")}</span>`
            : html`
                <span class="time-start">${this._time(event.start)}</span>
                <span class="time-end">${this._time(event.end)}</span>
              `}
        </div>
        <span class="bar"></span>
        <div class="body">
          <div class="title">${this._label(calendar)}${event.summary}</div>
          ${subParts.length && !compact ? html`<div class="sub">${subParts.join(" · ")}</div>` : nothing}
        </div>
        ${running ? html`<span class="now-badge">${this._t("calendar_now")}</span>` : nothing}
      </div>
    `;
  }

  // ---- Month ----------------------------------------------------------------

  private _renderMonth(): TemplateResult {
    const anchor = this._monthAnchor;
    const first = this._firstOfMonth(anchor);
    const weekStart = this._weekStart();
    const lead = (first.getDay() - weekStart + 7) % 7;
    const gridStart = addDays(first, -lead);
    const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
    const cells = Math.ceil((lead + daysInMonth) / 7) * 7;
    const today = new Date(this._now);
    const showAdjacent = this._config?.show_adjacent_days ?? true;

    const weekdays = Array.from({ length: 7 }, (_, i) =>
      new Intl.DateTimeFormat(this._language, { weekday: "short" }).format(
        addDays(gridStart, i),
      ),
    );

    const onTitle = (): void => {
      this._monthAnchor = this._firstOfMonth(today);
      this._selectedDay = undefined;
    };

    return html`
      <div class="month">
        <div class="month-head">
          <button
            class="nav"
            aria-label=${this._t("calendar_prev_month")}
            @click=${() => this._shiftMonth(-1)}
          >
            <ha-icon icon="mdi:chevron-left"></ha-icon>
          </button>
          <button
            class="month-title m3-no-state"
            aria-label=${this._t("calendar_back_to_today")}
            @click=${onTitle}
            @keydown=${activateOnKey(onTitle)}
          >
            ${this._monthTitle(anchor)}
          </button>
          <button
            class="nav"
            aria-label=${this._t("calendar_next_month")}
            @click=${() => this._shiftMonth(1)}
          >
            <ha-icon icon="mdi:chevron-right"></ha-icon>
          </button>
        </div>

        <div class="weekdays">
          ${weekdays.map((w) => html`<span>${w}</span>`)}
        </div>

        <div class="grid">
          ${Array.from({ length: cells }, (_, i) => {
            const day = addDays(gridStart, i);
            const adjacent = day.getMonth() !== anchor.getMonth();
            if (adjacent && !showAdjacent) return html`<span class="cell empty-cell"></span>`;
            const events = this._eventsOn(day);
            const isToday = sameDay(day, today);
            const selected = this._selectedDay && sameDay(day, this._selectedDay);
            const dots = events.slice(0, CALENDAR_DOTS_MAX);
            const overflow = events.length > CALENDAR_DOTS_MAX;
            const onTap = (): void => {
              this._selectedDay = selected ? undefined : day;
            };
            return html`
              <button
                class="cell ${adjacent ? "adjacent" : ""} ${isToday ? "today" : ""} ${
                  selected ? "selected" : ""
                }"
                aria-pressed=${selected ? "true" : "false"}
                @click=${onTap}
                @keydown=${activateOnKey(onTap)}
              >
                <span class="num">${day.getDate()}</span>
                <span class="dots">
                  ${dots.map((event, index) =>
                    index === CALENDAR_DOTS_MAX - 1 && overflow
                      ? html`<span class="plus">+</span>`
                      : html`<span
                          class="dot"
                          style=${`background: ${this._colorOf(event.calendarId)};`}
                        ></span>`,
                  )}
                </span>
              </button>
            `;
          })}
        </div>

        ${this._selectedDay ? this._renderSelectedDay(this._selectedDay) : nothing}
      </div>
    `;
  }

  private _renderSelectedDay(day: Date): TemplateResult {
    const events = this._eventsOn(day);
    if (events.length === 0) {
      return html`<div class="empty small">${this._t("calendar_empty_day")}</div>`;
    }
    return html`
      <div class="day-list">
        ${events.map((event) => {
          const onTap = (): void => this._openEvent(event);
          const calendar = this._calendarOf(event.calendarId);
          const time = event.allDay ? this._t("calendar_all_day") : this._time(event.start);
          return html`
            <div
              class="day-row"
              style=${buildCssVars({
                "m3c-bar": calendar?.color ?? this._colorOf(event.calendarId),
                "m3c-bar-fg": foregroundColor(this, calendar?.color ?? this._colorOf(event.calendarId), 3),
                "m3c-title": calendar?.textColor,
              })}
              role="button"
              tabindex="0"
              @click=${onTap}
              @keydown=${activateOnKey(onTap)}
            >
              <span class="bar"></span>
              <span class="day-row-title">${this._label(calendar)}${event.summary}</span>
              <span class="day-row-time">
                ${this._config?.show_calendar_name && calendar ? `${calendar.name} · ${time}` : time}
              </span>
            </div>
          `;
        })}
      </div>
    `;
  }

  // ---- Dialog ---------------------------------------------------------------

  private _renderDialog(): TemplateResult | typeof nothing {
    const event = this._dialogEvent;
    if (!event) return nothing;
    const calendar = this._calendars().find((c) => c.entity === event.calendarId);
    const span = daysSpanned(event);
    const when = event.allDay
      ? span > 1
        ? `${this._dayDate(event.start)} – ${this._dayDate(event.end)}`
        : `${this._dayLabel(event.start)}, ${this._dayDate(event.start)} · ${this._t("calendar_all_day")}`
      : `${this._dayLabel(event.start)}, ${this._dayDate(event.start)} · ${this._time(
          event.start,
        )} – ${this._time(event.end)}`;

    return html`
      <dialog
        class="scrim ${this._dialogClosing ? "closing" : ""}"
        aria-label=${event.summary}
        @click=${this._closeDialog}
        @cancel=${(e: Event) => { e.preventDefault(); this._closeDialog(); }}
      >
        <div
          class="sheet ${this._dialogClosing ? "closing" : ""}"
          @click=${(e: Event) => e.stopPropagation()}
        >
          <div class="sheet-head">
            <span class="sheet-title">${event.summary}</span>
            <button class="sheet-close" aria-label=${this._t("calendar_close")} @click=${this._closeDialog}>
              <ha-icon icon="mdi:close"></ha-icon>
            </button>
          </div>
          <div class="sheet-when">${when}</div>
          ${event.location ? html`<div class="sheet-row">${event.location}</div>` : nothing}
          ${event.description ? html`<div class="sheet-desc">${event.description}</div>` : nothing}
          ${calendar
            ? html`
                <div class="sheet-cal">
                  <span class="dot" style=${`background: ${calendar.color};`}></span>
                  <span>${calendar.name}</span>
                </div>
              `
            : nothing}
          <div class="sheet-actions">
            <button class="sheet-btn primary" @click=${() => this._navigate()}>
              ${this._t("calendar_open")}
            </button>
            <button class="sheet-btn" @click=${this._closeDialog}>${this._t("calendar_close")}</button>
          </div>
        </div>
      </dialog>
    `;
  }

  static styles = [cardFoldStyles, pillChevronStyles, css`
    ${glassCardStyles}
    ${cardHeaderStyles}

    ha-card {
      color: var(--m3c-text);
    }

    .card-inner {
      gap: var(--m3-card-gap, 12px);
      position: relative;
    }

    .m3-icon-swatch {
      background: var(--m3-icon-background, var(--m3c-icon-bg));
      color: var(--m3c-accent-fg, var(--m3c-accent));
    }

    .warn {
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      opacity: 0.7;
      color: var(--m3c-secondary);
    }

    .empty {
      padding: 18px 0;
      text-align: center;
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      opacity: max(0.4, var(--m3-quiet-min, 0));
      color: var(--m3c-secondary);
    }

    .empty.small {
      padding: 10px 0;
    }

    /* ---- header right ---- */
    /* With the next event in it, the row of buttons gets a line of its own on
       a phone; beside the name it left the name no room. */
    .card-inner {
      container-type: inline-size;
    }
    @container (max-width: 480px) {
      .m3-header:is(:has(.next-chip), :has(.add-btn):has(.m3-fold-right)) {
        flex-wrap: wrap;
        row-gap: 8px;
      }
      .m3-header:is(:has(.next-chip), :has(.add-btn):has(.m3-fold-right)) .m3-text-block {
        flex: 1 1 calc(100% - 56px);
      }
      .m3-header:is(:has(.next-chip), :has(.add-btn):has(.m3-fold-right)) > .header-right,
      .m3-header:is(:has(.next-chip), :has(.add-btn):has(.m3-fold-right)) > .m3-fold-right {
        flex: 1 1 100%;
        min-width: 0;
      }
      .m3-header:is(:has(.next-chip), :has(.add-btn):has(.m3-fold-right)) .header-right {
        flex: 1;
        min-width: 0;
        margin-left: 0;
      }
      .card-inner .next-chip {
        flex: 1 1 auto;
        min-width: 0;
        max-width: none;
        box-sizing: border-box;
      }
      .card-inner .view-switch {
        flex: none;
      }
    }
    @container (max-width: 260px) {
      .m3-header {
        flex-wrap: wrap;
        row-gap: 8px;
      }
      .m3-header .m3-text-block {
        flex: 1 1 calc(100% - 56px);
      }
      .m3-header .header-right {
        flex: 1 1 100%;
        flex-wrap: wrap;
        margin-left: 0;
      }
      .m3-header .view-switch {
        flex: 1;
      }
      .m3-header .view-btn {
        flex: 1;
        padding: 0 4px;
      }
      .card-inner .event .all-day {
        text-transform: none;
        letter-spacing: 0;
      }
      .card-inner .event {
        gap: 7px;
        padding: 9px 8px;
      }
    }

    .header-right {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .next-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      max-width: 190px;
      height: 26px;
      padding: 0 10px;
      border-radius: 13px;
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      font-weight: 600;
      color: var(--m3c-accent-fg, var(--m3c-accent));
      background: var(--m3c-today-tint);
    }

    .next-chip ha-icon {
      --mdc-icon-size: 14px;
      width: 14px;
      height: 14px;
    }

    .next-chip span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .next-when {
      opacity: 0.7;
      flex-shrink: 0;
    }

    .view-switch {
      display: flex;
      gap: 2px;
      padding: ${CALENDAR_SWITCH_PAD}px;
      border-radius: ${CALENDAR_SWITCH_RADIUS}px;
      background: var(--m3c-switch-tint);
    }

    .view-btn {
      height: ${CALENDAR_SWITCH_BTN}px;
      padding: 0 12px;
      border: none;
      border-radius: ${CALENDAR_SWITCH_BTN_RADIUS}px;
      background: transparent;
      color: var(--m3c-text);
      font-family: inherit;
      font-size: max(11px, calc(12px * (1 + var(--m3-font-scale, 1)) / 2));
      font-weight: 600;
      cursor: pointer;
      transition:
        border-radius 0.35s ${EASING},
        background 0.35s ${EASING},
        color 0.35s ${EASING};
    }
    @container (max-width: 320px) {
      .view-btn {
        padding: 0 8px;
      }
    }

    .view-btn.active {
      border-radius: ${CALENDAR_SWITCH_BTN_RADIUS_ACTIVE}px;
      background: var(--m3c-accent);
      color: var(--m3c-ink);
    }

    /* ---- agenda ---- */
    .agenda {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .day-head {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin-top: 12px;
    }

    .day-head.first {
      margin-top: 2px;
    }

    .day-label {
      font-size: calc(${CALENDAR_DAY_LABEL_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1)));
      font-weight: 700;
    }

    .day-label.today {
      color: var(--m3c-accent-fg, var(--m3c-accent));
    }

    .day-date {
      font-size: max(11px, calc(${CALENDAR_DAY_DATE_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1))));
      opacity: max(0.4, var(--m3-quiet-min, 0));
      color: var(--m3c-secondary);
    }

    .event {
      display: flex;
      align-items: stretch;
      gap: 10px;
      padding: 9px 12px;
      border-radius: ${CALENDAR_ROW_RADIUS}px;
      background: color-mix(in srgb, var(--m3c-secondary) ${CALENDAR_ROW_TINT}%, transparent);
      cursor: pointer;
      transition: border-radius 0.35s ${EASING}, background 0.35s ${EASING};
    }

    .no-animations .event,
    .no-animations .view-btn,
    .no-animations .cell,
    .no-animations .day-row {
      transition: none;
    }

    .event:active {
      border-radius: ${CALENDAR_ROW_RADIUS_ACTIVE}px;
    }

    .event.past {
      opacity: ${CALENDAR_PAST_OPACITY};
    }

    .event.running {
      background: var(--m3c-run-tint);
    }

    /* all_day_style: compact (#115) — the bar, the marker and the title. The
       bar keeps the row recognisable as an event; the time column is dropped,
       so an all-day row is about half as tall as a timed one. */
    .event.compact {
      padding-block: 5px;
    }

    .event .time[hidden] {
      display: none;
    }

    .time {
      flex: 0 0 var(--m3c-time-col, ${CALENDAR_TIME_COL}px);
      display: flex;
      flex-direction: column;
      justify-content: center;
      font-variant-numeric: tabular-nums;
    }

    .time-start {
      font-size: max(11px, calc(${CALENDAR_TIME_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1))));
      font-weight: 700;
    }

    .time-end {
      font-size: max(11px, calc(${CALENDAR_TIME_END_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1))));
      opacity: max(0.4, var(--m3-quiet-min, 0));
    }

    .all-day {
      font-size: max(11px, calc(${CALENDAR_TIME_END_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1))));
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      color: var(--m3c-bar-fg, var(--m3c-bar));
    }

    .bar {
      flex: 0 0 ${CALENDAR_BAR_WIDTH}px;
      align-self: stretch;
      border-radius: ${CALENDAR_BAR_RADIUS}px;
      background: var(--m3c-bar);
    }

    .body {
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 1px;
    }

    .title {
      font-size: max(11px, calc(${CALENDAR_TITLE_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1))));
      font-weight: 600;
      color: var(--m3c-title, inherit);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sub {
      font-size: max(11px, calc(${CALENDAR_LOCATION_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1))));
      opacity: max(0.45, var(--m3-quiet-min, 0));
      color: var(--m3c-secondary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .now-badge {
      align-self: center;
      margin-left: auto;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      height: ${CALENDAR_NOW_BADGE_HEIGHT}px;
      padding: 0 10px;
      border-radius: ${CALENDAR_NOW_BADGE_RADIUS}px;
      font-size: max(11px, calc(10px * var(--m3c-scale, var(--m3-font-scale, 1))));
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      background: var(--m3c-bar);
      color: var(--m3c-run-ink);
    }

    .more {
      padding: 8px 12px;
      font-size: max(11px, calc(11px * var(--m3c-scale, var(--m3-font-scale, 1))));
      opacity: max(0.5, var(--m3-quiet-min, 0));
      color: var(--m3c-secondary);
    }

    /* ---- month ---- */
    .month {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .month-head {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .nav {
      width: ${CALENDAR_NAV_BTN}px;
      height: ${CALENDAR_NAV_BTN}px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: ${CALENDAR_NAV_RADIUS}px;
      background: var(--m3c-nav-tint);
      color: var(--m3c-text);
      cursor: pointer;
    }

    .nav ha-icon {
      --mdc-icon-size: 20px;
      width: 20px;
      height: 20px;
    }

    .month-title {
      flex: 1;
      border: none;
      background: transparent;
      color: var(--m3c-text);
      font-family: inherit;
      font-size: calc(${CALENDAR_MONTH_TITLE_SIZE}px * var(--m3-font-scale, 1));
      font-weight: 700;
      cursor: pointer;
    }

    .weekdays,
    .grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: ${CALENDAR_GRID_GAP}px;
    }

    .weekdays span {
      text-align: center;
      font-size: max(11px, calc(${CALENDAR_WEEKDAY_SIZE}px * var(--m3-font-scale, 1)));
      font-weight: 600;
      opacity: max(0.35, var(--m3-quiet-min, 0));
      color: var(--m3c-secondary);
    }

    .cell {
      aspect-ratio: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      border: none;
      border-radius: 12px;
      background: transparent;
      color: var(--m3c-text);
      font: inherit;
      cursor: pointer;
      transition: border-radius 0.35s ${EASING}, background 0.35s ${EASING};
    }

    .cell.empty-cell {
      cursor: default;
    }

    .cell.adjacent {
      opacity: ${CALENDAR_ADJACENT_OPACITY};
    }

    .num {
      font-size: max(11px, calc(${CALENDAR_CELL_NUM_SIZE}px * var(--m3-font-scale, 1)));
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }

    .cell.today {
      border-radius: ${CALENDAR_TODAY_RADIUS}px;
      background: var(--m3c-today-tint);
    }

    .cell.today .num {
      font-weight: 600;
      color: var(--m3c-accent-fg, var(--m3c-accent));
    }

    .cell.selected {
      border-radius: ${CALENDAR_SELECTED_RADIUS}px;
      background: var(--m3c-accent);
    }

    .cell.selected .num {
      font-weight: 600;
      color: var(--m3c-ink);
    }

    .dots {
      display: flex;
      align-items: center;
      gap: 2px;
      height: ${CALENDAR_DOT_SIZE}px;
    }

    .dot {
      width: ${CALENDAR_DOT_SIZE}px;
      height: ${CALENDAR_DOT_SIZE}px;
      border-radius: ${CALENDAR_DOT_SIZE / 2}px;
    }

    .plus {
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      font-weight: 700;
      line-height: ${CALENDAR_DOT_SIZE}px;
      opacity: 0.7;
    }

    .cell.selected .dot,
    .cell.selected .plus {
      filter: brightness(0.35);
    }

    .day-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 4px;
    }

    .day-row {
      display: flex;
      align-items: center;
      gap: 10px;
      height: ${CALENDAR_DAY_ROW_HEIGHT}px;
      padding: 0 12px;
      border-radius: ${CALENDAR_DAY_ROW_RADIUS}px;
      background: color-mix(in srgb, var(--m3c-secondary) ${CALENDAR_ROW_TINT}%, transparent);
      cursor: pointer;
      transition: border-radius 0.35s ${EASING};
    }

    .day-row:active {
      border-radius: ${CALENDAR_ROW_RADIUS_ACTIVE}px;
    }

    .day-row .bar {
      height: 20px;
      align-self: center;
    }

    /* The calendar's marker before a title (#108): emoji, icon or picture,
       as tall as the title's text. */
    .label {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-inline-end: 6px;
      vertical-align: -0.15em;
      --mdc-icon-size: 1.2em;
      font-size: 1em;
      line-height: 1;
    }
    ha-icon.label {
      color: var(--m3c-bar-fg, var(--m3c-bar));
    }
    img.label.pic {
      width: 1.25em;
      height: 1.25em;
      border-radius: 50%;
      object-fit: cover;
      vertical-align: -0.3em;
    }

    .day-row-title {
      min-width: 0;
      font-size: max(11px, calc(${CALENDAR_TITLE_SIZE}px * var(--m3c-scale, var(--m3-font-scale, 1))));
      font-weight: 600;
      color: var(--m3c-title, inherit);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .day-row-time {
      margin-left: auto;
      flex-shrink: 0;
      font-size: max(11px, calc(11px * var(--m3c-scale, var(--m3-font-scale, 1))));
      opacity: max(0.5, var(--m3-quiet-min, 0));
      font-variant-numeric: tabular-nums;
    }

    /* ---- dialog ---- */
    dialog.scrim:not([open]) {
      display: none;
    }

    .scrim::backdrop {
      background: none;
    }

    .scrim {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      margin: 0;
      border: 0;
      box-sizing: border-box;
      color: var(--m3c-text);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px;
      background: rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(2px);
      animation: fade-in 0.2s ${EASING};
    }

    .scrim.closing {
      animation: fade-out 0.2s ${EASING} forwards;
    }

    .sheet {
      width: 100%;
      max-width: 340px;
      max-height: min(100%, 70vh);
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 14px;
      border-radius: 20px;
      /* Painted in two layers, and it has to be. Taking the theme's card colour
         on its own is right for a card and wrong for a dialog: a glass theme
         makes that colour translucent on purpose, and a translucent panel laid
         over the agenda it came from leaves both unreadable — the rows behind
         show straight through the title and the buttons. The theme's colour is
         kept, as an image over an opaque base, so the panel looks like the rest
         of the theme and still hides what is under it. */
      background-color: var(--primary-background-color, #1c1c1c);
      background-image: linear-gradient(
        var(--ha-card-background, var(--card-background-color, transparent)),
        var(--ha-card-background, var(--card-background-color, transparent))
      );
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
      animation: pop-in 0.22s ${EASING};
    }

    .sheet.closing {
      animation: pop-out 0.22s ${EASING} forwards;
    }

    .sheet-head {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }

    .sheet-title,
    .sheet-row,
    .sheet-desc {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .sheet-title {
      flex: 1;
      font-size: calc(15px * var(--m3-font-scale, 1));
      font-weight: 700;
    }

    .sheet-close {
      flex-shrink: 0;
      width: 30px;
      height: 30px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 12px;
      background: color-mix(in srgb, var(--m3c-secondary) 10%, transparent);
      color: var(--m3c-text);
      cursor: pointer;
      transition: border-radius 0.25s ${EASING}, transform 0.25s ${EASING};
    }

    .sheet-close:active {
      border-radius: 16px;
    }

    .sheet.closing .sheet-close {
      transform: rotate(90deg);
    }

    .sheet-when {
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      font-weight: 600;
      color: var(--m3c-accent-fg, var(--m3c-accent));
    }

    .sheet-row {
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      opacity: 0.7;
      color: var(--m3c-secondary);
    }

    .sheet-desc {
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      opacity: 0.7;
      color: var(--m3c-secondary);
      white-space: pre-wrap;
    }

    .sheet-cal {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      opacity: max(0.6, var(--m3-quiet-min, 0));
    }

    .sheet-actions {
      display: flex;
      gap: 6px;
      margin-top: 4px;
    }

    .sheet-btn {
      flex: 1;
      height: 38px;
      border: none;
      border-radius: 16px;
      font-family: inherit;
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      font-weight: 600;
      cursor: pointer;
      color: var(--m3c-text);
      background: color-mix(in srgb, var(--m3c-secondary) 10%, transparent);
    }

    .sheet-btn.primary {
      background: var(--m3c-accent);
      color: var(--m3c-ink);
    }

    .sheet-btn:disabled {
      opacity: 0.5;
      cursor: default;
    }

    .add-btn {
      width: 32px;
      height: 32px;
      border: none;
      border-radius: 50%;
      display: grid;
      place-items: center;
      cursor: pointer;
      /* Solid, like the selected view: a pale tint loses its glyph on a light theme. */
      color: var(--m3c-ink);
      background: var(--m3c-accent);
      --mdc-icon-size: 20px;
      flex: none;
    }

    .cal-filter {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .cal-filter::-webkit-scrollbar {
      display: none;
    }

    .cal-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 10px;
      border-radius: 14px;
      border: 1px solid color-mix(in srgb, var(--m3c-secondary) 30%, transparent);
      background: transparent;
      color: var(--m3c-secondary);
      font-family: inherit;
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      white-space: nowrap;
      cursor: pointer;
      flex: none;
    }

    .cal-chip .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      border: 1.5px solid var(--chip-color);
      box-sizing: border-box;
    }

    .cal-chip.on {
      border-color: transparent;
      color: var(--m3c-text);
      background: color-mix(in srgb, var(--chip-color) 18%, transparent);
    }

    .cal-chip.on .dot {
      background: var(--chip-color);
    }

    .field {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      height: 40px;
      padding: 0 12px;
      border-radius: 12px;
      border: 1px solid color-mix(in srgb, var(--m3c-secondary) 30%, transparent);
      background: color-mix(in srgb, var(--m3c-secondary) 6%, transparent);
      color: var(--m3c-text);
      font-family: inherit;
      font-size: calc(14px * var(--m3-font-scale, 1));
      color-scheme: light dark;
    }

    .field.pick {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      text-align: left;
      cursor: pointer;
    }

    .field.pick span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .field-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .all-day-toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: calc(13px * var(--m3-font-scale, 1));
      white-space: nowrap;
      cursor: pointer;
      color: var(--m3c-text);
    }

    .dash {
      color: var(--m3c-secondary);
    }

    .field-error {
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      color: var(--error-color, #e57373);
    }

    @keyframes fade-in {
      from {
        opacity: 0;
      }
    }

    @keyframes fade-out {
      to {
        opacity: 0;
      }
    }

    @keyframes pop-in {
      from {
        opacity: 0;
        transform: scale(0.94);
      }
    }

    @keyframes pop-out {
      to {
        opacity: 0;
        transform: scale(0.94);
      }
    }
  `];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-calendar-card": M3CalendarCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-calendar-card",
  name: "M3 Calendar Card",
  description:
    "Agenda and month grid for any number of calendars, in one card — with running events marked and multi-day events shown on every day they touch.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
