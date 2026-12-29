import { html, css } from "lit";
import { stampVersion } from "./config-migration";
import type { TranslationKey } from "../localize";
import "./m3-frame";
import "./m3-switch";

export interface SchemaEntry {
  name: string;
  selector: Record<string, unknown>;
  required?: boolean;
  default?: unknown;
  /** How m3-form draws it, where the selector alone does not say. */
  look?: "color" | "fill" | "shape" | "radius" | "corners" | "states";
}

// The version stamp belongs on the way out of an editor, because that is the
// only path that writes a config back to the dashboard. Stamping in a card's
// setConfig — as this used to — only ever touched the in-memory copy and never
// reached stored YAML, so no config ever carried the field.
function stampConfigDetail(detail: unknown): unknown {
  if (!detail || typeof detail !== "object") return detail;
  const d = detail as { config?: unknown };
  if (!d.config || typeof d.config !== "object") return detail;
  return { ...d, config: stampVersion(d.config as { card_version?: string }) };
}

export function fireEvent(node: HTMLElement, type: string, detail: unknown): void {
  const event = new CustomEvent(type, {
    detail: type === "config-changed" ? stampConfigDetail(detail) : detail,
    bubbles: true,
    composed: true,
  });
  node.dispatchEvent(event);
}

export interface ColorOpacityOption {
  label: string;
  value: number | undefined;
  defaultValue: number;
  onChange: (value: number) => void;
}

/** `key` is what the search finds the row by, `css` the colour the card uses while none is set. */
export interface ColorRowOptions extends Partial<ColorOpacityOption> {
  key?: string;
  css?: string;
}

// A standalone 0-100 intensity slider, used either on its own (e.g. one
// slider governing several background-tint sites at once) or embedded in
// colorRow via its `opacity` option (a slider tied to one specific color).
export function opacityRow(
  label: string,
  value: number | undefined,
  defaultValue: number,
  onChange: (value: number) => void,
) {
  return html`<m3-form
    .data=${{ [OPACITY]: value ?? defaultValue }}
    .schema=${[{ name: OPACITY, selector: { number: { min: 0, max: 100, step: 1, mode: "slider", unit_of_measurement: "%" } }, default: defaultValue, label }]}
    @value-changed=${(e: CustomEvent) => {
      e.stopPropagation();
      onChange((e.detail.value as Record<string, number>)[OPACITY]);
    }}
  ></m3-form>`;
}

// A colour: named ones to tap, any other as text or from the browser's picker
// (ha-form has nothing that takes HA's colour names, hex and CSS alike). An
// emptied field comes as "". Pass `opacity` when the colour is used as a
// `color-mix(...)` background somewhere in the card, for a slider beside it.
export function colorRow(
  label: string,
  value: string | undefined,
  onChange: (value: string) => void,
  options: ColorRowOptions = {},
) {
  const opacity = options.onChange ? (options as ColorOpacityOption) : undefined;
  return html`<m3-form
    .data=${{ [COLOR]: value, ...(opacity ? { [OPACITY]: opacity.value } : {}) }}
    .schema=${[
      {
        name: COLOR,
        selector: { color: { css: options.css, ...(opacity ? { opacity: opacity.defaultValue } : {}) } },
        look: "color",
        keys: [...(opacity ? [OPACITY] : []), ...(options.key ? [options.key] : [])],
        label,
      },
    ]}
    @value-changed=${(e: CustomEvent) => {
      e.stopPropagation();
      const patch = e.detail.patch as Record<string, unknown>;
      if (COLOR in patch) onChange((patch[COLOR] as string | undefined) ?? "");
      if (opacity && OPACITY in patch) opacity.onChange((patch[OPACITY] as number | undefined) ?? opacity.defaultValue);
    }}
  ></m3-form>`;
}

/** Names the two helpers use for themselves; the editor's own keys stay out of it. */
const COLOR = "color-row";
const OPACITY = "opacity-row";

/** One line of text that is no option of its own: thresholds, JSON, a new reading. */
export function textRow(
  label: string,
  value: string,
  onChange: (value: string) => void,
  options: { placeholder?: string; lazy?: boolean; type?: "text" | "number"; key?: string } = {},
) {
  return html`<m3-form
    .data=${{ "text-row": value }}
    .schema=${[{ name: "text-row", selector: { text: options }, label, keys: options.key ? [options.key] : [] }]}
    @value-changed=${(e: CustomEvent) => {
      e.stopPropagation();
      onChange((e.detail.patch as Record<string, string | undefined>)["text-row"] ?? "");
    }}
  ></m3-form>`;
}

