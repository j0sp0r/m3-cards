import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HistoryEntityConfig, HomeAssistant, LovelaceCardEditor, M3HistoryCardConfig, StatusRule } from "./types";
import {
  DEFAULT_HISTORY_BAR_HEIGHT,
  DEFAULT_HISTORY_RADIUS,
  DEFAULT_HISTORY_RANGES,
  HISTORY_BAR_HEIGHT_MAX,
  HISTORY_BAR_HEIGHT_MIN,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { colorRow, editorStyles, fireEvent, type SchemaEntry } from "./shared/editor-helpers";
import { radiusLabelMap } from "./shared/radius-editor";
import {
  cornerPresetPatch,
  initAppearanceState,
  radiusPresetPatch,
  renderAppearanceSection,
  type AppearanceState,
} from "./shared/appearance-editor";
import { renderStateRulesEditor, stateRulesEditorStyles } from "./shared/state-rules-editor";
import { MULTI_GRAPH_RANGES, resolveRanges } from "./shared/multi-graph";
import { historyKind } from "./shared/history-rows";

type ColorField = "accent_color" | "text_color" | "secondary_text_color" | "card_background";

/** Values left out of the YAML rather than written: empty, or the default. */
const DEFAULTS: Record<string, unknown> = {
  show_header: true,
  show_subtitle: true,
  show_axis: true,
  show_ranges: true,
  layout: "stacked",
  value: "state",
  height: DEFAULT_HISTORY_BAR_HEIGHT,
  max_visible: 0,
  animation: "auto",
};

/**
 * The history card's editor: the list of timelines, each with a name, an icon,
 * a colour and rules of its own, then what the bars show and the rules for all
 * of them.
 */
@customElement("m3-history-card-editor")
export class M3HistoryCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3HistoryCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3HistoryCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_HISTORY_RADIUS);
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _emit(config: M3HistoryCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _patch(values: Record<string, unknown>): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config };
    for (const [key, value] of Object.entries(values)) {
      const unset = value === undefined || value === "" || (Array.isArray(value) && !value.length) || DEFAULTS[key] === value;
      if (unset) delete next[key];
      else next[key] = value;
    }
    // The list itself stays, even empty: the card has nothing else to show.
    if (!Array.isArray(next.entities)) next.entities = [];
    this._emit(next as unknown as M3HistoryCardConfig);
  }

  private _valueChanged(ev: CustomEvent): void {
    this._patch({ ...(ev.detail.value as Record<string, unknown>) });
  }

  /** The ranges are stored only where they differ from what the card offers by itself. */
  private _timelineChanged(ev: CustomEvent): void {
    const value = { ...(ev.detail.value as Record<string, unknown>) };
    const ranges = value.ranges as string[] | undefined;
    if (Array.isArray(ranges) && ranges.length === DEFAULT_HISTORY_RANGES.length && ranges.every((r, i) => r === DEFAULT_HISTORY_RANGES[i])) {
      value.ranges = undefined;
    }
    const offered = resolveRanges(value.ranges as string[] | undefined, DEFAULT_HISTORY_RANGES).ranges;
    if (!offered.includes(value.default_range as never) || value.default_range === offered[0]) value.default_range = undefined;
    this._patch(value);
  }

  // ---- entities ----------------------------------------------------------------

  /** Keeps the empty rows the editor just added, so they can be filled in. */
  private get _list(): HistoryEntityConfig[] {
    const list = this._config?.entities;
    return (Array.isArray(list) ? list : []).map((e) => (typeof e === "string" ? { entity: e } : { ...e }));
  }

  /** Writes the list back, the short form for an entry that is only an id. */
  private _setList(list: HistoryEntityConfig[]): void {
    if (!this._config) return;
    const entities = list.map((e) => {
      const extra = Object.fromEntries(
        Object.entries(e).filter(([k, v]) => k !== "entity" && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)),
      );
      return Object.keys(extra).length ? { entity: e.entity, ...extra } : e.entity;
    });
    this._emit({ ...this._config, entities });
  }

  private _patchEntry(index: number, values: Partial<HistoryEntityConfig>): void {
    this._setList(this._list.map((e, i) => (i === index ? { ...e, ...values } : e)));
  }

  private _moveEntry(index: number, by: -1 | 1): void {
    const list = this._list;
    const to = index + by;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    this._setList(list);
  }

  /** A number with no rule anywhere: its row can only say so. */
  private _needsRules(entry: HistoryEntityConfig): boolean {
    const st = this.hass?.states[entry.entity];
    return !!st && historyKind(st, [...(entry.states ?? []), ...(this._config?.states ?? [])]) === "number";
  }

  // ---- schemas -----------------------------------------------------------------

  private _contentSchema(): SchemaEntry[] {
    return [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "show_header", selector: { boolean: {} } },
      { name: "show_subtitle", selector: { boolean: {} } },
    ];
  }

  private _entrySchema(): SchemaEntry[] {
    return [
      { name: "entity", required: true, selector: { entity: {} } },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
    ];
  }

  private _timelineSchema(): SchemaEntry[] {
    const rangeOptions = MULTI_GRAPH_RANGES.map((r) => ({ value: r, label: this._t(`multigraph_range_${r}` as TranslationKey) }));
    const { ranges } = resolveRanges(this._config?.ranges, DEFAULT_HISTORY_RANGES);
    return [
      { name: "ranges", selector: { select: { multiple: true, mode: "list", options: rangeOptions } } },
      { name: "default_range", selector: { select: { mode: "dropdown", options: rangeOptions.filter((o) => ranges.includes(o.value)) } } },
      {
        name: "layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "stacked", label: this._t("editor_history_layout_stacked") },
              { value: "inline", label: this._t("editor_history_layout_inline") },
            ],
          },
        },
      },
      {
        name: "value",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "state", label: this._t("editor_history_value_state") },
              { value: "duration", label: this._t("editor_history_value_duration") },
              { value: "changes", label: this._t("editor_history_value_changes") },
              { value: "none", label: this._t("editor_history_value_none") },
            ],
          },
        },
      },
      {
        name: "height",
        selector: { number: { min: HISTORY_BAR_HEIGHT_MIN, max: HISTORY_BAR_HEIGHT_MAX, mode: "box", unit_of_measurement: "px" } },
      },
      { name: "max_visible", selector: { number: { min: 0, max: 50, mode: "box" } } },
      { name: "show_axis", selector: { boolean: {} } },
      { name: "show_ranges", selector: { boolean: {} } },
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      entity: "editor_entity",
      name: "editor_name",
      icon: "editor_icon",
      show_header: "editor_show_header",
      show_subtitle: "editor_history_show_subtitle",
      ranges: "editor_multigraph_ranges",
      default_range: "editor_multigraph_default_range",
      layout: "editor_history_layout",
      value: "editor_history_value",
      height: "editor_history_height",
      max_visible: "editor_occupancy_max_visible",
      show_axis: "editor_multigraph_show_axis",
      show_ranges: "editor_multigraph_show_ranges",
      animation: "editor_progress_animation",
      glass_background: "editor_glass_background",
      ...radiusLabelMap,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _computeHelper = (schema: SchemaEntry): string | undefined =>
    schema.name === "max_visible" ? this._t("editor_max_visible_helper") : undefined;

  // ---- colours and appearance ----------------------------------------------------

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
      this._emit(rest as M3HistoryCardConfig);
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

  // ---- render --------------------------------------------------------------------

  private _form(data: Record<string, unknown>, schema: SchemaEntry[], onChange: (ev: CustomEvent) => void = this._valueChanged) {
    return html`<ha-form
      .hass=${this.hass}
      .data=${data}
      .schema=${schema}
      .computeLabel=${this._computeLabel}
      .computeHelper=${this._computeHelper}
      @value-changed=${onChange.bind(this)}
    ></ha-form>`;
  }

  private _renderRules(rules: StatusRule[], onChange: (rules: StatusRule[]) => void) {
    return renderStateRulesEditor({
      hass: this.hass,
      rules,
      onChange,
      t: (k) => this._t(k),
      hint: "editor_history_rules_hint",
    });
  }

  private _renderEntry(entry: HistoryEntityConfig, index: number, count: number) {
    return html`
      <div class="entry">
        <div class="entry-row">
          <ha-form
            .hass=${this.hass}
            .data=${{ entity: entry.entity, name: entry.name ?? "", icon: entry.icon ?? "" }}
            .schema=${this._entrySchema()}
            .computeLabel=${this._computeLabel}
            @value-changed=${(ev: CustomEvent) => {
              ev.stopPropagation();
              this._patchEntry(index, ev.detail.value as HistoryEntityConfig);
            }}
          ></ha-form>
          <div class="entry-actions">
            <button class="icon-btn" aria-label=${this._t("editor_multigraph_move_up")} ?disabled=${index === 0} @click=${() => this._moveEntry(index, -1)}>
              <ha-icon icon="mdi:arrow-up"></ha-icon>
            </button>
            <button
              class="icon-btn"
              aria-label=${this._t("editor_multigraph_move_down")}
              ?disabled=${index === count - 1}
              @click=${() => this._moveEntry(index, 1)}
            >
              <ha-icon icon="mdi:arrow-down"></ha-icon>
            </button>
            <button
              class="icon-btn"
              aria-label=${this._t("editor_multigraph_remove")}
              @click=${() => this._setList(this._list.filter((_, i) => i !== index))}
            >
              <ha-icon icon="mdi:close"></ha-icon>
            </button>
          </div>
        </div>
        ${this._needsRules(entry) ? html`<ha-alert alert-type="info">${this._t("editor_history_number_hint")}</ha-alert>` : nothing}
        ${colorRow(this._t("editor_multigraph_color"), entry.color, (v) => this._patchEntry(index, { color: v || undefined }))}
        <ha-expansion-panel outlined .header=${this._t("editor_value_colors")}>
          <div class="panel-content">${this._renderRules(entry.states ?? [], (states) => this._patchEntry(index, { states }))}</div>
        </ha-expansion-panel>
      </div>
    `;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    const list = this._list;
    const { ranges, initial } = resolveRanges(cfg.ranges, DEFAULT_HISTORY_RANGES, cfg.default_range);

    return html`
      <div class="editor">
        <ha-expansion-panel outlined .header=${this._t("editor_entities")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
          <div class="panel-content">
            ${list.map((entry, index) => this._renderEntry(entry, index, list.length))}
            <button class="add-btn" @click=${() => this._setList([...list, { entity: "" }])}>
              <ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_history_add")}
            </button>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_content")}>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <div class="panel-content">
            ${this._form(
              { name: cfg.name, icon: cfg.icon, show_header: cfg.show_header ?? true, show_subtitle: cfg.show_subtitle ?? true },
              this._contentSchema(),
            )}
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_history_timelines")}>
          <ha-icon slot="leading-icon" icon="mdi:chart-timeline"></ha-icon>
          <div class="panel-content">
            ${this._form(
              {
                ranges,
                default_range: initial,
                layout: cfg.layout ?? "stacked",
                value: cfg.value ?? "state",
                height: cfg.height ?? DEFAULT_HISTORY_BAR_HEIGHT,
                max_visible: cfg.max_visible ?? 0,
                show_axis: cfg.show_axis ?? true,
                show_ranges: cfg.show_ranges ?? true,
              },
              this._timelineSchema(),
              this._timelineChanged,
            )}
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_value_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:format-color-fill"></ha-icon>
          <div class="panel-content">${this._renderRules(cfg.states ?? [], (states) => this._patch({ states }))}</div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_progress_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(`${this._t("editor_multigraph_accent")} (primary)`, cfg.accent_color, (v) => this._colorChanged("accent_color", v))}
            ${colorRow(this._t("editor_progress_text_color"), cfg.text_color, (v) => this._colorChanged("text_color", v))}
            ${colorRow(this._t("editor_progress_secondary_text_color"), cfg.secondary_text_color, (v) =>
              this._colorChanged("secondary_text_color", v),
            )}
            ${colorRow(this._t("editor_progress_card_background"), cfg.card_background, (v) => this._colorChanged("card_background", v))}
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_progress_animation")}>
          <ha-icon slot="leading-icon" icon="mdi:wave"></ha-icon>
          <div class="panel-content">
            ${this._form({ animation: cfg.animation ?? "auto" }, [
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
            ])}
            <div class="hint">${this._t("editor_progress_animation_reduced_motion_hint")}</div>
          </div>
        </ha-expansion-panel>

        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: cfg,
          defaultRadius: DEFAULT_HISTORY_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
          onCornersToggleChanged: this._cornersToggleChanged.bind(this),
          onCornerPresetChanged: this._cornerPresetChanged.bind(this),
          onCornerValueChanged: this._cornerValueChanged.bind(this),
        })}
      </div>
    `;
  }

  static styles = [
    editorStyles,
    stateRulesEditorStyles,
    css`
      ha-alert {
        display: block;
      }
      .entry {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding-bottom: 12px;
        margin-bottom: 4px;
        border-bottom: 1px solid var(--divider-color, rgba(127, 127, 127, 0.2));
      }
      .entry-row {
        display: flex;
        align-items: flex-start;
        gap: 8px;
      }
      .entry-row ha-form {
        flex: 1;
        min-width: 0;
      }
      .entry-actions {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .icon-btn {
        flex-shrink: 0;
        width: 36px;
        height: 36px;
        border: none;
        border-radius: 8px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
        color: var(--primary-text-color);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .icon-btn[disabled] {
        opacity: 0.35;
        cursor: default;
      }
      .add-btn {
        width: 100%;
        height: 40px;
        border: none;
        border-radius: 8px;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
        color: var(--primary-text-color);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: 14px;
        font-family: inherit;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-history-card-editor": M3HistoryCardEditor;
  }
}
