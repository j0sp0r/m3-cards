import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type {
  HomeAssistant,
  LovelaceCardEditor,
  M3ProgressCardConfig,
  ProgressStateColors,
} from "./types";
import {
  DEFAULT_PROGRESS_RADIUS,
  DEFAULT_RUNNING_STATES,
  DEFAULT_PREPARING_STATES,
  DEFAULT_DONE_STATES,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import {
  colorRow,
  editorStyles,
  fireEvent,
  listRow,
  type SchemaEntry,
} from "./shared/editor-helpers";
import {
  initAppearanceState,
  radiusPresetPatch,
  cornerPresetPatch,
  renderRadiusCornerFields,
  type AppearanceState,
  renderFontScaleField, renderHapticsField, renderIconShapeField,
} from "./shared/appearance-editor";
import {
  notifyServiceSchema,
  notifyActions,
  notifyTokenHint,
  renderNotifyControls,
  setAutomationEnabled,
  notifyStyles,
  notifyTitleSchema,
  notifyMessageSchema,
  saveNotifyAutomation,
  resolveAutomationId,
} from "./shared/notify-editor";
import { errorReason } from "./shared/error-text";

@customElement("m3-progress-card-editor")
export class M3ProgressCardEditor
  extends LitElement
  implements LovelaceCardEditor
{
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3ProgressCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };
  @state() private _notifyBusy = false;
  @state() private _notifyStatus: "idle" | "success" | "error" = "idle";
  @state() private _notifyDetail = "";

  public setConfig(config: M3ProgressCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_PROGRESS_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _entitiesSchema(): SchemaEntry[] {
    return [
      {
        name: "entity",
        required: true,
        selector: { entity: { domain: "sensor" } },
      },
      { name: "percentage_entity", selector: { entity: { domain: "sensor" } } },
      { name: "remaining_entity", selector: { entity: { domain: "sensor" } } },
    ];
  }

  private _contentSchema(): SchemaEntry[] {
    return [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "status_text_running", selector: { text: {} } },
      { name: "status_text_preparing", selector: { text: {} } },
      { name: "status_text_done", selector: { text: {} } },
      { name: "status_text_ready", selector: { text: {} } },
    ];
  }

  private _animationSchema(): SchemaEntry[] {
    const schema: SchemaEntry[] = [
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
    // Always offered: flat is a look, not an animation setting.
    schema.push({
      name: "wave_style",
      selector: {
        select: {
          mode: "dropdown",
          options: [
            { value: "wavy", label: this._t("editor_progress_wave_style_wavy") },
            { value: "flat", label: this._t("editor_progress_wave_style_flat") },
          ],
        },
      },
    });
    return schema;
  }

  private _appearanceSchema(): SchemaEntry[] {
    return [
      { name: "glass_background", selector: { boolean: {} } },
      { name: "shape_by_state", selector: { boolean: {} } },
      { name: "active_fill", selector: { boolean: {} } },
      { name: "hide_when_ready", selector: { boolean: {} } },
    ];
  }

  private _notifySchema(): SchemaEntry[] {
    // Targets only. "Appliance finished" has exactly one sensible moment to
    // fire — the run ending — so there is nothing to schedule or choose.
    return [
      notifyServiceSchema(this.hass),
      notifyTitleSchema("notify_title"),
      notifyMessageSchema("notify_message"),
    ];
  }

  private get _cardName(): string {
    const entity = this._config?.entity;
    return (
      this._config?.name ||
      (entity ? (this.hass?.states?.[entity]?.attributes?.friendly_name ?? entity) : "")
    );
  }

  // The card matches status values case-insensitively, an HA state trigger
  // compares them verbatim. Emitting the usual casings keeps a config of
  // "end" working against an entity that reports "End".
  private _stateVariants(values: string[]): string[] {
    const out = new Set<string>();
    for (const raw of values) {
      const value = raw.trim();
      if (!value) continue;
      const lower = value.toLowerCase();
      out.add(value);
      out.add(lower);
      out.add(lower.charAt(0).toUpperCase() + lower.slice(1));
    }
    return [...out];
  }

  // On switches the automation on (creating it first if needed); off pauses
  // it rather than deleting, so the configuration survives a toggle.
  private async _toggleNotify(enabled: boolean): Promise<void> {
    if (!this._config || !this.hass) return;
    this._config = { ...this._config, notify_enabled: enabled };
    fireEvent(this, "config-changed", { config: this._config });
    if (enabled) {
      await this._setupNotify();
      return;
    }
    const id = this._config.notify_automation_id;
    if (id) await setAutomationEnabled(this.hass, id, false);
  }

  private async _setupNotify(): Promise<void> {
    const cfg = this._config;
    if (!this.hass || !cfg) return;
    const targets = cfg.notify_service ?? [];
    if (targets.length === 0) {
      this._notifyStatus = "error";
      this._notifyDetail = this._t("editor_notify_missing");
      return;
    }
    if (!cfg.entity) {
      this._notifyStatus = "error";
      this._notifyDetail = this._t("editor_progress_notify_missing_entity");
      return;
    }
    this._notifyBusy = true;
    this._notifyStatus = "idle";
    this._notifyDetail = "";
    try {
      const running = this._stateVariants(cfg.running_states ?? DEFAULT_RUNNING_STATES);
      const done = this._stateVariants(cfg.done_states ?? DEFAULT_DONE_STATES);
      if (running.length === 0 || done.length === 0) {
        throw new Error(this._t("editor_progress_notify_missing_states"));
      }
      const cardName = this._cardName;
      const automationId = resolveAutomationId("progress_done", cfg.notify_automation_id);
      const message =
        cfg.status_text_done ||
        this._t("editor_progress_notify_message").replace("{name}", cardName);

      await saveNotifyAutomation(this.hass, {
        id: automationId,
        alias: `${cardName}: ${this._t("editor_progress_notify_alias")}`,
        description: this._t("editor_progress_notify_description"),
        mode: "single",
        // from: <running> is what makes this "a run just ended" rather than
        // "the state is "done"" — an entity coming back from unavailable or
        // reloading into a done state on restart never matches.
        triggers: [
          {
            trigger: "state",
            entity_id: cfg.entity,
            from: running,
            to: done,
          },
        ],
        conditions: [],
        actions: notifyActions(targets, cardName, message,
        { title: cfg.notify_title, message: cfg.notify_message, tokens: {
          geraet: cardName,
        } }),
      });

      if (cfg.notify_automation_id !== automationId) {
        this._config = { ...cfg, notify_automation_id: automationId };
        fireEvent(this, "config-changed", { config: this._config });
      }
      await setAutomationEnabled(this.hass, automationId, true);
      this._notifyStatus = "success";
      this._notifyDetail = "";
    } catch (e) {
      this._notifyStatus = "error";
      this._notifyDetail = errorReason(e, this._language);
    } finally {
      this._notifyBusy = false;
    }
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labelMap: Record<string, TranslationKey> = {
      entity: "editor_status_entity",
      percentage_entity: "editor_progress_entity",
      remaining_entity: "editor_progress_remaining_entity",
      name: "editor_name",
      icon: "editor_icon",
      status_text_running: "editor_progress_status_text_running",
      status_text_preparing: "editor_progress_status_text_preparing",
      status_text_done: "editor_progress_status_text_done",
      status_text_ready: "editor_progress_status_text_ready",
      animation: "editor_progress_animation",
      wave_style: "editor_wave_style",
      glass_background: "editor_glass_background",
      shape_by_state: "editor_shape_by_state",
      active_fill: "editor_active_fill",
      hide_when_ready: "editor_progress_hide_when_ready",
      notify_service: "editor_notify_service",
      notify_title: "editor_notify_title",
      notify_message: "editor_notify_message",
      radius: "editor_radius",
      radius_preset: "editor_radius_preset",
      use_corners: "editor_use_corners",
      top_left: "editor_corner_top_left",
      top_right: "editor_corner_top_right",
      bottom_right: "editor_corner_bottom_right",
      bottom_left: "editor_corner_bottom_left",
    };
    const key = labelMap[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _progressColorChanged(
    field:
      | "accent_color"
      | "track_color"
      | "dot_color"
      | "icon_color"
      | "icon_background"
      | "text_color"
      | "secondary_text_color"
      | "card_background",
    value: string,
  ): void {
    if (!this._config) return;
    if (value) {
      this._config = { ...this._config, [field]: value };
    } else {
      const { [field]: _removed, ...rest } = this._config;
      this._config = rest;
    }
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _opacityChanged(
    field: "icon_background_opacity",
    value: number,
  ): void {
    if (!this._config) return;
    this._config = { ...this._config, [field]: value };
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _stateColorChanged(
    key: keyof ProgressStateColors,
    value: string,
  ): void {
    if (!this._config) return;
    const state_colors = { ...(this._config.state_colors ?? {}) };
    if (value) state_colors[key] = value;
    else delete state_colors[key];
    this._config = { ...this._config, state_colors };
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _statesChanged(
    field: "running_states" | "preparing_states" | "done_states",
    values: string[],
  ): void {
    if (!this._config) return;
    this._config = { ...this._config, [field]: values };
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    this._config = { ...this._config, ...ev.detail.value };
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _radiusPresetChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = radiusPresetPatch(ev.detail.value.radius_preset as string);
    this._appearance = { ...this._appearance, showCustomRadius: patch.showCustomRadius };
    if (patch.radius !== undefined) {
      this._config = { ...this._config, radius: patch.radius };
      fireEvent(this, "config-changed", { config: this._config });
    }
  }

  private _cornersToggleChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const showCorners = ev.detail.value.use_corners as boolean;
    this._appearance = { ...this._appearance, showCorners };
    if (!showCorners) {
      const { corners, ...rest } = this._config;
      this._config = rest;
      fireEvent(this, "config-changed", { config: this._config });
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
      this._config = { ...this._config, corners: { ...(this._config.corners ?? {}), [key]: patch.px } };
      fireEvent(this, "config-changed", { config: this._config });
    }
  }

  private _cornerValueChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const px = ev.detail.value[key] as number;
    this._config = { ...this._config, corners: { ...(this._config.corners ?? {}), [key]: px } };
    fireEvent(this, "config-changed", { config: this._config });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;

    const entitiesData = {
      entity: this._config.entity,
      percentage_entity: this._config.percentage_entity,
      remaining_entity: this._config.remaining_entity,
    };

    const contentData = {
      name: this._config.name,
      icon: this._config.icon,
      status_text_running: this._config.status_text_running,
      status_text_preparing: this._config.status_text_preparing,
      status_text_done: this._config.status_text_done,
      status_text_ready: this._config.status_text_ready,
    };

    const animationData = {
      animation: this._config.animation ?? "auto",
      wave_style: this._config.wave_style ?? "wavy",
    };

    const appearanceData = {
      glass_background: this._config.glass_background ?? true,
      shape_by_state: this._config.shape_by_state ?? false,
      active_fill: this._config.active_fill ?? false,
      hide_when_ready: this._config.hide_when_ready ?? false,
    };

    const notifyData = {
      notify_title: this._config.notify_title,
      notify_message: this._config.notify_message,
      notify_service: this._config.notify_service ?? [],
    };

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_entities")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:database"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${entitiesData}
              .schema=${this._entitiesSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_content")}>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${contentData}
              .schema=${this._contentSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_progress_status_text_running_helper")}</div>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_progress_state_mapping")}>
          <ha-icon slot="leading-icon" icon="mdi:state-machine"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_progress_state_mapping_helper")}</div>
            ${listRow(
              this._t("editor_progress_running_states"),
              this._config.running_states ?? DEFAULT_RUNNING_STATES,
              (v) => this._statesChanged("running_states", v), "running_states",
            )}
            ${listRow(
              this._t("editor_progress_preparing_states"),
              this._config.preparing_states ?? DEFAULT_PREPARING_STATES,
              (v) => this._statesChanged("preparing_states", v), "preparing_states",
            )}
            ${listRow(
              this._t("editor_progress_done_states"),
              this._config.done_states ?? DEFAULT_DONE_STATES,
              (v) => this._statesChanged("done_states", v), "done_states",
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_notify")}>
          <ha-icon slot="leading-icon" icon="mdi:bell-outline"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_progress_notify_hint")}</div>
            <m3-form
              .hass=${this.hass}
              .data=${notifyData}
              .schema=${this._notifySchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_progress_notify_states_hint")}</div>
            ${this._config.entity
              ? nothing
              : html`<div class="hint">${this._t("editor_progress_notify_missing_entity")}</div>`}
            <div class="hint">${notifyTokenHint(this._language, ["geraet"])}</div>
            ${renderNotifyControls({
              hass: this.hass,
              enabled: this._config.notify_enabled ?? false,
              automationId: this._config.notify_automation_id,
              blockedReason: !this._config.entity
                ? this._t("editor_progress_notify_missing_entity")
                : this._config.notify_service?.length
                  ? undefined
                  : this._t("editor_notify_missing"),
              language: this._language,
              busy: this._notifyBusy,
              status: this._notifyStatus,
              detail: this._notifyDetail,
              onToggle: (on) => this._toggleNotify(on),
              onSetup: () => this._setupNotify(),
            })}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_progress_animation")}>
          <ha-icon slot="leading-icon" icon="mdi:wave"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${animationData}
              .schema=${this._animationSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_progress_animation_reduced_motion_hint")}</div>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_progress_colors_helper")}</div>
            ${colorRow(
              this._t("editor_progress_accent_color"),
              this._config.accent_color,
              (v) => this._progressColorChanged("accent_color", v), { key: "accent_color" },
            )}
            ${colorRow(
              this._t("editor_progress_track_color"),
              this._config.track_color,
              (v) => this._progressColorChanged("track_color", v), { key: "track_color" },
            )}
            ${colorRow(
              this._t("editor_progress_dot_color"),
              this._config.dot_color,
              (v) => this._progressColorChanged("dot_color", v), { key: "dot_color" },
            )}
            ${colorRow(
              this._t("editor_progress_icon_color"),
              this._config.icon_color,
              (v) => this._progressColorChanged("icon_color", v), { key: "icon_color" },
            )}
            ${colorRow(
              this._t("editor_progress_icon_background"),
              this._config.icon_background,
              (v) => this._progressColorChanged("icon_background", v),
              { key: "icon_background",
                label: this._t("editor_opacity"),
                value: this._config.icon_background_opacity,
                defaultValue: 18,
                onChange: (v) => this._opacityChanged("icon_background_opacity", v),
              },
            )}
            ${colorRow(
              this._t("editor_progress_text_color"),
              this._config.text_color,
              (v) => this._progressColorChanged("text_color", v), { key: "text_color" },
            )}
            ${colorRow(
              this._t("editor_progress_secondary_text_color"),
              this._config.secondary_text_color,
              (v) => this._progressColorChanged("secondary_text_color", v), { key: "secondary_text_color" },
            )}
            ${colorRow(
              this._t("editor_progress_card_background"),
              this._config.card_background,
              (v) => this._progressColorChanged("card_background", v), { key: "card_background" },
            )}
            <div class="hint">${this._t("editor_progress_state_colors_helper")}</div>
            ${colorRow(
              this._t("editor_progress_state_running"),
              this._config.state_colors?.running,
              (v) => this._stateColorChanged("running", v), { key: "state_colors" },
            )}
            ${colorRow(
              this._t("editor_progress_state_preparing"),
              this._config.state_colors?.preparing,
              (v) => this._stateColorChanged("preparing", v), { key: "state_colors" },
            )}
            ${colorRow(
              this._t("editor_progress_state_done"),
              this._config.state_colors?.done,
              (v) => this._stateColorChanged("done", v), { key: "state_colors" },
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_appearance")}>
          <ha-icon slot="leading-icon" icon="mdi:card-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${appearanceData}
              .schema=${this._appearanceSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_progress_hide_when_ready_helper")}</div>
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
            ${renderRadiusCornerFields({
              hass: this.hass,
              language: this._language,
              config: this._config,
              defaultRadius: DEFAULT_PROGRESS_RADIUS,
              state: this._appearance,
              computeLabel: this._computeLabel,
              onValueChanged: this._valueChanged.bind(this),
              onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
              onCornersToggleChanged: this._cornersToggleChanged.bind(this),
              onCornerPresetChanged: this._cornerPresetChanged.bind(this),
              onCornerValueChanged: this._cornerValueChanged.bind(this),
            })}
          </div>
        </m3-panel>
      </m3-frame>
    `;
  }

  static styles = [editorStyles, notifyStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-progress-card-editor": M3ProgressCardEditor;
  }
}
