import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { FanPresetConfig, HomeAssistant, LovelaceCardEditor, M3FanCardConfig } from "./types";
import { DEFAULT_FAN_RADIUS, FAN_FILTER_WARN, FAN_PM25_GOOD, FAN_PM25_MODERATE } from "./const";
import { localize, type TranslationKey } from "./localize";
import {
  cornerPresetPatch,
  initAppearanceState,
  radiusPresetPatch,
  renderAppearanceSection,
  type AppearanceState,
} from "./shared/appearance-editor";
import { COMPACT_SIZE_LABELS, compactSizeData, compactSizeSchema, dropCompactSizeDefaults } from "./shared/compact-size-editor";
import { colorRow, editorStyles, fireEvent, type SchemaEntry } from "./shared/editor-helpers";
import { readFan } from "./shared/fan";
import { keepOthers } from "./shared/form-logic";
import { deviceEntityIds } from "./shared/ha-registry";

/** What the form shows while the key is not set; choosing it takes the key out again. */
const DEFAULTS: Record<string, unknown> = {
  pm25_good: FAN_PM25_GOOD,
  pm25_moderate: FAN_PM25_MODERATE,
  filter_warn: FAN_FILTER_WARN,
  preset_style: "auto",
  show_oscillate: true,
  show_direction: true,
};

type SensorField = "pm25_entity" | "filter_entity" | "temperature_entity";

