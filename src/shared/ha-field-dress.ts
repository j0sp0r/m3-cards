// Home Assistant's pickers (entity, icon, action, area) stay its own: they
// search, group and load what a card should not rebuild. Only the closed field
// is drawn as a row of the editor. It is one element, `ha-picker-field`, with
// an open shadow root; a stylesheet added there turns it into icon, name and
// value beside a round arrow. Should a later version build it differently,
// nothing is found, nothing is changed, and the field looks as HA ships it.

/** mdi:chevron-down, as the path HA's icon element takes. */
const CHEVRON = "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z";

let field: CSSStyleSheet | undefined;
let outer: CSSStyleSheet | undefined;

function sheets(): { field: CSSStyleSheet; outer: CSSStyleSheet } {
  if (!field) {
    field = new CSSStyleSheet();
    field.replaceSync(`
      .field { background: transparent !important; border-radius: var(--m3e-row-radius, 8px) !important; min-height: 64px; padding-inline-end: 16px !important; }
      .field::after { display: none !important; }
      .field:focus-within { outline: 2px solid var(--primary-color); outline-offset: -2px; }
      .arrow { width: 26px !important; height: 26px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent); --mdc-icon-size: 18px !important; }
      .clear { margin: 0 !important; }
      ha-combo-box-item { --ha-combo-box-item-min-height: 64px !important; --ha-combo-box-item-two-line-min-height: 64px !important; --ha-combo-box-item-padding-inline-start: var(--m3e-row-start, 12px) !important; --ha-combo-box-item-gap: 12px !important; }
      ha-combo-box-item > [slot="start"]:not(slot) { flex: none; width: 44px; height: 44px; box-sizing: border-box; margin: 0 !important; border-radius: 16px; display: grid; place-items: center; background-color: color-mix(in srgb, var(--primary-color) 20%, transparent); color: var(--primary-color) !important; --mdc-icon-size: 22px; }
      ha-combo-box-item > [slot="overline"], ha-combo-box-item > [slot="supporting-text"], .placeholder { display: none !important; }
      ha-combo-box-item > [slot="headline"] { display: block; padding-top: 20px; font-size: 12px; line-height: 1.35; color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; }
    `);
    outer = new CSSStyleSheet();
    outer.replaceSync(`label { display: none !important; }`);
  }
  return { field, outer: outer! };
}

function adopt(root: ShadowRoot, sheet: CSSStyleSheet): void {
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

/** The first `ha-picker-field` below `root`, and the shadow roots passed on the way. */
function find(root: ParentNode, passed: ShadowRoot[]): HTMLElement | undefined {
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (el.localName === "ha-picker-field") return el;
    if (!el.shadowRoot) continue;
    const hit = find(el.shadowRoot, [...passed]);
    if (hit) {
      passed.push(el.shadowRoot);
      return hit;
    }
  }
  return undefined;
}

/**
 * Draws the field of an `ha-selector` as a row. False while it is not there
 * yet (HA loads its pickers on demand), so the caller can ask again.
 */
export function dressHaField(selector: HTMLElement): boolean {
  const passed: ShadowRoot[] = [];
  const hit = selector.shadowRoot ? find(selector.shadowRoot, passed) : undefined;
  if (!hit?.shadowRoot) return false;
  const { field: inner, outer: around } = sheets();
  adopt(hit.shadowRoot, inner);
  // The chevron of the sections, in place of HA's triangle.
  const arrow = hit.shadowRoot.querySelector<HTMLElement & { path?: string }>("ha-svg-icon.arrow");
  if (arrow && arrow.path !== CHEVRON) arrow.path = CHEVRON;
  // An entity field keeps its label outside, in the picker around it. Not in an
  // action's editor: the fields below the first one need their own.
  const picker = (hit.getRootNode() as ShadowRoot).host;
  if (picker instanceof HTMLElement && picker.localName === "ha-generic-picker" && picker.shadowRoot) adopt(picker.shadowRoot, around);
  return true;
}
