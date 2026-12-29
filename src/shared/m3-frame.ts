import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { localize, type TranslationKey } from "../localize";
import type { HomeAssistant } from "../types";
import { onLightSurface, resolveThemeColor, syncSurface } from "./color-config";
import { missingEntries, withoutEntries } from "./missing-entries";
import { editorSurface, renderSearchBar, searchBarStyles } from "./editor-chrome";
import { formSamples, namesOf, twinOf, type FormSample } from "./form-defaults";
import { around, isRow, type FormFrame, type FormStats } from "./form-logic";
import { M3Form, M3FormSection } from "./m3-form";

// The frame of a card's settings. An editor puts its forms, panels and lists
// inside as before; the frame adds the search, the filter for what was changed
// and the joined look. It finds the forms by itself, so an editor has nothing
// to report.

/** The editor whose shadow root the frame stands in. */
interface Host extends HTMLElement {
  hass?: HomeAssistant;
  _config?: Record<string, unknown>;
}

/** Below this many settings a search is more to read than the settings. */
const SEARCH_FROM = 9;

@customElement("m3-frame")
export class M3Frame extends LitElement implements FormFrame {
  @state() private _query = "";
  @state() private _changedOnly = false;
  @state() private _total = 0;
  @state() private _fields = 0;
  @state() private _none = false;
  /** Entries of the card's list that Home Assistant no longer knows. */
  @state() private _missing = "";
  private readonly _forms = new Set<M3Form>();
  private _samples: FormSample[] = [];
  private _samplesFor?: string;
  /** The twin of each form, found once per round of drawing. */
  private _twins?: Map<string, FormSample | undefined>;
  private _queued = false;

  private get _host(): Host | undefined {
    return (this.getRootNode() as ShadowRoot).host as Host | undefined;
  }

  public get query(): string {
    return this._query.trim();
  }

  public get changedOnly(): boolean {
    return this._changedOnly && !this.query;
  }

  public get language(): string {
    const hass = this._host?.hass;
    return hass?.locale?.language ?? hass?.language ?? (document.documentElement.lang || "en");
  }

  private _t(key: TranslationKey): string {
    return localize(key, this.language);
  }

  public add(form: HTMLElement): void {
    this._forms.add(form as M3Form);
    this._twins = undefined;
    this.touch();
  }

  public drop(form: HTMLElement): void {
    this._forms.delete(form as M3Form);
    this._twins = undefined;
    this.touch();
  }

  public touch(): void {
    if (this._queued) return;
    this._queued = true;
    queueMicrotask(() => {
      this._queued = false;
      if (this.isConnected) this._survey();
    });
  }

  /** The forms draw with the query and the state of the panels around them. */
  public redraw(): void {
    for (const form of this._forms) form.requestUpdate();
  }

  public defaultOf(form: HTMLElement, name: string): { value: unknown } | undefined {
    const host = this._host;
    const config = host?._config;
    if (!host || !config || isRow(name)) return undefined;
    const key = `${String(config.type)}|${JSON.stringify(config.entity ?? null)}`;
    if (key !== this._samplesFor) {
      this._samplesFor = key;
      this._samples = formSamples(host.localName, host.hass, config);
      this._twins = undefined;
    }
    const names = namesOf((form as M3Form).schema);
    const signature = names.join();
    this._twins ??= new Map();
    if (!this._twins.has(signature)) {
      // Several alike on the page are the entries of a list as well.
      const alike = [...this._forms].filter((f) => namesOf(f.schema).join() === signature).length;
      this._twins.set(signature, alike > 1 ? undefined : twinOf(names, this._samples));
    }
    const twin = this._twins.get(signature);
    return twin?.names.includes(name) ? { value: twin.data[name] } : undefined;
  }

  /** Under a closed panel: what is set, then its entries by name; with nothing set, what there is to set. */
  private _line(panel: M3Panel, stats: Map<M3Form, FormStats>): string {
    const entries = [...panel.querySelectorAll<M3Panel>("m3-panel")];
    const forms = [...stats].filter(([form]) => panel.contains(form) && !entries.some((e) => e.contains(form)));
    const names = forms.map(([form]) => namesOf(form.schema).join());
    // Several alike are the entries of a list: each goes by its name.
    const own = forms.map(([, s], i) => (s.called && names.filter((n) => n === names[i]).length > 1 ? { ...s, says: [s.called] } : s));
    const pick = (parts: string[], most: number) => [...new Set(parts)].filter((x) => x && x !== panel.header).slice(0, most);
    const set = pick([...pick(own.flatMap((s) => s.says), entries.length ? 2 : 5), ...entries.map((e) => e.header)], 5);
    return (set.length ? set : pick(own.flatMap((s) => s.titles), 6)).join(" · ");
  }

