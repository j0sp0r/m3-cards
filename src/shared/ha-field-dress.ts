// Home Assistant's pickers (entity, icon, action, area) stay its own: they
// search, group and load what a card should not rebuild. Only their looks
// change: the closed field becomes a row of the editor, and the list that opens
// (a popover on a wide screen, a sheet on a phone) and an action's menu get the
// editor's surfaces. All of it is stylesheets added to HA's open shadow roots.
// Should a later version build them differently, nothing is found, nothing is
// changed, and that part looks as HA ships it.

/** mdi:chevron-down, as the path HA's icon element takes. */
const CHEVRON = "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z";

const ACCENT = "color-mix(in srgb, var(--primary-color) 28%, var(--m3e-pop))";

/** A row of the list: its own segment, two pixels apart; the chosen one is a pill. The inner clip takes off a frame a theme module may draw. */
const OPTIONS = `
  ha-list-item-option { background: var(--m3e-pop-row); clip-path: inset(1px 12px round 12px); --ha-list-item-focus-radius: 0; --ha-list-item-active-background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), var(--m3e-pop-row)); --ha-list-item-selected-background: ${ACCENT}; }
  ha-list-item-option[selected] { clip-path: inset(1px 12px round 28px); }
  ha-list-item-option ha-combo-box-item { clip-path: inset(2px 0); --ha-combo-box-item-padding-inline-start: 24px; --ha-combo-box-item-padding-inline-end: 28px; --ha-combo-box-item-gap: 12px; --ha-combo-box-item-min-height: 60px; --ha-combo-box-item-headline-font-weight: 500; }
  ha-list-item-option ha-combo-box-item > [slot="start"]:not(slot) { flex: none; width: 40px; height: 40px; box-sizing: border-box; margin: 0; border-radius: 12px; display: grid; place-items: center; background-color: color-mix(in srgb, var(--primary-color) 16%, transparent); color: var(--primary-color); --mdc-icon-size: 20px; --state-icon-color: var(--primary-color); }
  ha-list-item-option .domain { align-self: center; }
  ha-section-title { background: var(--m3e-pop); color: var(--primary-color); --ha-section-title-padding: 8px 24px; }
`;

const FIELD = `
  .field { background: transparent !important; border-radius: var(--m3e-row-radius, 8px) !important; min-height: calc(64px + var(--m3e-more, 0px)); padding-inline-end: 16px !important; }
  .field::after { display: none !important; }
  .field:focus-within { outline: 2px solid var(--primary-color); outline-offset: -2px; }
  .arrow { width: 26px !important; height: 26px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent); --mdc-icon-size: 18px !important; }
  .clear { margin: 0 !important; }
  ha-combo-box-item { --ha-combo-box-item-min-height: calc(64px + var(--m3e-more, 0px)) !important; --ha-combo-box-item-two-line-min-height: calc(64px + var(--m3e-more, 0px)) !important; --ha-combo-box-item-padding-inline-start: var(--m3e-row-start, 12px) !important; --ha-combo-box-item-gap: 12px !important; }
  ha-combo-box-item > [slot="start"]:not(slot) { flex: none; width: 44px; height: 44px; box-sizing: border-box; margin: 0 !important; border-radius: 16px; display: grid; place-items: center; background-color: color-mix(in srgb, var(--primary-color) 20%, transparent); color: var(--primary-color) !important; --mdc-icon-size: 22px; }
  ha-combo-box-item > [slot="overline"], ha-combo-box-item > [slot="supporting-text"], .placeholder { display: none !important; }
  ha-combo-box-item > [slot="headline"] { display: block; padding-top: calc(20px + var(--m3e-more, 0px)); font-size: 12px; line-height: 1.35; color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; }
`;

/** A field below the first one, such as the path of "navigate": it brings its own title. */
const SUB_FIELD = `
  .field[data-m3-title]::before { content: attr(data-m3-title); position: absolute; z-index: 1; top: 13px; inset-inline: 16px 100px; font-size: 15px; font-weight: 500; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; }
  .field:has(ha-combo-box-item > [slot="start"]:not(slot))::before { inset-inline-start: 72px; }
  .field:has(.placeholder)::before { display: none; }
  ha-combo-box-item > .placeholder[slot="headline"] { display: block !important; padding-top: 0; font-size: 15px; font-weight: 500; color: var(--primary-text-color); }
`;

