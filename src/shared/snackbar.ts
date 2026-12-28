import { LitElement, html, css, nothing, unsafeCSS } from "lit";
import { customElement, state } from "lit/decorators.js";
import { syncSurface, inkOn } from "./color-config";
import { localize } from "../localize";
import { fittedRadius, shapePath } from "./shapes";
import { spring, springTransition } from "./motion";

// A Material snackbar for the whole suite: one element on document.body, so it
// is not clipped by a card and is reused by every card that needs one. Inverse
// surface, one line of text, an optional action, gone after a few seconds.
// Announced through aria-live.
//
// A failure is a larger surface: the reason under what failed, an icon in a
// cookie shape that turns in, longer on screen and closed by hand if wanted.

const TAG = "m3-snackbar";
const DEFAULT_MS = 5000;
/** Two lines to read, and nobody was waiting for them. */
const ERROR_MIN_MS = 9000;
const BADGE = 52;
const BADGE_SHAPE = shapePath("cookie", BADGE / 2, BADGE / 2, fittedRadius(BADGE, "cookie"));

export interface SnackbarOptions {
  message: string;
  /** What it is about, above the message. For `error`. */
  title?: string;
  /** The icon of an `error`. */
  icon?: string;
  action?: { label: string; onAction: () => void };
  durationMs?: number;
  /** `error` paints the bar in the theme's error colour, for a failed action. */
  tone?: "error";
}

@customElement(TAG)
export class M3Snackbar extends LitElement {
  @state() private _opts?: SnackbarOptions;
  @state() private _open = false;
  private _timer?: number;

  public show(opts: SnackbarOptions): void {
    if (this._timer) window.clearTimeout(this._timer);
    this._opts = opts;
    this._open = true;
    this._raise();
    void this._enter();
    this._timer = window.setTimeout(() => this.hide(), opts.tone === "error" ? Math.max(opts.durationMs ?? 0, ERROR_MIN_MS) : (opts.durationMs ?? DEFAULT_MS));
  }

