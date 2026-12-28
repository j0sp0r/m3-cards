import { TINT } from "./shared/tokens";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HassEntity,
  HomeAssistant,
  LockEntryConfig,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3LockCardConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_LOCK_RADIUS,
  LOCK_BATTERY_LOW,
  LOCK_BUTTON_GAP,
  LOCK_BUTTON_HEIGHT,
  LOCK_BUTTON_RADIUS_INNER,
  LOCK_BUTTON_RADIUS_OUTER,
  LOCK_CONFIRM_MS,
  LOCK_STACK_LABEL_WIDTH,
  LOCK_HEADER_ICON,
  LOCK_HEADER_ICON_RADIUS,
  LOCK_ICON_TINT,
  LOCK_JAMMED_COLOR,
  LOCK_NEUTRAL_COLOR,
  LOCK_OPEN_COLOR,
  LOCK_PULSE_MS,
  LOCK_ROW_BUTTON_HEIGHT,
  LOCK_ROW_ICON,
  LOCK_ROW_ICON_RADIUS,
  LOCK_ROW_RADIUS,
  LOCK_SECURE_COLOR,
  STATUS_PILL_TINT,
  resolveCornerRadius,
} from "./const";
import { ShowMoreMotion } from "./shared/show-more";
import { ArmGuard } from "./shared/arm-guard";
import { localize, type TranslationKey } from "./localize";
import { STANDARD_EASING, shouldAnimate } from "./shared/animation";
import {
  buildCssVars,
  fillColor,
  foregroundOn,
  inkOn,
  resolveCommonColors,
  resolveThemeColor,
  tintOn,
} from "./shared/color-config";
import { glassCardClass, glassCardStyles, renderMissingEntity } from "./shared/glass-card";
import { hassChangeMatters } from "./shared/should-update";
import { activateOnKey } from "./shared/a11y";
import { openEntityDetail } from "./shared/entity-detail";
import { stateRadius } from "./shared/state-shape";
import { TemplatedCard } from "./shared/templated-card";
import { keypadStyles, renderKeypad } from "./shared/alarm-keypad";
import {
  activeAction,
  codeFits,
  lockCodeFormat,
  lockMoving,
  lockPhase,
  lockSecure,
  supportsOpen,
  worstPhase,
  type LockAction,
  type LockPhase,
} from "./shared/lock";
import { errorReason, isConnectionLost } from "./shared/error-text";
import { pickEntity } from "./shared/stub-entity";

const EASING = unsafeCSS(STANDARD_EASING);

