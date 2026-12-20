import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3DoorbellCardConfig } from "./types";
import { DEFAULT_CAMERA_EVENTS_HOURS, DEFAULT_CAMERA_RADIUS } from "./const";
import { localize, type TranslationKey } from "./localize";
import { initAppearanceState, renderSimpleAppearance, type AppearanceState } from "./shared/appearance-editor";
import { fireEvent, editorStyles, type SchemaEntry } from "./shared/editor-helpers";

/** Labels by schema name: the camera card's own words, where it has them. */
const LABELS: Record<string, TranslationKey> = {
  name: "editor_name",
  icon: "editor_icon",
  doorbell: "editor_camera_doorbell",
  door: "editor_doorbell_door",
  door_style: "editor_camera_door_style",
  door_confirmation: "editor_camera_door_confirm",
  battery: "editor_camera_battery",
  events: "editor_doorbell_events",
  show_events: "editor_camera_show_events",
  events_hours: "editor_camera_events_hours",
};

/**
 * Only what a doorbell without video has: what rings, what opens the door
 * and how, a battery, and what goes on the timeline. Anything the camera card
 * can do beyond that is still there in YAML.
 */
@customElement("m3-doorbell-card-editor")
export class M3DoorbellCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3DoorbellCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3DoorbellCardConfig): void {
    this._appearance = initAppearanceState(config, DEFAULT_CAMERA_RADIUS);
    this._config = config;
  }

  private _t(key: TranslationKey): string {
    return localize(key, this.hass?.locale?.language ?? this.hass?.language ?? "en");
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const key = LABELS[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config };
    for (const [k, v] of Object.entries(ev.detail.value as Record<string, unknown>)) {
      const empty = v === undefined || v === "" || v === null || (Array.isArray(v) && !v.length);
      // Defaults stay out of the YAML.
      const isDefault =
        (k === "door_style" && v === "slide") ||
        (k === "door_confirmation" && v === true) ||
        (k === "show_events" && v === true) ||
        (k === "events_hours" && v === DEFAULT_CAMERA_EVENTS_HOURS);
      if (empty || isDefault) delete next[k];
      else next[k] = v;
    }
    this._config = next as unknown as M3DoorbellCardConfig;
    fireEvent(this, "config-changed", { config: this._config });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const style = c.door_style ?? "slide";
    const schema: SchemaEntry[] = [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "doorbell", selector: { entity: { domain: ["event", "binary_sensor"] } } },
      { name: "door", selector: { entity: { domain: ["button", "input_button", "lock", "switch", "input_boolean", "script"] } } },
      ...(c.door
        ? [
            {
              name: "door_style",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "slide", label: this._t("editor_camera_door_style_slide") },
                    { value: "button", label: this._t("editor_camera_door_style_button") },
                  ],
                },
              },
            },
            ...(style === "button" ? [{ name: "door_confirmation", selector: { boolean: {} } }] : []),
          ]
        : []),
      { name: "battery", selector: { entity: { domain: "sensor", device_class: "battery" } } },
      { name: "events", selector: { entity: { domain: ["event", "binary_sensor"], multiple: true } } },
      { name: "show_events", selector: { boolean: {} } },
      ...(c.show_events !== false
        ? [{ name: "events_hours", selector: { number: { min: 1, max: 168, mode: "box", unit_of_measurement: this._t("editor_unit_hour") } } }]
        : []),
    ];
    const data = {
      ...c,
      door_style: style,
      door_confirmation: c.door_confirmation !== false,
      show_events: c.show_events !== false,
      events_hours: c.events_hours ?? DEFAULT_CAMERA_EVENTS_HOURS,
    };
    return html`
      <div class="card-config">
        <ha-form
          .hass=${this.hass}
          .data=${data}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._valueChanged}
        ></ha-form>
      ${renderSimpleAppearance({
        hass: this.hass,
        language: this.hass?.locale?.language ?? this.hass?.language ?? "en",
        config: this._config,
        defaultRadius: DEFAULT_CAMERA_RADIUS,
        state: this._appearance,
        setState: (state) => (this._appearance = state),
        write: (config) => {
          this._config = config as M3DoorbellCardConfig;
          fireEvent(this, "config-changed", { config: this._config });
        },
        computeLabel: this._computeLabel,
        onValueChanged: this._valueChanged.bind(this),
      })}
      </div>
    `;
  }

  static styles = [editorStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-doorbell-card-editor": M3DoorbellCardEditor;
  }
}
