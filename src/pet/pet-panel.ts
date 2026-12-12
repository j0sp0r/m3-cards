import { LitElement, html, css, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, M3PetCardConfig } from "../types";
import { RADIUS } from "../shared/tokens";
import { localize, type TranslationKey } from "../localize";
import { automationStatus, saveNotifyAutomation, setAutomationEnabled, type NotifyAutomationSpec } from "../shared/notify-editor";
import { showSnackbar } from "../shared/snackbar";
import { feedingCount, parseHm, type ResolvedTask } from "../shared/pet-tasks";
import { readNumber } from "../shared/pet-food";
import {
  DEFAULT_PET_NOTIFY,
  petNotifyAutomation,
  readPetNotifySettings,
  type PetNotifySettings,
  type PetNotifyTexts,
} from "../shared/pet-notify";

// The part of the pet card that folds open under its header: quick settings
// for the values that live in helpers, and the notifications.
//
// The notifications are one automation per card, and the automation is also
// where their settings are kept — a dashboard cannot write its own card
// config, but an administrator can write an automation. So this panel reads
// the automation back, shows its settings, and writes the whole thing again
// on save. The card's editor shows the same panel.

const MINTED_ID = /^m3_[a-z0-9_]+_[a-z0-9]+$/;

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * The automation this card's notifications live in: the one the editor
 * stored, else one named after what the card watches, so a card written in
 * YAML still finds the same automation every time.
 */
export function petAutomationId(cfg: M3PetCardConfig, tasks: ResolvedTask[]): string {
  if (cfg.notify_automation_id && MINTED_ID.test(cfg.notify_automation_id)) return cfg.notify_automation_id;
  const watched = tasks.flatMap((t) => [t.entity ?? "", ...t.slots.map((s) => s.entity ?? "")]).join(",");
  return `m3_pet_${hash(`${cfg.name ?? ""}|${cfg.pet_type ?? "cat"}|${watched}`)}`;
}

/** What the automation is built from; a change means it should be saved again. */
export function petSignature(cfg: M3PetCardConfig, tasks: ResolvedTask[]): string {
  return hash(
    JSON.stringify({
      d: cfg.day_start ?? "",
      n: cfg.name ?? "",
      t: tasks.map((t) => [t.id, t.name, t.type, t.entity, t.slots.map((s) => [s.name, s.offset, s.entity]), t.intervalHours, t.dueAt, t.intervalDays, t.dueText]),
      f: cfg.food ? [cfg.food.entity, cfg.food.portion, cfg.food.low_threshold_days, cfg.food.auto_decrement, cfg.food.unit] : null,
      e: cfg.feedings_entity ?? "",
    }),
  );
}

const TEXT_KEYS: Record<keyof PetNotifyTexts, TranslationKey> = {
  alias: "pet_na_alias",
  description: "pet_na_description",
  feed_due: "pet_na_feed_due",
  slot_due: "pet_na_slot_due",
  ring_due: "pet_na_ring_due",
  ring_due_default: "pet_na_ring_due_default",
  interval_today: "pet_na_interval_today",
  interval_over: "pet_na_interval_over",
  interval_soon: "pet_na_interval_soon",
  food_low: "pet_na_food_low",
  done_feed: "pet_na_done_feed",
  done_task: "pet_na_done_task",
  summary_open: "pet_na_summary_open",
  summary_none: "pet_na_summary_none",
  action_done: "pet_na_action_done",
  action_fed: "pet_na_action_fed",
};

export function petNotifyTexts(language: string): PetNotifyTexts {
  const out = {} as PetNotifyTexts;
  for (const [field, key] of Object.entries(TEXT_KEYS)) out[field as keyof PetNotifyTexts] = localize(key, language);
  return out;
}

interface AutomationConfig {
  variables?: { m3_settings?: unknown; m3_signature?: unknown };
}

type LoadState = "idle" | "loading" | "ready";

