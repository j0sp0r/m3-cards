import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3ScheduleCardConfig } from "./types";
import { DEFAULT_SCHEDULE_RADIUS, DEFAULT_SCHEDULE_STEP, DEFAULT_SCHEDULE_VALUE_KEY } from "./const";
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
import { formatNumber } from "./shared/formatting";
import { SCHEDULE_DAYS } from "./shared/schedule";
import {
  CONTROL_DOMAINS,
  defaultInside,
  defaultRest,
  planAutomation,
  planAutomationId,
  planAutomationState,
  sameAutomation,
  thermostatsOf,
  valueRange,
  type SchedulePlan,
} from "./shared/schedule-automation";

/** What the form shows while the key is not set; choosing it takes the key out again. */
const DEFAULTS: Record<string, unknown> = {
  layout: "grouped",
  save: "auto",
  step: DEFAULT_SCHEDULE_STEP,
  read_only: false,
  value_key: DEFAULT_SCHEDULE_VALUE_KEY,
  first_weekday: "auto",
};

@customElement("m3-schedule-card-editor")
export class M3ScheduleCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3ScheduleCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };
  /** What Home Assistant has for each plan's automation; null: none. */
  @state() private _stored: Record<string, Record<string, unknown> | null> = {};
  @state() private _busy = false;
  /** What came of the last press, under the plan it belongs to ("" for the new ones). */
  @state() private _result?: { entity: string; ok: boolean; text: string };
  @state() private _newFor: string[] = [];
  private _asked = new Set<string>();

  public setConfig(config: M3ScheduleCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_SCHEDULE_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }
  private _emit(config: M3ScheduleCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    for (const { entity } of this._plans) {
      if (!entity || this._asked.has(entity) || !this.hass) continue;
      this._asked.add(entity);
      void this._read(entity);
    }
  }

  // ---- plans and their automations ------------------------------------------

  private get _plans(): SchedulePlan[] {
    const c = this._config;
    if (!c) return [];
    const { control_entities, control_value, control_rest, control_windows } = c;
    return [{ entity: c.entity ?? "", name: c.plan_name, control_entities, control_value, control_rest, control_windows }, ...(c.plans ?? [])];
  }

  /** Writes plan `i`; the first one lives in the card's own keys. */
  private _setPlan(i: number, patch: Partial<SchedulePlan>): void {
    if (!this._config) return;
    const tidy = (o: Record<string, unknown>): Record<string, unknown> =>
      Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)));
    this._result = undefined;
    if (i === 0) {
      const { name, ...rest } = patch;
      const next = { ...this._config, ...rest, ...("name" in patch ? { plan_name: name } : {}) } as unknown as Record<string, unknown>;
      for (const key of ["plan_name", "control_entities", "control_value", "control_rest", "control_windows"])
        if (!(key in tidy({ [key]: next[key] }))) delete next[key];
      return this._emit(next as unknown as M3ScheduleCardConfig);
    }
    const plans = [...(this._config.plans ?? [])];
    plans[i - 1] = { entity: "", ...tidy({ ...plans[i - 1], ...patch }) } as SchedulePlan;
    this._emit({ ...this._config, plans });
  }

  private _dropPlan(i: number): void {
    if (!this._config) return;
    const plans = (this._config.plans ?? []).filter((_, k) => k !== i - 1);
    const { plans: _gone, ...rest } = this._config;
    this._emit((plans.length ? { ...rest, plans } : rest) as M3ScheduleCardConfig);
  }

  private _label(id: string): string {
    return this.hass?.states[id]?.attributes?.friendly_name ?? id;
  }

  private _body(plan: SchedulePlan, name = this._label(plan.entity)): Record<string, unknown> {
    return planAutomation(this.hass, plan, this._config?.value_key || DEFAULT_SCHEDULE_VALUE_KEY, {
      alias: this._t("editor_schedule_auto_alias").replace("{name}", name),
      description: this._t("editor_schedule_auto_description"),
    });
  }

  private async _read(entity: string): Promise<void> {
    let body: Record<string, unknown> | null = null;
    try {
      const found = await this.hass!.callApi<Record<string, unknown>>("GET", `config/automation/config/${planAutomationId(entity)}`);
      if (found?.triggers || found?.actions) body = found;
    } catch {
      // None yet.
    }
    this._stored = { ...this._stored, [entity]: body };
  }

  /** Writes the automation. False: it is saved, but Home Assistant did not load it. */
  private async _write(plan: SchedulePlan, name?: string): Promise<boolean> {
    const body = this._body(plan, name);
    // What it is called stays the user's.
    const old = this._stored[plan.entity];
    if (old?.alias) body.alias = old.alias;
    if (old?.description) body.description = old.description;
    await this.hass!.callApi("POST", `config/automation/config/${planAutomationId(plan.entity)}`, body);
    this._stored = { ...this._stored, [plan.entity]: body };
    for (let i = 0; i < 20; i++) {
      if (planAutomationState(this.hass?.states, plan.entity)) return true;
      await new Promise((done) => setTimeout(done, 250));
    }
    return false;
  }

  private async _apply(plan: SchedulePlan): Promise<void> {
    if (!this.hass || this._busy) return;
    this._busy = true;
    this._result = undefined;
    try {
      const loaded = await this._write(plan);
      this._result = { entity: plan.entity, ok: loaded, text: this._t(loaded ? "editor_schedule_auto_saved" : "editor_schedule_auto_unloaded") };
    } catch (e) {
      this._result = { entity: plan.entity, ok: false, text: `${this._t("schedule_failed")}: ${errorReason(e, this._language)}` };
    } finally {
      this._busy = false;
    }
  }

  private async _switch(plan: SchedulePlan, on: boolean): Promise<void> {
    const st = planAutomationState(this.hass?.states, plan.entity);
    if (!st) return;
    try {
      await this.hass!.callService("automation", on ? "turn_on" : "turn_off", {}, { entity_id: st.entity_id });
    } catch (e) {
      this._result = { entity: plan.entity, ok: false, text: errorReason(e, this._language) };
    }
  }

  /** A schedule helper and an automation for each chosen thermostat. */
  private async _create(): Promise<void> {
    if (!this.hass || !this._config || this._busy || !this._newFor.length) return;
    this._busy = true;
    this._result = undefined;
    const made: string[] = [];
    let unloaded = false;
    try {
      const like = this._plans[0];
      const times = await this._times(like.entity);
      const heats = thermostatsOf(like).length > 0;
      for (const id of [...this._newFor]) {
        const name = this._label(id);
        const item = await this.hass.callWS<{ id: string }>({
          type: "schedule/create",
          name: this._t("editor_schedule_auto_alias").replace("{name}", name),
          icon: "mdi:calendar-clock",
          ...times,
        });
        const plan: SchedulePlan = {
          entity: await this._entityOf(item.id),
          control_entities: [id],
          control_value: (heats ? like.control_value : undefined) ?? defaultInside(this.hass),
          control_rest: (heats ? like.control_rest : undefined) ?? defaultRest(this.hass),
        };
        // Into the card first: a helper must not be left lying about unseen.
        if (this._config.entity) this._emit({ ...this._config, plans: [...(this._config.plans ?? []), plan] });
        else this._emit({ ...this._config, ...plan });
        made.push(name);
        this._newFor = this._newFor.filter((x) => x !== id);
        this._asked.add(plan.entity);
        if (!(await this._write(plan, name))) unloaded = true;
      }
      this._result = {
        entity: "",
        ok: !unloaded,
        text: unloaded ? this._t("editor_schedule_auto_unloaded") : this._t("editor_schedule_new_done").replace("{names}", made.join(", ")),
      };
    } catch (e) {
      const done = made.length ? `${this._t("editor_schedule_new_done").replace("{names}", made.join(", "))}. ` : "";
      this._result = { entity: "", ok: false, text: `${done}${this._t("schedule_failed")}: ${errorReason(e, this._language)}` };
    } finally {
      this._busy = false;
    }
  }

  /** The times of a plan, for a copy of it; without one, a day from six to ten. */
  private async _times(entity: string): Promise<Record<string, unknown>> {
    if (entity) {
      const res = await this.hass!.callWS<{ response?: Record<string, Record<string, unknown>> }>({
        type: "call_service",
        domain: "schedule",
        service: "get_schedule",
        target: { entity_id: entity },
        return_response: true,
      });
      const week = res?.response?.[entity];
      if (week) return Object.fromEntries(SCHEDULE_DAYS.map((d) => [d, week[d] ?? []]));
    }
    return Object.fromEntries(SCHEDULE_DAYS.map((d) => [d, [{ from: "06:00:00", to: "22:00:00", data: { temperature: defaultInside(this.hass) } }]]));
  }

  /** The entity of a helper that was just made; its id alone does not say. */
  private async _entityOf(id: string): Promise<string> {
    for (let i = 0; i < 20; i++) {
      const all = await this.hass!.callWS<{ entity_id: string; unique_id: string; platform: string }[]>({ type: "config/entity_registry/list" });
      const hit = all.find((e) => e.platform === "schedule" && e.unique_id === id);
      if (hit) return hit.entity_id;
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error(id);
  }

  private _planChanged(i: number, ev: CustomEvent): void {
    const { rest_mode, rest_value, ...value } = ev.detail.value as Record<string, unknown>;
    const plan = this._plans[i];
    const patch: Partial<SchedulePlan> = { ...value };
    if ("control_value" in value) patch.control_value = Number(value.control_value) || undefined;
    if (rest_mode !== undefined || rest_value !== undefined) {
      const mode = rest_mode ?? (plan.control_rest === "off" ? "off" : "temperature");
      patch.control_rest = mode === "off" ? "off" : Number(rest_value) || (typeof plan.control_rest === "number" ? plan.control_rest : defaultRest(this.hass));
    }
    this._setPlan(i, patch);
  }

  private _renderControl(i: number): TemplateResult {
    const plan = this._plans[i];
    const heats = thermostatsOf(plan).length > 0;
    const unit = this.hass?.config?.unit_system?.temperature ?? "°C";
    const { min, max, step } = valueRange(this.hass, plan, "temperature");
    const number = { number: { min, max, step, mode: "box", unit_of_measurement: unit } };
    const off = plan.control_rest === "off";
    return html`
      <m3-form
        .hass=${this.hass}
        .data=${{
          control_entities: plan.control_entities ?? [],
          control_value: plan.control_value ?? defaultInside(this.hass),
          rest_mode: off ? "off" : "temperature",
          rest_value: off ? undefined : (plan.control_rest ?? defaultRest(this.hass)),
          control_windows: plan.control_windows ?? [],
        }}
        .schema=${[
          { name: "control_entities", selector: { entity: { domain: CONTROL_DOMAINS, multiple: true } } },
          ...(heats
            ? [
                { name: "control_value", selector: number },
                this._choice("rest_mode", [
                  ["temperature", this._t("editor_schedule_rest_temperature")],
                  ["off", this._t("editor_schedule_rest_off")],
                ]),
                ...(off ? [] : [{ name: "rest_value", selector: number }]),
                { name: "control_windows", selector: { entity: { domain: "binary_sensor", device_class: ["window", "door", "opening", "garage_door"], multiple: true } } },
              ]
            : []),
        ]}
        .computeLabel=${this._computeLabel}
        @value-changed=${(ev: CustomEvent) => this._planChanged(i, ev)}
      ></m3-form>
      ${plan.entity ? this._renderAutomation(plan) : nothing}
    `;
  }

  /** What the automation will do, in words. */
  private _says(plan: SchedulePlan): string {
    const heat = thermostatsOf(plan);
    const rest = (plan.control_entities ?? []).filter((id) => !heat.includes(id));
    const names = (ids: string[]): string => ids.map((id) => this._label(id)).join(", ");
    const lower = plan.control_rest ?? defaultRest(this.hass);
    const t = lower === "off" ? "" : `${formatNumber(this._language, lower, { maximumFractionDigits: 1 })} ${this.hass?.config?.unit_system?.temperature ?? "°C"}`;
    return [
      heat.length ? this._t(lower === "off" ? "editor_schedule_says_off" : "editor_schedule_says_temperature").replace("{names}", names(heat)).replace("{t}", t) : "",
      rest.length ? this._t("editor_schedule_says_switch").replace("{names}", names(rest)) : "",
      heat.length && plan.control_windows?.length ? this._t("editor_schedule_says_windows").replace("{names}", names(plan.control_windows)) : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  private _renderAutomation(plan: SchedulePlan): TemplateResult | typeof nothing {
    const stored = this._stored[plan.entity];
    const live = planAutomationState(this.hass?.states, plan.entity);
    const wants = !!plan.control_entities?.length;
    const result = this._result?.entity === plan.entity ? this._result : undefined;
    if (stored === undefined || (!wants && !stored)) return nothing;
    const applied = !!stored && wants && sameAutomation(stored, this._body(plan));
    const on = live?.state === "on";
    return html`
      ${wants ? html`<div class="hint">${this._says(plan)}</div>` : nothing}
      <div class="notify-state ${applied && on ? "active" : "inactive"}">
        <ha-icon icon=${applied && on ? "mdi:link-variant" : "mdi:link-variant-off"}></ha-icon>
        <span
          >${!stored
            ? this._t("schedule_auto_missing")
            : wants && !applied
              ? this._t("editor_schedule_auto_changed")
              : this._t(on ? "editor_schedule_auto_on" : live ? "schedule_auto_off" : "editor_schedule_auto_unloaded")}</span
        >
      </div>
      ${wants && !applied
        ? html`<button type="button" class="notify-btn" ?disabled=${this._busy} @click=${() => this._apply(plan)}>
            <ha-icon icon=${stored ? "mdi:check" : "mdi:plus"}></ha-icon>${this._t(stored ? "editor_schedule_auto_update" : "editor_schedule_auto_create")}
          </button>`
        : nothing}
      ${live
        ? html`<button type="button" class="notify-btn" @click=${() => this._switch(plan, !on)}>
            <ha-icon icon=${on ? "mdi:pause" : "mdi:play"}></ha-icon>${this._t(on ? "editor_schedule_auto_disable" : "editor_schedule_auto_enable")}
          </button>`
        : nothing}
      ${this._renderResult(result)}
    `;
  }

  private _renderResult(result?: { ok: boolean; text: string }): TemplateResult | typeof nothing {
    return result ? html`<div class="notify-status ${result.ok ? "success" : "error"}" role="status">${result.text}</div>` : nothing;
  }

  private _renderPlans(): TemplateResult {
    const plans = this._plans;
    const taken = new Set(plans.flatMap((p) => p.control_entities ?? []));
    return html`
      <div class="hint">${this._t("editor_schedule_plans_hint")}</div>
      ${plans.length > 1 ? this._renderName(0) : nothing}
      ${plans.slice(1).map(
        (plan, k) => html`<div class="entry-block">
          <m3-form
            .hass=${this.hass}
            .data=${{ entity: plan.entity, plan_name: plan.name ?? "" }}
            .schema=${[
              { name: "entity", required: true, selector: { entity: { domain: ["schedule"] } } },
              { name: "plan_name", selector: { text: {} } },
            ]}
            .computeLabel=${this._computeLabel}
            @value-changed=${(ev: CustomEvent) => {
              const { entity, plan_name } = { entity: plan.entity, plan_name: plan.name, ...(ev.detail.value as Record<string, string | undefined>) };
              this._setPlan(k + 1, { entity: entity ?? "", name: plan_name });
            }}
          ></m3-form>
          ${this._renderControl(k + 1)}
          <button type="button" class="remove-btn" aria-label=${this._t("editor_sb_remove")} title=${this._t("editor_sb_remove")} @click=${() => this._dropPlan(k + 1)}>
            <ha-icon icon="mdi:close"></ha-icon>
          </button>
        </div>`,
      )}
      <button type="button" class="add-btn" @click=${() => this._setPlan(plans.length, { entity: "" })}>
        <ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_schedule_plan_add")}
      </button>
      <m3-form
        .hass=${this.hass}
        .data=${{ new_for: this._newFor }}
        .schema=${[{ name: "new_for", selector: { entity: { domain: ["climate"], multiple: true } } }]}
        .computeLabel=${this._computeLabel}
        @value-changed=${(ev: CustomEvent) => {
          ev.stopPropagation();
          this._newFor = ((ev.detail.value as { new_for?: string[] }).new_for ?? []).filter((id) => !taken.has(id));
        }}
      ></m3-form>
      ${this._newFor.length
        ? html`<div class="hint">${this._t("editor_schedule_new_hint")}</div>
            <button type="button" class="notify-btn" ?disabled=${this._busy} @click=${() => this._create()}>
              <ha-icon icon="mdi:calendar-plus"></ha-icon>${this._t("editor_schedule_new_button")}
            </button>`
        : nothing}
      ${this._renderResult(this._result?.entity === "" ? this._result : undefined)}
    `;
  }

  private _renderName(i: number): TemplateResult {
    return html`<m3-form
      .hass=${this.hass}
      .data=${{ plan_name: this._plans[i].name ?? "" }}
      .schema=${[{ name: "plan_name", selector: { text: {} } }]}
      .computeLabel=${(f: SchemaEntry) => `${this._computeLabel(f)}: ${this._label(this._plans[i].entity)}`}
      @value-changed=${(ev: CustomEvent) => this._setPlan(i, { name: (ev.detail.value as { plan_name?: string }).plan_name })}
    ></m3-form>`;
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...(ev.detail.value as Record<string, unknown>) };
    dropCompactSizeDefaults(next);
    // A dropdown's values are text; the step is a number.
    if (next.step !== undefined) next.step = Number(next.step);
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const key of ["name", "icon", "value_key", "value_unit", "value_step"]) if (!next[key]) delete next[key];
    this._emit(next as unknown as M3ScheduleCardConfig);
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
      this._emit(rest as M3ScheduleCardConfig);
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
      this._emit(rest as M3ScheduleCardConfig);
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

  private _planSchema(): SchemaEntry[] {
    const readOnly = this._config?.read_only === true;
    const step = Number(this._config?.step) || DEFAULT_SCHEDULE_STEP;
    const steps = [...new Set([5, 10, 15, 30, 60, step])].sort((a, b) => a - b);
    const day = new Intl.DateTimeFormat(this._language, { weekday: "long", timeZone: "UTC" });
    return [
      this._choice("layout", [
        ["grouped", this._t("editor_schedule_layout_grouped")],
        ["week", this._t("editor_schedule_layout_week")],
        ["ring", this._t("editor_schedule_layout_ring")],
      ]),
      { name: "read_only", selector: { boolean: {} } },
      ...(readOnly
        ? []
        : [
            this._choice("save", [
              ["auto", this._t("editor_schedule_save_auto")],
              ["confirm", this._t("editor_schedule_save_confirm")],
            ]),
            this._choice("step", steps.map((n) => [String(n), this._t("editor_schedule_step_minutes").replace("{n}", String(n))])),
          ]),
      // The 5th of January 2026 is a Monday.
      this._choice("first_weekday", [
        ["auto", this._t("editor_schedule_first_weekday_auto")],
        ...SCHEDULE_DAYS.map((d, i): [string, string] => [d, day.format(Date.UTC(2026, 0, 5 + i))]),
      ]),
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      animation: "editor_progress_animation",
      entity: "editor_schedule_entity",
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      layout: "editor_schedule_layout",
      save: "editor_schedule_save",
      step: "editor_schedule_step",
      read_only: "editor_schedule_read_only",
      value_key: "editor_schedule_value_key",
      value_unit: "editor_schedule_value_unit",
      value_step: "editor_schedule_value_step",
      control_entities: "editor_schedule_control_entities",
      control_value: "editor_schedule_control_value",
      rest_mode: "editor_schedule_control_rest",
      rest_value: "editor_schedule_control_rest_value",
      control_windows: "editor_schedule_control_windows",
      plan_name: "editor_schedule_plan_name",
      new_for: "editor_schedule_new_for",
      first_weekday: "editor_schedule_first_weekday",
      ...COMPACT_SIZE_LABELS,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  // ---- render ---------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_humidifier_device")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:calendar-clock"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ entity: cfg.entity ?? "", name: cfg.name ?? "", icon: cfg.icon ?? "" }}
              .schema=${[
                { name: "entity", required: true, selector: { entity: { domain: ["schedule"] } } },
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_schedule_control")}>
          <ha-icon slot="leading-icon" icon="mdi:link-variant"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_schedule_control_hint")}</div>
            ${this._renderControl(0)}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_schedule_plans")}>
          <ha-icon slot="leading-icon" icon="mdi:calendar-multiple"></ha-icon>
          <div class="panel-content">${this._renderPlans()}</div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_schedule_plan")}>
          <ha-icon slot="leading-icon" icon="mdi:calendar-week-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                layout: cfg.layout ?? "grouped",
                read_only: cfg.read_only ?? false,
                save: cfg.save ?? "auto",
                step: String(Number(cfg.step) || DEFAULT_SCHEDULE_STEP),
                first_weekday: cfg.first_weekday ?? "auto",
              }}
              .schema=${this._planSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <m3-form
              .hass=${this.hass}
              .data=${{ value_key: cfg.value_key ?? DEFAULT_SCHEDULE_VALUE_KEY, value_unit: cfg.value_unit ?? "", value_step: cfg.value_step }}
              .schema=${[
                { name: "value_key", selector: { text: {} } },
                { name: "value_unit", selector: { text: {} } },
                { name: "value_step", selector: { number: { min: 0, step: "any", mode: "box" } } },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_schedule_value_hint")}</div>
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
          defaultRadius: DEFAULT_SCHEDULE_RADIUS,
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

  static styles = editorStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-schedule-card-editor": M3ScheduleCardEditor;
  }
}
