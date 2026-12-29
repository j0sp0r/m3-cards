import type { ReactiveController, ReactiveControllerHost } from "lit";
import { FLOW_HEIGHT_ID, freeHeight } from "./fold-arrow";

// Tiles that come and go one by one, moving instead of jumping.
//
// shared/show-more.ts is for a list that opens and closes: rows only move up or
// down there. In a grid the tiles behind a gap also move sideways into it, from
// the start of one row to the end of the one above. Here each tile glides from
// where it stood to where it stands now, the card's height eases along with
// them, and a tile that is new fades in. A tile that goes is shrunk away by
// `leaveTile` first, while it still holds its place.

type Host = ReactiveControllerHost & HTMLElement & { renderRoot: ParentNode; hasUpdated?: boolean };

/** M3's emphasized easing: a long, soft landing and no overshoot. */
export const FLOW: KeyframeAnimationOptions = { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)" };
const LEAVE: KeyframeAnimationOptions = { duration: 200, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "forwards" };

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Shrinks and fades an element in its place. Take it out of the page once this has finished. */
export function leaveTile(el: HTMLElement): Animation {
  return el.animate({ opacity: 0, scale: 0.82 }, LEAVE);
}

export class TileFlow implements ReactiveController {
  private _last?: string;
  private _lastSkip?: string;
  private _pending?: { height: number; spots: Map<HTMLElement, Spot>; blocks: Map<HTMLElement, Spot> };
  private readonly _moves = new Map<HTMLElement, Animation>();

  /**
   * @param watch changes when a tile comes, goes or moves
   * @param skip changes when another motion moves the card ("show more")
   * @param moving selector of what glides
   * @param fading selector of what fades out where it stood when it goes
   */
  constructor(
    private readonly host: Host,
    private readonly watch: () => string,
    private readonly skip: () => string,
    private readonly allowed: () => boolean,
    private readonly moving: string,
    private readonly fading: string,
  ) {
    host.addController(this);
  }

  private _inner(): HTMLElement | null {
    return this.host.renderRoot.querySelector<HTMLElement>(".card-inner");
  }

  /** Middles, relative to the card: a tile that is being scaled keeps its middle. */
  private _spots(inner: HTMLElement, selector: string): Map<HTMLElement, Spot> {
    const box = inner.getBoundingClientRect();
    const zoom = inner.offsetWidth ? box.width / inner.offsetWidth : 1;
    const out = new Map<HTMLElement, Spot>();
    for (const el of Array.from(inner.querySelectorAll<HTMLElement>(selector))) {
      if (el.inert) continue; // fading out already
      const r = el.getBoundingClientRect();
      if (r.width) out.set(el, { x: (r.left + r.width / 2 - box.left) / zoom, y: (r.top + r.height / 2 - box.top) / zoom, w: el.offsetWidth, h: el.offsetHeight });
    }
    return out;
  }

  /** What can fade out if it goes; not what `leaveTile` has already taken from sight. */
  private _seen(inner: HTMLElement): Map<HTMLElement, Spot> {
    const out = this._spots(inner, this.fading);
    for (const el of out.keys()) {
      for (let at: HTMLElement | null = el; at && at !== inner; at = at.parentElement) {
        if (Number(getComputedStyle(at).opacity) > 0.05) continue;
        out.delete(el);
        break;
      }
    }
    return out;
  }

  hostUpdate(): void {
    const now = this.watch();
    const skip = this.skip();
    const changed = this._last !== undefined && now !== this._last;
    const skipped = skip !== this._lastSkip;
    this._last = now;
    this._lastSkip = skip;
    const inner = changed && !skipped && this.allowed() ? this._inner() : null;
    if (inner) this._pending = { height: inner.offsetHeight, spots: this._spots(inner, this.moving), blocks: this._seen(inner) };
  }

  hostUpdated(): void {
    const before = this._pending;
    this._pending = undefined;
    const inner = this._inner();
    if (!before || !inner || !before.height || typeof inner.animate !== "function") return;
    // One that is still gliding starts over from where it was seen last.
    this._moves.forEach((move) => move.cancel());
    this._moves.clear();
    freeHeight(inner);
    const height = inner.offsetHeight;
    if (height && Math.abs(height - before.height) > 1) {
      this._play(inner, FLOW_HEIGHT_ID, [
        { height: `${before.height}px`, overflow: "clip", boxSizing: "border-box" },
        { height: `${height}px`, overflow: "clip", boxSizing: "border-box" },
      ]);
    }
    for (const [el, now] of this._spots(inner, this.moving)) {
      const was = before.spots.get(el);
      if (!was) {
        el.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], FLOW);
        continue;
      }
      const dx = was.x - now.x;
      const dy = was.y - now.y;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) this._play(el, "", [{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }]);
    }
    for (const [el, was] of before.blocks) if (!el.isConnected) this._fade(inner, el, was);
  }

  private _play(el: HTMLElement, id: string, frames: Keyframe[]): void {
    const move = el.animate(frames, { ...FLOW, id });
    this._moves.set(el, move);
    move.onfinish = () => {
      if (this._moves.get(el) === move) this._moves.delete(el);
    };
  }

  /** Puts a block that has gone back for a moment, out of the flow, and fades it. */
  private _fade(inner: HTMLElement, el: HTMLElement, was: Spot): void {
    el.setAttribute("aria-hidden", "true");
    el.inert = true;
    Object.assign(el.style, {
      position: "absolute",
      left: `${was.x - was.w / 2 - inner.clientLeft}px`,
      top: `${was.y - was.h / 2 - inner.clientTop}px`,
      width: `${was.w}px`,
      height: `${was.h}px`,
      margin: "0",
      boxSizing: "border-box",
    });
    // First in the card, so that what glides passes over it.
    inner.prepend(el);
    const fade = el.animate({ opacity: 0, scale: 0.94 }, { duration: 160, easing: "ease-out", fill: "forwards" });
    fade.onfinish = fade.oncancel = () => el.remove();
  }
}
