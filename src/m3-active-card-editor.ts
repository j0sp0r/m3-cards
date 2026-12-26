import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { ActiveEntityConfig, HomeAssistant, LovelaceCardEditor, M3ActiveCardConfig } from "./types";
import { ACTIVE_LONG_ON, DEFAULT_ACTIVE_DOMAINS, DEFAULT_ACTIVE_MAX_ITEMS, DEFAULT_ACTIVE_RADIUS } from "./const";
import { localize, type TranslationKey } from "./localize";
import { initAppearanceState, renderSimpleAppearance, type AppearanceState } from "./shared/appearance-editor";
import { editorStyles, fireEvent, type SchemaEntry } from "./shared/editor-helpers";
import { asList, devicePowerSensor, entryOf, kindOf } from "./shared/active-devices";

const DOMAINS = [...DEFAULT_ACTIVE_DOMAINS] as string[];
const KINDS = Object.keys(ACTIVE_LONG_ON) as (keyof typeof ACTIVE_LONG_ON)[];
type Data = Record<string, unknown>;

@customElement("m3-active-card-editor")
export class M3ActiveCardEditor extends LitElement implements LovelaceCardEditor<M3ActiveCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ActiveCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3ActiveCardConfig): void {
    this._appearance = initAppearanceState(config, DEFAULT_ACTIVE_RADIUS);
    this._config = config;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(next: M3ActiveCardConfig): void {
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  private _label = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      picked: "editor_active_entities",
      name: "editor_name",
      icon: "editor_icon",
      color: "editor_active_color",
      label: "editor_active_label",
      domains: "editor_active_domains",
      areas: "editor_active_areas",
      ex_entities: "editor_active_ex_entities",
      ex_areas: "editor_active_ex_areas",
      ex_labels: "editor_active_ex_labels",
      view: "editor_active_view",
      columns: "editor_active_columns",
      max_items: "editor_active_max_items",
      show_header: "editor_timer_show_header",
      show_filters: "editor_active_show_filters",
      show_all_off: "editor_active_show_all_off",
      when_empty: "editor_active_when_empty",
      in_use_above: "editor_active_in_use_above",
      in_use_action: "editor_active_in_use_action",
      in_use_entity: "editor_active_in_use_entity",
      power_entity: "editor_active_power_entity",
      protected: "editor_active_protected",
      confirm_all: "editor_active_confirm_all",
      media_off: "editor_active_media_off",
      long_light: "active_kind_light",
      long_switch: "active_kind_switch",
      long_media_player: "active_kind_media",
      long_climate: "active_kind_climate",
      long_fan: "active_kind_fan",
      long_on_minutes: "editor_active_long_own",
      tap_action: "editor_tap_action",
      hold_action: "editor_hold_action",
      glass_background: "editor_glass_background",
    };
    const key = labels[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _form(schema: SchemaEntry[], data: Data, onChange: (value: Data) => void) {
    return html`<ha-form
      .hass=${this.hass}
      .data=${data}
      .schema=${schema}
      .computeLabel=${this._label}
      @value-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        onChange(ev.detail.value as Data);
      }}
    ></ha-form>`;
  }

  private _select(name: string, options: [string, TranslationKey][]): SchemaEntry {
    return { name, selector: { select: { mode: "dropdown", options: options.map(([value, key]) => ({ value, label: this._t(key) })) } } };
  }

  /** Writes the changed fields, and drops what is empty or the default. */
  private _patch(value: Data, defaults: Data = {}): void {
    const next: Data = { ...this._config, ...value };
    for (const key of Object.keys(value)) {
      const v = next[key];
      if (v === undefined || v === null || v === "" || v === false && defaults[key] === undefined || v === defaults[key] || (Array.isArray(v) && !v.length)) delete next[key];
    }
    this._emit(next as unknown as M3ActiveCardConfig);
  }

  private _setPicked(ids: string[]): void {
    const known = new Map((this._config?.entities ?? []).map((e) => [entryOf(e).entity, e]));
    this._patch({ entities: ids.map((id) => known.get(id) ?? id) });
  }

  private _setEntry(id: string, value: Data): void {
    const entry: Data = { ...value, entity: id };
    for (const [k, v] of Object.entries(entry)) if (v === undefined || v === null || v === "" || v === false) delete entry[k];
    if (entry.in_use_action === "confirm" && this._config?.in_use_action !== "block") delete entry.in_use_action;
    const slim = Object.keys(entry).length === 1 ? id : (entry as unknown as ActiveEntityConfig);
    this._patch({ entities: (this._config?.entities ?? []).map((e) => (entryOf(e).entity === id ? slim : e)) });
  }

  private _setExclude(value: Data): void {
    const exclude: Data = { ...this._config?.exclude };
    for (const [from, to] of [["ex_entities", "entities"], ["ex_areas", "areas"], ["ex_labels", "labels"]]) {
      const v = value[from] as string[] | undefined;
      if (v?.length) exclude[to] = v;
      else delete exclude[to];
    }
    this._patch({ exclude: Object.keys(exclude).length ? exclude : undefined });
  }

  private _setLong(value: Data): void {
    const long: Data = {};
    for (const k of KINDS) {
      const v = value[`long_${k}`];
      if (typeof v === "number" && v !== ACTIVE_LONG_ON[k]) long[k] = v;
    }
    this._patch({ long_on_minutes: Object.keys(long).length ? long : undefined });
  }

  private _watts(): SchemaEntry {
    return { name: "in_use_above", selector: { number: { min: 0, max: 500, step: 1, mode: "box", unit_of_measurement: "W" } } };
  }

  private _actions(): SchemaEntry {
    return this._select("in_use_action", [["confirm", "editor_active_action_confirm"], ["block", "editor_active_action_block"]]);
  }

  private _renderEntry(item: string | ActiveEntityConfig) {
    const e = entryOf(item);
    const measured = e.power_entity ?? (this.hass ? devicePowerSensor(this.hass, e.entity) : undefined);
    const title = e.name || (this.hass?.states[e.entity]?.attributes.friendly_name as string | undefined) || e.entity;
    const minutes = { number: { min: 0, max: 10080, step: 10, mode: "box", unit_of_measurement: "min" } };
    return html`<ha-expansion-panel outlined .header=${title} .secondary=${kindOf(e.entity) === "switch" && !measured ? this._t("editor_active_no_meter") : ""}>
      <div class="panel">
        ${this._form(
          [
            { name: "name", selector: { text: {} } },
            { name: "icon", selector: { icon: {} } },
            { name: "color", selector: { text: {} } },
            this._watts(),
            { name: "in_use_entity", selector: { entity: {} } },
            this._actions(),
            { name: "protected", selector: { boolean: {} } },
            { name: "power_entity", selector: { entity: { domain: "sensor", device_class: "power" } } },
            { name: "long_on_minutes", selector: minutes },
            { name: "tap_action", selector: { ui_action: {} } },
            { name: "hold_action", selector: { ui_action: {} } },
          ],
          { ...e, in_use_action: e.in_use_action ?? this._config?.in_use_action ?? "confirm", protected: e.protected ?? false },
          (v) => this._setEntry(e.entity, v),
        )}
        <p class="hint">${this._t("editor_active_in_use_hint")}</p>
      </div>
    </ha-expansion-panel>`;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const entries = c.entities ?? [];
    const labels = asList(c.label);
    const panel = (key: TranslationKey, body: unknown, expanded = false) => html`
      <ha-expansion-panel outlined .header=${this._t(key)} ?expanded=${expanded}><div class="panel">${body}</div></ha-expansion-panel>
    `;
    return html`
      <div class="stack">
        ${panel(
          "editor_active_devices",
          html`
            ${this._form([{ name: "picked", selector: { entity: { multiple: true, filter: [{ domain: DOMAINS }] } } }], { picked: entries.map((e) => entryOf(e).entity) }, (v) =>
              this._setPicked((v.picked as string[] | undefined) ?? []),
            )}
            ${entries.map((e) => this._renderEntry(e))}
          `,
          true,
        )}
        ${panel(
          "editor_active_by_label",
          html`
            <p class="hint">${this._t("editor_active_label_hint")}</p>
            ${this._form(
              [
                { name: "label", selector: { label: { multiple: true } } },
                ...(labels.length
                  ? [
                      { name: "domains", selector: { select: { multiple: true, options: DOMAINS } } },
                      { name: "areas", selector: { area: { multiple: true } } },
                    ]
                  : []),
              ],
              { label: labels, domains: c.domains ?? DOMAINS, areas: c.areas ?? [] },
              (v) => {
                const domains = v.domains as string[] | undefined;
                this._patch({ ...v, domains: domains?.length === DOMAINS.length ? undefined : domains });
              },
            )}
            ${labels.length
              ? this._form(
                  [
                    { name: "ex_entities", selector: { entity: { multiple: true, filter: [{ domain: DOMAINS }] } } },
                    { name: "ex_areas", selector: { area: { multiple: true } } },
                    { name: "ex_labels", selector: { label: { multiple: true } } },
                  ],
                  { ex_entities: c.exclude?.entities ?? [], ex_areas: c.exclude?.areas ?? [], ex_labels: c.exclude?.labels ?? [] },
                  (v) => this._setExclude(v),
                )
              : nothing}
          `,
        )}
        ${panel(
          "editor_active_safety",
          html`
            ${this._form([this._watts(), this._actions(), { name: "protected", selector: { entity: { multiple: true, filter: [{ domain: DOMAINS }] } } }, { name: "confirm_all", selector: { boolean: {} } }], {
              in_use_above: c.in_use_above,
              in_use_action: c.in_use_action ?? "confirm",
              protected: c.protected ?? [],
              confirm_all: c.confirm_all ?? false,
            }, (v) => this._patch(v, { in_use_action: "confirm" }))}
            <p class="hint">${this._t("editor_active_safety_hint")}</p>
          `,
        )}
        ${panel(
          "editor_active_display",
          this._form(
            [
              { name: "name", selector: { text: {} } },
              { name: "icon", selector: { icon: {} } },
              { name: "color", selector: { text: {} } },
              this._select("view", [["tiles", "editor_active_view_tiles"], ["rooms", "editor_active_view_rooms"]]),
              { name: "columns", selector: { number: { min: 1, max: 3, step: 1, mode: "slider" } } },
              { name: "max_items", selector: { number: { min: 1, max: 40, step: 1, mode: "box" } } },
              this._select("when_empty", [["hide", "editor_active_empty_hide"], ["row", "editor_active_empty_row"]]),
              this._select("media_off", [["turn_off", "editor_active_media_turn_off"], ["pause", "editor_active_media_pause"]]),
              { name: "show_header", selector: { boolean: {} } },
              { name: "show_filters", selector: { boolean: {} } },
              { name: "show_all_off", selector: { boolean: {} } },
              { name: "tap_action", selector: { ui_action: {} } },
              { name: "hold_action", selector: { ui_action: {} } },
            ],
            {
              name: c.name,
              icon: c.icon,
              color: c.color,
              view: c.view ?? "tiles",
              columns: c.columns ?? (c.view === "rooms" ? 1 : 2),
              max_items: c.max_items ?? DEFAULT_ACTIVE_MAX_ITEMS,
              when_empty: c.when_empty ?? "hide",
              media_off: c.media_off ?? "turn_off",
              show_header: c.show_header ?? true,
              show_filters: c.show_filters ?? true,
              show_all_off: c.show_all_off ?? true,
              tap_action: c.tap_action,
              hold_action: c.hold_action,
            },
            (v) => {
              // The columns shown are the old view's default: a change of view alone does not fix them.
              if (v.columns === (c.view === "rooms" ? 1 : 2)) v.columns = undefined;
              this._patch(v, {
                view: "tiles",
                max_items: DEFAULT_ACTIVE_MAX_ITEMS,
                when_empty: "hide",
                media_off: "turn_off",
                show_header: true,
                show_filters: true,
                show_all_off: true,
              });
            },
          ),
        )}
        ${panel(
          "editor_active_long",
          html`
            <p class="hint">${this._t("editor_active_long_hint")}</p>
            ${this._form(
              KINDS.map((k) => ({ name: `long_${k}`, selector: { number: { min: 0, max: 10080, step: 10, mode: "box", unit_of_measurement: "min" } } })),
              Object.fromEntries(KINDS.map((k) => [`long_${k}`, c.long_on_minutes?.[k] ?? ACTIVE_LONG_ON[k]])),
              (v) => this._setLong(v),
            )}
          `,
        )}
        ${renderSimpleAppearance({
          hass: this.hass,
          language: this._language,
          config: c,
          defaultRadius: DEFAULT_ACTIVE_RADIUS,
          state: this._appearance,
          setState: (s) => (this._appearance = s),
          write: (config) => this._emit(config as unknown as M3ActiveCardConfig),
          computeLabel: this._label,
          onValueChanged: (ev: CustomEvent) => this._emit({ ...this._config!, ...(ev.detail.value as Partial<M3ActiveCardConfig>) }),
        })}
      </div>
    `;
  }

  static styles = [
    editorStyles,
    css`
      .stack,
      .panel {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .panel {
        padding: 12px 0;
      }
      .hint {
        font-size: 12px;
        opacity: 0.7;
        margin: 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-active-card-editor": M3ActiveCardEditor;
  }
}
