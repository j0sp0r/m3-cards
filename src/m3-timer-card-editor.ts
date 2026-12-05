import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3TimerCardConfig } from "./types";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, editorStyles, type SchemaEntry } from "./shared/editor-helpers";

@customElement("m3-timer-card-editor")
export class M3TimerCardEditor extends LitElement implements LovelaceCardEditor<M3TimerCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3TimerCardConfig;

  public setConfig(config: M3TimerCardConfig): void {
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
      { name: "color", selector: { text: {} } },
      { name: "show_controls", selector: { boolean: {} } },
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
      { name: "glass_background", selector: { boolean: {} } },
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      entity: "editor_timer_entity",
      name: "editor_name",
      icon: "editor_icon",
      color: "editor_timer_color",
      show_controls: "editor_timer_show_controls",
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
    for (const key of ["entity", "name", "icon", "color"] as const) if (!next[key]) delete next[key];
    for (const key of ["show_controls", "show_finished", "show_header"] as const) if (next[key] === true) delete next[key];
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
      show_finished: c.show_finished ?? true,
      hide_when_empty: c.hide_when_empty ?? false,
      show_header: c.show_header ?? true,
      wave_style: c.wave_style ?? "wavy",
      glass_background: c.glass_background ?? true,
    };
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${data}
        .schema=${this._schema()}
        .computeLabel=${this._computeLabel}
        @value-changed=${this._valueChanged}
      ></ha-form>
      <p class="hint">${this._t("editor_timer_hint")}</p>
    `;
  }

  static styles = [
    editorStyles,
    css`
      .hint {
        font-size: 12px;
        opacity: 0.7;
        margin: 12px 0 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-timer-card-editor": M3TimerCardEditor;
  }
}
