import { LitElement, html, css, unsafeCSS } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { stopSwipe } from "./swipe";
import { TV_PAGER_GAP, TV_PAGER_RESIZE_MS } from "../const";

// A television's player and its remote as two pages of one sheet, side by
// side. A sideways swipe or the tabs above move between them; the remote
// button on the player (a custom button firing `m3_nav_remote`) turns to the
// second page instead of opening a sheet over the first.
//
// The pages scroll natively (scroll-snap), so the browser's own momentum and
// snapping carry the swipe. The sheet around it takes a drag only when it is
// mostly downward, so a sideways one stays here.
//
// The pages stand apart by a gap, or the edge of the one beside would show
// as a hairline along the side; and the track is as tall as the page in
// view, or a short remote sat over the empty height of the long player.

@customElement("m3-tv-pager")
export class M3TvPager extends LitElement {
  @property({ attribute: false }) public pages: HTMLElement[] = [];
  @property({ attribute: false }) public labels: string[] = [];
  @property({ attribute: false }) public icons: string[] = [];
  @state() private _page = 0;
  private _resize?: ResizeObserver;

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("ll-custom", this._onCustom);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("ll-custom", this._onCustom);
    this._resize?.disconnect();
    this._resize = undefined;
  }

  protected updated(): void {
    const pages = [...(this.renderRoot?.querySelectorAll<HTMLElement>(".page") ?? [])];
    if (typeof ResizeObserver !== "undefined") {
      // A page grows and shrinks on its own (the library unfolds): the track follows.
      this._resize?.disconnect();
      this._resize = new ResizeObserver(() => this._fitHeight());
      pages.forEach((p) => this._resize!.observe(p));
    }
    this._fitHeight();
  }

  /** The track as tall as the page in view. */
  private _fitHeight(): void {
    const track = this.renderRoot?.querySelector<HTMLElement>(".track");
    const page = this.renderRoot?.querySelectorAll<HTMLElement>(".page")[this._page];
    if (!track || !page) return;
    const height = `${page.offsetHeight}px`;
    if (track.style.height !== height) track.style.height = height;
  }

  /** The distance from one page to the next: a page and the gap. */
  private _stride(track: HTMLElement): number {
    return track.clientWidth + TV_PAGER_GAP;
  }

  /** Turns to a page; `smooth` false lands there at once (opening the sheet on it). */
  public goTo(page: number, smooth = true): void {
    this._page = page;
    const track = this.renderRoot?.querySelector<HTMLElement>(".track");
    if (!track) {
      void this.updateComplete.then(() => this.goTo(page, smooth));
      return;
    }
    track.scrollTo({ left: page * this._stride(track), behavior: smooth ? "smooth" : "auto" });
  }

  private _onCustom = (e: Event): void => {
    const detail = (e as CustomEvent).detail as { m3_nav_remote?: unknown } | undefined;
    if (typeof detail?.m3_nav_remote !== "string") return;
    e.stopPropagation();
    this.goTo(1);
  };

  private _onScroll = (e: Event): void => {
    const track = e.currentTarget as HTMLElement;
    if (!track.clientWidth) return;
    const page = Math.round(track.scrollLeft / this._stride(track));
    if (page !== this._page) this._page = page;
  };

  protected render() {
    return html`
      <div class="tabs" role="tablist">
        ${this.labels.map(
          (label, i) => html`<button
            role="tab"
            class=${i === this._page ? "active" : ""}
            aria-selected=${i === this._page ? "true" : "false"}
            @click=${() => this.goTo(i)}
          >
            ${this.icons[i] ? html`<ha-icon icon=${this.icons[i]}></ha-icon>` : ""}<span>${label}</span>
          </button>`,
        )}
      </div>
      <div
        class="swiper track"
        @scroll=${this._onScroll}
        @touchstart=${stopSwipe}
        @touchmove=${stopSwipe}
        @touchend=${stopSwipe}
        @mousedown=${stopSwipe}
        @mousemove=${stopSwipe}
        @mouseup=${stopSwipe}
      >
        ${this.pages.map((p) => html`<div class="page">${p}</div>`)}
      </div>
    `;
  }

  static styles = css`
    :host {
      display: block;
      grid-column: 1 / -1;
      min-width: 0;
    }
    .tabs {
      display: flex;
      gap: 4px;
      padding: 4px;
      margin-bottom: 12px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
    }
    .tabs button {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--secondary-text-color);
      font: inherit;
      font-size: calc(14px * var(--m3-font-scale, 1));
      font-weight: 600;
      cursor: pointer;
      --mdc-icon-size: 18px;
      transition:
        background 200ms ease,
        color 200ms ease;
    }
    .tabs button.active {
      background: var(--tp-active-bg, var(--primary-color));
      color: var(--tp-active-ink, #1c1c1c);
    }
    .track {
      display: flex;
      align-items: flex-start;
      gap: ${unsafeCSS(TV_PAGER_GAP)}px;
      overflow-x: auto;
      transition: height ${unsafeCSS(TV_PAGER_RESIZE_MS)}ms cubic-bezier(0.2, 0, 0, 1);
      overflow-y: hidden;
      scroll-snap-type: x mandatory;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
    }
    .track::-webkit-scrollbar {
      display: none;
    }
    .page {
      flex: 0 0 100%;
      min-width: 0;
      scroll-snap-align: start;
      scroll-snap-stop: always;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-tv-pager": M3TvPager;
  }
}