  /** Counts, hits and the joined corners, from what stands in the frame right now. */
  private _survey(): void {
    this._twins = undefined;
    this._missing = missingEntries(this._host?.hass, this._host?._config).join(", ");
    const { query, changedOnly } = this;
    const filtering = !!query || changedOnly;
    const stats = new Map<M3Form, FormStats>();
    for (const form of this._forms) stats.set(form, form.stats(query, changedOnly));
    const all = [...stats.values()];
    this._total = all.reduce((n, s) => n + s.changed, 0);
    this._fields = all.reduce((n, s) => n + s.titles.length, 0);
    let moved = false;

    const mark = (el: Element, whole: boolean): boolean => {
      let hit = whole;
      if (el instanceof M3Form) hit = whole || !!stats.get(el)?.hit;
      else {
        const named = el instanceof M3Panel && !!query && el.header.toLowerCase().includes(query.toLowerCase());
        const children = [...el.children].filter((c) => !c.slot);
        for (const child of children) hit = mark(child, whole) || hit;
        // Found by its name only: then all of it is what was looked for.
        const full = named && !hit;
        if (full) {
          hit = true;
          for (const child of children) mark(child, true);
        }
        if (el instanceof M3Panel) {
          const inside = [...stats].filter(([form]) => el.contains(form)).map(([, s]) => s);
          el.count = inside.reduce((n, s) => n + s.changed, 0);
          el.summary = el.secondary || (el.parentElement !== this ? "" : this._line(el, stats));
          el.changedLabel = this._t("editor_form_changed");
          if (el.forced !== (filtering && hit) || el.whole !== full) moved = true;
          el.forced = filtering && hit;
          el.whole = full;
        }
      }
      el.toggleAttribute("data-m3-miss", filtering && !hit);
      return hit;
    };
    let any = false;
    for (const child of this.children) any = mark(child, false) || any;
    this._none = filtering && !any;

    // Neighbours join; an open panel, and anything that is no panel, parts them.
    const row = [...this.children].filter((c) => !c.hasAttribute("data-m3-miss") && !c.hasAttribute("empty"));
    row.forEach((el, i) => {
      const alone = (x: Element | undefined) => !(x instanceof M3Panel) || x.shown;
      if (el instanceof M3Panel) {
        el.first = alone(el) || alone(row[i - 1]);
        el.last = alone(row[i + 1]);
      } else if (el instanceof M3Form) el.toggleAttribute("lead", true);
    });
    if (moved) this.redraw();
  }

  private _dropMissing(): void {
    const host = this._host as (Host & { setConfig?: (config: unknown) => void }) | undefined;
    if (!host?._config) return;
    const config = withoutEntries(host._config, missingEntries(host.hass, host._config));
    host.setConfig?.(config);
    host.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
    this._missing = "";
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    syncSurface(this);
    this.style.setProperty("--m3e-scheme", onLightSurface(this) ? "light" : "dark");
    if (changed.has("_query") || changed.has("_changedOnly")) {
      this._survey();
      this.redraw();
    }
  }

  protected render() {
    const color = this._host?._config?.color;
    const bar = this._fields >= SEARCH_FROM || !!this._query || this._changedOnly;
    return html`<div class="root" style=${typeof color === "string" && color ? `--m3e-accent: ${resolveThemeColor(color)}` : ""}>
      ${bar
        ? renderSearchBar({
            query: this._query,
            changedOnly: this._changedOnly,
            total: this._total,
            labels: { search: this._t("editor_form_search"), clear: this._t("editor_form_search_clear"), changed: this._t("editor_form_changed") },
            onQuery: (query) => (this._query = query),
            onChangedOnly: (on) => (this._changedOnly = on),
          })
        : nothing}
      ${this._missing
        ? html`<div class="missing">
            <ha-icon icon="mdi:link-variant-off"></ha-icon>
            <span><b>${this._t("editor_missing_entries")}</b>${this._missing}<small>${this._t("editor_missing_hint")}</small></span>
            <button type="button" @click=${this._dropMissing}>${this._t("editor_missing_remove")}</button>
          </div>`
        : nothing}
      <div class="rows"><slot @slotchange=${() => this.touch()}></slot></div>
      ${this._none
        ? html`<div class="none">
            <ha-icon icon="mdi:magnify-close"></ha-icon><b>${this._t("editor_form_none")}</b><span>${this._t("editor_form_none_hint")}</span>
          </div>`
        : nothing}
    </div>`;
  }

