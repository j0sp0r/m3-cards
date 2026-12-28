import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { DEFAULT_BUTTON_RADIUS, EDITABLE_STATE_COLOR_KEYS, RADIUS_PRESETS, SLIDER_DOMAINS } from "./const";
import { localize, type TranslationKey } from "./localize";
import { fontScaleField, longNamesField, sheetMayShowLight } from "./shared/appearance-editor";
import { resolveThemeColor } from "./shared/color-config";
import { fireEvent } from "./shared/editor-helpers";
import { defaultEntityAction, isSelectDomain } from "./shared/entity-actions";
import { applyPatch, splitLabel, type FormData, type FormField } from "./shared/form-logic";
import { isIconShape } from "./shared/icon-shape";
import "./shared/m3-chip-list";
import "./shared/m3-editor";
import type { EditorSection } from "./shared/m3-editor";
import { colorName } from "./shared/m3-form";
import type { ChipButtonConfig, HaActionConfig, HomeAssistant, LovelaceCardEditor, M3ButtonCardConfig } from "./types";

const SHADE = "color-mix(in srgb, var(--primary-text-color) 45%, transparent)";

@customElement("m3-button-card-editor")
export class M3ButtonCardEditor extends LitElement implements LovelaceCardEditor<M3ButtonCardConfig> {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ButtonCardConfig;

