import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3MowerCardConfig } from "./types";
import { DEFAULT_MOWER_RADIUS } from "./const";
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
import { automationById, sameBody } from "./shared/irrigation-automation";
import { DEFAULT_BLADE_HOURS, DEFAULT_START_HOURS, MOWER_DOMAINS, discoverMower, platformOf, type MowerPart, type MowerZone } from "./shared/mower";
import { mowerAutomationId, mowerHoldAutomation } from "./shared/mower-automation";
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
  layout: "lawn",
  read_only: false,
  show_height: false,
  start_hours: DEFAULT_START_HOURS,
  blade_hours: DEFAULT_BLADE_HOURS,
};

type Body = Record<string, unknown>;
type Found = Partial<Record<MowerPart, string>>;

@customElement("m3-mower-card-editor")
export class M3MowerCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3MowerCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };
  /** The automation as Home Assistant has it; null: none, undefined: not asked yet. */
  @state() private _stored?: Body | null;
  @state() private _busy = false;
  @state() private _result?: { ok: boolean; text: string };
  @state() private _notifyBusy = false;
  @state() private _notifyStatus: "idle" | "success" | "error" = "idle";
  @state() private _notifyDetail = "";
  private _asked = "";

  public setConfig(config: M3MowerCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_MOWER_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }
  private _emit(config: M3MowerCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    const id = this._config?.entity;
    if (!this.hass || !id || this._asked === id) return;
    this._asked = id;
    this._stored = undefined;
    void this._read();
  }

  private get _found(): Found {
    return discoverMower(this.hass, this._config?.entity);
  }

  private _nameOf(id: string | undefined): string {
    return this.hass?.states[id ?? ""]?.attributes?.friendly_name || id || "";
  }

  // ---- "do not mow", and the winter break ------------------------------------------

  private _wanted(config = this._config): Body | undefined {
    if (!config) return undefined;
    return mowerHoldAutomation(
      this.hass,
      { mower: config.entity, plan: config.schedule_switch || this._found.schedule_switch, until: config.pause_entity, winter: config.winter_entity },
      { alias: this._t("editor_mower_alias", { name: this._nameOf(config.entity) }), description: this._t("editor_mower_description") },
    );
  }

  private async _read(): Promise<Body | null> {
    let body: Body | null = null;
    try {
      const found = await this.hass!.callApi<Body>("GET", `config/automation/config/${mowerAutomationId(this._config!.entity!)}`);
      if (found?.triggers) body = found;
    } catch {
      // None yet.
    }
    this._stored = body;
    return body;
  }

  /** A helper, and the entity id Home Assistant gave it. */
  private async _helper(domain: "input_datetime" | "input_boolean", name: string, data: Body): Promise<string> {
    const item = await this.hass!.callWS<{ id: string }>({ type: `${domain}/create`, name, ...data });
    for (let i = 0; i < 20; i++) {
      const all = await this.hass!.callWS<{ entity_id: string; unique_id: string; platform: string }[]>({ type: "config/entity_registry/list" });
      const hit = all.find((e) => e.platform === domain && e.unique_id === item.id);
      if (hit) return hit.entity_id;
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error(item.id);
  }

  private async _setup(): Promise<void> {
    if (!this.hass || !this._config?.entity || this._busy) return;
    this._busy = true;
    this._result = undefined;
    try {
      const old = await this._read();
      const known = (old?.variables ?? {}) as { until?: string; winter?: string };
      const name = this._nameOf(this._config.entity);
      let { pause_entity, winter_entity } = this._config;
      // Another card's helpers rather than a second pair.
      if (!pause_entity && this.hass.states[known.until ?? ""]) pause_entity = known.until;
      if (!winter_entity && this.hass.states[known.winter ?? ""]) winter_entity = known.winter;
      if (!pause_entity) {
        pause_entity = await this._helper("input_datetime", `${name}: ${this._t("editor_mower_pause_name")}`, { has_date: true, has_time: true, icon: "mdi:sleep" });
        // A new one says "today, midnight", which would mean that the plan is owed.
        await this.hass.callService("input_datetime", "set_datetime", { datetime: "1970-01-01 00:00:00" }, { entity_id: pause_entity });
      }
      winter_entity ??= await this._helper("input_boolean", `${name}: ${this._t("mower_winter")}`, { icon: "mdi:snowflake" });
      this._emit({ ...this._config, pause_entity, winter_entity });
      const body = this._wanted();
      if (!body) throw new Error(this._t("editor_mower_no_switch"));
      if (!sameBody(old, body)) {
        // What it is called stays the user's.
        await this.hass.callApi("POST", `config/automation/config/${mowerAutomationId(this._config.entity!)}`, { ...body, ...(old?.alias ? { alias: old.alias } : {}), ...(old?.description ? { description: old.description } : {}) });
        this._stored = body;
      }
      let loaded = false;
      for (let i = 0; i < 24 && !loaded; i++) {
        loaded = !!automationById(this.hass.states, mowerAutomationId(this._config.entity!));
        if (!loaded) await new Promise((done) => setTimeout(done, 250));
      }
      this._result = { ok: loaded, text: this._t(loaded ? "editor_irrigation_ready" : "editor_irrigation_unloaded") };
    } catch (e) {
      this._result = { ok: false, text: `${this._t("editor_irrigation_failed")}: ${errorReason(e, this._language)}` };
    } finally {
      this._busy = false;
    }
  }

  private _renderHold(): TemplateResult {
    const c = this._config!;
    const own = platformOf(this.hass, c.entity) === "husqvarna_automower";
    const plan = c.schedule_switch || this._found.schedule_switch;
    const body = this._wanted();
    const id = mowerAutomationId(c.entity ?? "");
    const missing = !body || this._stored === null || !this.hass?.states[c.pause_entity ?? ""];
    const changed = !!body && !!this._stored && !sameBody(this._stored, body);
    const off = !missing && automationById(this.hass?.states, id)?.state === "off";
    const good = !missing && !changed && !off;
    return html`
      <div class="hint">${this._t(own ? "editor_mower_hold_own" : plan ? "editor_mower_hold_hint" : "editor_mower_no_switch")}</div>
      ${plan && c.entity && this._stored !== undefined
        ? html`${missing && own
              ? nothing
              : html`<div class="notify-state ${good ? "active" : "inactive"}">
                  <ha-icon icon=${good ? "mdi:shield-check-outline" : "mdi:shield-alert-outline"}></ha-icon>
                  <span>${this._t(missing ? "editor_mower_missing" : changed ? "editor_mower_changed" : off ? "editor_mower_off" : "editor_mower_good")}</span>
                </div>`}
            ${missing || changed
              ? html`${missing ? html`<div class="hint">${this._t("editor_mower_makes")}</div>` : nothing}
                  <button type="button" class="notify-btn" ?disabled=${this._busy} @click=${() => this._setup()}>
                    <ha-icon icon=${missing ? "mdi:sleep" : "mdi:check"}></ha-icon>${this._t(missing ? "editor_mower_setup" : "editor_schedule_auto_update")}
                  </button>`
              : nothing}
            ${off ? html`<button type="button" class="notify-btn" @click=${() => void setAutomationEnabled(this.hass!, id, true)}><ha-icon icon="mdi:play"></ha-icon>${this._t("editor_mower_enable")}</button>` : nothing}`
        : nothing}
      ${this._result ? html`<div class="notify-status ${this._result.ok ? "success" : "error"}" role="status">${this._result.text}</div>` : nothing}
      ${this._form({ ...this._found, ...c }, [
        { name: "schedule_switch", selector: { entity: { domain: ["switch", "input_boolean"] } } },
        { name: "pause_entity", selector: { entity: { domain: "input_datetime" } } },
        { name: "winter_entity", selector: { entity: { domain: "input_boolean" } } },
      ])}
    `;
  }

  // ---- zones --------------------------------------------------------------------

  private get _zones(): MowerZone[] {
    return Array.isArray(this._config?.zones) ? this._config!.zones! : [];
  }

  private _setZones(zones: MowerZone[]): void {
    if (!this._config) return;
    const { zones: _was, ...rest } = this._config;
    this._emit((zones.length ? { ...rest, zones } : rest) as M3MowerCardConfig);
  }

  private _zoneChanged(i: number, ev: CustomEvent): void {
    ev.stopPropagation();
    const next = { ...this._zones[i], ...(ev.detail.value as Record<string, unknown>) } as Record<string, unknown>;
    for (const [key, value] of Object.entries(next)) if (value === undefined || value === "" || value === null) delete next[key];
    this._setZones(this._zones.map((z, k) => (k === i ? (next as MowerZone) : z)));
  }

  private _shift(i: number, by: number): void {
    const zones = [...this._zones];
    const [zone] = zones.splice(i, 1);
    zones.splice(i + by, 0, zone);
    this._setZones(zones);
  }

  private _renderZone(zone: MowerZone, i: number, platform: string | undefined): TemplateResult {
    const n = this._zones.length;
    const button = (icon: string, label: string, disabled: boolean, run: () => void): TemplateResult =>
      html`<button type="button" class="icon-btn" aria-label=${label} title=${label} ?disabled=${disabled} @click=${run}><ha-icon icon=${icon}></ha-icon></button>`;
    return html`<div class="entry-block">
      <div class="entry-head">
        <span class="entry-title">${zone.name || this._t("editor_irrigation_zone_new")}</span>
        ${button("mdi:arrow-up", this._t("editor_multigraph_move_up"), i === 0, () => this._shift(i, -1))}
        ${button("mdi:arrow-down", this._t("editor_multigraph_move_down"), i === n - 1, () => this._shift(i, 1))}
        ${button("mdi:close", this._t("editor_sb_remove"), false, () => this._setZones(this._zones.filter((_, k) => k !== i)))}
      </div>
      <m3-form
        .hass=${this.hass}
        .data=${{ ...zone, name: zone.name ?? "", icon: zone.icon ?? "" }}
        .schema=${[
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
          { name: "size", selector: { number: { min: 1, step: "any", mode: "box" } } },
          { name: "progress_entity", selector: { entity: { domain: "sensor" } } },
          ...(platform === "mammotion"
            ? [{ name: "area_entity", selector: { entity: { domain: "switch", integration: "mammotion" } } }]
            : platform === "husqvarna_automower"
              ? [{ name: "work_area_id", selector: { number: { min: 0, mode: "box" } } }]
              : [{ name: "start", selector: { ui_action: { actions: ["perform-action"], default_action: "perform-action" } } }]),
        ]}
        .computeLabel=${this._zoneLabel}
        @value-changed=${(ev: CustomEvent) => this._zoneChanged(i, ev)}
      ></m3-form>
    </div>`;
  }

  private _zoneLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      size: "editor_mower_zone_size",
      progress_entity: "editor_mower_progress",
      area_entity: "editor_mower_zone_area",
      work_area_id: "editor_mower_zone_id",
      start: "editor_mower_zone_start",
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  // ---- a message on the phone -----------------------------------------------------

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
    const mower = cfg.entity ?? "";
    if (!targets.length || !/^(lawn_mower|vacuum)\.[a-z0-9_]+$/.test(mower)) {
      this._notifyStatus = "error";
      this._notifyDetail = this._t(targets.length ? "mower_empty" : "editor_notify_missing");
      return;
    }
    this._notifyBusy = true;
    this._notifyStatus = "idle";
    try {
      const title = cfg.name || this._nameOf(mower);
      const id = resolveAutomationId("mower", cfg.notify_automation_id);
      const error = cfg.error_entity || this._found.error_entity;
      const reason = /^sensor\.[a-z0-9_]+$/.test(error ?? "") ? `{{ state_translated('${error}') if states('${error}') not in ['unknown', 'unavailable', 'none', 'no_error', ''] else word }}` : "{{ word }}";
      await saveNotifyAutomation(this.hass, {
        id,
        alias: `${title}: ${this._t("editor_mower_notify_alias")}`,
        description: this._t("editor_mower_description"),
        mode: "single",
        max_exceeded: "silent",
        variables: { word: this._t("mower_error") },
        // A moment, so that the sensor with the reason has it too.
        triggers: [{ trigger: "state", entity_id: mower, to: ["error", "escaped_digital_fence"], for: "00:00:05" }],
        conditions: [],
        actions: notifyActions(targets, title, reason, { title: cfg.notify_title }),
      });
      if (cfg.notify_automation_id !== id) this._emit({ ...this._config!, notify_automation_id: id });
      await setAutomationEnabled(this.hass, id, true);
      this._notifyStatus = "success";
    } catch (e) {
      this._notifyStatus = "error";
      this._notifyDetail = errorReason(e, this._language);
    } finally {
      this._notifyBusy = false;
    }
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...(ev.detail.value as Record<string, unknown>) };
    dropCompactSizeDefaults(next);
    const found = discoverMower(this.hass, next.entity as string) as Record<string, string>;
    // Shown because it was found on the device, not because it was chosen.
    for (const key of Object.keys(this._found) as MowerPart[]) if (next[key] === this._found[key] || next[key] === found[key]) delete next[key];
    delete next.reason;
    delete next.rain;
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const [key, value] of Object.entries(next)) if (key !== "entity" && (value === "" || value === undefined || value === null || (Array.isArray(value) && !value.length))) delete next[key];
    this._result = undefined;
    this._emit(next as unknown as M3MowerCardConfig);
  }

  private _colorChanged(
    field: "accent_color" | "text_color" | "secondary_text_color" | "card_background",
    value: string,
  ): void {
    if (!this._config) return;
    if (value) {
      this._emit({ ...this._config, [field]: value });
    } else {
      const { [field]: _drop, ...rest } = this._config;
      this._emit(rest as M3MowerCardConfig);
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
      this._emit(rest as M3MowerCardConfig);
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
      entity: "editor_mower_entity",
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      layout: "editor_schedule_layout",
      read_only: "editor_schedule_read_only",
      start_hours: "editor_mower_hours",
      battery_entity: "editor_leak_battery_entity",
      charging_entity: "editor_mower_charging",
      error_entity: "editor_mower_error",
      next_start_entity: "mower_next",
      progress_entity: "editor_mower_progress",
      left_entity: "editor_mower_left",
      area_entity: "editor_mower_area",
      zone_entity: "editor_mower_zone_now",
      confirm_entity: "editor_mower_confirm",
      blade_entity: "editor_mower_blade",
      blade_reset_entity: "editor_mower_blade_reset",
      blade_hours: "editor_mower_blade_hours",
      height_entity: "mower_height",
      show_height: "editor_mower_show_height",
      plan_entity: "editor_mower_plan",
      schedule_switch: "editor_mower_switch",
      pause_entity: "editor_mower_pause",
      winter_entity: "editor_irrigation_winter_entity",
      picture_entity: "editor_mower_picture",
      chips: "editor_mower_chips",
      notify_service: "editor_notify_service",
      notify_title: "editor_notify_title",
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
    const found = this._found;
    const platform = platformOf(this.hass, cfg.entity);
    const sensor = (name: string, device_class?: string): SchemaEntry => ({ name, selector: { entity: { domain: "sensor", ...(device_class ? { device_class } : {}) } } });
    const plan = cfg.plan_entity || found.plan_entity;

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("mower_title")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:robot-mower"></ha-icon>
          <div class="panel-content">
            ${this._form(
              { entity: cfg.entity ?? "", name: cfg.name ?? "", icon: cfg.icon ?? "", layout: cfg.layout ?? "lawn", start_hours: cfg.start_hours ?? DEFAULT_START_HOURS, read_only: cfg.read_only ?? false },
              [
                { name: "entity", required: true, selector: { entity: { domain: MOWER_DOMAINS } } },
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
                this._choice("layout", [
                  ["lawn", this._t("editor_mower_layout_lawn")],
                  ["figure", this._t("editor_mower_layout_figure")],
                  ["day", this._t("editor_mower_layout_day")],
                ]),
                ...(platform === "husqvarna_automower" ? [{ name: "start_hours", selector: { number: { min: 1, max: 12, mode: "box", unit_of_measurement: "h" } } }] : []),
                { name: "read_only", selector: { boolean: {} } },
              ],
            )}
            ${cfg.layout === "day"
              ? html`<div class="hint">${this._t(plan ? "editor_mower_day_hint" : "editor_mower_day_missing")}</div>
                  ${this._form({ plan_entity: plan ?? "" }, [{ name: "plan_entity", selector: { entity: { domain: ["calendar", "schedule"] } } }])}`
              : nothing}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_mower_hold")}>
          <ha-icon slot="leading-icon" icon="mdi:sleep"></ha-icon>
          <div class="panel-content">${this._renderHold()}</div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_zones")}>
          <ha-icon slot="leading-icon" icon="mdi:grass"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_mower_zones_hint")}</div>
            ${this._zones.map((z, i) => this._renderZone(z, i, platform))}
            <button type="button" class="add-btn" @click=${() => this._setZones([...this._zones, { name: this._t("editor_mower_zone_n", { n: String(this._zones.length + 1) }) }])}>
              <ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_irrigation_zone_add")}
            </button>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_mower_readings")}>
          <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_mower_readings_hint")}</div>
            ${this._form({ ...found, ...cfg, blade_hours: cfg.blade_hours ?? DEFAULT_BLADE_HOURS, show_height: cfg.show_height ?? false }, [
              sensor("battery_entity", "battery"),
              { name: "charging_entity", selector: { entity: { domain: ["binary_sensor", "sensor"] } } },
              sensor("error_entity"),
              { name: "confirm_entity", selector: { entity: { domain: "button" } } },
              sensor("next_start_entity", "timestamp"),
              sensor("progress_entity"),
              sensor("left_entity"),
              sensor("area_entity"),
              sensor("zone_entity"),
              sensor("blade_entity"),
              { name: "blade_hours", selector: { number: { min: 1, max: 2000, mode: "box", unit_of_measurement: "h" } } },
              { name: "blade_reset_entity", selector: { entity: { domain: "button" } } },
              { name: "show_height", selector: { boolean: {} } },
              ...(cfg.show_height ? [{ name: "height_entity", selector: { entity: { domain: ["number", "input_number"] } } }] : []),
              { name: "picture_entity", selector: { entity: { domain: ["image", "camera"] } } },
              { name: "chips", selector: { entity: { multiple: true } } },
            ])}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_notify")}>
          <ha-icon slot="leading-icon" icon="mdi:bell-outline"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_mower_notify_hint")}</div>
            ${this._form({ notify_service: cfg.notify_service ?? [], notify_title: cfg.notify_title ?? "" }, [notifyServiceSchema(this.hass), notifyTitleSchema()])}
            ${renderNotifyControls({
              hass: this.hass,
              language: this._language,
              enabled: cfg.notify_enabled === true,
              automationId: cfg.notify_automation_id,
              busy: this._notifyBusy,
              status: this._notifyStatus,
              detail: this._notifyDetail,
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
            ${colorRow(this._t("editor_todo_accent_color"), cfg.accent_color, (v) =>
              this._colorChanged("accent_color", v), { key: "accent_color" },
            )}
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
          defaultRadius: DEFAULT_MOWER_RADIUS,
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
    "m3-mower-card-editor": M3MowerCardEditor;
  }
}