  static styles = [
    editorSurface,
    searchBarStyles,
    css`
      .root {
        --m3e-accent: var(--primary-color);
      }
      .missing {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        margin-bottom: 8px;
        padding: 12px 16px;
        border-radius: 20px;
        background: color-mix(in srgb, var(--warning-color, #ffa600) 18%, transparent);
        font-size: 13px;
        line-height: 1.4;
      }
      .missing span {
        flex: 1 1 200px;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .missing b {
        display: block;
        font-weight: 600;
      }
      .missing small {
        display: block;
        margin-top: 4px;
        font-size: 12px;
        color: var(--secondary-text-color);
      }
      .missing button {
        margin-left: auto;
        height: 40px;
        padding: 0 18px;
        border: none;
        border-radius: 20px;
        background: var(--m3e-field);
        color: inherit;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .rows {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
    `,
  ];
}

/**
 * A panel in the frame, taking what ha-expansion-panel took: `header`,
 * `secondary`, `expanded`, and an icon in the slot `leading-icon`.
 */
@customElement("m3-panel")
export class M3Panel extends LitElement {
  @property() public header = "";
  @property() public secondary = "";
  @property({ type: Boolean }) public expanded = false;
  @property({ attribute: false }) public summary = "";
  @property({ attribute: false }) public changedLabel = "";
  @property({ attribute: false }) public count = 0;
  /** Open because the search found something in it. */
  @property({ attribute: false }) public forced = false;
  /** Found by its own name: everything in it shows. */
  @property({ attribute: false }) public whole = false;
  @property({ type: Boolean, reflect: true }) public open = false;
  @property({ type: Boolean, reflect: true }) public first = false;
  @property({ type: Boolean, reflect: true }) public last = false;

  public get shown(): boolean {
    return this.expanded || this.forced;
  }

  protected willUpdate(): void {
    this.open = this.shown;
  }

  /** Buttons an editor puts into the header, such as the arrows to move an entry. */
  private _iconsChanged(e: Event): void {
    this.toggleAttribute("icons", (e.target as HTMLSlotElement).assignedElements().length > 0);
  }

  private _toggle(): void {
    if (this.forced) return;
    this.expanded = !this.expanded;
    const frame = around<M3Frame>(this, "m3-frame");
    frame?.redraw();
    frame?.touch();
  }

  protected render(): TemplateResult {
    return html`<h3>
        <button type="button" aria-expanded=${String(this.shown)} @click=${this._toggle}>
          <span class="well"><slot name="leading-icon"><ha-icon icon="mdi:tune-variant"></ha-icon></slot></span>
          <span class="tx"><b>${this.header}</b>${this.summary && !this.shown ? html`<small>${this.summary}</small>` : nothing}</span>
          ${this.count ? html`<span class="n" aria-label=${`${this.changedLabel}: ${this.count}`}>${this.count}</span>` : nothing}
          <span class="arr"><ha-icon icon="mdi:chevron-down"></ha-icon></span>
        </button>
        <span class="icons"><slot name="icons" @slotchange=${this._iconsChanged}></slot></span>
      </h3>
      ${this.shown ? html`<div class="body"><slot></slot></div>` : nothing}`;
  }

  static styles = [
    M3FormSection.styles,
    css`
      h3 {
        position: relative;
      }
      .icons {
        position: absolute;
        top: 0;
        right: 46px;
        height: 64px;
        display: flex;
        align-items: center;
      }
      .icons ::slotted(*) {
        display: flex;
        align-items: center;
      }
      :host([icons]) .arr {
        margin-left: 72px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-frame": M3Frame;
    "m3-panel": M3Panel;
  }
}
