import { LitElement, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3AirQualityCardConfig } from "./types";
import { AIR_HOURS, AIR_MAX_ROOMS, AIR_NOTIFY_MINUTES, DEFAULT_AIR_RADIUS } from "./const";
import { localize, type TranslationKey } from "./localize";
import {
  AIR_KINDS,
  AIR_LIMITS,
  CO_ALARM,
  CO_WARN,
  airKindOf,
  airPlaces,
  type AirKind,
  type AirPlace,
  type AirRoomConfig,
  type AirSensorConfig,
} from "./shared/air-quality";
import { CRITICAL_DATA, airNotifyParts, coNotifyParts } from "./shared/air-quality-notify";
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
import { formatNumber } from "./shared/formatting";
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

/** What the form shows while the key is not set; choosing it takes the key out again. */
const DEFAULTS: Record<string, unknown> = {
  layout: "rooms",
  hours: AIR_HOURS,
  max_rooms: AIR_MAX_ROOMS,
  read_only: false,
  auto_discover: true,
  show_outdoor: true,
  cold_below: 0,
  hot_above: 30,
  stale_hours: 3,
  co_warn: CO_WARN,
  co_alarm: CO_ALARM,
  notify_minutes: AIR_NOTIFY_MINUTES,
};
const OUTDOOR = ["temperature", "pm25", "pm10", "ozone", "nitrogen_dioxide", "pollen"] as const;
const UNITS: Partial<Record<AirKind, string>> = {
  carbon_dioxide: "ppm",
  volatile_organic_compounds_parts: "ppb",
  radon: "Bq/m³",
  voc_index: "",
  aqi: "",
};
const PLAIN_NAMES: Partial<Record<AirKind, string>> = {
  carbon_dioxide: "CO₂",
  pm1: "PM1",
  pm4: "PM4",
  pm10: "PM10",
  volatile_organic_compounds: "VOC",
  volatile_organic_compounds_parts: "VOC (ppb)",
  nitrogen_dioxide: "NO₂",
  aqi: "AQI",
  carbon_monoxide: "CO",
};

type Which = "air" | "co";
interface NotifyState {
  busy: boolean;
  status: "idle" | "success" | "error";
  detail: string;
}
const RESTING: NotifyState = { busy: false, status: "idle", detail: "" };

