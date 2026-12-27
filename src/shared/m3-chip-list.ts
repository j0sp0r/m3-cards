import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { CHIP_STATE_COLOR_KEYS } from "../const";
import { localize, type TranslationKey } from "../localize";
import type { ChipButtonConfig, HomeAssistant } from "../types";
import { withoutUnsetDefaults } from "./action-defaults";
import { chipButtonFormData, chipButtonLabelMap, chipButtonSchema } from "./chip-buttons-editor";
import { defaultEntityAction } from "./entity-actions";
import { applyPatch, type FormField } from "./form-logic";
import "./m3-form";

/** The chips of a card as rows that open: move, remove, and what each one shows and does. */
@customElement("m3-chip-list")
export class M3ChipList extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public items: ChipButtonConfig[] = [];
  @state() private _open = -1;

  private _t(key: TranslationKey): string {
    return localize(key, this.hass?.locale?.language ?? this.hass?.language ?? "en");
  }

  private _set(items: ChipButtonConfig[]): void {
    this.dispatchEvent(new CustomEvent("m3-items", { detail: items }));
  }

  private _name(item: ChipButtonConfig, index: number): string {
    const friendly = item.entity ? (this.hass?.states[item.entity]?.attributes.friendly_name as string | undefined) : undefined;
    return item.name || friendly || item.entity || `#${index + 1}`;
  }

  private _move(index: number, by: 1 | -1): void {
    const next = [...this.items];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    this._open = index + by;
    this._set(next);
  }

  private _fields(item: ChipButtonConfig): FormField[] {
    const domain = item.entity?.split(".")[0] ?? "";
    const actions: Record<string, unknown> = {
      tap_action: defaultEntityAction(domain),
      hold_action: { action: "more-info" },
      double_tap_action: { action: "none" },
    };
    const fields = chipButtonSchema(item).map((f): FormField => {
      const label = this._t(chipButtonLabelMap[f.name] ?? "editor_name");
      if (f.name === "color" || f.name === "inactive_color") return { ...f, label, look: "color", selector: { color: {} } };
      return f.name in actions ? { ...f, label, default: actions[f.name] } : { ...f, label };
    });
    fields.push({
      name: "state_colors",
      selector: { state_colors: {} },
      look: "states",
      keys: CHIP_STATE_COLOR_KEYS,
      label: this._t("editor_chip_buttons_state_colors"),
      helper: this._t("editor_chip_buttons_state_colors_helper"),
    });
    return fields;
  }

  protected render() {
    const items = this.items;
    return html`${items.map((item, i) => {
        const open = this._open === i;
        const fields = open ? this._fields(item) : [];
        const defaults = Object.fromEntries(fields.filter((f) => "default" in f).map((f) => [f.name, f.default]));
        return html`<div class="chip">
          <button type="button" class="row" aria-expanded=${String(open)} @click=${() => (this._open = open ? -1 : i)}>
            <span class="well"><ha-icon icon=${item.icon || "mdi:gesture-tap-button"}></ha-icon></span>
            <span class="name">${this._name(item, i)}</span>
            <span class="arr"><ha-icon icon="mdi:chevron-down" class=${open ? "x" : ""}></ha-icon></span>
          </button>
          ${open
            ? html`<div class="acts">
                  <button type="button" ?disabled=${i === 0} @click=${() => this._move(i, -1)}>
                    <ha-icon icon="mdi:arrow-up"></ha-icon>${this._t("editor_chip_buttons_move_up")}
                  </button>
                  <button type="button" ?disabled=${i === items.length - 1} @click=${() => this._move(i, 1)}>
                    <ha-icon icon="mdi:arrow-down"></ha-icon>${this._t("editor_chip_buttons_move_down")}
                  </button>
                  <button
                    type="button"
                    class="del"
                    @click=${() => {
                      this._open = -1;
                      this._set(items.filter((_, j) => j !== i));
                    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>${this._t("editor_chip_buttons_remove")}
                  </button>
                </div>
                <m3-form
                  .hass=${this.hass}
                  .data=${chipButtonFormData(item)}
                  .schema=${fields}
                  @value-changed=${(e: CustomEvent) => {
                    e.stopPropagation();
                    const patch = withoutUnsetDefaults(e.detail.patch, item, defaults);
                    this._set(items.map((x, j) => (j === i ? applyPatch(item, patch, []) : x)));
                  }}
                ></m3-form>`
            : nothing}
        </div>`;
      })}
      <button
        type="button"
        class="row add"
        @click=${() => {
          this._open = items.length;
          this._set([...items, {}]);
        }}
      >
        <span class="well"><ha-icon icon="mdi:plus"></ha-icon></span><span class="name">${this._t("editor_chip_buttons_add")}</span>
      </button>`;
  }

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      gap: 2px;
      color: var(--primary-text-color);
    }
    .chip {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    button {
      all: unset;
      box-sizing: border-box;
      cursor: pointer;
    }
    button:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
    }
    .row {
      width: 100%;
      min-height: 64px;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px 10px 12px;
      border-radius: 8px;
      background: var(--m3e-seg);
      font-size: 15px;
      font-weight: 500;
    }
    .well {
      flex: none;
      width: 44px;
      height: 44px;
      border-radius: 16px;
      display: grid;
      place-items: center;
      background: color-mix(in srgb, var(--primary-color) 20%, var(--m3e-seg));
      color: var(--primary-color);
      --mdc-icon-size: 22px;
    }
    .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .add {
      color: var(--primary-color);
      font-weight: 600;
    }
    .arr {
      flex: none;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
      color: var(--secondary-text-color);
      --mdc-icon-size: 18px;
    }
    .arr .x {
      transform: rotate(180deg);
    }
    .acts {
      display: flex;
      gap: 2px;
    }
    .acts button {
      flex: 1;
      min-height: 52px;
      padding: 0 4px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      border-radius: 8px;
      background: var(--m3e-seg);
      font-size: 12px;
      font-weight: 500;
      --mdc-icon-size: 18px;
    }
    .acts button[disabled] {
      opacity: 0.4;
      cursor: default;
    }
    .acts .del {
      color: var(--error-color);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-chip-list": M3ChipList;
  }
}
