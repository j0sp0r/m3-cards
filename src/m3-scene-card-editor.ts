import { LitElement, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3SceneCardConfig } from "./types";
import { DEFAULT_SCENE_RADIUS, SCENE_MAX } from "./const";
import { localize, type TranslationKey } from "./localize";
import {
  cornerPresetPatch,
  initAppearanceState,
  radiusPresetPatch,
  renderAppearanceSection,
  type AppearanceState,
} from "./shared/appearance-editor";
import { COMPACT_SIZE_LABELS, compactSizeData, compactSizeSchema, dropCompactSizeDefaults } from "./shared/compact-size-editor";
import { colorRow, editorStyles, fireEvent, type SchemaEntry } from "./shared/editor-helpers";
import { lookFromScene, sameLook, sceneRooms, type SceneItem, type SceneItemConfig, type SceneLook } from "./shared/scenes";

/** What the form shows while the key is not set; choosing it takes the key out again. */
const DEFAULTS: Record<string, unknown> = {
  layout: "shapes",
  max: SCENE_MAX,
  undo: true,
  read_only: false,
};

@customElement("m3-scene-card-editor")
export class M3SceneCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3SceneCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };
  /** The colours as the scenes have them now; undefined while nobody has asked. */
  @state() private _found?: Map<string, SceneLook>;
  private _asked = false;

  public setConfig(config: M3SceneCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_SCENE_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey, vars: Record<string, string> = {}): string {
    return Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, this._language));
  }
  private _emit(config: M3SceneCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  // ---- the colours of the scenes ------------------------------------------------------

  private get _scenes(): SceneItem[] {
    return sceneRooms(this.hass!, this._config!, "").flatMap((r) => r.scenes);
  }

  protected updated(): void {
    if (this._asked || !this.hass || !this._config) return;
    this._asked = true;
    if (this.hass.user?.is_admin !== false) void this._readColors();
  }

  /** Only administrators may read how a scene is saved, so the card gets a copy. */
  private async _readColors(): Promise<void> {
    const hass = this.hass!;
    const ids = Object.values(hass.states).flatMap((st) => (st.entity_id.startsWith("scene.") && st.attributes.id ? [[st.entity_id, String(st.attributes.id)]] : []));
    const found = new Map<string, SceneLook>();
    await Promise.all(
      ids.map(async ([entity, id]) => {
        try {
          const saved = await hass.callApi<{ entities?: Record<string, unknown> }>("GET", `config/scene/config/${encodeURIComponent(id)}`);
          const look = lookFromScene(saved?.entities);
          if (look) found.set(entity, look);
        } catch {
          // Not from scenes.yaml: it has no colours to read.
        }
      }),
    );
    this._found = found;
  }

  private _news(): [string, SceneLook][] {
    const looks = this._config!.scene_looks ?? {};
    const shown = new Set(this._scenes.map((s) => s.entity));
    return [...(this._found ?? [])].filter(([id, look]) => shown.has(id) && !looks[id]?.own && !sameLook(looks[id], look));
  }

  private _setLooks(looks: Record<string, SceneLook>): void {
    const { scene_looks: _was, ...rest } = this._config!;
    this._emit((Object.keys(looks).length ? { ...rest, scene_looks: looks } : rest) as M3SceneCardConfig);
  }

  private _ownColor(id: string, value: string): void {
    const { [id]: was, ...rest } = this._config!.scene_looks ?? {};
    if (value) return this._setLooks({ ...rest, [id]: { ...was, colors: [value], own: true } });
    const read = this._found?.get(id);
    this._setLooks(read ? { ...rest, [id]: read } : rest);
  }

  private _renderLooks(): TemplateResult {
    const news = this._news();
    const looks = this._config!.scene_looks ?? {};
    const first = !Object.keys(looks).length;
    return html`
      <div class="hint">${this._t(this.hass!.user?.is_admin === false ? "editor_scene_colors_admin" : "editor_scene_colors_hint")}</div>
      ${news.length
        ? html`<button type="button" class="add-btn" @click=${() => this._setLooks({ ...looks, ...Object.fromEntries(news) })}>
            <ha-icon icon="mdi:palette-outline"></ha-icon>${this._t(first ? "editor_scene_colors_take" : "editor_scene_colors_new", { n: String(news.length) })}
          </button>`
        : nothing}
      ${this._scenes.map((s) => colorRow(s.name, looks[s.entity]?.colors?.[0] ?? s.look?.colors?.[0], (v) => this._ownColor(s.entity, v), { key: `scene_looks.${s.entity}` }))}
    `;
  }

  private _scenesChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    // The picker knows entities only; what was written for a scene stays with it.
    const own = new Map((this._config!.scenes ?? []).filter((s): s is SceneItemConfig => typeof s !== "string").map((s) => [s.entity, s]));
    const scenes = ((ev.detail.value.scenes as string[] | undefined) ?? []).map((id) => own.get(id) ?? id);
    const { scenes: _was, ...rest } = this._config!;
    this._emit((scenes.length ? { ...rest, scenes } : rest) as M3SceneCardConfig);
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const next: Record<string, unknown> = { ...this._config, ...(ev.detail.value as Record<string, unknown>) };
    dropCompactSizeDefaults(next);
    for (const [key, value] of Object.entries(DEFAULTS)) if (next[key] === value) delete next[key];
    for (const [key, value] of Object.entries(next)) if (value === "" || value === undefined || value === null || (Array.isArray(value) && !value.length)) delete next[key];
    this._emit(next as unknown as M3SceneCardConfig);
  }

  private _colorChanged(
    field: "accent_color" | "text_color" | "secondary_text_color" | "card_background",
    value: string,
  ): void {
    if (!this._config) return;
    if (value) {
      this._emit({ ...this._config, [field]: value });
    } else {
      const { [field]: _drop, ...rest } = this._config;
      this._emit(rest as M3SceneCardConfig);
    }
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
      this._emit(rest as M3SceneCardConfig);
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

  // ---- schemas --------------------------------------------------------------

  private _choice(name: string, options: [string, string][]): SchemaEntry {
    return { name, selector: { select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } } };
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const map: Record<string, TranslationKey> = {
      animation: "editor_progress_animation",
      name: "editor_humidifier_name",
      icon: "editor_humidifier_icon",
      layout: "editor_schedule_layout",
      max: "editor_scene_max",
      undo: "editor_scene_undo",
      transition: "editor_scene_transition",
      read_only: "editor_schedule_read_only",
      scenes: "editor_scene_list",
      areas: "editor_scene_areas",
      exclude_entities: "editor_scene_exclude",
      confirm_scenes: "editor_scene_confirm",
      ...COMPACT_SIZE_LABELS,
    };
    const key = map[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _form(data: Record<string, unknown>, schema: SchemaEntry[]): TemplateResult {
    return html`<m3-form .hass=${this.hass} .data=${data} .schema=${schema} .computeLabel=${this._computeLabel} @value-changed=${this._valueChanged}></m3-form>`;
  }

  // ---- render ---------------------------------------------------------------

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("scene_title")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${this._form(
              { name: cfg.name ?? "", icon: cfg.icon ?? "", layout: cfg.layout ?? "shapes", max: cfg.max ?? SCENE_MAX, transition: cfg.transition, undo: cfg.undo ?? true, read_only: cfg.read_only ?? false },
              [
                { name: "name", selector: { text: {} } },
                { name: "icon", selector: { icon: {} } },
                this._choice("layout", [
                  ["shapes", this._t("editor_scene_layout_shapes")],
                  ["tiles", this._t("editor_scene_layout_tiles")],
                  ["stage", this._t("editor_scene_layout_stage")],
                ]),
                ...(cfg.layout === "stage" ? [] : [{ name: "max", selector: { number: { min: 1, max: 40, mode: "box" } } }]),
                { name: "transition", selector: { number: { min: 0, max: 60, step: 0.5, mode: "box", unit_of_measurement: "s" } } },
                { name: "undo", selector: { boolean: {} } },
                { name: "read_only", selector: { boolean: {} } },
              ],
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_scene_which")}>
          <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_scene_which_hint")}</div>
            <m3-form
              .hass=${this.hass}
              .data=${{ scenes: (cfg.scenes ?? []).map((s) => (typeof s === "string" ? s : s.entity)) }}
              .schema=${[{ name: "scenes", selector: { entity: { domain: ["scene", "script"], multiple: true } } }]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._scenesChanged}
            ></m3-form>
            ${this._form({ areas: cfg.areas ?? [], exclude_entities: cfg.exclude_entities ?? [] }, [
              { name: "areas", selector: { area: { multiple: true } } },
              ...(cfg.scenes?.length ? [] : [{ name: "exclude_entities", selector: { entity: { domain: "scene", multiple: true } } }]),
            ])}
            <div class="hint">${this._t("editor_scene_confirm_hint")}</div>
            ${this._form({ confirm_scenes: cfg.confirm_scenes ?? [] }, [{ name: "confirm_scenes", selector: { entity: { domain: ["scene", "script"], multiple: true } } }])}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_scene_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:lightbulb-group-outline"></ha-icon>
          <div class="panel-content">${this._renderLooks()}</div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_humidifier_display")}>
          <ha-icon slot="leading-icon" icon="mdi:view-dashboard-outline"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${compactSizeData(cfg)}
              .schema=${compactSizeSchema(cfg, (k) => this._t(k), true)}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_progress_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_todo_accent_color"), cfg.accent_color, (v) =>
              this._colorChanged("accent_color", v), { key: "accent_color" },
            )}
            ${colorRow(this._t("editor_progress_text_color"), cfg.text_color, (v) =>
              this._colorChanged("text_color", v), { key: "text_color" },
            )}
            ${colorRow(this._t("editor_progress_secondary_text_color"), cfg.secondary_text_color, (v) =>
              this._colorChanged("secondary_text_color", v), { key: "secondary_text_color" },
            )}
            ${colorRow(this._t("editor_progress_card_background"), cfg.card_background, (v) =>
              this._colorChanged("card_background", v), { key: "card_background" },
            )}
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_progress_animation")}>
          <ha-icon slot="leading-icon" icon="mdi:wave"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{ animation: cfg.animation ?? "auto" }}
              .schema=${[
                {
                  name: "animation",
                  selector: {
                    select: {
                      mode: "dropdown",
                      options: [
                        { value: "auto", label: this._t("editor_progress_animation_auto") },
                        { value: "on", label: this._t("editor_progress_animation_on") },
                        { value: "off", label: this._t("editor_progress_animation_off") },
                      ],
                    },
                  },
                },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_SCENE_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
          onCornersToggleChanged: this._cornersToggleChanged.bind(this),
          onCornerPresetChanged: this._cornerPresetChanged.bind(this),
          onCornerValueChanged: this._cornerValueChanged.bind(this),
        })}
      </m3-frame>
    `;
  }

  static styles = [editorStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-scene-card-editor": M3SceneCardEditor;
  }
}
