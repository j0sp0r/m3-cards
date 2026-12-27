import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { localize, type TranslationKey } from "../localize";
import type { HomeAssistant } from "../types";
import { syncSurface } from "./color-config";
import { editorSurface, renderSearchBar, searchBarStyles } from "./editor-chrome";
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
      ${renderSearchBar({
        query: this._query,
        changedOnly: this._changedOnly,
        total,
        labels: { search: this._t("editor_form_search"), clear: this._t("editor_form_search_clear"), changed: this._t("editor_form_changed") },
        onQuery: (query) => (this._query = query),
        onChangedOnly: (on) => (this._changedOnly = on),
      })}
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

  static styles = [editorSurface, searchBarStyles, css`
    .root {
      --m3e-accent: var(--primary-color);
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
  `];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-editor": M3Editor;
  }
}
