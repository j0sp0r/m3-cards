import { LitElement, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3HumidifierCardMiniConfig,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_MINI_RADIUS,
  HUMIDIFIER_MODE_COLORS,
  resolveCornerRadius,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { activateOnKey } from "./shared/a11y";
import { shouldAnimate } from "./shared/animation";
import { fillColor, foregroundOn, inkOn, resolveThemeColor, tintOn } from "./shared/color-config";
import { openEntityDetail } from "./shared/entity-detail";
import { formatNumber } from "./shared/formatting";
import { glassCardClass, renderMissingEntity } from "./shared/glass-card";
import { HUMIDIFIER_ACTION_KEYS, readHumidifier, setHumidityTarget } from "./shared/humidifier";
import { miniTileStyles } from "./shared/mini-tile";
import { SetpointDraft, parseTarget } from "./shared/setpoint-draft";
import { hassChangeMatters } from "./shared/should-update";
import { isBeingEdited, setCardHidden } from "./shared/card-hidden";
import { stateFill, stateRadius } from "./shared/state-shape";
import { TemplatedCard } from "./shared/templated-card";
import { TINT } from "./shared/tokens";
import { pickEntity } from "./shared/stub-entity";

console.info(
  `%c M3-HUMIDIFIER-CARD-MINI %c v${CARD_VERSION} `,
  "color: #222; background: #6ba7dc; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #6ba7dc; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/**
 * A (de)humidifier as the mini climate card's tile (#187): the same size, the
 * same places, the target humidity where the temperature is. The modes and the
 * fan are the full card's, one tap on the name away.
 */
@customElement("m3-humidifier-card-mini")
export class M3HumidifierCardMini extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  /** Home Assistant sets these on the card, or on its wrapper, while the dashboard is edited. */
  @property({ type: Boolean }) public editMode = false;
  @property({ type: Boolean }) public preview = false;
  /** `unavailable_style: hidden` applies: the card is off the dashboard. Set in render. */
  private _away = false;

  @state() private _config?: M3HumidifierCardMiniConfig;
  /** Bumped when the draft target moves: a draft is not a property. */
  @state() private _draftTick = 0;
  /** The typed field on the target is open. */
  @state() private _editing = false;
  private _editCancelled = false;
  private readonly _draft = new SetpointDraft(this, () => {
    this._draftTick += 1;
  });

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-humidifier-card-mini-editor"));
    return document.createElement("m3-humidifier-card-mini-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass: HomeAssistant): M3HumidifierCardMiniConfig {
    return {
      type: "custom:m3-humidifier-card-mini",
      entity: pickEntity(hass, { domains: ["humidifier"] }),
      glass_background: true,
    };
  }

  public setConfig(config: M3HumidifierCardMiniConfig): void {
    if (!config?.entity) return this.askFor("entity");
    this._config = { glass_background: true, ...config };
  }

  public getCardSize(): number {
    return 3;
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 6, rows: "auto", min_columns: 3, min_rows: 2 };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    const c = this._config;
    return hassChangeMatters(changed, this.hass, [c?.entity, c?.current_entity, c?.target_entity, c?.action_entity]);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    setCardHidden(this, this._away);
    if (changed.has("_editing") && this._editing) {
      const input = this.renderRoot.querySelector<HTMLInputElement>(".target-input");
      input?.focus();
      input?.select();
    }
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _percent(value: number): string {
    return formatNumber(this._language, value, { maximumFractionDigits: 0 });
  }

  private _send(value: number, immediate = false): void {
    const cfg = this._config;
    if (cfg) this._draft.set({ target: value }, () => setHumidityTarget(this.hass, cfg, value), immediate);
  }

  private _step(direction: 1 | -1, from: number, limits: { step: number; min: number; max: number }): void {
    const { step, min, max } = limits;
    const base = this._draft.get("target", from) ?? from;
    this._send(Math.min(max, Math.max(min, Math.round((base + direction * step) / step) * step)));
  }

  protected render() {
    this._away = false;
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const reading = readHumidifier(this.hass, cfg);
    const { main, unavailable, on, action } = reading;
    if (!main) return renderMissingEntity(cfg.entity);
    this._away = unavailable && cfg.unavailable_style === "hidden" && !isBeingEdited(this);
    if (this._away) return nothing;
    const dim = unavailable && cfg.unavailable_style !== "normal";

    const mode = String(main.attributes?.mode ?? "").toLowerCase();
    const accent = resolveThemeColor(cfg.accent_color || HUMIDIFIER_MODE_COLORS[mode] || HUMIDIFIER_MODE_COLORS.normal);
    const off = resolveThemeColor(HUMIDIFIER_MODE_COLORS.off);
    const color = on ? accent : off;
    // Each glyph sits in its own tinted well, so its colour is measured
    // against that well rather than against the card.
    const well = tintOn(this, color, undefined, on ? TINT.container : TINT.low);
    const solid = cfg.power_fill === "solid" && on;
    const powerBg = solid ? fillColor(this, color) : tintOn(this, color, undefined, on ? TINT.strong : TINT.low);
    const powerInk = solid ? inkOn(powerBg, this) : foregroundOn(color, powerBg, 3, this);
    const wellInk = foregroundOn(color, well, 3, this);

    const radius = resolveCornerRadius(stateRadius(cfg, on, DEFAULT_MINI_RADIUS), cfg.corners);
    const fill = stateFill(this, cfg, on, color);

    const name = cfg.name || main.attributes?.friendly_name || cfg.entity;
    const icon = cfg.icon || (reading.kind === "dehumidifier" ? "mdi:air-humidifier-off" : "mdi:air-humidifier");
    const doing = this._t(unavailable ? "humidifier_unavailable" : HUMIDIFIER_ACTION_KEYS[on ? action : "off"]);
    const status = !unavailable && reading.current !== undefined ? `${this._percent(reading.current)} % · ${doing}` : doing;
    const details = () => openEntityDetail(this, cfg.entity);

    return html`
      <ha-card
        class=${dim ? "unavailable" : ""}
        style=${`--m3-icon-active-color: ${wellInk}; --m3-icon-inactive-color: ${wellInk}; --m3-icon-active-bg: ${well}; --m3-icon-inactive-bg: ${well}; --m3-power-active-color: ${powerInk}; --m3-power-inactive-color: ${powerInk}; --m3-power-active-bg: ${powerBg}; --m3-power-inactive-bg: ${powerBg}; --m3-minus-bg: ${tintOn(this, "var(--primary-text-color)", undefined, TINT.subtle)}; --m3-plus-bg: ${tintOn(this, color, undefined, TINT.container)}; border-radius: ${radius};`}
      >
        <div
          class="card-inner ${glassCardClass(cfg.glass_background)} ${shouldAnimate(cfg.animation) ? "" : "no-animations"} ${fill ? "filled" : ""}"
          style=${`border-radius: ${radius};${fill}`}
        >
          <div class="header">
            <div
              class="icon-swatch ${on ? "active" : ""}"
              m3-icon
              role="button"
              tabindex="0"
              aria-label=${name}
              @click=${details}
              @keydown=${activateOnKey(details)}
            >
              <ha-icon icon=${icon}></ha-icon>
            </div>
            <div class="text-block m3-no-state" role="button" tabindex="0" aria-label=${name} @click=${details} @keydown=${activateOnKey(details)}>
              <div class="name">${name}</div>
              <div class="status">${status}</div>
            </div>
            <button
              class="power-btn ${on ? "active" : ""} ${cfg.shape_by_state === true ? "shaped" : ""}"
              ?disabled=${dim}
              aria-label=${this._t("common_power_toggle")}
              aria-pressed=${on ? "true" : "false"}
              @click=${() => this.hass?.callService("homeassistant", "toggle", { entity_id: cfg.entity })}
            >
              <ha-icon icon="mdi:power"></ha-icon>
            </button>
          </div>
          ${this._renderStepper(reading.target, { step: reading.step, ...reading.range }, unavailable, details)}
        </div>
      </ha-card>
    `;
  }

  private _renderStepper(
    reported: number | undefined,
    limits: { step: number; min: number; max: number },
    unavailable: boolean,
    details: () => void,
  ) {
    const target = unavailable ? undefined : this._draft.get("target", reported);
    const locked = target === undefined;
    const button = (direction: 1 | -1) => {
      const hold = this._draft.hold(() => {
        if (target !== undefined) this._step(direction, target, limits);
      });
      return html`
        <button
          class="stepper-btn ${direction < 0 ? "minus" : "plus"}"
          ?disabled=${locked}
          aria-label=${this._t(direction < 0 ? "humidifier_lower" : "humidifier_raise")}
          @pointerdown=${hold.down}
          @pointerup=${hold.up}
          @pointerleave=${hold.up}
          @pointercancel=${hold.up}
          @click=${hold.click}
          @contextmenu=${hold.menu}
        >
          ${direction < 0 ? "−" : "+"}
        </button>
      `;
    };
    const tap = () => {
      if (locked || this._config?.target_tap_action === "more_info") {
        details();
        return;
      }
      this._editCancelled = false;
      this._editing = true;
    };
    return html`
      <div class="stepper-row">
        ${button(-1)}
        <div
          class="stepper-value"
          role="button"
          tabindex="0"
          aria-label=${`${this._t("humidifier_target")}${target === undefined ? "" : ` ${this._percent(target)} %`}`}
          @click=${tap}
          @keydown=${activateOnKey(tap)}
        >
          ${target === undefined
            ? "–"
            : this._editing
              ? html`<input
                    class="target-input"
                    type="text"
                    inputmode="numeric"
                    enterkeyhint="done"
                    aria-label=${this._t("humidifier_target")}
                    .value=${this._percent(target)}
                    @click=${(e: Event) => e.stopPropagation()}
                    @keydown=${(e: KeyboardEvent) => {
                      e.stopPropagation();
                      if (e.key !== "Enter" && e.key !== "Escape") return;
                      e.preventDefault();
                      if (e.key === "Escape") {
                        this._editCancelled = true;
                        this._editing = false;
                      } else (e.target as HTMLInputElement).blur();
                    }}
                    @blur=${(e: FocusEvent) => {
                      this._editing = false;
                      if (this._editCancelled) {
                        this._editCancelled = false;
                        return;
                      }
                      const typed = parseTarget((e.target as HTMLInputElement).value, limits);
                      if (typed !== undefined) this._send(typed, true);
                    }}
                  />&nbsp;%`
              : `${this._percent(target)} %`}
        </div>
        ${button(1)}
      </div>
    `;
  }

  static styles = miniTileStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-humidifier-card-mini": M3HumidifierCardMini;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-humidifier-card-mini",
  name: "M3 Humidifier Card Mini",
  description: "A (de)humidifier the size of the mini climate card: on and off, the humidity and its target.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
