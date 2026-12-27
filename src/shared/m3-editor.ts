import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { localize, type TranslationKey } from "../localize";
import type { HomeAssistant } from "../types";
import { syncSurface } from "./color-config";
import { isChanged, matches, type FormData, type FormField } from "./form-logic";
import "./m3-form";

// The frame of a card's settings: a search, the entity, and the sections as
// one joined list. An editor describes its sections; what a change means for
// the config stays with the editor (`m3-patch` with the keys touched).

export interface EditorSection {
  id: string;
  icon: string;
  title: string;
  /** What is set in there, in a few words, for the closed section. */
  summary: string;
  fields: FormField[];
  /** Something of the editor's own above the fields, such as a list of chips. */
  extra?: { content: TemplateResult; words: string; changed: boolean };
}

@customElement("m3-editor")
export class M3Editor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public data: FormData = {};
  /** Fields that stand above the sections, always open. */
  @property({ attribute: false }) public lead: FormField[] = [];
  @property({ attribute: false }) public sections: EditorSection[] = [];
  /** The card's own colour, for the pictures of a fill. */
  @property({ attribute: false }) public accent?: string;
  @state() private _query = "";
  @state() private _changedOnly = false;
  @state() private _open: readonly string[] = [];

  private _t(key: TranslationKey): string {
    return localize(key, this.hass?.locale?.language ?? this.hass?.language ?? "en");
  }

  protected updated(): void {
    syncSurface(this);
  }

  private _patch = (e: CustomEvent): void => {
    e.stopPropagation();
    this.dispatchEvent(new CustomEvent("m3-patch", { detail: e.detail.patch }));
  };

  private _count(section: EditorSection): number {
    return section.fields.filter((f) => f.active !== false && isChanged(f, this.data)).length + (section.extra?.changed ? 1 : 0);
  }

  private _toggle(id: string): void {
    this._open = this._open.includes(id) ? this._open.filter((x) => x !== id) : [...this._open, id];
  }

  protected render() {
    const query = this._query.trim();
    const changedOnly = this._changedOnly && !query;
    const filtered = !!query || changedOnly;
    const shown = this.sections
      .map((section) => {
        const hits = query
          ? section.fields.filter((f) => matches(f, query))
          : changedOnly
            ? section.fields.filter((f) => f.active !== false && isChanged(f, this.data))
            : section.fields;
        const words = section.extra?.words.toLowerCase() ?? "";
        const extra = !!section.extra && (query ? words.includes(query.toLowerCase()) : changedOnly ? section.extra.changed : true);
        return { section, extra, any: hits.length > 0 || extra };
      })
      .filter((x) => x.any);
    const total = this.sections.reduce((n, s) => n + this._count(s), 0);
    const open = shown.map(({ section }) => filtered || this._open.includes(section.id));
    return html`<div class="root" style=${this.accent ? `--m3e-accent: ${this.accent};` : ""}>
      <div class="bar">
        <label class="find">
          <ha-icon icon="mdi:magnify"></ha-icon>
          <input
            type="search"
            placeholder=${this._t("editor_form_search")}
            aria-label=${this._t("editor_form_search")}
            .value=${this._query}
            @input=${(e: Event) => (this._query = (e.target as HTMLInputElement).value)}
            @keydown=${this._onSearchKey}
          />
          ${this._query
            ? html`<button type="button" aria-label=${this._t("editor_form_search_clear")} @click=${() => (this._query = "")}>
                <ha-icon icon="mdi:close"></ha-icon>
              </button>`
            : nothing}
        </label>
        <button
          type="button"
          class="flt"
          aria-pressed=${String(this._changedOnly)}
          ?disabled=${!total && !this._changedOnly}
          @click=${() => (this._changedOnly = !this._changedOnly)}
        >
          ${this._t("editor_form_changed")}<b>${total}</b>
        </button>
      </div>
      ${filtered || !this.lead.length
        ? nothing
        : html`<m3-form class="lead" .hass=${this.hass} .data=${this.data} .schema=${this.lead} @value-changed=${this._patch}></m3-form>`}
      <div class="secs">
        ${shown.map(
          ({ section, extra }, i) => html`<m3-form-section
            class=${open[i] ? "open" : ""}
            .heading=${section.title}
            .icon=${section.icon}
            .summary=${open[i] && !filtered ? "" : section.summary}
            .count=${this._count(section)}
            .changedLabel=${this._t("editor_form_changed")}
            .open=${open[i]}
            .first=${i === 0 || open[i] || open[i - 1]}
            .last=${i === shown.length - 1 || open[i + 1]}
            @m3-toggle=${() => {
              if (!filtered) this._toggle(section.id);
            }}
          >
            ${open[i]
              ? html`${extra ? section.extra!.content : nothing}
                  <m3-form
                    .hass=${this.hass}
                    .data=${this.data}
                    .schema=${section.fields}
                    .query=${query}
                    .changedOnly=${changedOnly}
                    @value-changed=${this._patch}
                  ></m3-form>`
              : nothing}
          </m3-form-section>`,
        )}
      </div>
      ${shown.length
        ? nothing
        : html`<div class="none">
            <ha-icon icon="mdi:magnify-close"></ha-icon><b>${this._t("editor_form_none")}</b><span>${this._t("editor_form_none_hint")}</span>
          </div>`}
    </div>`;
  }

  /** Escape empties the search first, and only then closes the dialog. */
  private _onSearchKey = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !this._query) return;
    e.stopPropagation();
    e.preventDefault();
    this._query = "";
  };

  static styles = css`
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
    .root {
      --m3e-accent: var(--primary-color);
    }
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
      color: var(--primary-color);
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
    .lead {
      --m3e-row-radius: 28px;
      --m3e-seg-radius: 28px;
      margin-bottom: 12px;
    }
    .secs {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    m3-form-section.open:not(:first-child) {
      margin-top: 10px;
    }
    m3-form-section.open:not(:last-child) {
      margin-bottom: 10px;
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
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-editor": M3Editor;
  }
}
