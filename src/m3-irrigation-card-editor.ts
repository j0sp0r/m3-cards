import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3IrrigationCardConfig } from "./types";
import { DEFAULT_IRRIGATION_MOISTURE_LOW, DEFAULT_IRRIGATION_RADIUS } from "./const";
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
import { leakFlow } from "./shared/irrigation";
import {
  DEFAULT_MAX_MINUTES,
  DEFAULT_ZONE_MINUTES,
  RUN_SCRIPT,
  ZONE_DOMAINS,
  automationById,
  domainOf,
  guardAutomation,
  guardId,
  maxMinutes,
  minutesOf,
  FACTOR_DOMAINS,
  planAutomationOf,
  planId,
  runScript,
  sameBody,
  toDuration,
  usableZones,
  type IrrigationZone,
} from "./shared/irrigation-automation";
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
  layout: "tiles",
  max_minutes: DEFAULT_MAX_MINUTES,
  parallel: false,
  read_only: false,
  rain_skip: 5,
  moisture_low: DEFAULT_IRRIGATION_MOISTURE_LOW,
};

type Body = Record<string, unknown>;

@customElement("m3-irrigation-card-editor")
export class M3IrrigationCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3IrrigationCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };
  /** What Home Assistant has under each path; null: nothing. */
  @state() private _stored: Record<string, Body | null> = {};
  @state() private _busy = false;
  @state() private _result?: { ok: boolean; text: string };
  @state() private _notifyBusy = false;
  @state() private _notifyStatus: "idle" | "success" | "error" = "idle";
  @state() private _notifyDetail = "";
  private _asked = new Set<string>();

  public setConfig(config: M3IrrigationCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_IRRIGATION_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }
  private _emit(config: M3IrrigationCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.hass) return;
    for (const { path } of this._wanted()) {
      if (this._asked.has(path)) continue;
      this._asked.add(path);
      void this._read(path);
    }
  }

  // ---- the automations that close the water ----------------------------------

  private get _zones(): IrrigationZone[] {
    return this._config?.zones ?? [];
  }

  private _zoneName(z: IrrigationZone): string {
    return z.name || this.hass?.states[z.entity]?.attributes?.friendly_name || z.entity;
  }

  /** Everything the card needs in Home Assistant, with the body it should have. */
  private _wanted(config = this._config): { path: string; id: string; body: Body }[] {
    if (!config) return [];
    const zones = usableZones(config.zones);
    if (!zones.length) return [];
    const plan = { ...config, zones };
    const description = this._t("editor_irrigation_description");
    const automation = (id: string): string => `config/automation/config/${id}`;
    return [
      { path: `config/script/config/${RUN_SCRIPT}`, id: "", body: runScript({ alias: this._t("editor_irrigation_script_alias"), description }) },
      ...zones.map((z) => ({
        path: automation(guardId(z.entity)),
        id: guardId(z.entity),
        body: guardAutomation(this.hass, plan, z, { alias: this._t("editor_irrigation_guard_alias", { name: this._zoneName(z) }), description }),
      })),
      ...(config.plan_entity
        ? [{ path: automation(planId(config.plan_entity)), id: planId(config.plan_entity), body: planAutomationOf(plan, { alias: this._t("editor_irrigation_plan_alias"), description }) }]
        : []),
    ];
  }

  private async _read(path: string): Promise<Body | null> {
    let body: Body | null = null;
    try {
      const found = await this.hass!.callApi<Body>("GET", path);
      if (found?.triggers || found?.actions || found?.sequence) body = found;
    } catch {
      // None yet.
    }
    this._stored = { ...this._stored, [path]: body };
    return body;
  }

  /** Timers first and into the card, then what listens to them. */
  private async _setup(): Promise<void> {
    if (!this.hass || !this._config || this._busy) return;
    this._busy = true;
    this._result = undefined;
    try {
      for (const { entity } of usableZones(this._zones)) {
        const zone = this._zones.find((z) => z.entity === entity)!;
        if (zone.timer && this.hass.states[zone.timer]) continue;
        const timer = await this._timerFor(zone);
        const zones = this._zones.map((z) => (z.entity === entity ? { ...z, timer } : z));
        this._emit({ ...this._config, zones });
      }
      const wanted = this._wanted();
      for (const { path, body } of wanted) {
        // What it is called stays the user's.
        const old = await this._read(path);
        if (sameBody(old, body)) continue;
        await this.hass.callApi("POST", path, { ...body, ...(old?.alias ? { alias: old.alias } : {}), ...(old?.description ? { description: old.description } : {}) });
        this._stored = { ...this._stored, [path]: body };
      }
      const loaded = await this._loaded(wanted.map((w) => w.id).filter(Boolean));
      this._result = { ok: loaded, text: this._t(loaded ? "editor_irrigation_ready" : "editor_irrigation_unloaded") };
    } catch (e) {
      this._result = { ok: false, text: `${this._t("editor_irrigation_failed")}: ${errorReason(e, this._language)}` };
    } finally {
      this._busy = false;
    }
  }

  private async _loaded(ids: string[]): Promise<boolean> {
    for (let i = 0; i < 24; i++) {
      if (ids.every((id) => automationById(this.hass?.states, id)) && this.hass?.services?.script?.[RUN_SCRIPT]) return true;
      await new Promise((done) => setTimeout(done, 250));
    }
    return false;
  }

  /** The timer an existing guard listens to, from another card, or a new one. */
  private async _timerFor(zone: IrrigationZone): Promise<string> {
    const guard = await this._read(`config/automation/config/${guardId(zone.entity)}`);
    const known = (guard?.variables as { clock?: string } | undefined)?.clock;
    if (known && this.hass!.states[known]) return known;
    const item = await this.hass!.callWS<{ id: string }>({
      type: "timer/create",
      name: this._t("editor_irrigation_timer_name", { name: this._zoneName(zone) }),
      icon: "mdi:sprinkler-variant",
      duration: toDuration(minutesOf(zone) * 60),
      restore: true,
    });
    for (let i = 0; i < 20; i++) {
      const all = await this.hass!.callWS<{ entity_id: string; unique_id: string; platform: string }[]>({ type: "config/entity_registry/list" });
      const hit = all.find((e) => e.platform === "timer" && e.unique_id === item.id);
      if (hit) return hit.entity_id;
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error(item.id);
  }

  private async _enable(ids: string[]): Promise<void> {
    try {
      for (const id of ids) await setAutomationEnabled(this.hass!, id, true);
    } catch (e) {
      this._result = { ok: false, text: errorReason(e, this._language) };
    }
  }

  private _renderSafety(): TemplateResult {
    const wanted = this._wanted();
    const zones = usableZones(this._zones);
    if (!zones.length) return html`<div class="hint">${this._t("editor_irrigation_no_zones")}</div>`;
    const known = wanted.every(({ path }) => this._stored[path] !== undefined);
    const missing = wanted.some(({ path }) => this._stored[path] === null) || zones.some((z) => !z.timer || !this.hass?.states[z.timer]);
    const changed = wanted.some(({ path, body }) => this._stored[path] && !sameBody(this._stored[path], body));
    const off = wanted.filter(({ id }) => id && automationById(this.hass?.states, id)?.state === "off").map(({ id }) => id);
    const good = !missing && !changed && !off.length;
    return html`
      <div class="hint">${this._t("editor_irrigation_safety_hint", { max: String(maxMinutes(this._config!)) })}</div>
      ${known
        ? html`<div class="notify-state ${good ? "active" : "inactive"}">
              <ha-icon icon=${good ? "mdi:shield-check-outline" : "mdi:shield-alert-outline"}></ha-icon>
              <span>${this._t(missing ? "editor_irrigation_missing" : changed ? "editor_irrigation_changed" : off.length ? "editor_irrigation_off" : "editor_irrigation_safe")}</span>
            </div>
            ${missing || changed
              ? html`<div class="hint">
                    ${this._t(this._config?.plan_entity ? "editor_irrigation_makes_plan" : "editor_irrigation_makes", { n: String(zones.length) })}
                  </div>
                  <button type="button" class="notify-btn" ?disabled=${this._busy} @click=${() => this._setup()}>
                    <ha-icon icon=${missing ? "mdi:shield-plus-outline" : "mdi:check"}></ha-icon>${this._t(missing ? "editor_irrigation_setup" : "editor_schedule_auto_update")}
                  </button>`
              : nothing}
            ${off.length
              ? html`<button type="button" class="notify-btn" @click=${() => this._enable(off)}><ha-icon icon="mdi:play"></ha-icon>${this._t("editor_irrigation_enable")}</button>`
              : nothing}`
        : nothing}
      ${this._result ? html`<div class="notify-status ${this._result.ok ? "success" : "error"}" role="status">${this._result.text}</div>` : nothing}
      <div class="hint">${this._t("editor_irrigation_limit_hint")}</div>
    `;
  }

  // ---- zones --------------------------------------------------------------------

  private _setZones(zones: IrrigationZone[]): void {
    if (!this._config) return;
    this._result = undefined;
    this._emit({ ...this._config, zones });
  }

  private _zoneChanged(i: number, ev: CustomEvent): void {
    ev.stopPropagation();
    const was = this._zones[i];
    const next = { ...was, ...(ev.detail.value as Record<string, unknown>) } as Record<string, unknown>;
    // Another valve has another guard, and that listens to another timer.
    if (next.entity !== was.entity) delete next.timer;
    if (Number(next.minutes) === DEFAULT_ZONE_MINUTES) delete next.minutes;
    for (const [key, value] of Object.entries(next)) if (key !== "entity" && (value === undefined || value === "" || value === null)) delete next[key];
    this._setZones(this._zones.map((z, k) => (k === i ? ({ ...next, entity: next.entity ?? "" } as unknown as IrrigationZone) : z)));
  }

  private _shift(i: number, by: number): void {
    const zones = [...this._zones];
    const [zone] = zones.splice(i, 1);
    zones.splice(i + by, 0, zone);
    this._setZones(zones);
  }

  private _renderZone(zone: IrrigationZone, i: number): TemplateResult {
    const n = this._zones.length;
    const button = (icon: string, label: string, disabled: boolean, run: () => void): TemplateResult =>
      html`<button type="button" class="icon-btn" aria-label=${label} title=${label} ?disabled=${disabled} @click=${run}><ha-icon icon=${icon}></ha-icon></button>`;
    return html`<div class="entry-block">
      <div class="entry-head">
        <span class="entry-title">${zone.entity ? this._zoneName(zone) : this._t("editor_irrigation_zone_new")}</span>
        ${button("mdi:arrow-up", this._t("editor_move_up"), i === 0, () => this._shift(i, -1))}
        ${button("mdi:arrow-down", this._t("editor_move_down"), i === n - 1, () => this._shift(i, 1))}
        ${button("mdi:close", this._t("editor_remove"), false, () => this._setZones(this._zones.filter((_, k) => k !== i)))}
      </div>
      <m3-form
        .hass=${this.hass}
        .data=${{ ...zone, name: zone.name ?? "", icon: zone.icon ?? "", minutes: minutesOf(zone, maxMinutes(this._config!)) }}
        .schema=${[
          { name: "entity", required: true, selector: { entity: { domain: ZONE_DOMAINS } } },
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
          { name: "minutes", selector: { number: { min: 1, max: maxMinutes(this._config!), mode: "box", unit_of_measurement: this._t("editor_irrigation_minutes_unit") } } },
          { name: "factor_entity", selector: { entity: { domain: FACTOR_DOMAINS } }, helper: this._t("editor_irrigation_factor_helper") },
          { name: "moisture_entity", selector: { entity: { domain: "sensor", device_class: "moisture" } } },
          { name: "battery_entity", selector: { entity: { domain: "sensor", device_class: "battery" } } },
          { name: "device_limit_entity", selector: { entity: { domain: ["number", "input_number"] } } },
        ]}
        .computeLabel=${this._computeLabel}
        @value-changed=${(ev: CustomEvent) => this._zoneChanged(i, ev)}
      ></m3-form>
    </div>`;
  }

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
    if (!targets.length) {
      this._notifyStatus = "error";
      this._notifyDetail = this._t("editor_notify_missing");
      return;
    }
    this._notifyBusy = true;
    this._notifyStatus = "idle";
    try {
      const zones = usableZones(cfg.zones).filter((z) => z.timer);
      if (!zones.length) throw new Error(this._t("editor_irrigation_missing"));
      const names = Object.fromEntries(zones.map((z, i) => [`zone_${i}`, this._zoneName(z)]));
      const title = cfg.name || this._t("irrigation_title");
      const id = resolveAutomationId("irrigation", cfg.notify_automation_id);
      const flow = /^sensor\.[a-z0-9_]+$/.test(cfg.flow_entity ?? "") ? cfg.flow_entity : undefined;
      const limit = leakFlow(this.hass.states[flow ?? ""]?.attributes?.unit_of_measurement, cfg.leak_flow);
      const shut = zones.map((z) => `states('${z.entity}') in ['off', 'closed']`).join(" and ");
      const stuck = this._t("editor_irrigation_notify_stuck", { name: "{{ name }}" });
      await saveNotifyAutomation(this.hass, {
        id,
        alias: `${title}: ${this._t("editor_irrigation_notify_alias")}`,
        description: this._t("editor_irrigation_description"),
        mode: "queued",
        variables: names,
        triggers: [
          ...zones.map((z, i) => ({ trigger: "template", id: `zone_${i}`, value_template: `{{ states('${z.entity}') in ['on', 'open', 'opening', 'closing'] and is_state('${z.timer}', 'idle') }}`, for: "00:02:00" })),
          ...(flow ? [{ trigger: "template", id: "leak", value_template: `{{ states('${flow}') | float(0) >= ${limit} and ${shut} }}`, for: "00:02:00" }] : []),
        ],
        conditions: [],
        actions: notifyActions(targets, title, `{% if key == 'leak' %}${this._t("irrigation_leak_title")}{% else %}${stuck}{% endif %}`, {
          title: cfg.notify_title,
          // Run by hand it shows what it would say about the first zone.
          prelude: `{% set key = trigger.id if trigger is defined and trigger.id is defined and trigger.id else 'zone_0' %}{% set name = {${zones.map((_, i) => `'zone_${i}': zone_${i}`).join(", ")}}.get(key, '') %}`,
        }),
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
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const [key, value] of Object.entries(next)) if (key !== "zones" && (value === "" || value === undefined || value === null)) delete next[key];
    this._result = undefined;
    this._emit(next as unknown as M3IrrigationCardConfig);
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
      this._emit(rest as M3IrrigationCardConfig);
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
      this._emit(rest as M3IrrigationCardConfig);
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
      entity: "editor_irrigation_valve",
      name: "editor_name",
      icon: "editor_icon",
      minutes: "editor_irrigation_minutes",
      factor_entity: "editor_irrigation_factor",
      moisture_entity: "editor_irrigation_moisture",
      battery_entity: "editor_battery_sensor",
      device_limit_entity: "editor_irrigation_device_limit",
      layout: "editor_layout",
      max_minutes: "editor_irrigation_max",
      parallel: "editor_irrigation_parallel",
      read_only: "editor_schedule_read_only",
      moisture_low: "editor_irrigation_moisture_low",
      plan_entity: "editor_plan",
      pause_entity: "editor_irrigation_pause_entity",
      winter_entity: "editor_irrigation_winter_entity",
      rain_sensor: "editor_irrigation_rain_sensor",
      rain_entity: "editor_irrigation_rain_entity",
      rain_skip: "editor_irrigation_rain_skip",
      flow_entity: "editor_irrigation_flow",
      leak_flow: "editor_irrigation_leak_flow",
      water_entity: "editor_irrigation_water",
      main_valve: "editor_irrigation_main_valve",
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
    const flowUnit = this.hass.states[cfg.flow_entity ?? ""]?.attributes?.unit_of_measurement as string | undefined;
    const rainUnit = (this.hass.states[cfg.rain_entity ?? ""]?.attributes?.unit_of_measurement as string | undefined) ?? "mm";

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_irrigation_zones")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:sprinkler-variant"></ha-icon>
          <div class="panel-content">
            ${this._zones.map((z, i) => this._renderZone(z, i))}
            <button type="button" class="add-btn" @click=${() => this._setZones([...this._zones, { entity: "" }])}>
              <ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_irrigation_zone_add")}
            </button>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_safety")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:shield-check-outline"></ha-icon>
          <div class="panel-content">${this._renderSafety()}</div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_card")}>
          <ha-icon slot="leading-icon" icon="mdi:card-text-outline"></ha-icon>
          <div class="panel-content">
            ${this._form(
              {
                name: cfg.name ?? "",
                icon: cfg.icon ?? "",
                layout: cfg.layout ?? "tiles",
                max_minutes: maxMinutes(cfg),
                parallel: cfg.parallel ?? false,
                read_only: cfg.read_only ?? false,
                moisture_low: cfg.moisture_low ?? DEFAULT_IRRIGATION_MOISTURE_LOW,
              },
              [
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
                this._choice("layout", [
                  ["tiles", this._t("editor_irrigation_layout_tiles")],
                  ["list", this._t("editor_irrigation_layout_list")],
                  ["line", this._t("editor_irrigation_layout_line")],
                ]),
                { name: "max_minutes", selector: { number: { min: 1, max: 720, mode: "box", unit_of_measurement: this._t("editor_irrigation_minutes_unit") } } },
                { name: "moisture_low", selector: { number: { min: 1, max: 100, mode: "box", unit_of_measurement: "%" } } },
                { name: "parallel", selector: { boolean: {} } },
                { name: "read_only", selector: { boolean: {} } },
              ],
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_plan")}>
          <ha-icon slot="leading-icon" icon="mdi:calendar-clock"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_irrigation_plan_hint")}</div>
            ${this._form({ ...cfg, rain_skip: cfg.rain_skip ?? 5 }, [
              { name: "plan_entity", selector: { entity: { filter: [{ domain: ["schedule", "input_datetime"] }, { domain: "sensor", device_class: "timestamp" }] } } },
              { name: "pause_entity", selector: { entity: { domain: ["input_datetime", "input_boolean"] } } },
              { name: "winter_entity", selector: { entity: { domain: "input_boolean" } } },
              { name: "rain_sensor", selector: { entity: { domain: "binary_sensor" } } },
              { name: "rain_entity", selector: { entity: { domain: "sensor" } } },
              ...(cfg.rain_entity ? [{ name: "rain_skip", selector: { number: { min: 0.1, step: "any", mode: "box", unit_of_measurement: rainUnit } } }] : []),
            ])}
            ${cfg.plan_entity && domainOf(cfg.plan_entity) !== "" ? html`<div class="hint">${this._t("editor_irrigation_plan_apply")}</div>` : nothing}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_irrigation_readings")}>
          <ha-icon slot="leading-icon" icon="mdi:waves-arrow-right"></ha-icon>
          <div class="panel-content">
            ${this._form({ ...cfg, leak_flow: cfg.leak_flow ?? leakFlow(flowUnit) }, [
              { name: "water_entity", selector: { entity: { domain: "sensor" } } },
              { name: "flow_entity", selector: { entity: { domain: "sensor" } } },
              ...(cfg.flow_entity
                ? [
                    { name: "leak_flow", selector: { number: { min: 0, step: "any", mode: "box", unit_of_measurement: flowUnit ?? "" } } },
                    { name: "main_valve", selector: { entity: { domain: ZONE_DOMAINS } } },
                  ]
                : []),
            ])}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_notify")}>
          <ha-icon slot="leading-icon" icon="mdi:bell-outline"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_irrigation_notify_hint")}</div>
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

        <m3-panel .header=${this._t("editor_display")}>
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

        <m3-panel .header=${this._t("editor_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_accent_color"), cfg.accent_color, (v) =>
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
          defaultRadius: DEFAULT_IRRIGATION_RADIUS,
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
    "m3-irrigation-card-editor": M3IrrigationCardEditor;
  }
}