/** A choice that is no option of its own, such as what a rule compares. */
export function choiceRow(label: string, value: string, options: { value: string; label: string }[], onChange: (value: string) => void) {
  return html`<m3-form
    .data=${{ "choice-row": value }}
    .schema=${[{ name: "choice-row", selector: { select: { options } }, label }]}
    @value-changed=${(e: CustomEvent) => {
      e.stopPropagation();
      onChange((e.detail.patch as Record<string, string>)["choice-row"]);
    }}
  ></m3-form>`;
}

// A comma-separated free-text list field (e.g. status-mapping values).
export function listRow(
  label: string,
  values: string[],
  onChange: (values: string[]) => void,
  key?: string,
) {
  return html`<m3-form
    .data=${{ "list-row": values.join(", ") }}
    .schema=${[{ name: "list-row", selector: { text: { lazy: true } }, label, keys: key ? [key] : [] }]}
    @value-changed=${(e: CustomEvent) => {
      e.stopPropagation();
      const raw = (e.detail.patch as Record<string, string | undefined>)["list-row"] ?? "";
      onChange(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0),
      );
    }}
  ></m3-form>`;
}

/** The `name_source` dropdown (#203), for the cards that find their entities. */
export function nameSourceSchema(t: (key: TranslationKey) => string): SchemaEntry {
  return {
    name: "name_source",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "full", label: t("editor_name_source_full") },
          { value: "entity", label: t("editor_name_source_entity") },
          { value: "device", label: t("editor_name_source_device") },
          { value: "area", label: t("editor_name_source_area") },
        ],
      },
    },
  };
}

