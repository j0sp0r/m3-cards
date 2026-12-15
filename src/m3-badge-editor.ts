import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, M3BadgeConfig } from "./types";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { renderDetailModeField } from "./shared/appearance-editor";

@customElement("m3-badge-editor")
export class M3BadgeEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3BadgeConfig;

  public setConfig(config: M3BadgeConfig): void {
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
      { name: "entity", required: true, selector: { entity: {} } },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "color", selector: { text: {} } },
      {
        name: "layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "stacked", label: this._t("editor_badge_layout_stacked") },
              { value: "inline", label: this._t("editor_badge_layout_inline") },
            ],
          },
        },
      },
      { name: "show_name", selector: { boolean: {} } },
      { name: "show_state", selector: { boolean: {} } },
      { name: "show_icon", selector: { boolean: {} } },
      { name: "tap_action", selector: { ui_action: {} } },
      { name: "hold_action", selector: { ui_action: {} } },
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      entity: "editor_entity",
      name: "editor_name",
      icon: "editor_icon",
      color: "editor_badge_color",
      layout: "editor_badge_layout",
      show_name: "editor_badge_show_name",
      show_state: "editor_badge_show_state",
      show_icon: "editor_badge_show_icon",
      tap_action: "editor_tap_action",
      hold_action: "editor_hold_action",
    };
    const key = labels[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _computeHelper = (schema: SchemaEntry): string | undefined =>
    schema.name === "color" ? this._t("editor_badge_color_helper") : undefined;

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next = { ...this._config, ...(ev.detail.value as Record<string, unknown>) } as M3BadgeConfig;
    for (const key of ["name", "icon", "color"] as const) if (!next[key]) delete next[key];
    if (next.layout === "stacked") delete next.layout;
    if (next.detail_mode === "more_info") delete next.detail_mode;
    for (const key of ["show_name", "show_state", "show_icon"] as const) if (next[key] === true) delete next[key];
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const data = {
      ...c,
      layout: c.layout ?? "stacked",
      show_name: c.show_name ?? true,
      show_state: c.show_state ?? true,
      show_icon: c.show_icon ?? true,
    };
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${data}
        .schema=${this._schema()}
        .computeLabel=${this._computeLabel}
        .computeHelper=${this._computeHelper}
        @value-changed=${this._valueChanged}
      ></ha-form>
      ${renderDetailModeField({
        hass: this.hass,
        language: this._language,
        config: this._config,
        onValueChanged: (ev: CustomEvent) => this._valueChanged(ev),
      })}
      <p class="hint">${this._t("editor_badge_states_hint")}</p>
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
    "m3-badge-editor": M3BadgeEditor;
  }
}
