import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HaActionConfig, HomeAssistant, InboxActionConfig, InboxRuleConfig, LovelaceCardEditor, M3InboxCardConfig } from "./types";
import { DEFAULT_INBOX_MAX_ITEMS, DEFAULT_INBOX_RADIUS } from "./const";
import { localize, type TranslationKey } from "./localize";
import { initAppearanceState, renderSimpleAppearance, type AppearanceState } from "./shared/appearance-editor";
import { COMPACT_SIZE_LABELS, compactSizeData, compactSizeSchema, dropCompactSizeDefaults } from "./shared/compact-size-editor";
import { colorRow, editorStyles, fireEvent, type SchemaEntry } from "./shared/editor-helpers";
import { keepOthers } from "./shared/form-logic";
import type { InboxCondition } from "./shared/inbox";
import { numericState } from "./shared/state-rules";

type Data = Record<string, unknown>;
type Op = "is" | "not" | "above" | "below";
type Leaf = Extract<InboxCondition, { entity: string }>;

const MAX_ACTIONS = 2;
const COLORS: [keyof M3InboxCardConfig & string, TranslationKey][] = [
  ["accent_color", "editor_todo_accent_color"],
  ["text_color", "editor_progress_text_color"],
  ["secondary_text_color", "editor_progress_secondary_text_color"],
  ["card_background", "editor_progress_card_background"],
];

/** A condition the form can show: one entity, one comparison. */
function readLeaf(c: InboxCondition): { entity: string; op: Op; value: string } | undefined {
  if (!c || typeof c !== "object" || "conditions" in c) return undefined;
  if (c.condition === "numeric_state") {
    if (c.above !== undefined && c.below !== undefined) return undefined;
    return { entity: c.entity ?? "", op: c.below !== undefined ? "below" : "above", value: String(c.above ?? c.below ?? "") };
  }
  const { state: is, state_not: not } = c as { state?: string | string[]; state_not?: string | string[] };
  if (Array.isArray(is) || Array.isArray(not) || (is !== undefined && not !== undefined)) return undefined;
  return { entity: c.entity ?? "", op: not !== undefined ? "not" : "is", value: String(not ?? is ?? "") };
}

function writeLeaf(v: { entity: string; op: Op; value: string }): Leaf {
  if (v.op === "above" || v.op === "below") return { condition: "numeric_state", entity: v.entity, [v.op]: numericState(v.value) ?? v.value } as Leaf;
  return { condition: "state", entity: v.entity, [v.op === "not" ? "state_not" : "state"]: v.value } as Leaf;
}

@customElement("m3-inbox-card-editor")
export class M3InboxCardEditor extends LitElement implements LovelaceCardEditor<M3InboxCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3InboxCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3InboxCardConfig): void {
    this._appearance = initAppearanceState(config, DEFAULT_INBOX_RADIUS);
    this._config = config;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(next: M3InboxCardConfig): void {
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  private _label = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      name: "editor_name",
      icon: "editor_icon",
      notifications: "editor_inbox_show_notifications",
      notifications_exclude: "editor_inbox_exclude",
      layout: "editor_inbox_layout",
      max_items: "editor_active_max_items",
      open_first: "editor_inbox_open_first",
      when_empty: "editor_inbox_when_empty",
      show_header: "editor_inbox_header",
      show_clear_all: "editor_inbox_show_clear_all",
      swipe: "editor_inbox_swipe",
      title: "editor_inbox_rule_title",
      text: "editor_inbox_rule_text",
      level: "editor_inbox_level",
      color: "editor_active_color",
      for: "editor_inbox_for",
      entity: "editor_entity",
      op: "editor_inbox_op",
      value: "editor_inbox_value",
      tap_action: "editor_tap_action",
      glass_background: "editor_glass_background",
      ...COMPACT_SIZE_LABELS,
    };
    const key = labels[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _form(schema: SchemaEntry[], data: Data, onChange: (value: Data) => void) {
    return html`<m3-form
      .hass=${this.hass}
      .data=${data}
      .schema=${schema}
      .computeLabel=${this._label}
      @value-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        onChange(ev.detail.value as Data);
      }}
    ></m3-form>`;
  }

  private _select(name: string, options: [string, TranslationKey][]): SchemaEntry {
    return { name, selector: { select: { mode: "dropdown", options: options.map(([value, key]) => ({ value, label: this._t(key) })) } } };
  }

  /** Writes the changed fields, and drops what is empty or the default. */
  private _patch(value: Data, defaults: Data = {}): void {
    const next: Data = { ...this._config, ...value };
    for (const key of Object.keys(value)) {
      const v = next[key];
      if (v === undefined || v === null || v === "" || v === defaults[key] || (Array.isArray(v) && !v.length)) delete next[key];
    }
    dropCompactSizeDefaults(next);
    this._emit(next as unknown as M3InboxCardConfig);
  }

  // ---- the notices ------------------------------------------------------------

  private _setRules(rules: InboxRuleConfig[]): void {
    this._patch({ rules });
  }

  private _setRule(index: number, value: Partial<InboxRuleConfig>): void {
    const rules = [...(this._config?.rules ?? [])];
    const next: Data = { ...rules[index], ...value };
    for (const [k, v] of Object.entries(next)) if (k !== "title" && (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length))) delete next[k];
    if (!next.for) delete next.for;
    if (next.level === "warning") delete next.level;
    rules[index] = { ...next, title: (next.title as string | undefined) ?? "" } as InboxRuleConfig;
    this._setRules(rules);
  }

