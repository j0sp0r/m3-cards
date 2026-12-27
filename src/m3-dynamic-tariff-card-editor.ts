import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3DynamicTariffCardConfig } from "./types";
import { DEFAULT_DYNAMIC_TARIFF_RADIUS, DEFAULT_DYNAMIC_TARIFF_WINDOW } from "./const";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, colorRow, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { radiusLabelMap } from "./shared/radius-editor";
import { defaultDecimals, displayUnit, slotsFromAttributes, slotsFromResponse, type PriceSlot } from "./shared/dynamic-prices";
import { dynamicTariffNotifyParts } from "./shared/dynamic-tariff-notify";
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

/** Values that are the card's defaults are left out of the YAML. */
const DEFAULTS: Record<string, unknown> = {
  default_view: "today",
  cheapest_window: DEFAULT_DYNAMIC_TARIFF_WINDOW,
  show_peak: true,
  show_legend: true,
  show_average: true,
  levels: "relative",
  level_percent: 10,
  layout: "full",
  expand_on_tap: false,
  expand_mode: "inline",
  notify_advance: 0,
};

type ColorField = "cheap_color" | "average_color" | "expensive_color" | "negative_color" | "accent_color" | "text_color" | "secondary_text_color" | "card_background";

@customElement("m3-dynamic-tariff-card-editor")
export class M3DynamicTariffCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3DynamicTariffCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };
  @state() private _notifyBusy = false;
  @state() private _notifyStatus: "idle" | "success" | "error" = "idle";
  @state() private _notifyDetail = "";

  public setConfig(config: M3DynamicTariffCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_DYNAMIC_TARIFF_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3DynamicTariffCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _patch(values: Record<string, unknown>): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config };
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined || value === null || value === "" || DEFAULTS[key] === value) delete next[key];
      else next[key] = value;
    }
    if (next.layout === undefined) delete next.expand_on_tap;
    if (!next.expand_on_tap) delete next.expand_mode;
    if (next.levels !== "fixed") {
      delete next.cheap_below;
      delete next.expensive_above;
    } else delete next.level_percent;
    this._emit(next as unknown as M3DynamicTariffCardConfig);
  }

  private _valueChanged(ev: CustomEvent): void {
    this._patch(ev.detail.value as Record<string, unknown>);
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      entity: "editor_dt_entity",
      service: "editor_dt_service",
      today_attribute: "editor_dt_today_attribute",
      tomorrow_attribute: "editor_dt_tomorrow_attribute",
      tomorrow_entity: "editor_dt_tomorrow_entity",
      price_key: "editor_dt_price_key",
      start_key: "editor_dt_start_key",
      price_factor: "editor_dt_price_factor",
      unit: "editor_dt_unit",
      decimals: "editor_dt_decimals",
      name: "editor_name",
      icon: "editor_icon",
      layout: "editor_waste_layout",
      expand_on_tap: "editor_waste_expand_on_tap",
      tap_action: "editor_tap_action",
      expand_mode: "editor_expand_mode",
      default_view: "editor_dt_default_view",
      cheapest_window: "editor_dt_cheapest_window",
      show_peak: "editor_dt_show_peak",
      show_legend: "editor_dt_show_legend",
      show_average: "editor_dt_show_average",
      levels: "editor_dt_levels",
      level_percent: "editor_dt_level_percent",
      cheap_below: "editor_dt_cheap_below",
      expensive_above: "editor_dt_expensive_above",
      notify_advance: "editor_dt_notify_advance",
      notify_service: "editor_notify_service",
      notify_title: "editor_notify_title",
      notify_message: "editor_notify_message",
      ...radiusLabelMap,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _computeHelper = (schema: SchemaEntry): string | undefined => {
    if (schema.name === "service") return this._t("editor_dt_service_helper");
    if (schema.name === "price_factor") return this._t("editor_dt_price_factor_helper");
    if (schema.name === "level_percent") return this._t("editor_dt_level_percent_helper");
    return undefined;
  };

  private _sourceSchema(): SchemaEntry[] {
    return [
      { name: "entity", selector: { entity: { domain: "sensor" } } },
      { name: "service", selector: { text: {} } },
      { name: "tomorrow_entity", selector: { entity: { domain: "sensor" } } },
    ];
  }

  private _advancedSchema(): SchemaEntry[] {
    return [
      { name: "today_attribute", selector: { text: {} } },
      { name: "tomorrow_attribute", selector: { text: {} } },
      { name: "price_key", selector: { text: {} } },
      { name: "start_key", selector: { text: {} } },
      { name: "price_factor", selector: { number: { mode: "box", step: "any" } } },
      { name: "unit", selector: { text: {} } },
      { name: "decimals", selector: { number: { min: 0, max: 4, mode: "box" } } },
    ];
  }

  private _displaySchema(): SchemaEntry[] {
    const c = this._config!;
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
      ...(c.layout && c.layout !== "full" && !c.expand_on_tap ? [{ name: "tap_action", selector: { ui_action: {} } }] : []),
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
      {
        name: "default_view",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "today", label: this._t("dt_today") },
              { value: "tomorrow", label: this._t("dt_tomorrow") },
              { value: "next_24h", label: this._t("dt_next_24h") },
            ],
          },
        },
      },
      { name: "cheapest_window", selector: { number: { min: 0, max: 12, mode: "box", unit_of_measurement: "h" } } },
      { name: "show_peak", selector: { boolean: {} } },
      { name: "show_average", selector: { boolean: {} } },
      { name: "show_legend", selector: { boolean: {} } },
    ] as SchemaEntry[];
  }

  private _levelSchema(): SchemaEntry[] {
    const fixed = this._config?.levels === "fixed";
    const unit = this._unitLabel();
    return [
      {
        name: "levels",
        selector: {
          select: {
            mode: "list",
            options: [
              { value: "relative", label: this._t("editor_dt_levels_relative") },
              { value: "fixed", label: this._t("editor_dt_levels_fixed") },
            ],
          },
        },
      },
      ...(fixed
        ? [
            { name: "cheap_below", selector: { number: { mode: "box", step: "any", unit_of_measurement: unit } } },
            { name: "expensive_above", selector: { number: { mode: "box", step: "any", unit_of_measurement: unit } } },
          ]
        : [{ name: "level_percent", selector: { number: { min: 1, max: 60, mode: "box", unit_of_measurement: "%" } } }]),
    ] as SchemaEntry[];
  }

  private _unitLabel(): string {
    const c = this._config;
    const st = c?.entity ? this.hass?.states[c.entity] : undefined;
    return displayUnit(st?.attributes.unit_of_measurement as string | undefined, { factor: c?.price_factor, unit: c?.unit }).unit;
  }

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
      this._emit(rest as M3DynamicTariffCardConfig);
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
      const st = cfg.entity ? hass.states[cfg.entity] : undefined;
      let slots: PriceSlot[] = slotsFromAttributes(st?.attributes, Date.now());
      const [domain, service] = (cfg.service ?? "").split(".", 2);
      if (!slots.length && domain && service) {
        // The prices come from the service: ask it once, for the unit and decimals.
        const res = await hass
          .callWS<{ response?: unknown }>({ type: "call_service", domain, service, service_data: cfg.service_data ?? {}, return_response: true })
          .catch(() => undefined);
        slots = slotsFromResponse(res?.response, Date.now(), { priceKey: cfg.price_key, startKey: cfg.start_key });
      }
      const { factor, unit } = displayUnit(st?.attributes.unit_of_measurement as string | undefined, { factor: cfg.price_factor, unit: cfg.unit }, slots);
      const decimals = cfg.decimals ?? defaultDecimals(slots, factor);
      const parts = dynamicTariffNotifyParts({
        entity: cfg.entity,
        service: cfg.service,
        serviceData: cfg.service_data,
        todayAttribute: cfg.today_attribute,
        tomorrowAttribute: cfg.tomorrow_attribute,
        priceKey: cfg.price_key,
        startKey: cfg.start_key,
        hours: cfg.cheapest_window ?? DEFAULT_DYNAMIC_TARIFF_WINDOW,
        advance: cfg.notify_advance ?? 0,
        factor,
        decimals,
        unit,
        decimalComma: (1.5).toLocaleString(this._language).includes(","),
        texts: {
          now: this._t("editor_dt_notify_now"),
          soon: this._t("editor_dt_notify_soon"),
          custom: cfg.notify_message,
        },
      });
      if (!parts.usable || !(cfg.cheapest_window ?? DEFAULT_DYNAMIC_TARIFF_WINDOW)) throw new Error(this._t("editor_dt_notify_unusable"));
      const title = cfg.name || this._t("dt_title");
      const automationId = resolveAutomationId("dynamic_tariff", cfg.notify_automation_id);
      await saveNotifyAutomation(hass, {
        id: automationId,
        alias: `${title}: ${this._t("editor_dt_notify_alias")}`,
        description: this._t("editor_dt_notify_description"),
        mode: "single",
        triggers: parts.triggers,
        conditions: [],
        actions: [...parts.actions, ...notifyActions(targets, title, parts.message, { title: cfg.notify_title })],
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
      <m3-panel .header=${this._t("editor_dt_notify")}>
        <ha-icon slot="leading-icon" icon="mdi:bell-outline"></ha-icon>
        <div class="panel-content">
          <div class="hint">${this._t("editor_dt_notify_hint")}</div>
          <m3-form
            .hass=${this.hass}
            .data=${{
              notify_advance: c.notify_advance ?? 0,
              notify_service: c.notify_service ?? [],
              notify_title: c.notify_title ?? "",
              notify_message: c.notify_message ?? "",
            }}
            .schema=${[
              { name: "notify_advance", selector: { number: { min: 0, max: 240, step: 15, mode: "box", unit_of_measurement: this._t("editor_unit_minute") } } },
              notifyServiceSchema(this.hass),
              notifyTitleSchema(),
              notifyMessageSchema(),
            ]}
            .computeLabel=${this._computeLabel}
            @value-changed=${this._valueChanged}
          ></m3-form>
          <div class="hint">${notifyTokenHint(this._language, ["n", "von", "bis", "preis", "minuten"])}</div>
          ${renderNotifyControls({
            hass: this.hass,
            language: this._language,
            enabled: c.notify_enabled ?? false,
            automationId: c.notify_automation_id,
            busy: this._notifyBusy,
            status: this._notifyStatus,
            detail: this._notifyDetail,
            blockedReason: !c.entity && !c.service
              ? this._t("editor_dt_notify_unusable")
              : c.notify_service?.length
                ? undefined
                : this._t("editor_notify_missing"),
            onToggle: (on) => void this._toggleNotify(on),
            onSetup: () => void this._setupNotify(),
          })}
        </div>
      </m3-panel>
    `;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_dt_source")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:chart-bar"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ entity: c.entity ?? "", service: c.service ?? "", tomorrow_entity: c.tomorrow_entity ?? "" }}
              .schema=${this._sourceSchema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_dt_source_hint")}</div>
            <m3-panel .header=${this._t("editor_dt_advanced")}>
              <div class="panel-content">
                <m3-form
                  .hass=${this.hass}
                  .data=${{
                    today_attribute: c.today_attribute ?? "",
                    tomorrow_attribute: c.tomorrow_attribute ?? "",
                    price_key: c.price_key ?? "",
                    start_key: c.start_key ?? "",
                    price_factor: c.price_factor,
                    unit: c.unit ?? "",
                    decimals: c.decimals,
                  }}
                  .schema=${this._advancedSchema()}
                  .computeLabel=${this._computeLabel}
                  .computeHelper=${this._computeHelper}
                  @value-changed=${this._valueChanged}
                ></m3-form>
              </div>
            </m3-panel>
          </div>
        </m3-panel>
        <m3-panel .header=${this._t("editor_dt_display")}>
          <ha-icon slot="leading-icon" icon="mdi:view-dashboard-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                name: c.name ?? "",
                icon: c.icon ?? "",
                layout: c.layout ?? "full",
                expand_on_tap: c.expand_on_tap ?? false,
                tap_action: c.tap_action,
                expand_mode: c.expand_mode ?? "inline",
                default_view: c.default_view ?? "today",
                cheapest_window: c.cheapest_window ?? DEFAULT_DYNAMIC_TARIFF_WINDOW,
                show_peak: c.show_peak !== false,
                show_average: c.show_average !== false,
                show_legend: c.show_legend !== false,
              }}
              .schema=${this._displaySchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>
        <m3-panel .header=${this._t("editor_dt_levels")}>
          <ha-icon slot="leading-icon" icon="mdi:stairs"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                levels: c.levels ?? "relative",
                level_percent: c.level_percent ?? 10,
                cheap_below: c.cheap_below,
                expensive_above: c.expensive_above,
              }}
              .schema=${this._levelSchema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>
        <m3-panel .header=${this._t("editor_sb_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_dt_cheap_color"), c.cheap_color, (v) => this._colorChanged("cheap_color", v), { key: "cheap_color" })}
            ${colorRow(this._t("editor_dt_average_color"), c.average_color, (v) => this._colorChanged("average_color", v), { key: "average_color" })}
            ${colorRow(this._t("editor_dt_expensive_color"), c.expensive_color, (v) => this._colorChanged("expensive_color", v), { key: "expensive_color" })}
            ${colorRow(this._t("editor_dt_negative_color"), c.negative_color, (v) => this._colorChanged("negative_color", v), { key: "negative_color" })}
            ${colorRow(this._t("editor_dt_accent_color"), c.accent_color, (v) => this._colorChanged("accent_color", v), { key: "accent_color" })}
            ${colorRow(this._t("editor_progress_text_color"), c.text_color, (v) => this._colorChanged("text_color", v), { key: "text_color" })}
            ${colorRow(this._t("editor_progress_secondary_text_color"), c.secondary_text_color, (v) => this._colorChanged("secondary_text_color", v), { key: "secondary_text_color" })}
            ${colorRow(this._t("editor_progress_card_background"), c.card_background, (v) => this._colorChanged("card_background", v), { key: "card_background" })}
          </div>
        </m3-panel>
        ${renderAnimationPanel({ hass: this.hass, language: this._language, config: this._config, onValueChanged: this._valueChanged.bind(this) })}
        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_DYNAMIC_TARIFF_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
          onCornersToggleChanged: this._cornersToggleChanged.bind(this),
          onCornerPresetChanged: this._cornerPresetChanged.bind(this),
          onCornerValueChanged: this._cornerValueChanged.bind(this),
        })}
        ${this._renderNotify()}
      </m3-frame>
    `;
  }

  static styles = [
    editorStyles,
    notifyStyles,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-dynamic-tariff-card-editor": M3DynamicTariffCardEditor;
  }
}
