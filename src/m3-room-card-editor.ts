import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type {
  HomeAssistant,
  LovelaceCardEditor,
  M3RoomCardConfig,
  RoomCategoryConfig,
  VehicleCondition,
  RoomChipActions,
  RoomExtraSensorConfig,
} from "./types";
import {
  DEFAULT_ROOM_RADIUS,
  ROOM_CATEGORIES,
  ROOM_FALLBACK_CATEGORY,
  ROOM_POWER_THRESHOLD,
  ROOM_NESTED_CARD_TYPES,
  ROOM_SCROLL_MS,
  ROOM_SCROLL_MAX_MS,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import {
  colorRow,
  editorStyles,
  fireEvent,
  listRow,
  type SchemaEntry,
} from "./shared/editor-helpers";
import { areaEntityIds, labelFilter, listAreas } from "./shared/ha-registry";
import {
  initAppearanceState,
  radiusPresetPatch,
  cornerPresetPatch,
  renderAppearanceSection,
  type AppearanceState,
} from "./shared/appearance-editor";

@customElement("m3-room-card-editor")
export class M3RoomCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3RoomCardConfig;
  @state() private _appearance: AppearanceState = {
    showCustomRadius: false,
    showCorners: false,
    cornerCustom: {},
  };

  public setConfig(config: M3RoomCardConfig): void {
    this._config = config;
    this._appearance = initAppearanceState(config, DEFAULT_ROOM_RADIUS);
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private _emit(config: M3RoomCardConfig): void {
    this._config = config;
    fireEvent(this, "config-changed", { config });
  }

  // ---- the card's own cards -------------------------------------------------

  /**
   * The nested card's own editor, whichever card it is.
   *
   * Hand-picking a few fields was the first attempt and the wrong shape: it
   * offered four of the button card's settings, silently lacked the rest, and
   * would have fallen behind every time that card grew an option. Asking the
   * card class for its editor is the same contract Home Assistant itself uses,
   * so it cannot fall behind — and it works for any card in the suite, not just
   * the one the entity picker happens to create.
   *
   * Kept per row rather than rebuilt each render, or every keystroke would
   * replace the element under the cursor. The config is pushed back in only
   * when it differs, so typing in one field does not reset the panel it sits
   * in. Built asynchronously because a card loads its editor on demand.
   */
  @state() private _addType: string = "custom:m3-button-card";

  private _cardEditors = new Map<number, { type: string; el: HTMLElement }>();
  private _editorPending = new Set<number>();
  private _visibleModes = new Map<number, "simple" | "template">();

  private _nestedEditor(
    card: Record<string, unknown>,
    index: number,
  ): HTMLElement | undefined {
    const tag = String(card.type ?? "").replace("custom:", "");
    const existing = this._cardEditors.get(index);
    if (existing && existing.type === tag) {
      (existing.el as { hass?: unknown }).hass = this.hass;
      const key = JSON.stringify(card);
      const holder = existing.el as { _lastKey?: string; setConfig?: (c: unknown) => void };
      if (holder._lastKey !== key) {
        holder._lastKey = key;
        holder.setConfig?.(card);
      }
      return existing.el;
    }
    if (existing) this._cardEditors.delete(index);
    if (this._editorPending.has(index)) return undefined;
    this._editorPending.add(index);
    void this._buildEditor(card, index);
    return undefined;
  }

  private async _buildEditor(
    card: Record<string, unknown>,
    index: number,
  ): Promise<void> {
    const tag = String(card.type ?? "").replace("custom:", "");
    const ctor = customElements.get(tag) as
      | { getConfigElement?: () => Promise<HTMLElement> }
      | undefined;
    let el: HTMLElement | undefined;
    try {
      el = await ctor?.getConfigElement?.();
    } catch {
      el = undefined;
    }
    this._editorPending.delete(index);
    if (!el || String(this._cards[index]?.type ?? "").replace("custom:", "") !== tag) {
      this.requestUpdate();
      return;
    }
    el.addEventListener("config-changed", (ev: Event) => {
      // Stopped, or the room card's own editor would take the nested card's
      // config for its own and write that to the dashboard.
      ev.stopPropagation();
      const next = (ev as CustomEvent).detail.config as Record<string, unknown>;
      const cards = [...this._cards];
      const prev = cards[index];
      const merged = { ...next };
      if (prev?.visible !== undefined && merged.visible === undefined) merged.visible = prev.visible;
      if (prev?.hidden !== undefined && merged.hidden === undefined) merged.hidden = prev.hidden;
      cards[index] = merged;
      (el as { _lastKey?: string })._lastKey = JSON.stringify(merged);
      this._setCards(cards);
    });
    this._cardEditors.set(index, { type: tag, el });
    this.requestUpdate();
  }

  private get _cards(): Record<string, unknown>[] {
    return this._config?.cards ?? [];
  }

  private _setCards(cards: Record<string, unknown>[]): void {
    if (!this._config) return;
    const next = { ...this._config };
    if (cards.length) next.cards = cards;
    else delete next.cards;
    this._emit(next);
  }

  private _moveCard(index: number, delta: number): void {
    const cards = [...this._cards];
    const target = index + delta;
    if (target < 0 || target >= cards.length) return;
    cards.splice(target, 0, cards.splice(index, 1)[0]);
    this._cardEditors.clear();
    this._editorPending.clear();
    this._visibleModes.clear();
    this._setCards(cards);
  }

  /**
   * What to call a nested card in the list.
   *
   * Its own name if it has one, otherwise the entity it points at, otherwise
   * the card type — enough to tell the rows apart without pretending to be a
   * preview of the card.
   */
  private _cardLabel(card: Record<string, unknown>, index: number): string {
    const name = typeof card.name === "string" ? card.name : "";
    const entity = typeof card.entity === "string" ? card.entity : "";
    const type = typeof card.type === "string" ? card.type.replace("custom:", "") : "";
    return name || entity || type || `#${index + 1}`;
  }

  // ---- detection ------------------------------------------------------------

  /**
   * The domains actually present in the chosen area, in the card's own order.
   *
   * Reading the same source the card reads is the point: a category list built
   * from a fixed table would offer the user switches for a room that has none,
   * and hide the one domain they added last week.
   */
  private _detected(): { domain: string; count: number }[] {
    const cfg = this._config;
    if (!this.hass || !cfg?.area) return [];
    const counts = new Map<string, number>();
    for (const id of areaEntityIds(this.hass, cfg.area)) {
      const domain = id.split(".", 1)[0];
      counts.set(domain, (counts.get(domain) ?? 0) + 1);
    }
    const known = ROOM_CATEGORIES.map((c) => c.domain);
    // Gathered devices count where they go (#171), and an own category named
    // in extra_domains is listed before it holds any, so it can be filled.
    for (const c of cfg.categories ?? []) {
      for (const id of c.add_entities ?? []) {
        const own = id.split(".", 1)[0];
        if (counts.has(own)) counts.set(own, counts.get(own)! - (areaEntityIds(this.hass, cfg.area).includes(id) ? 1 : 0));
        counts.set(c.domain, (counts.get(c.domain) ?? 0) + 1);
      }
    }
    const extra = cfg.extra_domains ?? [];
    for (const d of extra) if (!known.includes(d) && !counts.has(d)) counts.set(d, 0);
    const offered = [...known, ...extra.filter((d) => !known.includes(d))];
    const ordered = [
      ...(cfg.category_order ?? []).filter((d) => offered.includes(d)),
      ...offered.filter((d) => !(cfg.category_order ?? []).includes(d)),
    ];
    return ordered
      .filter((domain) => counts.has(domain))
      .map((domain) => ({ domain, count: counts.get(domain)! }));
  }

  /**
   * The label the tile will actually carry, so the list shows what the card
   * shows and the Name field visibly overrides *that*.
   */
  private _categoryName(domain: string): string {
    const entities = this._entitiesOf(domain).filter((id) => !this._isExcluded(id));
    if (entities.length === 1) {
      const own = this.hass?.states[entities[0]]?.attributes?.friendly_name as string | undefined;
      if (own) return own;
    }
    const key = `room_cat_${domain}` as TranslationKey;
    const label = localize(key, this._language);
    return label === key ? domain : label;
  }

  private _categoryIcon(domain: string): string {
    return (
      ROOM_CATEGORIES.find((c) => c.domain === domain)?.icon ?? ROOM_FALLBACK_CATEGORY.icon
    );
  }

  /** Every entity of a domain in the area, excluded ones included: a device you
   *  cannot see in the list is a device you cannot switch back on. */
  private _entitiesOf(domain: string): string[] {
    const cfg = this._config;
    if (!this.hass || !cfg?.area) return [];
    // What the label filter leaves out is not offered either: the list is
    // the card's, one switch per device it actually shows.
    const labelled = labelFilter(this.hass, cfg.include_labels, cfg.exclude_labels);
    return areaEntityIds(this.hass, cfg.area).filter((id) => id.startsWith(`${domain}.`) && labelled(id));
  }

  private _entityName(entityId: string): string {
    return (
      (this.hass?.states[entityId]?.attributes?.friendly_name as string | undefined) ?? entityId
    );
  }

  private _isExcluded(entityId: string): boolean {
    return (this._config?.excluded_entities ?? []).includes(entityId);
  }

  private _setExcluded(entityId: string, excluded: boolean): void {
    if (!this._config) return;
    const set = new Set(this._config.excluded_entities ?? []);
    if (excluded) set.add(entityId);
    else set.delete(entityId);
    const next = { ...this._config };
    if (set.size) next.excluded_entities = [...set];
    else delete next.excluded_entities;
    this._emit(next);
  }

  private _override(domain: string): RoomCategoryConfig | undefined {
    return this._config?.categories?.find((c) => c.domain === domain);
  }

  private _patchCategory(domain: string, patch: Partial<RoomCategoryConfig>): void {
    if (!this._config) return;
    const list = [...(this._config.categories ?? [])];
    const index = list.findIndex((c) => c.domain === domain);
    const merged: Record<string, unknown> = { ...(list[index] ?? { domain }), ...patch, domain };
    if (merged.badge === "auto") delete merged.badge;
    for (const [k, v] of Object.entries(merged)) {
      if (v === "" || v === undefined || v === null) delete merged[k];
    }
    // An entry that says nothing but its own domain is not an override.
    const meaningful = Object.keys(merged).length > 1;
    if (index >= 0) {
      if (meaningful) list[index] = merged as unknown as RoomCategoryConfig;
      else list.splice(index, 1);
    } else if (meaningful) {
      list.push(merged as unknown as RoomCategoryConfig);
    }
    const next = { ...this._config };
    if (list.length) next.categories = list;
    else delete next.categories;
    this._emit(next);
  }

  private _categoryValueChanged(domain: string, ev: CustomEvent): void {
    const { tile_name, only_entities, gather_entities, ...rest } = ev.detail.value as Record<string, unknown>;
    if (rest.active_style === "tint") delete rest.active_style;
    if (rest.category_picker_mode === "inherit") rest.category_picker_mode = undefined;
    const only = Array.isArray(only_entities) && only_entities.length ? (only_entities as string[]) : undefined;
    const added = Array.isArray(gather_entities) && gather_entities.length ? (gather_entities as string[]) : undefined;
    this._patchCategory(domain, {
      ...rest,
      name: tile_name as string,
      entities: only,
      add_entities: added,
    } as Partial<RoomCategoryConfig>);
  }

  private _toggleVisible(domain: string, visible: boolean): void {
    if (!this._config) return;
    const hidden = new Set(this._config.hidden_categories ?? []);
    if (visible) hidden.delete(domain);
    else hidden.add(domain);
    const next = { ...this._config };
    if (hidden.size) next.hidden_categories = [...hidden];
    else delete next.hidden_categories;
    this._emit(next);
  }

  private _move(domain: string, delta: number): void {
    if (!this._config) return;
    const order = this._detected().map((d) => d.domain);
    const index = order.indexOf(domain);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= order.length) return;
    order.splice(target, 0, order.splice(index, 1)[0]);
    this._emit({ ...this._config, category_order: order });
  }

  // ---- schemas --------------------------------------------------------------

  private _roomSchema(): SchemaEntry[] {
    const areas = this.hass ? listAreas(this.hass) : [];
    return [
      {
        name: "area",
        required: true,
        selector: {
          select: {
            mode: "dropdown",
            options: areas.map((a) => ({ value: a.areaId, label: a.name })),
          },
        },
      },
      {
        name: "mode",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: this._t("editor_room_mode_auto") },
              { value: "manual", label: this._t("editor_room_mode_manual") },
            ],
          },
        },
      },
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
      {
        name: "area_picture",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "none", label: this._t("editor_room_picture_none") },
              { value: "icon", label: this._t("editor_room_picture_icon") },
              { value: "banner", label: this._t("editor_room_picture_banner") },
            ],
          },
        },
      },
      { name: "tap_action", selector: { ui_action: {} } },
      { name: "icon_tap_action", selector: { ui_action: {} } },
      { name: "detail_path", selector: { text: {} } },
      {
        name: "cards_columns",
        selector: { number: { min: 1, max: 4, step: 1, mode: "slider" } },
      },
    ];
  }

  private _pickerSchema(inherit = false): SchemaEntry {
    return {
      name: "category_picker_mode",
      selector: {
        select: {
          mode: "dropdown",
          options: [
            ...(inherit ? [{ value: "inherit", label: this._t("editor_room_picker_inherit") }] : []),
            { value: "inline", label: this._t("editor_room_picker_inline") },
            { value: "dialog", label: this._t("editor_room_picker_dialog") },
          ],
        },
      },
    };
  }

  private _tapSchema(): SchemaEntry[] {
    return [
      {
        name: "category_tap",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "list", label: this._t("editor_room_tap_list") },
              { value: "toggle", label: this._t("editor_room_tap_toggle") },
            ],
          },
        },
      },
    ];
  }

  private _setExtraSensors(list: RoomExtraSensorConfig[]): void {
    const next = { ...this._config! };
    // An entry with nothing but its entity goes back to the short form.
    if (list.length) next.extra_sensors = list.map((s) => (Object.keys(s).length === 1 ? s.entity : s));
    else delete next.extra_sensors;
    this._emit(next);
  }

  /** `extra_sensors` (#198): pick them, then an icon and a colour for each; `states` stays in YAML. */
  private _renderExtraSensors(cfg: M3RoomCardConfig) {
    const list = (cfg.extra_sensors ?? []).map((s) => (typeof s === "string" ? { entity: s } : s)).filter((s) => !!s?.entity);
    return html`
      <m3-form
        .hass=${this.hass}
        .data=${{ extra_sensors: list.map((s) => s.entity) }}
        .schema=${[{ name: "extra_sensors", selector: { entity: { multiple: true } } }]}
        .computeLabel=${this._computeLabel}
        @value-changed=${(ev: CustomEvent) => {
          ev.stopPropagation();
          const ids = (ev.detail.value as { extra_sensors?: string[] }).extra_sensors ?? [];
          this._setExtraSensors(ids.filter(Boolean).map((id) => list.find((s) => s.entity === id) ?? { entity: id }));
        }}
      ></m3-form>
      ${list.map(
        (s, index) => html`
          <div class="hint">${(this.hass?.states[s.entity]?.attributes.friendly_name as string | undefined) ?? s.entity}</div>
          <m3-form
            .hass=${this.hass}
            .data=${{ icon: s.icon, color: s.color }}
            .schema=${[
              { name: "", type: "grid", schema: [{ name: "icon", selector: { icon: {} } }, { name: "color", selector: { ui_color: {} } }] },
            ]}
            .computeLabel=${(x: SchemaEntry) => (x.name === "color" ? this._t("editor_color") : this._t("editor_icon"))}
            @value-changed=${(ev: CustomEvent) => {
              ev.stopPropagation();
              const { icon, color } = ev.detail.value as { icon?: string; color?: string };
              const { icon: _i, color: _c, ...rest } = s;
              const entry = { ...rest, ...(icon ? { icon } : {}), ...(color ? { color } : {}) } as RoomExtraSensorConfig;
              this._setExtraSensors(list.map((o, i) => (i === index ? entry : o)));
            }}
          ></m3-form>
        `,
      )}
    `;
  }

  /** What tapping and holding each chip does (#237): the room's own three, then `extra_sensors`. */
  private _renderChipActions(cfg: M3RoomCardConfig) {
    const list = (cfg.extra_sensors ?? []).map((s) => (typeof s === "string" ? { entity: s } : s)).filter((s) => !!s?.entity);
    const form = (title: string, now: RoomChipActions | undefined, set: (next: RoomChipActions) => void) => html`
      <div class="hint">${title}</div>
      <m3-form
        .hass=${this.hass}
        .data=${{ tap_action: now?.tap_action, hold_action: now?.hold_action }}
        .schema=${[
          { name: "tap_action", selector: { ui_action: {} } },
          { name: "hold_action", selector: { ui_action: {} } },
        ]}
        .computeLabel=${(x: SchemaEntry) => this._t(x.name === "tap_action" ? "editor_tap_action" : "editor_hold_action")}
        @value-changed=${(ev: CustomEvent) => {
          ev.stopPropagation();
          const { tap_action, hold_action } = ev.detail.value as RoomChipActions;
          set({ ...(tap_action ? { tap_action } : {}), ...(hold_action ? { hold_action } : {}) });
        }}
      ></m3-form>
    `;
    return html`
      ${(["temperature", "humidity", "power"] as const).map((kind) =>
        form(this._t(({ temperature: "editor_temperature_sensor", humidity: "editor_humidity_sensor", power: "editor_power_sensor" } as const)[kind]), cfg.sensor_actions?.[kind], (chosen) => {
          const { [kind]: _was, ...others } = cfg.sensor_actions ?? {};
          const { sensor_actions: _all, ...rest } = cfg;
          const all = Object.keys(chosen).length ? { ...others, [kind]: chosen } : others;
          this._emit((Object.keys(all).length ? { ...rest, sensor_actions: all } : rest) as M3RoomCardConfig);
        }),
      )}
      ${list.map((s, index) =>
        form((this.hass?.states[s.entity]?.attributes.friendly_name as string | undefined) ?? s.entity, s, (chosen) => {
          const { tap_action: _t, hold_action: _h, ...rest } = s as RoomExtraSensorConfig;
          this._setExtraSensors(list.map((o, i) => (i === index ? { ...rest, ...chosen } : o)));
        }),
      )}
    `;
  }

  private _sensorSchema(): SchemaEntry[] {
    return [
      { name: "show_sensors", selector: { boolean: {} } },
      { name: "show_windows", selector: { boolean: {} } },
      { name: "temperature_entity", selector: { entity: { domain: "sensor" } } },
      { name: "heating_tint", selector: { boolean: {} } },
      ...(this._config?.heating_tint
        ? [{ name: "heating_entities", selector: { entity: { multiple: true, domain: ["climate", "binary_sensor", "switch", "valve", "sensor"] } } }]
        : []),
      { name: "humidity_entity", selector: { entity: { domain: "sensor" } } },
      { name: "power_entity", selector: { entity: { domain: "sensor" } } },
      {
        name: "power_threshold",
        selector: { number: { min: 0, max: 1000, mode: "box" } },
      },
    ];
  }

  private _foldSchema(): SchemaEntry[] {
    const schema: SchemaEntry[] = [
      { name: "collapsible", selector: { boolean: {} } },
      { name: "show_active_names", selector: { boolean: {} } },
      {
        name: "cover_active",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "open", label: this._t("editor_room_cover_open") },
              { value: "moving", label: this._t("editor_room_cover_moving") },
            ],
          },
        },
      },
      { name: "shape_by_state", selector: { boolean: {} } },
    ];
    if (this._config?.collapsible) {
      schema.push(
        { name: "default_collapsed", selector: { boolean: {} } },
        {
          name: "folded_sensors",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: (["temperature", "humidity", "power", "windows", "doors"] as const).map((value) => ({
                value,
                label: this._t(`editor_room_folded_${value}` as TranslationKey),
              })),
            },
          },
        },
        { name: "scroll_on_expand", selector: { boolean: {} } },
      );
      if (this._config?.scroll_on_expand) {
        schema.push({
          name: "scroll_duration",
          selector: {
            number: {
              min: 0,
              max: ROOM_SCROLL_MAX_MS,
              step: 20,
              unit_of_measurement: this._t("editor_unit_millisecond"),
              mode: "box",
            },
          },
        });
      }
      schema.push(
        {
          name: "collapse_memory",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "device", label: this._t("editor_room_collapse_memory_device") },
                { value: "session", label: this._t("editor_room_collapse_memory_session") },
              ],
            },
          },
        },
        {
          name: "collapse_state_entity",
          selector: { entity: { domain: "input_boolean" } },
        },
      );
    }
    return schema;
  }

  private _presenceSchema(): SchemaEntry[] {
    return [
      { name: "presence_entity", selector: { entity: { domain: "binary_sensor" } } },
      {
        name: "presence_style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "tint", label: this._t("editor_room_presence_tint") },
              { value: "dot_only", label: this._t("editor_room_presence_dot") },
              { value: "none", label: this._t("editor_room_presence_none") },
            ],
          },
        },
      },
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

  private _valueChanged(ev: CustomEvent): void {
    if (!this._config) return;
    const patch = ev.detail.value as Record<string, unknown>;
    const next: Record<string, unknown> = { ...this._config, ...patch };
    if (next.area_picture === "none") delete next.area_picture;
    if (Array.isArray(next.folded_sensors) && next.folded_sensors.length === 0) delete next.folded_sensors;
    if (next.cover_active === "open") delete next.cover_active;
    if (!next.heating_tint) delete next.heating_tint;
    for (const key of ["include_labels", "exclude_labels", "heating_entities"]) {
      if (Array.isArray(next[key]) && (next[key] as unknown[]).length === 0) delete next[key];
    }
    for (const key of [
      "name",
      "icon",
      "detail_path",
      "temperature_entity",
      "humidity_entity",
      "power_entity",
      "presence_entity",
      "collapse_state_entity",
    ]) {
      if (next[key] === "") delete next[key];
    }
    // `ui_action` clears to undefined rather than "", and an absent key is not
    // the same as one explicitly set to undefined once the config is written
    // back out — the card reads the presence of `tap_action` to decide whether
    // the header still folds.
    if (next.tap_action === undefined) delete next.tap_action;
    if (next.icon_tap_action === undefined) delete next.icon_tap_action;
    this._emit(next as unknown as M3RoomCardConfig);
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
      this._emit(rest as M3RoomCardConfig);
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
      const { corners: _drop, ...rest } = this._config;
      this._emit(rest as M3RoomCardConfig);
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

  /** `mode` changes what the rest of the editor is for; `tap_action` changes
   * what the header does, which is worth saying before someone sets it and
   * wonders where the fold arrow went. */
  private _computeHelper = (schema: SchemaEntry): string | undefined => {
    if (schema.name === "mode") return this._t("editor_room_mode_helper");
    if (schema.name === "tap_action") return this._t("editor_room_tap_action_helper");
    if (schema.name === "icon_tap_action") return this._t("editor_room_icon_tap_action_helper");
    if (schema.name === "include_labels") return this._t("editor_room_include_labels_helper");
    if (schema.name === "visible_template")
      return this._t("editor_room_card_visible_template_helper");
    return undefined;
  };

  private _computeLabel = (schema: SchemaEntry): string => {
    const labelMap: Record<string, TranslationKey> = {
      shape_by_state: "editor_shape_by_state",
      include_labels: "editor_included_labels",
      exclude_labels: "editor_exclude_labels",
      area: "editor_area",
      area_picture: "editor_room_picture",
      name: "editor_name",
      icon: "editor_icon",
      tap_action: "editor_tap_action",
      icon_tap_action: "editor_icon_tap_action",
      only_entities: "editor_room_only_entities",
      extra_sensors: "editor_room_extra_sensors",
      detail_path: "editor_room_detail_path",
      mode: "editor_room_mode",
      cards_columns: "editor_room_cards_columns",
      add_type: "editor_room_add_type",
      add_entities: "editor_room_add_cards",
      visible_mode: "editor_room_card_visible_mode",
      visible_entity: "editor_vehicle_visible_entity",
      visible_value: "editor_vehicle_visible_value",
      visible_template: "editor_room_card_visible_template",
      show_sensors: "editor_show_sensors",
      show_windows: "editor_room_show_windows",
      temperature_entity: "editor_temperature_sensor",
      heating_tint: "editor_room_heating_tint",
      heating_entities: "editor_room_heating_entities",
      humidity_entity: "editor_humidity_sensor",
      power_entity: "editor_power_sensor",
      power_threshold: "editor_room_power_threshold",
      power_entities: "editor_room_power_entities",
      window_entities: "editor_room_windows",
      door_entities: "editor_room_doors",
      category_tap: "editor_room_category_tap",
      category_picker_mode: "editor_room_category_picker_mode",
      badge: "editor_room_badge",
      active_entity: "editor_room_active_entity",
      gather_entities: "editor_room_add_entities",
      active_style: "editor_room_active_style",
      active_icon: "editor_room_active_icon",
      tile_name: "editor_room_tile_name",
      strip_area_name: "editor_room_strip_area",
      presence_entity: "editor_room_presence_entity",
      presence_style: "editor_style",
      collapsible: "editor_collapsible",
      cover_active: "editor_room_cover_active",
      show_active_names: "editor_room_show_active_names",
      default_collapsed: "editor_default_collapsed",
      folded_sensors: "editor_room_folded_sensors",
      scroll_on_expand: "editor_room_scroll_on_expand",
      scroll_duration: "editor_room_scroll_duration",
      collapse_memory: "editor_collapse_memory",
      collapse_state_entity: "editor_collapse_state_entity",
      animation: "editor_progress_animation",
    };
    const key = labelMap[schema.name];
    return key ? this._t(key) : schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const cfg = this._config;
    // Manual mode draws none of the discovered tiles, so everything that
    // configures them is describing something the card will not render — a
    // whole section of switches with no effect, which is worse than an absent
    // one.
    const manual = (cfg?.mode ?? "auto") === "manual";
    const detected = this._detected();
    const hidden = new Set(cfg.hidden_categories ?? []);

    return html`
      <m3-frame>
        <m3-panel .header=${this._t("editor_room_section")} expanded>
          <ha-icon slot="leading-icon" icon="mdi:floor-plan"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                area: cfg.area ?? "",
                mode: cfg.mode ?? "auto",
                name: cfg.name ?? "",
                icon: cfg.icon ?? "",
                area_picture: cfg.area_picture ?? "none",
                tap_action: cfg.tap_action,
                icon_tap_action: cfg.icon_tap_action,
                detail_path: cfg.detail_path ?? "",
                cards_columns: cfg.cards_columns ?? 2,
              }}
              .schema=${this._roomSchema()}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="block">
              <div class="block-title">${this._t("editor_room_cards")}</div>
              ${this._cards.map(
                (card, index) => html`
                  <m3-panel .header=${this._cardLabel(card, index)}>
                    <!-- Arrows in the header so reordering does not mean
                         opening and closing every panel on the way. -->
                    <div slot="icons" class="reorder">
                      <button type="button" class="icon-btn"
                        aria-label=${this._t("editor_move_up")}
                        ?disabled=${index === 0}
                        @click=${(e: Event) => {
                          e.stopPropagation();
                          e.preventDefault();
                          this._moveCard(index, -1);
                        }}
                      >
                        <ha-icon icon="mdi:arrow-up"></ha-icon>
                      </button>
                      <button type="button" class="icon-btn"
                        aria-label=${this._t("editor_move_down")}
                        ?disabled=${index === this._cards.length - 1}
                        @click=${(e: Event) => {
                          e.stopPropagation();
                          e.preventDefault();
                          this._moveCard(index, 1);
                        }}
                      >
                        <ha-icon icon="mdi:arrow-down"></ha-icon>
                      </button>
                    </div>
                    <div class="panel-content">
                      ${this._nestedEditor(card, index) ??
                      html`<div class="hint">
                        ${this._t("editor_room_card_yaml_only")}
                      </div>`}
                      ${(() => {
                        const raw = card.visible as VehicleCondition | VehicleCondition[] | undefined;
                        const single = Array.isArray(raw)
                          ? raw.length === 1
                            ? raw[0]
                            : undefined
                          : raw;
                        const editable =
                          raw === undefined ||
                          (single !== undefined &&
                            single.regex === undefined &&
                            single.attribute === undefined &&
                            single.above === undefined &&
                            single.below === undefined &&
                            !Array.isArray(single.value));
                        const mode: "simple" | "template" =
                          this._visibleModes.get(index) ??
                          (single?.template !== undefined ? "template" : "simple");
                        const modeSelector: SchemaEntry = {
                          name: "visible_mode",
                          selector: {
                            select: {
                              mode: "dropdown",
                              options: [
                                {
                                  value: "simple",
                                  label: this._t("editor_room_card_visible_mode_simple"),
                                },
                                {
                                  value: "template",
                                  label: this._t("editor_room_card_visible_mode_template"),
                                },
                              ],
                            },
                          },
                        };
                        return html`<m3-panel
                          outlined
                          .header=${this._t("editor_nav_visibility")}
                        >
                          <ha-icon slot="leading-icon" icon="mdi:eye-outline"></ha-icon>
                          <div class="panel-content">
                            ${editable
                              ? html`<m3-form
                                  .hass=${this.hass}
                                  .data=${{
                                    visible_mode: mode,
                                    visible_entity: single?.entity ?? "",
                                    visible_value:
                                      single && typeof single.value === "string"
                                        ? single.value
                                        : "",
                                    visible_template: single?.template ?? "",
                                  }}
                                  .schema=${mode === "template"
                                    ? [
                                        modeSelector,
                                        {
                                          name: "visible_template",
                                          selector: { template: {} },
                                        },
                                      ]
                                    : [
                                        modeSelector,
                                        {
                                          name: "visible_entity",
                                          selector: { entity: {} },
                                        },
                                        {
                                          name: "visible_value",
                                          selector: { text: {} },
                                        },
                                      ]}
                                  .computeLabel=${this._computeLabel}
                                  .computeHelper=${this._computeHelper}
                                  @value-changed=${(ev: CustomEvent) => {
                                    const {
                                      visible_mode,
                                      visible_entity,
                                      visible_value,
                                      visible_template,
                                    } = ev.detail.value as {
                                      visible_mode?: "simple" | "template";
                                      visible_entity?: string;
                                      visible_value?: string;
                                      visible_template?: string;
                                    };
                                    const nextMode = visible_mode ?? mode;
                                    if (nextMode !== mode) {
                                      this._visibleModes.set(index, nextMode);
                                      const nextCard = { ...card };
                                      delete nextCard.visible;
                                      const cards = [...this._cards];
                                      cards[index] = nextCard;
                                      this._setCards(cards);
                                      return;
                                    }
                                    const nextCard = { ...card };
                                    if (nextMode === "template") {
                                      const tpl = visible_template?.trim() || undefined;
                                      if (tpl) nextCard.visible = { template: tpl };
                                      else delete nextCard.visible;
                                    } else {
                                      const ent = visible_entity?.trim() || undefined;
                                      const val = visible_value?.trim() || undefined;
                                      if (ent || (val && typeof card.entity === "string")) {
                                        const nextCond: Record<string, unknown> = {};
                                        if (ent) nextCond.entity = ent;
                                        if (val) nextCond.value = val;
                                        nextCard.visible = nextCond;
                                      } else {
                                        delete nextCard.visible;
                                      }
                                    }
                                    const cards = [...this._cards];
                                    cards[index] = nextCard;
                                    this._setCards(cards);
                                  }}
                                ></m3-form>`
                              : html`<div class="hint">
                                  ${this._t("editor_room_card_yaml_only")}
                                </div>`}
                          </div>
                        </m3-panel>`;
                      })()}
                      <button type="button" class="del-btn" @click=${() => {
                          this._cardEditors.clear();
                          this._editorPending.clear();
                          this._visibleModes.clear();
                          this._setCards(this._cards.filter((_, i) => i !== index));
                        }}
                        ><ha-icon icon="mdi:trash-can-outline"></ha-icon>${this._t("editor_room_remove_card")}</button>
                    </div>
                  </m3-panel>
                `,
              )}
              <m3-form
                .hass=${this.hass}
                .data=${{ add_type: this._addType, add_entities: [] }}
                .schema=${[
                  {
                    name: "add_type",
                    selector: {
                      select: {
                        mode: "dropdown",
                        // Paired with its label rather than deriving one from
                        // the type: the derivation turned "climate-card-mini"
                        // into a key that did not exist, and the cast it needed
                        // stopped the compiler from saying so.
                        options: ROOM_NESTED_CARD_TYPES.map(({ type, label }) => ({
                          value: type,
                          label: this._t(label),
                        })),
                      },
                    },
                  },
                  {
                    name: "add_entities",
                    selector: { entity: { multiple: true } },
                  },
                ]}
                .computeLabel=${this._computeLabel}
                @value-changed=${(ev: CustomEvent) => {
                  const value = ev.detail.value as {
                    add_type?: string;
                    add_entities?: string[];
                  };
                  if (value.add_type && value.add_type !== this._addType) {
                    this._addType = value.add_type;
                    return;
                  }
                  const picked = value.add_entities;
                  if (!picked?.length) return;
                  // One card of the chosen kind per entity. Anything the suite
                  // does not build from an entity alone is still written by
                  // hand, and gets its own editor once it is there.
                  this._setCards([
                    ...this._cards,
                    ...picked.map((entity) =>
                      this._addType === "custom:m3-status-card"
                        ? { type: this._addType, items: [{ entity }] }
                        : { type: this._addType, entity },
                    ),
                  ]);
                }}
              ></m3-form>
              <div class="hint">${this._t("editor_room_cards_hint")}</div>
            </div>
          </div>
        </m3-panel>

        ${manual
          ? nothing
          : html`<m3-panel .header=${this._t("editor_room_categories")}>
          <ha-icon slot="leading-icon" icon="mdi:view-grid-outline"></ha-icon>
          <div class="panel-content">
            <div class="hint">${this._t("editor_room_categories_hint")}</div>
            <m3-form
              .hass=${this.hass}
              .data=${{ include_labels: cfg.include_labels ?? [], exclude_labels: cfg.exclude_labels ?? [] }}
              .schema=${[
                { name: "include_labels", selector: { label: { multiple: true } } },
                { name: "exclude_labels", selector: { label: { multiple: true } } },
              ]}
              .computeLabel=${this._computeLabel}
              .computeHelper=${this._computeHelper}
              @value-changed=${this._valueChanged}
            ></m3-form>
            ${detected.map(
              ({ domain, count }, index) => html`
                <div class="cat">
                  <div class="cat-head">
                    <ha-icon icon=${this._override(domain)?.icon ?? this._categoryIcon(domain)}></ha-icon>
                    <span class="cat-name"
                      >${this._override(domain)?.name ?? this._categoryName(domain)}</span
                    >
                    <span class="cat-count">${count}</span>
                    <button type="button" class="icon-btn"
                      ?disabled=${index === 0}
                      aria-label=${this._t("editor_move_up")}
                      @click=${() => this._move(domain, -1)}
                    >
                      <ha-icon icon="mdi:arrow-up"></ha-icon>
                    </button>
                    <button type="button" class="icon-btn"
                      ?disabled=${index === detected.length - 1}
                      aria-label=${this._t("editor_move_down")}
                      @click=${() => this._move(domain, 1)}
                    >
                      <ha-icon icon="mdi:arrow-down"></ha-icon>
                    </button>
                    <m3-switch
                      .label=${this._override(domain)?.name ?? this._categoryName(domain)}
                      .checked=${!hidden.has(domain) && !this._override(domain)?.hidden}
                      @change=${(e: Event) =>
                        this._toggleVisible(domain, (e.target as HTMLInputElement).checked)}
                    ></m3-switch>
                  </div>
                  <m3-form
                    .hass=${this.hass}
                    .data=${{
                      tile_name: this._override(domain)?.name ?? "",
                      icon: this._override(domain)?.icon ?? "",
                      badge: this._override(domain)?.badge ?? "auto",
                      tap_action: this._override(domain)?.tap_action,
                      category_picker_mode: this._override(domain)?.category_picker_mode ?? "inherit",
                      only_entities: this._override(domain)?.entities ?? [],
                      gather_entities: this._override(domain)?.add_entities ?? [],
                      active_entity: this._override(domain)?.active_entity ?? "",
                      active_style: this._override(domain)?.active_style ?? "tint",
                      active_icon: this._override(domain)?.active_icon ?? "",
                    }}
                    .schema=${[
                      { name: "tile_name", selector: { text: {} } },
                      { name: "icon", selector: { icon: {} } },
                      {
                        name: "badge",
                        selector: {
                          select: {
                            mode: "dropdown",
                            options: [
                              { value: "auto", label: this._t("editor_automatic") },
                              { value: "count", label: this._t("editor_room_badge_count") },
                              { value: "state", label: this._t("editor_room_badge_state") },
                              { value: "none", label: this._t("editor_room_badge_none") },
                            ],
                          },
                        },
                      },
                      { name: "tap_action", selector: { ui_action: {} } },
                      this._pickerSchema(true),
                      {
                        name: "only_entities",
                        selector: { entity: { multiple: true, include_entities: this._entitiesOf(domain) } },
                      },
                      { name: "gather_entities", selector: { entity: { multiple: true } } },
                      { name: "active_entity", selector: { entity: {} } },
                      {
                        name: "active_style",
                        selector: {
                          select: {
                            mode: "dropdown",
                            options: (["tint", "badge", "dot", "none"] as const).map((v) => ({
                              value: v,
                              label: this._t(`editor_room_active_style_${v}` as TranslationKey),
                            })),
                          },
                        },
                      },
                      { name: "active_icon", selector: { icon: {} } },
                    ]}
                    .computeLabel=${this._computeLabel}
                    .computeHelper=${(s: { name: string }) =>
                      s.name === "only_entities"
                        ? this._t("editor_room_only_entities_helper")
                        : s.name === "gather_entities"
                          ? this._t("editor_room_add_entities_helper")
                        : s.name === "active_entity"
                          ? this._t("editor_room_active_entity_helper")
                          : undefined}
                    @value-changed=${(ev: CustomEvent) => this._categoryValueChanged(domain, ev)}
                  ></m3-form>
                  ${colorRow(this._t("editor_color"), this._override(domain)?.color, (v) =>
                    this._patchCategory(domain, { color: v }), { key: "color" },
                  )}
                  ${colorRow(this._t("editor_room_active_color"), this._override(domain)?.active_color, (v) =>
                    this._patchCategory(domain, { active_color: v }), { key: "active_color" },
                  )}
                  <div class="hint">${this._t("editor_devices")}</div>
                  ${this._entitiesOf(domain).map(
                    (id) => html`
                      <div class="ent">
                        <span class="ent-name" title=${id}>${this._entityName(id)}</span>
                        <m3-switch
                          .label=${this._entityName(id)}
                          .checked=${!this._isExcluded(id)}
                          @change=${(e: Event) =>
                            this._setExcluded(id, !(e.target as HTMLInputElement).checked)}
                        ></m3-switch>
                      </div>
                    `,
                  )}
                </div>
              `,
            )}
            <m3-form
              .hass=${this.hass}
              .data=${{
                category_tap: cfg.category_tap ?? "list",
                category_picker_mode: cfg.category_picker_mode ?? "inline",
                strip_area_name: cfg.strip_area_name ?? false,
              }}
              .schema=${[
                ...this._tapSchema(),
                this._pickerSchema(),
                { name: "strip_area_name", selector: { boolean: {} } },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_room_strip_area_hint")}</div>
            <div class="hint">${this._t("editor_room_entities_hint")}</div>
            ${listRow(this._t("editor_room_extra_domains"), cfg.extra_domains ?? [], (values) => {
              const next = { ...cfg };
              if (values.length) next.extra_domains = values;
              else delete next.extra_domains;
              this._emit(next);
            }, "extra_domains")}
          </div>
        </m3-panel>`}

        <m3-panel .header=${this._t("editor_sensors")}>
          <ha-icon slot="leading-icon" icon="mdi:thermometer"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                show_sensors: cfg.show_sensors ?? true,
                show_windows: cfg.show_windows ?? true,
                temperature_entity: cfg.temperature_entity ?? "",
                heating_tint: cfg.heating_tint ?? false,
                heating_entities: cfg.heating_entities ?? [],
                humidity_entity: cfg.humidity_entity ?? "",
                power_entity: cfg.power_entity ?? "",
                power_threshold: cfg.power_threshold ?? ROOM_POWER_THRESHOLD,
              }}
              .schema=${this._sensorSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <m3-form
              .hass=${this.hass}
              .data=${{ power_entities: cfg.power_entities ?? [] }}
              .schema=${[
                {
                  name: "power_entities",
                  // A picker rather than a comma-separated text field: these are
                  // entity ids nobody types from memory, and the filter keeps
                  // the list to things measured in watts.
                  selector: {
                    entity: {
                      multiple: true,
                      filter: { domain: "sensor", device_class: "power" },
                    },
                  },
                },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${(ev: CustomEvent) => {
                const picked = (ev.detail.value as { power_entities?: string[] })
                  .power_entities;
                const next = { ...cfg };
                if (picked?.length) next.power_entities = picked;
                else delete next.power_entities;
                this._emit(next);
              }}
            ></m3-form>
            <div class="hint">${this._t("editor_room_power_entities_hint")}</div>
            ${this._renderExtraSensors(cfg)}
            <m3-form
              .hass=${this.hass}
              .data=${{ window_entities: cfg.window_entities ?? [] }}
              .schema=${[
                {
                  name: "window_entities",
                  // The same picker the power list uses. A sensor that is not
                  // in the room's area cannot be discovered, and typing its id
                  // from memory is not a reasonable ask.
                  selector: {
                    entity: {
                      multiple: true,
                      filter: [
                        { domain: "binary_sensor", device_class: "window" },
                        { domain: "binary_sensor", device_class: "door" },
                        { domain: "binary_sensor", device_class: "opening" },
                      ],
                    },
                  },
                },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${(ev: CustomEvent) => {
                const picked = (ev.detail.value as { window_entities?: string[] })
                  .window_entities;
                const next = { ...cfg };
                if (picked?.length) next.window_entities = picked;
                else delete next.window_entities;
                this._emit(next);
              }}
            ></m3-form>
            <m3-form
              .hass=${this.hass}
              .data=${{ door_entities: cfg.door_entities ?? [] }}
              .schema=${[
                {
                  name: "door_entities",
                  selector: {
                    entity: {
                      multiple: true,
                      filter: [
                        { domain: "binary_sensor", device_class: "window" },
                        { domain: "binary_sensor", device_class: "door" },
                        { domain: "binary_sensor", device_class: "opening" },
                      ],
                    },
                  },
                },
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${(ev: CustomEvent) => {
                const picked = (ev.detail.value as { door_entities?: string[] })
                  .door_entities;
                const next = { ...cfg };
                if (picked?.length) next.door_entities = picked;
                else delete next.door_entities;
                this._emit(next);
              }}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_room_chip_actions")}>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap"></ha-icon>
          <div class="panel-content">${this._renderChipActions(cfg)}</div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_fold")}>
          <ha-icon slot="leading-icon" icon="mdi:arrow-collapse-vertical"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                collapsible: cfg.collapsible ?? false,
                show_active_names: cfg.show_active_names ?? false,
                cover_active: cfg.cover_active ?? "open",
                shape_by_state: cfg.shape_by_state ?? false,
                default_collapsed: cfg.default_collapsed ?? false,
                // `true` is shorthand for the default three; the picker shows them ticked.
                folded_sensors:
                  cfg.folded_sensors === true
                    ? ["temperature", "windows", "doors"]
                    : Array.isArray(cfg.folded_sensors)
                      ? cfg.folded_sensors
                      : [],
                scroll_on_expand: cfg.scroll_on_expand ?? false,
                scroll_duration: cfg.scroll_duration ?? ROOM_SCROLL_MS,
                collapse_memory: cfg.collapse_memory ?? "device",
                collapse_state_entity: cfg.collapse_state_entity ?? "",
              }}
              .schema=${this._foldSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
            <div class="hint">${this._t("editor_room_collapsible_hint")}</div>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_room_presence")}>
          <ha-icon slot="leading-icon" icon="mdi:motion-sensor"></ha-icon>
          <div class="panel-content">
            <m3-form
              .hass=${this.hass}
              .data=${{
                presence_entity: cfg.presence_entity ?? "",
                presence_style: cfg.presence_style ?? "tint",
              }}
              .schema=${this._presenceSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        <m3-panel .header=${this._t("editor_colors")}>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-content">
            ${colorRow(this._t("editor_accent_color"), cfg.accent_color, (v) =>
              this._colorChanged("accent_color", v), { key: "accent_color" },
            )}
            ${colorRow(this._t("editor_progress_text_color"), cfg.text_color, (v) =>
              this._colorChanged("text_color", v), { key: "text_color" },
            )}
            ${colorRow(
              this._t("editor_progress_secondary_text_color"),
              cfg.secondary_text_color,
              (v) => this._colorChanged("secondary_text_color", v), { key: "secondary_text_color" },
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
              .schema=${this._animationSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._valueChanged}
            ></m3-form>
          </div>
        </m3-panel>

        ${renderAppearanceSection({
          hass: this.hass,
          language: this._language,
          config: cfg,
          defaultRadius: DEFAULT_ROOM_RADIUS,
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

  static styles = [
    editorStyles,
    css`

      .cat-count {
        flex-shrink: 0;
        font-size: 12px;
        opacity: 0.6;
        font-variant-numeric: tabular-nums;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-room-card-editor": M3RoomCardEditor;
  }
}
