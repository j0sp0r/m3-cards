import { LitElement, html, nothing } from "lit";
import { renderAnimationPanel, renderDetailModeField, renderFontScaleField, renderHapticsField, renderIconShapeField } from "./shared/appearance-editor";
import { customElement, property, state } from "lit/decorators.js";
import type {
  HomeAssistant,
  LovelaceCardEditor,
  M3HeadingCardConfig,
  M3HeadingChipConfig,
  StatusRule,
} from "./types";
import { renderStateRulesEditor, stateRulesEditorStyles } from "./shared/state-rules-editor";
import {
  HEADING_TITLE_SIZE,
  HEADING_TITLE_SIZE_MAX,
  HEADING_TITLE_SIZE_MIN,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import {
  colorRow,
  editorStyles,
  fireEvent,
  type SchemaEntry,
} from "./shared/editor-helpers";

@customElement("m3-heading-card-editor")
export class M3HeadingCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3HeadingCardConfig;

  public setConfig(config: M3HeadingCardConfig): void {
    this._config = config;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _style(): string {
    return this._config?.style ?? "simple";
  }

  private _emit(config: M3HeadingCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _variantSchema(): SchemaEntry[] {
    return [
      {
        name: "style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "simple", label: this._t("editor_heading_style_simple") },
              { value: "status", label: this._t("editor_heading_style_status") },
              { value: "divider", label: this._t("editor_heading_style_divider") },
              { value: "card", label: this._t("editor_heading_style_card") },
              {
                value: "collapsible",
                label: this._t("editor_heading_style_collapsible"),
              },
            ],
          },
        },
      },
    ];
  }

  private _contentSchema(): SchemaEntry[] {
    // The divider has no title and no icon at all, so offering them would be
    // offering controls that change nothing.
    if (this._style === "divider") {
      return [{ name: "label", selector: { text: {} } }, { name: "connect_cards", selector: { boolean: {} } }];
    }
    return [
      { name: "title", required: true, selector: { text: {} } },
      { name: "show_icon", selector: { boolean: {} } },
      { name: "icon", selector: { icon: {} } },
      {
        name: "title_size",
        selector: {
          number: {
            min: HEADING_TITLE_SIZE_MIN,
            max: HEADING_TITLE_SIZE_MAX,
            mode: "slider",
          },
        },
      },
      { name: "tap_action", selector: { ui_action: {} } },
      { name: "connect_cards", selector: { boolean: {} } },
    ];
  }

  private _statusSchema(): SchemaEntry[] {
    return [
      ...(this._style === "card" ? [{ name: "subtitle", selector: { text: {} } }] : []),
      { name: "badge", selector: { text: {} } },
      {
        name: "count_entities",
        selector: { entity: { multiple: true } },
      },
      { name: "decimals", selector: { number: { min: 0, max: 4, mode: "box" } } },
      ...(this._style === "status"
        ? [
            {
              name: "badge_position",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "title", label: this._t("editor_heading_badge_title") },
                    { value: "right", label: this._t("editor_heading_badge_right") },
                  ],
                },
              },
            },
          ]
        : []),
    ];
  }

  private _actionSchema(): SchemaEntry[] {
    return [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "tap_action", selector: { ui_action: {} } },
    ];
  }

  private _chipSchema(chip: M3HeadingChipConfig): SchemaEntry[] {
    return [
      ...this._actionSchema().slice(0, 2),
      { name: "entity", selector: { entity: {} } },
      { name: "count_entities", selector: { entity: { multiple: true } } },
      ...(chip.entity || chip.count_entities?.length ? [{ name: "show_zero", selector: { boolean: {} } }] : []),
      ...this._actionSchema().slice(2),
    ];
  }

  private _setChips(chips: M3HeadingChipConfig[]): void {
    if (!this._config) return;
    const { actions: _drop, ...rest } = this._config;
    this._emit(chips.length ? { ...rest, actions: chips } : rest);
  }

  private _patchChip(index: number, patch: Record<string, unknown>): void {
    const chip: Record<string, unknown> = { ...this._config?.actions?.[index], ...patch };
    for (const [k, v] of Object.entries(chip)) {
      if (v === "" || v === undefined || v === null || v === false || (Array.isArray(v) && !v.length)) delete chip[k];
    }
    this._setChips((this._config?.actions ?? []).map((c, i) => (i === index ? (chip as M3HeadingChipConfig) : c)));
  }

  private _moveChip(index: number, by: number): void {
    const chips = [...(this._config?.actions ?? [])];
    const [chip] = chips.splice(index, 1);
    chips.splice(index + by, 0, chip);
    this._setChips(chips);
  }

  private _renderChips() {
    const chips = this._config?.actions ?? [];
    return html`
      <div class="hint">${this._t("editor_heading_actions_hint")}</div>
      ${chips.map((raw, i) => {
        const chip = raw ?? {};
        const name = chip.name || (chip.entity && this.hass?.states[chip.entity]?.attributes?.friendly_name) || chip.entity;
        return html`
          <div class="entry-block">
            <div class="entry-head">
              <div class="entry-title">${name || `${i + 1}`}</div>
              <button type="button" class="icon-btn" aria-label=${this._t("editor_move_up")} ?disabled=${i === 0} @click=${() => this._moveChip(i, -1)}>
                <ha-icon icon="mdi:arrow-up"></ha-icon>
              </button>
              <button type="button" class="icon-btn" aria-label=${this._t("editor_move_down")} ?disabled=${i === chips.length - 1} @click=${() => this._moveChip(i, 1)}>
                <ha-icon icon="mdi:arrow-down"></ha-icon>
              </button>
              <button type="button" class="icon-btn" aria-label=${this._t("editor_remove")} @click=${() => this._setChips(chips.filter((_, j) => j !== i))}>
                <ha-icon icon="mdi:close"></ha-icon>
              </button>
            </div>
            <m3-form
              .hass=${this.hass}
              .data=${chip}
              .schema=${this._chipSchema(chip)}
              .computeLabel=${this._computeLabel}
              @value-changed=${(ev: CustomEvent) => {
                ev.stopPropagation();
                this._patchChip(i, ev.detail.value as Record<string, unknown>);
              }}
            ></m3-form>
            ${colorRow(this._t("editor_color"), chip.color, (v) => this._patchChip(i, { color: v }), { key: "color" })}
          </div>
        `;
      })}
      <button type="button" class="add-btn" @click=${() => this._setChips([...chips, { icon: "mdi:lightbulb" }])}>
        <ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_add_button")}
      </button>
    `;
  }

  private _behaviorSchema(): SchemaEntry[] {
    return [
      { name: "default_collapsed", selector: { boolean: {} } },
      {
        name: "collapse_state_entity",
        selector: { entity: { domain: "input_boolean" } },
      },
      // A helper holds the state itself; the memory only matters without one.
      ...(this._config?.collapse_state_entity
        ? []
        : [
            {
              name: "collapse_memory",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "device", label: this._t("editor_collapse_device") },
                    { value: "session", label: this._t("editor_collapse_session") },
                  ],
                },
              },
            },
          ]),
      { name: "scroll_on_expand", selector: { boolean: {} } },
    ];
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = ev.detail.value as Record<string, unknown>;
    const next: Record<string, unknown> = { ...this._config, ...patch };
    for (const key of ["title", "label", "icon", "badge", "subtitle", "collapse_state_entity"]) {
      if (next[key] === "") delete next[key];
    }
    // Defaults stay out of the YAML.
    if (next.collapse_memory === "device") delete next.collapse_memory;
    if (next.badge_position === "title") delete next.badge_position;
    if (next.decimals === undefined || next.decimals === null || next.decimals === "") delete next.decimals;
    if (next.scroll_on_expand === false) delete next.scroll_on_expand;
    if (next.detail_mode === "sheet") delete next.detail_mode;
    if (next.connect_cards === false) delete next.connect_cards;
    if (Array.isArray(next.count_entities) && next.count_entities.length === 0) {
      delete next.count_entities;
    }
    this._emit(next as unknown as M3HeadingCardConfig);
  }

  private _rulesChanged = (rules: StatusRule[]): void => {
    if (!this._config) return;
    const { states: _drop, ...rest } = this._config;
    this._emit(rules.length ? { ...rest, states: rules } : rest);
  };

  private _actionChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = ev.detail.value as Record<string, unknown>;
    const action: Record<string, unknown> = { ...this._config.action, ...patch };
    for (const [k, v] of Object.entries(action)) {
      if (v === "" || v === undefined || v === null) delete action[k];
    }
    if (Object.keys(action).length === 0) {
      const { action: _drop, ...rest } = this._config;
      this._emit(rest as M3HeadingCardConfig);
      return;
    }
    this._emit({ ...this._config, action } as M3HeadingCardConfig);
  }

  private _colorChanged(value: string): void {
    if (!this._config) return;
    if (value) {
      this._emit({ ...this._config, color: value });
    } else {
      const { color: _drop, ...rest } = this._config;
      this._emit(rest as M3HeadingCardConfig);
    }
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labelMap: Record<string, TranslationKey> = {
      style: "editor_style",
      title: "editor_title",
      label: "editor_heading_label",
      icon: "editor_icon",
      show_icon: "editor_show_icon",
      title_size: "editor_heading_title_size",
      tap_action: "editor_tap_action",
      badge: "editor_heading_badge",
      subtitle: "editor_heading_subtitle",
      count_entities: "editor_count_entities",
      decimals: "editor_decimals",
      badge_position: "editor_heading_badge_position",
      name: "editor_label",
      entity: "editor_entity",
      show_zero: "editor_heading_show_zero",
      default_collapsed: "editor_default_collapsed",
      collapse_state_entity: "editor_collapse_state_entity",
      collapse_memory: "editor_collapse_memory",
      scroll_on_expand: "editor_room_scroll_on_expand",
      connect_cards: "editor_heading_connect_cards",
    };
    const key = labelMap[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _computeHelper = (schema: SchemaEntry): string | undefined =>
    schema.name === "connect_cards" ? this._t("editor_heading_connect_cards_helper") : undefined;

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    const style = this._style;

    const contentData =
      style === "divider"
        ? { label: cfg.label ?? "", connect_cards: cfg.connect_cards ?? false }
        : {
            title: cfg.title ?? "",
            show_icon: cfg.show_icon ?? true,
            icon: cfg.icon ?? "",
            title_size: cfg.title_size ?? HEADING_TITLE_SIZE,
            tap_action: cfg.tap_action,
            connect_cards: cfg.connect_cards ?? false,
          };

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_style")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:shape-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ style }}
              .schema=${this._variantSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_content")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:format-text"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${contentData}
              .schema=${this._contentSchema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></m3-form>
            ${colorRow(this._t("editor_color"), cfg.color, (v) => this._colorChanged(v), { key: "color" })}
            ${renderFontScaleField({
              hass: this.hass,
              language: this._language,
              config: this._config,
              onValueChanged: this._valueChanged.bind(this),
            })}
            ${renderIconShapeField({
              hass: this.hass,
              language: this._language,
              config: this._config,
              onValueChanged: this._valueChanged.bind(this),
            })}
            ${renderHapticsField({
              hass: this.hass,
              language: this._language,
              config: this._config,
              onValueChanged: this._valueChanged.bind(this),
            })}
          </div>
        </m3-panel>

        ${style === "status" || style === "card"
          ? html`
              <m3-panel .header=${this._t("editor_heading_status")}>
                <ha-icon slot="leading-icon" icon="mdi:counter"></ha-icon>
                <div class="panel-content">
                  <m3-form
                    .hass=${this.hass}
                    .data=${{ subtitle: cfg.subtitle ?? "", badge: cfg.badge ?? "", count_entities: cfg.count_entities ?? [], decimals: cfg.decimals, badge_position: cfg.badge_position ?? "title" }}
                    .schema=${this._statusSchema()}
                    .computeLabel=${this._computeLabel}
                    @value-changed=${this._valueChanged}
                  ></m3-form>
                  <div class="hint">${this._t("editor_heading_count_hint")}</div>
                  ${style === "status"
                    ? renderStateRulesEditor({
                        hass: this.hass,
                        rules: cfg.states ?? [],
                        onChange: this._rulesChanged,
                        t: (key) => this._t(key),
                        hint: "editor_heading_states_hint",
                      })
                    : nothing}
                  <div class="action-block">
                    <div class="hint">${this._t("editor_heading_action")}</div>
                    <m3-form
                      .hass=${this.hass}
                      .data=${cfg.action ?? {}}
                      .schema=${this._actionSchema()}
                      .computeLabel=${this._computeLabel}
                      @value-changed=${this._actionChanged}
                    ></m3-form>
                  </div>
                </div>
              </m3-panel>
              <m3-panel .header=${this._t("editor_heading_actions")}>
                <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
                <div class="panel-content">
                  ${this._renderChips()}
                  ${cfg.actions?.some((a) => a?.entity)
                    ? renderDetailModeField({
                        hass: this.hass,
                        language: this._language,
                        config: this._config,
                        onValueChanged: this._valueChanged.bind(this),
                      })
                    : nothing}
                </div>
              </m3-panel>
            `
          : nothing}

        ${style === "collapsible"
          ? html`
              <m3-panel .header=${this._t("editor_behavior")}>
                <ha-icon slot="leading-icon" icon="mdi:chevron-down"></ha-icon>
                <div class="panel-content">
                  <m3-form
                    .hass=${this.hass}
                    .data=${{
                      default_collapsed: cfg.default_collapsed ?? false,
                      collapse_state_entity: cfg.collapse_state_entity ?? "",
                      collapse_memory: cfg.collapse_memory ?? "device",
                      scroll_on_expand: cfg.scroll_on_expand ?? false,
                    }}
                    .schema=${this._behaviorSchema()}
                    .computeLabel=${this._computeLabel}
                    @value-changed=${this._valueChanged}
                  ></m3-form>
                  <div class="hint">${this._t("editor_heading_collapse_hint")}</div>
                </div>
              </m3-panel>
            `
          : nothing}
        ${renderAnimationPanel({ hass: this.hass, language: this._language, config: this._config, onValueChanged: this._valueChanged.bind(this) })}
      </m3-frame>
    `;
  }

  static styles = [
    editorStyles,
    stateRulesEditorStyles,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-heading-card-editor": M3HeadingCardEditor;
  }
}