  private _remove(label: string, onClick: () => void) {
    return html`<button class="remove-btn" aria-label=${`${this._t("editor_sb_remove")}: ${label}`} @click=${onClick}><ha-icon icon="mdi:close"></ha-icon></button>`;
  }

  private _add(key: TranslationKey, onClick: () => void) {
    return html`<button class="add-btn" @click=${onClick}><ha-icon icon="mdi:plus"></ha-icon>${this._t(key)}</button>`;
  }

  /** What the entity can be, in words; anything else may be typed. */
  private _states(entity: string, value: string): { value: string; label: string }[] {
    const st = this.hass?.states[entity];
    const domain = entity.split(".")[0];
    const options = (st?.attributes as { options?: unknown } | undefined)?.options;
    const known = Array.isArray(options)
      ? (options as string[])
      : ["binary_sensor", "switch", "light", "input_boolean", "fan"].includes(domain)
        ? ["on", "off"]
        : domain === "cover"
          ? ["open", "closed"]
          : domain === "lock"
            ? ["locked", "unlocked"]
            : ["person", "device_tracker"].includes(domain)
              ? ["home", "not_home"]
              : [];
    return [...new Set([...known, ...(st ? [st.state] : []), value])].filter(Boolean).map((v) => {
      const words = st ? this.hass?.formatEntityState?.(st, v) : undefined;
      return { value: v, label: words && words !== v ? `${words} (${v})` : v };
    });
  }

  private _renderCondition(rule: InboxRuleConfig, index: number, c: InboxCondition, at: number) {
    const all = rule.conditions ?? [];
    const drop = this._remove(this._t("editor_inbox_conditions"), () => this._setRule(index, { conditions: all.filter((_, i) => i !== at) }));
    const leaf = readLeaf(c);
    if (!leaf) return html`<div class="chip-row"><p class="hint">${this._t("editor_inbox_condition_yaml")}</p>${drop}</div>`;
    const number = leaf.op === "above" || leaf.op === "below";
    return html`<div class="chip-row">
      ${this._form(
        [
          { name: "entity", required: true, selector: { entity: {} } },
          this._select("op", [["is", "editor_inbox_op_is"], ["not", "editor_inbox_op_not"], ["above", "editor_inbox_op_above"], ["below", "editor_inbox_op_below"]]),
          { name: "value", selector: number ? { text: {} } : { select: { mode: "dropdown", custom_value: true, options: this._states(leaf.entity, leaf.value) } } },
        ],
        leaf,
        (v) => {
          const next = { entity: String(v.entity ?? ""), op: (v.op as Op) ?? "is", value: String(v.value ?? "") };
          // A state is no limit, and the other way round.
          const was = number;
          const is = next.op === "above" || next.op === "below";
          if (was !== is && next.value === leaf.value) next.value = is ? "" : (this.hass?.states[next.entity]?.state ?? "");
          this._setRule(index, { conditions: all.map((x, i) => (i === at ? writeLeaf(next) : x)) });
        },
      )}
      ${drop}
    </div>`;
  }

