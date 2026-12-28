import { DEFAULT_DEPARTURES_RADIUS } from "./const";
import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3DeparturesCardConfig } from "./types";
import { localize, type TranslationKey } from "./localize";
import { initAppearanceState, renderSimpleAppearance, type AppearanceState } from "./shared/appearance-editor";
import { fireEvent, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { PRESETS, TRANSIT_TYPES } from "./shared/transit";

const PRESET_LABELS: Record<string, string> = {
  berlin_transport: "Berlin Transport (VBB/BVG)",
  db_infoscreen: "DB Infoscreen",
  wiener_linien: "Wiener Linien",
  hvv: "HVV",
  hafas: "HAFAS",
  rmv: "RMV",
  swiss_transport: "Swiss public transport",
};

/** Comma-separated text in the form, a list in the config. */
const LIST_FIELDS = ["lines", "exclude_destinations"] as const;

@customElement("m3-departures-card-editor")
export class M3DeparturesCardEditor extends LitElement implements LovelaceCardEditor<M3DeparturesCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3DeparturesCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3DeparturesCardConfig): void {
    this._appearance = initAppearanceState(config, DEFAULT_DEPARTURES_RADIUS);
    this._config = config;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  /** Stops written as objects (walking time, fields per stop) stay in YAML. */
  private get _plainEntities(): boolean {
    return (this._config?.entities ?? []).every((e) => typeof e === "string");
  }

