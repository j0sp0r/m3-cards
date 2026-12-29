import { LitElement, css, html, nothing, unsafeCSS, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { RADIUS_PRESETS, THEME_COLOR_TOKENS } from "../const";
import { localize, type TranslationKey } from "../localize";
import type { HomeAssistant } from "../types";
import { stateKeyLabel } from "./state-labels";
import { around, flatten, isChanged, matches, phrase, splitLabel, type FormData, type FormField, type FormFrame, type FormStats, strengthKey } from "./form-logic";
import { dressHaField, dressHaPopups } from "./ha-field-dress";
import { ICON_SHAPES, iconShapeCss, type IconShape } from "./icon-shape";
import { SPRINGS, springDurationMs, springLinear, type SpringToken } from "./motion";

// The settings form in the suite's own look. It takes what ha-form takes
// (hass, data, schema, computeLabel, computeHelper) and answers with the same
// `value-changed`, plus `patch`, the keys that were touched. Switches, choices,
// numbers, texts, colours and shapes are drawn here; entity, icon, action and
// the like are Home Assistant's own pickers (ha-field-dress.ts).

const sp = (token: SpringToken) =>
  unsafeCSS(`${springDurationMs(SPRINGS.expressive[token])}ms ${springLinear(SPRINGS.expressive[token])}`);

interface SelectorOptions {
  mode?: string;
  min?: number;
  max?: number;
  step?: number;
  unit_of_measurement?: string;
  /** A factor shown as a percentage: 1.15 reads "115 %". */
  percent?: boolean;
  /** Where a slider or a choice stands while nothing is set and the field has no default. */
  unset?: number | string;
  multiple?: boolean;
  reorder?: boolean;
  /** The order they were picked in counts, so the chips show it. */
  ordered?: boolean;
  multiline?: boolean;
  custom_value?: boolean;
  type?: string;
  options?: (string | { value: string; label: string })[];
  /** Text: tell the change when the field is left, not on every key. */
  lazy?: boolean;
  placeholder?: string;
  /** Corners: other sizes than the usual three. */
  presets?: Record<string, number>;
  /** Colours: the strength while nothing is set, and the colour then shown. */
  opacity?: number;
  css?: string;
}

const SWATCHES = ["primary", "red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "grey"] as const;
/** One value picked from a list: Home Assistant draws these as one field, which becomes a row. */
const ROWS = new Set(["entity", "icon", "ui_action", "area", "floor", "label", "device", "select", "attribute", "ui_color"]);
const CORNERS = ["top_left", "top_right", "bottom_right", "bottom_left"] as const;

const colorCss = (value: string | undefined): string | undefined => (value ? (THEME_COLOR_TOKENS[value] ?? value) : undefined);

/** A colour's name as the editor shows it. */
export function colorName(value: string | undefined, language: string): string {
  if (!value) return localize("editor_form_color_default", language);
  if (value === "primary") return localize("editor_form_color_theme", language);
  return (SWATCHES as readonly string[]).includes(value) ? localize(`editor_form_color_${value}` as TranslationKey, language) : value;
}

/** "Open", out of the longer label `Color when state is "Open"`. */
export function stateName(key: string, language: string): string {
  const label = stateKeyLabel(key, language);
  return label.match(/["\u201e\u201c\u00ab]\s*(.+?)\s*["\u201d\u201c\u00bb]/)?.[1] ?? label;
}

let uid = 0;

@customElement("m3-form")
export class M3Form extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public data: FormData = {};
  @property({ attribute: false }) public schema: readonly FormField[] = [];
  @property({ attribute: false }) public computeLabel?: (field: FormField) => string;
  @property({ attribute: false }) public computeHelper?: (field: FormField) => string | undefined;
  @property({ attribute: false }) public query = "";
  @property({ attribute: false }) public changedOnly = false;
  @state() private _open: Record<string, boolean> = {};
  @state() private _custom: Record<string, boolean> = {};
  @state() private _corner: (typeof CORNERS)[number] = "top_left";
  @state() private _state?: string;
  private readonly _uid = `f${++uid}`;
  private _dressTimer?: number;
  private _frame?: FormFrame;

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? this._frame?.language ?? (document.documentElement.lang || "en");
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(patch: FormData): void {
    this.data = { ...this.data, ...patch };
    this.dispatchEvent(new CustomEvent("value-changed", { detail: { value: this.data, patch }, bubbles: true, composed: true }));
  }

  private _toggle(key: string): void {
    this._open = { ...this._open, [key]: !this._open[key] };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize.observe(this);
    this._frame = around<FormFrame>(this, "m3-frame");
    this._frame?.add(this);
    if (this.hasUpdated) this.requestUpdate();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize.disconnect();
    this._frame?.drop(this);
    this._frame = undefined;
    window.clearTimeout(this._dressTimer);
  }

  private _width = 0;
  /** Narrower, a title may take a second line and would cover its value. */
  private readonly _resize = new ResizeObserver((entries) => {
    const width = Math.round(entries[0]?.contentRect.width ?? 0);
    if (!width || width === this._width) return;
    this._width = width;
    if (this.hasUpdated) this._dress(0);
  });

  protected updated(): void {
    this.toggleAttribute("empty", !this.renderRoot.querySelector(".seg"));
    this._dress(0);
    this._frame?.touch();
  }

  /** HA loads a picker when it is first shown, so its field may be a moment late. */
  private _dress(tries: number): void {
    window.clearTimeout(this._dressTimer);
    let waiting = false;
    for (const box of this.renderRoot.querySelectorAll<HTMLElement>(".ha[data-row]")) {
      const selector = box.querySelector<HTMLElement>("ha-selector");
      const done = !!selector && dressHaField(selector);
      box.classList.toggle("dressed", done);
      // A title of two lines pushes the value down.
      const lines = done ? (box.querySelector<HTMLElement>(".own b")?.offsetHeight ?? 0) : 0;
      box.style.setProperty("--m3e-more", lines > 24 ? "20px" : "0px");
      if (!done) waiting = true;
    }
    for (const selector of this.renderRoot.querySelectorAll<HTMLElement>(".ha:not([data-row]) > ha-selector")) dressHaPopups(selector);
    if (waiting && tries < 40) this._dressTimer = window.setTimeout(() => this._dress(tries + 1), tries < 10 ? 50 : 200);
  }

  private _full(field: FormField): FormField {
    // An entity is what the card is about, not a setting that was changed.
    const known = "default" in field || field.name === "entity" ? undefined : this._frame?.defaultOf(this, field.name);
    return {
      ...field,
      ...(known ? { default: known.value } : {}),
      label: field.label ?? this.computeLabel?.(field) ?? field.name,
      helper: field.helper ?? this.computeHelper?.(field) ?? "",
    };
  }

  /** For the frame: also while the panel around the form is closed and nothing is drawn. */
  public stats(query: string, changedOnly: boolean): FormStats {
    const fields = flatten(this.schema).map((f) => this._full(f));
    const live = fields.filter((f) => f.active !== false);
    const changed = live.filter((f) => isChanged(f, this.data));
    return {
      changed: changed.length,
      titles: live.map((f) => splitLabel(f.label ?? "")[0]),
      says: [...changed, ...live.filter((f) => !changed.includes(f))]
        .map((f) => phrase(f, this.data, (id) => this._nameOf(id), (value) => colorName(value, this._language)))
        .filter(Boolean),
      called: ["name", "label", "text", "match", "entity"]
        .map((k) => this.data[k])
        .filter((v): v is string => typeof v === "string" && v !== "")
        .map((v) => this._nameOf(v) ?? v)[0],
      hit: query ? fields.some((f) => matches(f, query)) : changedOnly ? changed.length > 0 : true,
    };
  }

  private _nameOf(id: string): string | undefined {
    const hass = this.hass as (HomeAssistant & Record<"areas" | "floors" | "devices", Record<string, { name?: string; name_by_user?: string }> | undefined>) | undefined;
    const known = hass?.areas?.[id] ?? hass?.floors?.[id] ?? hass?.devices?.[id];
    return (hass?.states[id]?.attributes.friendly_name as string | undefined) ?? known?.name_by_user ?? known?.name;
  }

  /** The panels around the form: closed, there is nothing to draw; found by its name, it shows everything. */
  private _around(): { closed: boolean; whole: boolean } {
    let closed = false;
    let whole = false;
    let panel = around<HTMLElement & { shown: boolean; whole: boolean }>(this, "m3-panel");
    while (panel && this._frame?.contains(panel)) {
      closed ||= !panel.shown;
      whole ||= panel.whole;
      panel = around(panel, "m3-panel");
    }
    return { closed, whole };
  }

  private _words = "";
  /** The first halves of all labels in this form. */
  private _titles: string[] = [];

  protected render() {
    const { closed, whole } = this._around();
    if (closed) return nothing;
    const query = whole ? "" : (this.query || this._frame?.query || "").trim();
    const changedOnly = !query && !whole && (this.changedOnly || !!this._frame?.changedOnly);
    this._words = query;
    this._titles = flatten(this.schema).map((f) => splitLabel(this._full(f).label ?? "")[0]);
    const groups: FormField[][] = [];
    for (const raw of flatten(this.schema)) {
      const field = this._full(raw);
      const idle = field.active === false;
      if (query ? !matches(field, query) : idle) continue;
      if (changedOnly && !isChanged(field, this.data)) continue;
      const last = groups[groups.length - 1];
      if (field.child && last) last.push(field);
      else groups.push([field]);
    }
    return groups.map(
      (group) => html`<div class="seg">
        ${group.map((field) => {
          const idle = field.active === false;
          return html`<div class="f ${idle ? "off" : ""}" ?inert=${idle}>${this._field(field)}</div>
            ${idle ? html`<div class="why"><ha-icon icon="mdi:link-variant-off"></ha-icon>${this._t("editor_form_inactive")}</div>` : nothing}`;
        })}
      </div>`,
    );
  }

  private _mark(text: string): TemplateResult | string {
    const word = this._words.split(/\s+/)[0];
    const at = word ? text.toLowerCase().indexOf(word.toLowerCase()) : -1;
    if (at < 0) return text;
    return html`${text.slice(0, at)}<mark>${text.slice(at, at + word.length)}</mark>${text.slice(at + word.length)}`;
  }

  private _dot(field: FormField): TemplateResult | typeof nothing {
    return isChanged(field, this.data) ? html`<i class="dot" title=${this._t("editor_form_changed")}></i>` : nothing;
  }

  /** The label's second half and the helper text; a long one waits behind the info button. */
  private _texts(field: FormField): { title: string; help: string; long: boolean } {
    let [title, more] = splitLabel(field.label ?? "");
    // Two that differ only in the second half keep it in the title.
    if (more && this._titles.filter((t) => t === title).length > 1) [title, more] = [field.label ?? "", ""];
    const help = [more, field.helper].filter(Boolean).join(more && field.helper ? ". " : "");
    return { title, help, long: help.length > 90 };
  }

  private _info(field: FormField): TemplateResult {
    const on = !!this._open[`h-${field.name}`];
    return html`<button
      type="button"
      class="ib"
      aria-expanded=${String(on)}
      aria-label=${`${this._t("editor_form_explain")}: ${this._texts(field).title}`}
      @click=${() => this._toggle(`h-${field.name}`)}
    >
      <ha-icon icon=${on ? "mdi:information" : "mdi:information-outline"}></ha-icon>
    </button>`;
  }

  private _help(field: FormField): TemplateResult | typeof nothing {
    const { help, long } = this._texts(field);
    return help && (!long || this._open[`h-${field.name}`]) ? html`<div class="help">${help}</div>` : nothing;
  }

  private _head(field: FormField, reset = true): TemplateResult {
    const { title, long } = this._texts(field);
    return html`<div class="lab">
        <span class="t" id=${`${this._uid}-${field.name}`}>${this._dot(field)}${this._mark(title)}</span>
        ${long ? this._info(field) : nothing}
        ${reset && isChanged(field, this.data)
          ? this._restore(`${title}: ${this._t("editor_form_reset")}`, () => {
              this._custom = { ...this._custom, [field.name]: false };
              this._emit({ [field.name]: field.default });
            })
          : nothing}
      </div>
      ${this._help(field)}`;
  }

  private _restore(label: string, run: () => void): TemplateResult {
    return html`<button type="button" class="ib" title=${label} aria-label=${label} @click=${run}><ha-icon icon="mdi:restore"></ha-icon></button>`;
  }

  private _field(field: FormField): TemplateResult {
    const type = Object.keys(field.selector)[0];
    const options = (field.selector[type] ?? {}) as SelectorOptions;
    const value = this.data[field.name] ?? field.default;
    switch (field.look) {
      case "shape":
        return this._shape(field, value as IconShape | undefined);
      case "radius":
        return this._radius(field, value as number);
      case "corners":
        return this._corners(field);
      case "color":
        return this._color(field, options);
      case "states":
        return this._states(field);
    }
    if (type === "boolean") {
      return this._switch(field, value === true, (on) => this._emit({ [field.name]: on }));
    }
    if (type === "select" && !options.multiple && !options.custom_value && (options.options?.length ?? 9) <= 5) {
      const choices = options.options!.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
      return html`${this._head(field)}${this._choice(field, choices, value ?? options.unset)}`;
    }
    if (type === "select" && options.multiple && !options.custom_value && !options.reorder && (options.options?.length ?? 99) <= 12) {
      return html`${this._head(field)}${this._several(field, options, Array.isArray(value) ? value : [])}`;
    }
    const slides = type === "number" && options.min !== undefined && options.max !== undefined && (options.mode ?? "slider") === "slider";
    if (slides) {
      return html`${this._head(field)}${this._slider(field.label ?? "", Number(value ?? options.unset ?? options.min), options, (x) => this._emit({ [field.name]: x }))}`;
    }
    if (type === "number") {
      return html`${this._head(field)}${this._number(field.label ?? "", this.data[field.name] as number | undefined, options, (x) => this._emit({ [field.name]: x }))}`;
    }
    if (type === "text" && !options.multiple && ["text", "number"].includes(options.type ?? "text")) {
      const write = (e: Event) => this._emit({ [field.name]: (e.target as HTMLInputElement).value || undefined });
      if (options.multiline) {
        return html`${this._head(field, false)}<textarea
            class="txtf"
            rows="3"
            aria-labelledby=${`${this._uid}-${field.name}`}
            .value=${String(this.data[field.name] ?? "")}
            @input=${write}
          ></textarea>`;
      }
      return html`${this._head(field, false)}<input
          class="txtf"
          type="text"
          inputmode=${options.type === "number" ? "decimal" : "text"}
          placeholder=${options.placeholder ?? ""}
          aria-labelledby=${`${this._uid}-${field.name}`}
          .value=${String(this.data[field.name] ?? "")}
          @input=${options.lazy ? nothing : write}
          @change=${options.lazy ? write : nothing}
        />`;
    }
    if (type === "time") return html`${this._head(field, false)}${this._time(field)}`;
    return this._homeAssistant(field, type, options, value);
  }

  /** The device's own clock to pick from; written as Home Assistant writes it, with seconds. */
  private _time(field: FormField): TemplateResult {
    const value = (this.data[field.name] as string | undefined) ?? "";
    const clear = `${this._texts(field).title}: ${this._t("editor_form_reset")}`;
    return html`<div class="txtf time">
      <ha-icon icon="mdi:clock-outline"></ha-icon>
      <input
        type="time"
        aria-labelledby=${`${this._uid}-${field.name}`}
        .value=${value.slice(0, 5)}
        @click=${(e: Event) => {
          try {
            (e.target as HTMLInputElement).showPicker?.();
          } catch {
            // Not allowed here: the field can still be typed in.
          }
        }}
        @change=${(e: Event) => {
          const time = (e.target as HTMLInputElement).value;
          if (time) this._emit({ [field.name]: `${time.slice(0, 5)}:00` });
          else if (field.required) (e.target as HTMLInputElement).value = value.slice(0, 5);
          else this._emit({ [field.name]: undefined });
        }}
      />
      ${value && !field.required
        ? html`<button type="button" class="ib" title=${clear} aria-label=${clear} @click=${() => this._emit({ [field.name]: undefined })}>
            <ha-icon icon="mdi:close"></ha-icon>
          </button>`
        : nothing}
    </div>`;
  }

  private _homeAssistant(field: FormField, type: string, options: SelectorOptions, value: unknown): TemplateResult {
    const row = !options.multiple && ROWS.has(type);
    // In one piece: a second line here belongs to the value.
    const title = field.label ?? "";
    // An icon field shows its placeholder's icon too, with nothing chosen.
    const picture = row && !["ui_action", "select", "attribute"].includes(type) && !!(value || (type === "icon" && options.placeholder));
    const placeholder = type === "entity" ? this._t("editor_form_none_set") : this._t("editor_automatic");
    // Several values, a time, a template: under a title like every other field.
    if (!row) {
      return html`${this._head(field)}
        <div class="ha">
          <ha-selector
            .hass=${this.hass}
            .selector=${field.selector}
            .value=${value}
            .required=${false}
            aria-label=${title}
            @value-changed=${(e: CustomEvent) => {
              e.stopPropagation();
              this._emit({ [field.name]: e.detail.value });
            }}
          ></ha-selector>
        </div>`;
    }
    return html`<div class="ha ${picture ? "pic" : ""}" data-row>
      <div class="own" aria-hidden="true">
        <b>${this._dot(field)}${this._mark(title)}</b>${value || type === "ui_action" ? nothing : html`<small>${placeholder}</small>`}
      </div>
      <ha-selector
        .hass=${this.hass}
        .selector=${field.selector}
        .value=${value}
        .label=${title}
        .required=${type === "select"}
        @value-changed=${(e: CustomEvent) => {
          e.stopPropagation();
          this._emit({ [field.name]: e.detail.value });
        }}
      ></ha-selector>
      ${field.helper ? html`<div class="help">${field.helper}</div>` : nothing}
    </div>`;
  }

  /** Several of a few: chips to switch on and off, in the order they were picked. */
  private _several(field: FormField, options: SelectorOptions, value: string[]): TemplateResult {
    const choices = options.options!.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
    return html`<div class="chips" role="group" aria-labelledby=${`${this._uid}-${field.name}`}>
      ${choices.map((o) => {
        const on = value.includes(o.value);
        return html`<label class="opt"
          ><input
            type="checkbox"
            .checked=${on}
            @change=${() => this._emit({ [field.name]: on ? value.filter((v) => v !== o.value) : [...value, o.value] })}
          /><span class="face">${on ? (options.ordered ? html`<b class="nr">${value.indexOf(o.value) + 1}</b>` : html`<ha-icon icon="mdi:check"></ha-icon>`) : nothing}${this._mark(o.label)}</span></label
        >`;
      })}
    </div>`;
  }

  private _switch(field: FormField, on: boolean, set: (on: boolean) => void): TemplateResult {
    const { title, long } = this._texts(field);
    const id = `${this._uid}-${field.name}-s`;
    return html`<div class="swrow">
        <label class="t" for=${id}>${this._dot(field)}${this._mark(title)}</label>
        ${long ? this._info(field) : nothing}
        <label class="sw"
          ><input id=${id} type="checkbox" role="switch" .checked=${on} @change=${(e: Event) => set((e.target as HTMLInputElement).checked)} /><i class="track"
            ><b><ha-icon icon="mdi:check"></ha-icon></b></i
        ></label>
      </div>
      ${this._help(field)}`;
  }

  /** Short words are joined buttons, longer ones chips, explained ones a list. */
  private _choice(field: FormField, choices: { value: string; label: string }[], value: unknown): TemplateResult {
    const parts = choices.map((c) => splitLabel(c.label));
    const longest = Math.max(...choices.map((c) => c.label.length));
    const kind = parts.some((p) => p[1]) ? "list" : choices.length <= 4 && longest <= (choices.length > 3 ? 9 : 13) ? "joined" : "chips";
    return html`<div class=${kind} role="radiogroup" aria-labelledby=${`${this._uid}-${field.name}`}>
      ${choices.map(
        (c, i) => html`<label class="opt">
          <input type="radio" name=${`${this._uid}-${field.name}-r`} .checked=${c.value === value} @change=${() => this._emit({ [field.name]: c.value })} />
          <span class="face"
            >${kind !== "list"
              ? nothing
              : field.look === "fill"
                ? html`<i class="fillpic ${c.value}"><ha-icon icon="mdi:lightbulb"></ha-icon></i>`
                : html`<i class="radio"></i>`}<span class="w">${parts[i][0]}${parts[i][1] ? html`<small>${parts[i][1]}</small>` : nothing}</span></span
          >
        </label>`,
      )}
    </div>`;
  }

  private _number(label: string, value: number | undefined, o: SelectorOptions, set: (x: number | undefined) => void): TemplateResult {
    const step = Number(o.step) || 1;
    const clamp = (x: number) => Math.max(o.min ?? -Infinity, Math.min(o.max ?? Infinity, x));
    // Without a value the first step starts at the least one that makes sense.
    const go = (by: number) => set(value === undefined ? clamp(o.min ?? 0) : clamp(Math.round((value + by) * 1000) / 1000));
    return html`<div class="num">
      <button type="button" aria-label=${`${label}: ${this._t("editor_form_less")}`} @click=${() => go(-step)}><ha-icon icon="mdi:minus"></ha-icon></button>
      <label
        ><input
          inputmode="decimal"
          aria-label=${label}
          placeholder=${this._t("editor_automatic")}
          .value=${value === undefined ? "" : String(value)}
          @change=${(e: Event) => {
            const raw = (e.target as HTMLInputElement).value.trim().replace(",", ".");
            const parsed = Number(raw);
            // Not a number: what was there stays.
            if (raw !== "" && !Number.isFinite(parsed)) (e.target as HTMLInputElement).value = value === undefined ? "" : String(value);
            else set(raw === "" ? undefined : clamp(parsed));
          }}
        />${value === undefined ? nothing : html`<span>${o.unit_of_measurement ?? ""}</span>`}</label
      >
      <button type="button" aria-label=${`${label}: ${this._t("editor_form_more")}`} @click=${() => go(step)}><ha-icon icon="mdi:plus"></ha-icon></button>
    </div>`;
  }

  private _slider(label: string, value: number, o: SelectorOptions, set: (x: number) => void): TemplateResult {
    const [min, max] = [o.min ?? 0, o.max ?? 100];
    const unit = o.unit_of_measurement ? ` ${o.unit_of_measurement}` : "";
    return html`<label class="rng"
      ><input
        type="range"
        min=${min}
        max=${max}
        step=${o.step ?? 1}
        aria-label=${label}
        style=${`--p: ${((value - min) / (max - min || 1)) * 100}%`}
        .value=${String(value)}
        @input=${(e: Event) => set(Number((e.target as HTMLInputElement).value))}
      /><b>${o.percent ? `${Math.round(value * 100)} %` : `${value}${unit}`}</b></label
    >`;
  }

  private _shape(field: FormField, value: IconShape | undefined): TemplateResult {
    const name = (s: IconShape | undefined) => this._t(s ? (`editor_icon_shape_${s}` as TranslationKey) : "editor_icon_shape_default");
    return html`${this._head(field)}
      <div class="now">${name(value)}</div>
      <div class="shapes" role="radiogroup" aria-labelledby=${`${this._uid}-${field.name}`}>
        ${[undefined, ...ICON_SHAPES].map(
          (s) => html`<label title=${name(s)}>
            <input type="radio" name=${`${this._uid}-shape`} aria-label=${name(s)} .checked=${s === value} @change=${() => this._emit({ [field.name]: s })} />
            <span class="cell"><i class=${s ? "" : "auto"} style=${s ? iconShapeCss(s) : ""}></i></span>
          </label>`,
        )}
      </div>`;
  }

  private _presets(px: number, key: string, label: string, sizes: Record<string, number>, set: (px: number) => void): TemplateResult {
    const hit = Object.entries(sizes).find(([, v]) => v === px)?.[0];
    const selected = this._custom[key] || !hit ? "custom" : hit;
    const names: Record<string, TranslationKey> = {
      eckig: "editor_radius_square",
      leicht_rund: "editor_radius_soft",
      rund: "editor_radius_round",
      custom: "editor_form_own",
    };
    return html`<div class="joined tall" role="radiogroup" aria-label=${label}>
        ${[...Object.keys(sizes), "custom"].map(
          (k) => html`<label class="opt">
            <input
              type="radio"
              name=${`${this._uid}-${key}-p`}
              .checked=${k === selected}
              @change=${() => {
                this._custom = { ...this._custom, [key]: k === "custom" };
                if (k !== "custom") set(sizes[k]);
              }}
            />
            <span class="face"
              ><i class="cor" style=${k === "custom" ? "border: none" : `border-top-left-radius: ${Math.min(sizes[k], 28) * 0.72}px`}
                >${k === "custom" ? html`<ha-icon icon="mdi:tune-variant"></ha-icon>` : nothing}</i
              ><span class="w">${this._t(names[k])}</span></span
            >
          </label>`,
        )}
      </div>
      ${selected === "custom" ? this._number(label, px, { min: 0, step: 1, unit_of_measurement: "px" }, (x) => set(x ?? 0)) : nothing}`;
  }

  private _sizes(field: FormField): Record<string, number> {
    return (field.selector[Object.keys(field.selector)[0]] as SelectorOptions | undefined)?.presets ?? RADIUS_PRESETS;
  }

  private _radius(field: FormField, value: number): TemplateResult {
    return html`${this._head(field)}${this._presets(value, field.name, field.label ?? "", this._sizes(field), (px) => this._emit({ [field.name]: px }))}`;
  }

  private _corners(field: FormField): TemplateResult {
    const base = (this.data.radius as number | undefined) ?? (field.default as number);
    const corners = this.data.corners as Record<string, number> | undefined;
    const px = (k: string) => corners?.[k] ?? base;
    const name = (k: string) => this._t(`editor_corner_${k}` as TranslationKey);
    return html`${this._switch(field, !!corners, (on) => this._emit({ corners: on ? {} : undefined }))}
      ${corners
        ? html`<div class="cbox" role="radiogroup" aria-label=${field.label ?? ""} style=${`border-radius: ${CORNERS.map((k) => `${Math.min(px(k), 60)}px`).join(" ")}`}>
              ${CORNERS.map(
                (k) => html`<label class=${k}
                  ><input type="radio" name=${`${this._uid}-corner`} aria-label=${name(k)} .checked=${this._corner === k} @change=${() => (this._corner = k)} /><span
                    >${px(k)}</span
                  ></label
                >`,
              )}<em>${name(this._corner)}</em>
            </div>
            ${this._presets(px(this._corner), this._corner, name(this._corner), this._sizes(field), (x) => this._emit({ corners: { ...corners, [this._corner]: x } }))}`
        : nothing}`;
  }

  private _palette(key: string, label: string, value: string | undefined, set: (x: string | undefined) => void): TemplateResult {
    const own = (!!value && !(SWATCHES as readonly string[]).includes(value)) || !!this._open[`own-${key}`];
    const ownName = this._t("editor_form_color_own");
    return html`<div class="pal" role="radiogroup" aria-label=${label}>
        ${SWATCHES.map(
          (c) => html`<label title=${colorName(c, this._language)}
            ><input
              type="radio"
              name=${`${this._uid}-c-${key}`}
              aria-label=${colorName(c, this._language)}
              .checked=${value === c && !own}
              @change=${() => {
                this._open = { ...this._open, [`own-${key}`]: false };
                set(c);
              }}
            /><span style=${`--c: ${colorCss(c)}`}
              >${c === "primary" ? html`<ha-icon class="th" icon="mdi:palette-swatch-outline"></ha-icon>` : nothing}<ha-icon class="ok" icon="mdi:check"></ha-icon></span
          ></label>`,
        )}
        <label title=${ownName}
          ><input type="radio" name=${`${this._uid}-c-${key}`} aria-label=${ownName} .checked=${own} @change=${() => (this._open = { ...this._open, [`own-${key}`]: true })} /><span
            class="own"
            ><ha-icon icon="mdi:eyedropper"></ha-icon></span
        ></label>
      </div>
      ${own
        ? html`<div class="owncol">
            <input type="color" aria-label=${ownName} .value=${this._hex(value)} @input=${(e: Event) => set((e.target as HTMLInputElement).value)} />
            <input
              type="text"
              aria-label=${ownName}
              placeholder=${this._t("editor_color_placeholder")}
              .value=${value ?? ""}
              @change=${(e: Event) => set((e.target as HTMLInputElement).value.trim() || undefined)}
            />
          </div>`
        : nothing}`;
  }

  private _hex(value: string | undefined): string {
    const css = colorCss(value) ?? "";
    return /^#[0-9a-f]{6}$/i.test(css) ? css : "#888888";
  }

  private _color(field: FormField, o: SelectorOptions): TemplateResult {
    const value = this.data[field.name] as string | undefined;
    const strength = strengthKey(field);
    const percent = strength ? ((this.data[strength] as number | undefined) ?? o.opacity ?? 0) : undefined;
    const on = !!this._open[`c-${field.name}`];
    // The part in brackets tells two colours apart, so it stays with the name.
    const title = field.label ?? "";
    const help = field.helper;
    const label = this._t("editor_opacity");
    return html`<button type="button" class="crow" aria-expanded=${String(on)} @click=${() => this._toggle(`c-${field.name}`)}>
        <i class="sw2 ${value || o.css ? "" : "none"}" style=${`--c: ${colorCss(value) ?? colorCss(o.css) ?? "transparent"}`}></i>
        <span class="t"
          >${this._dot(field)}${this._mark(title)}<small>${colorName(value, this._language)}${percent === undefined ? "" : ` · ${percent} %`}</small></span
        >
        <span class="arr2"><ha-icon class="chev ${on ? "x" : ""}" icon="mdi:chevron-down"></ha-icon></span>
      </button>
      ${on
        ? html`${help ? html`<div class="help">${help}</div>` : nothing}
            ${this._palette(field.name, title, value, (x) => this._emit({ [field.name]: x }))}
            ${strength
              ? html`<label class="rng"
                  ><span>${label}</span
                  ><input
                    type="range"
                    min="0"
                    max="100"
                    aria-label=${`${title}: ${label}`}
                    style=${`--p: ${percent}%`}
                    .value=${String(percent)}
                    @input=${(e: Event) => this._emit({ [strength]: Number((e.target as HTMLInputElement).value) })}
                  /><b>${percent} %</b></label
                >`
              : nothing}
            ${isChanged(field, this.data)
              ? html`<button type="button" class="txt" @click=${() => this._emit({ [field.name]: undefined, ...(strength ? { [strength]: undefined } : {}) })}>
                  <ha-icon icon="mdi:restore"></ha-icon>${this._t("editor_form_reset")}
                </button>`
              : nothing}`
        : nothing}`;
  }

  private _states(field: FormField): TemplateResult {
    const map = (this.data[field.name] ?? {}) as Record<string, string>;
    const current = this._state;
    const set = (key: string, color: string | undefined) => {
      const { [key]: _old, ...rest } = map;
      const next = color ? { ...rest, [key]: color } : rest;
      this._emit({ [field.name]: Object.keys(next).length ? next : undefined });
    };
    return html`${this._head(field)}
      <div class="chips st">
        ${(field.keys ?? []).map(
          (k) => html`<button type="button" class="stc" aria-expanded=${String(current === k)} @click=${() => (this._state = current === k ? undefined : k)}>
            <i class=${map[k] ? "" : "none"} style=${`--c: ${colorCss(map[k]) ?? "transparent"}`}></i>${stateName(k, this._language)}
          </button>`,
        )}
      </div>
      ${current
        ? html`<div class="sub">
            <div class="lab">
              <span class="t">${stateName(current, this._language)}: ${colorName(map[current], this._language)}</span>
              ${map[current] ? this._restore(this._t("editor_form_reset"), () => set(current, undefined)) : nothing}
            </div>
            ${this._palette(`s-${current}`, stateName(current, this._language), map[current], (x) => set(current, x))}
          </div>`
        : nothing}`;
  }

  static styles = css`
    :host { display: flex; flex-direction: column; gap: 2px; font-size: 15px; color: var(--primary-text-color); }
    :host([empty]) { display: none; }
    :host([lead]) .seg:first-child { border-top-left-radius: 28px; border-top-right-radius: 28px; }
    :host([lead]) .seg:last-child { border-bottom-left-radius: 28px; border-bottom-right-radius: 28px; }
    ha-icon { --mdc-icon-size: 20px; }
    .seg { background: var(--m3e-seg); border-radius: var(--m3e-seg-radius, 8px); padding: 8px 16px; }
    .f + .f, .f + h4 { margin-top: 4px; }
    .child:not(:first-child) { margin-left: 0; padding-top: 4px; }
    h4 { margin: 4px 0 8px; font-size: 13px; font-weight: 600; color: var(--primary-color); }
    .f + h4 { margin-top: 16px; }
    .off { opacity: .45; }
    .why { display: flex; gap: 6px; align-items: center; font-size: 12px; color: var(--secondary-text-color); padding-bottom: 6px; }
    .why ha-icon { --mdc-icon-size: 16px; }
    mark { background: color-mix(in srgb, var(--primary-color) 35%, transparent); color: inherit; border-radius: 4px; }
    .t { flex: 1; min-width: 0; font-weight: 500; line-height: 1.3; overflow-wrap: break-word; }
    .t small, .w small { display: block; font-size: 12px; font-weight: 400; color: var(--secondary-text-color); margin-top: 2px; line-height: 1.35; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--primary-color); margin-right: 8px; vertical-align: 1px; }
    .dot.side { position: absolute; left: -12px; top: 24px; margin: 0; }
    .lab { display: flex; align-items: center; min-height: 40px; padding: 4px 0; box-sizing: border-box; }
    .help { font-size: 13px; line-height: 1.4; color: var(--secondary-text-color); padding: 0 0 10px; }
    .ib { all: unset; flex: none; width: 48px; height: 48px; margin: -4px 0; display: grid; place-items: center; border-radius: 50%; cursor: pointer; color: var(--secondary-text-color); }
    .lab .ib:last-of-type { margin-right: -14px; }
    .ib:hover { background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent); }
    button:focus-visible, .num input:focus-visible, .owncol input:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    input[type="radio"], input[type="checkbox"] { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; pointer-events: none; }
    label { position: relative; cursor: pointer; }

    .swrow { display: flex; align-items: center; }
    .swrow > .t { min-height: 48px; padding: 6px 0; box-sizing: border-box; align-content: center; }
    .sw { flex: none; display: flex; align-items: center; min-height: 48px; padding-left: 12px; }
    .swrow .ib + .sw { padding-left: 0; }
    .track { flex: none; width: 52px; height: 32px; box-sizing: border-box; border-radius: 16px; border: 2px solid var(--m3e-outline); background: var(--m3e-field); position: relative; transition: background ${sp("default-effects")}, border-color ${sp("default-effects")}; }
    .track b { position: absolute; top: 6px; left: 6px; width: 16px; height: 16px; border-radius: 50%; background: var(--m3e-outline); display: grid; place-items: center; transition: all ${sp("fast-spatial")}; }
    .track b ha-icon { --mdc-icon-size: 16px; opacity: 0; color: var(--primary-color); }
    input:checked + .track { background: var(--primary-color); border-color: var(--primary-color); }
    input:checked + .track b { top: 2px; left: 22px; width: 24px; height: 24px; background: var(--m3e-on); }
    input:checked + .track b ha-icon { opacity: 1; }
    .sw:active .track b { transform: scale(1.12); }
    input:focus-visible + .track { outline: 2px solid var(--primary-color); outline-offset: 2px; }

    .joined { display: flex; gap: 2px; margin-bottom: 8px; }
    .joined .opt { flex: 1 1 0; min-width: 0; }
    .joined .face { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 48px; padding: 0 4px; box-sizing: border-box; text-align: center; font-size: 14px; font-weight: 500; background: var(--m3e-field); border-radius: 8px; transition: border-radius ${sp("fast-spatial")}, background ${sp("default-effects")}; }
    .joined.tall .face { min-height: 68px; font-size: 13px; }
    .joined .opt:first-child .face { border-radius: 24px 8px 8px 24px; }
    .joined .opt:last-child .face { border-radius: 8px 24px 24px 8px; }
    .joined .opt input:checked + .face { background: var(--primary-color); color: var(--m3e-on); border-radius: 28px; }
    .joined .opt:active input + .face { border-radius: 16px; }
    input:focus-visible + .face, .shapes input:focus-visible + span, .pal input:focus-visible + span, .cbox input:focus-visible + span { outline: 2px solid var(--primary-color); outline-offset: 2px; z-index: 1; position: relative; }
    .cor { width: 24px; height: 20px; border: 2.5px solid currentColor; border-right: none; border-bottom: none; box-sizing: border-box; display: grid; place-items: center; }

    .chips { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-bottom: 8px; }
    .chips .face, .stc { display: inline-flex; align-items: center; gap: 8px; height: 40px; margin: 4px 0; padding: 0 16px; box-sizing: border-box; font-size: 14px; font-weight: 500; border-radius: 20px; background: var(--m3e-field); transition: border-radius ${sp("fast-spatial")}, background ${sp("default-effects")}; }
    .chips input:checked + .face { background: var(--primary-color); color: var(--m3e-on); border-radius: 12px; }
    .chips .opt { min-height: 48px; }
    .chips .nr { min-width: 20px; height: 20px; border-radius: 10px; display: grid; place-items: center; font-size: 12px; background: color-mix(in srgb, var(--m3e-on) 20%, transparent); }
    .stc { border: none; font-family: inherit; color: inherit; cursor: pointer; padding: 0 14px 0 12px; }
    .stc[aria-expanded="true"] { border-radius: 12px; box-shadow: inset 0 0 0 2px var(--primary-color); }
    .stc { position: relative; }
    .stc::after { content: ""; position: absolute; inset: -4px 0; }
    .stc i { width: 16px; height: 16px; border-radius: 50%; background: var(--c); }
    .stc i.none { box-sizing: border-box; border: 1.5px dashed var(--m3e-outline); }

    .list { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; }
    .list .face { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 8px 12px; box-sizing: border-box; background: var(--m3e-field); border-radius: 8px; transition: border-radius ${sp("fast-spatial")}, background ${sp("default-effects")}; }
    .list .opt:first-child .face { border-radius: 16px 16px 8px 8px; }
    .list .opt:last-child .face { border-radius: 8px 8px 16px 16px; }
    .list .opt input:checked + .face { background: color-mix(in srgb, var(--primary-color) 22%, var(--m3e-seg)); border-radius: 16px; }
    .list .w { flex: 1; font-size: 14px; font-weight: 500; }
    .radio { flex: none; width: 20px; height: 20px; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--m3e-outline); }
    input:checked + .face .radio { border: 6px solid var(--primary-color); }
    .fillpic { flex: none; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; }
    .fillpic.tint { background: color-mix(in srgb, var(--m3e-accent) 24%, var(--m3e-seg)); color: var(--m3e-accent); }
    .fillpic.solid { background: var(--m3e-accent); color: #1c1c1c; }

    .now { font-size: 13px; color: var(--secondary-text-color); margin: -6px 0 6px; }
    .shapes { display: grid; grid-template-columns: repeat(auto-fill, minmax(48px, 1fr)); gap: 4px; margin-bottom: 8px; }
    .shapes .cell { display: grid; place-items: center; height: 52px; border-radius: 16px; }
    .shapes i { width: 32px; height: 32px; background: color-mix(in srgb, var(--primary-text-color) 38%, var(--m3e-seg)); }
    .shapes i.auto { background: none; box-sizing: border-box; border: 2px dashed var(--m3e-outline); border-radius: 12px; }
    .shapes input:checked + .cell { background: color-mix(in srgb, var(--primary-color) 24%, var(--m3e-seg)); }
    .shapes input:checked + .cell i:not(.auto) { background: var(--primary-color); }
    .shapes input:checked + .cell i.auto { border-color: var(--primary-color); }

    .num { display: flex; gap: 2px; height: 48px; margin-bottom: 8px; }
    .num button { all: unset; flex: none; width: 56px; display: grid; place-items: center; background: var(--m3e-field); border-radius: 24px 8px 8px 24px; cursor: pointer; }
    .num button:last-child { border-radius: 8px 24px 24px 8px; }
    .num button:active { border-radius: 16px; }
    .num label { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 4px; background: var(--m3e-field); border-radius: 8px; font-variant-numeric: tabular-nums; }
    .num input { all: unset; width: 100%; height: 48px; text-align: center; font-weight: 600; font-size: 16px; border-radius: 8px; }
    .num input::placeholder { color: var(--secondary-text-color); font-weight: 400; font-size: 14px; }
    .num label span { position: absolute; right: 14px; font-size: 13px; color: var(--secondary-text-color); }

    .cbox { position: relative; height: 128px; margin: 4px 0 12px; background: var(--m3e-field); display: grid; place-items: center; transition: border-radius ${sp("default-spatial")}; }
    .cbox em { font-style: normal; font-size: 14px; color: var(--secondary-text-color); }
    .cbox label { position: absolute; width: 48px; height: 48px; display: grid; place-items: center; }
    .cbox span { min-width: 36px; height: 32px; display: grid; place-items: center; border-radius: 16px; font-size: 13px; font-weight: 600; background: var(--m3e-seg); }
    .cbox input:checked + span { background: var(--primary-color); color: var(--m3e-on); }
    .top_left { top: 8px; left: 8px; } .top_right { top: 8px; right: 8px; } .bottom_right { bottom: 8px; right: 8px; } .bottom_left { bottom: 8px; left: 8px; }

    .crow { all: unset; box-sizing: border-box; width: 100%; min-height: 56px; display: flex; align-items: center; gap: 12px; cursor: pointer; border-radius: 12px; }
    .sw2 { flex: none; width: 36px; height: 36px; border-radius: 12px; background: var(--c); }
    .sw2.none { box-sizing: border-box; border: 2px dashed var(--m3e-outline); }
    .arr2 { flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent); --mdc-icon-size: 18px; }
    .arr2 .chev { --mdc-icon-size: 18px; }
    .chev { color: var(--secondary-text-color); transition: transform ${sp("fast-spatial")}; }
    .chev.x { transform: rotate(180deg); }
    .pal { display: grid; grid-template-columns: repeat(6, 1fr); gap: 0 4px; }
    .pal label { height: 48px; display: grid; place-items: center; }
    .pal span { width: 38px; height: 38px; border-radius: 50%; background: var(--c); display: grid; place-items: center; color: #1c1c1c; transition: border-radius ${sp("fast-spatial")}; }
    .pal label:first-child span { color: var(--m3e-on); }
    .pal .ok { display: none; }
    .pal input:checked + span { border-radius: 12px; }
    .pal input:checked + span .ok { display: inline-flex; }
    .pal input:checked + span .th { display: none; }
    .pal .own { background: var(--m3e-field); color: var(--primary-text-color) !important; }
    .pal input:checked + .own { box-shadow: inset 0 0 0 2px var(--primary-color); }
    .owncol { display: flex; gap: 8px; margin: 6px 0; }
    .owncol input { height: 48px; box-sizing: border-box; border: none; background: var(--m3e-field); color: inherit; font: inherit; border-radius: 12px; }
    .owncol input[type="color"] { width: 56px; padding: 8px; cursor: pointer; }
    .owncol input[type="text"] { flex: 1; min-width: 0; padding: 0 14px; }
    .rng { display: flex; align-items: center; gap: 12px; min-height: 48px; font-size: 13px; }
    .rng b { min-width: 44px; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
    .rng input { flex: 1; min-width: 0; appearance: none; height: 48px; margin: 0; background: none; cursor: pointer; }
    .rng input::-webkit-slider-runnable-track { height: 16px; border-radius: 8px; background: linear-gradient(90deg, var(--primary-color) calc(var(--p) - 3px), transparent 0 calc(var(--p) + 3px), var(--m3e-field) 0); }
    .rng input::-webkit-slider-thumb { appearance: none; width: 4px; height: 36px; margin-top: -10px; border-radius: 2px; background: var(--primary-color); }
    .rng input::-moz-range-track { height: 16px; border-radius: 8px; background: var(--m3e-field); }
    .rng input::-moz-range-progress { height: 16px; border-radius: 8px; background: var(--primary-color); }
    .rng input::-moz-range-thumb { width: 4px; height: 36px; border: none; border-radius: 2px; background: var(--primary-color); }
    .rng input:focus-visible { outline: 2px solid var(--primary-color); border-radius: 12px; }
    .txt { all: unset; display: inline-flex; align-items: center; gap: 8px; height: 48px; font-size: 14px; font-weight: 600; color: var(--primary-color); cursor: pointer; }
    .sub { border-top: 1px solid var(--divider-color); margin-top: 4px; padding-top: 4px; }
    .ha { position: relative; margin: 0 -16px; }
    .seg > .f:first-child > .ha { margin-top: -8px; }
    .seg > .f:last-child > .ha { margin-bottom: -8px; }
    .ha > .own { display: none; }
    .ha.dressed > .own { display: block; position: absolute; z-index: 1; top: 13px; inset-inline: 16px 100px; pointer-events: none; }
    .ha { --m3e-row-start: 16px; }
    .ha.dressed { --ha-color-form-background: transparent; --ha-color-border-neutral-loud: transparent; }
    .ha.pic { --m3e-row-start: 12px; }
    .ha.pic > .own { inset-inline-start: 68px; }
    .own b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 15px; font-weight: 500; line-height: 20px; overflow: hidden; }
    .own small { display: block; margin-top: 2px; font-size: 12px; line-height: 1.35; color: var(--secondary-text-color); }
    .ha:not([data-row]) { margin: 0; padding: 4px 0 8px; }
    .seg > .f:last-child > .ha:not([data-row]) { margin-bottom: 0; }
    .ha[data-row]:not(.dressed) { padding: 4px 16px; }
    .ha:not(.dressed) { --ha-color-form-background: var(--m3e-field); --ha-border-radius-sm: 12px; }
    .ha .help { padding: 0 16px 10px; }
    .txtf { display: block; box-sizing: border-box; width: 100%; height: 48px; margin-bottom: 8px; padding: 0 16px; border: none; border-radius: 16px; background: var(--m3e-field); color: inherit; font: inherit; font-size: 15px; }
    .time { display: flex; align-items: center; gap: 12px; padding-inline-end: 4px; }
    .time > ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); }
    .time input { flex: 1; min-width: 0; height: 100%; padding: 0; border: none; outline: none; background: none; color: inherit; color-scheme: var(--m3e-scheme, light dark); font: inherit; -webkit-appearance: none; appearance: none; }
    .time input::-webkit-calendar-picker-indicator { display: none; }
    .time input::-webkit-date-and-time-value { text-align: start; }
    .time:focus-within { outline: 2px solid var(--primary-color); }
    textarea.txtf { height: auto; padding: 12px 16px; line-height: 1.4; resize: vertical; }
    .txtf:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 0; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
  `;
}

/** A folding section: joined to its neighbours while closed, on its own while open. */
@customElement("m3-form-section")
export class M3FormSection extends LitElement {
  @property({ attribute: false }) public heading = "";
  @property({ attribute: false }) public icon = "";
  @property({ attribute: false }) public summary = "";
  @property({ attribute: false }) public changedLabel = "";
  @property({ attribute: false }) public count = 0;
  @property({ type: Boolean, reflect: true }) public open = false;
  @property({ type: Boolean, reflect: true }) public first = false;
  @property({ type: Boolean, reflect: true }) public last = false;

  protected render() {
    return html`<h3>
        <button type="button" aria-expanded=${String(this.open)} @click=${() => this.dispatchEvent(new CustomEvent("m3-toggle"))}>
          <span class="well"><ha-icon icon=${this.icon}></ha-icon></span>
          <span class="tx"><b>${this.heading}</b>${this.summary ? html`<small>${this.summary}</small>` : nothing}</span>
          ${this.count ? html`<span class="n" aria-label=${`${this.changedLabel}: ${this.count}`}>${this.count}</span>` : nothing}
          <span class="arr"><ha-icon icon="mdi:chevron-down"></ha-icon></span>
        </button>
      </h3>
      ${this.open ? html`<div class="body"><slot></slot></div>` : nothing}`;
  }

  static styles = css`
    :host { display: block; }
    h3 { margin: 0; font: inherit; }
    button { all: unset; box-sizing: border-box; width: 100%; min-height: 64px; padding: 10px 16px 10px 12px; display: flex; align-items: center; gap: 12px; cursor: pointer; background: var(--m3e-seg); border-radius: 8px; color: var(--primary-text-color); transition: border-radius ${sp("default-spatial")}, background ${sp("default-effects")}; }
    button:hover { background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-low, 4%), var(--m3e-seg)); }
    button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; position: relative; z-index: 1; }
    :host([first]) button { border-top-left-radius: 28px; border-top-right-radius: 28px; }
    :host([last]:not([open])) button { border-bottom-left-radius: 28px; border-bottom-right-radius: 28px; }
    .well { flex: none; width: 44px; height: 44px; border-radius: 16px; display: grid; place-items: center; background: color-mix(in srgb, var(--primary-color) 20%, var(--m3e-seg)); color: var(--primary-color); --mdc-icon-size: 22px; transition: border-radius ${sp("fast-spatial")}, background ${sp("default-effects")}; }
    :host([open]) .well { background: var(--primary-color); color: var(--m3e-on); }
    .tx { flex: 1; min-width: 0; }
    .tx b { display: block; font-size: 15px; font-weight: 700; line-height: 1.25; }
    .tx small { display: block; margin-top: 2px; font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .n { flex: none; min-width: 24px; height: 24px; box-sizing: border-box; padding: 0 7px; border-radius: 12px; display: grid; place-items: center; font-size: 12px; font-weight: 700; background: color-mix(in srgb, var(--primary-color) 22%, var(--m3e-seg)); color: color-mix(in srgb, var(--primary-color) 60%, var(--primary-text-color)); }
    .arr { flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent); color: var(--secondary-text-color); --mdc-icon-size: 18px; transition: border-radius ${sp("fast-spatial")}; }
    .arr ha-icon { transform: rotate(-90deg); transition: transform ${sp("fast-spatial")}; }
    :host([open]) .arr { border-radius: 8px; }
    :host([open]) .arr ha-icon { transform: none; }
    .body { display: flex; flex-direction: column; gap: 2px; margin-top: 2px; border-radius: 8px 8px 28px 28px; overflow: clip; animation: in ${sp("default-spatial")}; }
    @keyframes in { from { opacity: 0; transform: translateY(-8px); } }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-form": M3Form;
    "m3-form-section": M3FormSection;
  }
}
