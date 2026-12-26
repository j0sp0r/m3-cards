import { spring } from "./motion";

// What a fold takes away, leaving instead of being gone.
//
// The cards fold by not rendering a block any more, so it was gone in the
// first frame and the height eased around an empty box. Here the elements Lit
// has taken out are put back where they stood, out of the flow, for as long as
// the card closes over them, and fade out meanwhile. They are the removed
// elements themselves rather than copies: a copy of a custom element (every
// icon is one) starts out empty. What stays but moves up — the button under
// a list, the axis under its rows — glides there with the closing edge.
//
//   const before = standing(inner);          // before the change
//   ...
//   playLeaving(inner, before, animate);     // after it, once the height eases

interface Place {
  parent: HTMLElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Standing = Map<HTMLElement, Place>;

/** Showing for a moment longer is not worth restarting a stream or a whole card for. */
const LIVE = "video, iframe, object, dialog, hui-card, hui-image, ha-camera-stream, ha-hls-player, ha-web-rtc-player";

const MARK = "data-m3-leaving";
const HEAD = '[data-fold-part="icon"]';
/** How long the old head takes to go; the new one's text follows (folded-row.ts). */
export const HEAD_OUT = { duration: 90, easing: "linear" };

function scaleOf(inner: HTMLElement, box: DOMRect): number {
  // Rects are in screen pixels, styles in the card's own: they differ when an
  // ancestor is zoomed or scaled.
  return inner.offsetWidth ? box.width / inner.offsetWidth : 1;
}

/** Where the blocks of a card stand, and what is in them. Ends a leaving that still runs. */
export function standing(inner: HTMLElement | null): Standing {
  const out: Standing = new Map();
  if (!inner || typeof inner.getBoundingClientRect !== "function") return out;
  for (const ghost of Array.from(inner.querySelectorAll(`[${MARK}]`))) ghost.remove();
  const box = inner.getBoundingClientRect();
  const scale = scaleOf(inner, box);
  const note = (el: Element, parent: HTMLElement): void => {
    if (!(el instanceof HTMLElement)) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    out.set(el, { parent, x: (r.left - box.left) / scale, y: (r.top - box.top) / scale, w: r.width / scale, h: r.height / scale });
  };
  for (const block of Array.from(inner.children)) {
    note(block, inner);
    if (block instanceof HTMLElement) for (const row of Array.from(block.children)) note(row, block);
  }
  return out;
}

/** Plays what has gone since `before`, on the spring a closing card's height eases on. */
export function playLeaving(inner: HTMLElement | null, before: Standing | undefined, allowed: boolean): void {
  if (!inner || !before?.size || !allowed) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const box = inner.getBoundingClientRect();
  const scale = scaleOf(inner, box);
  const timing = spring("slow-effects", inner);

  // Measured before anything is moved, so one animation does not skew the next.
  const risen = new Map<HTMLElement, number>();
  for (const [el, was] of before) {
    if (inner.contains(el)) risen.set(el, was.y - (el.getBoundingClientRect().top - box.top) / scale);
  }
  for (const [el, dy] of risen) {
    // A row moves with its block; only its own share is left to play.
    const own = dy - (risen.get(before.get(el)!.parent) ?? 0);
    if (Math.abs(own) < 1 || getComputedStyle(el).transform !== "none") continue;
    el.animate([{ transform: `translateY(${own}px)` }, { transform: "none" }], timing);
  }

  for (const [el, was] of before) {
    if (el.isConnected || (was.parent !== inner && !inner.contains(was.parent))) continue;
    if (el.matches(LIVE) || el.querySelector(LIVE)) continue;
    el.setAttribute(MARK, "");
    el.setAttribute("aria-hidden", "true");
    el.inert = true;
    Object.assign(el.style, {
      position: "absolute",
      left: "0",
      top: "0",
      margin: "0",
      boxSizing: "border-box",
      width: `${was.w}px`,
      height: `${was.h}px`,
    });
    // First in its parent, so what glides up passes over it.
    was.parent.prepend(el);
    const now = el.getBoundingClientRect();
    el.style.left = `${was.x - (now.left - box.left) / scale}px`;
    el.style.top = `${was.y - (now.top - box.top) / scale}px`;
    // A head that a smaller one replaces goes first, or the two read over each other.
    const head = el.matches(HEAD) || !!el.querySelector(HEAD);
    const fade = el.animate({ opacity: 0 }, { ...(head ? HEAD_OUT : timing), fill: "forwards" });
    fade.onfinish = fade.oncancel = () => el.remove();
  }
}