console.info(
  `%c M3-LOCK-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #81c784; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #81c784; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/** A code being typed: for which lock and action, and the digits so far. Never stored beyond this. */
interface CodeEntry {
  entity: string;
  action: LockAction;
  code: string;
  error?: string;
  shake: number;
}

const PHASE_ICONS: Record<LockPhase, string> = {
  locked: "mdi:lock",
  unlocked: "mdi:lock-open-variant",
  open: "mdi:door-open",
  locking: "mdi:lock-clock",
  unlocking: "mdi:lock-clock",
  opening: "mdi:lock-clock",
  jammed: "mdi:lock-alert",
  unavailable: "mdi:lock-off-outline",
};

const ACTION_ICONS: Record<LockAction, string> = {
  lock: "mdi:lock",
  unlock: "mdi:lock-open-variant",
  open: "mdi:door-open",
};

/**
 * Door locks, one or several, without a camera or a doorbell around them.
 * Each lock says its state in the theme's colours — green locked, the warning
 * colour unlocked or open, the error colour jammed — and gets a connected
 * group of buttons: lock, unlock and, when the lock can pull the latch, open.
 * A lock with a code format asks for the code on the alarm card's keypad;
 * opening asks for a second tap unless that is switched off.
 */
@customElement("m3-lock-card")
export class M3LockCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3LockCardConfig;
  @state() private _entry?: CodeEntry;
  @state() private _busy = new Set<string>();
  /** A button waiting for its second tap: which lock and action. */
  @state() private _confirm?: { entity: string; action: LockAction };
  @state() private _errors: Record<string, string> = {};
  private _confirmTimer?: number;
  private readonly _armGuard = new ArmGuard();
  // The code entry unfolds by itself; closing, the card eases back.
  protected readonly _entryMotion = new ShowMoreMotion(
    this,
    () => !!this._entry,
    () => shouldAnimate(this._config?.animation),
  );
  private _errorTimers: Record<string, number> = {};

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-lock-card-editor"));
    return document.createElement("m3-lock-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass: HomeAssistant): M3LockCardConfig {
    return { type: "custom:m3-lock-card", entity: pickEntity(hass, { domains: ["lock"] }) };
  }

  public setConfig(config: M3LockCardConfig): void {
    if (!config?.entity && !config?.entities?.length) {
      return this.askFor("entity");
    }
    this._config = { glass_background: true, animation: "auto", ...config };
  }

  public getCardSize(): number {
    return 1 + Math.max(1, this._entries.length);
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    // A half-typed code does not outlive the card.
    this._entry = undefined;
    this._confirm = undefined;
    window.clearTimeout(this._confirmTimer);
    Object.values(this._errorTimers).forEach((t) => window.clearTimeout(t));
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (changed.size > 1 || !changed.has("hass")) return true;
    const ids = this._entries.flatMap((e) => [e.entity, e.battery]);
    return hassChangeMatters(changed, this.hass, ids);
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate?.(changed);
    if (!changed.has("hass")) return;
    const before = changed.get("hass") as HomeAssistant | undefined;
    // A lock that got where the code was meant to take it — from the card or
    // the keypad by the door — closes the code entry; so does one that went away.
    const entry = this._entry;
    if (entry) {
      const was = before?.states[entry.entity]?.state;
      const now = this.hass?.states[entry.entity]?.state;
      if (was !== now && (activeAction(lockPhase(now)) === entry.action || lockPhase(now) === "unavailable")) {
        this._entry = undefined;
      }
    }
  }

  /** Every lock the card holds, normalised. */
  private get _entries(): LockEntryConfig[] {
    const cfg = this._config;
    if (!cfg) return [];
    const list = (cfg.entities ?? []).map((e) => (typeof e === "string" ? { entity: e } : e)).filter((e) => !!e?.entity);
    if (cfg.entity && !list.some((e) => e.entity === cfg.entity)) {
      list.unshift({ entity: cfg.entity, battery: cfg.battery });
    }
    if (list.length === 1 && !list[0].battery && cfg.battery) list[0] = { ...list[0], battery: cfg.battery };
    return list;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _time(ms: number): string {
    const hour12 =
      this.hass?.locale?.time_format === "12" ? true : this.hass?.locale?.time_format === "24" ? false : undefined;
    return new Intl.DateTimeFormat(this._language, { hour: "2-digit", minute: "2-digit", hour12 }).format(ms);
  }

  private _name(e: LockEntryConfig, stateObj: HassEntity | undefined): string {
    return e.name ?? (stateObj?.attributes.friendly_name as string | undefined) ?? e.entity;
  }

  private _phaseText(phase: LockPhase): string {
    return this._t(`lock_${phase}` as TranslationKey);
  }

  private _battery(e: LockEntryConfig): number | undefined {
    if (!e.battery) return undefined;
    const v = Number(this.hass?.states[e.battery]?.state);
    return Number.isFinite(v) ? Math.round(v) : undefined;
  }

  // ---- actions ----------------------------------------------------------------

  private _press(entity: string, action: LockAction): void {
    const stateObj = this.hass?.states[entity];
    const phase = lockPhase(stateObj?.state);
    if (!stateObj || phase === "unavailable" || lockMoving(phase) || this._busy.has(entity)) return;
    // Pressing the state it is already in does nothing — except "open" on a
    // lock that is merely open: pulling the latch again is what one wants.
    if (activeAction(phase) === action && action !== "open") return;

    const wantsConfirm =
      (action === "open" && this._config?.confirm_open !== false) ||
      (action === "unlock" && this._config?.confirm_unlock === true);
    const confirmed = this._confirm?.entity === entity && this._confirm.action === action;
    if (wantsConfirm && !confirmed) {
      this._confirm = { entity, action };
      this._armGuard.arm();
      window.clearTimeout(this._confirmTimer);
      this._confirmTimer = window.setTimeout(() => (this._confirm = undefined), LOCK_CONFIRM_MS);
      return;
    }
    if (wantsConfirm && this._armGuard.tooSoon) return;
    this._confirm = undefined;
    window.clearTimeout(this._confirmTimer);

    if (lockCodeFormat(stateObj)) {
      this._entry = { entity, action, code: "", shake: 0 };
      return;
    }
    void this._call(entity, action, undefined);
  }

  private async _call(entity: string, action: LockAction, code: string | undefined): Promise<void> {
    if (!this.hass) return;
    this._busy = new Set(this._busy).add(entity);
    try {
      await this.hass.callService("lock", action, { entity_id: entity, ...(code ? { code } : {}) });
      if (this._entry?.entity === entity) this._entry = undefined;
    } catch (e) {
      // Not the lock's answer, so nothing about the code either.
      const lost = isConnectionLost(e) ? errorReason(e, this._language) : undefined;
      // The lock said no. With a code typed, it is almost always the code; the
      // integration's own message is not for the screen either way.
      if (this._entry?.entity === entity) {
        this._entry = { ...this._entry, code: "", error: lost ?? this._t("lock_code_rejected"), shake: this._entry.shake + 1 };
      } else {
        this._flashError(entity, lost ?? this._t("lock_failed"));
      }
    } finally {
      const next = new Set(this._busy);
      next.delete(entity);
      this._busy = next;
    }
  }

  private _flashError(entity: string, text: string): void {
    this._errors = { ...this._errors, [entity]: text };
    window.clearTimeout(this._errorTimers[entity]);
    this._errorTimers[entity] = window.setTimeout(() => {
      const { [entity]: _gone, ...rest } = this._errors;
      this._errors = rest;
    }, LOCK_CONFIRM_MS);
  }

  private _submit = (): void => {
    const entry = this._entry;
    if (!entry || this._busy.has(entry.entity)) return;
    const code = entry.code;
    if (!codeFits(this.hass?.states[entry.entity], code)) {
      this._entry = { ...entry, code: "", error: this._t("lock_code_invalid"), shake: entry.shake + 1 };
      return;
    }
    // Cleared before the call, so nothing of it lingers whatever comes back.
    this._entry = { ...entry, code: "" };
    void this._call(entry.entity, entry.action, code || undefined);
  };

  private _cancel = (): void => {
    this._entry = undefined;
  };

  private _digit = (d: string): void => {
    if (!this._entry) return;
    this._entry = { ...this._entry, code: this._entry.code + d, error: undefined };
  };

  private _delete = (): void => {
    if (!this._entry) return;
    this._entry = { ...this._entry, code: this._entry.code.slice(0, -1), error: undefined };
  };

  private _input = (value: string): void => {
    if (!this._entry) return;
    this._entry = { ...this._entry, code: value, error: undefined };
  };

  // ---- render -----------------------------------------------------------------

  private _color(phase: LockPhase, accent: string): string {
    if (phase === "locked") return accent;
    if (phase === "jammed") return LOCK_JAMMED_COLOR;
    if (phase === "unavailable") return LOCK_NEUTRAL_COLOR;
    return LOCK_OPEN_COLOR;
  }

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const entries = this._entries;
    if (!entries.length) return nothing;
    const single = entries.length === 1;
    if (single && !this.hass.states[entries[0].entity]) return renderMissingEntity(entries[0].entity);

    const phases = entries.map((e) => lockPhase(this.hass!.states[e.entity]?.state));
    const phase = single ? phases[0] : worstPhase(phases);
    const accent = resolveThemeColor(cfg.accent_color ?? LOCK_SECURE_COLOR);
    const color = this._color(phase, accent);

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(cfg);
    const radius = resolveCornerRadius(stateRadius(cfg, lockSecure(phase), DEFAULT_LOCK_RADIUS), cfg.corners);
    const iconBg = tintOn(this, color, undefined, LOCK_ICON_TINT);
    const pillBg = tintOn(this, color, undefined, STATUS_PILL_TINT);
    const secureFill = fillColor(this, accent);
    const openFill = fillColor(this, LOCK_OPEN_COLOR);
    const jamFill = fillColor(this, LOCK_JAMMED_COLOR);
    const keyBg = tintOn(this, "var(--primary-text-color)", undefined, TINT.subtle);
    const warnTint = tintOn(this, LOCK_OPEN_COLOR, undefined, TINT.container);
    const errTint = tintOn(this, LOCK_JAMMED_COLOR, undefined, TINT.container);

    const cssVars = buildCssVars({
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "lock-icon-bg": iconBg,
      "lock-icon-ink": foregroundOn(color, iconBg, 3, this),
      "lock-pill-bg": pillBg,
      "lock-pill-ink": foregroundOn(color, pillBg, 4.5, this),
      "lock-secure-fill": secureFill,
      "lock-secure-ink": inkOn(secureFill, this),
      "lock-open-fill": openFill,
      "lock-open-ink": inkOn(openFill, this),
      "lock-jam-fill": jamFill,
      "lock-jam-ink": inkOn(jamFill, this),
      "lock-warn-bg": warnTint,
      "lock-warn-ink": foregroundOn(LOCK_OPEN_COLOR, warnTint, 4.5, this),
      "lock-err-bg": errTint,
      "lock-err-ink": foregroundOn(LOCK_JAMMED_COLOR, errTint, 4.5, this),
      "lock-button-bg": tintOn(this, "var(--primary-text-color)", undefined, TINT.faint),
      "lock-row-bg": tintOn(this, "var(--primary-text-color)", undefined, TINT.faint),
      "lock-row-button-bg": tintOn(this, "var(--primary-text-color)", undefined, TINT.subtle),
      "lock-focus": foregroundOn(accent, "var(--card-background-color)", 3, this),
      // The keypad's own variables, under the names it reads.
      "alarm-key-bg": keyBg,
      "alarm-confirm-bg": secureFill,
      "alarm-confirm-ink": inkOn(secureFill, this),
      "alarm-error-fg": foregroundOn(LOCK_JAMMED_COLOR, "var(--card-background-color)", 4.5, this),
      "alarm-accent-fg": foregroundOn(accent, "var(--card-background-color)", 3, this),
    });

    const animate = shouldAnimate(cfg.animation);
    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} phase-${phase} ${animate ? "" : "no-animations"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${single ? this._renderSingle(entries[0], phase) : this._renderMany(entries, phases, phase)}
        </div>
      </ha-card>
    `;
  }

  private _header(title: string, subtitle: string | undefined, phase: LockPhase, icon: string, onTap: (() => void) | undefined, pill: unknown) {
    return html`
      <span class="sr-only" aria-live=${phase === "jammed" ? "assertive" : "polite"}>${title} ${subtitle ?? ""}</span>
      <div
        class="header m3-no-state ${onTap ? "tappable" : ""}"
        role=${onTap ? "button" : nothing}
        tabindex=${onTap ? "0" : nothing}
        aria-label=${onTap ? title : nothing}
        @click=${() => onTap?.()}
        @keydown=${onTap ? activateOnKey(onTap) : undefined}
      >
        <div class="squircle ${lockMoving(phase) ? "pulse" : ""}" m3-icon>
          <ha-icon icon=${icon}></ha-icon>
        </div>
        <div class="text">
          <div class="title">${title}</div>
          ${subtitle ? html`<div class="subtitle">${subtitle}</div>` : nothing}
        </div>
        ${pill}
      </div>
    `;
  }

  private _batteryChip(e: LockEntryConfig) {
    const level = this._battery(e);
    if (level === undefined) return nothing;
    const low = level < LOCK_BATTERY_LOW;
    const icon = low ? "mdi:battery-alert-variant-outline" : level >= 90 ? "mdi:battery" : `mdi:battery-${Math.max(10, Math.floor(level / 10) * 10)}`;
    return html`<span class="chip ${low ? "low" : ""}" title=${this._t("lock_battery")}>
      <ha-icon icon=${icon}></ha-icon>${level} %
    </span>`;
  }

  /** In a row the battery is a quiet note after the state, not a pill: the line stays light. */
  private _batteryInline(e: LockEntryConfig) {
    const level = this._battery(e);
    if (level === undefined) return nothing;
    const low = level < LOCK_BATTERY_LOW;
    const icon = low ? "mdi:battery-alert-variant-outline" : level >= 90 ? "mdi:battery" : `mdi:battery-${Math.max(10, Math.floor(level / 10) * 10)}`;
    return html`<span class="battery ${low ? "low" : ""}" title=${this._t("lock_battery")}>
      <ha-icon icon=${icon}></ha-icon>${level} %
    </span>`;
  }

  private _renderSingle(e: LockEntryConfig, phase: LockPhase) {
    const stateObj = this.hass!.states[e.entity];
    const name = this._config?.name ?? this._name(e, stateObj);
    const since = Date.parse(stateObj?.last_changed ?? "");
    const sinceText =
      Number.isFinite(since) && !lockMoving(phase) && phase !== "unavailable"
        ? this._t("lock_since").replace("{time}", this._time(since))
        : undefined;
    const subtitle = [this._phaseText(phase), sinceText].filter(Boolean).join(" · ");
    const icon = this._config?.icon ?? PHASE_ICONS[phase];
    const pill =
      phase === "jammed"
        ? html`<span class="pill"><ha-icon icon="mdi:alert"></ha-icon>${this._t("lock_jammed")}</span>`
        : this._batteryChip(e);
    const entry = this._entry?.entity === e.entity ? this._entry : undefined;
    return html`
      ${this._header(name, subtitle, phase, icon, () => openEntityDetail(this, e.entity), pill)}
      ${this._renderButtons(e.entity, stateObj, phase, false)}
      ${this._errors[e.entity] ? html`<div class="error" role="alert">${this._errors[e.entity]}</div>` : nothing}
      ${entry ? this._renderEntry(entry, undefined) : nothing}
    `;
  }

  private _renderMany(entries: LockEntryConfig[], phases: LockPhase[], phase: LockPhase) {
    const title = this._config?.name ?? this._t("lock_default_name");
    const notLocked = entries
      .filter((_, i) => phases[i] !== "locked")
      .map((e) => this._name(e, this.hass!.states[e.entity]));
    const subtitle = notLocked.length
      ? phase === "jammed"
        ? `${this._t("lock_jammed")}: ${entries
            .filter((_, i) => phases[i] === "jammed")
            .map((e) => this._name(e, this.hass!.states[e.entity]))
            .join(", ")}`
        : this._t("lock_some_open").replace("{names}", notLocked.join(", "))
      : this._t("lock_all_locked");
    const icon = this._config?.icon ?? PHASE_ICONS[phase];
    const pill = phase === "jammed" ? html`<span class="pill"><ha-icon icon="mdi:alert"></ha-icon>${this._t("lock_jammed")}</span>` : nothing;
    return html`
      ${this._header(title, subtitle, phase, icon, undefined, pill)}
      <div class="rows">
        ${entries.map((e, i) => this._renderRow(e, phases[i]))}
      </div>
    `;
  }

  private _renderRow(e: LockEntryConfig, phase: LockPhase) {
    const stateObj = this.hass!.states[e.entity];
    const name = this._name(e, stateObj);
    const color = this._color(phase, resolveThemeColor(this._config?.accent_color ?? LOCK_SECURE_COLOR));
    const wellBg = tintOn(this, color, undefined, LOCK_ICON_TINT);
    const entry = this._entry?.entity === e.entity ? this._entry : undefined;
    const open = () => openEntityDetail(this, e.entity);
    return html`
      <div class="row phase-${phase}">
        <div class="row-main ${this._confirm?.entity === e.entity ? "asking" : ""}">
          <div
            class="well ${lockMoving(phase) ? "pulse" : ""}"
            m3-icon
            role="button"
            tabindex="0"
            aria-label=${name}
            style=${`background: ${wellBg}; color: ${foregroundOn(color, wellBg, 3, this)};`}
            @click=${open}
            @keydown=${activateOnKey(open)}
          >
            <ha-icon icon=${e.icon ?? PHASE_ICONS[phase]}></ha-icon>
          </div>
          <div class="row-text">
            <div class="row-name">${name}</div>
            <div class="row-state">
              <span class="state-${phase}">${this._phaseText(phase)}</span>${this._batteryInline(e)}
            </div>
          </div>
          ${this._renderButtons(e.entity, stateObj, phase, true)}
        </div>
        ${this._errors[e.entity] ? html`<div class="error" role="alert">${this._errors[e.entity]}</div>` : nothing}
        ${entry ? this._renderEntry(entry, name) : nothing}
      </div>
    `;
  }

  private _renderButtons(entity: string, stateObj: HassEntity | undefined, phase: LockPhase, small: boolean) {
    const actions: LockAction[] = ["lock", "unlock"];
    if (this._config?.show_open !== false && supportsOpen(stateObj)) actions.push("open");
    const disabled = phase === "unavailable" || lockMoving(phase) || this._busy.has(entity);
    const current = activeAction(phase);
    const asking = this._confirm?.entity === entity;
    return html`<div class="buttons ${small ? "small" : ""} ${asking ? "asking" : ""}" role="group">
      ${actions.map((action) => {
        const active = current === action && !lockMoving(phase);
        const target = current === action && lockMoving(phase);
        const confirming = this._confirm?.entity === entity && this._confirm.action === action;
        const label = confirming
          ? this._t(action === "open" ? "lock_confirm_open" : "lock_confirm_unlock")
          : active && this._config?.state_labels === true
            ? // "Open" is also what the button does, in English: the state needs its own word.
              action === "open" ? this._t("lock_opened") : this._phaseText(phase)
            : this._t(`lock_action_${action}` as TranslationKey);
        return html`<button
          class="btn action-${action} ${active ? "active" : ""} ${target ? "target" : ""} ${confirming ? "confirming" : ""} ${phase === "jammed" ? "jammed" : ""}"
          aria-pressed=${String(active)}
          aria-label=${label}
          title=${label}
          ?disabled=${disabled}
          @click=${() => this._press(entity, action)}
        >
          <ha-icon icon=${confirming ? "mdi:help-circle-outline" : ACTION_ICONS[action]}></ha-icon>
          ${small && !confirming ? nothing : html`<span class="btn-label">${label}</span>`}
        </button>`;
      })}
    </div>`;
  }

  private _renderEntry(entry: CodeEntry, lockName: string | undefined) {
    const format = lockCodeFormat(this.hass?.states[entry.entity]) ?? "number";
    const what = this._t(`lock_code_${entry.action}` as TranslationKey);
    return renderKeypad({
      format,
      title: lockName ? `${what} · ${lockName}` : what,
      code: entry.code,
      error: entry.error,
      shake: entry.shake,
      busy: this._busy.has(entry.entity),
      labels: {
        confirm: this._t("alarm_confirm"),
        cancel: this._t("alarm_cancel"),
        delete: this._t("alarm_delete"),
        code: this._t("alarm_code_label"),
      },
      onDigit: this._digit,
      onDelete: this._delete,
      onInput: this._input,
      onSubmit: this._submit,
      onCancel: this._cancel,
    });
  }

  static styles = [
    glassCardStyles,
    keypadStyles,
    css`
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }

      .card-inner {
        container: lock-card / inline-size;
      }
      /* A narrow single lock (a phone, a half-width slot): the icon goes above
         the word, as on the alarm card's mode buttons, so the words fit. */
      @container lock-card (max-width: ${unsafeCSS(LOCK_STACK_LABEL_WIDTH)}px) {
        .buttons:not(.small) .btn {
          flex-direction: column;
          gap: 2px;
          padding: 0 4px;
          font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        }
        .buttons.asking:not(.small) .btn.confirming {
          flex-direction: row;
          gap: 8px;
          font-size: calc(13px * var(--m3-font-scale, 1));
        }
      }

      /* ---- header ---- */
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        border-radius: 16px;
      }
      .header.tappable {
        cursor: pointer;
      }
      .header:focus-visible,
      .well:focus-visible,
      .btn:focus-visible {
        outline: 2px solid var(--lock-focus);
        outline-offset: 2px;
      }
      .squircle {
        flex-shrink: 0;
        width: ${unsafeCSS(LOCK_HEADER_ICON)}px;
        height: ${unsafeCSS(LOCK_HEADER_ICON)}px;
        border-radius: ${unsafeCSS(LOCK_HEADER_ICON_RADIUS)}px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--lock-icon-bg);
        color: var(--lock-icon-ink);
        --mdc-icon-size: 22px;
        transition: background-color 300ms ${EASING}, color 300ms ${EASING};
      }
      .pulse {
        animation: lock-pulse ${unsafeCSS(LOCK_PULSE_MS)}ms ${EASING} infinite;
      }
      @keyframes lock-pulse {
        0%,
        100% {
          transform: scale(1);
        }
        50% {
          transform: scale(0.9);
        }
      }
      .text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .title {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.2;
        color: var(--m3p-text, var(--primary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .subtitle {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        opacity: max(0.65, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .pill {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 14px;
        border-radius: 16px;
        background: var(--lock-pill-bg);
        color: var(--lock-pill-ink);
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        --mdc-icon-size: 16px;
      }
      .chip {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 3px;
        height: 24px;
        padding: 0 8px;
        border-radius: 12px;
        background: var(--lock-button-bg);
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        --mdc-icon-size: 14px;
      }
      .chip.low {
        background: var(--lock-warn-bg);
        color: var(--lock-warn-ink);
      }

      /* ---- buttons: a connected group, the current state a full pill ---- */
      .buttons {
        display: flex;
        gap: ${unsafeCSS(LOCK_BUTTON_GAP)}px;
      }
      .btn {
        flex: 1 1 0;
        min-width: 0;
        overflow: hidden;
        height: ${unsafeCSS(LOCK_BUTTON_HEIGHT)}px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 0 10px;
        border: none;
        border-radius: ${unsafeCSS(LOCK_BUTTON_RADIUS_INNER)}px;
        background: var(--lock-button-bg);
        color: var(--m3p-text, var(--primary-text-color));
        font: inherit;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        --mdc-icon-size: 20px;
        transition:
          flex 320ms ${EASING},
          border-radius 300ms ${EASING},
          background-color 300ms ${EASING},
          color 300ms ${EASING};
        -webkit-tap-highlight-color: transparent;
      }
      .btn:first-child {
        border-top-left-radius: ${unsafeCSS(LOCK_BUTTON_RADIUS_OUTER)}px;
        border-bottom-left-radius: ${unsafeCSS(LOCK_BUTTON_RADIUS_OUTER)}px;
      }
      .btn:last-child {
        border-top-right-radius: ${unsafeCSS(LOCK_BUTTON_RADIUS_OUTER)}px;
        border-bottom-right-radius: ${unsafeCSS(LOCK_BUTTON_RADIUS_OUTER)}px;
      }
      /* The question needs more room than the word it stands in for: while
         it is asked, the other buttons step back to their icons. */
      .buttons.asking:not(.small) .btn:not(.confirming) {
        flex: 0 0 ${unsafeCSS(LOCK_BUTTON_HEIGHT + 8)}px;
      }
      /* The others' labels fade and fold away rather than vanish. */
      .buttons.asking .btn:not(.confirming) .btn-label {
        max-width: 0;
        max-height: 0;
        opacity: 0;
      }
      .buttons.asking:not(.small) .btn:not(.confirming) {
        gap: 0;
      }
      .btn.confirming .btn-label {
        animation: lock-label-in 260ms ${EASING};
      }
      @keyframes lock-label-in {
        from {
          opacity: 0;
          transform: translateY(6px);
        }
      }
      .btn.active,
      .btn.target,
      .btn.confirming {
        border-radius: ${unsafeCSS(LOCK_BUTTON_HEIGHT / 2)}px;
      }
      .btn.active.action-lock {
        background: var(--lock-secure-fill);
        color: var(--lock-secure-ink);
      }
      .btn.active.action-unlock,
      .btn.active.action-open,
      .btn.target,
      .btn.confirming {
        background: var(--lock-open-fill);
        color: var(--lock-open-ink);
      }
      .btn.jammed {
        background: var(--lock-err-bg);
        color: var(--lock-err-ink);
      }
      .btn:active:not(:disabled) {
        border-radius: ${unsafeCSS(LOCK_BUTTON_RADIUS_OUTER)}px;
      }
      .btn:disabled {
        cursor: default;
        opacity: 0.55;
      }
      .btn.active:disabled,
      .btn.target:disabled {
        opacity: 1;
      }
      .btn-label {
        max-width: 240px;
        max-height: 24px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        transition:
          max-width 320ms ${EASING},
          max-height 320ms ${EASING},
          opacity 200ms ${EASING};
      }

      /* ---- several locks: a row each ---- */
      .rows {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      /* Each lock is a plate of its own: the rows no longer run together. */
      .row {
        display: flex;
        flex-direction: column;
        padding: 10px;
        border-radius: ${unsafeCSS(LOCK_ROW_RADIUS)}px;
        background: var(--lock-row-bg);
      }
      .row-main {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      /* What opens under a row brings its own space with it, inside the part
         that unfolds, so the row grows smoothly instead of jumping by a gap. */
      .row > .error {
        margin-top: 10px;
      }
      .row .keypad {
        padding-top: 12px;
      }
      .well {
        flex-shrink: 0;
        width: ${unsafeCSS(LOCK_ROW_ICON)}px;
        height: ${unsafeCSS(LOCK_ROW_ICON)}px;
        border-radius: ${unsafeCSS(LOCK_ROW_ICON_RADIUS)}px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }
      .row-text {
        flex: 1 1 0%;
        min-width: 0;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .row-name {
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        color: var(--m3p-text, var(--primary-text-color));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .row-state {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: max(11px, calc(12px * (1 + var(--m3-font-scale, 1)) / 2));
        color: var(--m3p-secondary-text, var(--secondary-text-color));
        min-width: 0;
      }
      .row-state > span:first-child {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .battery {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        font-variant-numeric: tabular-nums;
        --mdc-icon-size: 14px;
      }
      .battery::before {
        content: "·";
        margin-right: 4px;
      }
      .battery.low {
        color: var(--lock-warn-ink);
        font-weight: 600;
      }
      .row .btn:not(.active):not(.target):not(.confirming):not(.jammed) {
        background: var(--lock-row-button-bg);
      }
      .buttons.small .btn {
        flex: 0 0 ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT + 4)}px;
        height: ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT)}px;
        padding: 0;
      }
      /* Asking in a row, as on a single lock: the name fades and gives its
         room up, the buttons take the row, and the asked one grows into the
         question while the others keep only their icons. */
      .row-text {
        transition:
          flex 320ms ${EASING},
          margin 320ms ${EASING},
          opacity 200ms ${EASING};
      }
      .row-main.asking .row-text {
        flex: 0 1 0%;
        opacity: 0;
        overflow: hidden;
        /* Its gap goes with it, or two gaps would sit between icon and buttons. */
        margin-right: -12px;
      }
      /* The group never shrinks and stays against the right edge: with
         flex-shrink in the transition it squeezed below its buttons while the
         row settled back, and the last one stood past the card for a moment;
         any space the transition leaves free goes to its left. */
      .buttons.small {
        flex: 0 0 auto;
        margin-left: auto;
        justify-content: flex-end;
        transition: flex 320ms ${EASING};
      }
      .row-main.asking .buttons.small {
        flex: 1 0 auto;
      }
      .buttons.small .btn.confirming {
        flex: 1 0 ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT + 4)}px;
        padding: 0 12px;
        gap: 8px;
        font-size: calc(14px * var(--m3-font-scale, 1));
      }

      .buttons.small .btn.active,
      .buttons.small .btn.target,
      .buttons.small .btn.confirming {
        border-radius: ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT / 2)}px;
      }
      .buttons.small .btn:first-child {
        border-top-left-radius: ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT / 2)}px;
        border-bottom-left-radius: ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT / 2)}px;
      }
      .buttons.small .btn:last-child {
        border-top-right-radius: ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT / 2)}px;
        border-bottom-right-radius: ${unsafeCSS(LOCK_ROW_BUTTON_HEIGHT / 2)}px;
      }
      .error {
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        padding: 12px 16px;
        border-radius: 16px;
        background: var(--lock-err-bg);
        color: var(--lock-err-ink);
      }

      /* A half column: three labels do not fit side by side, so the buttons
         keep their icons, and the one that asks gets the whole row — its
         neighbours fold away to nothing. In a list the buttons take a row of
         their own under the name. */
      .card-inner {
        container-type: inline-size;
      }
      @container (max-width: 260px) {
        .card-inner .buttons:not(.small) .btn {
          padding: 0 4px;
        }
        .card-inner .buttons:not(.small) .btn:not(.confirming) .btn-label {
          display: none;
        }
        .card-inner .buttons.asking .btn:not(.confirming) {
          flex: 0 0 0px;
          padding: 0;
          opacity: 0;
        }
        .card-inner .buttons.asking {
          gap: 0;
        }
        .card-inner .btn.confirming .btn-label {
          font-size: calc(13px * var(--m3-font-scale, 1));
        }
        .card-inner .row-main {
          flex-wrap: wrap;
          row-gap: 10px;
        }
        .card-inner .row-main .row-text {
          flex: 1 1 60px;
        }
        .card-inner .row-main.asking .row-text {
          flex: 1 1 60px;
          opacity: 1;
          margin-right: 0;
        }
        .card-inner .row-main .buttons.small {
          flex: 1 1 100%;
        }
        .card-inner .buttons.small .btn:not(.confirming) {
          flex: 1 1 0;
        }
        .card-inner .buttons.small.asking .btn:not(.confirming) {
          flex: 0 0 0px;
        }
      }

      .no-animations *,
      .no-animations {
        animation: none !important;
        transition: none !important;
      }
      @media (prefers-reduced-motion: reduce) {
        .pulse,
        .buttons.small .btn.confirming,
        .btn.confirming .btn-label {
          animation: none;
        }
        .btn,
        .squircle {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-lock-card": M3LockCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-lock-card",
  name: "M3 Lock Card",
  description: "Door locks, one or several: state in the theme's colours, lock, unlock and open buttons, a keypad for locks with a code.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
