import { html, nothing, type TemplateResult } from "lit";
import type { HomeAssistant, CornerRadiusConfig, DetailMode, DetailModeConfig } from "../types";
import { CORNER_KEYS, cornersToggleSchema, radiusLabelMap, radiusPreset, radiusPresetSchema } from "./radius-editor";
import type { SchemaEntry } from "./editor-helpers";
import { RADIUS_PRESETS } from "../const";
import { localize, type TranslationKey } from "../localize";
import { isIconShape } from "./icon-shape";
import type { FormField } from "./form-logic";
import { LONG_NAMES, OWN_LONG_NAMES_CARDS, inheritedLongNames, isLongNames } from "./long-names";
import { FONT_SCALE_MAX, FONT_SCALE_MIN, FONT_SCALE_STEP, OWN_FONT_SCALE_CARDS, fontScale, fontScaleOf } from "./font-scale";

// The "Erscheinungsbild" (glass background + radius + per-corner radius)
// panel is identical across every card editor. This module owns both the
// full render template and the pure state-transition logic, so each editor
// only needs a handful of thin wrapper methods that apply the patch to its
// own @state fields and fire config-changed.

export interface AppearanceConfigBase {
  type?: string;
  glass_background?: boolean;
  detail_mode?: DetailMode;
  detail_options?: DetailModeConfig["detail_options"];
  haptics?: boolean;
  icon_shape?: string;
  font_scale?: number;
  long_names?: string;
  radius?: number;
  corners?: CornerRadiusConfig;
}

export interface AppearanceState {
  showCustomRadius: boolean;
  showCorners: boolean;
  cornerCustom: Record<string, boolean>;
}

export function initAppearanceState(
  config: AppearanceConfigBase,
  defaultRadius: number,
  presets: Record<string, number> = RADIUS_PRESETS,
): AppearanceState {
  const cornerCustom: Record<string, boolean> = {};
  for (const key of CORNER_KEYS) {
    cornerCustom[key] = radiusPreset(config.corners?.[key], defaultRadius, presets) === "custom";
  }
  return {
    showCustomRadius: radiusPreset(config.radius, defaultRadius, presets) === "custom",
    showCorners: !!config.corners,
    cornerCustom,
  };
}

export function radiusPresetPatch(
  preset: string,
  presets: Record<string, number> = RADIUS_PRESETS,
): { showCustomRadius: boolean; radius?: number } {
  if (preset === "custom") return { showCustomRadius: true };
  return { showCustomRadius: false, radius: presets[preset] };
}

export function cornerPresetPatch(
  preset: string,
  presets: Record<string, number> = RADIUS_PRESETS,
): { custom: boolean; px?: number } {
  if (preset === "custom") return { custom: true };
  return { custom: false, px: presets[preset] };
}

/**
 * What this section calls its own fields, for cards that never said.
 *
 * The fields belong to the shared section but the labels were left to each
 * card's `computeLabel`, so a card that forgot one showed the config key
 * instead of a name — `glass_background` and `radius_preset` in plain sight,
 * in eight editors. Anything a card does name still wins; this only fills the
 * silence, which also means the next card to use the section cannot forget.
 */
const OWN_LABELS: Record<string, TranslationKey> = {
  ...radiusLabelMap,
  glass_background: "editor_glass_background",
  detail_mode: "editor_detail_mode",
  haptics: "editor_haptics",
  shape_by_state: "editor_shape_by_state",
  active_fill: "editor_active_fill",
  collapsible: "editor_collapsible",
  default_collapsed: "editor_default_collapsed",
  scroll_on_expand: "editor_room_scroll_on_expand",
  fold_when_idle: "editor_fold_when_idle",
  expand_mode: "editor_expand_mode",
};

/**
 * The state and folding options a card has picked up from the shared code
 * (shared/state-shape.ts, shared/card-fold.ts, easeAndReveal), so its editor
 * shows them in the appearance panel without each editor wiring them by hand.
 * `fill`: active_fill as well as shape_by_state. `collapsible`: the card's own
 * editor does not already ask for it. `idle`: fold_when_idle. `scroll`:
 * scroll_on_expand.
 */
