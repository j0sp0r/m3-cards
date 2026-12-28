import { syncIconShape, themeIconShape } from "../shared/icon-shape";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, HassEntity, M3AquariumCardConfig } from "../types";
import { ACTIVE_STATES, resolveCornerRadius } from "../const";
import { PALETTE, RADIUS, TINT } from "../shared/tokens";
import { resolveThemeColor, resolveCommonColors, buildCssVars, tintOn, inkOn, foregroundOn, foregroundColor } from "../shared/color-config";
import { glassCardStyles, glassCardClass } from "../shared/glass-card";
import { cardHeaderStyles, renderCardHeader } from "../shared/card-header";
import { foldArrowStyles } from "../shared/fold-arrow";
import { CardFold } from "../shared/card-fold";
import { shouldAnimate, STANDARD_EASING } from "../shared/animation";
import { activateOnKey } from "../shared/a11y";
import { formatNumber } from "../shared/formatting";
import { TRANSLATIONS_LOADED_EVENT, localize, type TranslationKey } from "../localize";
import { hassChangeMatters } from "../shared/should-update";
import { openEntityDetail } from "../shared/entity-detail";
import { handleAction } from "../shared/actions";
import { showSnackbar } from "../shared/snackbar";
import { confirmDialogStyles, renderConfirmDialog, type ConfirmRequest } from "../shared/confirm-dialog";
import { syncDialogOpenState } from "../shared/popup-card";
import { ensureHaCardDefined } from "../shared/card-helpers";
import { iconWell } from "../shared/icon-well";
import { cssUrl } from "../shared/css-safe";
import "../shared/media-sheet";
import type { M3MediaSheet } from "../shared/media-sheet";
import {
  DEFAULT_SCALE,
  aquariumDevices,
  aquariumPhases,
  aquariumTasks,
  cameraMode,
  dayDiff,
  lightNow,
  phaseSegments,
  restoreCall,
  scalePct,
  targetBand,
  taskStatus,
  tempState,
  type AquariumDevice,
  type AquariumTask,
  type LightNow,
  type Phase,
  type TaskStatus,
  type TempState,
} from "../shared/aquarium/model";

// The aquarium card from 2.16 on: one accent, every fact once. The water
// against its target, the lighting day, the equipment as a connected button
// group and the care tasks as a list — and, folded or as `variant: compact`,
// all of it in one row. The layout before lives on as `variant: classic` in
// m3-aquarium-card.ts; this element is what the card renders otherwise.

const EASING = unsafeCSS(STANDARD_EASING);
const ACCENT = PALETTE.dryAuto;
const CORAL = PALETTE.heat;
const WARN = PALETTE.solar;
const DAY = PALETTE.light;
const NIGHT = PALETTE.grid;
const CO2 = PALETTE.ok;
const HOLD_MS = 500;
const GROUP_GAP = 3;
const DEV_GAP = 6;
const LIST_OUTER = 20;
const LIST_INNER = 6;

const MOMENTARY: Record<string, string> = { button: "press", input_button: "press", scene: "turn_on", script: "turn_on" };

const SLOT_NAME: Record<string, TranslationKey> = {
  light_day: "aq_slot_light_day",
  light_night: "aq_slot_light_night",
  pump: "aq_slot_pump",
  heater: "aq_slot_heater",
  co2: "aq_slot_co2",
};
const SLOT_ICON: Record<string, string> = {
  light_day: "mdi:white-balance-sunny",
  light_night: "mdi:weather-night",
  pump: "mdi:pump",
  heater: "mdi:fire",
  co2: "mdi:molecule-co2",
};

interface CareRow {
  key: string;
  icon: string;
  name: string;
  status: string;
  due: boolean;
  /** A due row more than two days late is red rather than amber. */
  alert?: boolean;
  /** The button's text when the row can be logged from here. */
  button?: string;
  task?: AquariumTask;
  entity: string;
}

