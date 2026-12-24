import {
  DOCK_MAX_HEIGHT_SHARE,
  DOCK_MIN_WIDTH_SHARE,
  DOCK_SCAN_BUDGET,
  ROOM_SCROLL_MARGIN,
  ROOM_SCROLL_MAX_MS,
  ROOM_SCROLL_MS,
} from "../const";
import { foldEaseMs, easeFoldHeight } from "./fold-arrow";
import { playLeaving, type Standing } from "./leaving";

// Bringing a card that has just unfolded into view, above whatever bar is
// docked over the bottom of the screen. The room card worked this out first;
// the camera card unfolds the same way and should move the page the same way,
// so it lives here rather than in a copy that drifts.

/**
 * How much of the bottom of the window something is parked over — a
 * navigation bar from this suite sits on top of the view, so the bottom of the
 * window is not the bottom of what can be seen.
 *
 * Asking the point what covers it looked like the tidy way to do this and does
 * not work: `elementsFromPoint` hands back the shadow host rather than what is
 * inside it, and following the hosts down one branch at a time walks into
 * whichever subtree paints on top — on a real dashboard that is the card being
 * scrolled, not the navigation bar two sections away. So the tree is walked
 * instead, and every element that is pinned to the viewport and lies across the
 * bottom edge counts, wherever in the shadow DOM it happens to live.
 */
export function bottomDock(): number {
  const viewport = window.innerHeight;
  const edge = viewport - 2;
  const minWidth = window.innerWidth * DOCK_MIN_WIDTH_SHARE;
  let covered = 0;
  let budget = DOCK_SCAN_BUDGET;

  const stack: (Element | ShadowRoot)[] = [document.body];
  while (stack.length && budget-- > 0) {
    const node = stack.pop()!;
    if (node instanceof Element) {
      const position = getComputedStyle(node).position;
      if (position === "fixed" || position === "sticky") {
        const rect = node.getBoundingClientRect();
        // Across the bottom edge and wide enough to be a bar rather than a
        // floating button, which leaves plenty of room beside it. The height
        // test is per element and not a check on the result: a dashboard has
        // several viewport-sized fixed layers — the background, the dialog
        // host — and every one of them crosses the bottom edge. Taking the
        // largest first and rejecting it afterwards throws the bar away with
        // them, which is exactly what happened here.
        const inset = viewport - rect.top;
        if (
          rect.top <= edge &&
          rect.bottom >= edge &&
          rect.width >= minWidth &&
          inset <= viewport * DOCK_MAX_HEIGHT_SHARE
        ) {
          covered = Math.max(covered, inset);
        }
      }
      if (node.shadowRoot) stack.push(node.shadowRoot);
    }
    stack.push(...node.children);
  }

  return covered;
}

/**
 * The thing that actually scrolls above an element.
 *
 * `scrollIntoView` finds this by itself and was the first choice for exactly
 * that reason, but it also owns the timing, and the browser's smooth scroll is
 * slower than a card opening under a finger wants to be. Driving the scroll by
 * hand means finding the scroller by hand — up the tree and out through each
 * shadow root, since a Lovelace view is several of them deep.
 */
export function scrollParent(start: Element): Element {
  let node: Node | null = start;
  while (node) {
    if (node instanceof ShadowRoot) {
      node = node.host;
      continue;
    }
    if (node instanceof Element && node !== start) {
      const overflow = getComputedStyle(node).overflowY;
      if (
        (overflow === "auto" || overflow === "scroll" || overflow === "overlay") &&
        node.scrollHeight > node.clientHeight + 1
      ) {
        return node;
      }
    }
    node = node.parentNode;
  }
  return document.scrollingElement ?? document.documentElement;
}

/** Fast out of the gate, gentle into the stop — Material's usual shape. */
function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Options for one reveal. */
export interface RevealOptions {
  /** Milliseconds for the scroll; clamped to `ROOM_SCROLL_MAX_MS`. @default ROOM_SCROLL_MS */
  duration?: number;
  /** False jumps straight there (`animation: off`, reduced motion). */
  animate: boolean;
}

