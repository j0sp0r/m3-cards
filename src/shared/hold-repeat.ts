// A step button that repeats while it is held.
//
// A pause first, so a tap stays one step, then steady, then faster. A mouse
// steps on the press. A finger steps on the release, or once it has been held:
// the same touch may be the start of a scroll, and scrolling past a card must
// not change its value.

/** Held this long, a button starts repeating. */
export const HOLD_DELAY_MS = 400;
/** The repeat, and the faster one after a few steps. */
export const HOLD_REPEAT_MS = 160;
export const HOLD_FAST_MS = 70;
export const HOLD_FAST_AFTER = 8;
/** A finger that lifts this far from where it landed was not tapping. */
export const TAP_SLOP_PX = 16;

export interface HoldHandlers {
  down: (e: PointerEvent) => void;
  up: (e?: PointerEvent) => void;
  click: (e: MouseEvent) => void;
  menu: (e: Event) => void;
}

export interface HoldPace {
  repeat: number;
  fast: number;
  /** Steps at the first pace. */
  fastAfter: number;
}

export class HoldRepeat {
  private _delay?: ReturnType<typeof setTimeout>;
  private _repeat?: ReturnType<typeof setTimeout>;
  private _pointerStep = false;
  /** A finger is down and has not stepped yet; where it landed. */
  private _touch?: { x: number; y: number };

  constructor(private readonly _pace: HoldPace = { repeat: HOLD_REPEAT_MS, fast: HOLD_FAST_MS, fastAfter: HOLD_FAST_AFTER }) {}

  /**
   * Handlers for one button. The click a pointer press also produces is
   * swallowed; a click from the keyboard (Enter, Space) steps once.
   */
  hold(step: () => void): HoldHandlers {
    return {
      down: (e: PointerEvent) => {
        if (e.button !== 0) return;
        this.stop();
        this._pointerStep = true;
        if (e.pointerType === "touch") this._touch = { x: e.clientX, y: e.clientY };
        else step();
        let n = 0;
        const again = () => {
          this._touch = undefined;
          step();
          n += 1;
          this._repeat = setTimeout(again, n >= this._pace.fastAfter ? this._pace.fast : this._pace.repeat);
        };
        this._delay = setTimeout(again, HOLD_DELAY_MS);
      },
      // Release, leaving the button and the browser taking the gesture for a
      // scroll all end here. Only the first of them is a tap.
      up: (e?: PointerEvent) => {
        const from = this._touch;
        this.stop();
        if (from && e?.type === "pointerup" && Math.hypot(e.clientX - from.x, e.clientY - from.y) <= TAP_SLOP_PX) step();
        // No click follows a scroll, so there is none to swallow.
        if (e?.type === "pointercancel") this._pointerStep = false;
      },
      click: (e: MouseEvent) => {
        // detail 0: a click the keyboard made. A pointer's click was a step
        // already, on its pointerdown.
        if (e.detail === 0 && !this._pointerStep) step();
        this._pointerStep = false;
      },
      menu: (e: Event) => e.preventDefault(),
    };
  }

  stop(): void {
    clearTimeout(this._delay);
    clearTimeout(this._repeat);
    this._delay = undefined;
    this._repeat = undefined;
    this._touch = undefined;
  }
}
