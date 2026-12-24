import { sliderStyleField } from "./shared/control-style-editor";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant, LovelaceCardEditor, M3MediaCardConfig, MediaCustomButton, MediaPlayerEntry } from "./types";
import {
  DEFAULT_MEDIA_RADIUS,
  DEFAULT_MEDIA_BROWSE_HEIGHT,
  DEFAULT_MEDIA_COMPACT_BUTTONS,
  DEFAULT_MEDIA_MINI_BUTTONS,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { fireEvent, colorRow, editorStyles, type SchemaEntry } from "./shared/editor-helpers";
import { isCompactPlayingLayout, mergeMediaEditorPatch } from "./shared/media-compact";
import { radiusLabelMap } from "./shared/radius-editor";
import {
  initAppearanceState,
  radiusPresetPatch,
  cornerPresetPatch,
  renderAppearanceSection,
  type AppearanceState,
} from "./shared/appearance-editor";

@customElement("m3-media-card-editor")
export class M3MediaCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3MediaCardConfig;
  @state() private _appearance: AppearanceState = { showCustomRadius: false, showCorners: false, cornerCustom: {} };

  public setConfig(config: M3MediaCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_MEDIA_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _entitySchema(): SchemaEntry[] {
    return [{ name: "entity", required: true, selector: { entity: { domain: "media_player" } } }];
  }

  private _contentSchema(): SchemaEntry[] {
    const layout = this._config?.playing_layout ?? "full";
    const isCompact = isCompactPlayingLayout(layout);
    const isMini = layout === "mini";
    return [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      {
        name: "playing_layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "full", label: localize("editor_media_layout_full", this._language) },
              { value: "compact", label: localize("editor_media_layout_compact", this._language) },
              { value: "mini", label: localize("editor_media_layout_mini", this._language) },
            ],
          },
        },
      },
      ...(!isCompact
        ? [
            {
              name: "style",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "default", label: localize("editor_media_style_default", this._language) },
                    { value: "cassette", label: localize("editor_media_style_cassette", this._language) },
                  ],
                },
              },
            },
          ]
        : []),
      ...(!isCompact && this._config?.style === "cassette"
        ? [
            { name: "year", selector: { text: {} } },
            { name: "aging", selector: { boolean: {} } },
            { name: "side_label", selector: { text: {} } },
          ]
        : []),
      ...(isCompact
        ? [
            {
              name: "compact_buttons",
              selector: {
                select: {
                  multiple: true,
                  mode: "list",
                  options: [
                    { value: "previous", label: localize("media_previous", this._language) },
                    { value: "play", label: localize("editor_media_button_play", this._language) },
                    { value: "next", label: localize("media_next", this._language) },
                    { value: "browse", label: localize("editor_media_button_browse", this._language) },
                  ],
                },
              },
            },
          ]
        : [
            { name: "show_source_select", selector: { boolean: {} } },
            { name: "show_shuffle_repeat", selector: { boolean: {} } },
          ]),
      { name: "show_volume", selector: { boolean: {} } },
      sliderStyleField("volume_style", this._language),
      { name: "volume_on_release", selector: { boolean: {} } },
      { name: "volume_only", selector: { boolean: {} } },
      ...(this._config?.volume_only
        ? [
            {
              name: "volume_only_title",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "name", label: localize("editor_media_title_name", this._language) },
                    { value: "source", label: localize("editor_media_title_source", this._language) },
                  ],
                },
              },
            },
            { name: "icon_toggle", selector: { boolean: {} } },
          ]
        : []),
      { name: "volume_down_action", selector: { ui_action: {} } },
      { name: "volume_up_action", selector: { ui_action: {} } },
      { name: "strip_track_number", selector: { boolean: {} } },
      ...(!isMini
        ? [
            {
              name: "time_display",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "remaining", label: localize("editor_media_time_remaining", this._language) },
                    { value: "total", label: localize("editor_media_time_total", this._language) },
                  ],
                },
              },
            },
          ]
        : []),
      { name: "show_device_chip", selector: { boolean: {} } },
      ...(!isCompact
        ? [
            { name: "show_source_chip", selector: { boolean: {} } },
            {
              name: "meta_chips",
              selector: {
                select: {
                  multiple: true,
                  mode: "list",
                  options: [
                    { value: "track", label: localize("editor_media_chip_track", this._language) },
                    { value: "year", label: localize("editor_media_chip_year", this._language) },
                    { value: "bitrate", label: localize("editor_media_chip_bitrate", this._language) },
                  ],
                },
              },
            },
          ]
        : []),
      { name: "show_browser", selector: { boolean: {} } },
      { name: "show_spotify", selector: { boolean: {} } },
      { name: "hide_when_idle", selector: { boolean: {} } },
      { name: "players", selector: { entity: { domain: "media_player", multiple: true } } },
      ...(this._config?.players?.length ? [{ name: "player_grouping", selector: { boolean: {} } }] : []),
      { name: "output_players", selector: { entity: { domain: "media_player", multiple: true } } },
      ...(this._config?.output_players?.length
        ? [
            {
              name: "output_mode",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "auto", label: localize("editor_media_output_auto", this._language) },
                    { value: "transfer", label: localize("editor_media_output_transfer", this._language) },
                    { value: "join", label: localize("editor_media_output_join", this._language) },
                  ],
                },
              },
            },
            {
              name: "artwork_action",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "details", label: localize("editor_media_artwork_details", this._language) },
                    { value: "output", label: localize("editor_media_artwork_output", this._language) },
                  ],
                },
              },
            },
          ]
        : []),
      {
        name: "artwork_layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "side", label: localize("editor_media_artwork_layout_side", this._language) },
              { value: "top", label: localize("editor_media_artwork_layout_top", this._language) },
            ],
          },
        },
      },
      {
        name: "library_sources",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "all", label: localize("editor_media_library_sources_all", this._language) },
              { value: "music", label: localize("editor_media_library_sources_music", this._language) },
            ],
          },
        },
      },
      {
        name: "default_tab",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "queue", label: localize("editor_media_tab_queue", this._language) },
              { value: "library", label: localize("editor_media_tab_library", this._language) },
            ],
          },
        },
      },
      ...(!isCompact
        ? [
            {
              name: "browse_height",
              selector: { number: { mode: "box", min: 80, max: 600, step: 10, unit_of_measurement: "px" } },
            },
          ]
        : []),
    ];
  }

  private _animationSchema(): SchemaEntry[] {
    return [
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
    ];
  }

  private _computeLabel = (schema: SchemaEntry): string => {
    const labelMap: Record<string, TranslationKey> = {
      entity: "editor_entity",
      name: "editor_name",
      show_source_select: "editor_media_show_source_select",
      show_shuffle_repeat: "editor_media_show_shuffle_repeat",
      strip_track_number: "editor_media_strip_track_number",
      time_display: "editor_media_time_display",
      meta_chips: "editor_media_meta_chips",
      show_browser: "editor_media_show_browser",
      show_spotify: "editor_media_show_spotify",
      hide_when_idle: "editor_media_hide_when_idle",
      players: "editor_media_players",
      player_grouping: "editor_media_player_grouping",
      output_players: "editor_media_output_players",
      output_mode: "editor_media_output_mode",
      artwork_action: "editor_media_artwork_action",
      artwork_layout: "editor_media_artwork_layout",
      library_sources: "editor_media_library_sources",
      playing_layout: "editor_media_playing_layout",
      style: "editor_media_style",
      year: "editor_media_year",
      aging: "editor_media_aging",
      side_label: "editor_media_side_label",
      compact_buttons: "editor_media_compact_buttons",
      show_device_chip: "editor_media_show_device_chip",
      show_source_chip: "editor_media_show_source_chip",
      show_volume: "editor_media_show_volume",
      volume_style: "editor_media_volume_style",
      volume_on_release: "editor_media_volume_on_release",
      volume_only: "editor_media_volume_only",
      volume_only_title: "editor_media_volume_only_title",
      icon_toggle: "editor_media_icon_toggle",
      icon: "editor_icon",
      tap_action: "editor_tap_action",
      show_in: "editor_media_show_in",
      volume_down_action: "editor_media_volume_down_action",
      volume_up_action: "editor_media_volume_up_action",
      default_tab: "editor_media_default_tab",
      browse_height: "editor_media_browse_height",
      use_artwork_color: "editor_media_use_artwork_color",
      animation: "editor_progress_animation",
      glass_background: "editor_glass_background",
      ...radiusLabelMap,
    };
    const key = labelMap[schema.name];
    return key ? this._t(key) : schema.name;
  };

  private _entityChanged(ev: CustomEvent): void {
    if (!this._config) return;
    this._config = { ...this._config, ...ev.detail.value };
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const prevOutputs = this._config.output_players ?? [];
    const prevPlayers = this._config.players ?? [];
    const next = mergeMediaEditorPatch(this._config, ev.detail.value as Record<string, unknown>);
    // The picker hands back plain ids: keep a speaker's own name or icon from YAML.
    if (Array.isArray(next.output_players)) {
      const own = new Map(prevOutputs.filter((e) => typeof e !== "string").map((e) => [(e as { entity: string }).entity, e]));
      next.output_players = next.output_players.map((e) => (typeof e === "string" ? (own.get(e) ?? e) : e));
      if (next.output_players.length === 0) delete next.output_players;
    }
    if (Array.isArray(next.players)) {
      const own = new Map(prevPlayers.filter((e) => typeof e !== "string").map((e) => [(e as { entity: string }).entity, e]));
      next.players = next.players.map((e) => (typeof e === "string" ? (own.get(e) ?? e) : e));
      if (next.players.length === 0) delete next.players;
    }
    if (!next.players?.length || next.player_grouping === true) delete next.player_grouping;
    if (next.artwork_layout === "side") delete next.artwork_layout;
    if (next.library_sources === "all") delete next.library_sources;
    if (next.show_spotify === true) delete next.show_spotify;
    this._config = next;
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _commit(next: M3MediaCardConfig): void {
    this._config = next;
    fireEvent(this, "config-changed", { config: next });
  }

  // ---- custom_buttons (#158, #160) ------------------------------------------

  private _buttonSchema(): SchemaEntry[] {
    return [
      { name: "icon", selector: { icon: {} }, required: true },
      { name: "name", selector: { text: {} } },
      {
        name: "show_in",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "card", label: this._t("editor_media_button_show_card") },
              { value: "details", label: this._t("editor_media_button_show_details") },
              { value: "both", label: this._t("editor_media_button_show_both") },
            ],
          },
        },
      },
      { name: "tap_action", selector: { ui_action: {} } },
    ];
  }

  private _setButtons(list: MediaCustomButton[]): void {
    if (!this._config) return;
    const { custom_buttons: _old, ...rest } = this._config;
    this._commit(list.length ? { ...rest, custom_buttons: list } : rest);
  }

  private _renderButtons() {
    const list = this._config?.custom_buttons ?? [];
    return html`
      <div class="hint">${this._t("editor_media_custom_buttons_hint")}</div>
      ${list.map(
        (b, i) => html`<div class="entry">
          <ha-form
            .hass=${this.hass}
            .data=${{ ...b, show_in: b.show_in ?? "card" }}
            .schema=${this._buttonSchema()}
            .computeLabel=${this._computeLabel}
            @value-changed=${(ev: CustomEvent) => {
              ev.stopPropagation();
              const v = { ...b, ...(ev.detail.value as MediaCustomButton) };
              if (v.show_in === "card") delete v.show_in;
              if (!v.name) delete v.name;
              const next = [...list];
              next[i] = v;
              this._setButtons(next);
            }}
          ></ha-form>
          <ha-button @click=${() => this._setButtons(list.filter((_, j) => j !== i))}
            >${this._t("editor_appliance_remove")}</ha-button
          >
        </div>`,
      )}
      <ha-button
        @click=${() =>
          this._setButtons([...list, { icon: "mdi:remote-tv", tap_action: { action: "navigate", navigation_path: "#" } }])}
        >${this._t("editor_media_custom_button_add")}</ha-button
      >
    `;
  }

  // ---- volume steps per player (#158) ----------------------------------------

  private _setPlayerVolume(id: string, value: { volume_down_action?: unknown; volume_up_action?: unknown }): void {
    if (!this._config?.players) return;
    const players = this._config.players.map((e) => {
      const entry: MediaPlayerEntry = typeof e === "string" ? { entity: e } : { ...e };
      if (entry.entity !== id) return e;
      for (const key of ["volume_down_action", "volume_up_action"] as const) {
        const action = value[key] as MediaPlayerEntry[typeof key];
        if (action) entry[key] = action;
        else delete entry[key];
      }
      // Back to a plain id once nothing of its own is left.
      return Object.keys(entry).length === 1 ? entry.entity : entry;
    });
    this._commit({ ...this._config, players });
  }

  private _renderPlayerVolumes() {
    const players = this._config?.players ?? [];
    if (!players.length) return nothing;
    return html`
      <div class="hint">${this._t("editor_media_player_volume_hint")}</div>
      ${players.map((e) => {
        const entry: MediaPlayerEntry = typeof e === "string" ? { entity: e } : e;
        const label =
          entry.name ?? (this.hass?.states[entry.entity]?.attributes.friendly_name as string | undefined) ?? entry.entity;
        return html`<div class="entry">
          <div class="entry-title">${label}</div>
          <ha-form
            .hass=${this.hass}
            .data=${{ volume_down_action: entry.volume_down_action, volume_up_action: entry.volume_up_action }}
            .schema=${[
              { name: "volume_down_action", selector: { ui_action: {} } },
              { name: "volume_up_action", selector: { ui_action: {} } },
            ] as SchemaEntry[]}
            .computeLabel=${this._computeLabel}
            @value-changed=${(ev: CustomEvent) => {
              ev.stopPropagation();
              this._setPlayerVolume(entry.entity, ev.detail.value as Record<string, unknown>);
            }}
          ></ha-form>
        </div>`;
      })}
    `;
  }

  private _useArtworkColorChanged(ev: CustomEvent): void {
    if (!this._config) return;
    this._config = { ...this._config, use_artwork_color: ev.detail.value.use_artwork_color };
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _colorChanged(
    field: "accent_color" | "text_color" | "secondary_text_color" | "card_background",
    value: string,
  ): void {
    if (!this._config) return;
    if (value) {
      this._config = { ...this._config, [field]: value };
    } else {
      const { [field]: _removed, ...rest } = this._config;
      this._config = rest;
    }
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _opacityChanged(field: "accent_opacity", value: number): void {
    if (!this._config) return;
    this._config = { ...this._config, [field]: value };
    fireEvent(this, "config-changed", { config: this._config });
  }

  private _radiusPresetChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = radiusPresetPatch(ev.detail.value.radius_preset as string);
    this._appearance = { ...this._appearance, showCustomRadius: patch.showCustomRadius };
    if (patch.radius !== undefined) {
      this._config = { ...this._config, radius: patch.radius };
      fireEvent(this, "config-changed", { config: this._config });
    }
  }

  private _cornersToggleChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const showCorners = ev.detail.value.use_corners as boolean;
    this._appearance = { ...this._appearance, showCorners };
    if (!showCorners) {
      const { corners, ...rest } = this._config;
      this._config = rest;
      fireEvent(this, "config-changed", { config: this._config });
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
      this._config = { ...this._config, corners: { ...(this._config.corners ?? {}), [key]: patch.px } };
      fireEvent(this, "config-changed", { config: this._config });
    }
  }

  private _cornerValueChanged(key: string, ev: CustomEvent): void {
    if (!this._config) return;
    const px = ev.detail.value[key] as number;
    this._config = { ...this._config, corners: { ...(this._config.corners ?? {}), [key]: px } };
    fireEvent(this, "config-changed", { config: this._config });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;

    const layout = this._config.playing_layout ?? "full";
    const isCompact = isCompactPlayingLayout(layout);
    const entityData = { entity: this._config.entity };
    const contentData = {
      name: this._config.name,
      playing_layout: layout,
      compact_buttons:
        this._config.compact_buttons ??
        (layout === "mini" ? [...DEFAULT_MEDIA_MINI_BUTTONS] : [...DEFAULT_MEDIA_COMPACT_BUTTONS]),
      show_source_select: this._config.show_source_select ?? false,
      show_shuffle_repeat: this._config.show_shuffle_repeat ?? false,
      show_volume: this._config.show_volume ?? !isCompact,
      volume_style: this._config.volume_style ?? "wavy",
      volume_on_release: this._config.volume_on_release ?? false,
      volume_only: this._config.volume_only ?? false,
      volume_only_title: this._config.volume_only_title ?? "name",
      icon_toggle: this._config.icon_toggle ?? false,
      output_players: this._config.output_players?.length
        ? this._config.output_players.map((e) => (typeof e === "string" ? e : e.entity))
        : undefined,
      output_mode: this._config.output_mode ?? "auto",
      style: this._config.style ?? "default",
      year: this._config.year === undefined ? undefined : String(this._config.year),
      aging: this._config.aging ?? true,
      side_label: this._config.side_label ?? "A",
      artwork_action: this._config.artwork_action ?? "details",
      artwork_layout: this._config.artwork_layout ?? "side",
      library_sources: this._config.library_sources ?? "all",
      icon: this._config.icon,
      volume_down_action: this._config.volume_down_action,
      volume_up_action: this._config.volume_up_action,
      show_device_chip: this._config.show_device_chip ?? !isCompact,
      show_source_chip: this._config.show_source_chip ?? true,
      strip_track_number: this._config.strip_track_number ?? true,
      time_display: this._config.time_display ?? "remaining",
      meta_chips: this._config.meta_chips ?? [],
      show_browser: this._config.show_browser ?? true,
      show_spotify: this._config.show_spotify ?? true,
      hide_when_idle: this._config.hide_when_idle ?? false,
      players: this._config.players?.length
        ? this._config.players.map((e) => (typeof e === "string" ? e : e.entity))
        : undefined,
      player_grouping: this._config.player_grouping ?? true,
      default_tab: this._config.default_tab ?? "library",
      browse_height: this._config.browse_height ?? DEFAULT_MEDIA_BROWSE_HEIGHT,
    };
    const useArtworkData = { use_artwork_color: this._config.use_artwork_color ?? true };
    const animationData = { animation: this._config.animation ?? "auto" };

    return html`
      <div class="editor">
        <ha-expansion-panel outlined .header=${this._t("editor_entities")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:play-circle-outline"></ha-icon>
          <div class="panel-content">
            <ha-form
              .hass=${this.hass}
              .data=${entityData}
              .schema=${this._entitySchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._entityChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_content")}>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <div class="panel-content">
            <ha-form
              .hass=${this.hass}
              .data=${contentData}
              .schema=${this._contentSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_media_custom_buttons")}>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
          <div class="panel-content">${this._renderButtons()}</div>
        </ha-expansion-panel>

        ${this._config.players?.length
          ? html`<ha-expansion-panel outlined .header=${this._t("editor_media_player_volume")}>
              <ha-icon slot="leading-icon" icon="mdi:volume-plus"></ha-icon>
              <div class="panel-content">${this._renderPlayerVolumes()}</div>
            </ha-expansion-panel>`
          : nothing}

        <ha-expansion-panel outlined .header=${this._t("editor_progress_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            <ha-form
              .hass=${this.hass}
              .data=${useArtworkData}
              .schema=${[{ name: "use_artwork_color", selector: { boolean: {} } }] as SchemaEntry[]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._useArtworkColorChanged}
            ></ha-form>
            ${colorRow(
              this._t("editor_media_accent_color"),
              this._config.accent_color,
              (v) => this._colorChanged("accent_color", v),
              {
                label: this._t("editor_opacity"),
                value: this._config.accent_opacity,
                defaultValue: 18,
                onChange: (v) => this._opacityChanged("accent_opacity", v),
              },
            )}
            ${colorRow(this._t("editor_progress_text_color"), this._config.text_color, (v) => this._colorChanged("text_color", v))}
            ${colorRow(this._t("editor_progress_secondary_text_color"), this._config.secondary_text_color, (v) => this._colorChanged("secondary_text_color", v))}
            ${colorRow(this._t("editor_progress_card_background"), this._config.card_background, (v) => this._colorChanged("card_background", v))}
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined .header=${this._t("editor_progress_animation")}>
          <ha-icon slot="leading-icon" icon="mdi:wave"></ha-icon>
          <div class="panel-content">
            <ha-form
              .hass=${this.hass}
              .data=${animationData}
              .schema=${this._animationSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></ha-form>
            <div class="hint">${this._t("editor_progress_animation_reduced_motion_hint")}</div>
          </div>
        </ha-expansion-panel>

        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: this._config,
          defaultRadius: DEFAULT_MEDIA_RADIUS,
          state: this._appearance,
          computeLabel: this._computeLabel,
          onValueChanged: this._valueChanged.bind(this),
          onRadiusPresetChanged: this._radiusPresetChanged.bind(this),
          onCornersToggleChanged: this._cornersToggleChanged.bind(this),
          onCornerPresetChanged: this._cornerPresetChanged.bind(this),
          onCornerValueChanged: this._cornerValueChanged.bind(this),
        })}
      </div>
    `;
  }

  static styles = [
    editorStyles,
    css`
      .entry {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px;
        margin-bottom: 12px;
        border: 1px solid var(--divider-color);
        border-radius: 12px;
      }
      .entry > ha-button {
        align-self: flex-end;
      }
      .entry-title {
        font-weight: 500;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-media-card-editor": M3MediaCardEditor;
  }
}
