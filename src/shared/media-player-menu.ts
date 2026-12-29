import { LitElement, html, css, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "../types";
import { localize } from "../localize";
import { stopSwipe } from "./swipe";
import { fireHaptic } from "./tap-hold";
import {
  canGroup,
  groupMembers,
  groupToggleCall,
  groupVolume,
  groupVolumeCalls,
  isGroupedWith,
  playerRows,
} from "./media-players";

// The media card's player switcher (#125), Material 3 Expressive: holding
// the card opens a menu at the finger; on a phone it comes up from below as a
// sheet. A filled shape marks the player shown and slides to the one picked.
// Where the players can be grouped, each row carries a toggle that groups it
// with the player shown, and a slider sets the whole group's volume.
//
// The menu is a modal <dialog>: the browser's top layer, above the bottom
// navigation and every other card, and unclipped by the card's glass, whose
// transform would otherwise make it the containing block of anything fixed.
// A modal dialog does not stop the page behind it from scrolling, so this
// does that itself while open.

/** The player's own label and icon from the card's config, where it sets them. */
export interface PlayerLabel {
  name?: string;
  icon?: string;
}

const SHEET_BELOW_PX = 600;
const MENU_WIDTH_PX = 272;

@customElement("m3-media-player-menu")
export class M3MediaPlayerMenu extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  /** Every listed player, the card's own first. */
  @property({ attribute: false }) public players: string[] = [];
  @property({ attribute: false }) public labels: Record<string, PlayerLabel> = {};
  /** The player the card shows. */
  @property({ attribute: false }) public active = "";
  @property({ type: Boolean }) public grouping = true;
  @property({ attribute: false }) public accent = "";

  /** Open at a point; undefined while closed. */
  @state() private _at?: { x: number; y: number; sheet: boolean };
  /** Where the selection shape sits: the picked row, ahead of the card catching up. */
  @state() private _shapeAt?: string;
  /** While the group slider is dragged, its own value rather than the players' last report. */
  @state() private _dragVolume?: number;

  private _drag?: { y: number; t: number; dy: number; moved: boolean };
  /** A drag on the sheet just ended: the click it produces must not pick a row. */
  private _dragged = false;
  private _scrollLocked = false;
  private _savedOverflow = "";
  private _volumeTimer?: number;

  public get open(): boolean {
    return !!this._at;
  }

  /** Open the menu at a point of the viewport: at the finger, or as a sheet on a phone. */
  public openAt(clientX: number, clientY: number): void {
    const sheet = window.innerWidth < SHEET_BELOW_PX;
    const x = Math.max(8, Math.min(clientX - 24, window.innerWidth - MENU_WIDTH_PX - 8));
    this._at = { x, y: clientY + 8, sheet };
    this._shapeAt = this.active;
    fireHaptic(this, "medium");
  }

  public close(): void {
    this._at = undefined;
    this._dragVolume = undefined;
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    // Put back with its view, its dialog would be open but no longer modal.
    this.close();
    this._lockScroll(false);
    clearTimeout(this._volumeTimer);
  }

  private _t(key: Parameters<typeof localize>[0]): string {
    return localize(key, this.hass?.locale?.language ?? this.hass?.language);
  }

  private _name(id: string): string {
    return this.labels[id]?.name || String(this.hass?.states[id]?.attributes.friendly_name ?? id);
  }

  private _icon(id: string): string {
    const own = this.labels[id]?.icon;
    if (own) return own;
    const st = this.hass?.states[id];
    if (typeof st?.attributes.icon === "string") return st.attributes.icon;
    return st?.attributes.device_class === "tv" ? "mdi:television" : "mdi:speaker";
  }

  private _stateText(id: string): string {
    const st = this.hass?.states[id];
    if (!st) return "";
    return this.hass?.formatEntityState?.(st) ?? st.state;
  }

  protected updated(changed: PropertyValues): void {
    const dialog = this.renderRoot.querySelector("dialog");
    if (dialog && !dialog.open && dialog.isConnected) {
      dialog.showModal();
      dialog.addEventListener("wheel", this._noScroll, { passive: false });
      dialog.addEventListener("touchmove", this._noScroll, { passive: false });
    }
    this._lockScroll(!!this._at);
    if (this._at && !this._at.sheet && changed.has("_at")) this._keepInView();
    this._placeShape();
  }

  /** The menu at the finger moves up where it would run off the bottom. */
  private _keepInView(): void {
    const menu = this.renderRoot.querySelector<HTMLElement>(".menu");
    if (!menu || !this._at) return;
    const bottom = this._at.y + menu.offsetHeight + 16;
    if (bottom > window.innerHeight) menu.style.top = `${Math.max(8, window.innerHeight - menu.offsetHeight - 16)}px`;
  }

  /** The shape follows the selected row's measured place: rows differ in height. */
  private _placeShape(): void {
    const shape = this.renderRoot.querySelector<HTMLElement>(".shape");
    const row = this.renderRoot.querySelector<HTMLElement>(".row.sel");
    if (!shape) return;
    if (!row) {
      shape.style.opacity = "0";
      return;
    }
    shape.style.opacity = "1";
    shape.style.height = `${row.offsetHeight}px`;
    shape.style.transform = `translateY(${row.offsetTop}px)`;
  }

  private _noScroll = (e: Event): void => {
    // The group slider is the one thing in here that moves on a drag.
    if ((e.target as HTMLElement | null)?.closest?.("input")) return;
    if (e.cancelable) e.preventDefault();
  };

  private _lockScroll(on: boolean): void {
    if (on === this._scrollLocked) return;
    this._scrollLocked = on;
    const root = document.documentElement;
    if (on) {
      this._savedOverflow = root.style.overflow;
      root.style.overflow = "hidden";
    } else {
      root.style.overflow = this._savedOverflow;
    }
  }

  private _pick(id: string): void {
    this._shapeAt = id;
    fireHaptic(this, "selection");
    // The shape slides first, then the card switches under it.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(
      () => {
        this.dispatchEvent(new CustomEvent("player-picked", { detail: { id } }));
        this.close();
      },
      reduced ? 0 : 220,
    );
  }

  private _toggleGroup(e: Event, id: string): void {
    e.stopPropagation();
    if (!this.hass) return;
    const call = groupToggleCall(this.active, id, this.hass.states);
    if (!call) return;
    fireHaptic(this, "light");
    void this.hass.callService(call.domain, call.service, call.data);
  }

  private _onVolume(e: Event, members: string[]): void {
    const level = Number((e.target as HTMLInputElement).value) / 100;
    this._dragVolume = level;
    clearTimeout(this._volumeTimer);
    // A drag sends many values: the players get one every 200 ms and the last one.
    this._volumeTimer = window.setTimeout(() => {
      if (!this.hass) return;
      for (const c of groupVolumeCalls(members, this.hass.states, level)) void this.hass.callService(c.domain, c.service, c.data);
    }, 200);
  }

  // ---- sheet: drag down to dismiss ------------------------------------------

  private _sheetDown = (e: PointerEvent): void => {
    if ((e.target as HTMLElement).closest("input, .toggle")) return;
    (e.currentTarget as HTMLElement).style.transition = "none";
    this._drag = { y: e.clientY, t: performance.now(), dy: 0, moved: false };
    this._dragged = false;
  };

  private _sheetMove = (e: PointerEvent): void => {
    if (!this._drag) return;
    const dy = e.clientY - this._drag.y;
    if (!this._drag.moved && Math.abs(dy) < 8) return;
    if (!this._drag.moved) {
      this._drag.moved = true;
      // Captured only once it is a drag: captured earlier, a tap's click would miss its row.
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone; the drag works without capture.
      }
    }
    // Down follows the finger; up only gives a little, as the platform's sheet does.
    this._drag.dy = dy > 0 ? dy : dy / 6;
    (e.currentTarget as HTMLElement).style.transform = `translateY(${this._drag.dy}px)`;
  };

  private _sheetUp = (e: PointerEvent): void => {
    const d = this._drag;
    this._drag = undefined;
    if (!d) return;
    const el = e.currentTarget as HTMLElement;
    if (!d.moved) {
      el.style.transition = "";
      el.style.transform = "";
      return;
    }
    this._dragged = true;
    const speed = d.dy / Math.max(1, performance.now() - d.t);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (d.dy > el.offsetHeight / 3 || (d.dy > 24 && speed > 0.5)) {
      el.style.transition = reduced ? "none" : "transform 200ms cubic-bezier(0.3, 0, 0.8, 0.15)";
      el.style.transform = "translateY(100%)";
      window.setTimeout(() => this.close(), reduced ? 0 : 200);
    } else {
      el.style.transition = reduced ? "none" : "transform 320ms cubic-bezier(0.34, 1.56, 0.64, 1)";
      el.style.transform = "";
    }
  };

  /** Capture on the list: after a drag the click never reaches a row. */
  private _listClick = (e: Event): void => {
    if (!this._dragged) return;
    this._dragged = false;
    e.stopPropagation();
    e.preventDefault();
  };

  // ---- render -----------------------------------------------------------------

  private _toggle(id: string, grouped: boolean) {
    const label = `${this._t(grouped ? "media_players_ungroup" : "media_players_group")}: ${this._name(id)}`;
    return html`<button
      class="toggle ${grouped ? "on" : ""}"
      aria-label=${label}
      title=${label}
      aria-pressed=${grouped ? "true" : "false"}
      @click=${(e: Event) => this._toggleGroup(e, id)}
    >
      <ha-icon icon=${grouped ? "mdi:link-variant" : "mdi:plus"}></ha-icon>
    </button>`;
  }

  private _row(id: string, opts: { sub?: string; member?: boolean; toggle: boolean; grouped: boolean }) {
    const states = this.hass!.states;
    const playing = states[id]?.state === "playing";
    const sel = !opts.member && id === this._shapeAt;
    const body = html`
      <span class="ic ${playing ? "playing" : ""}"><ha-icon icon=${this._icon(id)}></ha-icon></span>
      <span class="tx">
        <span class="nm">${this._name(id)}</span>
        <span class="st">${opts.sub ?? this._stateText(id)}</span>
      </span>
      ${playing ? html`<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>` : nothing}
    `;
    const toggle = opts.toggle ? this._toggle(id, opts.grouped) : nothing;
    // A member plays what the shown player plays: it is not something to switch to.
    return opts.member
      ? html`<div class="row member">${body}${toggle}</div>`
      : html`<div class="row ${sel ? "sel" : ""}">
          <button class="pick" role="menuitemradio" aria-checked=${sel ? "true" : "false"} @click=${() => this._pick(id)}>
            ${body}
          </button>
          ${toggle}
        </div>`;
  }

  protected render() {
    if (!this._at || !this.hass) return nothing;
    const states = this.hass.states;
    const rows = playerRows(this.players, states);
    const groupOn = this.grouping && canGroup(this.active, states);
    const members = groupMembers(this.active, states);
    const others = members.slice(1);
    const grouped = this._t("media_players_grouped");
    const { x, y, sheet } = this._at;
    const volume = this._dragVolume ?? groupVolume(members, states);

    const list = rows.flatMap((r) => {
      const isActive = r.id === this.active;
      const sub = !isActive && r.members.length
        ? `${this._stateText(r.id)} · + ${r.members.map((m) => this._name(m)).join(", ")}`
        : undefined;
      const main = this._row(r.id, {
        sub,
        toggle: groupOn && !isActive && canGroup(r.id, states),
        grouped: isGroupedWith(this.active, r.id, states),
      });
      if (!isActive) return [main];
      // The shown player's group right under it, each with its toggle to take it out.
      return [
        main,
        ...others.map((m) => this._row(m, { member: true, sub: grouped, toggle: this.grouping, grouped: true })),
      ];
    });

    return html`
      <dialog
        class=${sheet ? "dim" : ""}
        aria-label=${this._t("media_players_title")}
        @click=${(e: Event) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) this.close();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          this.close();
        }}
      >
        <div
          class="menu swiper ${sheet ? "sheet" : ""}"
          role="menu"
          style=${(sheet ? "" : `left:${x}px; top:${y}px;`) + (this.accent ? ` --mpm-accent: ${this.accent};` : "")}
          @pointerdown=${sheet ? this._sheetDown : nothing}
          @pointermove=${sheet ? this._sheetMove : nothing}
          @pointerup=${sheet ? this._sheetUp : nothing}
          @pointercancel=${sheet ? this._sheetUp : nothing}
          @touchstart=${stopSwipe}
          @touchmove=${stopSwipe}
          @touchend=${stopSwipe}
          @mousedown=${stopSwipe}
          @mousemove=${stopSwipe}
          @mouseup=${stopSwipe}
        >
          ${sheet ? html`<div class="handle"></div>` : nothing}
          <div class="title">${this._t("media_players_title")}</div>
          <div class="rows" @click=${{ handleEvent: this._listClick, capture: true }}>
            <div class="shape"></div>
            ${list}
          </div>
          ${others.length && volume !== undefined
            ? html`<label class="group-volume">
                <span class="gv-head">
                  <ha-icon icon="mdi:speaker-multiple"></ha-icon>
                  <span>${this._t("media_players_all")}</span>
                  <span class="gv-val">${Math.round(volume * 100)} %</span>
                </span>
                <input
                  class="swiper"
                  type="range"
                  min="0"
                  max="100"
                  style=${`--p: ${Math.round(volume * 100)}%`}
                  .value=${String(Math.round(volume * 100))}
                  aria-label=${this._t("media_players_all")}
                  @input=${(e: Event) => this._onVolume(e, members)}
                  @change=${() => (this._dragVolume = undefined)}
                />
              </label>`
            : nothing}
        </div>
      </dialog>
    `;
  }

  static styles = css`
    :host {
      display: contents;
      --mpm-accent: var(--primary-color);
    }
    dialog {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--primary-text-color);
      font-family: var(--ha-font-family-body, inherit);
      overflow: hidden;
      touch-action: none;
      overscroll-behavior: contain;
    }
    dialog::backdrop {
      background: transparent;
    }
    dialog.dim::backdrop {
      background: rgba(0, 0, 0, 0.4);
      animation: fade 200ms ease-out;
    }
    .menu {
      position: fixed;
      width: ${MENU_WIDTH_PX}px;
      box-sizing: border-box;
      max-height: calc(100vh - 32px);
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: color-mix(in srgb, var(--primary-text-color) 30%, transparent) transparent;
      padding: 6px;
      border-radius: 28px;
      background: var(
        --m3-surface-container-high,
        color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--card-background-color, #1e1f22))
      );
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.4);
      transform-origin: 24px 0;
      animation: grow 380ms cubic-bezier(0.34, 1.56, 0.64, 1);
      -webkit-user-select: none;
      user-select: none;
    }
    .menu.sheet {
      left: 0;
      right: 0;
      bottom: 0;
      width: auto;
      max-height: 85vh;
      padding: 8px 12px calc(16px + env(safe-area-inset-bottom));
      border-radius: 28px 28px 0 0;
      transform-origin: bottom center;
      animation: rise 380ms cubic-bezier(0.2, 0.9, 0.3, 1.1);
    }
    .handle {
      width: 32px;
      height: 4px;
      border-radius: 2px;
      margin: 4px auto 12px;
      background: color-mix(in srgb, var(--primary-text-color) 35%, transparent);
    }
    .title {
      font-size: calc(14px * var(--m3-font-scale, 1));
      font-weight: 500;
      opacity: 0.7;
      padding: 8px 12px;
    }
    .menu.sheet .title {
      padding-top: 0;
    }
    .rows {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .shape {
      position: absolute;
      left: 0;
      right: 0;
      top: 0;
      border-radius: 20px;
      background: color-mix(in srgb, var(--mpm-accent) 24%, transparent);
      transition:
        transform 260ms cubic-bezier(0.34, 1.4, 0.64, 1),
        height 260ms cubic-bezier(0.34, 1.4, 0.64, 1);
      pointer-events: none;
    }
    .row {
      position: relative;
      display: flex;
      align-items: center;
      min-height: 56px;
      border-radius: 12px;
    }
    .row.member {
      min-height: 48px;
      padding-left: 22px;
      gap: 12px;
    }
    .pick {
      display: flex;
      align-items: center;
      gap: 12px;
      flex: 1;
      min-width: 0;
      align-self: stretch;
      padding: 0 10px;
      border: 0;
      border-radius: 12px;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .row:not(.sel) .pick:hover {
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
    }
    .pick:focus-visible,
    .toggle:focus-visible {
      outline: 2px solid var(--mpm-accent);
      outline-offset: -2px;
    }
    .ic {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent);
      flex: none;
      transition: border-radius 260ms cubic-bezier(0.34, 1.4, 0.64, 1);
    }
    .row.member .ic {
      width: 28px;
      height: 28px;
      border-radius: 12px;
    }
    .row.sel .ic {
      border-radius: 16px;
      background: var(--mpm-accent);
      color: #1c1c1c;
    }
    .ic ha-icon {
      --mdc-icon-size: 20px;
    }
    .row.member .ic ha-icon {
      --mdc-icon-size: 16px;
    }
    .tx {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .nm {
      font-size: calc(15px * var(--m3-font-scale, 1));
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .st {
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      opacity: 0.7;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .eq {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      height: 14px;
      flex: none;
    }
    .eq i {
      width: 3px;
      border-radius: 2px;
      background: var(--mpm-accent);
      animation: eq 900ms ease-in-out infinite alternate;
    }
    .eq i:nth-child(2) {
      animation-delay: -300ms;
    }
    .eq i:nth-child(3) {
      animation-delay: -600ms;
    }
    .toggle {
      display: grid;
      place-items: center;
      flex: none;
      width: 40px;
      height: 40px;
      margin: 0 6px 0 2px;
      border: 1px solid color-mix(in srgb, var(--primary-text-color) 30%, transparent);
      border-radius: 20px;
      background: none;
      color: inherit;
      cursor: pointer;
      transition:
        border-radius 260ms cubic-bezier(0.34, 1.4, 0.64, 1),
        background-color 200ms;
    }
    .toggle.on {
      border-color: transparent;
      border-radius: 12px;
      background: var(--mpm-accent);
      color: #1c1c1c;
    }
    .toggle ha-icon {
      --mdc-icon-size: 20px;
    }
    .group-volume {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 8px 4px 4px;
      padding: 12px 14px;
      border-radius: 20px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
    }
    .gv-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: calc(13px * var(--m3-font-scale, 1));
      font-weight: 500;
    }
    .gv-head ha-icon {
      --mdc-icon-size: 18px;
      opacity: 0.8;
    }
    .gv-val {
      margin-left: auto;
      opacity: 0.7;
      font-variant-numeric: tabular-nums;
    }
    .group-volume input {
      width: 100%;
      height: 44px;
      margin: 0;
      appearance: none;
      background: none;
      cursor: pointer;
      touch-action: pan-x;
      --gv-rest: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), transparent);
    }
    /* The suite's thick slider with a line for a handle, not the browser's. */
    .group-volume input::-webkit-slider-runnable-track {
      height: 16px;
      border-radius: 8px;
      background: linear-gradient(90deg, var(--mpm-accent) calc(var(--p) - 6px), transparent 0 calc(var(--p) + 6px), var(--gv-rest) 0);
    }
    .group-volume input::-webkit-slider-thumb {
      appearance: none;
      width: 4px;
      height: 28px;
      margin-top: -6px;
      border-radius: 2px;
      background: var(--mpm-accent);
    }
    .group-volume input::-moz-range-track {
      height: 16px;
      border-radius: 8px;
      background: var(--gv-rest);
    }
    .group-volume input::-moz-range-progress {
      height: 16px;
      border-radius: 8px;
      background: var(--mpm-accent);
    }
    .group-volume input::-moz-range-thumb {
      width: 4px;
      height: 28px;
      border: none;
      border-radius: 2px;
      background: var(--mpm-accent);
    }
    .group-volume input:focus-visible {
      outline: 2px solid var(--mpm-accent);
      border-radius: 12px;
    }
    @keyframes eq {
      from {
        height: 4px;
      }
      to {
        height: 14px;
      }
    }
    @keyframes grow {
      from {
        opacity: 0;
        transform: scale(0.6);
      }
      to {
        opacity: 1;
        transform: scale(1);
      }
    }
    @keyframes rise {
      from {
        transform: translateY(100%);
      }
      to {
        transform: translateY(0);
      }
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .menu,
      dialog::backdrop,
      .eq i {
        animation: none;
      }
      .shape,
      .ic,
      .toggle {
        transition: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-media-player-menu": M3MediaPlayerMenu;
  }
}
