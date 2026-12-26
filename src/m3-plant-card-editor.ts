import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3PlantCardConfig, PlantAreaConfig, PlantEntryConfig } from "./types";
import { DEFAULT_PLANT_OVERDUE_HOURS, DEFAULT_PLANT_RADIUS, DEFAULT_PLANT_THRESHOLD } from "./const";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, colorRow, editorStyles, nameSourceSchema, type SchemaEntry } from "./shared/editor-helpers";
import { radiusLabelMap } from "./shared/radius-editor";
import { discoverMoistureEntities } from "./shared/ha-registry";
import { areaFloorOpts } from "./shared/area-floor";
import { plantNotifyParts } from "./shared/plant-notify";
import {
  notifyServiceSchema,
  notifyTitleSchema,
  notifyMessageSchema,
  notifyTokenHint,
  renderNotifyControls,
  notifyActions,
  saveNotifyAutomation,
  resolveAutomationId,
  setAutomationEnabled,
  notifyStyles,
} from "./shared/notify-editor";
import {
  initAppearanceState,
  radiusPresetPatch,
  cornerPresetPatch,
  renderAppearanceSection, renderAnimationPanel,
  type AppearanceState,
} from "./shared/appearance-editor";
import { errorReason } from "./shared/error-text";

const DEFAULTS: Record<string, unknown> = {
  auto_discover: false,
  moisture_threshold: DEFAULT_PLANT_THRESHOLD,
  overdue_after: DEFAULT_PLANT_OVERDUE_HOURS,
  sort: "thirst",
  name_source: "full",
  group_by: "none",
  show_environment: true,
  max_visible: 0,
  confirm_watering: true,
  layout: "full",
  expand_on_tap: false,
  expand_mode: "inline",
};

type ColorField = "ok_color" | "dry_color" | "overdue_color" | "wet_color" | "text_color" | "secondary_text_color" | "card_background";