export const STATE_FOLD_OPTIONS: Record<string, { shape?: boolean; fill?: boolean; collapsible?: boolean; idle?: boolean; scroll?: boolean }> = {
  "custom:m3-climate-card": { shape: true, fill: true, collapsible: true, idle: true, scroll: true },
  "custom:m3-inbox-card": { collapsible: true, scroll: true },
  "custom:m3-schedule-card": { collapsible: true, scroll: true },
  "custom:m3-irrigation-card": { collapsible: true, idle: true, scroll: true },
  "custom:m3-mower-card": { collapsible: true, idle: true, scroll: true },
  "custom:m3-air-quality-card": { collapsible: true, idle: true, scroll: true },
  "custom:m3-weather-alert-card": { collapsible: true, scroll: true },
  "custom:m3-scene-card": { collapsible: true, scroll: true },
  "custom:m3-fan-card": { shape: true, fill: true, collapsible: true, idle: true, scroll: true },
  "custom:m3-humidifier-card": { shape: true, fill: true, collapsible: true, idle: true, scroll: true },
  "custom:m3-humidifier-card-mini": { shape: true, fill: true },
  "custom:m3-media-card": { shape: true, fill: true, collapsible: true, idle: true, scroll: true },
  "custom:m3-remote-card": { shape: true, collapsible: true, idle: true, scroll: true },
  "custom:m3-appliance-card": { shape: true, fill: true, idle: true, scroll: true },
  "custom:m3-vacuum-card": { shape: true, fill: true, idle: true, scroll: true },
  "custom:m3-printer-card": { shape: true, fill: true, idle: true, scroll: true },
  "custom:m3-vehicle-card": { scroll: true },
  "custom:m3-vacuum-maintenance-card": { scroll: true },
  "custom:m3-heating-card": { scroll: true },
  "custom:m3-climate-overview-card": { scroll: true },
  "custom:m3-lights-overview-card": { scroll: true },
  "custom:m3-checkin-card": { shape: true },
  "custom:m3-alarm-card": { shape: true },
  "custom:m3-lock-card": { shape: true },
  "custom:m3-camera-card": { shape: true },
  // 3.0: list and data cards fold to their header, the hero reading kept (#179).
  "custom:m3-battery-card": { collapsible: true, scroll: true },
  "custom:m3-calendar-card": { collapsible: true, scroll: true },
  "custom:m3-counter-card": { collapsible: true, scroll: true },
  "custom:m3-energy-card": { collapsible: true, scroll: true },
  "custom:m3-history-card": { collapsible: true, scroll: true },
  "custom:m3-multi-graph-card": { collapsible: true, scroll: true },
  "custom:m3-nas-card": { collapsible: true, scroll: true },
  "custom:m3-openings-card": { collapsible: true, scroll: true },
  "custom:m3-power-list-card": { collapsible: true, scroll: true },
  "custom:m3-presence-card": { collapsible: true, scroll: true },
  "custom:m3-updates-card": { collapsible: true, scroll: true },
  "custom:m3-light-card": { collapsible: true, scroll: true },
  "custom:m3-availability-card": { collapsible: true, scroll: true },
  "custom:m3-network-card": { collapsible: true, scroll: true },
  "custom:m3-tariff-card": { collapsible: true, scroll: true },
  "custom:m3-occupancy-card": { collapsible: true, scroll: true },
  "custom:m3-router-card": { collapsible: true, scroll: true },
  "custom:m3-router-diagnostics-card": { collapsible: true, scroll: true },
  "custom:m3-weather-card": { collapsible: true, scroll: true },
  "custom:m3-top-consumers-card": { collapsible: true, scroll: true },
  "custom:m3-leak-card": { collapsible: true, scroll: true },
  "custom:m3-power-summary-card": { collapsible: true, scroll: true },
  "custom:m3-solar-battery-card": { collapsible: true, scroll: true },
  "custom:m3-gauge-card": { collapsible: true, scroll: true },
  "custom:m3-cost-card": { collapsible: true, scroll: true },
  "custom:m3-energy-flow-card": { collapsible: true, scroll: true },
  "custom:m3-energy-usage-card": { collapsible: true, scroll: true },
  "custom:m3-waste-card": { collapsible: true, scroll: true },
  "custom:m3-system-card": { collapsible: true, scroll: true },
};

