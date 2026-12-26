import { initAppearanceState, renderSimpleAppearance, type AppearanceState } from "./shared/appearance-editor";
import { DEFAULT_PET_RADIUS } from "./const";
import { LitElement, html, css, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3PetCardConfig, PetDeviceConfig, PetFoodConfig, PetSlotConfig, PetTaskConfig } from "./types";
import { planDevice, type RegistryEntry } from "./shared/pet-devices";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, editorStyles, colorRow, listRow, type SchemaEntry } from "./shared/editor-helpers";
import { showSnackbar } from "./shared/snackbar";
import { defaultFeedingSlots, feedingCount, petType, presetTasks, resolveTasks, type PetText } from "./shared/pet-tasks";
import { petAutomationId } from "./pet/pet-panel";
import "./pet/pet-panel";
import { errorReason } from "./shared/error-text";

// The pet card's editor. Sections follow the card: the animal, its feedings,
// the other tasks (the preset until one is changed, then the card's own
// list), the food stock, the notifications (the same panel the card opens)
// and how it looks. A button creates the helpers the tasks are missing, so a
// first card works without a trip to the helpers page.

type Moved = CustomEvent<{ oldIndex: number; newIndex: number }>;

@customElement("m3-pet-card-editor")
export class M3PetCardEditor extends LitElement implements LovelaceCardEditor<M3PetCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3PetCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };
  @state() private _creating = false;

  public setConfig(config: M3PetCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_PET_RADIUS);
    // The automation's id is fixed the first time the editor sees the card, so
    // renaming the card or swapping a helper later keeps the same automation.
    if (!config.notify_automation_id && this.hass) {
      const id = petAutomationId(config, resolveTasks(config, this._text));
      queueMicrotask(() => this._write({ ...this._config!, notify_automation_id: id }));
    }
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private readonly _text: PetText = (key) => this._t(key);

  private _write(next: M3PetCardConfig): void {
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  private _patch(values: Partial<M3PetCardConfig>): void {
    if (!this._config) return;
    const next = { ...this._config, ...values } as M3PetCardConfig & Record<string, unknown>;
    for (const [k, v] of Object.entries(values)) if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete next[k];
    this._write(next);
  }

  // ---- tasks --------------------------------------------------------------------

  /** The card's own list, or the preset when it has none yet. */
  private get _tasks(): PetTaskConfig[] {
    const c = this._config!;
    return Array.isArray(c.tasks) ? c.tasks : presetTasks(petType(c), this._text);
  }

  /** Always an array, an empty one too: no list at all would mean "the preset". */
  private _writeTasks(tasks: PetTaskConfig[]): void {
    this._write({ ...this._config!, tasks });
  }

  private _taskChanged(index: number, ev: CustomEvent): void {
    ev.stopPropagation();
    const value = ev.detail.value as Record<string, unknown>;
    const tasks = [...this._tasks];
    const next = { ...tasks[index], ...value } as PetTaskConfig & Record<string, unknown>;
    // Percentages in the form, shares in the config.
    for (const k of ["warn_at", "due_at"] as const) {
      if (typeof value[k] === "number") next[k] = Math.round(value[k] as number) / 100;
    }
    for (const [k, v] of Object.entries(next)) if (v === "" || v === undefined || v === null) delete next[k];
    if (next.type === "slots" && !next.slots?.length) next.slots = [{ name: this._t("pet_slot_morning"), from: "07:00" }];
    tasks[index] = next;
    this._writeTasks(tasks);
  }

  private _taskMoved(ev: Moved): void {
    ev.stopPropagation();
    const { oldIndex, newIndex } = ev.detail;
    if (oldIndex === newIndex) return;
    const tasks = [...this._tasks];
    tasks.splice(newIndex, 0, tasks.splice(oldIndex, 1)[0]);
    this._writeTasks(tasks);
  }

  private _moveTask(index: number, dir: -1 | 1): void {
    const to = index + dir;
    const tasks = [...this._tasks];
    if (to < 0 || to >= tasks.length) return;
    [tasks[index], tasks[to]] = [tasks[to], tasks[index]];
    this._writeTasks(tasks);
  }

  private _removeTask(index: number): void {
    this._writeTasks(this._tasks.filter((_, i) => i !== index));
  }

  private _addTask(): void {
    const ids = new Set(this._tasks.map((t) => t.id));
    let n = this._tasks.length + 1;
    while (ids.has(`task_${n}`)) n++;
    this._writeTasks([...this._tasks, { id: `task_${n}`, name: this._t("editor_pet_new_task"), type: "ring", interval_hours: 24, icon: "mdi:check-circle-outline" }]);
  }

  private _loadPreset(): void {
    this._patch({ tasks: undefined });
  }

  private _slotsChanged(slots: PetSlotConfig[], write: (slots: PetSlotConfig[]) => void, index: number, ev: CustomEvent): void {
    ev.stopPropagation();
    const value = ev.detail.value as PetSlotConfig;
    const next = [...slots];
    next[index] = { ...value, from: String(value.from ?? "").slice(0, 5) };
    for (const k of ["icon", "entity"] as const) if (!next[index][k]) delete next[index][k];
    write(next);
  }

  // ---- helpers -----------------------------------------------------------------

  /** What "Helfer anlegen" would create: a timestamp helper per task without one, and the stock. */
  private _missingHelpers(): string[] {
    const c = this._config!;
    const out: string[] = [];
    if (!c.feeding_entity && !(c.feeding_slots ?? []).some((s) => s.entity)) out.push(this._t("pet_task_feed"));
    for (const t of this._tasks) if (!t.entity && !(t.slots ?? []).some((s) => s.entity)) out.push(t.name);
    return out;
  }

  private async _createHelpers(): Promise<void> {
    const hass = this.hass;
    const c = this._config;
    if (!hass || !c || this._creating) return;
    this._creating = true;
    const prefix = c.name ?? this._t(`pet_default_name_${petType(c)}` as TranslationKey);
    const make = async (name: string, icon?: string): Promise<string> => {
      const item = await hass.callWS<{ id: string }>({ type: "input_datetime/create", name: `${prefix} ${name}`, has_date: true, has_time: true, ...(icon ? { icon } : {}) });
      return `input_datetime.${item.id}`;
    };
    try {
      const patch: Partial<M3PetCardConfig> = {};
      if (!c.feeding_entity && !(c.feeding_slots ?? []).some((s) => s.entity)) patch.feeding_entity = await make(this._t("pet_task_feed"), "mdi:bowl-mix-outline");
      const tasks = [...this._tasks];
      let changed = false;
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i];
        if (t.entity || (t.slots ?? []).some((s) => s.entity)) continue;
        tasks[i] = { ...t, entity: await make(t.name, t.icon) };
        changed = true;
      }
      if (changed) patch.tasks = tasks;
      this._patch(patch);
      showSnackbar({ message: this._t("editor_pet_helpers_done") });
    } catch (e) {
      showSnackbar({ message: `${this._t("pet_n_failed")}: ${errorReason(e, this._language)}`, tone: "error" });
    } finally {
      this._creating = false;
    }
  }

  private async _createStock(): Promise<void> {
    const hass = this.hass;
    const c = this._config;
    if (!hass || !c || this._creating) return;
    this._creating = true;
    const prefix = c.name ?? this._t(`pet_default_name_${petType(c)}` as TranslationKey);
    const unit = c.food?.unit ?? this._t("editor_pet_unit_default");
    try {
      const item = await hass.callWS<{ id: string }>({
        type: "input_number/create",
        name: `${prefix} ${this._t("pet_food_label")}`,
        min: 0,
        max: 10000,
        step: 0.5,
        mode: "box",
        unit_of_measurement: unit,
        icon: "mdi:package-variant-closed",
      });
      this._patch({ food: { ...(c.food ?? {}), entity: `input_number.${item.id}`, unit } });
      showSnackbar({ message: this._t("editor_pet_helpers_done") });
    } catch (e) {
      showSnackbar({ message: `${this._t("pet_n_failed")}: ${errorReason(e, this._language)}`, tone: "error" });
    } finally {
      this._creating = false;
    }
  }

  // ---- schemas -------------------------------------------------------------------

  private _select(name: string, options: [string, TranslationKey | string][]): SchemaEntry {
    return {
      name,
      selector: {
        select: {
          mode: "dropdown",
          options: options.map(([value, label]) => ({ value, label: label.includes("_") ? this._t(label as TranslationKey) : label })),
        },
      },
    };
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const key = `editor_pet_${schema.name}` as TranslationKey;
    const text = localize(key, this._language);
    if (text !== key) return text;
    // The folding options carry the wording every folding card shares.
    const shared = `editor_room_${schema.name}` as TranslationKey;
    const sharedText = localize(shared, this._language);
    return sharedText === shared ? schema.name : sharedText;
  };

  private _form(data: unknown, schema: SchemaEntry[], onChange: (e: CustomEvent) => void): TemplateResult {
    return html`<ha-form .hass=${this.hass} .data=${data} .schema=${schema} .computeLabel=${this._computeLabel} @value-changed=${onChange}></ha-form>`;
  }

  // ---- devices -------------------------------------------------------------------

  private _writeDevices(list: PetDeviceConfig[]): void {
    this._patch({ devices: list.length ? list : undefined });
  }

  private _deviceRow(d: PetDeviceConfig, i: number, tasks: { id: string; name: string }[]): TemplateResult {
    const hass = this.hass!;
    const plan = planDevice(d, hass.states, hass.entities as Record<string, RegistryEntry | undefined> | undefined);
    const feed = plan.actions.find((a) => a.kind === "feed_select");
    const dev = d.device ? (hass.devices?.[d.device] as { name_by_user?: string | null; name?: string | null } | undefined) : undefined;
    const title = d.name || dev?.name_by_user || dev?.name || this._t("editor_pet_device_new");
    const tick = d.tick_task === false ? "none" : (d.tick_task ?? "auto");
    const schema: SchemaEntry[] = [
      { name: "device", selector: { device: {} } },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      this._select("kind", [
        ["auto", "editor_pet_device_kind_auto"],
        ["feeder", "pet_device_kind_feeder"],
        ["litter_box", "pet_device_kind_litter_box"],
        ["fountain", "pet_device_kind_fountain"],
        ["other", "pet_device_kind_other"],
      ]),
      ...(feed
        ? [this._select("feed_portion", [["ask", "editor_pet_feed_portion_ask"], ...feed.options!.map((o) => [o, o] as [string, string])])]
        : []),
      this._select("tick_task", [
        ["auto", "editor_pet_tick_auto"],
        ["none", "editor_pet_tick_none"],
        ...tasks.map((t) => [t.id, t.name] as [string, string]),
      ]),
      { name: "show_camera", selector: { boolean: {} } },
      { name: "entities", selector: { entity: { multiple: true } } },
      { name: "exclude", selector: { entity: { multiple: true } } },
    ];
    return html`<ha-expansion-panel outlined .header=${title} .secondary=${this._t(`pet_device_kind_${plan.kind}` as TranslationKey)}>
      <ha-icon slot="leading-icon" icon=${d.icon ?? "mdi:devices"}></ha-icon>
      <div class="panel-content">
        ${this._form(
          {
            ...d,
            kind: d.kind ?? "auto",
            feed_portion: d.feed_portion ?? "ask",
            tick_task: tick,
            show_camera: d.show_camera !== false,
          },
          schema,
          (e) => {
            const v = e.detail.value as Record<string, unknown>;
            const next: PetDeviceConfig & Record<string, unknown> = {
              device: (v.device as string) || undefined,
              name: (v.name as string) || undefined,
              icon: (v.icon as string) || undefined,
              kind: v.kind && v.kind !== "auto" ? (v.kind as PetDeviceConfig["kind"]) : undefined,
              feed_portion: v.feed_portion && v.feed_portion !== "ask" ? (v.feed_portion as string) : undefined,
              tick_task: v.tick_task === "none" ? false : v.tick_task && v.tick_task !== "auto" ? (v.tick_task as string) : undefined,
              show_camera: v.show_camera === false ? false : undefined,
              entities: (v.entities as string[] | undefined)?.length ? (v.entities as string[]) : undefined,
              exclude: (v.exclude as string[] | undefined)?.length ? (v.exclude as string[]) : undefined,
              stats: d.stats,
            };
            for (const [k, val] of Object.entries(next)) if (val === undefined) delete next[k];
            const list = [...(this._config?.devices ?? [])];
            list[i] = next;
            this._writeDevices(list);
          },
        )}
        ${d.device || d.entities?.length
          ? html`<p class="hint">
              ${this._t("editor_pet_device_found").replace("{n}", String(plan.entities.length))}
            </p>`
          : nothing}
        <div class="row-actions">
          <button
            class="small remove"
            @click=${() => this._writeDevices((this._config?.devices ?? []).filter((_, j) => j !== i))}
          >
            ${this._t("editor_pet_device_remove")}
          </button>
        </div>
      </div>
    </ha-expansion-panel>`;
  }

  private _panel(header: string, icon: string, body: unknown, expanded = false): TemplateResult {
    return html`<ha-expansion-panel outlined .header=${header} ?expanded=${expanded}>
      <ha-icon slot="leading-icon" icon=${icon}></ha-icon>
      <div class="panel-content">${body}</div>
    </ha-expansion-panel>`;
  }

  private _slotEditor(slots: PetSlotConfig[], write: (slots: PetSlotConfig[]) => void): TemplateResult {
    const schema: SchemaEntry[] = [
      { name: "slot_name", selector: { text: {} } },
      { name: "slot_from", selector: { time: {} } },
      { name: "slot_icon", selector: { icon: {} } },
      { name: "slot_entity", selector: { entity: { domain: ["input_datetime", "input_button", "sensor"] } } },
    ];
    return html`<div class="slots">
      ${slots.map(
        (s, i) => html`<div class="slot-row">
          ${this._form(
            { slot_name: s.name, slot_from: s.from, slot_icon: s.icon ?? "", slot_entity: s.entity ?? "" },
            schema,
            (e) => {
              const v = e.detail.value as Record<string, string>;
              this._slotsChanged(slots, write, i, new CustomEvent("value-changed", { detail: { value: { name: v.slot_name ?? "", from: v.slot_from ?? "", icon: v.slot_icon, entity: v.slot_entity } } }));
              e.stopPropagation();
            },
          )}
          ${slots.length > 1
            ? html`<button class="small remove" @click=${() => write(slots.filter((_, j) => j !== i))}>${this._t("editor_pet_remove_slot")}</button>`
            : nothing}
        </div>`,
      )}
      <button class="small" @click=${() => write([...slots, { name: this._t("pet_slot_evening"), from: "18:00" }])}>+ ${this._t("editor_pet_add_slot")}</button>
    </div>`;
  }

  private _taskSchema(t: PetTaskConfig): SchemaEntry[] {
    const base: SchemaEntry[] = [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      this._select("type", [
        ["slots", "editor_pet_type_slots"],
        ["ring", "editor_pet_type_ring"],
        ["interval", "editor_pet_type_interval"],
      ]),
      { name: "entity", selector: { entity: { domain: ["input_datetime", "input_button", "sensor"] } } },
    ];
    if (t.type === "ring") {
      base.push(
        { name: "interval_hours", selector: { number: { min: 1, max: 720, mode: "box", unit_of_measurement: "h" } } },
        { name: "warn_at", selector: { number: { min: 0, max: 100, mode: "slider", unit_of_measurement: "%" } } },
        { name: "due_at", selector: { number: { min: 0, max: 100, mode: "slider", unit_of_measurement: "%" } } },
        { name: "due_text", selector: { text: {} } },
      );
    } else if (t.type === "interval") {
      base.push({ name: "interval_days", selector: { number: { min: 1, max: 3650, mode: "box" } } }, { name: "description", selector: { text: {} } });
    }
    base.push({ name: "confirm", selector: { boolean: {} } }, { name: "tap_action", selector: { ui_action: {} } });
    return base;
  }

  // ---- render -----------------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const type = petType(c);
    const colorMode = !c.color || c.color === "theme" ? "theme" : c.color === "pet" ? "pet" : "custom";
    const ownSlots = !!c.feeding_slots?.length;
    const tasks = this._tasks;
    const preset = !Array.isArray(c.tasks);
    const sortable = tasks.length > 1 && !!customElements.get("ha-sortable");
    const missing = this._missingHelpers();
    const food: PetFoodConfig = c.food ?? {};
    const resolved = resolveTasks(c, this._text);

    const taskRows = tasks.map(
      (t, i) => html`<ha-expansion-panel outlined .header=${t.name || this._t("editor_pet_new_task")} .secondary=${this._t(`editor_pet_type_${t.type}` as TranslationKey)}>
        ${sortable ? html`<ha-icon slot="leading-icon" class="drag-handle" icon="mdi:drag"></ha-icon>` : html`<ha-icon slot="leading-icon" icon=${t.icon ?? "mdi:check"}></ha-icon>`}
        <div class="panel-content">
          ${this._form(
            { ...t, warn_at: Math.round((t.warn_at ?? 0.4) * 100), due_at: Math.round((t.due_at ?? 0.15) * 100) },
            this._taskSchema(t),
            (e) => this._taskChanged(i, e),
          )}
          ${t.type === "slots"
            ? this._slotEditor(t.slots ?? [], (slots) => {
                const next = [...this._tasks];
                next[i] = { ...next[i], slots };
                this._writeTasks(next);
              })
            : nothing}
          <div class="row-actions">
            ${sortable
              ? nothing
              : html`<button class="small" ?disabled=${i === 0} @click=${() => this._moveTask(i, -1)}>↑</button>
                  <button class="small" ?disabled=${i === tasks.length - 1} @click=${() => this._moveTask(i, 1)}>↓</button>`}
            <button class="small remove" @click=${() => this._removeTask(i)}>${this._t("editor_pet_remove_task")}</button>
          </div>
        </div>
      </ha-expansion-panel>`,
    );

    return html`<div class="card-config">
      ${this._panel(
        this._t("editor_pet_section_pet"),
        "mdi:paw",
        html`${this._form(
          { pet_type: type, name: c.name ?? "", icon: c.icon ?? "", color_mode: colorMode },
          [
            this._select("pet_type", [
              ["cat", "editor_pet_cat"],
              ["dog", "editor_pet_dog"],
              ["other", "editor_pet_other"],
            ]),
            { name: "name", selector: { text: {} } },
            { name: "icon", selector: { icon: {} } },
            this._select("color_mode", [
              ["theme", "editor_pet_color_theme"],
              ["pet", "editor_pet_color_pet"],
              ["custom", "editor_pet_color_custom"],
            ]),
          ],
          (e) => {
            const v = e.detail.value as Record<string, string>;
            const color = v.color_mode === "theme" ? undefined : v.color_mode === "pet" ? "pet" : colorMode === "custom" ? c.color : "#b69df8";
            this._patch({ pet_type: v.pet_type as M3PetCardConfig["pet_type"], name: v.name || undefined, icon: v.icon || undefined, color });
          },
        )}
        ${colorMode === "custom" ? colorRow(this._t("editor_pet_color"), c.color, (value) => this._patch({ color: value || undefined })) : nothing}
        ${listRow(this._t("editor_pet_pets"), c.pets ?? [], (pets) => this._patch({ pets: pets.length ? pets : undefined }))}`,
        true,
      )}
      ${this._panel(
        this._t("editor_pet_section_feeding"),
        "mdi:bowl-mix-outline",
        html`${this._form(
          {
            feedings_per_day: String(feedingCount(c.feedings_per_day)),
            feeding_entity: c.feeding_entity ?? "",
            day_start: c.day_start ?? "00:00",
            own_slots: ownSlots,
            feedings_entity: c.feedings_entity ?? "",
          },
          [
            ...(ownSlots ? [] : [this._select("feedings_per_day", [["1", "1×"], ["2", "2×"], ["3", "3×"]])]),
            { name: "feeding_entity", selector: { entity: { domain: ["input_datetime", "input_button", "sensor"] } } },
            { name: "day_start", selector: { time: {} } },
            { name: "own_slots", selector: { boolean: {} } },
            { name: "feedings_entity", selector: { entity: { domain: ["input_select", "input_number", "select"] } } },
          ],
          (e) => {
            const v = e.detail.value as Record<string, unknown>;
            const own = v.own_slots === true;
            const count = feedingCount(v.feedings_per_day);
            const day = String(v.day_start ?? "").slice(0, 5);
            this._patch({
              feedings_per_day: own || count === 1 ? undefined : count,
              feeding_entity: (v.feeding_entity as string) || undefined,
              day_start: day && day !== "00:00" ? day : undefined,
              feeding_slots: own ? (c.feeding_slots?.length ? c.feeding_slots : defaultFeedingSlots(count, this._text)) : undefined,
              feedings_entity: (v.feedings_entity as string) || undefined,
            });
          },
        )}
        ${ownSlots ? this._slotEditor(c.feeding_slots!, (slots) => this._patch({ feeding_slots: slots })) : nothing}
        <p class="hint">${this._t("editor_pet_feeding_hint")}</p>`,
      )}
      ${this._panel(
        this._t("editor_pet_section_tasks"),
        "mdi:format-list-checks",
        html`${preset ? html`<p class="hint">${this._t("editor_pet_preset_hint")}</p>` : nothing}
          ${sortable
            ? html`<ha-sortable handle-selector=".drag-handle" @item-moved=${(e: Moved) => this._taskMoved(e)}><div class="rows">${taskRows}</div></ha-sortable>`
            : html`<div class="rows">${taskRows}</div>`}
          <div class="row-actions">
            <button class="small" @click=${() => this._addTask()}>+ ${this._t("editor_pet_add_task")}</button>
            ${preset ? nothing : html`<button class="small" @click=${() => this._loadPreset()}>${this._t("editor_pet_load_preset")}</button>`}
          </div>
          ${missing.length && this.hass.user?.is_admin
            ? html`<div class="helpers">
                <p class="hint">${this._t("editor_pet_helpers_hint").replace("{list}", missing.join(", "))}</p>
                <button class="small filled" ?disabled=${this._creating} @click=${() => this._createHelpers()}>${this._t("editor_pet_helpers_create")}</button>
              </div>`
            : nothing}`,
        preset || missing.length > 0,
      )}
      ${this._panel(
        this._t("editor_pet_section_food"),
        "mdi:package-variant-closed",
        html`${this._form(
          {
            food_entity: food.entity ?? "",
            unit: food.unit ?? "",
            unit_entity: food.unit_entity ?? "",
            portion: typeof food.portion === "number" ? food.portion : undefined,
            portion_entity: typeof food.portion === "string" ? food.portion : "",
            auto_decrement: food.auto_decrement !== false,
            low_threshold_days: food.low_threshold_days ?? 5,
            refill_amount: food.refill_amount,
            buy_action: food.buy_action,
          },
          [
            { name: "food_entity", selector: { entity: { domain: ["input_number", "sensor", "number"] } } },
            { name: "unit", selector: { text: {} } },
            { name: "portion", selector: { number: { min: 0, step: 0.01, mode: "box" } } },
            { name: "portion_entity", selector: { entity: { domain: ["input_number"] } } },
            { name: "auto_decrement", selector: { boolean: {} } },
            { name: "low_threshold_days", selector: { number: { min: 0, max: 60, mode: "box" } } },
            { name: "refill_amount", selector: { number: { min: 0, step: 0.01, mode: "box" } } },
            { name: "unit_entity", selector: { entity: { domain: ["input_select", "select"] } } },
            { name: "buy_action", selector: { ui_action: {} } },
          ],
          (e) => {
            const v = e.detail.value as Record<string, unknown>;
            const next: PetFoodConfig & Record<string, unknown> = {
              entity: (v.food_entity as string) || undefined,
              unit: (v.unit as string) || undefined,
              unit_entity: (v.unit_entity as string) || undefined,
              portion: (v.portion_entity as string) || (typeof v.portion === "number" ? v.portion : undefined),
              auto_decrement: v.auto_decrement === false ? false : undefined,
              low_threshold_days: typeof v.low_threshold_days === "number" && v.low_threshold_days !== 5 ? v.low_threshold_days : undefined,
              refill_amount: typeof v.refill_amount === "number" ? v.refill_amount : undefined,
              buy_action: v.buy_action as PetFoodConfig["buy_action"],
            };
            for (const [k, val] of Object.entries(next)) if (val === undefined) delete next[k];
            this._patch({ food: Object.keys(next).length ? next : undefined });
          },
        )}
        ${!food.entity && this.hass.user?.is_admin
          ? html`<button class="small" ?disabled=${this._creating} @click=${() => this._createStock()}>${this._t("editor_pet_stock_create")}</button>`
          : nothing}
        <p class="hint">${this._t("editor_pet_food_hint")}</p>`,
      )}
      ${this._panel(
        this._t("editor_pet_section_devices"),
        "mdi:robot-outline",
        html`${(c.devices ?? []).map((d, i) => this._deviceRow(d, i, resolved))}
          <button class="small" @click=${() => this._writeDevices([...(c.devices ?? []), {}])}>
            ${this._t("editor_pet_device_add")}
          </button>
          <p class="hint">${this._t("editor_pet_devices_hint")}</p>`,
      )}
      ${this._panel(
        this._t("pet_n_title"),
        "mdi:bell-outline",
        html`<m3-pet-panel .hass=${this.hass} .config=${c} .tasks=${resolved} .automationId=${petAutomationId(c, resolved)}></m3-pet-panel>
          <p class="hint">${this._t("editor_pet_notify_hint")}</p>`,
      )}
      ${this._panel(
        this._t("editor_pet_section_look"),
        "mdi:palette-outline",
        this._form(
          {
            show_header: c.show_header !== false,
            collapsible: c.collapsible === true,
            default_collapsed: c.default_collapsed === true,
            scroll_on_expand: c.scroll_on_expand === true,
          },
          [
            { name: "show_header", selector: { boolean: {} } },
            // The chevron sits in the header: no header, nothing to fold with.
            ...(c.show_header !== false ? [{ name: "collapsible", selector: { boolean: {} } }] : []),
            ...(c.show_header !== false && c.collapsible
              ? [
                  { name: "default_collapsed", selector: { boolean: {} } },
                  { name: "scroll_on_expand", selector: { boolean: {} } },
                ]
              : []),
          ],
          (e) => {
            const v = e.detail.value as Record<string, boolean>;
            const folds = v.collapsible && v.show_header;
            this._patch({
              show_header: v.show_header ? undefined : false,
              collapsible: folds ? true : undefined,
              default_collapsed: folds && v.default_collapsed ? true : undefined,
              scroll_on_expand: folds && v.scroll_on_expand ? true : undefined,
            });
          },
        ),
      )}
      ${renderSimpleAppearance({
        hass: this.hass,
        language: this._language,
        config: c,
        defaultRadius: DEFAULT_PET_RADIUS,
        state: this._appearance,
        setState: (state) => (this._appearance = state),
        write: (config) => this._write(config as M3PetCardConfig),
        computeLabel: (schema) => schema.name,
        // Defaults stay out of the YAML: glass is on unless it is turned off.
        onValueChanged: (e: CustomEvent) => {
          const v = e.detail.value as Record<string, unknown>;
          this._patch(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "glass_background" && x === true ? undefined : x])) as Partial<M3PetCardConfig>);
        },
      })}
    </div>`;
  }

  static styles = [
    editorStyles,
    css`
      .rows,
      .slots {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .slots {
        margin-top: 12px;
      }
      .slot-row {
        padding: 8px 0;
        border-top: 1px solid var(--divider-color);
      }
      .drag-handle {
        cursor: grab;
      }
      .row-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 12px;
      }
      .small {
        border: none;
        border-radius: 18px;
        height: 36px;
        padding: 0 16px;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
        background: color-mix(in srgb, var(--primary-color) 16%, transparent);
        color: var(--primary-text-color);
        width: fit-content;
      }
      .small:disabled {
        opacity: 0.5;
        cursor: default;
      }
      .small.filled {
        background: var(--primary-color);
        color: var(--text-primary-color, #fff);
      }
      .remove {
        background: color-mix(in srgb, var(--error-color, #db4437) 14%, transparent);
      }
      .helpers {
        margin-top: 12px;
      }
      .hint {
        margin: 12px 0 0;
        font-size: 13px;
        color: var(--secondary-text-color);
      }
      ha-expansion-panel + ha-expansion-panel {
        margin-top: 8px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-pet-card-editor": M3PetCardEditor;
  }
}