@customElement("m3-air-quality-card-editor")
export class M3AirQualityCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3AirQualityCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };
  @state() private _notify: Record<Which, NotifyState> = { air: RESTING, co: RESTING };

  public setConfig(config: M3AirQualityCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_AIR_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }
  private _emit(config: M3AirQualityCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }
  private _kind(kind: AirKind): string {
    return PLAIN_NAMES[kind] ?? this._t(`air_k_${kind}` as TranslationKey);
  }

  // ---- rooms ----------------------------------------------------------------------

  private get _places(): AirPlace[] {
    return airPlaces(this.hass!, this._config!);
  }
  private get _rooms(): AirRoomConfig[] {
    return Array.isArray(this._config?.rooms) ? this._config!.rooms! : [];
  }
  private _setRooms(rooms: AirRoomConfig[]): void {
    const { rooms: _was, ...rest } = this._config!;
    this._emit((rooms.length ? { ...rest, rooms } : rest) as M3AirQualityCardConfig);
  }

  private _roomChanged(i: number, ev: CustomEvent): void {
    ev.stopPropagation();
    const was = this._rooms[i];
    const next = { ...was, ...(ev.detail.value as Record<string, unknown>) } as Record<string, unknown>;
    // The picker knows entities only; a kind that was chosen stays with its sensor.
    const kinds = new Map((was.sensors ?? []).filter((s): s is AirSensorConfig => typeof s !== "string").map((s) => [s.entity, s]));
    if (Array.isArray(next.sensors)) next.sensors = (next.sensors as (string | AirSensorConfig)[]).map((s) => (typeof s === "string" ? (kinds.get(s) ?? s) : s));
    for (const [key, value] of Object.entries(next)) if (value === undefined || value === "" || value === null || (Array.isArray(value) && !value.length)) delete next[key];
    this._setRooms(this._rooms.map((r, k) => (k === i ? (next as AirRoomConfig) : r)));
  }

  private _kindChanged(i: number, entity: string, ev: CustomEvent): void {
    ev.stopPropagation();
    const kind = ev.detail.value.kind as AirKind | undefined;
    const sensors = (this._rooms[i].sensors ?? []).map((s) => ((typeof s === "string" ? s : s.entity) === entity ? (kind ? { entity, kind } : entity) : s));
    this._setRooms(this._rooms.map((r, k) => (k === i ? { ...r, sensors } : r)));
  }

  private _renderRoom(room: AirRoomConfig, i: number): TemplateResult {
    const place = this._places[i];
    const ids = (room.sensors ?? []).map((s) => (typeof s === "string" ? s : s.entity));
    const unclear = (room.sensors ?? []).map((s) => (typeof s === "string" ? { entity: s, kind: undefined } : s)).filter((s) => s.kind || !airKindOf(this.hass!.states[s.entity]));
    const areaName = room.area ? ((this.hass!.areas as Record<string, { name?: string }> | undefined)?.[room.area]?.name ?? room.area) : "";
    const found = !ids.length && place?.key === room.area ? place.sensors.map((s) => this._kind(s.kind)).join(", ") : "";
    return html`<div class="entry-block">
      <div class="entry-head">
        <span class="entry-title">${room.name || areaName || this._t("editor_air_room_new")}</span>
        <button type="button" class="icon-btn" aria-label=${this._t("editor_sb_remove")} title=${this._t("editor_sb_remove")} @click=${() => this._setRooms(this._rooms.filter((_, k) => k !== i))}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
      ${found ? html`<div class="hint">${this._t("editor_air_room_found", { list: found })}</div>` : nothing}
      <m3-form
        .hass=${this.hass}
        .data=${{ area: room.area ?? "", name: room.name ?? "", sensors: ids, window: Array.isArray(room.window) ? room.window : room.window ? [room.window] : [], purifier: room.purifier ?? "" }}
        .schema=${[
          { name: "area", selector: { area: {} } },
          { name: "name", selector: { text: {} } },
          { name: "window", selector: { entity: { domain: "binary_sensor", device_class: ["window", "door", "opening"], multiple: true } } },
          { name: "purifier", selector: { entity: { domain: ["fan", "switch", "input_boolean"] } } },
          { name: "sensors", selector: { entity: { domain: "sensor", multiple: true } } },
        ]}
        .computeLabel=${this._roomLabel}
        @value-changed=${(ev: CustomEvent) => this._roomChanged(i, ev)}
      ></m3-form>
      ${unclear.map(
        (s) => html`<m3-form
          .hass=${this.hass}
          .data=${{ kind: s.kind ?? "" }}
          .schema=${[{ name: "kind", selector: { select: { mode: "dropdown", options: AIR_KINDS.map((k) => ({ value: k, label: this._kind(k) })) } } }]}
          .computeLabel=${() => this._t("editor_air_kind", { name: this.hass!.states[s.entity]?.attributes?.friendly_name ?? s.entity })}
          @value-changed=${(ev: CustomEvent) => this._kindChanged(i, s.entity, ev)}
        ></m3-form>`,
      )}
    </div>`;
  }

  private _roomLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      area: "editor_air_area",
      name: "editor_humidifier_name",
      window: "editor_air_window",
      purifier: "air_purifier",
      sensors: "editor_air_sensors",
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _renderRooms(): TemplateResult {
    const cfg = this._config!;
    const known = new Set(this._rooms.map((r) => r.area));
    const free = cfg.auto_discover === false ? airPlaces(this.hass!, { ...cfg, auto_discover: true }) : this._places;
    return html`
      <div class="hint">${this._t("editor_air_rooms_hint")}</div>
      ${this._rooms.map((r, i) => this._renderRoom(r, i))}
      ${free
        .filter((p) => p.area && !known.has(p.area))
        .map(
          (p) => html`<button type="button" class="add-btn" @click=${() => this._setRooms([...this._rooms, { area: p.area }])}>
            <ha-icon icon="mdi:tune-variant"></ha-icon>${this._t("editor_air_room_adjust", { name: p.name })}
          </button>`,
        )}
      <button type="button" class="add-btn" @click=${() => this._setRooms([...this._rooms, {}])}><ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_air_room_add")}</button>
      ${this._form({ auto_discover: cfg.auto_discover ?? true, exclude_area: cfg.exclude_area ?? [], exclude_entities: cfg.exclude_entities ?? [], values: cfg.values ?? [] }, [
        { name: "auto_discover", selector: { boolean: {} } },
        { name: "exclude_area", selector: { area: { multiple: true } } },
        { name: "exclude_entities", selector: { entity: { domain: ["sensor", "binary_sensor"], multiple: true } } },
        { name: "values", selector: { select: { multiple: true, mode: "dropdown", options: AIR_KINDS.map((k) => ({ value: k, label: this._kind(k) })) } } },
      ])}
    `;
  }

  // ---- limits ----------------------------------------------------------------------

  private _limitChanged(kind: AirKind, ev: CustomEvent): void {
    ev.stopPropagation();
    const base = AIR_LIMITS[kind];
    const mine: Record<string, number> = {};
    for (const key of ["good", "bad"] as const) {
      const v = ev.detail.value[key];
      if (v !== undefined && v !== null && v !== "" && Number(v) !== base?.[key]) mine[key] = Number(v);
    }
    const { thresholds: was, ...rest } = this._config!;
    const { [kind]: _old, ...others } = was ?? {};
    const thresholds = Object.keys(mine).length ? { ...others, [kind]: mine } : others;
    this._emit((Object.keys(thresholds).length ? { ...rest, thresholds } : rest) as M3AirQualityCardConfig);
  }

  private _renderLimits(): TemplateResult {
    const cfg = this._config!;
    const found = new Set(this._places.flatMap((p) => p.sensors.map((s) => s.kind)));
    const kinds = AIR_KINDS.filter((k) => k !== "carbon_monoxide" && k !== "humidity" && (found.has(k) || cfg.thresholds?.[k]));
    return html`
      <div class="hint">${this._t("editor_air_limits_hint")}</div>
      ${kinds.map((kind) => {
        const [base, mine] = [AIR_LIMITS[kind], cfg.thresholds?.[kind]];
        const unit = UNITS[kind] ?? "µg/m³";
        const number = { number: { min: 0, step: "any", mode: "box", ...(unit ? { unit_of_measurement: unit } : {}) } };
        const bad = mine?.bad ?? base?.bad;
        return html`<m3-form
          .hass=${this.hass}
          .data=${{ good: mine?.good ?? base?.good, bad: bad === Infinity ? undefined : bad }}
          .schema=${[
            { name: "good", selector: number },
            { name: "bad", selector: number },
          ]}
          .computeLabel=${(s: SchemaEntry) => this._t(s.name === "good" ? "editor_air_good" : "editor_air_bad", { kind: this._kind(kind) })}
          @value-changed=${(ev: CustomEvent) => this._limitChanged(kind, ev)}
        ></m3-form>`;
      })}
      <div class="hint">${this._t("editor_air_co_hint")}</div>
      ${this._form({ co_warn: cfg.co_warn ?? CO_WARN, co_alarm: cfg.co_alarm ?? CO_ALARM, cold_below: cfg.cold_below ?? 0, hot_above: cfg.hot_above ?? 30, stale_hours: cfg.stale_hours ?? 3 }, [
        { name: "co_warn", selector: { number: { min: 1, max: CO_WARN, mode: "box", unit_of_measurement: "ppm" } } },
        { name: "co_alarm", selector: { number: { min: 1, max: CO_ALARM, mode: "box", unit_of_measurement: "ppm" } } },
        { name: "cold_below", selector: { number: { min: -30, max: 15, mode: "box", unit_of_measurement: "°C" } } },
        { name: "hot_above", selector: { number: { min: 20, max: 45, mode: "box", unit_of_measurement: "°C" } } },
        { name: "stale_hours", selector: { number: { min: 0, max: 72, mode: "box", unit_of_measurement: "h" } } },
      ])}
    `;
  }

  private _outdoorChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    const outdoor = Object.fromEntries(OUTDOOR.map((k) => [k, ev.detail.value[k]]).filter(([, v]) => v));
    const { outdoor: _was, ...rest } = this._config!;
    this._emit((Object.keys(outdoor).length ? { ...rest, outdoor } : rest) as M3AirQualityCardConfig);
  }

  private _outdoorLabel = (schema: SchemaEntry): string =>
    schema.name === "temperature" ? this._t("editor_air_outdoor_temperature") : schema.name === "pollen" ? this._t("editor_air_pollen") : this._kind(schema.name as AirKind);

  // ---- messages on the phone ------------------------------------------------------------

  private _said(which: Which, patch: Partial<NotifyState>): void {
    this._notify = { ...this._notify, [which]: { ...this._notify[which], ...patch } };
  }

  private async _toggleNotify(which: Which, on: boolean): Promise<void> {
    if (!this._config || !this.hass) return;
    this._emit({ ...this._config, [which === "air" ? "notify_enabled" : "notify_co_enabled"]: on });
    if (on) return this._setupNotify(which);
    const id = which === "air" ? this._config.notify_automation_id : this._config.notify_co_automation_id;
    if (id) await setAutomationEnabled(this.hass, id, false).catch(() => undefined);
  }

  private async _setupNotify(which: Which): Promise<void> {
    const cfg = this._config;
    if (!this.hass || !cfg) return;
    const targets = cfg.notify_service ?? [];
    const places = this._places;
    const minutes = Math.max(1, Math.round(cfg.notify_minutes ?? AIR_NOTIFY_MINUTES));
    const air = which === "air"
      ? airNotifyParts(this.hass, places, cfg, {
          minutes,
          from: cfg.notify_quiet_from,
          to: cfg.notify_quiet_to,
          texts: { message: this._t("editor_air_notify_message"), kind: (k) => (k === "pm25" || k === "pm10" ? this._t("air_dust") : this._kind(k)), number: (n) => formatNumber(this._language, n, { maximumFractionDigits: 1 }) },
        })
      : undefined;
    const co = which === "co" ? coNotifyParts(this.hass, places, cfg) : undefined;
    const parts = air ?? co;
    if (!targets.length || !parts) {
      this._said(which, { status: "error", detail: this._t(targets.length ? (which === "air" ? "editor_air_notify_none" : "editor_air_co_none") : "editor_notify_missing") });
      return;
    }
    this._said(which, { busy: true, status: "idle" });
    try {
      const title = cfg.name || this._t("air_title");
      const key = which === "air" ? "notify_automation_id" : "notify_co_automation_id";
      const id = resolveAutomationId(which === "air" ? "air" : "air_co", cfg[key]);
      const actions = air
        ? notifyActions(targets, title, air.message, { title: cfg.notify_title })
        : notifyActions(targets, this._t("air_co_danger"), `${co!.rooms}. ${this._t("editor_air_co_message")}`).map((a) => ({ ...a, data: { ...(a.data as object), data: CRITICAL_DATA } }));
      await saveNotifyAutomation(this.hass, {
        id,
        alias: `${title}: ${this._t(which === "air" ? "editor_air_notify_alias" : "air_k_carbon_monoxide")}`,
        description: this._t("editor_air_description"),
        mode: "queued",
        max_exceeded: "silent",
        variables: parts.variables as Record<string, string>,
        triggers: parts.triggers,
        conditions: parts.conditions,
        actions,
      });
      if (cfg[key] !== id) this._emit({ ...this._config!, [key]: id });
      await setAutomationEnabled(this.hass, id, true);
      this._said(which, { status: "success" });
    } catch (e) {
      this._said(which, { status: "error", detail: errorReason(e, this._language) });
    } finally {
      this._said(which, { busy: false });
    }
  }

  private _controls(which: Which): TemplateResult | typeof nothing {
    const cfg = this._config!;
    const s = this._notify[which];
    return renderNotifyControls({
      hass: this.hass,
      language: this._language,
      enabled: (which === "air" ? cfg.notify_enabled : cfg.notify_co_enabled) === true,
      automationId: which === "air" ? cfg.notify_automation_id : cfg.notify_co_automation_id,
      busy: s.busy,
      status: s.status,
      detail: s.detail,
      onToggle: (on) => void this._toggleNotify(which, on),
      onSetup: () => void this._setupNotify(which),
    });
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...(ev.detail.value as Record<string, unknown>) };
    dropCompactSizeDefaults(next);
    if (typeof next.hours === "string") next.hours = Number(next.hours);
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const [key, value] of Object.entries(next)) if (value === "" || value === undefined || value === null || (Array.isArray(value) && !value.length)) delete next[key];
    this._emit(next as unknown as M3AirQualityCardConfig);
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
      this._emit(rest as M3AirQualityCardConfig);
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
      this._emit(rest as M3AirQualityCardConfig);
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

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      animation: "editor_progress_animation",
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      layout: "editor_schedule_layout",
      hours: "editor_air_hours",
      max_rooms: "editor_air_max_rooms",
      read_only: "editor_schedule_read_only",
      auto_discover: "editor_air_auto",
      exclude_area: "editor_air_exclude_area",
      exclude_entities: "editor_air_exclude_entities",
      values: "editor_air_values",
      show_outdoor: "editor_air_show_outdoor",
      co_warn: "editor_air_co_warn",
      co_alarm: "editor_air_co_alarm",
      cold_below: "editor_air_cold",
      hot_above: "editor_air_hot",
      stale_hours: "editor_air_stale",
      notify_service: "editor_notify_service",
      notify_title: "editor_notify_title",
      notify_minutes: "editor_air_notify_minutes",
      notify_quiet_from: "editor_air_quiet_from",
      notify_quiet_to: "editor_air_quiet_to",
      ...COMPACT_SIZE_LABELS,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _form(data: Record<string, unknown>, schema: SchemaEntry[]): TemplateResult {
    return html`<m3-form .hass=${this.hass} .data=${data} .schema=${schema} .computeLabel=${this._computeLabel} @value-changed=${this._valueChanged}></m3-form>`;
  }

  // ---- render ---------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    const outdoor = cfg.outdoor ?? {};

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("air_title")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:weather-windy"></ha-icon>
          <div class="panel-content">
            ${this._form(
              { name: cfg.name ?? "", icon: cfg.icon ?? "", layout: cfg.layout ?? "rooms", hours: String(cfg.hours ?? AIR_HOURS), max_rooms: cfg.max_rooms ?? AIR_MAX_ROOMS, read_only: cfg.read_only ?? false },
              [
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
                this._choice("layout", [
                  ["rooms", this._t("editor_air_layout_rooms")],
                  ["list", this._t("editor_air_layout_list")],
                  ["day", this._t("editor_air_layout_day")],
                ]),
                this._choice("hours", ["6", "12", "24"].map((h) => [h, `${h} h`])),
                ...((cfg.layout ?? "rooms") === "rooms" ? [{ name: "max_rooms", selector: { number: { min: 2, max: 20, mode: "box" } } }] : []),
                { name: "read_only", selector: { boolean: {} } },
              ],
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_air_rooms")}>
          <ha-icon slot="leading-icon" icon="mdi:floor-plan"></ha-icon>
          <div class="panel-content">${this._renderRooms()}</div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_air_outdoor")}>
          <ha-icon slot="leading-icon" icon="mdi:tree-outline"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_air_outdoor_hint")}</div>
            <m3-form
              .hass=${this.hass}
              .data=${Object.fromEntries(OUTDOOR.map((k) => [k, outdoor[k] ?? ""]))}
              .schema=${OUTDOOR.map((name) => ({
                name,
                selector: {
                  entity: name === "temperature" ? { filter: [{ domain: "sensor", device_class: "temperature" }, { domain: "weather" }] } : { domain: "sensor", ...(name === "pollen" ? {} : { device_class: name }) },
                },
              }))}
              .computeLabel=${this._outdoorLabel}
              @value-changed=${this._outdoorChanged}
            ></m3-form>
            ${cfg.outdoor ? this._form({ show_outdoor: cfg.show_outdoor ?? true }, [{ name: "show_outdoor", selector: { boolean: {} } }]) : nothing}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_air_limits")}>
          <ha-icon slot="leading-icon" icon="mdi:gauge"></ha-icon>
          <div class="panel-content">${this._renderLimits()}</div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_notify")}>
          <ha-icon slot="leading-icon" icon="mdi:bell-outline"></ha-icon>
          <div class="panel-content">
            ${this._form({ notify_service: cfg.notify_service ?? [], notify_title: cfg.notify_title ?? "" }, [notifyServiceSchema(this.hass), notifyTitleSchema()])}
            <div class="hint">${this._t("editor_air_notify_hint")}</div>
            ${this._form({ notify_minutes: cfg.notify_minutes ?? AIR_NOTIFY_MINUTES, notify_quiet_from: cfg.notify_quiet_from ?? "", notify_quiet_to: cfg.notify_quiet_to ?? "" }, [
              { name: "notify_minutes", selector: { number: { min: 1, max: 120, mode: "box", unit_of_measurement: "min" } } },
              { name: "notify_quiet_from", selector: { time: {} } },
              { name: "notify_quiet_to", selector: { time: {} } },
            ])}
            ${this._controls("air")}
            <div class="hint">${this._t("editor_air_co_notify_hint")}</div>
            ${this._controls("co")}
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
          defaultRadius: DEFAULT_AIR_RADIUS,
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
    "m3-air-quality-card-editor": M3AirQualityCardEditor;
  }
}
