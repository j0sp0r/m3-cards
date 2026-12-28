import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardConfig, LovelaceCardEditor, M3PopupCardConfig } from "./types";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, colorRow, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { renderFontScaleField } from "./shared/appearance-editor";
import { renderGroupCardsListEditor, groupCardsListStyles } from "./shared/group-cards-editor";

@customElement("m3-popup-card-editor")
export class M3PopupCardEditor extends LitElement implements LovelaceCardEditor<M3PopupCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3PopupCardConfig;
  @state() private _showPicker = false;

  public setConfig(config: M3PopupCardConfig): void {
    this._config = config;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3PopupCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _itemLabel(card: LovelaceCardConfig, index: number): string {
    const type = typeof card.type === "string" ? card.type.replace(/^custom:/, "") : "";
    const entity = typeof card.entity === "string" ? card.entity : undefined;
    const name = entity
      ? ((this.hass?.states[entity]?.attributes.friendly_name as string | undefined) ?? entity)
      : undefined;
    return name ? `${type} — ${name}` : type || `#${index + 1}`;
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next = { ...this._config, ...(ev.detail.value as Record<string, unknown>) } as M3PopupCardConfig;
    // An emptied optional field leaves the config rather than staying as "".
    for (const key of ["title", "icon", "width", "height", "mobile_width", "mobile_height"] as const) if (!next[key]) delete next[key];
    if (!next.return_to_origin) delete next.return_to_origin;
    this._emit(next);
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      hash: "editor_popup_hash",
      title: "editor_title",
      icon: "editor_icon",
      return_to_origin: "editor_popup_return_to_origin",
      glass_background: "editor_glass_background",
      animation: "editor_progress_animation",
      width: "editor_popup_width",
      height: "editor_popup_height",
      mobile_width: "editor_popup_mobile_width",
      mobile_height: "editor_popup_mobile_height",
    };
    const key = labels[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _computeHelper = (schema: SchemaEntry): string | undefined =>
    schema.name === "hash"
      ? this._t("editor_popup_hash_helper")
      : schema.name === "return_to_origin"
        ? this._t("editor_popup_return_to_origin_helper")
      : schema.name === "width" || schema.name === "height"
        ? this._t("editor_popup_size_helper")
        : schema.name === "mobile_width" || schema.name === "mobile_height"
          ? this._t("editor_popup_mobile_size_helper")
          : undefined;

  private _colorChanged(key: "card_background" | "text_color" | "secondary_text_color", value: string): void {
    if (!this._config) return;
    const next = { ...this._config };
    if (value) next[key] = value;
    else delete next[key];
    this._emit(next);
  }

  private _appearanceSchema(): SchemaEntry[] {
    return [
      { name: "width", selector: { text: {} } },
      { name: "height", selector: { text: {} } },
      { name: "mobile_width", selector: { text: {} } },
      { name: "mobile_height", selector: { text: {} } },
      { name: "glass_background", selector: { boolean: {} } },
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
    ];
  }

  private _schema(): SchemaEntry[] {
    return [
      { name: "hash", required: true, selector: { text: {} } },
      { name: "title", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "return_to_origin", selector: { boolean: {} } },
    ];
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const data = {
      hash: this._config.hash ?? "",
      title: this._config.title ?? "",
      icon: this._config.icon ?? "",
      return_to_origin: this._config.return_to_origin ?? false,
    };
    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_popup_section")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:dock-bottom"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${data}
              .schema=${this._schema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_appearance")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                width: this._config.width !== undefined ? String(this._config.width) : "",
                height: this._config.height !== undefined ? String(this._config.height) : "",
                mobile_width: this._config.mobile_width !== undefined ? String(this._config.mobile_width) : "",
                mobile_height: this._config.mobile_height !== undefined ? String(this._config.mobile_height) : "",
                glass_background: this._config.glass_background !== false,
                animation: this._config.animation ?? "auto",
              }}
              .schema=${this._appearanceSchema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></m3-form>
            ${renderFontScaleField({ hass: this.hass, language: this._language, config: this._config, onValueChanged: this._valueChanged.bind(this) })}
            ${colorRow(this._t("editor_progress_card_background"), this._config.card_background, (v) =>
              this._colorChanged("card_background", v), { key: "card_background" },
            )}
            ${colorRow(this._t("editor_progress_text_color"), this._config.text_color, (v) =>
              this._colorChanged("text_color", v), { key: "text_color" },
            )}
            ${colorRow(this._t("editor_progress_secondary_text_color"), this._config.secondary_text_color, (v) =>
              this._colorChanged("secondary_text_color", v), { key: "secondary_text_color" },
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_group_cards")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:view-stream-outline"></ha-icon>
          <div class="panel-content">
            ${renderGroupCardsListEditor({
              hass: this.hass,
              cards: this._config.cards ?? [],
              showPicker: this._showPicker,
              onCardsChange: (cards) => this._config && this._emit({ ...this._config, cards }),
              onShowPickerChange: (show) => {
                this._showPicker = show;
              },
              itemLabel: (card, index) => this._itemLabel(card, index),
              addLabel: this._t("editor_group_add_card"),
              removeLabel: this._t("editor_remove"),
              moveUpLabel: this._t("editor_move_up"),
              moveDownLabel: this._t("editor_move_down"),
              duplicateLabel: this._t("editor_group_duplicate"),
              emptyLabel: this._t("editor_group_empty"),
              noVisualEditorLabel: this._t("editor_group_no_visual_editor"),
              addOtherHint: this._t("editor_group_add_other_hint"),
            })}
          </div>
        </m3-panel>
      </m3-frame>
    `;
  }

  static styles = [editorStyles, groupCardsListStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-popup-card-editor": M3PopupCardEditor;
  }
}