  private _renderAction(rule: InboxRuleConfig, index: number, action: InboxActionConfig, at: number) {
    const all = rule.actions ?? [];
    return html`<div class="chip-row">
      ${this._form(
        [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
          { name: "tap_action", selector: { ui_action: {} } },
        ],
        { name: action.name ?? "", icon: action.icon ?? "", tap_action: action.tap_action },
        (v) => {
          const next = { ...(v.name ? { name: v.name } : {}), ...(v.icon ? { icon: v.icon } : {}), tap_action: (v.tap_action as HaActionConfig | undefined) ?? { action: "none" } };
          this._setRule(index, { actions: all.map((x, i) => (i === at ? (keepOthers(x, next, ["name", "icon", "tap_action"]) as InboxActionConfig) : x)) });
        },
      )}
      ${this._remove(action.name || this._t("editor_inbox_actions"), () => this._setRule(index, { actions: all.filter((_, i) => i !== at) }))}
    </div>`;
  }

  private _renderRule(rule: InboxRuleConfig, index: number) {
    const rules = this._config?.rules ?? [];
    const conditions = rule.conditions ?? [];
    const actions = rule.actions ?? [];
    return html`<m3-panel .header=${rule.title || this._t("inbox_rule")}>
      <div class="panel">
        ${this._form(
          [
            { name: "title", required: true, selector: { text: {} } },
            { name: "text", selector: { text: { multiline: true } } },
            this._select("level", [["critical", "inbox_critical"], ["warning", "inbox_warning"], ["info", "editor_inbox_level_info"]]),
            { name: "icon", selector: { icon: {} } },
            { name: "color", selector: { color: {} }, look: "color" },
            { name: "for", selector: { number: { min: 0, max: 1440, step: 1, mode: "box", unit_of_measurement: "min" } } },
          ],
          { title: rule.title ?? "", text: rule.text ?? "", level: rule.level ?? "warning", icon: rule.icon ?? "", color: rule.color, for: rule.for ?? 0 },
          (v) => this._setRule(index, v as Partial<InboxRuleConfig>),
        )}
        <div class="sub-heading">${this._t("editor_inbox_conditions")}</div>
        ${conditions.map((c, i) => this._renderCondition(rule, index, c, i))}
        ${this._add("editor_inbox_condition_add", () => this._setRule(index, { conditions: [...conditions, { condition: "state", entity: "", state: "on" }] }))}
        <div class="sub-heading">${this._t("editor_inbox_actions")}</div>
        ${actions.map((a, i) => this._renderAction(rule, index, a, i))}
        ${actions.length < MAX_ACTIONS
          ? this._add("editor_inbox_action_add", () => this._setRule(index, { actions: [...actions, { tap_action: { action: "perform-action" } }] }))
          : nothing}
        <button class="add-btn" @click=${() => this._setRules(rules.filter((_, i) => i !== index))}>
          <ha-icon icon="mdi:delete-outline"></ha-icon>${this._t("editor_sb_remove")}
        </button>
      </div>
    </m3-panel>`;
  }

