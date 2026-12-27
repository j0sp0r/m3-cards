import { INTENT_SLOP_PX } from "./slider-intent";

// A list row that is swiped away, to either side.
//
// The row follows the finger 1:1 and its two neighbours lean along a little;
// at the threshold they let go and the ground under the row fills up. Vertical
// movement stays the page's (`touch-action: pan-y` on the row, as for the
// sliders in slider-intent.ts), and the browser taking the gesture, for its
// own way back from the screen's edge say, always ends in the row returning.
//
// Markup: `.slot` holds `.under` and `.row`, which binds the handlers. State
// goes onto the slot as `data-drag`, `data-armed` and `data-left`, not as
// classes, which the next render would overwrite.

/** Share of the row's width that has to be passed, and its limit in px. */
const THRESHOLD = 0.35;
const THRESHOLD_MAX_PX = 140;
/** A flick: this fast (px/ms), over at least this far. */
const FLICK_SPEED = 0.5;
const FLICK_MIN_PX = 32;
const LEAN = 0.1;

/** Whether letting go here takes the row away. */
export function swipesAway(distance: number, speed: number, width: number): boolean {
  if (Math.abs(distance) > Math.min(THRESHOLD_MAX_PX, width * THRESHOLD)) return true;
  return Math.abs(distance) >= FLICK_MIN_PX && Math.abs(speed) >= FLICK_SPEED && Math.sign(speed) === Math.sign(distance);
}

interface Gesture {
  id: number;
  x: number;
  y: number;
  lastX: number;
  lastT: number;
  speed: number;
  row: HTMLElement;
  slot: HTMLElement;
  active: boolean;
  armed: boolean;
}

export class SwipeAway {
  private _g?: Gesture;
  private _moved = false;

  constructor(
    private readonly _on: {
      /** Whether the row may be swiped at all. */
      allowed: (slot: HTMLElement) => boolean;
      away: (slot: HTMLElement, direction: 1 | -1) => void;
      still: () => boolean;
      armed?: () => void;
    },
  ) {}

  /** The press that just ended was a swipe: its click is none. */
  get moved(): boolean {
    return this._moved;
  }

  readonly down = (e: PointerEvent): void => {
    this._moved = false;
    const row = e.currentTarget as HTMLElement;
    const slot = row.parentElement;
    if (this._g || e.button || !slot || !this._on.allowed(slot)) return;
    // With a mouse the text of an open entry can be marked, and a wide table
    // scrolls under any pointer.
    const path = e.composedPath();
    const inside = path.slice(0, path.indexOf(row)) as HTMLElement[];
    if (e.pointerType === "mouse" && inside.some((n) => n.classList?.contains("body"))) return;
    if (inside.some((n) => n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(n instanceof Element ? getComputedStyle(n).overflowX : ""))) return;
    this._g = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastT: e.timeStamp, speed: 0, row, slot, active: false, armed: false };
  };

  readonly move = (e: PointerEvent): void => {
    const g = this._g;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.active) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < INTENT_SLOP_PX) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        this._g = undefined;
        return;
      }
      g.active = true;
      this._moved = true;
      // From here, so that the row does not jump by the slop.
      g.x += Math.sign(dx) * INTENT_SLOP_PX;
      try {
        g.row.setPointerCapture(e.pointerId);
      } catch {
        /* released already */
      }
      g.slot.dataset.drag = "";
    }
    const d = e.clientX - g.x;
    const dt = e.timeStamp - g.lastT;
    if (dt > 0) {
      g.speed = 0.6 * ((e.clientX - g.lastX) / dt) + 0.4 * g.speed;
      g.lastT = e.timeStamp;
      g.lastX = e.clientX;
    }
    const armed = swipesAway(d, 0, g.row.offsetWidth);
    if (armed !== g.armed) {
      g.armed = armed;
      g.slot.toggleAttribute("data-armed", armed);
      if (armed) this._on.armed?.();
    }
    g.slot.toggleAttribute("data-left", d < 0);
    g.row.style.transform = `translateX(${d}px)`;
    this._lean(g, armed || this._on.still() ? 0 : d * LEAN);
  };

  readonly up = (e: PointerEvent): void => this._end(e, true);
  readonly cancel = (e: PointerEvent): void => this._end(e, false);

  /** The card leaves the page, or the row does: nothing stays half way. */
  reset(): void {
    const g = this._g;
    this._g = undefined;
    if (g?.active) this._home(g);
  }

  private _end(e: PointerEvent, released: boolean): void {
    const g = this._g;
    if (!g || e.pointerId !== g.id) return;
    this._g = undefined;
    if (!g.active) return;
    // The click follows the release at once; after it a key press is a press.
    window.setTimeout(() => (this._moved = false), 0);
    const d = e.clientX - g.x;
    // A finger that stopped before it let go was not flicking.
    const speed = e.timeStamp - g.lastT > 80 ? 0 : g.speed;
    this._lean(g, 0);
    if (released && swipesAway(d, speed, g.row.offsetWidth)) this._on.away(g.slot, d < 0 ? -1 : 1);
    else this._home(g);
  }

  private _home(g: Gesture): void {
    this._lean(g, 0);
    g.slot.removeAttribute("data-armed");
    // The row springs back by its transition; the ground stays till it is there.
    g.slot.dataset.drag = "back";
    g.row.style.transform = "";
    window.setTimeout(() => {
      if (g.slot.dataset.drag === "back") delete g.slot.dataset.drag;
    }, 350);
  }

  private _lean(g: Gesture, d: number): void {
    for (const n of [g.slot.previousElementSibling, g.slot.nextElementSibling]) {
      const row = n?.querySelector<HTMLElement>(".row");
      if (row) row.style.transform = d ? `translateX(${d}px)` : "";
    }
  }
}