@customElement("m3-fan-card-editor")
export class M3FanCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3FanCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };

  public setConfig(config: M3FanCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_FAN_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }
  private _emit(config: M3FanCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...(ev.detail.value as Record<string, unknown>) };
    dropCompactSizeDefaults(next);
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const key of ["name", "icon", "pm25_entity", "filter_entity", "temperature_entity"]) if (!next[key]) delete next[key];
    this._emit(next as unknown as M3FanCardConfig);
  }

  private _colorChanged(
    field: "accent_color" | "text_color" | "secondary_text_color" | "card_background",
    value: string,
  ): void {
    if (!this._config) return;
    if (value) {
      this._emit({ ...this._config, [field]: value });
    } else {
      const { [field]: _drop, ...rest } = this._config;
      this._emit(rest as M3FanCardConfig);
    }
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
      this._emit(rest as M3FanCardConfig);
    }
  }
  private _cornerPresetChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const patch = cornerPresetPatch(ev.detail.value[key] as string);
    this._appearance = {
      ...this._appearance,
      cornerCustom: { ...this._appearance.cornerCustom, [key]: patch.custom },
    };
    if (patch.px !== undefined) {
      this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: patch.px } });
    }
  }
  private _cornerValueChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const px = ev.detail.value[key] as number;
    this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: px } });
  }

  // ---- presets --------------------------------------------------------------

  private get _devicePresets(): string[] {
    return readFan(this.hass?.states[this._config?.entity ?? ""]).presets;
  }

  private _setPresets(list: FanPresetConfig[]): void {
    if (!this._config) return;
    const { presets: _drop, ...rest } = this._config;
    this._emit(list.length ? { ...rest, presets: list } : rest);
  }

  private _presetChanged(index: number, ev: CustomEvent): void {
    const list = [...(this._config?.presets ?? [])];
    const v = ev.detail.value as FanPresetConfig;
    const next = { preset: v.preset ?? "", ...(v.name ? { name: v.name } : {}), ...(v.icon ? { icon: v.icon } : {}) };
    list[index] = keepOthers(list[index], next, ["preset", "name", "icon"]);
    this._setPresets(list);
  }

  private _addPreset(): void {
    const list = this._config?.presets ?? [];
    const free = this._devicePresets.find((p) => !list.some((x) => x.preset === p));
    this._setPresets([...list, { preset: free ?? "" }]);
  }

  private _renderPresets(): unknown {
    const list = this._config?.presets ?? [];
    return html`
      <div class="hint">${this._t("editor_fan_presets_hint")}</div>
      ${list.map(
        (p, index) => html`<div class="chip-row">
          <m3-form
            .hass=${this.hass}
            .data=${{ preset: p.preset, name: p.name ?? "", icon: p.icon ?? "" }}
            .schema=${[
              {
                name: "preset",
                required: true,
                selector: {
                  select: {
                    mode: "dropdown",
                    custom_value: true,
                    options: [...new Set([...this._devicePresets, p.preset])].filter(Boolean).map((value) => ({ value, label: value })),
                  },
                },
              },
              { name: "name", selector: { text: {} } },
              { name: "icon", selector: { icon: {} } },
            ]}
            .computeLabel=${this._computeLabel}
            @value-changed=${(e: CustomEvent) => this._presetChanged(index, e)}
          ></m3-form>
          <button
            class="remove-btn"
            aria-label=${this._t("editor_sb_remove")}
            @click=${() => this._setPresets(list.filter((_, i) => i !== index))}
          >
            <ha-icon icon="mdi:close"></ha-icon>
          </button>
        </div>`,
      )}
      <button class="add-btn" @click=${this._addPreset}>
        <ha-icon icon="mdi:plus"></ha-icon>
        ${this._t("editor_fan_preset_add")}
      </button>
    `;
  }

  // ---- sensors of the same device -------------------------------------------

  /** Offered, not taken over: an air purifier may well bring two of a kind. */
  private _suggestions(): { field: SensorField; entity: string; icon: string }[] {
    const cfg = this._config;
    const registry = this.hass?.entities as unknown as Record<string, { device_id?: string | null }> | undefined;
    const device = cfg?.entity ? registry?.[cfg.entity]?.device_id : undefined;
    if (!cfg || !this.hass || !device) return [];
    const out: { field: SensorField; entity: string; icon: string }[] = [];
    for (const entity of deviceEntityIds(this.hass, device)) {
      if (!entity.startsWith("sensor.")) continue;
      const kind = this.hass.states[entity]?.attributes?.device_class;
      const unit = this.hass.states[entity]?.attributes?.unit_of_measurement;
      if (kind === "pm25" && !cfg.pm25_entity) out.push({ field: "pm25_entity", entity, icon: "mdi:blur" });
      else if (kind === "temperature" && !cfg.temperature_entity) out.push({ field: "temperature_entity", entity, icon: "mdi:thermometer" });
      else if (unit === "%" && /filter/.test(entity) && !cfg.filter_entity) out.push({ field: "filter_entity", entity, icon: "mdi:air-filter" });
    }
    return out;
  }

  private _friendly(entityId: string): string {
    return (this.hass?.states[entityId]?.attributes?.friendly_name as string) ?? entityId;
  }

  // ---- schemas --------------------------------------------------------------

  private _airSchema(): SchemaEntry[] {
    const number = { number: { min: 0, max: 500, step: 1, mode: "box" } };
    return [
      { name: "pm25_entity", selector: { entity: { domain: ["sensor"] } } },
      ...(this._config?.pm25_entity
        ? [
            { name: "pm25_good", selector: number },
            { name: "pm25_moderate", selector: number },
          ]
        : []),
      { name: "filter_entity", selector: { entity: { domain: ["sensor"] } } },
      ...(this._config?.filter_entity ? [{ name: "filter_warn", selector: number }] : []),
      { name: "temperature_entity", selector: { entity: { domain: ["sensor"] } } },
    ];
  }

  private _displaySchema(): SchemaEntry[] {
    const r = readFan(this.hass?.states[this._config?.entity ?? ""]);
    return [
      ...compactSizeSchema(this._config ?? {}, (k) => this._t(k), true),
      {
        name: "preset_style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: this._t("editor_fan_preset_style_auto") },
              { value: "pills", label: this._t("editor_fan_preset_style_pills") },
              { value: "dropdown", label: this._t("editor_fan_preset_style_dropdown") },
            ],
          },
        },
      },
      // Only what this device has; an unreachable one says nothing, so both stay.
      ...(r.canOscillate || r.unavailable ? [{ name: "show_oscillate", selector: { boolean: {} } }] : []),
      ...(r.canDirection || r.unavailable ? [{ name: "show_direction", selector: { boolean: {} } }] : []),
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      animation: "editor_progress_animation",
      entity: "editor_fan_entity",
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      pm25_entity: "editor_fan_pm25_entity",
      pm25_good: "editor_fan_pm25_good",
      pm25_moderate: "editor_fan_pm25_moderate",
      filter_entity: "editor_fan_filter_entity",
      filter_warn: "editor_fan_filter_warn",
      temperature_entity: "editor_fan_temperature_entity",
      preset: "fan_preset",
      preset_style: "editor_fan_preset_style",
      show_oscillate: "editor_fan_show_oscillate",
      show_direction: "editor_fan_show_direction",
      ...COMPACT_SIZE_LABELS,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  // ---- render ---------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    const found = this._suggestions();
    const presets = this._devicePresets.length > 0 || (cfg.presets?.length ?? 0) > 0;

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_humidifier_device")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:fan"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ entity: cfg.entity ?? "", name: cfg.name ?? "", icon: cfg.icon ?? "" }}
              .schema=${[
                { name: "entity", required: true, selector: { entity: { domain: ["fan"] } } },
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            ${found.length
              ? html`<div class="suggestions">
                  <div class="hint">${this._t("editor_humidifier_found")}</div>
                  <div class="hint dim">${this._t("editor_humidifier_found_hint")}</div>
                  ${found.map(
                    (s) => html`<button class="suggest-btn" @click=${() => this._emit({ ...cfg, [s.field]: s.entity })}>
                      <ha-icon icon=${s.icon}></ha-icon>
                      ${this._friendly(s.entity)}
                    </button>`,
                  )}
                </div>`
              : nothing}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_fan_air")}>
          <ha-icon slot="leading-icon" icon="mdi:air-filter"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                pm25_entity: cfg.pm25_entity ?? "",
                pm25_good: cfg.pm25_good ?? FAN_PM25_GOOD,
                pm25_moderate: cfg.pm25_moderate ?? FAN_PM25_MODERATE,
                filter_entity: cfg.filter_entity ?? "",
                filter_warn: cfg.filter_warn ?? FAN_FILTER_WARN,
                temperature_entity: cfg.temperature_entity ?? "",
              }}
              .schema=${this._airSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        ${presets
          ? html`<m3-panel .header=${this._t("editor_fan_presets")}>
              <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
              <div class="panel-content">${this._renderPresets()}</div>
            </m3-panel>`
          : nothing}

        <m3-panel .header=${this._t("editor_humidifier_display")}>
          <ha-icon slot="leading-icon" icon="mdi:view-dashboard-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                ...compactSizeData(cfg),
                preset_style: cfg.preset_style ?? "auto",
                show_oscillate: cfg.show_oscillate ?? true,
                show_direction: cfg.show_direction ?? true,
              }}
              .schema=${this._displaySchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_progress_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_todo_accent_color"), cfg.accent_color, (v) =>
              this._colorChanged("accent_color", v), { key: "accent_color" },
            )}
            ${colorRow(this._t("editor_progress_text_color"), cfg.text_color, (v) =>
              this._colorChanged("text_color", v), { key: "text_color" },
            )}
            ${colorRow(this._t("editor_progress_secondary_text_color"), cfg.secondary_text_color, (v) =>
              this._colorChanged("secondary_text_color", v), { key: "secondary_text_color" },
            )}
            ${colorRow(this._t("editor_progress_card_background"), cfg.card_background, (v) =>
              this._colorChanged("card_background", v), { key: "card_background" },
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_progress_animation")}>
          <ha-icon slot="leading-icon" icon="mdi:wave"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ animation: cfg.animation ?? "auto" }}
              .schema=${[
                {
                  name: "animation",
                  selector: {
                    select: {
                      mode: "dropdown",
                      options: [
                        { value: "auto", label: this._t("editor_progress_animation_auto") },
                        { value: "on", label: this._t("editor_progress_animation_on") },
                        { value: "off", label: this._t("editor_progress_animation_off") },
                      ],
                    },
                  },
                },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_FAN_RADIUS,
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

  static styles = [
    editorStyles,
    css`
      .suggestions {
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin-top: 10px;
      }

      .hint.dim {
        opacity: 0.6;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-fan-card-editor": M3FanCardEditor;
  }
}