@customElement("m3-plant-card-editor")
export class M3PlantCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3PlantCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };
  @state() private _notifyBusy = false;
  @state() private _notifyStatus: "idle" | "success" | "error" = "idle";
  @state() private _notifyDetail = "";

  public setConfig(config: M3PlantCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_PLANT_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3PlantCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _patch(values: Record<string, unknown>): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config };
    for (const [key, value] of Object.entries(values)) {
      const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
      if (empty || DEFAULTS[key] === value) delete next[key];
      else next[key] = value;
    }
    if (!next.auto_discover) {
      for (const k of ["include_area", "exclude_area", "include_floor", "exclude_floor", "include_label", "exclude_label", "exclude_entities"]) delete next[k];
    }
    if (next.layout === undefined) delete next.expand_on_tap;
    if (!next.expand_on_tap) delete next.expand_mode;
    this._emit(next as unknown as M3PlantCardConfig);
  }

  private _valueChanged(ev: CustomEvent): void {
    this._patch(ev.detail.value as Record<string, unknown>);
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      auto_discover: "editor_plant_auto_discover",
      include_area: "editor_power_list_include_area",
      exclude_area: "editor_exclude_area",
      include_floor: "editor_include_floor",
      exclude_floor: "editor_exclude_floor",
      include_label: "editor_power_list_include_label",
      exclude_label: "editor_exclude_label",
      exclude_entities: "editor_power_list_exclude_entities",
      entity: "editor_plant_entity",
      name: "editor_name",
      icon: "editor_icon",
      threshold: "editor_plant_threshold",
      max: "editor_plant_max",
      overdue_after: "editor_plant_overdue_after",
      area: "editor_plant_area",
      valve: "editor_plant_valve",
      moisture_threshold: "editor_plant_threshold",
      moisture_max: "editor_plant_max",
      name_source: "editor_name_source",
      sort: "editor_plant_sort",
      group_by: "editor_plant_group_by",
      show_environment: "editor_plant_show_environment",
      max_visible: "editor_power_list_max_visible",
      confirm_watering: "editor_plant_confirm_watering",
      layout: "editor_waste_layout",
      expand_on_tap: "editor_waste_expand_on_tap",
      expand_mode: "editor_expand_mode",
      notify_service: "editor_notify_service",
      notify_title: "editor_notify_title",
      notify_message: "editor_notify_message",
      ...radiusLabelMap,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _computeHelper = (schema: SchemaEntry): string | undefined => {
    if (schema.name === "moisture_max") return this._t("editor_plant_max_helper");
    if (schema.name === "overdue_after") return this._t("editor_plant_overdue_helper");
    if (schema.name === "max_visible") return this._t("editor_max_visible_helper");
    return undefined;
  };

  private _sourceSchema(): SchemaEntry[] {
    const c = this._config!;
    return [
      { name: "auto_discover", selector: { boolean: {} } },
      ...(c.auto_discover
        ? [
            { name: "include_area", selector: { area: { multiple: true } } },
            { name: "exclude_area", selector: { area: { multiple: true } } },
            { name: "include_floor", selector: { floor: { multiple: true } } },
            { name: "exclude_floor", selector: { floor: { multiple: true } } },
            { name: "include_label", selector: { label: { multiple: true } } },
            { name: "exclude_label", selector: { label: { multiple: true } } },
            { name: "exclude_entities", selector: { entity: { domain: "sensor", device_class: "moisture", multiple: true } } },
          ]
        : []),
    ] as SchemaEntry[];
  }

  private _plantSchema(): SchemaEntry[] {
    const unitH = this._t("editor_unit_hours");
    return [
      { name: "entity", required: true, selector: { entity: { domain: ["sensor", "plant"] } } },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "threshold", selector: { number: { min: 0, max: 100, mode: "box", unit_of_measurement: "%" } } },
      { name: "max", selector: { number: { min: 0, max: 100, mode: "box", unit_of_measurement: "%" } } },
      { name: "overdue_after", selector: { number: { min: 1, max: 720, mode: "box", unit_of_measurement: unitH } } },
      { name: "area", selector: { area: {} } },
      { name: "valve", selector: { entity: { domain: ["valve", "switch", "script"] } } },
    ];
  }

  private _rulesSchema(): SchemaEntry[] {
    return [
      { name: "moisture_threshold", selector: { number: { min: 0, max: 100, mode: "box", unit_of_measurement: "%" } } },
      { name: "moisture_max", selector: { number: { min: 0, max: 100, mode: "box", unit_of_measurement: "%" } } },
      { name: "overdue_after", selector: { number: { min: 1, max: 720, mode: "box", unit_of_measurement: this._t("editor_unit_hours") } } },
    ];
  }

  private _displaySchema(): SchemaEntry[] {
    const c = this._config!;
    const grouped = c.group_by === "area" || c.group_by === "floor";
    return [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      {
        name: "layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "full", label: this._t("editor_sb_layout_full") },
              { value: "row", label: this._t("editor_sb_layout_row") },
              { value: "tile", label: this._t("editor_waste_layout_tile") },
              { value: "pill", label: this._t("editor_waste_layout_pill") },
            ],
          },
        },
      },
      ...(c.layout && c.layout !== "full" ? [{ name: "expand_on_tap", selector: { boolean: {} } }] : []),
      ...(c.layout && c.layout !== "full" && c.expand_on_tap
        ? [
            {
            name: "expand_mode",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "inline", label: this._t("editor_expand_mode_inline") },
                  { value: "sheet", label: this._t("editor_expand_mode_sheet") },
                ],
              },
            },
          },
          ]
        : []),
      nameSourceSchema((k) => this._t(k)),
      {
        name: "sort",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "thirst", label: this._t("editor_plant_sort_thirst") },
              { value: "moisture", label: this._t("editor_plant_sort_moisture") },
              { value: "name", label: this._t("editor_plant_sort_name") },
              { value: "area", label: this._t("editor_plant_sort_area") },
            ],
          },
        },
      },
      {
        name: "group_by",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "none", label: this._t("editor_plant_group_none") },
              { value: "area", label: this._t("editor_plant_group_area") },
              { value: "floor", label: this._t("editor_plant_group_floor") },
            ],
          },
        },
      },
      ...(grouped ? [{ name: "show_environment", selector: { boolean: {} } }] : []),
      { name: "max_visible", selector: { number: { min: 0, max: 50, mode: "box" } } },
      { name: "confirm_watering", selector: { boolean: {} } },
    ] as SchemaEntry[];
  }

  // ---- plant list ------------------------------------------------------------

  private _plantChanged(index: number, ev: CustomEvent): void {
    if (!this._config) return;
    const v = ev.detail.value as Record<string, unknown>;
    const p: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) if (val !== undefined && val !== "" && val !== null) p[k] = val;
    const plants = [...(this._config.plants ?? [])];
    plants[index] = p as unknown as PlantEntryConfig;
    this._patch({ plants });
  }

  private _removePlant(index: number): void {
    if (!this._config) return;
    this._patch({ plants: (this._config.plants ?? []).filter((_, i) => i !== index) });
  }

  private _addPlant(): void {
    if (!this._config) return;
    this._emit({ ...this._config, plants: [...(this._config.plants ?? []), { entity: "" }] });
  }

  private _areaChanged(index: number, ev: CustomEvent): void {
    if (!this._config) return;
    const v = ev.detail.value as PlantAreaConfig;
    const areas = [...(this._config.areas ?? [])];
    areas[index] = { area: v.area ?? "", ...(v.valve ? { valve: v.valve } : {}) };
    this._patch({ areas });
  }

  private _removeArea(index: number): void {
    if (!this._config) return;
    this._patch({ areas: (this._config.areas ?? []).filter((_, i) => i !== index) });
  }

  private _addArea(): void {
    if (!this._config) return;
    this._emit({ ...this._config, areas: [...(this._config.areas ?? []), { area: "" }] });
  }

  // ---- colours & appearance ----------------------------------------------------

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
      this._emit(rest as M3PlantCardConfig);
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
    this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: ev.detail.value[key] as number } });
  }

  // ---- notification -------------------------------------------------------

  private async _toggleNotify(enabled: boolean): Promise<void> {
    if (!this._config || !this.hass) return;
    this._emit({ ...this._config, notify_enabled: enabled });
    if (enabled) {
      await this._setupNotify();
      return;
    }
    const id = this._config.notify_automation_id;
    if (id) await setAutomationEnabled(this.hass, id, false);
  }

  /** The plants the card shows, as the automation needs them: entity, name, minimum, delay. */
  private async _notifyPlants(): Promise<{ entity: string; name: string; threshold: number; overdueHours: number }[]> {
    const cfg = this._config!;
    const hass = this.hass!;
    const own = (cfg.plants ?? []).filter((p) => p.entity);
    let ids = own.map((p) => p.entity);
    if (cfg.auto_discover) {
      const found = await discoverMoistureEntities(hass, {
        ...areaFloorOpts(cfg),
        includeLabels: cfg.include_label,
        excludeLabels: cfg.exclude_label,
        excludeEntities: cfg.exclude_entities,
      });
      ids = [...new Set([...ids, ...found])];
    }
    return ids.map((id) => {
      const e = own.find((p) => p.entity === id);
      return {
        entity: id,
        name: e?.name || (hass.states[id]?.attributes.friendly_name as string | undefined) || id,
        threshold: e?.threshold ?? cfg.moisture_threshold ?? DEFAULT_PLANT_THRESHOLD,
        overdueHours: e?.overdue_after ?? cfg.overdue_after ?? DEFAULT_PLANT_OVERDUE_HOURS,
      };
    });
  }

  private async _setupNotify(): Promise<void> {
    const cfg = this._config;
    const hass = this.hass;
    if (!hass || !cfg) return;
    const targets = cfg.notify_service ?? [];
    if (targets.length === 0) {
      this._notifyStatus = "error";
      this._notifyDetail = this._t("editor_notify_missing");
      return;
    }
    this._notifyBusy = true;
    this._notifyStatus = "idle";
    this._notifyDetail = "";
    try {
      const parts = plantNotifyParts({
        plants: await this._notifyPlants(),
        texts: { message: this._t("editor_plant_notify_text"), custom: cfg.notify_message },
      });
      if (!parts.usable) throw new Error(this._t("editor_plant_notify_unusable"));
      const title = cfg.name || this._t("plant_title");
      const automationId = resolveAutomationId("plant", cfg.notify_automation_id);
      await saveNotifyAutomation(hass, {
        id: automationId,
        alias: `${title}: ${this._t("editor_plant_notify_alias")}`,
        description: this._t("editor_plant_notify_description"),
        mode: "queued",
        variables: parts.variables,
        triggers: parts.triggers,
        conditions: [],
        actions: notifyActions(targets, title, parts.message, { title: cfg.notify_title }),
      });
      if (cfg.notify_automation_id !== automationId) this._emit({ ...cfg, notify_automation_id: automationId });
      await setAutomationEnabled(hass, automationId, true);
      this._notifyStatus = "success";
    } catch (e) {
      this._notifyStatus = "error";
      this._notifyDetail = errorReason(e, this._language);
    } finally {
      this._notifyBusy = false;
    }
  }

  private _renderNotify() {
    const c = this._config!;
    return html`
      <ha-expansion-panel outlined .header=${this._t("editor_plant_notify")}>
        <ha-icon slot="leading-icon" icon="mdi:bell-outline"></ha-icon>
        <div class="panel-content">
          <div class="hint">${this._t("editor_plant_notify_hint")}</div>
          <ha-form
            .hass=${this.hass}
            .data=${{ notify_service: c.notify_service ?? [], notify_title: c.notify_title ?? "", notify_message: c.notify_message ?? "" }}
            .schema=${[notifyServiceSchema(this.hass), notifyTitleSchema(), notifyMessageSchema()]}
            .computeLabel=${this._computeLabel}
            @value-changed=${this._valueChanged}
          ></ha-form>
          <div class="hint">${notifyTokenHint(this._language, ["pflanze", "feuchte", "min", "stunden"])}</div>
          ${renderNotifyControls({
            hass: this.hass,
            language: this._language,
            enabled: c.notify_enabled ?? false,
            automationId: c.notify_automation_id,
            busy: this._notifyBusy,
            status: this._notifyStatus,
            detail: this._notifyDetail,
            blockedReason: !c.auto_discover && !(c.plants ?? []).some((p) => p.entity)
              ? this._t("editor_plant_notify_unusable")
              : c.notify_service?.length
                ? undefined
                : this._t("editor_notify_missing"),
            onToggle: (on) => void this._toggleNotify(on),
            onSetup: () => void this._setupNotify(),
          })}
        </div>
      </ha-expansion-panel>
    `;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    return html`
      <div class="card-config">
        <ha-expansion-panel outlined .header=${this._t("editor_plant_plants")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:sprout-outline"></ha-icon>
          <div class="panel-content">
            <ha-form
              .hass=${this.hass}
              .data=${{
                auto_discover: c.auto_discover ?? false,
                include_area: c.include_area ?? [],
                exclude_area: c.exclude_area ?? [],
                include_floor: c.include_floor ?? [],
                exclude_floor: c.exclude_floor ?? [],
                include_label: c.include_label ?? [],
                exclude_label: c.exclude_label ?? [],
                exclude_entities: c.exclude_entities ?? [],
              }}
              .schema=${this._sourceSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></ha-form>
            <div class="hint">${this._t(c.auto_discover ? "editor_plant_list_hint_auto" : "editor_plant_list_hint")}</div>
            ${(c.plants ?? []).map(
              (p, i) => html`<div class="item">
                <div class="item-head">
                  <span class="item-title">${p.name || (p.entity ? (this.hass!.states[p.entity]?.attributes.friendly_name as string | undefined) ?? p.entity : `#${i + 1}`)}</span>
                  <button class="icon-btn" aria-label=${this._t("editor_plant_remove")} @click=${() => this._removePlant(i)}>
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${p}
                  .schema=${this._plantSchema()}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(e: CustomEvent) => this._plantChanged(i, e)}
                ></ha-form>
              </div>`,
            )}
            <button class="add-btn" @click=${() => this._addPlant()}><ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_plant_add")}</button>
          </div>
        </ha-expansion-panel>
        <ha-expansion-panel outlined .header=${this._t("editor_plant_rules")}>
          <ha-icon slot="leading-icon" icon="mdi:water-percent"></ha-icon>
          <div class="panel-content">
            <ha-form
              .hass=${this.hass}
              .data=${{
                moisture_threshold: c.moisture_threshold ?? DEFAULT_PLANT_THRESHOLD,
                moisture_max: c.moisture_max,
                overdue_after: c.overdue_after ?? DEFAULT_PLANT_OVERDUE_HOURS,
              }}
              .schema=${this._rulesSchema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
        <ha-expansion-panel outlined .header=${this._t("editor_dt_display")}>
          <ha-icon slot="leading-icon" icon="mdi:view-dashboard-outline"></ha-icon>
          <div class="panel-content">
            <ha-form
              .hass=${this.hass}
              .data=${{
                name: c.name ?? "",
                icon: c.icon ?? "",
                layout: c.layout ?? "full",
                expand_on_tap: c.expand_on_tap ?? false,
                expand_mode: c.expand_mode ?? "inline",
                name_source: c.name_source ?? "full",
                sort: c.sort ?? "thirst",
                group_by: c.group_by ?? "none",
                show_environment: c.show_environment !== false,
                max_visible: c.max_visible ?? 0,
                confirm_watering: c.confirm_watering !== false,
              }}
              .schema=${this._displaySchema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
        <ha-expansion-panel outlined .header=${this._t("editor_plant_areas")}>
          <ha-icon slot="leading-icon" icon="mdi:sprinkler-variant"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_plant_areas_hint")}</div>
            ${(c.areas ?? []).map(
              (a, i) => html`<div class="item">
                <div class="item-head">
                  <span class="item-title">${a.area || `#${i + 1}`}</span>
                  <button class="icon-btn" aria-label=${this._t("editor_plant_remove")} @click=${() => this._removeArea(i)}>
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${a}
                  .schema=${[
                    { name: "area", required: true, selector: { area: {} } },
                    { name: "valve", selector: { entity: { domain: ["valve", "switch", "script"] } } },
                  ]}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(e: CustomEvent) => this._areaChanged(i, e)}
                ></ha-form>
              </div>`,
            )}
            <button class="add-btn" @click=${() => this._addArea()}><ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_plant_add_area")}</button>
          </div>
        </ha-expansion-panel>
        <ha-expansion-panel outlined .header=${this._t("editor_sb_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_plant_ok_color"), c.ok_color, (v) => this._colorChanged("ok_color", v))}
            ${colorRow(this._t("editor_plant_dry_color"), c.dry_color, (v) => this._colorChanged("dry_color", v))}
            ${colorRow(this._t("editor_plant_overdue_color"), c.overdue_color, (v) => this._colorChanged("overdue_color", v))}
            ${colorRow(this._t("editor_plant_wet_color"), c.wet_color, (v) => this._colorChanged("wet_color", v))}
            ${colorRow(this._t("editor_progress_text_color"), c.text_color, (v) => this._colorChanged("text_color", v))}
            ${colorRow(this._t("editor_progress_secondary_text_color"), c.secondary_text_color, (v) => this._colorChanged("secondary_text_color", v))}
            ${colorRow(this._t("editor_progress_card_background"), c.card_background, (v) => this._colorChanged("card_background", v))}
          </div>
        </ha-expansion-panel>
        ${renderAnimationPanel({ hass: this.hass, language: this._language, config: this._config, onValueChanged: this._valueChanged.bind(this) })}
        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_PLANT_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
          onCornersToggleChanged: this._cornersToggleChanged.bind(this),
          onCornerPresetChanged: this._cornerPresetChanged.bind(this),
          onCornerValueChanged: this._cornerValueChanged.bind(this),
        })}
        ${this._renderNotify()}
      </div>
    `;
  }

  static styles = [
    editorStyles,
    notifyStyles,
    css`
      .hint {
        font-size: 13px;
        color: var(--secondary-text-color);
        margin: 4px 0 8px;
      }
      .item {
        border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
        border-radius: 12px;
        padding: 8px 12px 12px;
        margin-bottom: 10px;
      }
      .item-head {
        display: flex;
        align-items: center;
        gap: 4px;
        margin-bottom: 6px;
      }
      .item-title {
        flex: 1;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .icon-btn {
        border: none;
        background: none;
        cursor: pointer;
        color: var(--secondary-text-color);
        padding: 4px;
        border-radius: 50%;
      }
      .add-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 1px solid var(--divider-color);
        background: none;
        color: var(--primary-color);
        border-radius: 16px;
        padding: 6px 14px;
        font: inherit;
        cursor: pointer;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-plant-card-editor": M3PlantCardEditor;
  }
}