  // ---- render -----------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const rules = c.rules ?? [];
    const layout = c.layout ?? "groups";
    const openFirst = layout === "list" ? "urgent" : "never";
    const header = c.show_header === true ? "always" : c.show_header === false ? "never" : "auto";
    const panel = (key: TranslationKey, icon: string, body: unknown, expanded = false) => html`
      <m3-panel .header=${this._t(key)} ?expanded=${expanded}><ha-icon slot="leading-icon" icon=${icon}></ha-icon><div class="panel">${body}</div></m3-panel>
    `;
    return html`
      <m3-frame>
        ${panel(
          "editor_inbox_rules",
          "mdi:format-list-checks",
          html`
            <p class="hint">${this._t("editor_inbox_rules_hint")}</p>
            ${rules.map((r, i) => this._renderRule(r, i))}
            ${this._add("editor_inbox_rule_add", () => this._setRules([...rules, { title: "", conditions: [{ condition: "state", entity: "", state: "on" }] }]))}
          `,
          true,
        )}
        ${panel(
          "editor_inbox_notifications",
          "mdi:bell-outline",
          html`
            ${this._form(
              [
                { name: "notifications", selector: { boolean: {} } },
                ...(c.notifications === false ? [] : [{ name: "notifications_exclude", selector: { select: { multiple: true, custom_value: true, options: c.notifications_exclude ?? [] } } }]),
              ],
              { notifications: c.notifications ?? true, notifications_exclude: c.notifications_exclude ?? [] },
              (v) => this._patch(v, { notifications: true }),
            )}
            ${c.notifications === false ? nothing : html`<p class="hint">${this._t("editor_inbox_exclude_hint")} ${this._t("editor_inbox_delete_hint")}</p>`}
          `,
        )}
        ${panel(
          "editor_active_display",
          "mdi:view-dashboard-outline",
          this._form(
            [
              { name: "name", selector: { text: {} } },
              { name: "icon", selector: { icon: {} } },
              ...compactSizeSchema(c, (k) => this._t(k), true),
              this._select("layout", [["groups", "editor_inbox_layout_groups"], ["list", "editor_inbox_layout_list"], ["stack", "editor_inbox_layout_stack"]]),
              ...(layout === "stack"
                ? []
                : [
                    { name: "max_items", selector: { number: { min: 1, max: 20, step: 1, mode: "box" } } },
                    this._select("open_first", [["urgent", "editor_inbox_open_urgent"], ["always", "editor_inbox_open_always"], ["never", "editor_inbox_open_never"]]),
                  ]),
              this._select("when_empty", [["hide", "editor_active_empty_hide"], ["row", "editor_inbox_empty_row"]]),
              this._select("show_header", [["auto", "editor_inbox_header_auto"], ["always", "editor_inbox_header_always"], ["never", "editor_inbox_header_never"]]),
              { name: "show_clear_all", selector: { boolean: {} } },
              { name: "swipe", selector: { boolean: {} } },
            ],
            {
              name: c.name ?? "",
              icon: c.icon ?? "",
              ...compactSizeData(c),
              layout,
              max_items: c.max_items ?? DEFAULT_INBOX_MAX_ITEMS,
              open_first: c.open_first ?? openFirst,
              when_empty: c.when_empty ?? "hide",
              show_header: header,
              show_clear_all: c.show_clear_all ?? true,
              swipe: c.swipe ?? true,
            },
            (v) =>
              this._patch(
                { ...v, show_header: v.show_header === "always" ? true : v.show_header === "never" ? false : undefined },
                { max_items: DEFAULT_INBOX_MAX_ITEMS, layout: "groups", open_first: openFirst, when_empty: "hide", show_clear_all: true, swipe: true },
              ),
          ),
        )}
        ${panel(
          "editor_progress_colors",
          "mdi:palette-outline",
          COLORS.map(([field, key]) => colorRow(this._t(key), c[field] as string | undefined, (v) => this._patch({ [field]: v }), { key: field })),
        )}
        ${renderSimpleAppearance({
          hass: this.hass,
          language: this._language,
          config: c,
          defaultRadius: DEFAULT_INBOX_RADIUS,
          state: this._appearance,
          setState: (s) => (this._appearance = s),
          write: (config) => this._emit(config as unknown as M3InboxCardConfig),
          computeLabel: this._label,
          onValueChanged: (ev: CustomEvent) => this._emit({ ...this._config!, ...(ev.detail.value as Partial<M3InboxCardConfig>) }),
        })}
      </m3-frame>
    `;
  }

  static styles = [editorStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-inbox-card-editor": M3InboxCardEditor;
  }
}
