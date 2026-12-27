import { DEFAULT_HEATING_RADIUS } from "./const";
import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3HeatingCardConfig, M3HeatingChipConfig, M3HeatingRoomConfig } from "./types";
import { localize, type TranslationKey } from "./localize";
import { initAppearanceState, renderSimpleAppearance, type AppearanceState } from "./shared/appearance-editor";
import { fireEvent, editorStyles, type SchemaEntry } from "./shared/editor-helpers";

@customElement("m3-heating-card-editor")
export class M3HeatingCardEditor extends LitElement implements LovelaceCardEditor<M3HeatingCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3HeatingCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3HeatingCardConfig): void {
    this._appearance = initAppearanceState(config, DEFAULT_HEATING_RADIUS);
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
      { name: "entity", selector: { entity: { domain: "climate" } } },
      ...(this._config?.entity ? [] : [{ name: "entities", selector: { entity: { domain: "climate", multiple: true } } }]),
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "color", selector: { color: {} }, look: "color" },
      { name: "color_by_temperature", selector: { boolean: {} } },
      { name: "show_humidity", selector: { boolean: {} } },
      ...(this._config?.entity && this._config?.show_humidity
        ? [{ name: "humidity_entity", selector: { entity: { domain: "sensor", device_class: "humidity" } } }]
        : []),
      { name: "columns", selector: { number: { min: 1, max: 6, mode: "box" } } },
      { name: "tile_size", selector: { number: { min: 90, max: 400, step: 10, mode: "box", unit_of_measurement: "px" } } },
      { name: "tile_height", selector: { number: { min: 90, max: 400, step: 10, mode: "box", unit_of_measurement: "px" } } },
      { name: "step", selector: { number: { min: 0.1, max: 2, step: 0.1, mode: "box", unit_of_measurement: "°" } } },
      { name: "show_header", selector: { boolean: {} } },
      { name: "show_arrows", selector: { boolean: {} } },
      { name: "show_now_line", selector: { boolean: {} } },
      { name: "shape_by_state", selector: { boolean: {} } },
      {
        name: "off_style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "grey", label: this._t("editor_heating_off_grey") },
              { value: "plain", label: this._t("editor_heating_off_plain") },
            ],
          },
        },
      },
      {
        name: "power_position",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "left", label: this._t("editor_heating_power_left") },
              { value: "right", label: this._t("editor_heating_power_right") },
            ],
          },
        },
      },
      ...this._foldSchema(),
    ];
  }

  /** A listed thermostat's own name, icon and humidity sensor. */
  private _renderRoom(item: string | M3HeatingRoomConfig) {
    const room = typeof item === "string" ? { entity: item } : item;
    const known = this.hass?.states[room.entity]?.attributes.friendly_name as string | undefined;
    const schema: SchemaEntry[] = [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      ...(this._config?.show_humidity ? [{ name: "humidity_entity", selector: { entity: { domain: "sensor", device_class: "humidity" } } }] : []),
    ];
    return html`<m3-panel .header=${room.name || known || room.entity}>
      <m3-form
        .hass=${this.hass}
        .data=${room}
        .schema=${schema}
        .computeLabel=${this._computeLabel}
        @value-changed=${(ev: CustomEvent) => {
          ev.stopPropagation();
          this._setRoom(room.entity, ev.detail.value as Partial<M3HeatingRoomConfig>);
        }}
      ></m3-form>
    </m3-panel>`;
  }

  private _setRoom(entity: string, value: Partial<M3HeatingRoomConfig>): void {
    if (!this._config) return;
    const entities = (this._config.entities ?? []).map((e) => {
      if ((typeof e === "string" ? e : e.entity) !== entity) return e;
      const next = { ...(typeof e === "string" ? {} : e), ...value, entity };
      for (const key of ["name", "icon", "humidity_entity"] as const) if (!next[key]) delete next[key];
      return Object.keys(next).length > 1 ? next : entity;
    });
    this._config = { ...this._config, entities };
    fireEvent(this, "config-changed", { config: this._config });
  }

  /** Folding needs the header and a card round the tiles, so not with `entity`. */
  private _foldSchema(): SchemaEntry[] {
    const c = this._config;
    if (c?.entity || c?.show_header === false) return [];
    return [
      { name: "collapsible", selector: { boolean: {} } },
      ...(c?.collapsible
        ? [
            { name: "default_collapsed", selector: { boolean: {} } },
            {
              name: "collapse_memory",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "device", label: this._t("editor_vacuum_collapse_device") },
                    { value: "session", label: this._t("editor_vacuum_collapse_session") },
                  ],
                },
              },
            },
            { name: "collapse_state_entity", selector: { entity: { domain: "input_boolean" } } },
          ]
        : []),
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      entity: "editor_heating_entity",
      entities: "editor_heating_entities",
      name: "editor_name",
      icon: "editor_icon",
      tap_action: "editor_tap_action",
      color: "editor_heating_color",
      color_by_temperature: "editor_heating_color_by_temperature",
      show_humidity: "editor_heating_show_humidity",
      humidity_entity: "editor_heating_humidity_entity",
      columns: "editor_heating_columns",
      tile_size: "editor_tile_size",
      tile_height: "editor_tile_height",
      step: "editor_heating_step",
      show_header: "editor_heating_show_header",
      show_arrows: "editor_heating_show_arrows",
      show_now_line: "editor_heating_show_now_line",
      shape_by_state: "editor_heating_shape_by_state",
      off_style: "editor_heating_off_style",
      power_position: "editor_heating_power_position",
      glass_background: "editor_glass_background",
      collapsible: "editor_vacuum_collapsible",
      default_collapsed: "editor_vacuum_default_collapsed",
      collapse_memory: "editor_vacuum_collapse_memory",
      collapse_state_entity: "editor_appliance_collapse_state_entity",
    };
    const key = labels[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const value = ev.detail.value as Record<string, unknown>;
    const next = { ...this._config, ...value } as M3HeatingCardConfig;
    // The picker hands back plain ids; a thermostat with its own name or icon
    // keeps them, so editing the list in the form does not drop YAML detail.
    if (Array.isArray(value.entities)) {
      const old = new Map((this._config.entities ?? []).map((e) => [typeof e === "string" ? e : e.entity, e]));
      next.entities = (value.entities as string[]).map((id) => old.get(id) ?? id);
      if (!next.entities.length) delete next.entities;
    }
    for (const key of ["name", "icon", "color", "entity"] as const) if (!next[key]) delete next[key];
    if (next.show_header === true) delete next.show_header;
    if (next.shape_by_state === true) delete next.shape_by_state;
    for (const key of ["show_arrows", "show_now_line", "color_by_temperature", "show_humidity"] as const) if (!next[key]) delete next[key];
    if (!next.humidity_entity) delete next.humidity_entity;
    if (!next.collapsible) {
      delete next.collapsible;
      delete next.default_collapsed;
      delete next.collapse_memory;
      delete next.collapse_state_entity;
    }
    if (!next.default_collapsed) delete next.default_collapsed;
    if (!next.collapse_state_entity) delete next.collapse_state_entity;
    if (!next.collapse_memory || next.collapse_memory === "device") delete next.collapse_memory;
    if (!next.columns) delete next.columns;
    if (!next.tile_size) delete next.tile_size;
    if (!next.tile_height) delete next.tile_height;
    if (!next.step) delete next.step;
    if (!next.power_position || next.power_position === "left") delete next.power_position;
    if (!next.off_style || next.off_style === "grey") delete next.off_style;
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  private _setChips(chips: M3HeatingChipConfig[]): void {
    const { chips: _removed, ...rest } = this._config!;
    this._config = chips.length ? { ...rest, chips } : rest;
    fireEvent(this, "config-changed", { config: this._config });
  }

  /** The buttons under the tiles: everything to eco, a window check. */
  private _renderChips() {
    const chips = this._config?.chips ?? [];
    return html`<m3-panel .header=${this._t("editor_heating_chips")}>
      <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
      <div class="panel-content">
        ${chips.map(
          (chip, index) => html`<m3-panel .header=${chip.name || `#${index + 1}`}>
            <div class="panel-content">
              <m3-form
                .hass=${this.hass}
                .data=${chip}
                .schema=${[
                  { name: "name", selector: { text: {} } },
                  { name: "icon", selector: { icon: {} } },
                  { name: "tap_action", selector: { ui_action: {} } },
                ]}
                .computeLabel=${this._computeLabel}
                @value-changed=${(ev: CustomEvent) => {
                  ev.stopPropagation();
                  const next = { ...chip, ...(ev.detail.value as M3HeatingChipConfig) };
                  for (const key of ["name", "icon", "tap_action"] as const) if (!next[key]) delete next[key];
                  this._setChips(chips.map((c, i) => (i === index ? next : c)));
                }}
              ></m3-form>
              <button type="button" class="del-btn" @click=${() => this._setChips(chips.filter((_, i) => i !== index))}>
                <ha-icon icon="mdi:trash-can-outline"></ha-icon>${this._t("editor_sb_remove")}
              </button>
            </div>
          </m3-panel>`,
        )}
        <button type="button" class="add-btn" @click=${() => this._setChips([...chips, {}])}>
          <ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_sb_add")}
        </button>
      </div>
    </m3-panel>`;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const data = {
      ...c,
      entities: (c.entities ?? []).map((e) => (typeof e === "string" ? e : e.entity)),
      show_header: c.show_header ?? true,
      show_arrows: c.show_arrows ?? false,
      color_by_temperature: c.color_by_temperature ?? false,
      show_humidity: c.show_humidity ?? false,
      show_now_line: c.show_now_line ?? false,
      shape_by_state: c.shape_by_state ?? true,
      off_style: c.off_style ?? "grey",
      power_position: c.power_position ?? "left",
      collapsible: c.collapsible ?? false,
      default_collapsed: c.default_collapsed ?? false,
      collapse_memory: c.collapse_memory ?? "device",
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
        ${!c.entity && c.entities?.length
          ? html`<div class="rooms">
              <p class="hint">${this._t("editor_heating_rooms")}</p>
              ${c.entities.map((e) => this._renderRoom(e))}
            </div>`
          : nothing}
        <p class="hint">${this._t("editor_heating_hint")}</p>
        ${c.entity ? nothing : this._renderChips()}
        ${renderSimpleAppearance({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_HEATING_RADIUS,
          state: this._appearance,
          setState: (state) => (this._appearance = state),
          write: (config) => {
            this._config = config as M3HeatingCardConfig;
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
    "m3-heating-card-editor": M3HeatingCardEditor;
  }
}
