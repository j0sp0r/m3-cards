import { LitElement, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3WeatherAlertCardConfig } from "./types";
import { ALERT_ADVICE, ALERT_NOTIFY_LEVEL, DEFAULT_ALERT_RADIUS } from "./const";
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
import { errorReason } from "./shared/error-text";
import {
  notifyActions,
  notifyServiceSchema,
  notifyStyles,
  notifyTitleSchema,
  renderNotifyControls,
  resolveAutomationId,
  saveNotifyAutomation,
  setAutomationEnabled,
} from "./shared/notify-editor";
import { alertNotifyParts } from "./shared/weather-alert-notify";
import { ALERT_KINDS, ALERT_STALE_MINUTES, alertSources, findAlertEntities } from "./shared/weather-alerts";

/** What the form shows while the key is not set; choosing it takes the key out again. */
const DEFAULTS: Record<string, unknown> = {
  layout: "lead",
  when_empty: "hide",
  min_level: 1,
  advice: ALERT_ADVICE,
  stale_after: ALERT_STALE_MINUTES,
  read_only: false,
  notify_from_level: ALERT_NOTIFY_LEVEL,
};

@customElement("m3-weather-alert-card-editor")
export class M3WeatherAlertCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3WeatherAlertCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };
  @state() private _notify: { busy: boolean; status: "idle" | "success" | "error"; detail: string } = { busy: false, status: "idle", detail: "" };

  public setConfig(config: M3WeatherAlertCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_ALERT_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }
  private _emit(config: M3WeatherAlertCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  // ---- messages on the phone ------------------------------------------------------------

  private async _toggleNotify(on: boolean): Promise<void> {
    if (!this._config || !this.hass) return;
    this._emit({ ...this._config, notify_enabled: on });
    if (on) return this._setupNotify();
    const id = this._config.notify_automation_id;
    if (id) await setAutomationEnabled(this.hass, id, false).catch(() => undefined);
  }

  private async _setupNotify(): Promise<void> {
    const cfg = this._config;
    if (!this.hass || !cfg) return;
    const targets = cfg.notify_service ?? [];
    const parts = alertNotifyParts(this.hass, cfg, cfg.notify_from_level ?? ALERT_NOTIFY_LEVEL);
    if (!targets.length || !parts) {
      this._notify = { busy: false, status: "error", detail: this._t(targets.length ? "alert_no_source" : "editor_notify_missing") };
      return;
    }
    this._notify = { busy: true, status: "idle", detail: "" };
    try {
      const title = cfg.name || this._t("alert_title");
      const id = resolveAutomationId("weather_alert", cfg.notify_automation_id);
      const actions = notifyActions(targets, title, parts.message, { title: cfg.notify_title }).map((a) => ({ ...a, data: { ...(a.data as object), data: { tag: parts.tag, alert_once: true } } }));
      await saveNotifyAutomation(this.hass, {
        id,
        alias: `${title}: ${this._t("editor_alert_notify_alias")}`,
        description: this._t("editor_alert_description"),
        mode: "queued",
        max_exceeded: "silent",
        variables: parts.variables as Record<string, string>,
        triggers: parts.triggers,
        conditions: parts.conditions,
        actions: [{ repeat: { for_each: "{{ fresh }}", sequence: actions } }],
      });
      if (cfg.notify_automation_id !== id) this._emit({ ...this._config!, notify_automation_id: id });
      await setAutomationEnabled(this.hass, id, true);
      this._notify = { busy: false, status: "success", detail: "" };
    } catch (e) {
      this._notify = { busy: false, status: "error", detail: errorReason(e, this._language) };
    }
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...(ev.detail.value as Record<string, unknown>) };
    dropCompactSizeDefaults(next);
    for (const key of ["min_level", "notify_from_level"]) if (typeof next[key] === "string") next[key] = Number(next[key]);
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const [key, value] of Object.entries(next)) if (value === "" || value === undefined || value === null || (Array.isArray(value) && !value.length)) delete next[key];
    this._emit(next as unknown as M3WeatherAlertCardConfig);
  }

  private _colorChanged(
    field: "text_color" | "secondary_text_color" | "card_background",
    value: string,
  ): void {
    if (!this._config) return;
    if (value) {
      this._emit({ ...this._config, [field]: value });
    } else {
      const { [field]: _drop, ...rest } = this._config;
      this._emit(rest as M3WeatherAlertCardConfig);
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
      this._emit(rest as M3WeatherAlertCardConfig);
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

  /** In both scales: the DWD has four steps, MeteoAlarm three. */
  private _levels(name: string): SchemaEntry {
    return this._choice(name, ([1, 2, 3, 4] as const).map((n) => [String(n), `${n}: ${this._t(`alert_level_${n}`)}${n < 4 ? ` / ${this._t(`alert_color_${n as 1 | 2 | 3}`)}` : ""}`]));
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      animation: "editor_progress_animation",
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      layout: "editor_schedule_layout",
      entities: "editor_alert_entities",
      when_empty: "editor_alert_when_empty",
      min_level: "editor_alert_min_level",
      kinds_exclude: "editor_alert_kinds_exclude",
      advice: "editor_alert_advice",
      stale_after: "editor_alert_stale",
      read_only: "editor_alert_read_only",
      notify_service: "editor_notify_service",
      notify_title: "editor_notify_title",
      notify_from_level: "editor_alert_notify_from",
      ...COMPACT_SIZE_LABELS,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _form(data: Record<string, unknown>, schema: SchemaEntry[]): TemplateResult {
    return html`<m3-form .hass=${this.hass} .data=${data} .schema=${schema} .computeLabel=${this._computeLabel} @value-changed=${this._valueChanged}></m3-form>`;
  }

  /** What the card reads by itself, so an empty list is not a riddle. */
  private _renderFound(): TemplateResult {
    const names = alertSources(this.hass!, this._config!).map((g) => this.hass!.states[g.ids[0]]?.attributes?.region_name ?? this.hass!.states[g.ids[0]]?.attributes?.friendly_name ?? g.ids[0]);
    return html`<div class="hint">${names.length ? this._t("editor_alert_found", { list: names.join(", ") }) : this._t("alert_empty")}</div>`;
  }

  // ---- render ---------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    const found = findAlertEntities(this.hass);
    const listed = Object.keys(this.hass.states).filter((id) => Array.isArray(this.hass!.states[id].attributes?.alerts));

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("alert_title")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:cloud-alert-outline"></ha-icon>
          <div class="panel-content">
            ${this._renderFound()}
            ${this._form({ entities: cfg.entities ?? [], name: cfg.name ?? "", icon: cfg.icon ?? "", layout: cfg.layout ?? "lead", when_empty: cfg.when_empty ?? "hide" }, [
              { name: "entities", selector: { entity: { multiple: true, include_entities: [...new Set([...found, ...listed, ...(cfg.entities ?? [])])] } } },
              { name: "name", selector: { text: {} } },
              { name: "icon", selector: { icon: {} } },
              this._choice("layout", [
                ["lead", this._t("editor_alert_layout_lead")],
                ["list", this._t("editor_alert_layout_list")],
                ["timeline", this._t("editor_alert_layout_timeline")],
              ]),
              this._choice("when_empty", [
                ["hide", this._t("editor_alert_empty_hide")],
                ["row", this._t("editor_alert_empty_row")],
              ]),
            ])}
            <div class="hint">${this._t("editor_alert_hide_hint")}</div>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_alert_which")}>
          <ha-icon slot="leading-icon" icon="mdi:filter-variant"></ha-icon>
          <div class="panel-content">
            ${this._form({ min_level: String(cfg.min_level ?? 1), kinds_exclude: cfg.kinds_exclude ?? [], advice: cfg.advice ?? ALERT_ADVICE, stale_after: cfg.stale_after ?? ALERT_STALE_MINUTES, read_only: cfg.read_only ?? false }, [
              this._levels("min_level"),
              { name: "kinds_exclude", selector: { select: { multiple: true, mode: "dropdown", options: ALERT_KINDS.map((k) => ({ value: k, label: this._t(`alert_kind_${k}`) })) } } },
              { name: "advice", selector: { number: { min: 0, max: 8, mode: "box" } } },
              { name: "stale_after", selector: { number: { min: 20, max: 1440, mode: "box", unit_of_measurement: "min" } } },
              { name: "read_only", selector: { boolean: {} } },
            ])}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_notify")}>
          <ha-icon slot="leading-icon" icon="mdi:bell-outline"></ha-icon>
          <div class="panel-content">
            ${this._form({ notify_service: cfg.notify_service ?? [], notify_title: cfg.notify_title ?? "", notify_from_level: String(cfg.notify_from_level ?? ALERT_NOTIFY_LEVEL) }, [
              notifyServiceSchema(this.hass),
              notifyTitleSchema(),
              this._levels("notify_from_level"),
            ])}
            <div class="hint">${this._t("editor_alert_notify_hint")}</div>
            ${renderNotifyControls({
              hass: this.hass,
              language: this._language,
              enabled: cfg.notify_enabled === true,
              automationId: cfg.notify_automation_id,
              busy: this._notify.busy,
              status: this._notify.status,
              detail: this._notify.detail,
              onToggle: (on) => void this._toggleNotify(on),
              onSetup: () => void this._setupNotify(),
            })}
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
          defaultRadius: DEFAULT_ALERT_RADIUS,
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

  static styles = [editorStyles, notifyStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-weather-alert-card-editor": M3WeatherAlertCardEditor;
  }
}