/** One entity of several: the entity is the title, where it stands the line below. */
const SEVERAL_FIELD = `
  .field:not(:has(.placeholder))::before { display: none; }
  ha-combo-box-item > [slot="headline"]:not(.placeholder) { padding-top: 0; font-size: 15px; font-weight: 500; color: var(--primary-text-color); }
  ha-combo-box-item > [slot="supporting-text"] { display: block !important; font-size: 12px; color: var(--secondary-text-color); }
`;

/** What each of HA's elements gets, by its name. */
const DRESS: Record<string, string> = {
  "ha-generic-picker": `
    label { display: none !important; }
    wa-popover { --wa-panel-border-radius: 28px !important; --wa-color-surface-raised: var(--m3e-pop); }
    wa-popover::part(body) { background: var(--m3e-pop); border: 0; border-radius: 28px; margin-block: 4px; }
    ha-bottom-sheet { --ha-bottom-sheet-surface-background: var(--m3e-pop) !important; --ha-bottom-sheet-border-radius: 28px !important; --ha-bottom-sheet-handle-color: var(--m3e-outline); }
    ha-input-helper-text { margin: 0 16px 8px !important; }
  `,
  "ha-picker-combo-box": `
    :host { padding-top: 12px !important; }
    :host([mode="dialog"]) { padding-top: 28px !important; }
    .scrolled { border-top-color: transparent !important; }
    .list { padding-bottom: 12px; box-sizing: border-box; }
    .sections ha-filter-chip { --ha-filter-chip-selected-container-color: ${ACCENT} !important; }
    ${OPTIONS}
  `,
  "ha-list-selectable-virtualized": OPTIONS,
  "ha-input-search": `
    wa-input.no-label::part(base) { height: 48px !important; padding: 0 16px !important; border: 0 !important; border-radius: 28px !important; background: var(--m3e-pop-row) !important; }
    :host(:focus-within) wa-input.no-label::part(base) { outline: 2px solid var(--primary-color); outline-offset: -2px; }
    wa-input.no-label { --mdc-icon-size: 20px !important; }
    wa-input::part(input) { font-size: 15px; padding-inline-start: 8px; }
    wa-input::part(input)::placeholder { color: var(--secondary-text-color) !important; }
  `,
  "ha-input": `
    wa-input::part(base) { border-radius: 16px !important; background: var(--m3e-field) !important; }
    wa-input::part(base)::after { display: none !important; }
    :host(:focus-within) wa-input::part(base) { outline: 2px solid var(--primary-color); outline-offset: -2px; }
  `,
  "ha-dropdown": `
    #menu { background: var(--m3e-pop) !important; border: 0 !important; border-radius: 20px !important; padding: 6px !important; box-shadow: var(--ha-box-shadow-m, 0 4px 12px rgba(0, 0, 0, 0.3)); }
  `,
  // The pill is a clip: a theme module may set the corners and the fill itself.
  "ha-select": `
    ha-dropdown-item { min-height: 48px; box-sizing: border-box; padding-inline: 14px; margin-bottom: 2px; border-radius: 12px; background: var(--m3e-pop-row); font-size: 14px; }
    ha-dropdown-item:last-of-type { margin-bottom: 0; }
    ha-dropdown-item[selected] { clip-path: inset(0 round 28px); outline-offset: -2px; background: ${ACCENT}; color: var(--primary-text-color); }
    ha-dropdown-item > [slot="icon"] { color: var(--primary-color); }
  `,
  "ha-service-control": `
    .description { padding-inline: 16px !important; }
  `,
  "hui-action-editor": `
    ha-form, ha-navigation-picker { margin-top: 0 !important; }
    ha-input { width: auto !important; margin: 0 16px 12px !important; }
  `,
};