@customElement("m3-aquarium-view")
export class M3AquariumView extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3AquariumCardConfig;
  @state() private _confirm?: ConfirmRequest;
  @state() private _liveOpen = false;
  @state() private _streamReady = false;
  @state() private _bannerFailed = false;
  @state() private _tick = 0;

  private readonly _fold = new CardFold(this, "m3-aquarium");
  private _minuteTimer?: number;
  private _bannerTimer?: number;
  private _holdTimer?: number;
  private _held = false;
  private _visible = true;
  private _observer?: IntersectionObserver;

  public set config(cfg: M3AquariumCardConfig) {
    this._config = cfg;
    this._bannerFailed = false;
    this._fold.configure(cfg, cfg.name ?? cfg.water_temperature_entity ?? "");
    this._syncBannerTimer();
  }

  // The view is no TemplatedCard: a language that arrives late reaches it here.
  private readonly _onTranslations = (): void => this.requestUpdate();

  public connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);
    // "Licht bis 18:00", "zuletzt gestern" and the now-marker move with the clock.
    this._minuteTimer = window.setInterval(() => this.requestUpdate(), 60_000);
    this._observer = new IntersectionObserver((e) => (this._visible = e[e.length - 1]?.isIntersecting ?? true));
    this._observer.observe(this);
    this._syncBannerTimer();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);
    window.clearInterval(this._minuteTimer);
    window.clearInterval(this._bannerTimer);
    this._bannerTimer = undefined;
    this._observer?.disconnect();
  }

  private get _entities(): (string | undefined)[] {
    const c = this._config;
    if (!c) return [];
    return [
      c.water_temperature_entity,
      c.target_entity,
      c.heater_power_entity,
      c.ph_entity,
      c.tds_entity,
      c.power_entity,
      c.water_level_entity,
      ...(c.leak_entities ?? []),
      c.camera_entity,
      c.schedule_entity,
      c.collapse_state_entity,
      ...aquariumDevices(c).map((d) => d.entity),
      ...aquariumTasks(c).flatMap((t) => [t.entity, t.intervalEntity]),
      ...(c.schedule ?? []).flatMap((e) => [e.from, e.to]).filter((v) => v?.includes(".")),
    ];
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, this._entities);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    syncIconShape(this, this._config?.icon_shape, themeIconShape(this));
    if (changed.has("hass")) this._fold.sync(false);
    syncDialogOpenState(this.renderRoot.querySelector("dialog.m3-confirm") as HTMLDialogElement | null, this._confirm !== undefined);
  }

  private get _lang(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._lang);
  }

  private _st(id: string | undefined): HassEntity | undefined {
    return id ? this.hass?.states[id] : undefined;
  }

  private _num(id: string | undefined): number | undefined {
    const st = this._st(id);
    if (!st) return undefined;
    const raw = id!.startsWith("climate.") ? st.attributes.temperature : st.state;
    const n = typeof raw === "number" ? raw : parseFloat(String(raw));
    return Number.isFinite(n) ? n : undefined;
  }

  private _fmt(n: number, digits = 1): string {
    return formatNumber(this._lang, n, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  private _clock(d: Date): string {
    const hour12 = this.hass?.locale?.time_format === "12";
    return new Intl.DateTimeFormat(this._lang, { hour: "numeric", minute: "2-digit", hour12 }).format(d);
  }

  private _clockAt(min: number): string {
    const d = new Date();
    d.setHours(Math.floor(min / 60) % 24, min % 60, 0, 0);
    return this._clock(d);
  }

  /** "heute 08:10", "gestern 18:10", "Mi 18:10", or a date further back. */
  private _when(d: Date, now: Date): string {
    const diff = dayDiff(d, now);
    if (diff <= 0) return `${this._t("aq_today")} ${this._clock(d)}`;
    if (diff === 1) return `${this._t("aq_yesterday")} ${this._clock(d)}`;
    if (diff < 7) return `${new Intl.DateTimeFormat(this._lang, { weekday: "short" }).format(d)} ${this._clock(d)}`;
    return new Intl.DateTimeFormat(this._lang, { day: "numeric", month: "short" }).format(d);
  }

  private get _accent(): string {
    return this._config?.accent_color ? resolveThemeColor(this._config.accent_color) : ACCENT;
  }

  private get _animate(): boolean {
    return shouldAnimate(this._config?.animation);
  }

  // ---- data -------------------------------------------------------------

  private _water(): { value?: number; unit: string } | undefined {
    const id = this._config?.water_temperature_entity;
    if (!id) return undefined;
    const st = this._st(id);
    const v = parseFloat(st?.state ?? "");
    return { value: Number.isFinite(v) ? v : undefined, unit: (st?.attributes.unit_of_measurement as string) ?? "°C" };
  }

  private _heater(devices: AquariumDevice[]): AquariumDevice | undefined {
    return devices.find((d) => d.slot === "heater") ?? devices.find((d) => !d.slot && /heiz|heater/i.test(`${d.name ?? ""} ${d.entity}`));
  }

  private _isOn(id: string): boolean {
    const st = this._st(id);
    return !!st && !(id.split(".")[0] in MOMENTARY) && ACTIVE_STATES.has(st.state);
  }

  private _phases(): Phase[] {
    if (!this._config || !this.hass) return [];
    return aquariumPhases(this._config, this.hass.states, new Date());
  }

  private _care(now: Date): CareRow[] {
    const cfg = this._config!;
    const rows: CareRow[] = [];
    // A leak comes before anything else on the list, in red (#117).
    for (const id of cfg.leak_entities ?? []) {
      const st = this._st(id);
      if (st?.state !== "on") continue;
      rows.push({
        key: `leak:${id}`,
        icon: "mdi:water-alert",
        name: this._t("aq_leak"),
        status: (st.attributes.friendly_name as string | undefined) ?? id,
        due: true,
        alert: true,
        entity: id,
      });
    }
    for (const task of aquariumTasks(cfg)) {
      const st = this._st(task.entity);
      const interval = this._num(task.intervalEntity);
      const s = taskStatus(task, st?.state, now, interval);
      const name =
        task.name ??
        (task.kind === "feeding" ? this._t("aq_feed") : task.kind === "cleaning" ? this._t("aq_clean") : (st?.attributes.friendly_name as string) ?? task.entity);
      const icon = task.icon ?? (task.kind === "feeding" ? "mdi:fish" : task.kind === "cleaning" ? "mdi:water-outline" : "mdi:checkbox-marked-circle-outline");
      const button =
        task.buttonLabel ??
        (task.kind === "feeding" ? this._t("aq_fed_btn") : task.kind === "cleaning" ? this._t("aq_cleaned_btn") : this._t("aq_done_btn"));
      rows.push({
        key: task.key,
        icon,
        name,
        status: this._statusText(s, now),
        due: s.state === "due",
        alert: s.level === "alert",
        button: s.state === "due" || s.state === "pending" ? button : undefined,
        task,
        entity: task.entity,
      });
    }
    if (cfg.water_level_entity && this._st(cfg.water_level_entity)?.state === "on") {
      rows.push({
        key: "water",
        icon: "mdi:waves-arrow-up",
        name: this._t("aq_water_low"),
        status: this._t("aq_water_top_up"),
        due: true,
        entity: cfg.water_level_entity,
      });
    }
    return rows;
  }

  private _statusText(s: TaskStatus, now: Date): string {
    const last = s.last ? this._t("aq_last").replace("{when}", this._when(s.last, now)) : "";
    switch (s.state) {
      case "done":
        return this._t("aq_done_today");
      case "ok":
        return s.days === 1 ? this._t("aq_tomorrow") : this._t("aq_in_days").replace("{n}", String(s.days));
      case "pending":
        return [this._t("aq_not_yet"), last].filter(Boolean).join(" · ");
      default:
        if (!s.last) return this._t("aq_never");
        if (s.days === undefined) return [this._t("aq_not_yet"), last].join(" · ");
        if (s.days === 0) return `${this._t("aq_due")} · ${last}`;
        return this._t(s.days === 1 ? "aq_due_since_1" : "aq_due_since").replace("{n}", String(s.days));
    }
  }

  // ---- actions ----------------------------------------------------------

  private _details(id: string | undefined): void {
    openEntityDetail(this, id);
  }

  private _holdStart(id: string): void {
    this._held = false;
    window.clearTimeout(this._holdTimer);
    this._holdTimer = window.setTimeout(() => {
      this._held = true;
      this._details(id);
    }, HOLD_MS);
  }

  private _holdEnd = (): void => window.clearTimeout(this._holdTimer);

  private _pressDevice(d: AquariumDevice, name: string, unavailable: boolean): void {
    if (this._held) {
      this._held = false;
      return;
    }
    if (unavailable || !this.hass) return;
    if (d.mode === "readonly") {
      this._details(d.entity);
      return;
    }
    const run = () => {
      const domain = d.entity.split(".")[0];
      if (domain in MOMENTARY) void this.hass!.callService(domain, MOMENTARY[domain], { entity_id: d.entity });
      else void this.hass!.callService("homeassistant", "toggle", { entity_id: d.entity });
    };
    if (d.mode === "confirm") {
      const on = this._isOn(d.entity);
      this._confirm = {
        title: this._t(on ? "aq_confirm_off" : "aq_confirm_on").replace("{name}", name),
        confirmLabel: this._t(on ? "aq_turn_off" : "aq_turn_on"),
        cancelLabel: this._t("alarm_cancel"),
        destructive: on,
        icon: on ? "mdi:power" : undefined,
        onConfirm: run,
      };
      return;
    }
    run();
  }

  private _log(row: CareRow, e: Event): void {
    e.stopPropagation();
    const task = row.task;
    if (!task || !this.hass) return;
    if (task.action) {
      handleAction(this, this.hass, task.action, task.entity);
      return;
    }
    const st = this._st(task.entity);
    const previous = st?.state;
    const domain = task.entity.split(".")[0];
    if (domain === "input_datetime") {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const data: Record<string, unknown> = { entity_id: task.entity };
      if (st?.attributes.has_date !== false) data.date = date;
      if (st?.attributes.has_time !== false) data.time = time;
      void this.hass.callService("input_datetime", "set_datetime", data);
    } else if (domain in MOMENTARY) {
      void this.hass.callService(domain, MOMENTARY[domain], { entity_id: task.entity });
    } else {
      return;
    }
    const undo = restoreCall(task.entity, previous, st?.attributes as { has_date?: boolean; has_time?: boolean });
    showSnackbar({
      message: this._t("aq_logged").replace("{name}", row.name),
      action: undo
        ? { label: this._t("aq_undo"), onAction: () => void this.hass?.callService(undo.domain, undo.service, undo.data) }
        : undefined,
    });
  }

  private async _openLive(e: Event): Promise<void> {
    e.stopPropagation();
    const cam = this._config?.camera_entity;
    if (!cam) return;
    const opener = e.currentTarget as HTMLElement | null;
    this._liveOpen = true;
    if (!customElements.get("ha-camera-stream")) {
      await ensureHaCardDefined("hui-picture-entity-card", { type: "picture-entity", entity: cam, camera_view: "live" });
      await Promise.race([customElements.whenDefined("ha-camera-stream"), new Promise((r) => window.setTimeout(r, 8000))]);
    }
    this._streamReady = !!customElements.get("ha-camera-stream");
    await this.updateComplete;
    (this.renderRoot.querySelector("m3-media-sheet") as M3MediaSheet | null)?.open(opener ?? undefined);
  }

  private _syncBannerTimer(): void {
    const want = !!this._config && this.isConnected && cameraMode(this._config) === "banner" && (this._config.camera_refresh ?? 10) > 0;
    if (!want) {
      window.clearInterval(this._bannerTimer);
      this._bannerTimer = undefined;
      return;
    }
    if (this._bannerTimer !== undefined) return;
    this._bannerTimer = window.setInterval(() => {
      if (this._visible && !document.hidden) this._tick++;
    }, (this._config!.camera_refresh ?? 10) * 1000);
  }

  // ---- render -----------------------------------------------------------

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const accent = this._accent;
    const radius = resolveCornerRadius(cfg.radius ?? RADIUS.card, cfg.corners);
    const now = new Date();
    const phases = this._phases();
    const light = lightNow(phases, now.getHours() * 60 + now.getMinutes());
    const care = this._care(now);
    const open = care.filter((r) => r.due).length;
    const compact = cfg.variant === "compact";
    const folded = !compact && this._fold.enabled && this._fold.folded;
    const accentTint = tintOn(this, accent, cfg.accent_opacity, TINT.container);
    const coralTint = tintOn(this, CORAL, undefined, TINT.container);
    const warnTint = tintOn(this, WARN, undefined, TINT.medium);
    const warnWell = tintOn(this, WARN, undefined, TINT.strong);
    const coralWell = tintOn(this, CORAL, undefined, TINT.strong);
    const neutral = tintOn(this, "var(--primary-text-color)", undefined, TINT.faint);
    // Ink measured against what it sits on, so a light theme stays readable:
    // the plain hues are only used as fills.
    const vars = buildCssVars({
      "aq-accent-text": foregroundColor(this, accent),
      "aq-coral-text": foregroundColor(this, CORAL),
      "aq-warn-text": foregroundColor(this, WARN),
      "aq-coral-on-tint": foregroundOn(CORAL, coralTint, 4.5, this),
      "aq-warn-on-tint": foregroundOn(WARN, warnTint, 4.5, this),
      "aq-warn-on-well": foregroundOn(WARN, warnWell, 3, this),
      "aq-coral-on-well": foregroundOn(CORAL, coralWell, 3, this),
      "aq-accent-on-neutral": foregroundOn(accent, neutral, 3, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "aq-accent": accent,
      "aq-accent-fill": accent,
      "aq-accent-ink": inkOn(accent, this),
      "aq-accent-tint": accentTint,
      "aq-accent-fg": foregroundOn(accent, accentTint, 4.5, this),
      "aq-coral": CORAL,
      "aq-coral-tint": coralTint,
      "aq-coral-well": coralWell,
      "aq-coral-ink": inkOn(CORAL, this),
      "aq-warn": WARN,
      "aq-warn-tint": warnTint,
      "aq-warn-well": warnWell,
      "aq-warn-ink": inkOn(WARN, this),
      "aq-neutral": neutral,
      "aq-day": DAY,
      "aq-night": NIGHT,
      // The sun and moon glyphs sit on the card: icons, 3:1.
      "aq-day-fg": foregroundColor(this, DAY, 3),
      "aq-night-fg": foregroundColor(this, NIGHT, 3),
      "aq-co2": CO2,
    });
    const banner = !compact && !folded && cameraMode(cfg) === "banner" && !this._bannerFailed ? this._bannerUrl() : undefined;
    return html`
      <ha-card style=${`${vars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${compact || folded ? "row-mode" : ""} ${this._animate ? "" : "still"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${banner
            ? html`<div class="banner" style=${`background-image: ${banner};`}></div>
                <img class="banner-probe" src=${this._bannerSrc()!} alt="" @error=${() => (this._bannerFailed = true)} />`
            : nothing}
          ${compact ? this._renderCompact(light, open) : this._renderHeader(light, open, folded, !!banner)}
          ${compact || folded
            ? nothing
            : html`${this._renderHero()} ${this._renderLight(phases, light, now)} ${this._renderDevices()} ${this._renderCare(care, open)}`}
        </div>
        ${renderConfirmDialog({ request: this._confirm, host: this, onCancel: () => (this._confirm = undefined) })}
        ${this._liveOpen ? this._renderLiveSheet() : nothing}
      </ha-card>
    `;
  }

  private _bannerSrc(): string | undefined {
    const pic = this._st(this._config?.camera_entity)?.attributes.entity_picture as string | undefined;
    if (!pic) return undefined;
    return `${pic}${pic.includes("?") ? "&" : "?"}t=${this._tick}`;
  }

  private _bannerUrl(): string | undefined {
    const st = this._st(this._config?.camera_entity);
    if (!st || st.state === "unavailable") return undefined;
    return cssUrl(this._bannerSrc());
  }

  private _phaseLabel(light: LightNow | undefined): string | undefined {
    if (!light) return undefined;
    return this._t(light.on ? "aq_day" : light.pause ? "aq_pause" : "aq_night");
  }

  private _openText(open: number): string {
    if (open === 0) return this._t("aq_all_done");
    return open === 1 ? this._t("aq_task_open") : this._t("aq_tasks_open").replace("{n}", String(open));
  }

  private _tempTemplate(): TemplateResult | typeof nothing {
    const water = this._water();
    if (!water || water.value === undefined) return nothing;
    const band = targetBand(this._config!, this._num(this._config!.target_entity));
    const s = tempState(water.value, band).state;
    return html`<span class="row-temp ${s}">${this._fmt(water.value)}°</span>`;
  }

  private _rowSummary(light: LightNow | undefined, open: number): TemplateResult {
    const phase = this._phaseLabel(light);
    return html`${phase ? html`${phase} · ` : nothing}<span class=${open ? "warn-text" : ""}>${this._openText(open)}</span>`;
  }

  private _renderHeader(light: LightNow | undefined, open: number, folded: boolean, onBanner: boolean) {
    const cfg = this._config!;
    const name = cfg.name ?? this._t("aq_default_name");
    const cam = cameraMode(cfg);
    const camButton = cfg.camera_entity && (cam === "button" || (cam === "banner" && this._bannerFailed));
    const right = html`
      ${folded ? this._tempTemplate() : nothing}
      ${camButton && !folded
        ? html`<button class="round-btn" aria-label=${this._t("aq_camera")} @click=${(e: Event) => void this._openLive(e)}>
            <ha-icon icon="mdi:video-outline"></ha-icon>
          </button>`
        : nothing}
      ${this._fold.arrow(name) ?? nothing}
    `;
    return html`<div class="head ${light?.on ? "swim" : ""} ${onBanner ? "on-banner" : ""}">
      ${renderCardHeader({
        icon: cfg.icon ?? "mdi:fish",
        name,
        subtitle: folded ? this._rowSummary(light, open) : (cfg.subtitle ?? ""),
        right,
      })}
    </div>`;
  }

  private _renderCompact(light: LightNow | undefined, open: number) {
    const cfg = this._config!;
    const name = cfg.name ?? this._t("aq_default_name");
    const tap = () => handleAction(this, this.hass, cfg.tap_action ?? { action: "more-info" }, cfg.water_temperature_entity);
    // The arrow promises another page; it is shown only when the tap leads to one.
    const leads = cfg.tap_action?.action === "navigate" || cfg.tap_action?.action === "url";
    return html`<div
      class="compact ${light?.on ? "swim" : ""}"
      role="button"
      tabindex="0"
      aria-label=${name}
      @click=${tap}
      @keydown=${activateOnKey(tap)}
    >
      ${renderCardHeader({ icon: cfg.icon ?? "mdi:fish", name, subtitle: this._rowSummary(light, open) })}
      ${this._tempTemplate()}
      ${leads ? html`<ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>` : nothing}
    </div>`;
  }

  private _renderHero() {
    const cfg = this._config!;
    const water = this._water();
    if (!water) return nothing;
    const band = targetBand(cfg, this._num(cfg.target_entity));
    const min = cfg.scale_min ?? DEFAULT_SCALE[0];
    const max = cfg.scale_max ?? DEFAULT_SCALE[1];
    const devices = aquariumDevices(cfg);
    const heater = this._heater(devices);
    const heaterOn = !!heater && this._isOn(heater.entity);
    const v = water.value;
    const ts: { state: TempState; deltaK: number } | undefined = v !== undefined ? tempState(v, band) : undefined;
    const pill = !ts
      ? html`<span class="pill">${this._t("unavailable")}</span>`
      : ts.state === "in"
        ? html`<span class="pill ok"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${this._t("aq_in_range")}</span>`
        : html`<span class="pill off"
            ><ha-icon icon=${ts.state === "below" ? "mdi:fire" : "mdi:thermometer-high"}></ha-icon>${this._t(
              ts.state === "below" ? "aq_below" : "aq_above",
            ).replace("{x}", this._fmt(ts.deltaK))}</span
          >`;
    const targetText = [
      this._t("aq_target").replace("{t}", `${this._fmt(band.target)} ${water.unit}`),
      heaterOn && ts?.state === "below" ? this._t("aq_heater_running") : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const watts = this._num(cfg.heater_power_entity);
    // A heater with a thermostat of its own rests while the water is warm
    // enough; drawing nothing is only wrong when it should be heating.
    const noPower = heaterOn && (!ts || ts.state === "below") && cfg.heater_power_entity !== undefined && watts !== undefined && watts <= 0;
    const ph = this._num(cfg.ph_entity);
    const tds = this._num(cfg.tds_entity);
    const values = [
      ph !== undefined ? `pH ${formatNumber(this._lang, ph, { maximumFractionDigits: 1 })}` : "",
      tds !== undefined
        ? `TDS ${formatNumber(this._lang, tds, { maximumFractionDigits: 0 })} ${(this._st(cfg.tds_entity)?.attributes.unit_of_measurement as string) ?? "ppm"}`
        : "",
    ].filter(Boolean);
    const lo = scalePct(band.lo, min, max);
    const hi = scalePct(band.hi, min, max);
    const tap = () => this._details(cfg.water_temperature_entity);
    return html`<div class="hero m3-no-state" role="button" tabindex="0" aria-label=${cfg.name ?? ""} @click=${tap} @keydown=${activateOnKey(tap)}>
      <div class="hero-top">
        <span class="big ${v === undefined ? "none" : (ts?.state ?? "")}">${v !== undefined ? this._fmt(v) : "–"}<span class="unit">${water.unit}</span></span>
        <div class="hero-side">
          ${pill}
          <span class="sub">${targetText}</span>
          ${noPower ? html`<span class="sub alert">${this._t("aq_heater_no_power")}</span>` : nothing}
        </div>
      </div>
      <div class="band" aria-hidden="true">
        <div class="band-track"></div>
        <div class="band-range" style=${`left: ${lo}%; width: ${Math.max(0, hi - lo)}%;`}></div>
        ${v !== undefined ? html`<div class="band-dot ${ts?.state ?? ""}" style=${`left: ${scalePct(v, min, max)}%;`}></div>` : nothing}
      </div>
      <div class="band-labels">
        <span>${this._fmt(min, 0)}°</span>
        <span class="band-mid" style=${`left: ${(lo + hi) / 2}%;`}>${this._t("aq_target_range")}</span>
        <span>${this._fmt(max, 0)}°</span>
      </div>
      ${values.length ? html`<span class="sub values">${values.join(" · ")}</span>` : nothing}
    </div>`;
  }

  private _renderLight(phases: Phase[], light: LightNow | undefined, now: Date) {
    if (!light || this._config?.show_schedule === false) return nothing;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const when =
      light.next === undefined
        ? ""
        : this._t(light.on ? "aq_light_until" : "aq_light_from").replace("{time}", this._clockAt(light.next));
    const color = (p: Phase) =>
      p.color ? resolveThemeColor(p.color) : p.type === "night" ? NIGHT : p.type === "co2" ? CO2 : DAY;
    const seg = (p: Phase, cls: string) =>
      phaseSegments(p).map(
        (s) =>
          html`<span class=${cls} style=${`left: ${(s.start / 1440) * 100}%; width: ${((s.end - s.start) / 1440) * 100}%; background: ${color(p)};`}></span>`,
      );
    const hour12 = this.hass?.locale?.time_format === "12";
    const hourLabel = (h: number) => {
      if (!hour12) return String(h);
      const d = new Date();
      d.setHours(h % 24, 0, 0, 0);
      return new Intl.DateTimeFormat(this._lang, { hour: "numeric", hour12: true }).format(d);
    };
    return html`<div class="light ${light.on ? "is-day" : "is-night"}">
      <div class="light-head">
        <ha-icon icon=${light.on ? "mdi:white-balance-sunny" : light.pause ? "mdi:pause-circle-outline" : "mdi:weather-night"}></ha-icon>
        <span class="light-phase">${this._phaseLabel(light)}</span>
        <span class="light-when">${when}</span>
      </div>
      <div class="day" aria-hidden="true">
        <div class="day-track"></div>
        ${phases.filter((p) => p.type === "night").flatMap((p) => seg(p, "seg night"))}
        ${phases.filter((p) => p.type === "day" || p.type === "on").flatMap((p) => seg(p, "seg lit"))}
        ${phases.filter((p) => p.type === "pause").flatMap((p) => seg(p, "seg gap"))}
        ${phases.filter((p) => p.type === "co2").flatMap((p) => seg(p, "seg co2"))}
        <span class="now" style=${`left: ${(nowMin / 1440) * 100}%;`}></span>
      </div>
      <div class="hours">${[0, 6, 12, 18, 24].map((h) => html`<span>${hourLabel(h)}</span>`)}</div>
    </div>`;
  }

  private _renderDevices() {
    const cfg = this._config!;
    const devices = aquariumDevices(cfg);
    if (!devices.length) return nothing;
    const per = Math.max(1, Math.min(8, Math.round(cfg.max_devices_per_row ?? 5)));
    // Balanced rows: seven buttons as four and three, not five and two.
    const rowCount = Math.ceil(devices.length / per);
    const size = Math.ceil(devices.length / rowCount);
    const rows: AquariumDevice[][] = [];
    for (let i = 0; i < devices.length; i += size) rows.push(devices.slice(i, i + size));
    const power = this._num(cfg.power_entity);
    const powerUnit = (this._st(cfg.power_entity)?.attributes.unit_of_measurement as string) ?? "W";
    return html`<div class="section">
      <div class="section-head">
        <span>${this._t("aq_devices")}</span>
        ${power !== undefined ? html`<span class="section-aside">${formatNumber(this._lang, power, { maximumFractionDigits: 0 })} ${powerUnit}</span>` : nothing}
      </div>
      ${rows.map(
        (row) => html`<div class="group" role="group" aria-label=${this._t("aq_devices")}>${row.map((d) => this._renderDevice(d))}</div>`,
      )}
    </div>`;
  }

  private _renderDevice(d: AquariumDevice) {
    const st = this._st(d.entity);
    const unavailable = !st || st.state === "unavailable";
    const on = !unavailable && this._isOn(d.entity);
    const name = d.name ?? (d.slot ? this._t(SLOT_NAME[d.slot]) : ((st?.attributes.friendly_name as string) ?? d.entity));
    const icon = d.icon ?? (d.slot ? SLOT_ICON[d.slot] : ((st?.attributes.icon as string) ?? "mdi:power-socket-eu"));
    const label = `${name}: ${unavailable ? this._t("unavailable") : this._t(on ? "aquarium_state_on" : "off")}${d.mode === "readonly" ? ` · ${this._t("aq_readonly")}` : ""}`;
    return html`<button
      class="dev ${on ? "on" : ""} ${unavailable ? "unavailable" : ""} ${d.mode}"
      aria-pressed=${d.mode === "readonly" ? nothing : String(on)}
      aria-label=${label}
      aria-disabled=${unavailable ? "true" : nothing}
      @pointerdown=${() => this._holdStart(d.entity)}
      @pointerup=${this._holdEnd}
      @pointerleave=${this._holdEnd}
      @pointercancel=${this._holdEnd}
      @contextmenu=${(e: Event) => e.preventDefault()}
      @click=${() => this._pressDevice(d, name, unavailable)}
    >
      <ha-icon icon=${icon}></ha-icon>
      <span class="dev-name">${name}</span>
      ${unavailable ? html`<span class="badge" aria-hidden="true"><ha-icon icon="mdi:alert"></ha-icon></span>` : nothing}
    </button>`;
  }

  private _renderCare(rows: CareRow[], open: number) {
    if (!rows.length) return nothing;
    return html`<div class="section">
      <div class="section-head">
        <span>${this._t("aq_care")}${open ? html` · <span class=${rows.some((r) => r.alert) ? "alert-text" : "warn-text"}>${this._t("aq_care_open").replace("{n}", String(open))}</span>` : nothing}</span>
      </div>
      <div class="list">
        ${rows.map((r) => {
          const tap = () => this._details(r.entity);
          return html`<div class="item ${r.due ? "due" : ""} ${r.alert ? "alert" : ""}" role="button" tabindex="0" aria-label=${`${r.name}: ${r.status}`} @click=${tap} @keydown=${activateOnKey(tap)}>
            <span class="item-icon" style=${`background: ${iconWell(r.due ? "var(--aq-warn-well)" : "var(--aq-accent-tint)")};`}>
              <ha-icon icon=${r.icon}></ha-icon>
            </span>
            <span class="item-text">
              <span class="item-name">${r.name}</span>
              <span class="item-status">${r.status}</span>
            </span>
            ${r.button
              ? html`<button class="log ${r.due ? "" : "quiet"}" @click=${(e: Event) => this._log(r, e)} @keydown=${(e: Event) => e.stopPropagation()}>${r.button}</button>`
              : r.due
                ? nothing
                : html`<ha-icon class="tick" icon="mdi:check-circle-outline"></ha-icon>`}
          </div>`;
        })}
      </div>
    </div>`;
  }

  private _renderLiveSheet() {
    const cfg = this._config!;
    const st = this._st(cfg.camera_entity);
    return html`<m3-media-sheet
      .heading=${cfg.name ?? this._t("aq_default_name")}
      .subheading=${this._t("aq_live")}
      .closeLabel=${this._t("detail_close")}
      .glass=${cfg.glass_background !== false}
      .animated=${this._animate}
      .onClosed=${() => (this._liveOpen = false)}
    >
      <div class="live">
        ${st && this._streamReady
          ? html`<ha-camera-stream .hass=${this.hass} .stateObj=${st} .muted=${true} .controls=${true} allow-exoplayer></ha-camera-stream>`
          : st?.attributes.entity_picture
            ? html`<img src=${st.attributes.entity_picture as string} alt="" />`
            : nothing}
      </div>
    </m3-media-sheet>`;
  }

  static styles = [
    glassCardStyles,
    cardHeaderStyles,
    foldArrowStyles,
    confirmDialogStyles,
    css`
      :host {
        display: block;
        height: 100%;
      }
      ha-card {
        color: var(--m3p-text, var(--primary-text-color));
      }
      .card-inner {
        container-type: inline-size;
        position: relative;
        gap: var(--m3-card-gap, 12px);
        overflow: hidden;
      }
      .card-inner > *:not(.banner):not(.banner-probe) {
        position: relative;
      }
      .card-inner.row-mode {
        gap: 0;
      }

      /* ---- header ---- */
      .head,
      .compact {
        --m3p-icon-bg: var(--aq-accent-tint);
        --m3p-icon-color: var(--aq-accent-fg);
      }
      .head.swim .m3-icon-swatch ha-icon,
      .compact.swim .m3-icon-swatch ha-icon {
        animation: swim 3.2s ease-in-out infinite;
      }
      .still .m3-icon-swatch ha-icon {
        animation: none !important;
      }
      @keyframes swim {
        0%,
        100% {
          transform: translateY(1.5px);
        }
        50% {
          transform: translateY(-1.5px);
        }
      }
      .round-btn {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        border: none;
        display: grid;
        place-items: center;
        background: var(--aq-neutral);
        color: var(--m3p-text, var(--primary-text-color));
        cursor: pointer;
        --mdc-icon-size: 22px;
        transition: border-radius 240ms ${EASING};
      }
      .round-btn:active {
        border-radius: 16px;
      }
      .round-btn:focus-visible,
      .dev:focus-visible,
      .log:focus-visible,
      .item:focus-visible,
      .hero:focus-visible,
      .compact:focus-visible {
        outline: 2px solid var(--aq-accent);
        outline-offset: 2px;
      }
      .warn-text {
        color: var(--aq-warn-text);
      }
      .alert-text {
        color: var(--aq-coral-text);
      }
      /* The header's subtitle is dimmed by opacity, which would dim the warning
         with it: the dimming goes into the colour instead. */
      .head .m3-subtitle,
      .compact .m3-subtitle {
        opacity: 1;
        color: color-mix(in srgb, var(--m3p-secondary-text, var(--secondary-text-color)) 68%, transparent);
      }
      .row-temp {
        font-size: calc(22px * var(--m3-font-scale, 1));
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--aq-accent-text);
        margin-right: 4px;
      }
      .row-temp.below,
      .row-temp.above {
        color: var(--aq-coral-text);
      }

      /* ---- banner ---- */
      .banner {
        position: absolute;
        inset: 0 0 auto 0;
        aspect-ratio: 16 / 6;
        background-size: cover;
        background-position: center;
        -webkit-mask-image: linear-gradient(to bottom, #000 30%, transparent);
        mask-image: linear-gradient(to bottom, #000 30%, transparent);
        opacity: 0.55;
        pointer-events: none;
      }
      .banner-probe {
        display: none;
      }
      .head.on-banner {
        min-height: 72px;
      }

      /* ---- compact ---- */
      .compact {
        display: flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .compact .m3-header {
        flex: 1;
        min-width: 0;
      }
      .chev {
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        opacity: 0.7;
        --mdc-icon-size: 20px;
      }

      /* ---- hero ---- */
      .hero {
        display: flex;
        flex-direction: column;
        gap: 10px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .hero-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        row-gap: 6px;
      }
      .big {
        font-size: calc(57px * (1 + var(--m3-font-scale, 1)) / 2);
        font-weight: 700;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        color: var(--aq-accent-text);
        transition: color 400ms ${EASING};
        letter-spacing: -0.02em;
        flex: none;
        white-space: nowrap;
      }
      .big.below,
      .big.above {
        color: var(--aq-coral-text);
      }
      /* A dash in the display weight reads as a bar, not as "no value". */
      .big.none {
        font-weight: 400;
        opacity: 0.5;
      }
      .unit {
        font-size: calc(20px * var(--m3-font-scale, 1));
        font-weight: 600;
        letter-spacing: 0;
        margin-left: 3px;
        vertical-align: super;
      }
      .hero-side {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 6px;
        text-align: right;
        min-width: 0;
        margin-left: auto;
      }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: 16px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        white-space: nowrap;
        background: var(--aq-neutral);
        --mdc-icon-size: 16px;
      }
      .pill.ok {
        background: var(--aq-accent-tint);
        color: var(--aq-accent-fg);
      }
      .pill.off {
        background: var(--aq-coral-tint);
        color: var(--aq-coral-on-tint);
      }
      .sub {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        opacity: 0.8;
      }
      .sub.alert {
        color: var(--aq-coral-text);
        opacity: 1;
      }
      .band {
        position: relative;
        height: 14px;
      }
      .band-track,
      .band-range {
        position: absolute;
        top: 5px;
        height: 4px;
        border-radius: 2px;
      }
      .band-track {
        left: 0;
        right: 0;
        background: var(--aq-neutral);
      }
      .band-range {
        background: var(--aq-accent);
        opacity: 0.45;
      }
      .band-dot {
        position: absolute;
        top: 0;
        width: 14px;
        height: 14px;
        margin-left: -7px;
        border-radius: 50%;
        background: var(--aq-accent);
        box-shadow: 0 0 0 3px var(--ha-card-background, var(--card-background-color, #1c1c1c));
        transition: left 400ms ${EASING};
      }
      .band-dot.below,
      .band-dot.above {
        background: var(--aq-coral);
      }
      .band-labels {
        position: relative;
        display: flex;
        justify-content: space-between;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        opacity: 0.7;
        margin-top: -4px;
      }
      .band-mid {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
      }
      .values {
        margin-top: -2px;
      }

      /* ---- lighting day ---- */
      .light {
        border-radius: 20px;
        padding: 14px 16px 10px;
        background: var(--aq-neutral);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .light-head {
        display: flex;
        align-items: center;
        gap: 10px;
        --mdc-icon-size: 20px;
      }
      .is-day .light-head ha-icon {
        color: var(--aq-day-fg, var(--aq-day));
      }
      .is-night .light-head ha-icon {
        color: var(--aq-night-fg, var(--aq-night));
      }
      .light-phase {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
      }
      .light-when {
        margin-left: auto;
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        opacity: 0.85;
      }
      .day {
        position: relative;
        height: 14px;
      }
      .day-track,
      .seg {
        position: absolute;
        top: 4px;
        height: 6px;
        border-radius: 3px;
      }
      .day-track {
        left: 0;
        right: 0;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
      }
      .seg.night {
        opacity: 0.35;
      }
      .seg.lit {
        opacity: 0.85;
      }
      .seg.gap {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent) !important;
        border-radius: 0;
      }
      .seg.co2 {
        top: 12px;
        height: 2px;
        opacity: 0.8;
      }
      .now {
        position: absolute;
        top: 0;
        width: 4px;
        height: 14px;
        margin-left: -2px;
        border-radius: 2px;
        background: var(--m3p-text, var(--primary-text-color));
        box-shadow: 0 0 0 2px var(--ha-card-background, var(--card-background-color, #1c1c1c));
      }
      .hours {
        display: flex;
        justify-content: space-between;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        opacity: 0.7;
      }

      /* ---- sections ---- */
      .section {
        display: flex;
        flex-direction: column;
        gap: ${GROUP_GAP}px;
      }
      .section-head {
        display: flex;
        justify-content: space-between;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 500;
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        padding: 0 4px 5px;
      }
      .section-aside {
        font-variant-numeric: tabular-nums;
      }

      /* ---- equipment: a row of buttons ---- */
      .group {
        display: flex;
        gap: ${DEV_GAP}px;
      }
      .dev {
        position: relative;
        flex: 1 1 0;
        min-width: 0;
        height: 54px;
        padding: 0 4px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        border: none;
        /* Off: a pill whose ends are true half circles — the radius is half
           the height (54px) in both directions. Elliptical corners read as
           an egg; sized from the height, a narrow button is still no circle. */
        border-radius: 27px;
        background: var(--aq-neutral);
        color: var(--m3p-text, var(--primary-text-color));
        font: inherit;
        font-size: max(11px, calc(12px * (1 + var(--m3-font-scale, 1)) / 2));
        font-weight: 600;
        cursor: pointer;
        --mdc-icon-size: 22px;
        -webkit-tap-highlight-color: transparent;
        user-select: none;
        -webkit-user-select: none;
        transition:
          border-radius 300ms ${EASING},
          background-color 300ms ${EASING},
          color 300ms ${EASING};
      }
      /* Off: a long soft oval. On: a lighter, squarer tile — the shape says
         the state as plainly as the colour does. */
      .dev.on {
        border-radius: 16px;
        background: var(--aq-accent-fill);
        color: var(--aq-accent-ink);
      }
      .dev:active:not(.unavailable) {
        border-radius: 20px;
      }
      .dev.on:active:not(.unavailable) {
        border-radius: 12px;
      }
      .dev.readonly {
        cursor: default;
      }
      .dev.unavailable {
        opacity: 0.45;
        cursor: default;
      }
      .dev-name {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .badge {
        position: absolute;
        top: 6px;
        right: 10px;
        color: var(--aq-warn-text);
        --mdc-icon-size: 14px;
      }
      .still .dev,
      .still .big,
      .still .band-dot {
        transition: none;
      }

      /* ---- care: a list group ---- */
      .list {
        display: flex;
        flex-direction: column;
        gap: ${GROUP_GAP}px;
      }
      .item {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 60px;
        padding: 8px 12px;
        box-sizing: border-box;
        border-radius: ${LIST_INNER}px;
        background: var(--aq-neutral);
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .item:first-child {
        border-top-left-radius: ${LIST_OUTER}px;
        border-top-right-radius: ${LIST_OUTER}px;
      }
      .item:last-child {
        border-bottom-left-radius: ${LIST_OUTER}px;
        border-bottom-right-radius: ${LIST_OUTER}px;
      }
      .item.due {
        background: var(--aq-warn-tint);
      }
      /* More than two days late: the same row in red. The warn variables are
         swapped, so icon, text and button follow without rules of their own. */
      .item.alert {
        --aq-warn: var(--aq-coral);
        --aq-warn-tint: var(--aq-coral-tint);
        --aq-warn-well: var(--aq-coral-well);
        --aq-warn-on-tint: var(--aq-coral-on-tint);
        --aq-warn-on-well: var(--aq-coral-on-well);
        --aq-warn-ink: var(--aq-coral-ink);
        background: var(--aq-coral-tint);
      }
      .item-icon {
        flex: none;
        width: 40px;
        height: 40px;
        border-radius: 16px;
        display: grid;
        place-items: center;
        color: var(--aq-accent-fg);
        --mdc-icon-size: 20px;
      }
      .item.due .item-icon {
        color: var(--aq-warn-on-well);
      }
      .item-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .item-name {
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
      }
      .item-status {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        opacity: 0.85;
        /* Up to two lines: "Noch nicht · zuletzt gestern 18:10" beside the
           button is more than a phone's row holds on one. */
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .item.due .item-status {
        color: var(--aq-warn-on-tint);
        opacity: 1;
      }
      .log {
        flex: none;
        height: 40px;
        padding: 0 18px;
        border: none;
        border-radius: 20px;
        background: var(--aq-warn);
        color: var(--aq-warn-ink);
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        transition: border-radius 240ms ${EASING};
      }
      .log.quiet {
        background: var(--aq-accent-tint);
        color: var(--aq-accent-fg);
      }
      .log:active {
        border-radius: 12px;
      }
      .tick {
        flex: none;
        color: var(--aq-accent-on-neutral);
        --mdc-icon-size: 24px;
        margin-right: 4px;
      }

      /* ---- live view ---- */
      .live {
        border-radius: 20px;
        overflow: hidden;
        background: #000;
        aspect-ratio: 16 / 9;
      }
      .live ha-camera-stream,
      .live img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
      }

      @media (prefers-reduced-motion: reduce) {
        .m3-icon-swatch ha-icon {
          animation: none !important;
        }
        .dev,
        .big,
        .band-dot,
        .round-btn,
        .log {
          transition: none;
        }
      }
      /* A half column: what stood side by side goes under one another. */
      @container (max-width: 260px) {
        .card-inner .hero-top {
          flex-wrap: wrap;
          gap: 8px;
        }
        .card-inner .big {
          font-size: calc(45px * (1 + var(--m3-font-scale, 1)) / 2);
        }
        .card-inner .hero-side {
          flex: 1 1 100%;
          align-items: flex-start;
          text-align: left;
        }
        .card-inner .light {
          padding: 12px 12px 10px;
        }
        .card-inner .light-head {
          flex-wrap: wrap;
          row-gap: 2px;
        }
        .card-inner .light-when {
          flex: 1 1 100%;
          margin-left: 0;
        }
        .card-inner .group {
          flex-wrap: wrap;
        }
        .card-inner .dev {
          flex: 1 1 28%;
          padding: 0 2px;
        }
        .card-inner .item {
          flex-wrap: wrap;
          gap: 8px;
        }
        .card-inner .item-text {
          flex: 1 1 60px;
        }
        .card-inner .item-status {
          -webkit-line-clamp: 4;
        }
        .card-inner .log {
          flex: 1 1 100%;
        }
        .card-inner .tick {
          display: none;
        }
      }
      @container (max-width: 180px) {
        .compact .m3-icon-swatch {
          display: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-aquarium-view": M3AquariumView;
  }
}
