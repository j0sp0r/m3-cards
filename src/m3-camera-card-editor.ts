import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { CameraConfig, CameraDoorActionConfig, HaActionConfig, HomeAssistant, LovelaceCardEditor, M3CameraCardConfig } from "./types";
import {
  DEFAULT_CAMERA_EVENTS_HOURS,
  DEFAULT_CAMERA_LIVE_IDLE_S,
  DEFAULT_CAMERA_MAX_EVENTS,
  DEFAULT_CAMERA_RADIUS,
  DEFAULT_CAMERA_RING_TIMEOUT_S,
  DEFAULT_CAMERA_SNAPSHOT_REFRESH_S,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { radiusLabelMap } from "./shared/radius-editor";
import {
  initAppearanceState,
  radiusPresetPatch,
  cornerPresetPatch,
  renderAppearanceSection, renderAnimationPanel,
  type AppearanceState,
} from "./shared/appearance-editor";

import {
  notifyMessageSchema,
  notifyServiceSchema,
  notifyStyles,
  notifyTitleSchema,
  notifyTokenHint,
  renderNotifyControls,
  resolveAutomationId,
  saveNotifyAutomation,
  setAutomationEnabled,
  type NotifyStatus,
} from "./shared/notify-editor";
import { buildCameraNotifyAutomation, cameraNotifySources } from "./shared/camera-notify";
import { errorReason } from "./shared/error-text";

const EVENT_DOMAINS = ["event", "binary_sensor"];
const DEFAULT_NOTIFY_COOLDOWN_MIN = 5;

/** A camera's doors as a list, whether its YAML gives one or several. */
function doorList(c: CameraConfig): CameraDoorActionConfig[] {
  const raw = c.door_action;
  return Array.isArray(raw) ? raw : raw ? [raw] : [];
}

function doorData(prefix: string, d: CameraDoorActionConfig | undefined): Record<string, unknown> {
  return {
    [`${prefix}_tap_action`]: d?.tap_action,
    [`${prefix}_name`]: d?.name ?? "",
    [`${prefix}_icon`]: d?.icon ?? "",
    [`${prefix}_style`]: d?.style ?? "button",
    [`${prefix}_confirmation`]: d?.confirmation !== false,
    [`${prefix}_feedback_entity`]: d?.feedback_entity ?? "",
  };
}

/** A door from the flat form, keeping what the form does not show; none without an action. */
function doorFromForm(v: Record<string, unknown>, prefix: string, prev: CameraDoorActionConfig | undefined): CameraDoorActionConfig | undefined {
  const action = v[`${prefix}_tap_action`] as HaActionConfig | undefined;
  if (!action?.action || action.action === "none") return undefined;
  const door: CameraDoorActionConfig = { ...(prev ?? {}), tap_action: action };
  const text = (key: "name" | "icon" | "feedback_entity") => {
    const val = v[`${prefix}_${key}`];
    if (typeof val === "string" && val) door[key] = val;
    else delete door[key];
  };
  text("name");
  text("icon");
  text("feedback_entity");
  if (v[`${prefix}_confirmation`] === false) door.confirmation = false;
  else delete door.confirmation;
  if (v[`${prefix}_style`] === "slide") door.style = "slide";
  else delete door.style;
  return door;
}

/** Labels for the fields of the forms, by schema name. */
const LABELS: Record<string, TranslationKey> = {
  camera: "editor_camera_camera",
  name: "editor_name",
  icon: "editor_icon",
  battery: "editor_camera_battery",
  sensors: "editor_camera_sensors",
  doorbell: "editor_camera_doorbell",
  person: "editor_camera_person",
  package: "editor_camera_package",
  motion: "editor_camera_motion",
  live_provider: "editor_camera_live_provider",
  snapshot_url_template: "editor_camera_snapshot_template",
  door_tap_action: "editor_camera_door_action",
  door_confirmation: "editor_camera_door_confirm",
  door_style: "editor_camera_door_style",
  door_feedback_entity: "editor_camera_feedback",
  door_name: "editor_camera_door_name",
  door_icon: "editor_camera_door_icon",
  talk_tap_action: "editor_camera_talk",
  ring_overlay: "editor_camera_ring_overlay",
  presets: "editor_camera_presets",
  power: "editor_camera_power",
  ptz_left: "camera_move_left",
  ptz_right: "camera_move_right",
  ptz_up: "camera_move_up",
  ptz_down: "camera_move_down",
  collapsible: "editor_room_collapsible",
  scroll_on_expand: "editor_room_scroll_on_expand",
  power_entity: "editor_camera_power_entity",
  show_header: "editor_camera_show_header",
  show_still_time: "editor_camera_show_still_time",
  chip_layout: "editor_camera_chip_layout",
  accent_color: "editor_todo_accent_color",
  live_button_color: "editor_camera_live_button_color",
  ring_timeout: "editor_camera_ring_timeout",
  auto_live_on_motion: "editor_camera_auto_live",
  default_camera: "editor_camera_default",
  default_collapsed: "editor_vacuum_default_collapsed",
  collapse_memory: "editor_vacuum_collapse_memory",
  collapse_state_entity: "editor_appliance_collapse_state_entity",
  live_idle_timeout: "editor_camera_idle",
  live_audio: "editor_camera_live_audio",
  snapshot_refresh: "editor_camera_refresh",
  show_events: "editor_camera_show_events",
  events_hours: "editor_camera_events_hours",
  max_events: "editor_camera_max_events",
  events_all_action: "editor_camera_events",
  notify_service: "editor_notify_service",
  notify_title: "editor_notify_title",
  notify_message: "editor_notify_message",
  notify_detections: "editor_camera_notify_detections",
  notify_cooldown: "editor_camera_notify_cooldown",
  notify_snapshot: "editor_camera_notify_snapshot",
};

@customElement("m3-camera-card-editor")
export class M3CameraCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3CameraCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };
  @state() private _notifyBusy = false;
  @state() private _notifyStatus: NotifyStatus = "idle";
  @state() private _notifyDetail = "";

  public setConfig(config: M3CameraCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_CAMERA_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3CameraCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    // The second door's fields read as the first's, prefixed "Second door".
    if (schema.name.startsWith("door2_")) {
      const base = LABELS[schema.name.replace("door2_", "door_")];
      return `${this._t("editor_camera_door2")} · ${base ? this._t(base) : schema.name}`;
    }
    const key = LABELS[schema.name] ?? radiusLabelMap[schema.name as keyof typeof radiusLabelMap];
    return key ? this._t(key as TranslationKey) : schema.name;
  };

  /** The cameras as objects, whatever short form the YAML uses. */
  private get _cameras(): CameraConfig[] {
    const c = this._config;
    if (!c) return [];
    const raw = c.cameras ?? (c.camera ? [c.camera] : []);
    return raw.map((x) => (typeof x === "string" ? { camera: x } : x));
  }

  private _writeCameras(cameras: CameraConfig[]): void {
    if (!this._config) return;
    const { camera: _short, ...rest } = this._config;
    // A camera with nothing but its entity goes back to the short form.
    const out = cameras.map((c) => (Object.keys(c).length === 1 && c.camera ? c.camera : c));
    this._emit({ ...rest, cameras: out } as M3CameraCardConfig);
  }

  private _doorSchema(prefix: "door" | "door2"): SchemaEntry[] {
    return [
      { name: `${prefix}_tap_action`, selector: { ui_action: {} } },
      { name: `${prefix}_name`, selector: { text: {} } },
      { name: `${prefix}_icon`, selector: { icon: {} } },
      {
        name: `${prefix}_style`,
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "button", label: this._t("editor_camera_door_style_button") },
              { value: "slide", label: this._t("editor_camera_door_style_slide") },
            ],
          },
        },
      },
      { name: `${prefix}_confirmation`, selector: { boolean: {} } },
      { name: `${prefix}_feedback_entity`, selector: { entity: {} } },
    ];
  }

  private _cameraSchema(hasDoor: boolean): SchemaEntry[] {
    const ev = { entity: { domain: EVENT_DOMAINS } };
    return [
      // Optional: an intercom without a camera has only its doorbell.
      { name: "camera", selector: { entity: { domain: "camera" } } },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      { name: "doorbell", selector: ev },
      { name: "person", selector: ev },
      { name: "package", selector: ev },
      { name: "motion", selector: ev },
      { name: "battery", selector: { entity: { domain: "sensor", device_class: "battery" } } },
      { name: "sensors", selector: { entity: { domain: "sensor", multiple: true } } },
      { name: "power", selector: { entity: { domain: ["switch", "input_boolean", "light"] } } },
      { name: "presets", selector: { entity: { domain: "select" } } },
      { name: "ptz_left", selector: { entity: { domain: "button" } } },
      { name: "ptz_right", selector: { entity: { domain: "button" } } },
      { name: "ptz_up", selector: { entity: { domain: "button" } } },
      { name: "ptz_down", selector: { entity: { domain: "button" } } },
      {
        name: "live_provider",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: this._t("editor_camera_live_auto") },
              { value: "webrtc", label: "WebRTC" },
              { value: "hls", label: "HLS" },
              { value: "image", label: this._t("editor_camera_live_image") },
            ],
          },
        },
      },
      { name: "snapshot_url_template", selector: { text: {} } },
      ...this._doorSchema("door"),
      // A second door once there is a first: a gate and a wicket gate (#85).
      // More than two are written in YAML as a list.
      ...(hasDoor ? this._doorSchema("door2") : []),
      { name: "talk_tap_action", selector: { ui_action: {} } },
    ];
  }

  private _cameraData(c: CameraConfig): Record<string, unknown> {
    return {
      camera: c.camera ?? "",
      name: c.name ?? "",
      icon: c.icon ?? "",
      doorbell: c.doorbell ?? "",
      person: c.person ?? "",
      package: c.package ?? "",
      motion: c.motion ?? "",
      battery: c.battery ?? "",
      sensors: c.sensors ?? [],
      power: c.power ?? "",
      presets: c.presets ?? "",
      ptz_left: c.ptz?.left ?? "",
      ptz_right: c.ptz?.right ?? "",
      ptz_up: c.ptz?.up ?? "",
      ptz_down: c.ptz?.down ?? "",
      live_provider: c.live_provider ?? "auto",
      snapshot_url_template: c.snapshot_url_template ?? "",
      ...doorData("door", doorList(c)[0]),
      ...doorData("door2", doorList(c)[1]),
      talk_tap_action: c.talk_action?.tap_action,
    };
  }

  /** The form is flat; door and talk nest in the config. */
  private _cameraChanged(index: number, ev: CustomEvent): void {
    const v = ev.detail.value as Record<string, unknown>;
    const cameras = this._cameras.slice();
    const prev = cameras[index] ?? { camera: "" };
    const next: CameraConfig = { ...prev };
    if (typeof v.camera === "string" && v.camera) next.camera = v.camera;
    else delete next.camera;
    for (const key of ["name", "icon", "doorbell", "person", "package", "motion", "battery", "snapshot_url_template", "presets", "power"] as const) {
      const val = v[key];
      if (typeof val === "string" && val) next[key] = val;
      else delete next[key];
    }
    const sensors = Array.isArray(v.sensors) ? (v.sensors as string[]).filter(Boolean).slice(0, 2) : [];
    if (sensors.length) next.sensors = sensors;
    else delete next.sensors;
    const ptz: NonNullable<CameraConfig["ptz"]> = {};
    for (const d of ["left", "right", "up", "down"] as const) {
      const val = v[`ptz_${d}`];
      if (typeof val === "string" && val) ptz[d] = val;
    }
    if (Object.keys(ptz).length) next.ptz = ptz;
    else delete next.ptz;
    if (v.live_provider && v.live_provider !== "auto") next.live_provider = v.live_provider as CameraConfig["live_provider"];
    else delete next.live_provider;
    // The form edits the first two doors; any further ones from YAML stay.
    const prevDoors = doorList(prev);
    const first = doorFromForm(v, "door", prevDoors[0]);
    const second = first ? doorFromForm(v, "door2", prevDoors[1]) : undefined;
    const doors = [first, second, ...prevDoors.slice(2)].filter((d): d is CameraDoorActionConfig => !!d);
    if (doors.length > 1) next.door_action = doors;
    else if (doors.length === 1) next.door_action = doors[0];
    else delete next.door_action;
    const talk = v.talk_tap_action as { action?: string } | undefined;
    if (talk?.action && talk.action !== "none") next.talk_action = { ...(prev.talk_action ?? {}), tap_action: talk as HaActionConfig };
    else delete next.talk_action;
    cameras[index] = next;
    this._writeCameras(cameras);
  }

  // ---- notification ----------------------------------------------------------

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

  /** Writes the doorbell automation (see shared/camera-notify.ts) and switches it on. */
  private async _setupNotify(): Promise<void> {
    const cfg = this._config;
    if (!this.hass || !cfg) return;
    const targets = cfg.notify_service ?? [];
    if (!targets.length) {
      this._notifyStatus = "error";
      this._notifyDetail = this._t("editor_camera_notify_missing");
      return;
    }
    const sources = cameraNotifySources(this.hass, this._cameras, cfg.notify_detections === true);
    if (!sources.length) {
      this._notifyStatus = "error";
      this._notifyDetail = this._t("editor_camera_notify_none");
      return;
    }
    this._notifyBusy = true;
    this._notifyStatus = "idle";
    this._notifyDetail = "";
    try {
      const automationId = resolveAutomationId("camera_ring", cfg.notify_automation_id);
      await saveNotifyAutomation(
        this.hass,
        buildCameraNotifyAutomation({
          id: automationId,
          alias: `${sources[0].name}: ${this._t("editor_camera_notify_alias")}`,
          description: this._t("editor_camera_notify_description"),
          sources,
          targets,
          texts: {
            ring: this._t("camera_notify_ring"),
            person: this._t("camera_notify_person"),
            package: this._t("camera_notify_package"),
            words: { ring: this._t("camera_kind_ring"), person: this._t("camera_kind_person"), package: this._t("camera_kind_package") },
          },
          cooldownMinutes: cfg.notify_cooldown ?? DEFAULT_NOTIFY_COOLDOWN_MIN,
          snapshot: cfg.notify_snapshot !== false,
          customTitle: cfg.notify_title,
          customMessage: cfg.notify_message,
        }),
      );
      this._emit({ ...cfg, notify_automation_id: automationId, notify_enabled: true });
      await setAutomationEnabled(this.hass, automationId, true);
      this._notifyStatus = "success";
    } catch (e) {
      this._notifyStatus = "error";
      this._notifyDetail = errorReason(e, this._language);
    } finally {
      this._notifyBusy = false;
    }
  }

  private _addCamera = (): void => {
    const used = new Set(this._cameras.map((c) => c.camera));
    const free = Object.keys(this.hass?.states ?? {}).find((id) => id.startsWith("camera.") && !used.has(id));
    if (!free) return;
    this._writeCameras([...this._cameras, { camera: free }]);
  };

  /** Drag and drop through Home Assistant's own sortable list (#105). */
  private _cameraMoved(ev: CustomEvent<{ oldIndex: number; newIndex: number }>): void {
    ev.stopPropagation();
    const { oldIndex, newIndex } = ev.detail;
    if (oldIndex === newIndex) return;
    const cameras = [...this._cameras];
    cameras.splice(newIndex, 0, cameras.splice(oldIndex, 1)[0]);
    this._writeCameras(cameras);
  }

  private _removeCamera(index: number): void {
    const cameras = this._cameras.filter((_, i) => i !== index);
    if (!cameras.length) return;
    this._writeCameras(cameras);
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config };
    for (const [k, v] of Object.entries(ev.detail.value as Record<string, unknown>)) {
      if (v === undefined || v === "" || v === null) delete next[k];
      // Defaults that read as on stay out of the YAML.
      else if ((k === "show_header" || k === "show_still_time") && v === true) delete next[k];
      else if (k === "chip_layout" && v === "scroll") delete next[k];
      else if (k === "default_collapsed" && v === false) delete next[k];
      else if (k === "collapse_memory" && v === "device") delete next[k];
      else next[k] = v;
    }
    this._emit(next as unknown as M3CameraCardConfig);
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
      this._emit(rest as M3CameraCardConfig);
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

  private _panel(header: string, icon: string, body: unknown, expanded = false) {
    return html`
      <m3-panel .header=${header} ?expanded=${expanded}>
        <ha-icon slot="leading-icon" icon=${icon}></ha-icon>
        <div class="panel-content">${body}</div>
      </m3-panel>
    `;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const cameras = this._cameras;
    const form = (data: unknown, schema: SchemaEntry[], onChange: (e: CustomEvent) => void) =>
      html`<m3-form .hass=${this.hass} .data=${data} .schema=${schema} .computeLabel=${this._computeLabel} @value-changed=${onChange}></m3-form>`;
    return html`
      <m3-frame>
        ${this._panel(
          this._t("editor_camera_cameras"),
          "mdi:cctv",
          html`
            ${(() => {
              // Drag by the handle where Home Assistant has its sortable list loaded (#105).
              const sortable = cameras.length > 1 && !!customElements.get("ha-sortable");
              const rows = cameras.map(
              (cam, i) => html`
                <m3-panel .header=${cam.name ?? (this.hass!.states[cam.camera ?? cam.doorbell ?? ""]?.attributes.friendly_name as string | undefined) ?? cam.camera ?? cam.doorbell ?? "?"} ?expanded=${cameras.length === 1}>
                  ${sortable ? html`<ha-icon slot="leading-icon" class="drag-handle" icon="mdi:drag"></ha-icon>` : nothing}
                  <div class="panel-content">
                    ${form(this._cameraData(cam), this._cameraSchema(doorList(cam).length > 0), (e) => this._cameraChanged(i, e))}
                    ${cameras.length > 1
                      ? html`<button type="button" class="del-btn" @click=${() => this._removeCamera(i)}><ha-icon icon="mdi:trash-can-outline"></ha-icon>${this._t("editor_camera_remove")}</button>`
                      : nothing}
                  </div>
                </m3-panel>
              `,
              );
              return sortable
                ? html`<ha-sortable handle-selector=".drag-handle" @item-moved=${(e: CustomEvent<{ oldIndex: number; newIndex: number }>) => this._cameraMoved(e)}>
                    <div class="camera-rows">${rows}</div>
                  </ha-sortable>`
                : rows;
            })()}
            <button type="button" class="add-btn" @click=${this._addCamera}><ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_camera_add")}</button>
            <p class="hint">${this._t("editor_camera_actions_hint")}</p>
          `,
          true,
        )}
        ${this._panel(
          this._t("editor_camera_ring"),
          "mdi:doorbell-video",
          form(
            {
              ring_overlay: c.ring_overlay ?? "card",
              ring_timeout: c.ring_timeout ?? DEFAULT_CAMERA_RING_TIMEOUT_S,
              auto_live_on_motion: c.auto_live_on_motion === true,
              live_idle_timeout: c.live_idle_timeout ?? DEFAULT_CAMERA_LIVE_IDLE_S,
              live_audio: c.live_audio ?? "off",
              snapshot_refresh: c.snapshot_refresh ?? DEFAULT_CAMERA_SNAPSHOT_REFRESH_S,
              power_entity: c.power_entity,
              show_header: c.show_header !== false,
              show_still_time: c.show_still_time !== false,
              chip_layout: c.chip_layout ?? "scroll",
              accent_color: c.accent_color,
              live_button_color: c.live_button_color,
              collapsible: c.collapsible ?? false,
              scroll_on_expand: c.scroll_on_expand ?? false,
              name: c.name,
              default_camera: c.default_camera,
              default_collapsed: c.default_collapsed ?? false,
              collapse_memory: c.collapse_memory ?? "device",
              collapse_state_entity: c.collapse_state_entity,
            },
            [
              { name: "power_entity", selector: { entity: { domain: ["switch", "input_boolean", "binary_sensor", "light"] } } },
              { name: "show_header", selector: { boolean: {} } },
              { name: "show_still_time", selector: { boolean: {} } },
              ...(this._cameras.length > 1
                ? [
                    { name: "default_camera", selector: { entity: { include_entities: this._cameras.map((x) => x.camera).filter(Boolean) } } },
                    {
                      name: "chip_layout",
                      selector: {
                        select: {
                          mode: "dropdown",
                          options: [
                            { value: "scroll", label: this._t("editor_camera_chips_scroll") },
                            { value: "wrap", label: this._t("editor_camera_chips_wrap") },
                            { value: "icons", label: this._t("editor_camera_chips_icons") },
                          ],
                        },
                      },
                    },
                  ]
                : []),
              { name: "accent_color", selector: { ui_color: {} } },
              { name: "live_button_color", selector: { ui_color: {} } },
              { name: "collapsible", selector: { boolean: {} } },
              ...(c.collapsible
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
                    { name: "scroll_on_expand", selector: { boolean: {} } },
                  ]
                : []),
              ...(c.collapsible ? [{ name: "name", selector: { text: {} } }] : []),
              {
                name: "ring_overlay",
                selector: {
                  select: {
                    mode: "dropdown",
                    options: [
                      { value: "card", label: this._t("editor_camera_ring_card") },
                      { value: "fullscreen", label: this._t("editor_camera_ring_fullscreen") },
                    ],
                  },
                },
              },
              { name: "ring_timeout", selector: { number: { min: 10, max: 600, mode: "box", unit_of_measurement: this._t("editor_unit_second") } } },
              { name: "auto_live_on_motion", selector: { boolean: {} } },
              { name: "live_idle_timeout", selector: { number: { min: 0, max: 900, mode: "box", unit_of_measurement: this._t("editor_unit_second") } } },
              {
                name: "live_audio",
                selector: {
                  select: {
                    mode: "dropdown",
                    options: [
                      { value: "off", label: this._t("editor_camera_live_audio_off") },
                      { value: "button", label: this._t("editor_camera_live_audio_button") },
                      { value: "on", label: this._t("editor_camera_live_audio_on") },
                    ],
                  },
                },
              },
              { name: "snapshot_refresh", selector: { number: { min: 0, max: 600, mode: "box", unit_of_measurement: this._t("editor_unit_second") } } },
            ],
            (e) => this._valueChanged(e),
          ),
        )}
        ${this._panel(
          this._t("editor_camera_events"),
          "mdi:timeline-clock-outline",
          form(
            {
              show_events: c.show_events !== false,
              events_hours: c.events_hours ?? DEFAULT_CAMERA_EVENTS_HOURS,
              max_events: c.max_events ?? DEFAULT_CAMERA_MAX_EVENTS,
              events_all_action: c.events_all_action,
            },
            [
              { name: "show_events", selector: { boolean: {} } },
              { name: "events_hours", selector: { number: { min: 1, max: 168, mode: "box", unit_of_measurement: this._t("editor_unit_hour") } } },
              { name: "max_events", selector: { number: { min: 1, max: 50, mode: "box" } } },
              { name: "events_all_action", selector: { ui_action: {} } },
            ],
            (e) => this._valueChanged(e),
          ),
        )}
        ${this._panel(
          this._t("editor_camera_notify"),
          "mdi:bell-outline",
          html`
            ${renderNotifyControls({
              hass: this.hass,
              language: this._language,
              enabled: c.notify_enabled ?? false,
              automationId: c.notify_automation_id,
              busy: this._notifyBusy,
              status: this._notifyStatus,
              detail: this._notifyDetail,
              onToggle: (enabled) => void this._toggleNotify(enabled),
              onSetup: () => void this._setupNotify(),
            })}
            ${form(
              {
                notify_service: c.notify_service ?? [],
                notify_detections: c.notify_detections === true,
                notify_cooldown: c.notify_cooldown ?? DEFAULT_NOTIFY_COOLDOWN_MIN,
                notify_snapshot: c.notify_snapshot !== false,
                notify_title: c.notify_title ?? "",
                notify_message: c.notify_message ?? "",
              },
              [
                notifyServiceSchema(this.hass),
                { name: "notify_detections", selector: { boolean: {} } },
                ...(c.notify_detections
                  ? [{ name: "notify_cooldown", selector: { number: { min: 0, max: 120, mode: "box", unit_of_measurement: this._t("editor_unit_minute") } } }]
                  : []),
                { name: "notify_snapshot", selector: { boolean: {} } },
                notifyTitleSchema(),
                notifyMessageSchema(),
              ],
              (e) => this._valueChanged(e),
            )}
            <p class="hint">${this._t("editor_camera_notify_hint")}</p>
            <p class="hint">${notifyTokenHint(this._language, ["kamera", "ereignis"])}</p>
          `,
        )}
        ${renderAnimationPanel({ hass: this.hass, language: this._language, config: this._config, onValueChanged: this._valueChanged.bind(this) })}
        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_CAMERA_RADIUS,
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

  static styles = [
    editorStyles,
    notifyStyles,
    css`
      .drag-handle {
        cursor: grab;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-camera-card-editor": M3CameraCardEditor;
  }
}
