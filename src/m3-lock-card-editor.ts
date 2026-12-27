import { LitElement, html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LockEntryConfig, LovelaceCardEditor, M3LockCardConfig } from "./types";
import { DEFAULT_LOCK_RADIUS } from "./const";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, colorRow, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { radiusLabelMap } from "./shared/radius-editor";
import {
  initAppearanceState,
  radiusPresetPatch,
  cornerPresetPatch,
  renderAppearanceSection, renderAnimationPanel,
  type AppearanceState,
} from "./shared/appearance-editor";

type ColorField = "accent_color" | "text_color" | "secondary_text_color" | "card_background";

/** Values the card treats as "not set": left out of the YAML. */
const DEFAULTS: Partial<Record<keyof M3LockCardConfig, unknown>> = {
  show_open: true,
  confirm_open: true,
  confirm_unlock: false,
  state_labels: false,
  animation: "auto",
};

/**
 * The lock card's editor. The locks are a plain entity list; an entry written
 * in YAML with its own name, icon or battery keeps those when the list changes.
 */
@customElement("m3-lock-card-editor")
export class M3LockCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3LockCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3LockCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_LOCK_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3LockCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _patch(values: Record<string, unknown>): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config };
    for (const [key, value] of Object.entries(values)) {
      const unset =
        value === undefined ||
        value === "" ||
        (Array.isArray(value) && value.length === 0) ||
        DEFAULTS[key as keyof M3LockCardConfig] === value;
      if (unset) delete next[key];
      else next[key] = value;
    }
    this._emit(next as unknown as M3LockCardConfig);
  }

  private _valueChanged(ev: CustomEvent): void {
    this._patch(ev.detail.value as Record<string, unknown>);
  }

  /** The ids of every lock, `entity` first. */
  private get _ids(): string[] {
    const cfg = this._config;
    const ids = (cfg?.entities ?? []).map((e) => (typeof e === "string" ? e : e.entity));
    return cfg?.entity && !ids.includes(cfg.entity) ? [cfg.entity, ...ids] : ids;
  }

  private _locksChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const ids = ((ev.detail.value as { locks?: string[] }).locks ?? []).filter(Boolean);
    const known = new Map<string, string | LockEntryConfig>();
    for (const e of this._config.entities ?? []) known.set(typeof e === "string" ? e : e.entity, e);
    const next: Record<string, unknown> = { ...this._config };
    delete next.entity;
    delete next.entities;
    // One lock stays the short form; several become a list, keeping what YAML said about each.
    if (ids.length === 1 && typeof (known.get(ids[0]) ?? ids[0]) === "string") next.entity = ids[0];
    else if (ids.length) next.entities = ids.map((id) => known.get(id) ?? id);
    this._emit(next as unknown as M3LockCardConfig);
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      locks: "editor_lock_entities",
      name: "editor_name",
      icon: "editor_icon",
      battery: "editor_lock_battery",
      show_open: "editor_lock_show_open",
      confirm_open: "editor_lock_confirm_open",
      confirm_unlock: "editor_lock_confirm_unlock",
      state_labels: "editor_lock_state_labels",
      animation: "editor_progress_animation",
      glass_background: "editor_glass_background",
      ...radiusLabelMap,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _colorChanged(field: ColorField, value: string): void {
    this._patch({ [field]: value || undefined });
  }

  private _radiusPresetChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = radiusPresetPatch(ev.detail.value.radius_preset as string);
    this._appearance = { ...this._appearance, showCustomRadius: patch.showCustomRadius };
    if (patch.radius !== undefined) this._emit({ ...this._config, radius: patch.radius });
  }

  private _cornersToggleChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const showCorners = ev.detail.value.use_corners as boolean;
    this._appearance = { ...this._appearance, showCorners };
    if (!showCorners) {
      const { corners: _removed, ...rest } = this._config;
      this._emit(rest as M3LockCardConfig);
    }
  }

  private _cornerPresetChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const patch = cornerPresetPatch(ev.detail.value[key] as string);
    this._appearance = { ...this._appearance, cornerCustom: { ...this._appearance.cornerCustom, [key]: patch.custom } };
    if (patch.px !== undefined) this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: patch.px } });
  }

  private _cornerValueChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const px = ev.detail.value[key] as number;
    this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: px } });
  }

  protected render() {
    if (!this.hass || !this._config) return html``;
    const cfg = this._config;
    const ids = this._ids;
    return html`
      <m3-frame>
        <m3-panel expanded .header=${this._t("editor_lock_entities")}>
          <ha-icon slot="leading-icon" icon="mdi:lock-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ locks: ids }}
              .schema=${[{ name: "locks", selector: { entity: { domain: "lock", multiple: true } } }]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._locksChanged}
            ></m3-form>
            <m3-form
              .hass=${this.hass}
              .data=${{ name: cfg.name ?? "", icon: cfg.icon ?? "", battery: cfg.battery ?? "" }}
              .schema=${[
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
                ...(ids.length <= 1
                  ? [{ name: "battery", selector: { entity: { domain: "sensor", device_class: "battery" } } }]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_lock_buttons")}>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                show_open: cfg.show_open ?? true,
                confirm_open: cfg.confirm_open ?? true,
                confirm_unlock: cfg.confirm_unlock ?? false,
                state_labels: cfg.state_labels ?? false,
              }}
              .schema=${[
                { name: "show_open", selector: { boolean: {} } },
                { name: "confirm_open", selector: { boolean: {} } },
                { name: "confirm_unlock", selector: { boolean: {} } },
                { name: "state_labels", selector: { boolean: {} } },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_progress_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_light_accent_color"), cfg.accent_color, (v) => this._colorChanged("accent_color", v), { key: "accent_color" })}
            ${colorRow(this._t("editor_progress_text_color"), cfg.text_color, (v) => this._colorChanged("text_color", v), { key: "text_color" })}
            ${colorRow(this._t("editor_progress_secondary_text_color"), cfg.secondary_text_color, (v) => this._colorChanged("secondary_text_color", v), { key: "secondary_text_color" })}
            ${colorRow(this._t("editor_progress_card_background"), cfg.card_background, (v) => this._colorChanged("card_background", v), { key: "card_background" })}
          </div>
        </m3-panel>

        ${renderAnimationPanel({ hass: this.hass, language: this._language, config: this._config, onValueChanged: this._valueChanged.bind(this) })}

        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: cfg,
          defaultRadius: DEFAULT_LOCK_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
          onCornersToggleChanged: this._cornersToggleChanged.bind(this),
          onCornerPresetChanged: this._cornerPresetChanged.bind(this),
          onCornerValueChanged: this._cornerValueChanged.bind(this),
        })}
      </m3-frame>
    `;
  }

  static styles = [editorStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-lock-card-editor": M3LockCardEditor;
  }
}