function renderStateFoldFields(params: RadiusCornerFieldsParams): TemplateResult | typeof nothing {
  const { hass, language, config, onValueChanged, computeLabel } = params;
  const type = (config as { type?: string }).type ?? "";
  const opts = STATE_FOLD_OPTIONS[type] ?? {};
  const c = config as Record<string, unknown>;
  const folds = c.collapsible === true;
  // A compact size that opens has the same choice in its own section.
  const asks = folds && !FOLDS_IN_PLACE.has(type) && c.expand_on_tap !== true;
  const inSheet = asks && c.expand_mode === "sheet";
  const schema: SchemaEntry[] = [
    ...(opts.shape ? [{ name: "shape_by_state", selector: { boolean: {} } }] : []),
    ...(opts.fill ? [{ name: "active_fill", selector: { boolean: {} } }] : []),
    ...(opts.collapsible ? [{ name: "collapsible", selector: { boolean: {} } }] : []),
    ...(asks
      ? [
          {
            name: "expand_mode",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "inline", label: localize("editor_expand_mode_inline", language) },
                  { value: "sheet", label: localize("editor_expand_mode_sheet", language) },
                ],
              },
            },
          },
        ]
      : []),
    ...(opts.collapsible && folds && !inSheet ? [{ name: "default_collapsed", selector: { boolean: {} } }] : []),
    ...(opts.scroll && folds && !inSheet ? [{ name: "scroll_on_expand", selector: { boolean: {} } }] : []),
    ...(opts.idle && folds && !inSheet ? [{ name: "fold_when_idle", selector: { boolean: {} } }] : []),
  ];
  if (!schema.length) return nothing;
  const data: Record<string, unknown> = {};
  for (const s of schema) data[s.name] = s.name === "expand_mode" ? (c.expand_mode ?? "inline") : c[s.name] === true;
  return html`<m3-form
    .hass=${hass}
    .data=${data}
    .schema=${schema}
    .computeLabel=${withOwnLabels(computeLabel, language)}
    @value-changed=${(ev: CustomEvent) => {
      const value = ev.detail.value as Record<string, unknown>;
      if (value.expand_mode !== "inline") return onValueChanged(ev);
      ev.stopPropagation();
      onValueChanged(new CustomEvent("value-changed", { detail: { value: { ...value, expand_mode: undefined } } }));
    }}
  ></m3-form>`;
}

/** Sections of a page rather than cards: there is nothing to put in a sheet. */
const FOLDS_IN_PLACE: ReadonlySet<string> = new Set(["custom:m3-heading-card", "custom:m3-nav-card", "custom:m3-group-card"]);

/**
 * Cards that never open an entity's details, and so have nothing for
 * `detail_mode` to change. Listing the exceptions rather than the rule means
 * a new card gets the option by default; appearance-editor.test.ts checks this
 * list against the sources both ways, so it cannot go stale silently.
 */
export const NO_DETAIL_CARDS: ReadonlySet<string> = new Set([
  "m3-weather-alert-card",
  "m3-clock-card",
  "m3-detail-card",
  "m3-energy-flow-card",
  "m3-gauge-card",
  "m3-group-card",
  // Runs its configured action without an entity, so a more-info there has
  // nothing to open.
  "m3-search-card",
  // Its chips pick the curve in focus; nothing on it opens an entity.
  "m3-multi-graph-card",
  "m3-humidifier-card",
  // Holds other cards; each of them opens its own details.
  "m3-popup-card",
  "m3-progress-card",
  "m3-time-card",
  "m3-todo-card",
]);

