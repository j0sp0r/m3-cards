import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3HumidifierCardMiniConfig } from "./types";
import { DEFAULT_MINI_RADIUS } from "./const";
import { localize, type TranslationKey } from "./localize";
import { colorRow, editorStyles, fireEvent, type SchemaEntry } from "./shared/editor-helpers";
import {
  cornerPresetPatch,
  initAppearanceState,
  radiusPresetPatch,
  renderAnimationPanel,
  renderAppearanceSection,
  type AppearanceState,
} from "./shared/appearance-editor";

const DEFAULTS: Partial<Record<keyof M3HumidifierCardMiniConfig, unknown>> = {
  target_tap_action: "edit",
  power_fill: "tint",
  animation: "auto",
  unavailable_style: "dimmed",
};

const LABELS: Record<string, TranslationKey> = {
  entity: "editor_humidifier_entity",
  name: "editor_humidifier_name",
  icon: "editor_humidifier_icon",
  device_kind: "editor_humidifier_kind",
  current_entity: "editor_humidifier_current_entity",
  target_entity: "editor_humidifier_target_entity",
  action_entity: "editor_humidifier_action_entity",
  target_tap_action: "editor_target_tap_action",
  humidity_step: "editor_humidifier_step",
  min_humidity: "editor_humidifier_min",
  max_humidity: "editor_humidifier_max",
  power_fill: "editor_mini_power_fill",
  unavailable_style: "editor_unavailable_style",
};

@customElement("m3-humidifier-card-mini-editor")
export class M3HumidifierCardMiniEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3HumidifierCardMiniConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3HumidifierCardMiniConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_MINI_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3HumidifierCardMiniConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _valueChanged = (ev: CustomEvent): void => {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...ev.detail.value };
    // An emptied field means "read it from the device", and a default is not
    // worth a line of YAML.
    for (const [key, value] of Object.entries(next)) {
      if (value === "" || value === null || value === undefined) delete next[key];
      else if (DEFAULTS[key as keyof M3HumidifierCardMiniConfig] === value) delete next[key];
    }
    this._emit(next as unknown as M3HumidifierCardMiniConfig);
  };

  private _computeLabel = (schema: SchemaEntry): string => {
    const key = LABELS[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _select(name: string, options: [string, TranslationKey][]): SchemaEntry {
    return {
      name,
      selector: { select: { mode: "dropdown", options: options.map(([value, key]) => ({ value, label: this._t(key) })) } },
    };
  }

  private _form(data: Record<string, unknown>, schema: SchemaEntry[]) {
    return html`<ha-form
      .hass=${this.hass}
      .data=${data}
      .schema=${schema}
      .computeLabel=${this._computeLabel}
      @value-changed=${this._valueChanged}
    ></ha-form>`;
  }

  private _patchCorners(key: string, px: number): void {
    if (this._config) this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: px } });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    const percent = { number: { min: 0, max: 100, step: 1, mode: "box", unit_of_measurement: "%" } };
    return html`
      <div class="editor">
        ${this._form({ entity: cfg.entity ?? "" }, [
          { name: "entity", required: true, selector: { entity: { domain: ["humidifier", "switch", "fan"] } } },
        ])}

        <ha-expansion-panel outlined .header=${this._t("editor_content")}>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <div class="panel-content">
            ${this._form(
              {
                name: cfg.name ?? "",
                icon: cfg.icon ?? "",
                device_kind: cfg.device_kind ?? "",
                target_tap_action: cfg.target_tap_action ?? "edit",
                humidity_step: cfg.humidity_step,
                min_humidity: cfg.min_humidity,
                max_humidity: cfg.max_humidity,
              },
              [
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
                this._select("device_kind", [
                  ["", "editor_humidifier_kind_auto"],
                  ["humidifier", "editor_humidifier_kind_hum"],
                  ["dehumidifier", "editor_humidifier_kind_dehum"],
                ]),
                this._select("target_tap_action", [
                  ["edit", "editor_target_tap_edit"],
                  ["more_info", "editor_target_tap_more_info"],
                ]),
                { name: "humidity_step", selector: { number: { min: 1, max: 10, step: 1, mode: "box", unit_of_measurement: "%" } } },
                { name: "min_humidity", selector: percent },
                { name: "max_humidity", selector: percent },
              ],
            )}
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_humidifier_readings")}>
          <ha-icon slot="leading-icon" icon="mdi:water-percent"></ha-icon>
          <div class="panel-content">
            ${this._form(
              {
                current_entity: cfg.current_entity ?? "",
                target_entity: cfg.target_entity ?? "",
                action_entity: cfg.action_entity ?? "",
              },
              [
                { name: "current_entity", selector: { entity: { domain: ["sensor", "number", "input_number"] } } },
                { name: "target_entity", selector: { entity: { domain: ["humidifier", "number", "input_number"] } } },
                { name: "action_entity", selector: { entity: { domain: ["sensor", "select", "input_select"] } } },
              ],
            )}
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_progress_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_todo_accent_color"), cfg.accent_color, (v) => {
              const { accent_color: _old, ...rest } = this._config!;
              this._emit(v ? { ...rest, accent_color: v } : rest);
            })}
            ${this._form(
              {
                power_fill: cfg.power_fill ?? "tint",
                unavailable_style: cfg.unavailable_style ?? "dimmed",
              },
              [
                this._select("power_fill", [
                  ["tint", "editor_mini_power_fill_tint"],
                  ["solid", "editor_mini_power_fill_solid"],
                ]),
                this._select("unavailable_style", [
                  ["dimmed", "editor_unavailable_style_dimmed"],
                  ["normal", "editor_unavailable_style_normal"],
                  ["hidden", "editor_unavailable_style_hidden"],
                ]),
              ],
            )}
          </div>
        </ha-expansion-panel>

        ${renderAnimationPanel({ hass: this.hass, language: this._language, config: cfg, onValueChanged: this._valueChanged.bind(this) })}
        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: cfg,
          defaultRadius: DEFAULT_MINI_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: (ev: CustomEvent) => {
            const patch = radiusPresetPatch(ev.detail.value.radius_preset as string);
            this._appearance = { ...this._appearance, showCustomRadius: patch.showCustomRadius };
            if (patch.radius !== undefined) this._emit({ ...this._config!, radius: patch.radius });
          },
          onCornersToggleChanged: (ev: CustomEvent) => {
            const showCorners = ev.detail.value.use_corners as boolean;
            this._appearance = { ...this._appearance, showCorners };
            if (showCorners) return;
            const { corners: _old, ...rest } = this._config!;
            this._emit(rest);
          },
          onCornerPresetChanged: (key: string, ev: CustomEvent) => {
            const patch = cornerPresetPatch(ev.detail.value[key] as string);
            this._appearance = {
              ...this._appearance,
              cornerCustom: { ...this._appearance.cornerCustom, [key]: patch.custom },
            };
            if (patch.px !== undefined) this._patchCorners(key, patch.px);
          },
          onCornerValueChanged: (key: string, ev: CustomEvent) => this._patchCorners(key, ev.detail.value[key] as number),
        })}
      </div>
    `;
  }

  static styles = editorStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-humidifier-card-mini-editor": M3HumidifierCardMiniEditor;
  }
}
