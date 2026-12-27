import { timeButtonLabel, timeButtons } from "./shared/timer-list";
import { DEFAULT_TIMER_RADIUS, DEFAULT_TIMER_TIME_BUTTONS, TIMER_TIME_BUTTON_CHOICES } from "./const";
import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3TimerCardConfig } from "./types";
import { localize, type TranslationKey } from "./localize";
import { initAppearanceState, renderSimpleAppearance, type AppearanceState } from "./shared/appearance-editor";
import { fireEvent, editorStyles, type SchemaEntry } from "./shared/editor-helpers";

@customElement("m3-timer-card-editor")
export class M3TimerCardEditor extends LitElement implements LovelaceCardEditor<M3TimerCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3TimerCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3TimerCardConfig): void {
    this._appearance = initAppearanceState(config, DEFAULT_TIMER_RADIUS);
    this._config = config;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _schema(): SchemaEntry[] {
    return [
      { name: "entity", selector: { entity: { domain: "timer_list" } } },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "color", selector: { color: {} }, look: "color" },
      { name: "tap_action", selector: { ui_action: {} } },
      { name: "timer_tap_action", selector: { ui_action: {} } },
      { name: "show_controls", selector: { boolean: {} } },
      ...(this._config?.show_controls === false
        ? []
        : [
            {
              name: "time_buttons",
              selector: {
                select: {
                  multiple: true,
                  mode: "list",
                  options: [...new Set([...TIMER_TIME_BUTTON_CHOICES, ...this._timeButtons()])]
                    .sort((a, b) => a - b)
                    .map((m) => ({ value: String(m), label: timeButtonLabel(this._t("timer_add"), m, this._language) })),
                },
              },
            },
          ]),
      { name: "show_finished", selector: { boolean: {} } },
      { name: "hide_when_empty", selector: { boolean: {} } },
      { name: "show_header", selector: { boolean: {} } },
      {
        name: "wave_style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "wavy", label: this._t("editor_timer_wave_wavy") },
              { value: "flat", label: this._t("editor_timer_wave_flat") },
            ],
          },
        },
      },
    ];
  }

  private _timeButtons(): number[] {
    return timeButtons(this._config?.time_buttons, DEFAULT_TIMER_TIME_BUTTONS);
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      entity: "editor_timer_entity",
      name: "editor_name",
      icon: "editor_icon",
      color: "editor_timer_color",
      tap_action: "editor_tap_action",
      timer_tap_action: "editor_timer_timer_tap_action",
      show_controls: "editor_timer_show_controls",
      time_buttons: "editor_timer_time_buttons",
      show_finished: "editor_timer_show_finished",
      hide_when_empty: "editor_timer_hide_when_empty",
      show_header: "editor_timer_show_header",
      wave_style: "editor_timer_wave_style",
      glass_background: "editor_glass_background",
    };
    const key = labels[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next = { ...this._config, ...(ev.detail.value as Record<string, unknown>) } as M3TimerCardConfig;
    for (const key of ["entity", "name", "icon", "color", "tap_action", "timer_tap_action"] as const) if (!next[key]) delete next[key];
    for (const key of ["show_controls", "show_finished", "show_header"] as const) if (next[key] === true) delete next[key];
    if ("time_buttons" in next) {
      const minutes = timeButtons(next.time_buttons, DEFAULT_TIMER_TIME_BUTTONS).sort((a, b) => a - b);
      if (String(minutes) === String(DEFAULT_TIMER_TIME_BUTTONS)) delete next.time_buttons;
      else next.time_buttons = minutes;
    }
    if (!next.hide_when_empty) delete next.hide_when_empty;
    if (next.wave_style === "wavy") delete next.wave_style;
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const data = {
      ...c,
      show_controls: c.show_controls ?? true,
      time_buttons: this._timeButtons().map(String),
      show_finished: c.show_finished ?? true,
      hide_when_empty: c.hide_when_empty ?? false,
      show_header: c.show_header ?? true,
      wave_style: c.wave_style ?? "wavy",
    };
    return html`
      <m3-frame>
        <m3-form
          .hass=${this.hass}
          .data=${data}
          .schema=${this._schema()}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._valueChanged}
        ></m3-form>
        <p class="hint">${this._t("editor_timer_hint")}</p>
        ${renderSimpleAppearance({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_TIMER_RADIUS,
          state: this._appearance,
          setState: (state) => (this._appearance = state),
          write: (config) => {
            this._config = config as M3TimerCardConfig;
            fireEvent(this, "config-changed", { config: this._config });
          },
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
        })}
      </m3-frame>
    `;
  }

  static styles = [
    editorStyles,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-timer-card-editor": M3TimerCardEditor;
  }
}