export function supportsDetailMode(type: string | undefined): boolean {
  const tag = (type ?? "").replace(/^custom:/, "");
  return tag.startsWith("m3-") && !NO_DETAIL_CARDS.has(tag);
}

export interface DetailModeFieldParams {
  hass?: HomeAssistant;
  language: string;
  config: AppearanceConfigBase;
  onValueChanged: (ev: CustomEvent) => void;
}

/**
 * "What a tap on details opens": Home Assistant's dialog, or the suite's
 * sheet. Part of the shared appearance section; editors that build their own
 * appearance panel (button, climate-mini, nav) and the heading card's
 * behaviour panel call it themselves.
 */
export function renderDetailModeField(params: DetailModeFieldParams): TemplateResult | typeof nothing {
  const { hass, language, config, onValueChanged } = params;
  if (!supportsDetailMode(config.type)) return nothing;
  return html`
    <m3-form
      .hass=${hass}
      .data=${{ detail_mode: config.detail_mode ?? "sheet" }}
      .schema=${[
        {
          name: "detail_mode",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "sheet", label: localize("editor_detail_mode_sheet", language) },
                { value: "more_info", label: localize("editor_detail_mode_more_info", language) },
              ],
            },
          },
        },
      ]}
      .computeLabel=${(schema: SchemaEntry) => localize(OWN_LABELS[schema.name] ?? "editor_detail_mode", language)}
      .computeHelper=${() => localize("editor_detail_mode_helper", language)}
      @value-changed=${onValueChanged}
    ></m3-form>
    ${config.detail_mode !== "more_info" && sheetMayShowLight(config) ? renderSheetLightField(params) : nothing}
  `;
}

/**
 * Whether the sheet can open on a light at all: not when the card's own
 * entity is something else, an appliance's status sensor say (#181). Cards
 * without one (lists, rooms, chips) may open a light, so they keep the field.
 */
export function sheetMayShowLight(config: AppearanceConfigBase): boolean {
  const entity = (config as { entity?: unknown }).entity;
  return typeof entity !== "string" || entity === "" || entity.startsWith("light.");
}

/**
 * How the light card at the top of the sheet draws its brightness (#151): the
 * wave, or a flat bar. Written as detail_options.control_options.light.
 */
function renderSheetLightField(params: DetailModeFieldParams): TemplateResult {
  const { hass, language, config, onValueChanged } = params;
  const options = config.detail_options ?? {};
  const wave = (options.control_options?.light?.wave_style as string | undefined) ?? "wavy";
  return html`
    <m3-form
      .hass=${hass}
      .data=${{ detail_light_wave: wave }}
      .schema=${[
        {
          name: "detail_light_wave",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "wavy", label: localize("editor_wave_wavy", language) },
                { value: "flat", label: localize("editor_detail_light_wave_flat", language) },
              ],
            },
          },
        },
      ]}
      .computeLabel=${() => localize("editor_detail_light_wave", language)}
      @value-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        const value = (ev.detail.value as { detail_light_wave?: string }).detail_light_wave;
        const { wave_style: _w, ...lightRest } = options.control_options?.light ?? {};
        const light = value === "flat" ? { ...lightRest, wave_style: "flat" } : lightRest;
        const { light: _l, ...domains } = options.control_options ?? {};
        const control = Object.keys(light).length ? { ...domains, light } : domains;
        const { control_options: _c, ...rest } = options;
        const next = Object.keys(control).length ? { ...rest, control_options: control } : rest;
        onValueChanged(
          new CustomEvent("value-changed", {
            detail: { value: { detail_options: Object.keys(next).length ? next : undefined } },
          }),
        );
      }}
    ></m3-form>
  `;
}

/**
 * Cards that do not take the shared haptics switch: the nav and remote cards
 * have their own, tuned per control, and a popup or group only holds other
 * cards, each of which vibrates by itself.
 */
