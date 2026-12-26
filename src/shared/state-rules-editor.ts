import { css, html, type TemplateResult } from "lit";
import type { HomeAssistant, StatusRule } from "../types";
import type { TranslationKey } from "../localize";
import { colorRow, type SchemaEntry } from "./editor-helpers";

// The editor for a list of state rules (`StatusRule`): a condition picker, the
// condition's field, then label, icon and colour. Written for the appliance
// card's status rules and its chips; the cover card's icon rules use it too, so
// it lives here rather than being copied into a second editor that drifts.

/** Which single condition a rule carries, derived from the keys it has. */
export type ConditionKind = "value" | "regex" | "above" | "below" | "else";

const CONDITION_KEYS: Record<Exclude<ConditionKind, "else">, keyof StatusRule> = {
  value: "value",
  regex: "regex",
  above: "above",
  below: "below",
};

const LABELS: Record<string, TranslationKey> = {
  value: "editor_status_rule_value",
  regex: "editor_status_rule_regex",
  above: "editor_status_rule_above",
  below: "editor_status_rule_below",
  label: "editor_appliance_label",
  icon: "editor_icon",
};

export interface StateRulesEditorParams {
  hass: HomeAssistant | undefined;
  rules: StatusRule[];
  onChange: (rules: StatusRule[]) => void;
  t: (key: TranslationKey) => string;
  /** The hint above the list. Defaults to the appliance card's. */
  hint?: TranslationKey;
  /** Whether a rule can rename the state. Off where nothing shows a label. */
  withLabel?: boolean;
  /** Whether a rule can set an icon. Off where only the color changes. */
  withIcon?: boolean;
}

export function conditionKind(rule: StatusRule): ConditionKind {
  for (const kind of ["value", "regex", "above", "below"] as const) {
    if (rule[CONDITION_KEYS[kind]] !== undefined) return kind;
  }
  return "else";
}

/** Drops blanks a cleared field left behind, so the rule loses the key. */
function pruned<T extends object>(value: T): T {
  const out = { ...value } as Record<string, unknown>;
  for (const [k, v] of Object.entries(out)) {
    if (v === "" || v === undefined || v === null) delete out[k];
  }
  return out as T;
}

function ruleSchema(kind: ConditionKind, withLabel: boolean, withIcon: boolean): SchemaEntry[] {
  const condition: SchemaEntry[] =
    kind === "value" || kind === "regex"
      ? [{ name: kind, selector: { text: {} } }]
      : kind === "above" || kind === "below"
        ? [{ name: kind, selector: { number: { mode: "box", step: "any" } } }]
        : [];
  return [
    ...condition,
    ...(withLabel ? [{ name: "label", selector: { text: {} } }] : []),
    ...(withIcon ? [{ name: "icon", selector: { icon: {} } }] : []),
  ];
}

export function renderStateRulesEditor(p: StateRulesEditorParams): TemplateResult {
  const { rules, onChange, t } = p;
  const withLabel = p.withLabel !== false;
  const computeLabel = (schema: SchemaEntry): string => {
    const key = LABELS[schema.name];
    return key ? t(key) : schema.name;
  };
  const setCondition = (index: number, kind: ConditionKind): void => {
    const next = [...rules];
    const rule: Record<string, unknown> = { ...next[index] };
    // Exactly one condition key survives a switch. Leaving the old one behind
    // would make the rule match on something the editor no longer shows.
    for (const key of Object.values(CONDITION_KEYS)) delete rule[key];
    if (kind === "value" || kind === "regex") rule[kind] = "";
    else if (kind !== "else") rule[kind] = 0;
    next[index] = rule as StatusRule;
    onChange(next);
  };

  return html`
    <div class="hint">${t(p.hint ?? "editor_appliance_states_hint")}</div>
    ${rules.map((rule, index) => {
      const kind = conditionKind(rule);
      return html`
        <div class="rule-block">
          <ha-select
            .label=${t("editor_status_rule_condition")}
            .value=${kind}
            naturalMenuWidth
            @selected=${(ev: Event) =>
              setCondition(index, (ev.target as HTMLSelectElement).value as ConditionKind)}
            @closed=${(ev: Event) => ev.stopPropagation()}
          >
            <mwc-list-item value="value">${t("editor_status_rule_value")}</mwc-list-item>
            <mwc-list-item value="regex">${t("editor_status_rule_regex")}</mwc-list-item>
            <mwc-list-item value="above">${t("editor_status_rule_above")}</mwc-list-item>
            <mwc-list-item value="below">${t("editor_status_rule_below")}</mwc-list-item>
            <mwc-list-item value="else">${t("editor_status_preset_none")}</mwc-list-item>
          </ha-select>
          <ha-form
            .hass=${p.hass}
            .data=${rule}
            .schema=${ruleSchema(kind, withLabel, p.withIcon !== false)}
            .computeLabel=${computeLabel}
            @value-changed=${(ev: CustomEvent) => {
              ev.stopPropagation();
              const next = [...rules];
              next[index] = pruned({
                ...next[index],
                ...(ev.detail.value as Record<string, unknown>),
              }) as StatusRule;
              onChange(next);
            }}
          ></ha-form>
          ${colorRow(t("editor_mode_color"), rule.color, (v) => {
            const next = [...rules];
            const { color: _drop, ...rest } = next[index];
            next[index] = v ? { ...rest, color: v } : (rest as StatusRule);
            onChange(next);
          })}
          <ha-button class="remove" @click=${() => onChange(rules.filter((_, i) => i !== index))}
            >${t("editor_appliance_remove")}</ha-button
          >
        </div>
      `;
    })}
    <ha-button raised @click=${() => onChange([...rules, { value: "" }])}
      >${t("editor_status_add_rule")}</ha-button
    >
  `;
}

export const stateRulesEditorStyles = css`
  .rule-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border: 1px dashed rgba(127, 127, 127, 0.3);
    border-radius: 12px;
  }
  .rule-block ha-select {
    width: 100%;
  }
  .rule-block .remove {
    align-self: flex-end;
    --mdc-theme-primary: var(--error-color, #e57368);
  }
`;
