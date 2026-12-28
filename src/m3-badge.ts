import { TINT } from "./shared/tokens";
import { syncStill } from "./shared/motion";
import { LitElement, html, css, nothing, unsafeCSS, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type { HomeAssistant, M3BadgeConfig } from "./types";
import { CARD_VERSION } from "./const";
import { resolveThemeColor, buildCssVars, tintOn, foregroundOn, foregroundColor, inkOn } from "./shared/color-config";
import { glassBackground } from "./shared/glass-card";
import { STANDARD_EASING } from "./shared/animation";
import { findStateRule, numericState } from "./shared/state-rules";
import { chipStateText } from "./shared/info-chips";
import { isMissingState, isOnState } from "./shared/entity-actions";
import { TapHoldGesture } from "./shared/gestures";
import { runHaAction, navigateTo } from "./shared/actions";
import { openEntityDetail } from "./shared/entity-detail";
import { hassChangeMatters } from "./shared/should-update";
import { TRANSLATIONS_LOADED_EVENT, localize, localizeConfigError } from "./localize";
import { hasClass, pickEntity } from "./shared/stub-entity";

// An M3 badge (#86): Home Assistant's badges — the pills along the top of a
// view — in the suite's look. Material 3 Expressive, held still: a frosted
// pill with a rim, the icon in a round tonal well, the name small over the
// value. Something that is on says so with its shape rather than motion: the
// well squares up and fills with the colour, as the room's button tiles do.

console.info(
  `%c M3-BADGE %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/** Domains whose "on" is a state worth showing as on (filled well). */
const ON_OFF_DOMAINS = new Set([
  "light", "switch", "fan", "input_boolean", "binary_sensor", "siren", "automation", "script", "media_player", "climate",
]);

@customElement("m3-badge")
export class M3Badge extends LitElement {
  // No animation option of its own; the shared still sheet makes its
  // transitions follow the system's reduced-motion setting (shared/motion.ts).
  protected firstUpdated(): void {
    syncStill(this, false);
  }

  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3BadgeConfig;
  @state() private _pressed = false;

  private _gestures = new TapHoldGesture();

  public static async getConfigElement(): Promise<HTMLElement> {
    await loadEditor(() => import("./m3-badge-editor"));
    return document.createElement("m3-badge-editor");
  }

  public static getStubConfig(hass?: HomeAssistant): M3BadgeConfig {
    const entity =
      pickEntity(hass, { domains: ["sensor"], test: hasClass("temperature") }) || pickEntity(hass, { domains: ["sensor"] }) || "sun.sun";
    return { type: "custom:m3-badge", entity };
  }

  public setConfig(config: M3BadgeConfig): void {
    if (!config?.entity) throw new Error("m3-badge: " + localizeConfigError("config_entity_required", this.hass));
    this._config = config;
  }

  private readonly _onTranslations = (): void => this.requestUpdate();

  public connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);
    this._gestures.cancel();
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, [this._config?.entity]);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _run(kind: "tap" | "hold"): void {
    if (!this.hass || !this._config) return;
    const action = kind === "tap" ? this._config.tap_action : this._config.hold_action;
    if (kind === "hold" && !action) return;
    runHaAction(this.hass, action ?? { action: "more-info" }, {
      source: this,
      entityId: this._config.entity,
      fireMoreInfo: (id) => openEntityDetail(this, id ?? this._config?.entity),
      navigate: (path) => navigateTo(this, path),
    });
  }

  protected render() {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const st = this.hass.states[cfg.entity];
    const raw = st?.state ?? "unavailable";
    const missing = !st || isMissingState(raw);
    const rule = findStateRule(cfg.states, raw, numericState(raw));
    const domain = cfg.entity.split(".")[0];
    const on = !missing && ON_OFF_DOMAINS.has(domain) && isOnState(raw);

    const name = cfg.name ?? (st?.attributes?.friendly_name as string | undefined) ?? cfg.entity;
    const value = missing
      ? localize("unavailable", this._language)
      : (rule?.label ?? chipStateText(this.hass, this._language, st, raw));
    const icon = rule?.icon ?? cfg.icon;
    const showIcon = cfg.show_icon !== false;
    const showName = cfg.show_name !== false;
    const showState = cfg.show_state !== false;

    const color = resolveThemeColor(rule?.color ?? cfg.color ?? "primary");
    const well = tintOn(this, color, undefined, TINT.container);
    const vars = buildCssVars({
      "m3b-color": color,
      "m3b-well": on ? color : well,
      "m3b-glyph": on ? inkOn(color, this) : foregroundOn(color, well, 3, this),
      "m3b-surface": on ? tintOn(this, color, undefined, TINT.low) : undefined,
      "m3b-value": foregroundColor(this, color),
    });

    const listeners = this._gestures.listeners({
      onTap: () => this._run("tap"),
      onHold: cfg.hold_action ? () => this._run("hold") : undefined,
      onPressChange: (p) => (this._pressed = p),
    });
    const label = [showName ? name : "", showState ? value : ""].filter(Boolean).join(": ") || name;
    const stacked = (cfg.layout ?? "stacked") === "stacked" && showName && showState;
    // Icon alone: no text block, so no gap beside it — a round 44px button.
    const iconOnly = showIcon && !showName && !showState;

    return html`
      <div
        class="badge ${on ? "on" : ""} ${missing ? "missing" : ""} ${this._pressed ? "pressed" : ""} ${stacked
          ? "stacked"
          : "inline"} ${showIcon ? "" : "no-icon"} ${iconOnly ? "icon-only" : ""}"
        style=${vars}
        role="button"
        tabindex="0"
        aria-label=${label}
        title=${label}
        @pointerdown=${listeners["@pointerdown"]}
        @pointermove=${listeners["@pointermove"]}
        @pointerup=${listeners["@pointerup"]}
        @pointercancel=${listeners["@pointercancel"]}
        @contextmenu=${listeners["@contextmenu"]}
        @keydown=${listeners["@keydown"]}
      >
        ${showIcon
          ? html`<span class="well"
              >${icon
                ? html`<ha-icon icon=${icon}></ha-icon>`
                : html`<ha-state-icon .hass=${this.hass} .stateObj=${st}></ha-state-icon>`}</span
            >`
          : nothing}
        ${iconOnly
          ? nothing
          : stacked
          ? html`<span class="text">
              <span class="name">${name}</span>
              <span class="value">${value}</span>
            </span>`
          : html`<span class="text one">
              ${showName ? html`<span class="name">${name}</span>` : nothing}
              ${showState ? html`<span class="value">${value}</span>` : nothing}
            </span>`}
      </div>
    `;
  }

  static styles = css`
    :host {
      display: inline-block;
      -webkit-tap-highlight-color: transparent;
    }

    .badge {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 44px;
      padding: 0 16px 0 6px;
      border-radius: 22px;
      border: 1px solid rgba(100, 100, 100, 0.25);
      background: var(--m3b-surface, ${glassBackground});
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: var(--primary-text-color);
      font-family: inherit;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      max-width: 100%;
      transition:
        transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1),
        border-radius 0.3s ${unsafeCSS(STANDARD_EASING)},
        background 0.25s ease;
    }

    .badge.no-icon {
      padding-left: 16px;
    }

    .badge.icon-only {
      padding: 0 5px;
    }

    /* On: the whole pill squares a little, its well squares more — the
       Expressive shape change, standing still. */
    .badge.on {
      border-radius: 16px;
      border-color: color-mix(in srgb, var(--m3b-color) 35%, transparent);
    }

    .badge.pressed {
      transform: scale(0.96);
    }

    .badge:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }

    .badge.missing {
      opacity: 0.5;
    }

    .well {
      flex: none;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: var(--m3b-well);
      color: var(--m3b-glyph);
      transition:
        border-radius 0.3s ${unsafeCSS(STANDARD_EASING)},
        background 0.25s ease,
        color 0.25s ease;
    }

    .badge.on .well {
      border-radius: 12px;
    }

    /* The glyph's box is the well's centre, whatever element draws it:
       ha-state-icon wraps an ha-icon that is inline-flex by default and sat
       on the text's baseline, a few pixels low and to the right. */
    .well {
      --mdc-icon-size: 18px;
      --ha-icon-display: flex;
      line-height: 0;
    }

    .well ha-icon,
    .well ha-state-icon {
      width: 18px;
      height: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .text {
      display: flex;
      flex-direction: column;
      justify-content: center;
      min-width: 0;
      line-height: 1.15;
    }

    .text.one {
      flex-direction: row;
      align-items: baseline;
      gap: 6px;
    }

    .name {
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      font-weight: 500;
      letter-spacing: 0.2px;
      color: var(--secondary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .value {
      font-size: calc(14px * var(--m3-font-scale, 1));
      font-weight: 600;
      color: var(--primary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-variant-numeric: tabular-nums;
    }

    .inline .name {
      font-size: calc(13px * var(--m3-font-scale, 1));
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-badge": M3Badge;
  }
}

const windowWithBadges = window as unknown as { customBadges?: Array<Record<string, unknown>> };
windowWithBadges.customBadges = windowWithBadges.customBadges || [];
windowWithBadges.customBadges.push({
  type: "m3-badge",
  name: "M3 Badge",
  description: "An entity as a Material 3 Expressive badge: frosted pill, tonal icon well, name over value.",
  preview: true,
});