/**
 * Scrolls a card into view as it unfolds, over a set time rather than the
 * browser's own smooth scroll, which is slower than a card opening under a
 * finger wants to be.
 */
export class ScrollReveal {
  private _frame?: number;

  constructor(private readonly _host: HTMLElement) {}

  cancel(): void {
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
  }

  /**
   * `growth` is how much taller the card is about to get: the final height is
   * known before the box has grown into it, so the scroll can run alongside
   * the fold rather than after it. Nothing happens when the card will be
   * fully visible anyway.
   */
  reveal(growth: number, options: RevealOptions): void {
    const rect = this._host.getBoundingClientRect();
    const bottomLimit = window.innerHeight - bottomDock() - ROOM_SCROLL_MARGIN;
    const grow = Math.max(0, growth);
    const finalBottom = rect.bottom + grow;
    const fitsBelow = finalBottom <= bottomLimit;
    const tooTall = finalBottom - rect.top > bottomLimit;

    if (fitsBelow && rect.top >= 0) return;

    // A card taller than the space left over cannot be shown whole, so its top
    // is what matters; anything else is aligned by its bottom, which is the
    // edge that was hidden.
    const shift = tooTall ? rect.top - ROOM_SCROLL_MARGIN : finalBottom - bottomLimit;
    this._scrollBy(shift, options);
  }

  /**
   * The destination is re-asked every frame instead of being worked out once.
   * A card that is unfolding is still growing the page, and a page cannot be
   * scrolled to a place that does not exist yet: computing the limit at the
   * moment of the tap meant the first movement was whatever little room there
   * happened to be, and the real travel only came afterwards. Two movements,
   * one after the other, when the fold and the scroll should be one gesture.
   */
  private _scrollBy(shift: number, options: RevealOptions): void {
    this.cancel();
    if (Math.abs(shift) < 1) return;

    const scroller = scrollParent(this._host);
    const from = scroller.scrollTop;
    const desired = from + shift;
    const reachable = (): number =>
      Math.min(Math.max(0, scroller.scrollHeight - scroller.clientHeight), Math.max(0, desired));

    const duration = Math.max(0, Math.min(ROOM_SCROLL_MAX_MS, options.duration ?? ROOM_SCROLL_MS));
    if (duration === 0 || !options.animate) {
      scroller.scrollTop = reachable();
      return;
    }

    // Out of room for now means the fold is what is holding the scroll back,
    // so the scroll keeps pace with it and the two land together.
    const span = Math.abs(reachable() - desired) > 1 ? Math.max(duration, foldEaseMs()) : duration;

    const started = performance.now();
    const step = (now: number): void => {
      const progress = Math.min(1, (now - started) / span);
      const wanted = from + (desired - from) * easeOut(progress);
      scroller.scrollTop = Math.min(Math.max(0, scroller.scrollHeight - scroller.clientHeight), Math.max(0, wanted));
      this._frame = progress < 1 ? requestAnimationFrame(step) : undefined;
    };
    this._frame = requestAnimationFrame(step);
  }
}

/** What a folding card needs to say about scrolling when it opens. */
export interface FoldScrollOptions {
  animate: boolean;
  /** `scroll_on_expand` */
  scroll?: boolean;
  /** `scroll_duration` */
  duration?: number;
  /** What stood in the card before a closing (`standing`), to leave with it. */
  before?: Standing;
}

/**
 * The fold every folding card shares, once the folded or opened layout has
 * rendered: the height eases from where it was, and an opening card with
 * `scroll_on_expand` scrolls into view alongside it — aimed at the final
 * height, then once more when it has grown into it.
 */
export function easeAndReveal(
  reveal: ScrollReveal,
  inner: HTMLElement | null,
  before: number,
  opening: boolean,
  options: FoldScrollOptions,
): void {
  const after = inner?.offsetHeight ?? 0;
  easeFoldHeight(inner, before, options.animate);
  if (!opening) playLeaving(inner, options.before, options.animate);
  if (!opening || !options.scroll) return;
  const go = (growth: number) => reveal.reveal(growth, { duration: options.duration, animate: options.animate });
  go(after - before);
  window.setTimeout(() => go(0), foldEaseMs() + 40);
}