// What stands between the forms of an editor: explanations, list entries with
// their buttons, status lines. `m3-frame` in the selectors so that they win over
// an editor's own rule for the same class.
export const editorStyles = css`
  :host {
    display: block;
  }
  [data-m3-miss] {
    display: none !important;
  }
  .panel-content,
  .panel,
  .stack {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  m3-frame > m3-panel[open]:not(:first-child) {
    margin-top: 10px;
  }
  m3-frame > m3-panel[open]:not(:last-child) {
    margin-bottom: 10px;
  }
  m3-frame > m3-form + m3-panel:not([open]) {
    margin-top: 10px;
  }

  m3-frame .hint {
    margin: 0;
    padding: 8px 16px;
    font-size: 13px;
    line-height: 1.4;
    opacity: 1;
    color: var(--secondary-text-color);
  }
  /* A hint that is a caution rather than an explanation. */
  m3-frame .hint.warn,
  m3-frame .hint.error,
  m3-frame .notify-status.error,
  m3-frame .calibration-status.error {
    margin: 2px 0;
    padding: 12px 16px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--error-color, #db4437) 18%, transparent);
    color: var(--primary-text-color);
  }
  m3-frame :is(.notify-blocked, .notify-status.success, .calibration-status.success, .calibration-current) {
    padding: 8px 16px;
    font-size: 13px;
  }
  m3-frame .notify-state {
    padding: 14px 16px;
    border-radius: 8px;
    font-size: 14px;
  }

  /* An entry of a list: its head, its form, its buttons, joined to one block. */
  m3-frame
    :is(.entry-block, .rule-block, .item-block, .entry, .item, .tariff, .list-item, .slot-block, .cat, .block, .action-block, .override-form, .rooms, .rows, .slots, .slot-row, .chip-buttons-list, .group-cards-list, .group-cards-rows, .camera-rows, .helpers, .order-list, .mode-list) {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    border: none;
  }
  m3-frame :is(.entry-block, .rule-block, .item-block, .entry, .item, .tariff, .list-item, .slot-block, .cat, .block, .action-block, .slot-row):not(:last-child) {
    margin-bottom: 10px;
  }
  m3-frame :is(.entry-head, .item-head, .tariff-head, .cat-head, .tile-head, .order-row, .mode-row, .ent, .calibration-current) {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 56px;
    margin: 0;
    padding: 0 8px 0 16px;
    box-sizing: border-box;
    border: none;
    border-radius: 8px;
    background: var(--m3e-seg);
    font-size: 15px;
  }
  m3-frame :is(.entry-title, .item-title, .tariff-title, .cat-name, .tile-name, .order-name, .ent-name) {
    flex: 1;
    min-width: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  m3-frame :is(.sub-heading, .sub-header, .block-title, .slot-label, .order-title, .action-title) {
    margin: 0;
    padding: 12px 16px 6px;
    font-size: 13px;
    font-weight: 600;
    opacity: 1;
    color: var(--primary-color);
  }
  /* A form with its remove button beside it. */
  m3-frame :is(.override-row, .sensor-row, .entry-row, .person-row, .scene-row, .list-row, .source-row, .chip-row, .seg-row) {
    display: flex;
    align-items: stretch;
    gap: 2px;
    margin: 0;
    padding: 0;
    border: none;
  }
  m3-frame :is(.override-row, .sensor-row, .entry-row, .person-row, .scene-row, .list-row, .source-row, .chip-row, .seg-row):not(:last-child) {
    margin-bottom: 8px;
  }
  m3-frame :is(.override-row, .sensor-row, .entry-row, .person-row, .scene-row, .list-row, .source-row, .chip-row, .seg-row) > :is(m3-form, .override-form) {
    flex: 1;
    min-width: 0;
    padding: 0;
  }

  m3-frame :is(button.add-btn, button.add, .link-btn, .suggest-btn, .notify-btn, .calibrate-btn) {
    width: 100%;
    height: auto;
    min-height: 52px;
    margin: 0;
    padding: 8px 16px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    border: none;
    border-radius: 8px;
    background: var(--m3e-seg);
    color: var(--primary-color);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    --mdc-icon-size: 20px;
  }
  /* The end of an entry that stands above it: the same row as adding one. */
  m3-frame button.del-btn {
    width: 100%;
    min-height: 52px;
    margin: 0;
    padding: 8px 16px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    border: none;
    border-radius: 8px;
    background: var(--m3e-seg);
    color: var(--error-color);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    --mdc-icon-size: 20px;
  }
  m3-frame .remove-btn {
    flex: none;
    width: 52px;
    height: auto;
    min-height: 52px;
    margin: 0;
    padding: 0;
    display: grid;
    place-items: center;
    border: none;
    border-radius: 8px;
    background: var(--m3e-seg);
    color: var(--error-color);
    cursor: pointer;
    --mdc-icon-size: 20px;
  }
  m3-frame :is(.icon-btn, .move, .order-btn) {
    flex: none;
    width: 44px;
    height: 44px;
    margin: 0;
    padding: 0;
    display: grid;
    place-items: center;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--secondary-text-color);
    cursor: pointer;
    --mdc-icon-size: 20px;
  }
  /* Three buttons beside a form leave no room for its fields on a phone: below it then. */
  m3-frame .entry-row:has(> .entry-actions) {
    flex-wrap: wrap;
  }
  m3-frame .entry-row:has(> .entry-actions) > m3-form {
    flex: 1000 1 260px;
  }
  m3-frame .entry-row > .entry-actions {
    flex: 1 0 auto;
  }
  m3-frame .entry-actions:has(.icon-btn) {
    display: flex;
    justify-content: flex-end;
    padding: 4px 8px;
    border-radius: 8px;
    background: var(--m3e-seg);
  }
  /* Arrows and the like, and the remove button, side by side at the end of an entry. */
  m3-frame :is(.row-actions, .chip-buttons-row-actions, .group-row-actions, .chip-add) {
    display: flex;
    align-items: stretch;
    gap: 2px;
    margin: 0;
    padding: 0;
  }
  m3-frame :is(.row-actions, .chip-buttons-row-actions, .group-row-actions, .chip-add) > button {
    flex: 1;
  }
  m3-frame :is(.row-actions, .chip-buttons-row-actions, .group-row-actions) > .icon-btn {
    flex: none;
    width: 52px;
    height: auto;
    min-height: 52px;
    border-radius: 8px;
    background: var(--m3e-seg);
  }
  m3-frame button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  m3-frame button:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: -2px;
  }
  m3-frame :is(textarea, input[type="text"], input[type="number"]) {
    box-sizing: border-box;
    width: 100%;
    min-height: 48px;
    padding: 12px 16px;
    border: none;
    border-radius: 16px;
    background: var(--m3e-field);
    color: var(--primary-text-color);
    font: inherit;
    font-size: 15px;
  }
  m3-frame :is(textarea, input):focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: -2px;
  }
`;