  /**
   * The way in is played here: showing the popover again starts its styles
   * afresh, so a CSS transition has nothing to run from and the bar just stood
   * there. The way out is the transition's.
   */
  private async _enter(): Promise<void> {
    await this.updateComplete;
    const bar = this.renderRoot.querySelector<HTMLElement>(".bar");
    if (!bar?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const error = this._opts?.tone === "error";
    bar.animate({ opacity: [0, 1] }, { duration: 160, easing: "ease" });
    bar.animate({ transform: [error ? "translateY(48px) scale(0.88)" : "translateY(12px)", "none"] }, spring("default-spatial", this));
    if (error) {
      this.renderRoot
        .querySelector(".badge")
        ?.animate({ transform: ["rotate(-140deg) scale(0.4)", "none"] }, { ...spring("slow-spatial", this), pseudoElement: "::before" });
    }
  }

  /**
   * Above an open dialog too. A modal <dialog> lies in the browser's top
   * layer, over any z-index, and a message sent from inside one was hidden
   * behind it; as a popover, shown last, the bar lies on top.
   */
  private _raise(): void {
    if (typeof this.showPopover !== "function") return;
    try {
      this.popover = "manual";
      if (this.matches(":popover-open")) this.hidePopover();
      this.showPopover();
    } catch {
      this.removeAttribute("popover");
    }
  }

  public hide(): void {
    if (this._timer) window.clearTimeout(this._timer);
    this._timer = undefined;
    this._open = false;
  }

  private _act(): void {
    const action = this._opts?.action;
    this.hide();
    action?.onAction();
  }

  protected render() {
    const o = this._opts;
    const error = o?.tone === "error";
    if (o) syncSurface(this);
    const action =
      o?.action && this._open ? html`<button class="action" @click=${this._act}>${o.action.label}</button>` : nothing;
    const ink = error ? inkOn("var(--error-color, #db4437)", this) : "";
    return html`
      <div class="bar ${this._open ? "open" : ""} ${o?.action ? "with-action" : ""} ${error ? "error" : ""}" role=${error ? "alert" : "status"} aria-live=${error ? "assertive" : "polite"}
        style=${error ? `color: ${ink}; --bar-ink: ${ink};` : nothing}>
        ${o
          ? html`${error
                ? html`<span class="badge" aria-hidden="true"><ha-icon .icon=${o.icon ?? "mdi:alert-outline"}></ha-icon></span>`
                : nothing}
              <span class="msg"
                >${o.title ? html`<span class="title">${o.title}</span>` : nothing}${o.message}${error ? action : nothing}</span
              >
              ${error ? nothing : action}
              ${error && this._open
                ? html`<button class="close" aria-label=${localize("dialog_close", document.documentElement.lang)} @click=${this.hide}>
                    <ha-icon icon="mdi:close"></ha-icon>
                  </button>`
                : nothing}`
          : nothing}
      </div>
    `;
  }

  static styles = css`
    :host {
      position: fixed;
      left: 0;
      right: 0;
      bottom: calc(24px + var(--m3-snackbar-offset, 72px) + env(safe-area-inset-bottom, 0px));
      display: flex;
      justify-content: center;
      pointer-events: none;
      z-index: 9;
      /* What the browser gives a popover by default. */
      top: auto;
      width: auto;
      height: auto;
      margin: 0;
      padding: 0;
      border: none;
      background: none;
      color: inherit;
      overflow: visible;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 12px;
      max-width: min(560px, calc(100vw - 32px));
      min-height: 48px;
      box-sizing: border-box;
      padding: 6px 16px;
      border-radius: 12px;
      background: var(--m3-inverse-surface, var(--m3-inv, #e6e1e5));
      color: var(--m3-inverse-on-surface, var(--m3-inv-ink, #313033));
      font: 500 calc(14px * var(--m3-font-scale, 1))/1.35 var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
      opacity: 0;
      transform: translateY(12px);
      transition: opacity 180ms ease, transform 220ms cubic-bezier(0.2, 0, 0, 1);
    }
    .bar.with-action {
      padding-right: 8px;
    }
    .bar.error {
      gap: 14px;
      width: min(480px, calc(100vw - 24px));
      max-width: none;
      min-height: 84px;
      padding: 16px 10px 16px 16px;
      border-radius: 28px;
      background: var(--error-color, #db4437);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
      transform: translateY(32px) scale(0.92);
      transition: opacity 160ms ease, ${unsafeCSS(springTransition(["transform"], "default-spatial"))};
    }
    .bar.error.open {
      transform: none;
    }
    .error .msg {
      font-size: calc(14px * var(--m3-font-scale, 1));
      line-height: calc(20px * max(1, var(--m3-font-scale, 1)));
      overflow-wrap: anywhere;
    }
    .title {
      display: block;
      font-size: calc(17px * var(--m3-font-scale, 1));
      font-weight: 700;
      line-height: calc(22px * max(1, var(--m3-font-scale, 1)));
      margin-bottom: 2px;
    }
    .badge {
      position: relative;
      flex: none;
      display: grid;
      place-items: center;
      width: ${unsafeCSS(BADGE)}px;
      height: ${unsafeCSS(BADGE)}px;
      /* The bar's ink as the fill, its fill as the ink: legible in any theme. */
      color: var(--error-color, #db4437);
      --mdc-icon-size: 26px;
    }
    .badge::before {
      content: "";
      position: absolute;
      inset: 0;
      background: var(--bar-ink);
      clip-path: path("${unsafeCSS(BADGE_SHAPE)}");
    }
    .badge ha-icon {
      position: relative;
    }
    .close {
      flex: none;
      align-self: flex-start;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      margin: -8px 0;
      padding: 0;
      border: none;
      border-radius: 50%;
      background: none;
      color: inherit;
      cursor: pointer;
      --mdc-icon-size: 22px;
      -webkit-tap-highlight-color: transparent;
    }
    .close:active {
      background: color-mix(in srgb, currentColor 14%, transparent);
    }
    /* Under the text, filled with the bar's ink: a way on, not an aside. */
    .bar.error .action {
      display: block;
      min-height: 40px;
      margin-top: 10px;
      padding: 0 18px;
      background: var(--bar-ink);
      color: var(--error-color, #db4437);
    }
    .bar.open {
      opacity: 1;
      transform: none;
      pointer-events: auto;
    }
    .msg {
      flex: 1;
      min-width: 0;
    }
    .action {
      border: none;
      background: none;
      color: var(--m3-inverse-primary, var(--m3-inv-action, #4f6a3a));
      font: inherit;
      font-weight: 700;
      padding: 10px 12px;
      border-radius: 20px;
      cursor: pointer;
    }
    .action:focus-visible,
    .close:focus-visible {
      outline: 2px solid currentColor;
    }
    @media (prefers-reduced-motion: reduce) {
      .bar,
      .bar.error {
        transition: none;
      }
    }
  `;
}

let instance: M3Snackbar | undefined;

export function showSnackbar(opts: SnackbarOptions): void {
  if (typeof document === "undefined") return;
  if (!instance || !instance.isConnected) {
    instance = document.createElement(TAG) as M3Snackbar;
    document.body.appendChild(instance);
  }
  instance.show(opts);
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-snackbar": M3Snackbar;
  }
}
