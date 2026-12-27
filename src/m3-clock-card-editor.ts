import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { ClockStyle, HomeAssistant, LovelaceCardEditor, M3ClockCardConfig } from "./types";
import {
  CLOCK_DIGIT_OVERLAP,
  CLOCK_DIGIT_OVERLAP_MAX,
  CLOCK_DIGIT_OVERLAP_MIN,
  CLOCK_SIZE_MAX,
  CLOCK_SIZE_MIN,
  DEFAULT_CLOCK_ACCENT,
  DEFAULT_CLOCK_RADIUS,
  DEFAULT_CLOCK_SECONDARY,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, colorRow, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { SHAPE_NAMES } from "./shared/shapes";
import {
  cornerPresetPatch,
  initAppearanceState,
  radiusPresetPatch,
  renderAppearanceSection,
  type AppearanceState,
} from "./shared/appearance-editor";

/** Which optional sections a style actually has. Keeping this in one table
 *  rather than scattered `style === "…"` checks means a new style declares its
 *  panels in one place. */
const SECTIONS: Record<ClockStyle, { shapes: boolean; tiles: boolean; ring: boolean }> = {
  tiles: { shapes: false, tiles: true, ring: false },
  shapes: { shapes: true, tiles: false, ring: false },
  lockscreen: { shapes: true, tiles: false, ring: false },
  scallop: { shapes: true, tiles: false, ring: false },
  ring: { shapes: false, tiles: false, ring: true },
};

@customElement("m3-clock-card-editor")
export class M3ClockCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3ClockCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };

  public setConfig(config: M3ClockCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_CLOCK_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3ClockCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private get _style(): ClockStyle {
    return this._config?.style ?? "tiles";
  }

  // ---- schemas -------------------------------------------------------------

  private _styleSchema(): SchemaEntry[] {
    return [
      {
        name: "style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "tiles", label: this._t("editor_clock_option_style_tiles") },
              { value: "shapes", label: this._t("editor_clock_option_style_shapes") },
              { value: "lockscreen", label: this._t("editor_clock_option_style_lockscreen") },
              { value: "scallop", label: this._t("editor_clock_option_style_scallop") },
              { value: "ring", label: this._t("editor_clock_option_style_ring") },
            ],
          },
        },
      },
      {
        name: "size",
        selector: {
          number: { min: CLOCK_SIZE_MIN, max: CLOCK_SIZE_MAX, step: 0.05, mode: "slider" },
        },
      },
    ];
  }

  private _timeSchema(): SchemaEntry[] {
    return [
      { name: "time_zone", selector: { text: {} } },
      {
        name: "time_format",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: this._t("auto") },
              { value: "12", label: this._t("editor_time_format_12h") },
              { value: "24", label: this._t("editor_time_format_24h") },
            ],
          },
        },
      },
      { name: "show_date", selector: { boolean: {} } },
      {
        name: "date_format",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: this._t("auto") },
              { value: "short", label: this._t("editor_clock_option_date_short") },
              { value: "long", label: this._t("editor_clock_option_date_long") },
            ],
          },
        },
      },
    ];
  }

  private _secondsSchema(): SchemaEntry[] {
    const style = this._style;
    const out: SchemaEntry[] = [{ name: "show_seconds", selector: { boolean: {} } }];
    if (style === "tiles") {
      out.push(
        {
          name: "seconds_style",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "bar", label: this._t("editor_clock_option_bar") },
                { value: "dots", label: this._t("editor_clock_option_dots") },
                { value: "none", label: this._t("editor_clock_option_none") },
              ],
            },
          },
        },
        { name: "show_seconds_tile", selector: { boolean: {} } },
        { name: "colon_blink", selector: { boolean: {} } },
      );
    }
    if (SECTIONS[style].ring) {
      out.push({
        name: "ring_animation",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "reset", label: this._t("editor_clock_option_reset") },
              { value: "drain", label: this._t("editor_clock_option_drain") },
            ],
          },
        },
      });
    }
    return out;
  }

  private _shapeSchema(): SchemaEntry[] {
    const style = this._style;
    const shapeOptions = SHAPE_NAMES.map((n) => ({ value: n, label: n }));
    const out: SchemaEntry[] = [];
    if (style === "shapes") {
      out.push(
        { name: "shape_hours", selector: { select: { mode: "dropdown", options: shapeOptions } } },
        { name: "shape_minutes", selector: { select: { mode: "dropdown", options: shapeOptions } } },
        {
          name: "digit_overlap",
          selector: {
            number: {
              min: CLOCK_DIGIT_OVERLAP_MIN,
              max: CLOCK_DIGIT_OVERLAP_MAX,
              step: 1,
              mode: "slider",
            },
          },
        },
      );
    }
    if (style === "lockscreen") {
      out.push(
        {
          name: "outline_target",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "minutes", label: this._t("editor_clock_option_minutes") },
                { value: "hours", label: this._t("editor_clock_option_hours") },
                { value: "none", label: this._t("editor_clock_option_none") },
              ],
            },
          },
        },
        { name: "show_decor", selector: { boolean: {} } },
        {
          name: "layout",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "stacked", label: this._t("editor_clock_option_stacked") },
                { value: "inline", label: this._t("editor_clock_option_inline") },
              ],
            },
          },
        },
      );
    }
    if (style === "scallop") {
      out.push({
        name: "tick_style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "dots", label: this._t("editor_clock_option_dots") },
              { value: "lines", label: this._t("editor_clock_option_lines") },
              { value: "none", label: this._t("editor_clock_option_none") },
            ],
          },
        },
      });
    }
    // Motion applies to every style that draws a lobed shape.
    out.push(
      { name: "shape_motion", selector: { boolean: {} } },
      {
        name: "shape_speed",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "slow", label: this._t("editor_clock_option_slow") },
              { value: "normal", label: this._t("editor_clock_option_normal") },
              { value: "fast", label: this._t("editor_clock_option_fast") },
            ],
          },
        },
      },
    );
    return out;
  }

  private _tilesSchema(): SchemaEntry[] {
    return [
      {
        name: "tile_color_mode",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "accent_hours", label: this._t("editor_clock_option_accent_hours") },
              { value: "both_accent", label: this._t("editor_clock_option_both_accent") },
              { value: "neutral", label: this._t("editor_clock_option_neutral") },
            ],
          },
        },
      },
    ];
  }

  private _extrasSchema(): SchemaEntry[] {
    const out: SchemaEntry[] = [
      { name: "alarm_entity", selector: { entity: {} } },
      { name: "sun_entity", selector: { entity: { domain: "sun" } } },
      { name: "show_day_progress", selector: { boolean: {} } },
    ];
    if (this._config?.show_day_progress) {
      out.push({
        name: "progress_range",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "day", label: this._t("editor_clock_option_day") },
              { value: "custom", label: this._t("editor_clock_option_custom") },
            ],
          },
        },
      });
      if (this._config.progress_range === "custom") {
        out.push(
          { name: "progress_start", selector: { text: {} } },
          { name: "progress_end", selector: { text: {} } },
        );
      }
    }
    return out;
  }

  private _animationSchema(): SchemaEntry[] {
    return [
      {
        name: "animation",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: this._t("auto") },
              { value: "on", label: this._t("editor_clock_option_on") },
              { value: "off", label: this._t("off") },
            ],
          },
        },
      },
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      style: "editor_clock_style",
      size: "editor_clock_size",
      time_zone: "editor_clock_time_zone",
      time_format: "editor_clock_time_format",
      show_date: "editor_clock_show_date",
      date_format: "editor_clock_date_format",
      show_seconds: "editor_clock_show_seconds",
      seconds_style: "editor_clock_seconds_style",
      show_seconds_tile: "editor_clock_show_seconds_tile",
      colon_blink: "editor_clock_colon_blink",
      ring_animation: "editor_clock_ring_animation",
      shape_hours: "editor_clock_shape_hours",
      shape_minutes: "editor_clock_shape_minutes",
      digit_overlap: "editor_clock_digit_overlap",
      shape_motion: "editor_clock_shape_motion",
      shape_speed: "editor_clock_shape_speed",
      show_decor: "editor_clock_show_decor",
      outline_target: "editor_clock_outline_target",
      tick_style: "editor_clock_tick_style",
      tile_color_mode: "editor_clock_tile_color_mode",
      alarm_entity: "editor_clock_alarm_entity",
      sun_entity: "editor_clock_sun_entity",
      show_day_progress: "editor_clock_show_day_progress",
      progress_range: "editor_clock_progress_range",
      progress_start: "editor_clock_progress_start",
      progress_end: "editor_clock_progress_end",
      animation: "editor_progress_animation",
      layout: "editor_clock_style",
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = { ...(ev.detail.value as Record<string, unknown>) };
    // An empty text field means "unset", not the empty string — otherwise an
    // emptied time zone would be stored and then fail to resolve every render.
    for (const key of ["time_zone", "progress_start", "progress_end"]) {
      if (patch[key] === "") delete patch[key];
    }
    this._emit({ ...this._config, ...patch } as M3ClockCardConfig);
  }

  private _colorChanged(field: "accent_color" | "secondary_color", value: string | undefined): void {
    if (!this._config) return;
    const next = { ...this._config };
    if (value) next[field] = value;
    else delete next[field];
    this._emit(next);
  }

  private _radiusPresetChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = radiusPresetPatch(ev.detail.value.radius_preset as string);
    this._appearance = { ...this._appearance, showCustomRadius: patch.showCustomRadius };
    if (patch.radius !== undefined) this._emit({ ...this._config, radius: patch.radius });
  }

  private _cornersToggleChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const showCorners = ev.detail.value.use_corners as boolean;
    this._appearance = { ...this._appearance, showCorners };
    if (!showCorners) {
      const { corners: _removed, ...rest } = this._config;
      this._emit(rest as M3ClockCardConfig);
    }
  }

  private _cornerPresetChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const patch = cornerPresetPatch(ev.detail.value[key] as string);
    this._appearance = {
      ...this._appearance,
      cornerCustom: { ...this._appearance.cornerCustom, [key]: patch.custom },
    };
    if (patch.px !== undefined) {
      this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: patch.px } });
    }
  }

  private _cornerValueChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const px = ev.detail.value[key] as number;
    this._emit({ ...this._config, corners: { ...(this._config.corners ?? {}), [key]: px } });
  }

  // ---- render --------------------------------------------------------------

  private _setZones(zones: { label: string; time_zone: string }[]): void {
    const { secondary_zones: _removed, ...rest } = this._config!;
    this._emit((zones.length ? { ...rest, secondary_zones: zones } : rest) as M3ClockCardConfig);
  }

  /** Other cities under the clock. */
  private _renderZones() {
    const zones = this._config?.secondary_zones ?? [];
    return html`<m3-panel .header=${this._t("editor_clock_zones")}>
      <ha-icon slot="leading-icon" icon="mdi:earth"></ha-icon>
      <div class="panel-content">
        ${zones.map(
          (zone, index) => html`<m3-panel .header=${zone.label || zone.time_zone || `#${index + 1}`}>
            <div class="panel-content">
              <m3-form
                .hass=${this.hass}
                .data=${zone}
                .schema=${[
                  { name: "label", selector: { text: {} }, label: this._t("editor_name") },
                  { name: "time_zone", selector: { text: {} }, label: this._t("editor_clock_zone") },
                ]}
                .computeLabel=${this._computeLabel}
                @value-changed=${(ev: CustomEvent) => {
                  ev.stopPropagation();
                  const v = ev.detail.value as { label?: string; time_zone?: string };
                  const next = { ...zone, label: v.label ?? "", time_zone: v.time_zone ?? "" };
                  this._setZones(zones.map((z, i) => (i === index ? next : z)));
                }}
              ></m3-form>
              <button type="button" class="del-btn" @click=${() => this._setZones(zones.filter((_, i) => i !== index))}>
                <ha-icon icon="mdi:trash-can-outline"></ha-icon>${this._t("editor_sb_remove")}
              </button>
            </div>
          </m3-panel>`,
        )}
        <button type="button" class="add-btn" @click=${() => this._setZones([...zones, { label: "", time_zone: "" }])}>
          <ha-icon icon="mdi:plus"></ha-icon>${this._t("editor_sb_add")}
        </button>
      </div>
    </m3-panel>`;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    const style = this._style;
    const sections = SECTIONS[style];

    const panel = (
      header: TranslationKey,
      icon: string,
      data: Record<string, unknown>,
      schema: SchemaEntry[],
      expanded = false,
    ) =>
      schema.length
        ? html`<m3-panel .header=${this._t(header)} ?expanded=${expanded}>
            <ha-icon slot="leading-icon" icon=${icon}></ha-icon>
            <div class="panel-content">
              <m3-form
                .hass=${this.hass}
                .data=${data}
                .schema=${schema}
                .computeLabel=${this._computeLabel}
                @value-changed=${this._valueChanged}
              ></m3-form>
            </div>
          </m3-panel>`
        : nothing;

    return html`
      <m3-frame>
        ${panel(
          "editor_clock_style_section",
          "mdi:palette-swatch-outline",
          { style, size: cfg.size ?? 1 },
          this._styleSchema(),
          true,
        )}
        ${panel(
          "editor_clock_time_section",
          "mdi:clock-outline",
          {
            time_zone: cfg.time_zone ?? "",
            time_format: cfg.time_format ?? "auto",
            show_date: cfg.show_date ?? true,
            date_format: cfg.date_format ?? "auto",
          },
          this._timeSchema(),
        )}
        ${panel(
          "editor_clock_seconds_section",
          "mdi:timer-outline",
          {
            show_seconds: cfg.show_seconds ?? true,
            seconds_style: cfg.seconds_style ?? "bar",
            show_seconds_tile: cfg.show_seconds_tile ?? false,
            colon_blink: cfg.colon_blink ?? true,
            ring_animation: cfg.ring_animation ?? "reset",
          },
          this._secondsSchema(),
        )}
        ${sections.shapes
          ? panel(
              "editor_clock_shapes_section",
              "mdi:shape-outline",
              {
                shape_hours: cfg.shape_hours ?? "cookie",
                shape_minutes: cfg.shape_minutes ?? "clover",
                digit_overlap: cfg.digit_overlap ?? CLOCK_DIGIT_OVERLAP,
                shape_motion: cfg.shape_motion ?? true,
                shape_speed: cfg.shape_speed ?? "normal",
                show_decor: cfg.show_decor ?? true,
                outline_target: cfg.outline_target ?? "minutes",
                tick_style: cfg.tick_style ?? "dots",
                layout: cfg.layout ?? "stacked",
              },
              this._shapeSchema(),
            )
          : nothing}
        ${sections.tiles
          ? panel(
              "editor_clock_tiles_section",
              "mdi:view-grid-outline",
              { tile_color_mode: cfg.tile_color_mode ?? "accent_hours" },
              this._tilesSchema(),
            )
          : nothing}
        ${panel(
          "editor_clock_extras_section",
          "mdi:plus-box-outline",
          {
            alarm_entity: cfg.alarm_entity,
            sun_entity: cfg.sun_entity,
            show_day_progress: cfg.show_day_progress ?? false,
            progress_range: cfg.progress_range ?? "day",
            progress_start: cfg.progress_start ?? "",
            progress_end: cfg.progress_end ?? "",
          },
          this._extrasSchema(),
        )}

        ${this._renderZones()}
        <m3-panel .header=${this._t("editor_clock_colors_section")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(
              this._t("editor_clock_accent_color"),
              cfg.accent_color,
              (v: string) => this._colorChanged("accent_color", v), { key: "accent_color", css: DEFAULT_CLOCK_ACCENT },
            )}
            ${colorRow(
              this._t("editor_clock_secondary_color"),
              cfg.secondary_color,
              (v: string) => this._colorChanged("secondary_color", v), { key: "secondary_color", css: DEFAULT_CLOCK_SECONDARY },
            )}
          </div>
        </m3-panel>

        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: cfg,
          defaultRadius: DEFAULT_CLOCK_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
          onCornersToggleChanged: this._cornersToggleChanged.bind(this),
          onCornerPresetChanged: this._cornerPresetChanged.bind(this),
          onCornerValueChanged: this._cornerValueChanged.bind(this),
        })}
        ${panel(
          "editor_progress_animation",
          "mdi:animation-outline",
          { animation: cfg.animation ?? "auto" },
          this._animationSchema(),
        )}
      </m3-frame>
    `;
  }

  static styles = editorStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-clock-card-editor": M3ClockCardEditor;
  }
}