  private _schema(): SchemaEntry[] {
    const select = (options: { value: string; label: string }[]) => ({ select: { mode: "dropdown", options } });
    return [
      ...(this._plainEntities ? [{ name: "entities", selector: { entity: { domain: "sensor", multiple: true } } }] : []),
      {
        name: "source",
        selector: select([
          { value: "auto", label: this._t("editor_departures_source_auto") },
          ...Object.keys(PRESETS).map((p) => ({ value: p, label: PRESET_LABELS[p] ?? p })),
          { value: "entity", label: this._t("editor_departures_source_entity") },
        ]),
      },
      { name: "line", selector: { text: {} } },
      { name: "line_color", selector: { ui_color: {} } },
      {
        name: "line_type",
        selector: select(TRANSIT_TYPES.map((t) => ({ value: t, label: this._t(`departures_type_${t}` as TranslationKey) }))),
      },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      {
        name: "layout",
        selector: select([
          { value: "list", label: this._t("editor_departures_layout_list") },
          { value: "grouped", label: this._t("editor_departures_layout_grouped") },
          { value: "row", label: this._t("editor_departures_layout_row") },
        ]),
      },
      { name: "max", selector: { number: { min: 1, max: 20, mode: "box" } } },
      {
        name: "time_format",
        selector: select([
          { value: "both", label: this._t("editor_departures_time_left_and_clock") },
          { value: "countdown", label: this._t("editor_departures_time_left") },
          { value: "clock", label: this._t("editor_departures_time_clock") },
        ]),
      },
      {
        name: "hero_time_format",
        selector: select([
          { value: "countdown", label: this._t("editor_departures_time_left") },
          { value: "clock", label: this._t("editor_departures_time_clock") },
          { value: "both", label: this._t("editor_departures_time_left_and_clock") },
        ]),
      },
      { name: "now_threshold", selector: { number: { min: 0, max: 10, mode: "box", unit_of_measurement: this._t("editor_unit_minute") } } },
      { name: "walking_time", selector: { number: { min: 0, max: 60, mode: "box", unit_of_measurement: this._t("editor_unit_minute") } } },
      { name: "hide_unreachable", selector: { boolean: {} } },
      { name: "lines", selector: { text: {} } },
      {
        name: "types",
        selector: {
          select: {
            multiple: true,
            mode: "list",
            options: TRANSIT_TYPES.map((t) => ({ value: t, label: this._t(`departures_type_${t}` as TranslationKey) })),
          },
        },
      },
      { name: "exclude_destinations", selector: { text: {} } },
      { name: "show_hero", selector: { boolean: {} } },
      { name: "show_header", selector: { boolean: {} } },
      { name: "show_platform", selector: { boolean: {} } },
      { name: "show_delay", selector: { boolean: {} } },
      { name: "show_notes", selector: { boolean: {} } },
      { name: "show_arrival_options", selector: { boolean: {} } },
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labels: Record<string, TranslationKey> = {
      entities: "editor_departures_entities",
      source: "editor_departures_source",
      name: "editor_name",
      icon: "editor_icon",
      layout: "editor_departures_layout",
      max: "editor_departures_max",
      now_threshold: "editor_departures_now_threshold",
      time_format: "editor_departures_time_format",
      hero_time_format: "editor_departures_hero_time_format",
      walking_time: "editor_departures_walking_time",
      line: "editor_departures_line",
      line_color: "editor_departures_line_color",
      line_type: "editor_departures_line_type",
      hide_unreachable: "editor_departures_hide_unreachable",
      lines: "editor_departures_lines",
      types: "editor_departures_types",
      exclude_destinations: "editor_departures_exclude",
      show_hero: "editor_departures_show_hero",
      show_header: "editor_departures_show_header",
      show_platform: "editor_departures_show_platform",
      show_delay: "editor_departures_show_delay",
      show_notes: "editor_departures_show_notes",
      show_arrival_options: "editor_departures_show_arrival_options",
      glass_background: "editor_glass_background",
    };
    const key = labels[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const value = { ...(ev.detail.value as Record<string, unknown>) };
    // Stops written as objects (with walking_time, name…) are not in the form; the
    // form's empty `entities` must not wipe them (#144).
    if (!this._plainEntities) delete value.entities;
    for (const key of LIST_FIELDS) {
      const raw = value[key];
      if (typeof raw === "string") {
        const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
        value[key] = list.length ? list : undefined;
      }
    }
    const next = { ...this._config, ...value } as M3DeparturesCardConfig & Record<string, unknown>;
    // A single `entity` folds into the list once the form edits it.
    if (Array.isArray(value.entities) && next.entity) {
      if (!value.entities.includes(next.entity)) next.entities = [next.entity, ...(value.entities as string[])];
      delete next.entity;
    }
    for (const key of ["name", "icon", "lines", "exclude_destinations", "now_threshold", "walking_time", "line", "line_color", "line_type"]) {
      if (next[key] === undefined || next[key] === "" || next[key] === 0) delete next[key];
    }
    if (Array.isArray(next.entities) && !next.entities.length) delete next.entities;
    if (Array.isArray(next.types) && !next.types.length) delete next.types;
    for (const key of ["show_hero", "show_platform", "show_delay", "show_notes"] as const) if (next[key] === true) delete next[key];
    if (next.show_header === (next.show_hero === false)) delete next.show_header;
    if (!next.hide_unreachable) delete next.hide_unreachable;
    if (!next.show_arrival_options) delete next.show_arrival_options;
    if (next.source === "auto") delete next.source;
    if (next.layout === "list") delete next.layout;
    if (next.time_format === "both") delete next.time_format;
    if (next.hero_time_format === "countdown") delete next.hero_time_format;
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const c = this._config;
    const data = {
      ...c,
      entities: this._plainEntities ? [...(c.entity ? [c.entity] : []), ...((c.entities as string[] | undefined) ?? [])] : undefined,
      source: c.source ?? "auto",
      layout: c.layout ?? "list",
      max: c.max ?? 6,
      now_threshold: c.now_threshold ?? 0,
      time_format: c.time_format ?? "both",
      hero_time_format: c.hero_time_format ?? "countdown",
      lines: c.lines?.join(", ") ?? "",
      exclude_destinations: c.exclude_destinations?.join(", ") ?? "",
      types: c.types ?? [],
      hide_unreachable: c.hide_unreachable ?? false,
      show_hero: c.show_hero ?? true,
      show_header: c.show_header ?? c.show_hero === false,
      show_platform: c.show_platform ?? true,
      show_delay: c.show_delay ?? true,
      show_notes: c.show_notes ?? true,
      show_arrival_options: c.show_arrival_options ?? false,
    };
    return html`
      <m3-frame>
        <m3-form
          .hass=${this.hass}
          .data=${data}
          .schema=${this._schema()}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._valueChanged}
        ></m3-form>
        <p class="hint">${this._t("editor_departures_hint")}</p>
        ${renderSimpleAppearance({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_DEPARTURES_RADIUS,
          state: this._appearance,
          setState: (state) => (this._appearance = state),
          write: (config) => {
            this._config = config as M3DeparturesCardConfig;
            fireEvent(this, "config-changed", { config: this._config });
          },
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
        })}
      </m3-frame>
    `;
  }

  static styles = [
    editorStyles,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-departures-card-editor": M3DeparturesCardEditor;
  }
}