@customElement("m3-pet-panel")
export class M3PetPanel extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public config?: M3PetCardConfig;
  @property({ attribute: false }) public tasks: ResolvedTask[] = [];
  @property({ attribute: false }) public automationId = "";
  @property({ attribute: false }) public showQuick = false;
  @property({ attribute: false }) public showNotify = true;

  @state() private _load: LoadState = "idle";
  @state() private _settings: PetNotifySettings = { ...DEFAULT_PET_NOTIFY };
  @state() private _exists = false;
  @state() private _storedSignature = "";
  @state() private _busy = false;
  @state() private _dirty = false;
  private _loadedFor = "";

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _admin(): boolean {
    return !!this.hass?.user?.is_admin;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hass || !this.showNotify || !this._admin || !this.automationId) return;
    if (this._loadedFor !== this.automationId) {
      this._loadedFor = this.automationId;
      void this._fetch();
    }
  }

  private async _fetch(): Promise<void> {
    this._load = "loading";
    try {
      const cfg = await this.hass!.callApi<AutomationConfig>("GET", `config/automation/config/${this.automationId}`);
      this._settings = readPetNotifySettings(cfg?.variables?.m3_settings);
      this._storedSignature = String(cfg?.variables?.m3_signature ?? "");
      this._exists = true;
    } catch {
      // 404: not set up yet. Start from the defaults, with the phones picked.
      this._settings = { ...DEFAULT_PET_NOTIFY, targets: this._services().filter((s) => s.startsWith("mobile_app_")) };
      this._exists = false;
    }
    this._dirty = false;
    this._load = "ready";
  }

  private _services(): string[] {
    return Object.keys(this.hass?.services?.notify ?? {})
      .filter((s) => s !== "send_message" && s !== "notify")
      .sort();
  }

  private _set<K extends keyof PetNotifySettings>(key: K, value: PetNotifySettings[K]): void {
    this._settings = { ...this._settings, [key]: value };
    this._dirty = true;
  }

  private async _users(): Promise<Record<string, string>> {
    try {
      const list = await this.hass!.callWS<Array<{ id: string; name: string; system_generated?: boolean }>>({ type: "config/auth/list" });
      return Object.fromEntries(list.filter((u) => !u.system_generated && u.name).map((u) => [u.id, u.name]));
    } catch {
      return {};
    }
  }

  private async _save(): Promise<void> {
    const hass = this.hass;
    const cfg = this.config;
    if (!hass || !cfg || this._busy) return;
    if (!this._settings.targets.length) {
      showSnackbar({ message: this._t("pet_n_no_targets"), tone: "error" });
      return;
    }
    this._busy = true;
    const feeding = this.tasks.find((t) => t.feeding);
    const signature = petSignature(cfg, this.tasks);
    try {
      const spec = petNotifyAutomation({
        id: this.automationId,
        title: cfg.name ?? localize(`pet_default_name_${cfg.pet_type ?? "cat"}` as TranslationKey, this._language),
        dayStart: cfg.day_start ?? "00:00",
        tasks: this.tasks,
        food: cfg.food?.entity
          ? {
              entity: cfg.food.entity,
              portion: cfg.food.portion ?? 1,
              perDay: Math.max(1, feeding?.slots.length ?? 1),
              perDayEntity: cfg.feedings_entity,
              lowDays: cfg.food.low_threshold_days ?? 5,
              unit: cfg.food.unit ?? String(hass.states[cfg.food.entity]?.attributes.unit_of_measurement ?? ""),
              decrement: cfg.food.auto_decrement !== false,
            }
          : undefined,
        settings: this._settings,
        texts: petNotifyTexts(this._language),
        users: this._settings.done_on ? await this._users() : undefined,
        signature,
      });
      await saveNotifyAutomation(hass, spec as unknown as NotifyAutomationSpec);
      this._exists = true;
      this._storedSignature = signature;
      this._dirty = false;
      showSnackbar({ message: this._t("pet_n_saved") });
    } catch (e) {
      showSnackbar({ message: `${this._t("pet_n_failed")}${e instanceof Error ? `: ${e.message}` : ""}`, tone: "error" });
    } finally {
      this._busy = false;
    }
  }

  private _entityId(): string | undefined {
    return Object.keys(this.hass?.states ?? {}).find(
      (id) => id.startsWith("automation.") && this.hass!.states[id].attributes.id === this.automationId,
    );
  }

  private async _toggleEnabled(on: boolean): Promise<void> {
    if (!this.hass) return;
    try {
      await setAutomationEnabled(this.hass, this.automationId, on);
    } catch {
      showSnackbar({ message: this._t("pet_snack_failed"), tone: "error" });
    }
  }

  private async _test(): Promise<void> {
    const id = this._entityId();
    if (!this.hass || !id) return;
    try {
      await this.hass.callService("automation", "trigger", { skip_condition: true }, { entity_id: id });
    } catch {
      showSnackbar({ message: this._t("pet_snack_failed"), tone: "error" });
    }
  }

  // ---- quick settings -----------------------------------------------------------

  private async _setFeedings(n: number): Promise<void> {
    const id = this.config?.feedings_entity;
    const st = id ? this.hass?.states[id] : undefined;
    if (!this.hass || !id || !st) return;
    try {
      if (id.startsWith("input_number.")) {
        await this.hass.callService("input_number", "set_value", { value: n }, { entity_id: id });
      } else {
        const options = (st.attributes.options as string[] | undefined) ?? [];
        const option = options.find((o) => parseInt(o, 10) === n);
        if (option) await this.hass.callService(id.split(".")[0], "select_option", { option }, { entity_id: id });
      }
    } catch {
      showSnackbar({ message: this._t("pet_snack_failed"), tone: "error" });
    }
  }

  private async _stepPortion(dir: 1 | -1): Promise<void> {
    const id = this.config?.food?.portion;
    if (!this.hass || typeof id !== "string") return;
    const st = this.hass.states[id];
    const value = readNumber(st?.state);
    if (value === undefined) return;
    const step = readNumber(st.attributes.step) ?? 1;
    const min = readNumber(st.attributes.min) ?? 0;
    const max = readNumber(st.attributes.max) ?? Number.MAX_SAFE_INTEGER;
    const next = Math.min(max, Math.max(min, Math.round((value + dir * step) * 1000) / 1000));
    try {
      await this.hass.callService("input_number", "set_value", { value: next }, { entity_id: id });
    } catch {
      showSnackbar({ message: this._t("pet_snack_failed"), tone: "error" });
    }
  }

  private async _setUnit(option: string): Promise<void> {
    const id = this.config?.food?.unit_entity;
    if (!this.hass || !id) return;
    await this.hass.callService(id.split(".")[0], "select_option", { option }, { entity_id: id });
  }

  private _renderQuick(): TemplateResult | typeof nothing {
    const cfg = this.config;
    if (!this.showQuick || !cfg || !this.hass) return nothing;
    const feedSt = cfg.feedings_entity ? this.hass.states[cfg.feedings_entity] : undefined;
    const portionId = typeof cfg.food?.portion === "string" ? cfg.food.portion : undefined;
    const portionSt = portionId ? this.hass.states[portionId] : undefined;
    const unitSt = cfg.food?.unit_entity ? this.hass.states[cfg.food.unit_entity] : undefined;
    if (!feedSt && !portionSt && !unitSt) return nothing;
    const count = feedSt ? feedingCount(feedSt.state) : 1;
    const unitOptions = (unitSt?.attributes.options as string[] | undefined) ?? [];
    return html`<section class="block" aria-label=${this._t("pet_qs_title")}>
      <div class="block-title">${this._t("pet_qs_title")}</div>
      ${feedSt
        ? html`<div class="field">
            <span class="field-label" id="feedings">${this._t("pet_qs_feedings")}</span>
            <div class="segmented" role="radiogroup" aria-labelledby="feedings">
              ${[1, 2, 3].map(
                (n) => html`<button
                  role="radio"
                  aria-checked=${count === n ? "true" : "false"}
                  class=${count === n ? "on" : ""}
                  @click=${() => this._setFeedings(n)}
                >
                  ${count === n ? html`<ha-icon icon="mdi:check"></ha-icon>` : nothing}${n}×
                </button>`,
              )}
            </div>
          </div>`
        : nothing}
      ${portionSt
        ? html`<div class="field">
            <span class="field-label">${this._t("pet_qs_portion")}</span>
            <div class="stepper">
              <button aria-label="−" @click=${() => this._stepPortion(-1)}><ha-icon icon="mdi:minus"></ha-icon></button>
              <span class="stepper-value" aria-live="polite">${portionSt.state} ${String(portionSt.attributes.unit_of_measurement ?? "")}</span>
              <button aria-label="+" @click=${() => this._stepPortion(1)}><ha-icon icon="mdi:plus"></ha-icon></button>
            </div>
          </div>`
        : nothing}
      ${unitSt && unitOptions.length
        ? html`<div class="field">
            <span class="field-label">${this._t("pet_qs_unit")}</span>
            <div class="chips">
              ${unitOptions.map(
                (o) => html`<button class="chip ${unitSt.state === o ? "on" : ""}" aria-pressed=${unitSt.state === o ? "true" : "false"} @click=${() => this._setUnit(o)}>
                  ${o}
                </button>`,
              )}
            </div>
          </div>`
        : nothing}
    </section>`;
  }

  // ---- notifications ----------------------------------------------------------

  private _switch(key: keyof PetNotifySettings, label: string, extra?: TemplateResult): TemplateResult {
    const on = this._settings[key] === true;
    return html`<div class="opt ${on ? "on" : ""}">
      <button class="switch-row" role="switch" aria-checked=${on ? "true" : "false"} @click=${() => this._set(key, !on as never)}>
        <span class="opt-label">${label}</span>
        <span class="switch" aria-hidden="true"><span class="knob"></span></span>
      </button>
      ${on && extra ? html`<div class="opt-extra">${extra}</div>` : nothing}
    </div>`;
  }

  private _number(key: "feeding_delay" | "slots_delay" | "interval_before", label: string, max: number): TemplateResult {
    return html`<label class="inline">
      <span>${label}</span>
      <input
        type="number"
        min="0"
        max=${max}
        inputmode="numeric"
        .value=${String(this._settings[key])}
        @change=${(e: Event) => this._set(key, Math.max(0, Math.min(max, Math.round(Number((e.target as HTMLInputElement).value) || 0))))}
      />
    </label>`;
  }

  private _time(key: "interval_time" | "summary_time" | "quiet_from" | "quiet_to", label: string): TemplateResult {
    return html`<label class="inline">
      <span>${label}</span>
      <input
        type="time"
        .value=${this._settings[key]}
        @change=${(e: Event) => {
          const v = (e.target as HTMLInputElement).value.slice(0, 5);
          if (parseHm(v) !== undefined) this._set(key, v);
        }}
      />
    </label>`;
  }

  private _serviceLabel(service: string): string {
    const id = service.startsWith("mobile_app_") ? service.slice("mobile_app_".length) : service;
    return id.replace(/_/g, " ");
  }

  private _renderNotify(): TemplateResult | typeof nothing {
    if (!this.showNotify || !this.hass) return nothing;
    const title = html`<div class="block-title"><ha-icon icon="mdi:bell-outline"></ha-icon>${this._t("pet_n_title")}</div>`;
    if (!this._admin) return html`<section class="block">${title}<p class="note">${this._t("pet_n_admin")}</p></section>`;
    if (this._load !== "ready") return html`<section class="block">${title}<p class="note">${this._t("pet_n_loading")}</p></section>`;

    const s = this._settings;
    const live = automationStatus(this.hass, this.automationId);
    const tasks = this.tasks;
    const hasOtherSlots = tasks.some((t) => t.type === "slots" && !t.feeding);
    const hasRing = tasks.some((t) => t.type === "ring" && t.entity);
    const hasInterval = tasks.some((t) => t.type === "interval" && t.entity);
    const hasFood = !!this.config?.food?.entity;
    const stale = this._exists && this._storedSignature !== petSignature(this.config!, tasks);
    const services = this._services();
    const statusKey: TranslationKey = !this._exists || live === "missing" ? "pet_n_missing" : live === "on" ? "pet_n_active" : "pet_n_paused";

    return html`<section class="block" aria-label=${this._t("pet_n_title")}>
      <div class="block-head">
        ${title}
        <span class="status ${live === "on" ? "active" : ""}">
          <ha-icon icon=${live === "on" ? "mdi:bell-ring-outline" : "mdi:bell-off-outline"}></ha-icon>${this._t(statusKey)}
        </span>
      </div>
      ${stale ? html`<p class="note warn">${this._t("pet_n_stale")}</p>` : nothing}

      <div class="field">
        <span class="field-label">${this._t("pet_n_targets")}</span>
        <div class="chips">
          ${services.length
            ? services.map((svc) => {
                const on = s.targets.includes(svc);
                return html`<button
                  class="chip ${on ? "on" : ""}"
                  aria-pressed=${on ? "true" : "false"}
                  @click=${() => this._set("targets", on ? s.targets.filter((x) => x !== svc) : [...s.targets, svc])}
                >
                  <ha-icon icon=${on ? "mdi:check" : svc.startsWith("mobile_app_") ? "mdi:cellphone" : "mdi:bell-outline"}></ha-icon>${this._serviceLabel(svc)}
                </button>`;
              })
            : html`<span class="note">${this._t("pet_n_none")}</span>`}
        </div>
      </div>

      <div class="opts">
        ${this._switch("feeding_on", this._t("pet_n_feeding"), this._number("feeding_delay", this._t("pet_n_after"), 720))}
        ${hasOtherSlots ? this._switch("slots_on", this._t("pet_n_slots"), this._number("slots_delay", this._t("pet_n_after"), 720)) : nothing}
        ${hasRing ? this._switch("ring_on", this._t("pet_n_ring")) : nothing}
        ${hasInterval
          ? this._switch(
              "interval_on",
              this._t("pet_n_interval"),
              html`${this._time("interval_time", this._t("pet_n_at"))}${this._number("interval_before", this._t("pet_n_before"), 30)}`,
            )
          : nothing}
        ${hasFood ? this._switch("food_on", this._t("pet_n_food")) : nothing}
        ${this._switch(
          "done_on",
          this._t("pet_n_done"),
          html`<div class="segmented small" role="radiogroup">
            ${(["feeding", "all"] as const).map(
              (v) => html`<button role="radio" aria-checked=${s.done_scope === v ? "true" : "false"} class=${s.done_scope === v ? "on" : ""} @click=${() => this._set("done_scope", v)}>
                ${this._t(v === "feeding" ? "pet_n_done_feeding" : "pet_n_done_all")}
              </button>`,
            )}
          </div>`,
        )}
        ${this._switch("summary_on", this._t("pet_n_summary"), this._time("summary_time", this._t("pet_n_at")))}
        ${this._switch("quiet_on", this._t("pet_n_quiet"), html`${this._time("quiet_from", this._t("pet_n_from"))}${this._time("quiet_to", this._t("pet_n_to"))}`)}
        ${this._switch("actions_on", this._t("pet_n_actions"))}
      </div>

      <div class="actions">
        ${this._exists && live !== "missing"
          ? html`<button class="btn" @click=${() => this._toggleEnabled(live !== "on")}>
                <ha-icon icon=${live === "on" ? "mdi:pause" : "mdi:play"}></ha-icon>${this._t(live === "on" ? "pet_n_pause" : "pet_n_resume")}
              </button>
              <button class="btn" @click=${() => this._test()}><ha-icon icon="mdi:send-outline"></ha-icon>${this._t("pet_n_test")}</button>`
          : nothing}
        <button class="btn filled" ?disabled=${this._busy || (this._exists && !this._dirty && !stale)} @click=${() => this._save()}>
          <ha-icon icon="mdi:content-save-outline"></ha-icon>${this._t(this._exists ? "pet_n_save" : "pet_n_create")}
        </button>
      </div>
    </section>`;
  }

  protected render() {
    const quick = this._renderQuick();
    const notify = this._renderNotify();
    if (quick === nothing && notify === nothing) return nothing;
    return html`<div class="panel">${quick}${notify}</div>`;
  }

  static styles = css`
    :host {
      display: block;
      --pp-accent: var(--pc-accent, var(--primary-color));
      --pp-ink: var(--pc-accent-ink, var(--text-primary-color, #fff));
      --pp-text: var(--m3p-text, var(--primary-text-color));
      --pp-muted: var(--m3p-secondary-text, var(--secondary-text-color));
    }
    .panel {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 16px;
      border-radius: ${RADIUS.row + 4}px;
      background: color-mix(in srgb, var(--pp-accent) 10%, transparent);
      animation: open 0.35s cubic-bezier(0.2, 0, 0, 1);
    }
    @keyframes open {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: none; }
    }
    .block {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .block + .block {
      padding-top: 16px;
      border-top: 1px solid color-mix(in srgb, var(--pp-text) 10%, transparent);
    }
    .block-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .block-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
      font-weight: 600;
      --mdc-icon-size: 18px;
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: var(--pp-muted);
      --mdc-icon-size: 16px;
    }
    .status.active {
      color: var(--pc-accent-text, var(--pp-accent));
    }
    .note {
      margin: 0;
      font-size: 12px;
      color: var(--pp-muted);
    }
    .note.warn {
      color: var(--pc-warn-text, var(--warning-color));
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .field-label {
      font-size: 12px;
      color: var(--pp-muted);
    }
    button {
      font: inherit;
      color: inherit;
      cursor: pointer;
      border: none;
      background: none;
      -webkit-tap-highlight-color: transparent;
    }
    button:focus-visible,
    input:focus-visible {
      outline: 2px solid var(--pp-accent);
      outline-offset: 2px;
    }
    button:disabled {
      opacity: 0.5;
      cursor: default;
    }
    ha-icon {
      display: flex;
      width: var(--mdc-icon-size, 24px);
      height: var(--mdc-icon-size, 24px);
    }
    .segmented {
      display: flex;
      border-radius: 20px;
      border: 1px solid color-mix(in srgb, var(--pp-text) 25%, transparent);
      overflow: hidden;
      height: 40px;
    }
    .segmented.small {
      height: 32px;
      width: fit-content;
    }
    .segmented button {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 0 12px;
      font-size: 14px;
      font-weight: 500;
      --mdc-icon-size: 16px;
      transition: background-color 0.2s ease;
    }
    .segmented.small button {
      font-size: 12px;
    }
    .segmented button + button {
      border-left: 1px solid color-mix(in srgb, var(--pp-text) 25%, transparent);
    }
    .segmented button.on {
      background: color-mix(in srgb, var(--pp-accent) 32%, transparent);
    }
    .stepper {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .stepper button {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: color-mix(in srgb, var(--pp-text) 8%, transparent);
      --mdc-icon-size: 18px;
    }
    .stepper-value {
      min-width: 72px;
      text-align: center;
      font-size: 15px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 32px;
      padding: 0 12px;
      border-radius: ${RADIUS.chip}px;
      border: 1px solid color-mix(in srgb, var(--pp-text) 25%, transparent);
      font-size: 13px;
      text-transform: capitalize;
      --mdc-icon-size: 16px;
    }
    .chip.on {
      border-color: transparent;
      background: color-mix(in srgb, var(--pp-accent) 32%, transparent);
    }
    .opts {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .opt {
      display: flex;
      flex-direction: column;
      border-radius: 12px;
    }
    .switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
      padding: 4px 0;
      text-align: left;
    }
    .opt-label {
      font-size: 14px;
    }
    .switch {
      flex: none;
      position: relative;
      width: 44px;
      height: 26px;
      border-radius: 13px;
      background: color-mix(in srgb, var(--pp-text) 18%, transparent);
      transition: background-color 0.2s ease;
    }
    .knob {
      position: absolute;
      top: 5px;
      left: 5px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: var(--pp-muted);
      transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), width 0.2s ease, background-color 0.2s ease;
    }
    .opt.on .switch {
      background: var(--pp-accent);
    }
    .opt.on .knob {
      top: 3px;
      width: 20px;
      height: 20px;
      transform: translateX(16px);
      background: var(--pp-ink);
    }
    .opt-extra {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      padding: 0 0 8px;
    }
    .inline {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--pp-muted);
    }
    .inline input {
      height: 32px;
      padding: 0 8px;
      border-radius: 10px;
      border: 1px solid color-mix(in srgb, var(--pp-text) 25%, transparent);
      background: transparent;
      color: var(--pp-text);
      font: inherit;
      font-size: 14px;
      color-scheme: light dark;
    }
    .inline input[type="number"] {
      width: 64px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 40px;
      padding: 0 16px;
      border-radius: 20px;
      background: color-mix(in srgb, var(--pp-text) 8%, transparent);
      font-size: 14px;
      font-weight: 500;
      --mdc-icon-size: 18px;
    }
    .btn.filled {
      background: var(--pp-accent);
      color: var(--pp-ink);
    }
    @media (prefers-reduced-motion: reduce) {
      .panel {
        animation: none;
      }
      .knob,
      .switch,
      .segmented button {
        transition: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-pet-panel": M3PetPanel;
  }
}
