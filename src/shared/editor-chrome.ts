import { css, html, nothing, type TemplateResult } from "lit";

// What the button card's editor (m3-editor.ts) and the frame of all the others
// (m3-frame.ts) have in common: the surfaces and the bar with the search.

export const editorSurface = css`
  :host {
    --m3e-base: var(--ha-dialog-surface-background, var(--mdc-theme-surface, var(--card-background-color, #fff)));
    --m3e-seg: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--m3e-base));
    --m3e-field: color-mix(in srgb, var(--primary-text-color) 15%, var(--m3e-base));
    /* Lists and menus that open: a surface of their own above the rows. */
    --m3e-pop: color-mix(in srgb, var(--primary-color) 12%, var(--m3e-base));
    --m3e-pop-row: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--m3e-pop));
    --m3e-outline: color-mix(in srgb, var(--primary-text-color) 62%, var(--m3e-base));
    --m3e-on: var(--m3-on-primary, var(--text-primary-color, #fff));
    display: block;
    color: var(--primary-text-color);
  }
`;

export interface SearchBar {
  query: string;
  changedOnly: boolean;
  total: number;
  labels: { search: string; clear: string; changed: string };
  onQuery: (query: string) => void;
  onChangedOnly: (on: boolean) => void;
}

export function renderSearchBar(p: SearchBar): TemplateResult {
  return html`<div class="bar">
    <label class="find">
      <ha-icon icon="mdi:magnify"></ha-icon>
      <input
        type="search"
        placeholder=${p.labels.search}
        aria-label=${p.labels.search}
        .value=${p.query}
        @input=${(e: Event) => p.onQuery((e.target as HTMLInputElement).value)}
        @keydown=${(e: KeyboardEvent) => {
          // Escape empties the search first, and only then closes the dialog.
          if (e.key !== "Escape" || !p.query) return;
          e.stopPropagation();
          e.preventDefault();
          p.onQuery("");
        }}
      />
      ${p.query
        ? html`<button type="button" aria-label=${p.labels.clear} @click=${() => p.onQuery("")}><ha-icon icon="mdi:close"></ha-icon></button>`
        : nothing}
    </label>
    <button type="button" class="flt" aria-pressed=${String(p.changedOnly)} ?disabled=${!p.total && !p.changedOnly} @click=${() => p.onChangedOnly(!p.changedOnly)}>
      ${p.labels.changed}<b>${p.total}</b>
    </button>
  </div>`;
}

export const searchBarStyles = css`
  button {
    font-family: inherit;
  }
  .bar {
    display: flex;
    gap: 8px;
    padding: 4px 0 12px;
  }
  .find {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding-inline-start: 16px;
    border-radius: 24px;
    background: var(--m3e-seg);
    color: var(--secondary-text-color);
  }
  .find:focus-within {
    outline: 2px solid var(--primary-color);
  }
  .find input {
    all: unset;
    flex: 1;
    min-width: 0;
    height: 48px;
    font-size: 15px;
    color: var(--primary-text-color);
  }
  .find input::-webkit-search-cancel-button {
    display: none;
  }
  .find input::placeholder {
    color: var(--secondary-text-color);
  }
  .find button {
    all: unset;
    width: 48px;
    height: 48px;
    display: grid;
    place-items: center;
    cursor: pointer;
    border-radius: 50%;
  }
  .flt {
    all: unset;
    box-sizing: border-box;
    height: 48px;
    padding: 0 10px 0 16px;
    display: flex;
    align-items: center;
    gap: 8px;
    border-radius: 24px;
    background: var(--m3e-seg);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .flt b {
    min-width: 24px;
    height: 24px;
    box-sizing: border-box;
    padding: 0 6px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    font-size: 12px;
    background: color-mix(in srgb, var(--primary-color) 22%, var(--m3e-seg));
    color: color-mix(in srgb, var(--primary-color) 60%, var(--primary-text-color));
  }
  .flt[aria-pressed="true"] {
    background: var(--primary-color);
    color: var(--m3e-on);
    border-radius: 16px;
  }
  .flt[aria-pressed="true"] b {
    background: var(--m3e-on);
    color: var(--primary-color);
  }
  .flt[disabled] {
    opacity: 0.5;
    cursor: default;
  }
  .flt:focus-visible,
  .find button:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .none {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 40px 24px;
    text-align: center;
    font-size: 13px;
    color: var(--secondary-text-color);
  }
  .none b {
    font-size: 15px;
    color: var(--primary-text-color);
  }
`;