export const NO_HAPTICS_FIELD_CARDS: ReadonlySet<string> = new Set([
  "m3-nav-card",
  "m3-remote-card",
  "m3-popup-card",
  "m3-group-card",
]);

export function supportsHapticsField(type: string | undefined): boolean {
  const tag = (type ?? "").replace(/^custom:/, "");
  return tag.startsWith("m3-") && !NO_HAPTICS_FIELD_CARDS.has(tag);
}

/** "Vibrate on tap", on by default, as the card's shared tap haptic is. */
export function renderHapticsField(params: DetailModeFieldParams): TemplateResult | typeof nothing {
  const { hass, language, config, onValueChanged } = params;
  if (!supportsHapticsField(config.type)) return nothing;
  return html`
    <m3-form
      .hass=${hass}
      .data=${{ haptics: config.haptics ?? true }}
      .schema=${[{ name: "haptics", selector: { boolean: {} } }]}
      .computeLabel=${() => localize("editor_haptics", language)}
      .computeHelper=${() => localize("editor_haptics_helper", language)}
      @value-changed=${onValueChanged}
    ></m3-form>
  `;
}

/** Cards with no icon of their own at the top left, so with nothing to shape. */
export const NO_ICON_SHAPE_CARDS: ReadonlySet<string> = new Set([
  "m3-chip-buttons-card",
  "m3-clock-card",
  "m3-group-card",
  "m3-nav-card",
  "m3-popup-card",
  "m3-search-card",
]);

/**
 * `icon_shape`: the shapes as they look, to pick from. The first entry is the
 * card's own shape (or the theme's) and leaves nothing in the YAML.
 */
export function renderIconShapeField(params: DetailModeFieldParams): TemplateResult | typeof nothing {
  const { hass, language, config, onValueChanged } = params;
  const tag = (config.type ?? "").replace(/^custom:/, "");
  if (!tag.startsWith("m3-") || NO_ICON_SHAPE_CARDS.has(tag)) return nothing;
  return html`<m3-form
    .hass=${hass}
    .data=${{ icon_shape: isIconShape(config.icon_shape) ? config.icon_shape : undefined }}
    .schema=${[{ name: "icon_shape", selector: { shape: {} }, default: undefined, look: "shape", label: localize("editor_icon_shape", language) }]}
    @value-changed=${onValueChanged}
  ></m3-form>`;
}

/** The field for `font_scale`, for this section and for editors that list their own fields. */
export function fontScaleField(language: string): FormField {
  return {
    name: "font_scale",
    selector: { number: { min: FONT_SCALE_MIN, max: FONT_SCALE_MAX, step: FONT_SCALE_STEP, mode: "slider", percent: true, unset: fontScaleOf(document.documentElement) } },
    // Nothing set is the theme's size, so 100 % is a choice of its own.
    default: undefined,
    label: localize("editor_font_scale", language),
    helper: localize("editor_font_scale_helper", language),
  };
}

/** Text size and long names; the calendar card sizes its events itself, the nav card slides its title itself. */
export function renderTextFields(params: DetailModeFieldParams): TemplateResult | typeof nothing {
  const { hass, language, config, onValueChanged } = params;
  const tag = (config.type ?? "").replace(/^custom:/, "");
  if (!tag.startsWith("m3-")) return nothing;
  const schema = [
    ...(OWN_FONT_SCALE_CARDS.has(tag) ? [] : [fontScaleField(language)]),
    ...(OWN_LONG_NAMES_CARDS.has(tag) ? [] : [longNamesField(language)]),
  ];
  return html`<m3-form
    .hass=${hass}
    .data=${{ font_scale: fontScale(config.font_scale), long_names: isLongNames(config.long_names) ? config.long_names : undefined }}
    .schema=${schema}
    @value-changed=${onValueChanged}
  ></m3-form>`;
}