  public setConfig(config: M3ButtonCardConfig): void {
    this._config = config;
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _domain(): string {
    return this._config?.entity?.split(".")[0] ?? "";
  }

  private _write(config: M3ButtonCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  private _bool(name: string, def: boolean, label: TranslationKey, more: Partial<FormField> = {}): FormField {
    return { name, selector: { boolean: {} }, default: def, label: this._t(label), ...more };
  }

  private _select(name: string, def: string, label: TranslationKey, options: [string, TranslationKey][], more: Partial<FormField> = {}): FormField {
    return {
      name,
      selector: { select: { mode: "dropdown", options: options.map(([value, key]) => ({ value, label: this._t(key) })) } },
      default: def,
      label: this._t(label),
      ...more,
    };
  }

  /** What the card does while an action is not set, as m3-button-card.ts decides it. */
  private _action(name: string, label: TranslationKey, def: HaActionConfig, more: Partial<FormField> = {}): FormField {
    return { name, selector: { ui_action: {} }, default: def, label: this._t(label), ...more };
  }

  private _textSection(c: M3ButtonCardConfig): EditorSection {
    const content = c.state_content ?? "state";
    const friendly = c.entity ? (this.hass?.states[c.entity]?.attributes.friendly_name as string | undefined) : undefined;
    return {
      id: "text",
      icon: "mdi:text-short",
      title: this._t("editor_text"),
      summary: [
        c.name || friendly,
        c.show_state === false ? this._t("editor_form_without_state") : this._t(`editor_state_content_${content}` as TranslationKey),
      ]
        .filter(Boolean)
        .join(" · "),
      fields: [
        { name: "name", selector: { text: {} }, default: undefined, label: this._t("editor_name") },
        this._bool("name_wrap", false, "editor_name_wrap", { child: true }),
        this._bool("show_state", true, "editor_show_state"),
        this._select(
          "state_content",
          "state",
          "editor_state_content",
          [
            ["state", "editor_state_content_state"],
            ["last_changed", "editor_state_content_last_changed"],
            ["last_updated", "editor_state_content_last_updated"],
          ],
          { child: true, active: c.show_state !== false },
        ),
      ],
    };
  }

  private _iconSection(c: M3ButtonCardConfig): EditorSection {
    const well = c.show_icon_background !== false;
    const configured = (c as { icon_shape?: unknown }).icon_shape;
    const shape = isIconShape(configured) ? configured : undefined;
    return {
      id: "icon",
      icon: "mdi:shape-outline",
      title: this._t("editor_icon"),
      summary: [
        this._t(shape ? (`editor_icon_shape_${shape}` as TranslationKey) : "editor_icon_shape_default"),
        well ? splitLabel(this._t(c.icon_fill === "solid" ? "editor_icon_fill_solid" : "editor_icon_fill_tint"))[0] : this._t("editor_form_without_background"),
        c.icon_size ? `${c.icon_size} px` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      fields: [
        { name: "icon", selector: { icon: {} }, default: undefined, label: this._t("editor_icon") },
        { name: "icon_off", selector: { icon: {} }, default: undefined, label: this._t("editor_icon_off"), child: true },
        this._bool("show_icon_background", true, "editor_show_icon_background"),
        { name: "icon_shape", selector: { shape: {} }, default: undefined, look: "shape", label: this._t("editor_icon_shape"), child: true, active: well },
        this._select(
          "icon_fill",
          "tint",
          "editor_icon_fill",
          [
            ["tint", "editor_icon_fill_tint"],
            ["solid", "editor_icon_fill_solid"],
          ],
          { look: "fill", child: true, active: well },
        ),
        {
          name: "icon_size",
          selector: { number: { mode: "box", min: 16, step: 1, unit_of_measurement: "px" } },
          default: undefined,
          label: this._t("editor_icon_size"),
          helper: this._t("editor_icon_size_helper"),
        },
        this._bool("align_icons", false, "editor_align_icons", { helper: this._t("editor_align_icons_helper"), child: true }),
      ],
    };
  }

  private _shapeSection(c: M3ButtonCardConfig): EditorSection {
    const radius = c.radius ?? DEFAULT_BUTTON_RADIUS;
    const preset = Object.entries(RADIUS_PRESETS).find(([, px]) => px === radius)?.[0];
    const names: Record<string, TranslationKey> = { eckig: "editor_radius_square", leicht_rund: "editor_radius_soft", rund: "editor_radius_round" };
    return {
      id: "shape",
      icon: "mdi:rounded-corner",
      title: this._t("editor_form_section_shape"),
      summary: [
        c.corners ? this._t("editor_form_own_corners") : preset ? this._t(names[preset]) : `${radius} px`,
        c.shape_by_state ? this._t("editor_form_follows_state") : "",
        c.connect_cards ? this._t("editor_form_joined") : "",
      ]
        .filter(Boolean)
        .join(" · "),
      fields: [
        fontScaleField(this._language),
        longNamesField(this._language),
        { name: "radius", selector: { radius: {} }, default: DEFAULT_BUTTON_RADIUS, look: "radius", label: this._t("editor_radius_preset") },
        { name: "corners", selector: { corners: {} }, default: DEFAULT_BUTTON_RADIUS, look: "corners", label: this._t("editor_use_corners"), child: true },
        this._bool("shape_by_state", false, "editor_shape_by_state", { helper: this._t("editor_shape_by_state_helper") }),
        this._bool("connect_cards", false, "editor_button_connect_cards", { helper: this._t("editor_button_connect_cards_helper"), child: true }),
        this._bool("vertical", false, "editor_vertical"),
        this._bool("glass_background", true, "editor_glass_background", { child: true }),
      ],
    };
  }

  private _colorSection(c: M3ButtonCardConfig): EditorSection {
    const states = Object.keys(c.state_colors ?? {}).length;
    return {
      id: "colors",
      icon: "mdi:palette-outline",
      title: this._t("editor_colors"),
      summary: [colorName(c.color, this._language), states ? `${this._t("editor_state_colors")}: ${states}` : ""].filter(Boolean).join(" · "),
      fields: [
        {
          name: "color",
          selector: { color: { opacity: 20, css: "var(--primary-color)" } },
          look: "color",
          keys: ["color_opacity"],
          label: this._t("editor_color_on"),
          helper: this._t("editor_color_helper"),
        },
        {
          name: "inactive_color",
          selector: { color: { opacity: 8, css: SHADE } },
          look: "color",
          keys: ["inactive_opacity"],
          label: this._t("editor_inactive_color"),
          helper: this._t("editor_inactive_color_helper"),
          child: true,
        },
        this._bool("invert_colors", false, "editor_invert_colors"),
        this._bool("static_color", false, "editor_static_color", { child: true }),
        {
          name: "state_colors",
          selector: { state_colors: {} },
          look: "states",
          keys: EDITABLE_STATE_COLOR_KEYS,
          label: this._t("editor_state_colors"),
          helper: this._t("editor_state_colors_helper"),
        },
      ],
    };
  }

  private _tapSection(c: M3ButtonCardConfig): EditorSection {
    const domain = this._domain;
    const tap = defaultEntityAction(domain);
    const sliderFits = SLIDER_DOMAINS.has(domain);
    const more: HaActionConfig = { action: "more-info" };
    const none: HaActionConfig = { action: "none" };
    const action = c.tap_action?.action ?? tap.action;
    const hass = this.hass as (HomeAssistant & { localize?: (key: string) => string }) | undefined;
    const spoken = hass?.localize?.(`ui.panel.lovelace.editor.action-editor.actions.${action === "call-service" ? "perform-action" : action}`);
    return {
      id: "controls",
      icon: "mdi:gesture-tap",
      title: this._t("editor_form_section_tap"),
      summary: [spoken || action, c.show_slider && sliderFits ? splitLabel(this._t("editor_show_slider"))[0] : ""].filter(Boolean).join(" · "),
      fields: [
        this._action("tap_action", "editor_tap_action", tap),
        this._action("hold_action", "editor_hold_action", more, { child: true }),
        this._action("double_tap_action", "editor_double_tap_action", none, { child: true }),
        this._action("icon_tap_action", "editor_icon_tap_action", c.show_slider && sliderFits ? tap : more),
        this._action("icon_hold_action", "editor_icon_hold_action", none, { child: true }),
        this._action("icon_double_tap_action", "editor_icon_double_tap_action", none, { child: true }),
        this._bool("show_slider", false, "editor_show_slider", { active: sliderFits }),
        this._bool("select_menu", false, "editor_select_menu", { active: isSelectDomain(domain) }),
        this._bool("haptics", true, "editor_haptics", { helper: this._t("editor_haptics_helper") }),
      ],
    };
  }

  private _chipSection(c: M3ButtonCardConfig): EditorSection {
    const items = c.chip_buttons ?? [];
    const name = (x: ChipButtonConfig) => x.name || (x.entity ? this.hass?.states[x.entity]?.attributes.friendly_name || x.entity : "");
    const title = this._t("editor_button_chip_buttons");
    return {
      id: "chips",
      icon: "mdi:gesture-tap-button",
      title,
      summary: items.map(name).filter(Boolean).join(", "),
      extra: {
        words: `${title} chip_buttons`,
        changed: items.length > 0,
        content: html`<m3-chip-list
          .hass=${this.hass}
          .items=${items}
          @m3-items=${(e: CustomEvent<ChipButtonConfig[]>) => {
            const { chip_buttons: _old, ...rest } = this._config!;
            this._write(e.detail.length ? { ...rest, chip_buttons: e.detail } : rest);
          }}
        ></m3-chip-list>`,
      },
      fields: [
        this._select(
          "chip_buttons_layout",
          "wrap",
          "editor_layout",
          [
            ["wrap", "editor_chip_buttons_layout_wrap"],
            ["scroll", "editor_chip_buttons_layout_scroll"],
          ],
          { active: items.length > 0 },
        ),
        this._select(
          "chip_buttons_justify",
          "end",
          "editor_chip_buttons_justify",
          [
            ["start", "editor_chip_buttons_justify_start"],
            ["center", "editor_chip_buttons_justify_center"],
            ["end", "editor_chip_buttons_justify_end"],
          ],
          { helper: this._t("editor_button_chip_buttons_justify_helper"), child: true, active: items.length > 0 },
        ),
      ],
    };
  }

  private _moreSection(c: M3ButtonCardConfig): EditorSection {
    const sheet = c.detail_mode !== "more_info";
    return {
      id: "more",
      icon: "mdi:dots-horizontal-circle-outline",
      title: this._t("editor_form_section_more"),
      summary: [
        this._t(sheet ? "editor_detail_mode_sheet" : "editor_detail_mode_more_info"),
        splitLabel(this._t(`editor_unavailable_style_${c.unavailable_style ?? "dimmed"}` as TranslationKey))[0].replace(/ ?[(（].*$/, ""),
      ].join(" · "),
      fields: [
        this._select(
          "detail_mode",
          "sheet",
          "editor_detail_mode",
          [
            ["sheet", "editor_detail_mode_sheet"],
            ["more_info", "editor_detail_mode_more_info"],
          ],
          { helper: this._t("editor_detail_mode_helper") },
        ),
        this._select(
          "detail_light_wave",
          "wavy",
          "editor_detail_light_wave",
          [
            ["wavy", "editor_wave_wavy"],
            ["flat", "editor_detail_light_wave_flat"],
          ],
          { child: true, active: sheet && sheetMayShowLight(c) },
        ),
        this._select("unavailable_style", "dimmed", "editor_unavailable_style", [
          ["dimmed", "editor_unavailable_style_dimmed"],
          ["normal", "editor_unavailable_style_normal"],
          ["hidden", "editor_unavailable_style_hidden"],
        ]),
        this._select("animation", "auto", "editor_progress_animation", [
          ["auto", "editor_progress_animation_auto"],
          ["on", "editor_progress_animation_on"],
          ["off", "editor_progress_animation_off"],
        ]),
      ],
    };
  }

  /** The wave of the light in the detail sheet sits deep in `detail_options`; the form knows it by a short name. */
  private _data(c: M3ButtonCardConfig): FormData {
    return { ...c, detail_light_wave: c.detail_options?.control_options?.light?.wave_style };
  }

  private _withLightWave(c: M3ButtonCardConfig, wave: unknown): M3ButtonCardConfig {
    const { detail_options, ...config } = c;
    const { control_options, ...options } = detail_options ?? {};
    const { light, ...controls } = control_options ?? {};
    const { wave_style: _w, ...rest } = light ?? {};
    const nextLight = wave === "flat" ? { ...rest, wave_style: "flat" } : rest;
    const nextControls = Object.keys(nextLight).length ? { ...controls, light: nextLight } : controls;
    const nextOptions = Object.keys(nextControls).length ? { ...options, control_options: nextControls } : options;
    return (Object.keys(nextOptions).length ? { ...config, detail_options: nextOptions } : config) as M3ButtonCardConfig;
  }

  private _patched(patch: FormData, sections: EditorSection[]): void {
    const { detail_light_wave, ...rest } = patch;
    let next = applyPatch(this._config!, rest, sections.flatMap((s) => s.fields));
    if ("detail_light_wave" in patch) next = this._withLightWave(next, detail_light_wave);
    this._write(next);
  }

  protected render() {
    const c = this._config;
    if (!this.hass || !c) return nothing;
    const sections = [
      this._textSection(c),
      this._iconSection(c),
      this._shapeSection(c),
      this._colorSection(c),
      this._tapSection(c),
      this._chipSection(c),
      this._moreSection(c),
    ];
    const lead: FormField[] = [
      { name: "entity", selector: { entity: {} }, label: this._t("editor_entity"), helper: c.entity ? "" : this._t("editor_entity_helper") },
    ];
    return html`<m3-editor
      .hass=${this.hass}
      .data=${this._data(c)}
      .lead=${lead}
      .sections=${sections}
      .accent=${c.color ? resolveThemeColor(c.color) : undefined}
      @m3-patch=${(e: CustomEvent<FormData>) => this._patched(e.detail, sections)}
    ></m3-editor>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-button-card-editor": M3ButtonCardEditor;
  }
}