/** Nothing of ours further in: icons, ripples, rows, and web awesome's own insides. */
const LEAF =
  /^(?:wa-.*|ha-list-.*|ha-input.*|ha-(?:combo-box-item|ripple|svg-icon|icon|icon-button|state-icon|domain-icon|dropdown-item|section-title|skeleton|button)|state-badge)$/;

/** Whether the search for fields and lists stops at this element. */
export const isLeaf = (name: string): boolean => LEAF.test(name);

const made = new Map<string, CSSStyleSheet>();

function sheet(text: string): CSSStyleSheet {
  let found = made.get(text);
  if (!found) {
    found = new CSSStyleSheet();
    found.replaceSync(text);
    made.set(text, found);
  }
  return found;
}

function adopt(root: ShadowRoot, added: CSSStyleSheet): void {
  if (!root.adoptedStyleSheets.includes(added)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, added];
}

/** Icon, chevron and title of a field; the editor writes the first one's title itself. */
function dressField(el: HTMLElement, first: boolean): void {
  const root = el.shadowRoot!;
  adopt(root, sheet(FIELD));
  const sub = sheet(SUB_FIELD);
  if (!first) adopt(root, sub);
  else if (root.adoptedStyleSheets.includes(sub)) root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => s !== sub);
  // The chevron of the sections, in place of HA's triangle.
  const arrow = root.querySelector<HTMLElement & { path?: string }>("ha-svg-icon.arrow");
  if (arrow && arrow.path !== CHEVRON) arrow.path = CHEVRON;
  if (first) return;
  const { label, placeholder } = el as HTMLElement & { label?: string; placeholder?: string };
  const around = (el.getRootNode() as ShadowRoot).host as (HTMLElement & { label?: string }) | undefined;
  const title = label || placeholder || around?.label;
  const box = root.querySelector<HTMLElement>(".field");
  if (box && title && box.dataset.m3Title !== title) box.dataset.m3Title = title;
}

const watched = new WeakSet<ShadowRoot>();

/** Dresses what is in `root`, and what HA puts there later: a list exists only while it is open. */
function dress(root: ShadowRoot, selector: HTMLElement, several = false): void {
  if (!watched.has(root)) {
    watched.add(root);
    // Runs before the next paint, so nothing is seen undressed first.
    new MutationObserver(() => dress(root, selector, several)).observe(root, { childList: true, subtree: true });
  }
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    const name = el.localName;
    if (!name.includes("-")) continue;
    const css = DRESS[name];
    if (!css && isLeaf(name)) continue;
    if (!el.shadowRoot) {
      if (!customElements.get(name)) void customElements.whenDefined(name).then(() => root.host.isConnected && dress(root, selector, several));
      continue;
    }
    if (css) adopt(el.shadowRoot, sheet(css));
    if (name === "ha-picker-field") {
      dressField(el, !several && el === first(selector));
      if (several) adopt(el.shadowRoot, sheet(SEVERAL_FIELD));
    }
    if (!isLeaf(name)) dress(el.shadowRoot, selector, several);
  }
}

/** The first `ha-picker-field` below `root`. */
function find(root: ParentNode): HTMLElement | undefined {
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (el.localName === "ha-picker-field") return el;
    const hit = el.shadowRoot && !isLeaf(el.localName) ? find(el.shadowRoot) : undefined;
    if (hit) return hit;
  }
  return undefined;
}

const first = (selector: HTMLElement): HTMLElement | undefined => (selector.shadowRoot ? find(selector.shadowRoot) : undefined);

/** For a selector that is more than one field (several entities, a time): its fields and lists, without a title of ours. */
export function dressHaPopups(selector: HTMLElement): void {
  if (selector.shadowRoot) dress(selector.shadowRoot, selector, true);
}

/**
 * Draws the field of an `ha-selector` as a row, and its list to match. False
 * while the field is not there yet (HA loads its pickers on demand), so the
 * caller can ask again.
 */
export function dressHaField(selector: HTMLElement): boolean {
  if (!first(selector)?.shadowRoot) return false;
  dress(selector.shadowRoot!, selector);
  return true;
}
