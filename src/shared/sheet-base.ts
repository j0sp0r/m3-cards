import {
  LitElement,
  html,
  css,
  unsafeCSS,
  type CSSResultGroup,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { property, query } from "lit/decorators.js";
import {
  DETAIL_GRIP_HEIGHT,
  DETAIL_GRIP_WIDTH,
  DETAIL_SHEET_MAX_WIDTH,
  DETAIL_SHEET_RADIUS,
  DETAIL_SHEET_SLIDE_MS,
  DETAIL_SHEET_SCROLL_FADE,
} from "../const";
import { STANDARD_EASING, isReducedMotion } from "./animation";
import { anchorFocus, anchorTarget } from "./focus-anchor";
import { POPUP_CLICK_GUARD_MS } from "./popup-card";
import { SheetGesture } from "./sheet-gesture";
import { SheetHistory } from "./sheet-history";
import { closeDialogsIn } from "./nested-dialogs";
import { glassBackground } from "./glass-card";
import { onLightSurface, syncSurface } from "./color-config";

// The bottom sheet both the detail view and the popup card open in: a modal
// <dialog> that slides up from the bottom edge on a phone and fades in
// centred on a desktop, with a grip to drag it down by, a backdrop and
// Escape to close it, and the same motion everywhere.
//
// What goes in it is the subclass's. Every sheet has a step in the browser
// history (sheet-history.ts) except where the entry is something else: the
// popup card's is its URL hash. This class owns the dialog, the motion and the
// gestures, so a fix to any of them reaches all of them.

const EASING = unsafeCSS(STANDARD_EASING);

/**
 * Tells Home Assistant's own cards that the finger is moving, not tapping.
 *
 * Their action handler learns that a touch became a scroll from a
 * `touchmove` or `scroll` reaching `document`, and without one it reads the
 * lifted finger as a tap: scrolling a sheet over an entities card opened the
 * more-info of the row under the thumb. Neither arrives from in here. The
 * gesture stops `touchmove` at the sheet, to keep swipe-navigation plugins
 * from changing the view behind it, and the sheet's body scrolls as an
 * element, whose `scroll` never reaches `document`. A plain `scroll` event on
 * `document` is the signal those handlers listen for; it carries nothing and
 * does not bubble to `window`, so nothing that scrolls the page reacts.
 */
function relayGestureToDocument(): void {
  document.dispatchEvent(new Event("scroll"));
}

export abstract class M3SheetBase extends LitElement {
  /** The suite's frosted surface, as a card's `glass_background`; solid otherwise. */
  @property({ attribute: false }) public glass = true;
  /**
   * False for a card set to `animation: off`: the sheet then opens and closes
   * in place, as it already does when the system asks for reduced motion.
   */
  @property({ attribute: false }) public animated = true;

  @query("dialog") protected _dialog?: HTMLDialogElement;
  @query(".sheet") protected _sheetEl?: HTMLElement;
  @query(".body") protected _body?: HTMLElement;

  protected _openedAt = 0;
  private _closing = false;
  private _gesture?: SheetGesture;
  private _detach: (() => void)[] = [];
  private _closeTimer?: number;
  private readonly _history = new SheetHistory(() => void this.dismiss());

  /** What the sheet holds, below the grip. */
  protected abstract renderContent(): unknown;

  /** Called once the dialog is shown, before it slides up. */
  protected opened(): void {}

  /**
   * Undoes whatever opening did to the browser history. `goBack` is false
   * when the page is already being navigated away from. Resolves once it is
   * safe to open another dialog.
   */
  protected leaveHistory(goBack: boolean): Promise<void> {
    return this._history.leave(goBack);
  }

  /** False where the sheet's entry in the history is kept by someone else. */
  protected ownHistory(): boolean {
    return true;
  }

  /** Called once the dialog has closed, after the slide out. */
  protected closed(): void {}

  /** Extra classes and inline style for the sheet's surface. */
  protected sheetClass(): string {
    return this.glass ? `glass${onLightSurface(this) ? " light" : ""}` : "";
  }
  protected sheetStyle(): string {
    return "";
  }

  public get isOpen(): boolean {
    return !!this._dialog?.open && !this._closing;
  }

  /**
   * Slides the sheet up. `prepare` runs once the sheet is rendered and before
   * it is shown — the place to configure what it holds.
   */
  protected present(opener: HTMLElement | undefined, prepare?: () => void): void {
    window.clearTimeout(this._closeTimer);
    this._closing = false;
    // Closing a <dialog> hands focus back to whatever had it on opening and
    // scrolls that into view; parked on what the finger hit, the page stays
    // where it was. The same anchor popup-card.ts sets.
    if (opener) anchorFocus(anchorTarget(opener));
    void this.updateComplete.then(() => {
      const dialog = this._dialog;
      // Gone again in the same breath: showModal() throws off the page.
      if (!dialog?.isConnected) return;
      prepare?.();
      syncSurface(this);
      const reopening = dialog.open;
      if (!reopening) dialog.showModal();
      this._holdPage(true);
      // Also when reopened while sliding out: closing took the entry away.
      if (this.ownHistory()) this._history.enter();
      this.opened();
      this._openedAt = Date.now();
      // Off the bottom edge first, without a transition, so the slide up has
      // somewhere to start from. This used to place it at fully open, which
      // left the transition nothing to animate: the sheet appeared in one
      // frame and only closing moved. A sheet already open (a second tap
      // while it slides out) stays where it is and just comes back up.
      if (!reopening) this._place(0, false);
      // Commit that position before asking for the next one. Without the
      // layout read, the browser folds both writes into one style change
      // and, again, there is nothing between them to animate.
      void this._sheetEl?.offsetHeight;
      requestAnimationFrame(() => {
        this.setAttribute("open", "");
        this._place(1, true);
      });
    });
  }

  /**
   * The page behind an open sheet stays where it is: scrolled from the
   * backdrop, it moved and jumped back as the sheet closed. On the window, not
   * the dialog: the backdrop lies outside the dialog's box, and the browser
   * scrolls without asking where no listener is known to be. Only while open,
   * as a listener that can stop a scroll makes every scroll wait for it.
   */
  private _holdPage(on: boolean): void {
    for (const type of ["wheel", "touchmove"]) {
      if (on) window.addEventListener(type, this._onPageScroll, { passive: false, capture: true });
      else window.removeEventListener(type, this._onPageScroll, { capture: true });
    }
  }

  private _onPageScroll = (e: Event): void => {
    // A pinch stays the browser's.
    const zooming = (e as WheelEvent).ctrlKey || ((e as TouchEvent).touches?.length ?? 0) > 1;
    if (e.composedPath()[0] === this._dialog && e.cancelable && !zooming) e.preventDefault();
  };

  /**
   * Slides out, then closes. `immediate` skips the animation (card removed).
   * The promise resolves once the history is put back, which is when it is
   * safe to open another dialog.
   */
  public dismiss(immediate = false, goBack = !immediate): Promise<void> {
    const dialog = this._dialog;
    // Removed with the card, the page is already being navigated away from:
    // stepping back now would undo that navigation.
    const history = this.leaveHistory(goBack);
    // Still sliding out as its card leaves: finished here and now, or whoever
    // waits for `closed` (a card that keeps one sheet at a time) waits for good.
    if (!dialog?.open || (this._closing && !immediate)) return history;
    this._closing = true;
    this._closeNested();
    this.removeAttribute("open");
    const done = () => {
      window.clearTimeout(this._closeTimer);
      this._closing = false;
      if (dialog.open) dialog.close();
      this._holdPage(false);
      this.closed();
    };
    if (immediate || this._still()) {
      done();
      return history;
    }
    this._place(0, true);
    this._closeTimer = window.setTimeout(done, DETAIL_SHEET_SLIDE_MS);
    return history;
  }

  /** A menu or sheet opened from in here would stay modal over the page, unseen. */
  private _closeNested(): void {
    closeDialogsIn(this.renderRoot, this._dialog);
    closeDialogsIn(this);
  }

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("animated")) this.toggleAttribute("still", !this.animated);
  }

  protected firstUpdated(): void {
    this._attachGesture();
  }

  private _attachGesture(): void {
    const grip = this.renderRoot.querySelector<HTMLElement>(".grip-zone");
    const body = this.renderRoot.querySelector<HTMLElement>(".body");
    this._gesture = new SheetGesture({
      geometry: () => ({ travel: this._sheetEl?.offsetHeight ?? 0, snapPoints: [0, 1] }),
      current: () => 1,
      onDrag: (f) => this._place(f, false),
      onSettle: (f) => (f <= 0 ? this.dismiss() : this._place(1, true)),
      onTap: () => undefined,
      reducedMotion: this._still,
    });
    if (grip) this._detach.push(this._gesture.attachHandle(grip));
    if (body) {
      this._detach.push(this._gesture.attachContent(body));
      body.addEventListener("touchmove", relayGestureToDocument, { passive: true });
      body.addEventListener("scroll", relayGestureToDocument, { passive: true });
      // Scrolled, the content goes under the grip: a soft edge there, not
      // the hard cut through the header's buttons it would otherwise be.
      const edge = (): void => {
        body.classList.toggle("scrolled", body.scrollTop > 0);
      };
      body.addEventListener("scroll", edge, { passive: true });
      this._detach.push(() => {
        body.removeEventListener("touchmove", relayGestureToDocument);
        body.removeEventListener("scroll", relayGestureToDocument);
        body.removeEventListener("scroll", edge);
      });
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearTimeout(this._closeTimer);
    this._holdPage(false);
    // Taken out of a card that is still there, the entry goes too. After a
    // navigation the entry on top is not ours, and nothing is stepped back.
    void this.leaveHistory(this.ownHistory());
    this._closeNested();
    // Home Assistant keeps a view and puts it back later. A dialog that left
    // the page open comes back open but no longer modal: it then stands in the
    // middle of its card. Left halfway through sliding out, too.
    this._closing = false;
    this.removeAttribute("open");
    if (this._dialog?.open) {
      this._dialog.close();
      this.closed();
    }
    this._detach.forEach((off) => off());
    this._detach = [];
    this._gesture?.destroy();
    this._gesture = undefined;
  }

  public connectedCallback(): void {
    super.connectedCallback();
    // Moved between cards or re-inserted: disconnectedCallback dropped the
    // handlers, and firstUpdated does not run twice.
    if (this.hasUpdated && !this._gesture) this._attachGesture();
  }

  /** 1 is fully open, 0 is off the bottom edge. */
  private _place(fraction: number, animated: boolean): void {
    const el = this._sheetEl;
    if (!el) return;
    el.style.transition = animated && !this._still() ? "" : "none";
    el.style.setProperty("--sheet-offset", `${(1 - fraction) * 100}%`);
    el.style.setProperty("--sheet-open", String(fraction));
  }

  protected _close = (): Promise<void> => this.dismiss();

  private _still = (): boolean => !this.animated || isReducedMotion();

  /** The press began on the backdrop. A sheet opened by holding a tile is
   *  under the finger before it lifts, and the click of that lift closed it. */
  private _pressedBackdrop = false;

  private _onPress(e: PointerEvent): void {
    this._pressedBackdrop = e.target === e.currentTarget;
  }

  private _onBackdrop(e: MouseEvent): void {
    const pressed = this._pressedBackdrop;
    this._pressedBackdrop = false;
    if (e.target !== e.currentTarget || !pressed) return;
    // The tap that opened the sheet can land on the backdrop under the same
    // click; without the guard it closes what it just opened.
    if (Date.now() - this._openedAt < POPUP_CLICK_GUARD_MS) return;
    this.dismiss();
  }

  private _onCancel(e: Event): void {
    // Escape: animate out instead of letting the browser close it in one frame.
    e.preventDefault();
    this.dismiss();
  }

  protected render(): TemplateResult {
    return html`
      <dialog @pointerdown=${this._onPress} @click=${this._onBackdrop} @cancel=${this._onCancel}>
        <!-- showModal() focuses the first focusable thing inside, which is a
             header button, and draws a ring round it on opening. The sheet
             itself takes the focus instead; Tab still reaches every button. -->
        <div class="sheet ${this.sheetClass()}" style=${this.sheetStyle()} role="document" tabindex="-1" autofocus>
          <div class="grip-zone"><div class="grip"></div></div>
          <div class="body">${this.renderContent()}</div>
        </div>
      </dialog>
    `;
  }

  static styles: CSSResultGroup = css`
    :host {
      display: contents;
    }

    dialog {
      border: none;
      padding: 0;
      margin: auto auto 0;
      width: 100%;
      max-width: min(${DETAIL_SHEET_MAX_WIDTH}px, 100vw);
      max-height: 92dvh;
      background: transparent;
      overflow: visible;
      color: var(--primary-text-color);
    }

    dialog:focus,
    dialog:focus-visible,
    .sheet:focus {
      outline: none;
    }

    :host([still]) dialog::backdrop {
      transition: none;
    }

    dialog::backdrop {
      background: rgba(0, 0, 0, 0);
      transition: background ${DETAIL_SHEET_SLIDE_MS}ms ${EASING};
    }
    :host([open]) dialog::backdrop {
      background: rgba(0, 0, 0, 0.5);
    }

    .sheet {
      --sheet-offset: 100%;
      --sheet-open: 0;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      max-height: 92dvh;
      border-radius: ${DETAIL_SHEET_RADIUS}px ${DETAIL_SHEET_RADIUS}px 0 0;
      background: var(--ha-card-background, var(--card-background-color, #1c1c1c));
      box-shadow: 0 -8px 32px rgba(0, 0, 0, 0.35);
      transform: translateY(var(--sheet-offset));
      transition: transform ${DETAIL_SHEET_SLIDE_MS}ms ${EASING};
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }

    /* The frosted surface every card in the suite has by default. What is in
       the sheet keeps its own surface or none: the detail card drops its
       frame inside a sheet, a popup's cards keep theirs. */
    .sheet.glass {
      background: ${glassBackground};
    }
    /* Over the scrim a light card at 55 % turns into a muddy grey. */
    .sheet.glass.light {
      background: color-mix(in srgb, var(--ha-card-background, var(--card-background-color)) 94%, transparent);
    }
    .sheet.glass {
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
    }

    .grip-zone {
      flex: 0 0 auto;
      display: grid;
      place-items: center;
      height: 22px;
      cursor: grab;
      touch-action: none;
    }
    .grip {
      width: ${DETAIL_GRIP_WIDTH}px;
      height: ${DETAIL_GRIP_HEIGHT}px;
      border-radius: 2px;
      background: currentColor;
      opacity: 0.3;
    }

    .body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: color-mix(in srgb, var(--primary-text-color) 30%, transparent) transparent;
      overscroll-behavior: contain;
      /* What unfolds in the sheet scrolls itself into view; the browser's
         scroll anchoring would jump there first and leave nothing to glide. */
      overflow-anchor: none;
      padding: 0 18px 20px;
    }
    .body.scrolled {
      -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 ${DETAIL_SHEET_SCROLL_FADE}px);
      mask-image: linear-gradient(to bottom, transparent 0, #000 ${DETAIL_SHEET_SCROLL_FADE}px);
    }

    /* A desktop is not a phone held in one hand: centred, all four corners
       round, and it fades in rather than climbing out of the bottom edge. */
    @media (min-width: 600px) and (min-height: 600px) {
      dialog {
        margin: auto;
      }
      .sheet {
        border-radius: ${DETAIL_SHEET_RADIUS}px;
        transform: translateY(calc((1 - var(--sheet-open)) * 24px));
        opacity: var(--sheet-open);
        transition:
          transform ${DETAIL_SHEET_SLIDE_MS}ms ${EASING},
          opacity ${DETAIL_SHEET_SLIDE_MS}ms ${EASING};
      }
      .grip-zone {
        height: 14px;
      }
      .grip {
        display: none;
      }
    }
  `;
}