/** The field for `long_names` (shared/long-names.ts). */
export function longNamesField(language: string): FormField {
  return {
    name: "long_names",
    selector: {
      select: {
        mode: "dropdown",
        unset: inheritedLongNames(document.documentElement) ?? "cut",
        options: LONG_NAMES.map((value) => ({ value, label: localize(`editor_long_names_${value}`, language) })),
      },
    },
    default: undefined,
    label: localize("editor_long_names", language),
    helper: localize("editor_long_names_helper", language),
  };
}

function withOwnLabels(
  computeLabel: (schema: SchemaEntry) => string,
  language: string,
): (schema: SchemaEntry) => string {
  return (schema) => {
    const given = computeLabel(schema);
    // A card that has no label for a field hands the raw name straight back.
    if (given && given !== schema.name) return given;
    const key = OWN_LABELS[schema.name];
    return key ? localize(key, language) : given;
  };
}

export function appearanceSchema(): SchemaEntry[] {
  return [{ name: "glass_background", selector: { boolean: {} } }];
}

export interface RadiusCornerFieldsParams {
  hass?: HomeAssistant;
  language: string;
  config: AppearanceConfigBase;
  defaultRadius: number;
  state: AppearanceState;
  computeLabel: (schema: SchemaEntry) => string;
  onValueChanged: (ev: CustomEvent) => void;
  onRadiusPresetChanged: (ev: CustomEvent) => void;
  onCornersToggleChanged: (ev: CustomEvent) => void;
  onCornerPresetChanged: (key: string, ev: CustomEvent) => void;
  onCornerValueChanged: (key: string, ev: CustomEvent) => void;
  // Overrides the standard eckig/leicht_rund/rund px values — for cards like
  // m3-climate-card whose default shape is a larger "hero" radius than the
  // rest of the suite, so its quick-presets stay proportional to that.
  presets?: Record<string, number>;
}

// The radius-preset + optional custom-radius + per-corner controls, without
// the glass_background toggle or the panel wrapper — for editors that embed
// this inside an existing custom "appearance" panel of their own (button,
// climate-mini) instead of using the fully-wrapped renderAppearanceSection.
export function renderRadiusCornerFields(params: RadiusCornerFieldsParams): TemplateResult {
  const { hass, language, config, defaultRadius, state, computeLabel, presets = RADIUS_PRESETS } = params;
  const label = withOwnLabels(computeLabel, language);
  const patch = (value: Record<string, unknown>) => new CustomEvent("value-changed", { detail: { value } });
  const fields: FormField[] = [
    { name: "radius", selector: { radius: { presets } }, default: defaultRadius, look: "radius", label: label(radiusPresetSchema(language)[0]) },
    { name: "corners", selector: { corners: { presets } }, default: defaultRadius, look: "corners", label: label(cornersToggleSchema()[0]), child: true },
  ];

  return html`
    <m3-form
      .hass=${hass}
      .data=${{ radius: config.radius ?? defaultRadius, corners: config.corners ?? (state.showCorners ? {} : undefined) }}
      .schema=${fields}
      @value-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        const touched = ev.detail.patch as { radius?: number; corners?: Record<string, number> };
        if ("radius" in touched) params.onValueChanged(patch({ radius: touched.radius }));
        if (!("corners" in touched)) return;
        if (!touched.corners || !Object.keys(touched.corners).length) return params.onCornersToggleChanged(patch({ use_corners: !!touched.corners }));
        for (const key of CORNER_KEYS) {
          const px = touched.corners[key];
          if (px !== undefined && px !== config.corners?.[key]) params.onCornerValueChanged(key, patch({ [key]: px }));
        }
      }}
    ></m3-form>
  `;
}

