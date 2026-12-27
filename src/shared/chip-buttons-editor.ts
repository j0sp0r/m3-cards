import { html, type TemplateResult } from "lit";
import { stateKeyLabel } from "./state-labels";
import type { HomeAssistant, ChipButtonConfig } from "../types";
import { CHIP_STATE_COLOR_KEYS } from "../const";
import { localize, type TranslationKey } from "../localize";
import { colorRow, type SchemaEntry } from "./editor-helpers";
import { isSelectDomain } from "./entity-actions";

// Editor building blocks for the shared chip-buttons row (see
// shared/chip-buttons.ts). Mirrors shared/radius-editor.ts's convention: pure
// functions returning SchemaEntry[] + a label map, plus one render function
// for the whole list — a consuming editor mixes these into its own
// <m3-form>/panel layout rather than duplicating the fields.
//
// This is the deliberate UX difference from Bubble Card's sub-buttons editor
// (.claude/docs/NOTES.md): one flat <m3-form> per chip instead of 4-5 nested
// ha-expansion-panels, and explicit Up/Down buttons instead of a Move-Left/
// Right dropdown menu.

export function chipButtonSchema(item?: ChipButtonConfig): SchemaEntry[] {
  return [
    { name: "entity", selector: { entity: {} } },
    { name: "name", selector: { text: {} } },
    { name: "icon", selector: { icon: {} } },
    { name: "color", selector: { color: {} }, look: "color" },
    { name: "inactive_color", selector: { color: {} }, look: "color" },
    { name: "use_entity_color", selector: { boolean: {} } },
    { name: "show_name", selector: { boolean: {} } },
    { name: "show_state", selector: { boolean: {} } },
    { name: "static_color", selector: { boolean: {} } },
    { name: "interactive", selector: { boolean: {} } },
    ...(isSelectDomain(item?.entity?.split(".")[0] ?? "") ? [{ name: "select_menu", selector: { boolean: {} } }] : []),
    { name: "tap_action", selector: { ui_action: {} } },
    { name: "hold_action", selector: { ui_action: {} } },
    { name: "double_tap_action", selector: { ui_action: {} } },
    { name: "hidden", selector: { text: {} } },
  ];
}

export const chipButtonLabelMap: Record<string, TranslationKey> = {
  entity: "editor_entity",
  name: "editor_name",
  icon: "editor_icon",
  color: "editor_chip_buttons_color",
  inactive_color: "editor_chip_buttons_inactive_color",
  show_name: "editor_chip_buttons_show_name",
  use_entity_color: "editor_chip_buttons_use_entity_color",
  show_state: "editor_show_state",
  static_color: "editor_static_color",
  interactive: "editor_chip_buttons_interactive",
  select_menu: "editor_select_menu",
  tap_action: "editor_tap_action",
  hold_action: "editor_hold_action",
  double_tap_action: "editor_double_tap_action",
  hidden: "editor_chip_buttons_hidden",
};

// ha-form shows an unset boolean field as unchecked, but shared/chip-buttons.ts
// treats an unset show_state/interactive as "on" (only an explicit `false`
// turns them off). Without resolving that here the switch renders "off" for
// a brand-new chip while the chip itself still shows the text/stays
// tappable, and toggling it once just writes the "true" it already implied —
// visually a no-op — so it takes an off-then-on to see it move at all.
export function chipButtonFormData(item: ChipButtonConfig): ChipButtonConfig {
  return {
    ...item,
    show_state: item.show_state ?? true,
    static_color: item.static_color ?? false,
    use_entity_color: item.use_entity_color ?? false,
    interactive: item.interactive ?? true,
    show_name: item.show_name ?? true,
  };
}

export interface ChipButtonsListEditorParams {
  hass: HomeAssistant;
  language: string;
  items: ChipButtonConfig[];
  onChange: (items: ChipButtonConfig[]) => void;
  computeLabel: (schema: SchemaEntry) => string;
  addLabel: string;
  removeLabel: string;
  moveUpLabel: string;
  moveDownLabel: string;
  itemLabel: (item: ChipButtonConfig, index: number) => string;
}

export function renderChipButtonsListEditor(params: ChipButtonsListEditorParams): TemplateResult {
  const { hass, language, items, onChange, computeLabel, addLabel, removeLabel, moveUpLabel, moveDownLabel, itemLabel } =
    params;

  const patch = (index: number, value: Partial<ChipButtonConfig>): void => {
    const next = [...items];
    const merged: Record<string, unknown> = { ...next[index], ...value };
    // A field the user cleared is an absent key, not an empty string — the
    // chip's own defaults (e.g. show_state !== false) only apply when the
    // key is missing.
    for (const [k, v] of Object.entries(merged)) {
      if (v === "" || v === undefined || v === null) delete merged[k];
    }
    next[index] = merged as ChipButtonConfig;
    onChange(next);
  };

  const move = (index: number, dir: -1 | 1): void => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const remove = (index: number): void => {
    onChange(items.filter((_, i) => i !== index));
  };

  const add = (): void => {
    onChange([...items, {}]);
  };

  const stateColorChanged = (index: number, key: string, value: string): void => {
    const state_colors = { ...(items[index].state_colors ?? {}) };
    if (value) state_colors[key] = value;
    else delete state_colors[key];
    patch(index, { state_colors: Object.keys(state_colors).length ? state_colors : undefined });
  };

  return html`
    <div class="chip-buttons-list">
      ${items.map(
        (item, index) => html`
          <m3-panel .header=${itemLabel(item, index)}>
            <ha-icon slot="leading-icon" icon=${item.icon || "mdi:gesture-tap-button"}></ha-icon>
            <div class="panel-content">
              <m3-form
                .hass=${hass}
                .data=${chipButtonFormData(item)}
                .schema=${chipButtonSchema(item)}
                .computeLabel=${computeLabel}
                @value-changed=${(ev: CustomEvent) =>
                  patch(index, ev.detail.value as Partial<ChipButtonConfig>)}
              ></m3-form>
              <m3-panel .header=${localize("editor_chip_buttons_state_colors", language)}>
                <ha-icon slot="leading-icon" icon="mdi:format-color-fill"></ha-icon>
                <div class="panel-content">
                  <div class="hint">${localize("editor_chip_buttons_state_colors_helper", language)}</div>
                  ${CHIP_STATE_COLOR_KEYS.map((key) =>
                    colorRow(stateKeyLabel(key, language), item.state_colors?.[key], (v) =>
                      stateColorChanged(index, key, v),
                    ),
                  )}
                </div>
              </m3-panel>
              <div class="chip-buttons-row-actions">
                <button type="button" class="icon-btn"
                  ?disabled=${index === 0}
                  aria-label=${moveUpLabel}
                  @click=${() => move(index, -1)}
                >
                  <ha-icon icon="mdi:arrow-up"></ha-icon>
                </button>
                <button type="button" class="icon-btn"
                  ?disabled=${index === items.length - 1}
                  aria-label=${moveDownLabel}
                  @click=${() => move(index, 1)}
                >
                  <ha-icon icon="mdi:arrow-down"></ha-icon>
                </button>
                <button type="button" class="del-btn" @click=${() => remove(index)}><ha-icon icon="mdi:trash-can-outline"></ha-icon>${removeLabel}</button>
              </div>
            </div>
          </m3-panel>
        `,
      )}
      <button type="button" class="add-btn" @click=${add}><ha-icon icon="mdi:plus"></ha-icon>${addLabel}</button>
    </div>
  `;
}
