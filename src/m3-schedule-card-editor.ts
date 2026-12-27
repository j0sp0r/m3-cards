import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3ScheduleCardConfig } from "./types";
import { DEFAULT_SCHEDULE_RADIUS, DEFAULT_SCHEDULE_STEP, DEFAULT_SCHEDULE_VALUE_KEY } from "./const";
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
import { SCHEDULE_DAYS } from "./shared/schedule";

/** What the form shows while the key is not set; choosing it takes the key out again. */
const DEFAULTS: Record<string, unknown> = {
  layout: "grouped",
  save: "auto",
  step: DEFAULT_SCHEDULE_STEP,
  read_only: false,
  value_key: DEFAULT_SCHEDULE_VALUE_KEY,
  first_weekday: "auto",
};

@customElement("m3-schedule-card-editor")
export class M3ScheduleCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3ScheduleCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };

  public setConfig(config: M3ScheduleCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_SCHEDULE_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }
  private _emit(config: M3ScheduleCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...(ev.detail.value as Record<string, unknown>) };
    dropCompactSizeDefaults(next);
    // A dropdown's values are text; the step is a number.
    if (next.step !== undefined) next.step = Number(next.step);
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const key of ["name", "icon", "value_key", "value_unit"]) if (!next[key]) delete next[key];
    this._emit(next as unknown as M3ScheduleCardConfig);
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
      this._emit(rest as M3ScheduleCardConfig);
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
      this._emit(rest as M3ScheduleCardConfig);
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

  // ---- schemas --------------------------------------------------------------

  private _choice(name: string, options: [string, string][]): SchemaEntry {
    return { name, selector: { select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } } };
  }

  private _planSchema(): SchemaEntry[] {
    const readOnly = this._config?.read_only === true;
    const step = Number(this._config?.step) || DEFAULT_SCHEDULE_STEP;
    const steps = [...new Set([5, 10, 15, 30, 60, step])].sort((a, b) => a - b);
    const day = new Intl.DateTimeFormat(this._language, { weekday: "long", timeZone: "UTC" });
    return [
      this._choice("layout", [
        ["grouped", this._t("editor_schedule_layout_grouped")],
        ["week", this._t("editor_schedule_layout_week")],
        ["ring", this._t("editor_schedule_layout_ring")],
      ]),
      { name: "read_only", selector: { boolean: {} } },
      ...(readOnly
        ? []
        : [
            this._choice("save", [
              ["auto", this._t("editor_schedule_save_auto")],
              ["confirm", this._t("editor_schedule_save_confirm")],
            ]),
            this._choice("step", steps.map((n) => [String(n), this._t("editor_schedule_step_minutes").replace("{n}", String(n))])),
          ]),
      // The 5th of January 2026 is a Monday.
      this._choice("first_weekday", [
        ["auto", this._t("editor_schedule_first_weekday_auto")],
        ...SCHEDULE_DAYS.map((d, i): [string, string] => [d, day.format(Date.UTC(2026, 0, 5 + i))]),
      ]),
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      animation: "editor_progress_animation",
      entity: "editor_schedule_entity",
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      layout: "editor_schedule_layout",
      save: "editor_schedule_save",
      step: "editor_schedule_step",
      read_only: "editor_schedule_read_only",
      value_key: "editor_schedule_value_key",
      value_unit: "editor_schedule_value_unit",
      first_weekday: "editor_schedule_first_weekday",
      ...COMPACT_SIZE_LABELS,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  // ---- render ---------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_humidifier_device")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:calendar-clock"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ entity: cfg.entity ?? "", name: cfg.name ?? "", icon: cfg.icon ?? "" }}
              .schema=${[
                { name: "entity", required: true, selector: { entity: { domain: ["schedule"] } } },
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_schedule_plan")}>
          <ha-icon slot="leading-icon" icon="mdi:calendar-week-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                layout: cfg.layout ?? "grouped",
                read_only: cfg.read_only ?? false,
                save: cfg.save ?? "auto",
                step: String(Number(cfg.step) || DEFAULT_SCHEDULE_STEP),
                first_weekday: cfg.first_weekday ?? "auto",
              }}
              .schema=${this._planSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <m3-form
              .hass=${this.hass}
              .data=${{ value_key: cfg.value_key ?? DEFAULT_SCHEDULE_VALUE_KEY, value_unit: cfg.value_unit ?? "" }}
              .schema=${[
                { name: "value_key", selector: { text: {} } },
                { name: "value_unit", selector: { text: {} } },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_schedule_value_hint")}</div>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_humidifier_display")}>
          <ha-icon slot="leading-icon" icon="mdi:view-dashboard-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${compactSizeData(cfg)}
              .schema=${compactSizeSchema(cfg, (k) => this._t(k), true)}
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
          defaultRadius: DEFAULT_SCHEDULE_RADIUS,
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

  static styles = editorStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-schedule-card-editor": M3ScheduleCardEditor;
  }
}
