import { easeFoldHeight, fadeInNewBlocks } from "./shared/fold-arrow";
import { spring } from "./shared/motion";
import { LitElement, html, css, nothing, unsafeCSS } from "lit";
import type { PropertyValues, TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HaActionConfig,
  HomeAssistant,
  LovelaceCard,
  LovelaceCardEditor,
  LovelaceGridOptions,
  M3HeadingCardConfig,
  M3HeadingChipConfig,
  StatusRule,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_HEADING_COLOR,
  DEFAULT_HEADING_ICON,
  HEADING_ACTION_FEEDBACK_MS,
  HEADING_ACTION_HEIGHT,
  HEADING_ACTION_RADIUS,
  HEADING_ACTION_RADIUS_ACTIVE,
  HEADING_ACTION_TINT,
  HEADING_ARROW,
  HEADING_ARROW_RADIUS,
  HEADING_ARROW_RADIUS_COLLAPSED,
  HEADING_ARROW_TINT,
  HEADING_BADGE_HEIGHT,
  HEADING_BADGE_RADIUS,
  HEADING_BADGE_TINT,
  HEADING_COLLAPSE_MS,
  HEADING_ICON,
  HEADING_ICON_GLYPH,
  HEADING_ICON_RADIUS,
  HEADING_ICON_TINT,
  HEADING_NARROW_PX,
  HEADING_RULE_HEIGHT,
  HEADING_RULE_STUB,
  HEADING_RULE_TINT,
  HEADING_TITLE_SIZE,
  HEADING_TITLE_SIZE_MAX,
  HEADING_TITLE_SIZE_MIN,
} from "./const";
import { localize, type TranslationKey } from "./localize";
import { STANDARD_EASING, isReducedMotion, shouldAnimate } from "./shared/animation";
import { activateOnKey } from "./shared/a11y";
import { handleAction, isActionable } from "./shared/actions";
import {
  buildCssVars,
  foregroundOn,
  resolveThemeColor,
  tintOn,
} from "./shared/color-config";
import { homePath, readCollapsed, writeCollapsed, type CollapseTarget } from "./shared/collapse-state";
import { ScrollReveal } from "./shared/scroll-reveal";
import { formatNumber } from "./shared/formatting";
import { findStateRule, numericState } from "./shared/state-rules";
import { isMissingState } from "./shared/entity-actions";
import { hassChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { iconWell } from "./shared/icon-well";
import { ConnectedCards, gridItem, inEditMode } from "./shared/connected-cards";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";

const EASING = unsafeCSS(STANDARD_EASING);

console.info(
  `%c M3-HEADING-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #85b7eb; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #85b7eb; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

const STORAGE_PREFIX = "m3-heading-collapsed";

@customElement("m3-heading-card")
export class M3HeadingCard extends TemplatedCard(LitElement) implements LovelaceCard {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3HeadingCardConfig;
  @state() private _collapsed = false;
  @state() private _narrow = false;
  /** The button just tapped: its place in `actions`, or "action". */
  @state() private _pressed?: number | "action";
  /**
   * Set when the collapsible variant cannot find the cards it would hide.
   * The card then renders as `simple` rather than showing an arrow that does
   * nothing — a control that visibly fails is worse than one that is absent.
   */
  @state() private _collapseUnavailable = false;

  private _resizeObserver?: ResizeObserver;
  private _pressTimer?: number;
  /** Exactly the elements this card hid, so expanding restores those and no others. */
  private _hidden: HTMLElement[] = [];

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-heading-card-editor"));
    return document.createElement(
      "m3-heading-card-editor",
    ) as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3HeadingCardConfig {
    return {
      type: "custom:m3-heading-card",
      style: "simple",
      // The stub is what a fresh card shows before anything is typed, so it
      // follows the page language rather than a fixed one: "Überschrift" on a
      // Chinese dashboard was the giveaway that this was hardcoded.
      title: localize("heading_default_title", globalThis.document?.documentElement?.lang),
    };
  }

  public setConfig(config: M3HeadingCardConfig): void {
    this._config = { style: "simple", animation: "auto", ...config };
    this._collapsed = this._readCollapsed();
  }

  public getCardSize(): number {
    return 1;
  }

  public getGridOptions(): LovelaceGridOptions {
    // A heading spans the view: a section grid that put one beside a card would
    // read as a label for that card rather than for what follows it.
    return { columns: "full", rows: "auto" };
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return hassChangeMatters(changed, this.hass, [
      this._config?.badge,
      this._config?.collapse_state_entity,
      ...(this._config?.count_entities ?? []),
      ...(this._config?.actions ?? []).flatMap((a) => [a?.entity, ...(a?.count_entities ?? [])]),
    ]);
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._resizeObserver?.observe(this);
    // The DOM around the card is only settled once the view has laid itself
    // out, so the first collapse is applied a frame later rather than here.
    requestAnimationFrame(() => {
      this._applyCollapse();
      this._connect();
    });
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resizeObserver?.disconnect();
    window.clearTimeout(this._pressTimer);
    // Leaving hidden siblings behind would make cards vanish for good when a
    // collapsed heading is deleted from the dashboard.
    this._restoreHidden();
    this._connected.stop();
  }

  protected firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this._resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      const narrow = width > 0 && width < HEADING_NARROW_PX;
      if (narrow !== this._narrow) this._narrow = narrow;
    });
    this._resizeObserver.observe(this);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    // An entity-backed collapse state can change from anywhere — another
    // dashboard, an automation — so it is re-read on every tick rather than
    // only on a tap.
    const wanted = this._readCollapsed();
    if (wanted !== this._collapsed) this._collapsed = wanted;
    // A tap's own fold runs its animation and applies the state itself.
    if (!this._folding) this._applyCollapse();
    this._connect();
  }

  private readonly _connected = new ConnectedCards();

  /** `connect_cards`: the cards below as one list (shared/connected-cards.ts). */
  private _connect(): void {
    const start = this._config?.connect_cards === true && this.isConnected && !this._editing ? this._gridItem() : undefined;
    const box = start?.parentElement;
    if (!start || !box) this._connected.stop();
    else this._connected.start(box, () => this._below(start));
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }

  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  private get _style(): "simple" | "status" | "divider" | "collapsible" | "card" {
    const style = this._config?.style ?? "simple";
    if (style === "collapsible" && this._collapseUnavailable) return "simple";
    return style;
  }

  private get _color(): string {
    return resolveThemeColor(this._config?.color ?? DEFAULT_HEADING_COLOR);
  }

  // ---- collapse state ------------------------------------------------------

  private get _storageKey(): string {
    // Cards carry no id, so the key is built from what identifies this heading
    // to a reader: the view it is on and its own title.
    return `${STORAGE_PREFIX}:${homePath(this)}:${this._config?.title ?? ""}`;
  }

  private get _collapseTarget(): CollapseTarget {
    return {
      entity: this._config?.collapse_state_entity,
      storageKey: this._storageKey,
      defaultCollapsed: this._config?.default_collapsed,
      memory: this._config?.collapse_memory,
    };
  }

  private _readCollapsed(): boolean {
    if (!this._config) return false;
    return readCollapsed(this.hass, this._collapseTarget);
  }

  private _writeCollapsed(value: boolean): void {
    if (!this._config) return;
    writeCollapsed(this.hass, this._collapseTarget, value);
  }

  // ---- collapsing the siblings ---------------------------------------------

  /**
   * The element the view lays out, which is the level siblings live at.
   *
   * Chosen over the three alternatives: rewriting the Lovelace config on every
   * tap is destructive and writes to storage for a UI state; a `conditional`
   * wrapper round every card needs per-card configuration, which is exactly
   * the work this card exists to avoid; and a container card that takes its
   * children as config would be a stack, not a heading, and could not sit
   * between cards in a section grid.
   *
   * Hiding siblings is the only approach that leaves the dashboard's own
   * configuration untouched. Its cost is a dependency on Home Assistant's DOM,
   * which is why every step below is a check rather than an assumption, and why
   * failing to recognise the shape falls back to `simple` instead of throwing.
   *
   * Both layouts the suite is used in are covered:
   *   sections: div.container > div.card > hui-card > m3-heading-card
   *   masonry:  div.column    > hui-card > m3-heading-card
   */
  private _gridItem(): HTMLElement | undefined {
    return gridItem(this);
  }

  /** True while the dashboard is being edited, where hiding cards would put them out of reach. */
  private get _editing(): boolean {
    return inEditMode(this);
  }

  private _restoreHidden(): void {
    for (const el of this._hidden) el.style.removeProperty("display");
    this._hidden = [];
  }

  private _applyCollapse(): void {
    if (this._config?.style !== "collapsible") {
      this._restoreHidden();
      return;
    }

    const start = this._gridItem();
    if (!start) {
      this._restoreHidden();
      if (!this._collapseUnavailable) this._collapseUnavailable = true;
      return;
    }
    if (this._collapseUnavailable) this._collapseUnavailable = false;

    this._restoreHidden();
    if (!this._collapsed || this._editing) return;

    for (const html of this._below(start)) {
      html.style.display = "none";
      this._hidden.push(html);
    }
  }

  /** The cards this heading owns: its siblings up to the next heading. */
  private _below(start: HTMLElement): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (let el = start.nextElementSibling; el; el = el.nextElementSibling) {
      // The run ends at the next heading, which is what makes several headings
      // on one view each own the cards below them.
      if (el.querySelector("m3-heading-card")) break;
      out.push(el as HTMLElement);
    }
    return out;
  }

  /** What stands below this heading's cards: the next heading and all after it. */
  private _followers(start: HTMLElement): HTMLElement[] {
    const own = new Set(this._below(start));
    const out: HTMLElement[] = [];
    for (let el = start.nextElementSibling; el; el = el.nextElementSibling) {
      if (!own.has(el as HTMLElement)) out.push(el as HTMLElement);
    }
    return out;
  }

  /** They move with the fold; only the section's own height eased, and they jumped. */
  private _slideFollowers(moved: ReadonlyArray<readonly [HTMLElement, number]>): void {
    for (const [el, top] of moved) {
      const by = top - el.offsetTop;
      if (Math.abs(by) < 2) continue;
      // A transform would tie the fixed nav bar to its slot for that time.
      if (el.querySelector("m3-nav-card")) continue;
      el.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], spring(by > 0 ? "slow-effects" : "default-spatial", this));
    }
  }

  /** Set while a tap's fold animates, so `updated` leaves the cards to it. */
  private _folding = false;
  private _foldRun = 0;

  private _toggleCollapsed = (e: Event): void => {
    e.stopPropagation();
    const next = !this._collapsed;
    const start = this._gridItem();
    const box = start?.parentElement;
    const animate =
      !!start &&
      !!box &&
      !this._editing &&
      this._config?.style === "collapsible" &&
      shouldAnimate(this._config?.animation) &&
      !isReducedMotion();
    this._collapsed = next;
    this._writeCollapsed(next);
    if (!animate) {
      const before = box?.offsetHeight ?? 0;
      this._applyCollapse();
      if (!next && box) this._reveal(box, box.offsetHeight - before, false);
      return;
    }
    void this._animateFold(next, start!, box!);
  };

  private _scroll?: ScrollReveal;

  /**
   * `scroll_on_expand`: the section that just opened is brought into view,
   * aimed at its final height while it is still growing into it.
   */
  private _reveal(box: HTMLElement, growth: number, animate: boolean): void {
    if (this._config?.scroll_on_expand !== true || this._editing) return;
    if (!this._scroll) this._scroll = new ScrollReveal(box);
    this._scroll.reveal(growth, { duration: this._config.scroll_duration, animate });
  }

  /**
   * A tap's fold, moving: closing, the cards fade out and the section then
   * eases up to the heading; opening, the section eases down and the cards
   * come in one after another — the same springs as a card's own fold.
   * A second tap mid-way takes over from wherever the first one was.
   */
  private _fades: Animation[] = [];

  private async _animateFold(collapsing: boolean, start: HTMLElement, box: HTMLElement): Promise<void> {
    const run = ++this._foldRun;
    this._folding = true;
    try {
      if (collapsing) {
        const leaving = this._below(start).filter((el) => el.style.display !== "none");
        const fx = spring("fast-effects", this);
        const fades = leaving.map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { ...fx, fill: "forwards" }));
        this._fades = fades;
        await Promise.all(fades.map((a) => a.finished.catch(() => undefined)));
        if (run !== this._foldRun) return;
        const before = box.offsetHeight;
        for (const a of fades) a.cancel();
        this._fades = [];
        const moved = this._followers(start).map((el) => [el, el.offsetTop] as const);
        this._applyCollapse();
        this._slideFollowers(moved);
        easeFoldHeight(box, before, true);
      } else {
        // Opened again before the cards had gone: their fade holds its end
        // state, so it is taken back — left alone, they stayed invisible.
        for (const a of this._fades) {
          a.reverse();
          a.finished.then(() => a.cancel()).catch(() => undefined);
        }
        this._fades = [];
        const stayed = new Set<Element>(Array.from(box.children).filter((el) => !this._hidden.includes(el as HTMLElement)));
        for (const el of this._hidden) el.getAnimations().forEach((a) => a.cancel());
        const before = box.offsetHeight;
        const moved = this._followers(start).map((el) => [el, el.offsetTop] as const);
        this._applyCollapse();
        this._slideFollowers(moved);
        const after = box.offsetHeight;
        easeFoldHeight(box, before, true);
        fadeInNewBlocks(box, stayed, true);
        this._reveal(box, after - before, true);
      }
    } finally {
      if (run === this._foldRun) this._folding = false;
    }
  }

  // ---- status variant ------------------------------------------------------

  private _badgeText(): string | undefined {
    return this._badge()?.text;
  }

  /** The badge's text, and the first of `states` its value matches. */
  private _badge(): { text: string; rule?: StatusRule } | undefined {
    const cfg = this._config;
    if (!cfg) return undefined;
    const ruled = (text: string, raw: string) => {
      const rule = findStateRule(cfg.states, raw, numericState(raw));
      return { text: rule?.label || text, rule };
    };

    if (cfg.count_entities?.length) {
      const on = this._countOn(cfg.count_entities);
      return ruled(this._t("heading_badge_active").replace("{n}", String(on)), String(on));
    }

    if (!cfg.badge) return undefined;
    const stateObj = this.hass?.states[cfg.badge];
    if (!stateObj) return ruled(cfg.badge, cfg.badge);
    const raw = stateObj.state;
    const unit = stateObj.attributes?.unit_of_measurement as string | undefined;
    const value = numericState(raw);
    if (cfg.decimals !== undefined && value !== undefined) {
      const text = formatNumber(this._language, value, {
        minimumFractionDigits: cfg.decimals,
        maximumFractionDigits: cfg.decimals,
      });
      return ruled(unit ? `${text} ${unit}` : text, raw);
    }
    // Home Assistant's own text: the profile's number format, the entity's
    // precision, and "On" in the reader's language.
    return ruled(this.hass?.formatEntityState?.(stateObj) ?? (unit ? `${raw} ${unit}` : raw), raw);
  }

  /**
   * How many are on. An unreachable entity is not counted either way: reporting
   * it as off would be a claim the card cannot support.
   */
  private _countOn(ids: string[]): number {
    return ids.filter((id) => this.hass?.states[id]?.state === "on").length;
  }

  /** What a button of `actions` says; undefined while it is hidden at 0. */
  private _chipValue(chip: M3HeadingChipConfig): string | undefined {
    if (chip.count_entities?.length) {
      const on = this._countOn(chip.count_entities);
      return on || chip.show_zero ? String(on) : undefined;
    }
    if (!chip.entity) return "";
    const stateObj = this.hass?.states[chip.entity];
    if (!stateObj || isMissingState(stateObj.state)) return "–";
    if (numericState(stateObj.state) === 0 && !chip.show_zero) return undefined;
    return this.hass?.formatEntityState?.(stateObj) ?? stateObj.state;
  }

  private _runAction(e: Event, button: number | "action", action: HaActionConfig | undefined, entity?: string): void {
    e.stopPropagation();
    if (!isActionable(action)) return;
    handleAction(this, this.hass, action, entity);
    // The button carries no state of its own, so the only confirmation that a
    // tap landed is this: a brief squash and colour lift.
    if (!shouldAnimate(this._config?.animation)) return;
    this._pressed = button;
    window.clearTimeout(this._pressTimer);
    this._pressTimer = window.setTimeout(() => {
      this._pressed = undefined;
    }, HEADING_ACTION_FEEDBACK_MS);
  }

  private _onHeadingTap = (e: Event): void => {
    if (this._style === "collapsible") {
      this._toggleCollapsed(e);
      return;
    }
    const action = this._config?.tap_action;
    if (!isActionable(action) || !action) return;
    handleAction(this, this.hass, action);
  };

  // ---- rendering -----------------------------------------------------------

  private _renderIcon(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || cfg.show_icon === false) return nothing;
    const color = this._color;
    const background = tintOn(this, color, undefined, HEADING_ICON_TINT);
    return html`
      <div
        class="icon"
        m3-icon
        style=${`background: ${iconWell(background)}; color: ${foregroundOn(color, background, 3, this)};`}
      >
        <ha-icon icon=${cfg.icon ?? DEFAULT_HEADING_ICON}></ha-icon>
      </div>
    `;
  }

  /**
   * One size for every piece of heading text. The divider's label used to be a
   * fixed 10px while the titles sat at 15, which read as a different kind of
   * element rather than as the same heading in another variant — reported as
   * "it looks noticeably smaller". Deriving both from here means `title_size`
   * moves them together and they cannot drift apart again.
   */
  private get _titleSize(): number {
    return Math.max(
      HEADING_TITLE_SIZE_MIN,
      Math.min(HEADING_TITLE_SIZE_MAX, this._config?.title_size ?? HEADING_TITLE_SIZE),
    );
  }

  private _renderTitle(): TemplateResult {
    const cfg = this._config!;
    const text = cfg.title ?? this._t("heading_default_title");
    return html`
      <span class="title" style=${`font-size: calc(${this._titleSize}px * var(--m3-font-scale, 1));`} title=${text}>${text}</span>
    `;
  }

  private _renderBadge(): TemplateResult | typeof nothing {
    const badge = this._badge();
    if (!badge?.text) return nothing;
    const { text, rule } = badge;
    const color = rule?.color ? resolveThemeColor(rule.color) : this._color;
    const background = tintOn(this, color, undefined, HEADING_BADGE_TINT);
    return html`
      <span
        class="badge"
        style=${`background: ${background}; color: ${foregroundOn(color, background, 4.5, this)};`}
        >${rule?.icon ? html`<ha-icon icon=${rule.icon}></ha-icon>` : nothing}${text}</span
      >
    `;
  }

  private _renderAction(): TemplateResult | typeof nothing {
    const action = this._config?.action;
    if (!action || (!action.name && !action.icon)) return nothing;
    const color = this._color;
    const background = tintOn(this, color, undefined, HEADING_ACTION_TINT);
    const pressedBackground = tintOn(this, color, undefined, HEADING_ACTION_TINT * 2.5);
    const label = action.name;
    const showLabel = !!label && !this._narrow;
    return html`
      <button
        class="action ${this._pressed === "action" ? "pressed" : ""}"
        style=${`background: ${this._pressed === "action" ? pressedBackground : background}; color: ${foregroundOn(color, background, 4.5, this)};`}
        aria-label=${label ?? ""}
        @click=${(e: Event) => this._runAction(e, "action", action.tap_action)}
      >
        ${action.icon ? html`<ha-icon icon=${action.icon}></ha-icon>` : nothing}
        ${showLabel ? html`<span>${label}</span>` : nothing}
      </button>
    `;
  }

  private _renderChip(chip: M3HeadingChipConfig, index: number): TemplateResult | typeof nothing {
    const value = this._chipValue(chip);
    if (value === undefined || (!value && !chip.icon && !chip.name)) return nothing;
    const color = chip.color ? resolveThemeColor(chip.color) : this._color;
    const background = tintOn(this, color, undefined, HEADING_ACTION_TINT);
    const pressed = this._pressed === index;
    const style = `background: ${
      pressed ? tintOn(this, color, undefined, HEADING_ACTION_TINT * 2.5) : background
    }; color: ${foregroundOn(color, background, 4.5, this)};`;
    const name = chip.name ?? (chip.entity && (this.hass?.states[chip.entity]?.attributes?.friendly_name as string | undefined));
    const label = [name, value].filter(Boolean).join(" ");
    const content = html`
      ${chip.icon ? html`<ha-icon icon=${chip.icon}></ha-icon>` : nothing}
      ${value ? html`<span class="value">${value}</span>` : nothing}
      ${chip.name && !this._narrow ? html`<span>${chip.name}</span>` : nothing}
    `;
    // Nothing to open and nothing to run: a reading, not a button.
    if (chip.tap_action ? !isActionable(chip.tap_action) : !chip.entity) {
      return html`<span class="action still" style=${style} role="img" aria-label=${label}>${content}</span>`;
    }
    return html`<button
      class="action ${pressed ? "pressed" : ""}"
      style=${style}
      aria-label=${label}
      @click=${(e: Event) => this._runAction(e, index, chip.tap_action, chip.entity)}
    >${content}</button>`;
  }

  /** The buttons of `actions` that show: one at 0 is left out. */
  private _renderChips(): TemplateResult[] {
    return (this._config?.actions ?? [])
      .map((chip, i) => (chip ? this._renderChip(chip, i) : nothing))
      .filter((chip) => chip !== nothing);
  }

  /** Every button at the right: `actions`, then `action`. */
  private _renderActions(chips: TemplateResult[]): TemplateResult | typeof nothing {
    const action = this._renderAction();
    if (!chips.length) return action;
    return html`<div class="actions">${chips}${action}</div>`;
  }

  private _renderArrow(): TemplateResult {
    const color = this._color;
    const background = tintOn(this, color, undefined, HEADING_ARROW_TINT);
    return html`
      <div
        class="arrow ${this._collapsed ? "collapsed" : ""}"
        style=${`background: ${background}; color: ${foregroundOn(color, background, 3, this)};`}
        role="button"
        tabindex="0"
        aria-expanded=${this._collapsed ? "false" : "true"}
        aria-label=${this._collapsed ? this._t("heading_expand") : this._t("heading_collapse")}
        @click=${this._toggleCollapsed}
        @keydown=${activateOnKey(this._toggleCollapsed)}
      >
        <ha-icon icon="mdi:chevron-down"></ha-icon>
      </div>
    `;
  }

  private _renderDivider(): TemplateResult {
    const label = this._config?.label;
    return html`
      <div class="divider">
        ${label
          ? html`
              <span class="rule stub"></span>
              <span class="rule-label">${label}</span>
              <span class="rule grow"></span>
            `
          : html`<span class="rule grow"></span>`}
      </div>
    `;
  }

  /**
   * `style: card` (#99): the suite's own card header — the same 44px well,
   * name and subtitle as the battery or gauge card — with no padding of its
   * own, so at the top of a group card it lines up with the cards under it.
   */
  private _renderCardStyle(): TemplateResult {
    const cfg = this._config!;
    const color = this._color;
    const well = tintOn(this, color, undefined, HEADING_ICON_TINT);
    const vars = buildCssVars({
      "m3p-icon-bg": iconWell(well),
      "m3p-icon-color": foregroundOn(color, well, 3, this),
      "m3p-text": "var(--primary-text-color)",
      "m3p-secondary-text": "var(--primary-text-color)",
    });
    const tappable = isActionable(cfg.tap_action) && !!cfg.tap_action;
    const chips = this._renderChips();
    const action = this._renderActions(chips);
    const header = renderCardHeader({
      icon: cfg.icon ?? DEFAULT_HEADING_ICON,
      name: cfg.title ?? this._t("heading_default_title"),
      subtitle: cfg.subtitle ?? this._badgeText() ?? "",
      onClick: tappable ? this._onHeadingTap : undefined,
      right: action === nothing ? undefined : action,
    });
    return html`<div class="root card-style ${chips.length ? "wraps" : ""} ${shouldAnimate(cfg.animation) ? "" : "no-animations"}" style=${vars}>
      ${header}
    </div>`;
  }

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg) return nothing;

    const style = this._style;
    // `color` used to reach the icon, badge, action and arrow but never the
    // divider, so setting it on a divider silently did nothing. It now drives
    // both parts. Without one the divider stays neutral, which is what a
    // divider should be by default; with one, the label takes the colour at
    // full strength, because someone who names a colour means that colour and
    // not a muted version of it.
    const tinted = cfg.color ? this._color : "var(--primary-text-color)";
    const cssVars = buildCssVars({
      "m3h-rule": tintOn(this, tinted, undefined, HEADING_RULE_TINT),
      "m3h-label": cfg.color ? this._color : "var(--primary-text-color)",
      "m3h-label-opacity": cfg.color ? "1" : "0.65",
      "m3h-label-size": `${this._titleSize}px`,
    });

    if (style === "divider") {
      return html`<div class="root" style=${cssVars}>${this._renderDivider()}</div>`;
    }

    if (style === "card") return this._renderCardStyle();

    const collapsible = style === "collapsible";
    const badgeRight = cfg.badge_position === "right";
    const tappable = collapsible || isActionable(cfg.tap_action);
    const interactive = tappable && (collapsible || !!cfg.tap_action);
    const chips = style === "status" ? this._renderChips() : [];

    return html`
      <div
        class="root ${shouldAnimate(cfg.animation) ? "" : "no-animations"}"
        style=${cssVars}
      >
        <div
          class="row m3-no-state ${interactive ? "tappable" : ""} ${chips.length ? "wraps" : ""}"
          role=${interactive ? "button" : nothing}
          tabindex=${interactive ? "0" : nothing}
          @click=${interactive ? this._onHeadingTap : nothing}
          @keydown=${interactive ? activateOnKey(this._onHeadingTap) : nothing}
        >
          ${this._renderIcon()} ${this._renderTitle()}
          ${style === "status" && !badgeRight ? this._renderBadge() : nothing}
          <span class="spacer"></span>
          ${style === "status" && badgeRight ? this._renderBadge() : nothing}
          ${style === "status" ? this._renderActions(chips) : nothing}
          ${collapsible ? this._renderArrow() : nothing}
        </div>
      </div>
    `;
  }

  static styles = [
    cardHeaderStyles,
    css`
    /* style: card — no padding of its own: the group card's frame is the
       padding, as it is for the cards under the heading. */
    .root.card-style {
      padding: 0;
    }
    .root.card-style .m3-header:not([role]) {
      cursor: default;
    }

    /* No ha-card, no background, no border, no shadow: the heading floats
       between the cards rather than sitting on one of its own. */
    :host {
      /* No grey tap rectangle over a rounded card — see glass-card.ts. */
      -webkit-tap-highlight-color: transparent;
      display: block;
      background: none;
    }

    .root {
      box-sizing: border-box;
      padding: 4px 2px 12px;
    }

    .row {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .row.tappable {
      cursor: pointer;
    }

    .row:focus-visible,
    .arrow:focus-visible {
      outline: 2px solid var(--primary-text-color);
      outline-offset: 2px;
      border-radius: 8px;
    }

    .icon {
      flex-shrink: 0;
      width: ${HEADING_ICON}px;
      height: ${HEADING_ICON}px;
      border-radius: ${HEADING_ICON_RADIUS}px;
      display: flex;
      align-items: center;
      justify-content: center;
      --mdc-icon-size: ${HEADING_ICON_GLYPH}px;
    }

    .title {
      min-width: 0;
      font-weight: 700;
      letter-spacing: -0.2px;
      line-height: 1.2;
      color: var(--primary-text-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .badge {
      flex-shrink: 0;
      height: ${HEADING_BADGE_HEIGHT}px;
      border-radius: ${HEADING_BADGE_RADIUS}px;
      padding: 0 8px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      --mdc-icon-size: 14px;
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .spacer {
      flex: 1;
      min-width: 0;
    }

    .action {
      flex-shrink: 0;
      height: ${HEADING_ACTION_HEIGHT}px;
      border-radius: ${HEADING_ACTION_RADIUS}px;
      padding: 0 12px;
      border: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
      --mdc-icon-size: 16px;
      transition:
        border-radius ${unsafeCSS(HEADING_ACTION_FEEDBACK_MS)}ms ${EASING},
        background ${unsafeCSS(HEADING_ACTION_FEEDBACK_MS)}ms ${EASING};
    }

    .action.still {
      cursor: default;
    }

    .action .value {
      font-variant-numeric: tabular-nums;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 6px;
      margin-left: auto;
    }

    /* Several buttons take a line of their own before they squeeze the title away. */
    .row.wraps {
      flex-wrap: wrap;
      row-gap: 8px;
    }
    .row.wraps .title {
      flex: 1 1 96px;
      max-width: max-content;
    }
    .row.wraps .spacer {
      flex: 0 1 0;
      margin-left: -10px;
    }

    .root.wraps .m3-header {
      flex-wrap: wrap;
      row-gap: 8px;
    }
    .root.wraps .m3-text-block {
      flex: 1 1 80px;
    }

    .action.pressed {
      border-radius: ${HEADING_ACTION_RADIUS_ACTIVE}px;
    }

    .arrow {
      flex-shrink: 0;
      width: ${HEADING_ARROW}px;
      height: ${HEADING_ARROW}px;
      border-radius: ${HEADING_ARROW_RADIUS}px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      --mdc-icon-size: 18px;
      transition:
        border-radius ${unsafeCSS(HEADING_COLLAPSE_MS)}ms ${EASING};
    }

    .arrow ha-icon {
      transition: transform ${unsafeCSS(HEADING_COLLAPSE_MS)}ms ${EASING};
    }

    .arrow.collapsed {
      border-radius: ${HEADING_ARROW_RADIUS_COLLAPSED}px;
    }

    .arrow.collapsed ha-icon {
      transform: rotate(-90deg);
    }

    /* ---- divider ---- */

    .divider {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 2px 14px;
    }

    .rule {
      height: ${HEADING_RULE_HEIGHT}px;
      border-radius: 1px;
      background: var(--m3h-rule);
    }

    .rule.stub {
      flex: 0 0 ${HEADING_RULE_STUB}px;
    }

    .rule.grow {
      flex: 1;
    }

    .rule-label {
      flex-shrink: 0;
      font-size: calc(var(--m3h-label-size, ${HEADING_TITLE_SIZE}px) * var(--m3-font-scale, 1));
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      /* The default 0.65 is higher than the 0.6 the rest of the suite uses for
         a muted label, and deliberately so. title_size reaches down to
         ${HEADING_TITLE_SIZE_MIN}px, and below 14px bold no longer counts as
         large text, so the target there is 4.5:1 rather than 3:1 — and 0.6
         reaches only 4.35:1 against a light card. The light theme is the binding
         case, as it usually is. This label also has no card of its own behind
         it: the heading card draws no surface, so whatever the dashboard uses as
         a background is what it has to read against. An explicitly configured
         colour drops the muting entirely. */
      opacity: var(--m3h-label-opacity, 0.65);
      color: var(--m3h-label, var(--primary-text-color));
    }

    .no-animations .action,
    .no-animations .arrow,
    .no-animations .arrow ha-icon {
      transition: none;
    }
  `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-heading-card": M3HeadingCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-heading-card",
  name: "M3 Heading Card",
  description:
    "A section heading between cards: plain, with status and action, as a divider or collapsible.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