export function renderAppearanceSection(params: RadiusCornerFieldsParams): TemplateResult {
  const { hass, language, config, computeLabel } = params;
  const label = withOwnLabels(computeLabel, language);
  const appearanceData = { glass_background: config.glass_background ?? true };

  return html`
    <m3-panel .header=${localize("editor_appearance", language)}>
      <ha-icon slot="leading-icon" icon="mdi:card-outline"></ha-icon>
      <div class="panel-content">
        <m3-form
          .hass=${hass}
          .data=${appearanceData}
          .schema=${appearanceSchema()}
          .computeLabel=${label}
          @value-changed=${params.onValueChanged}
        ></m3-form>
        ${renderTextFields(params)}
        ${renderIconShapeField(params)}
        ${renderRadiusCornerFields(params)}
        ${renderStateFoldFields(params)}
        ${renderDetailModeField(params)}
        ${renderHapticsField(params)}
      </div>
    </m3-panel>
  `;
}

/**
 * The `animation` panel: auto (follows the system's reduced-motion setting),
 * on or off. Every card reads the option (templated-card.ts stops its
 * transitions when it is off); the editors that had no panel of their own use
 * this one, worded like the forty that do.
 */
export function renderAnimationPanel(params: DetailModeFieldParams): TemplateResult {
  const { hass, language, config, onValueChanged } = params;
  const t = (key: TranslationKey) => localize(key, language);
  const value = (config as { animation?: string }).animation ?? "auto";
  return html`
    <m3-panel .header=${t("editor_progress_animation")}>
      <ha-icon slot="leading-icon" icon="mdi:wave"></ha-icon>
      <div class="panel-content">
        <m3-form
          .hass=${hass}
          .data=${{ animation: value }}
          .schema=${[
            {
              name: "animation",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "auto", label: t("editor_progress_animation_auto") },
                    { value: "on", label: t("editor_progress_animation_on") },
                    { value: "off", label: t("editor_progress_animation_off") },
                  ],
                },
              },
            },
          ]}
          .computeLabel=${() => t("editor_progress_animation")}
          @value-changed=${onValueChanged}
        ></m3-form>
        <div class="hint">${t("editor_progress_animation_reduced_motion_hint")}</div>
      </div>
    </m3-panel>
  `;
}

export interface SimpleAppearanceParams {
  hass?: HomeAssistant;
  language: string;
  config: AppearanceConfigBase;
  defaultRadius: number;
  state: AppearanceState;
  setState: (state: AppearanceState) => void;
  /** Stores and announces the next config (the editor's `config-changed`). */
  write: (config: AppearanceConfigBase) => void;
  computeLabel: (schema: SchemaEntry) => string;
  onValueChanged: (ev: CustomEvent) => void;
}

/**
 * The animation panel and the appearance section for an editor that has
 * neither, with the radius and corner handlers built in — the December cards
 * had a single flat form and no way to set a radius without YAML.
 */
export function renderSimpleAppearance(p: SimpleAppearanceParams): TemplateResult {
  const { config, state, setState, write } = p;
  const corners = (key: string, px: number) => write({ ...config, corners: { ...(config.corners ?? {}), [key]: px } });
  return html`
    ${renderAnimationPanel(p)}
    ${renderAppearanceSection({
      hass: p.hass,
      language: p.language,
      config,
      defaultRadius: p.defaultRadius,
      state,
      computeLabel: p.computeLabel,
      onValueChanged: p.onValueChanged,
      onRadiusPresetChanged: (ev) => {
        const patch = radiusPresetPatch(ev.detail.value.radius_preset as string);
        setState({ ...state, showCustomRadius: patch.showCustomRadius });
        if (patch.radius !== undefined) write({ ...config, radius: patch.radius });
      },
      onCornersToggleChanged: (ev) => {
        const showCorners = ev.detail.value.use_corners as boolean;
        setState({ ...state, showCorners });
        if (!showCorners) {
          const { corners: _removed, ...rest } = config;
          write(rest);
        }
      },
      onCornerPresetChanged: (key, ev) => {
        const patch = cornerPresetPatch(ev.detail.value[key] as string);
        setState({ ...state, cornerCustom: { ...state.cornerCustom, [key]: patch.custom } });
        if (patch.px !== undefined) corners(key, patch.px);
      },
      onCornerValueChanged: (key, ev) => corners(key, ev.detail.value[key] as number),
    })}
  `;
}
