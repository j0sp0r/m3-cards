import { spring, springTransition } from "./motion";
import { html, css, unsafeCSS, type TemplateResult } from "lit";
import { HEADING_ARROW, HEADING_ARROW_RADIUS, HEADING_ARROW_RADIUS_COLLAPSED, HEADING_ARROW_TINT } from "../const";
import { foregroundOn, tintOn } from "./color-config";
import { foldedRowStyles } from "./folded-row";

// The chevron that says "this card folds".
//
// The heading card drew it first, the room card copied it, and the two vacuum
// cards made three — at which point a fourth hand-rolled copy is how a suite
// stops looking like one thing. It is a small shape, but it is a shape people
// learn: a 26px tinted square that becomes a circle when the card is folded,
// with the chevron turning to point the way it will move.
//
// The radius morph is the part worth keeping honest. Folded is the *circle*,
// not the square: a folded card is a closed thing, and the roundest shape
// reads that way without needing a second colour.

export interface FoldArrowOptions {
  folded: boolean;
  /** The element resolving the tint — needed for the theme-aware mix. */
  host: HTMLElement;
  label: string;
  onToggle: (e: Event) => void;
}

export function renderFoldArrow(options: FoldArrowOptions): TemplateResult {
  // Neutral on every card: the colour belongs to the icon and to what needs
  // looking at, not to the control every card has.
  const background = tintOn(options.host, "var(--primary-text-color)", undefined, HEADING_ARROW_TINT);
  return html`
    <button
      class="m3-fold ${options.folded ? "folded" : ""}"
      style=${`background: ${background}; color: ${foregroundOn("var(--secondary-text-color)", background, 3, options.host)};`}
      aria-expanded=${String(!options.folded)}
      aria-label=${options.label}
      @click=${options.onToggle}
    >
      <ha-icon icon="mdi:chevron-down"></ha-icon>
    </button>
  `;
}

export const foldArrowStyles = css`
  ${foldedRowStyles}
  /* A header's own trailing content with the chevron after it (CardFold.right). */
  .m3-fold-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 0 0 auto;
  }

  .m3-fold {
    position: relative;
    flex: 0 0 auto;
    width: ${HEADING_ARROW}px;
    height: ${HEADING_ARROW}px;
    border: none;
    border-radius: ${HEADING_ARROW_RADIUS}px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    --mdc-icon-size: 18px;
    transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
  }

  /* A 26px arrow, a finger-sized target. */
  .m3-fold::after {
    content: "";
    position: absolute;
    inset: -11px -12px -11px -7px;
  }

  /* The icon turns, not the button — rotating the whole thing would carry the
     square's corners round with it and read as a spin rather than a fold. */
  .m3-fold ha-icon {
    transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
  }

  .m3-fold.folded {
    border-radius: ${HEADING_ARROW_RADIUS_COLLAPSED}px;
  }

  .m3-fold.folded ha-icon {
    transform: rotate(-90deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .m3-fold,
    .m3-fold ha-icon {
      transition: none;
    }
  }
`;

// The fold inside a status pill: the pill says what the card is doing and,
// with a chevron at its end, is also the control that opens it — one element
// in the corner instead of a figure and a separate arrow beside it.

/** The chevron a pill carries when it folds the card; it turns when open. */
export function renderPillChevron(folded: boolean): TemplateResult {
  return html`<ha-icon class="pill-chevron ${folded ? "" : "open"}" icon="mdi:chevron-down"></ha-icon>`;
}

export const pillChevronStyles = css`
  .pill-chevron {
    display: flex;
    --mdc-icon-size: 16px;
    width: 16px;
    height: 16px;
    margin-left: 2px;
    margin-right: -2px;
    transition: ${unsafeCSS(springTransition(["transform"], "fast-spatial"))};
  }

  .pill-chevron.open {
    transform: rotate(180deg);
  }

  button.pill-toggle {
    border: none;
    font-family: inherit;
    cursor: pointer;
  }

  button.pill-toggle:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .no-animations .pill-chevron {
    transition: none;
  }
`;

/**
 * How long the card takes to grow or shrink into its folded or open height:
 * the settle time of M3's default spatial spring, which the fold moves on
 * (shared/motion.ts). For timers that wait for the fold to finish.
 */
export function foldEaseMs(host?: Element | null): number {
  return spring("default-spatial", host).duration;
}

/**
 * Keeps a card's blocks at their own height while the card's height moves.
 *
 * `.card-inner` is a flex column. Held shorter than its content, it squeezes
 * whatever has a height it may give up — a "show more" button went from 44px
 * to the height of its text and back on every unfold. For as long as the
 * movement runs nothing shrinks; the box clips instead.
 */
export function holdBlocks(box: Element | null | undefined, timing: KeyframeAnimationOptions): void {
  for (const block of Array.from(box?.children ?? [])) {
    if (typeof block.animate !== "function") continue;
    // `fill` is left out: a block must be free again once the card stands still.
    block.animate([{ flexShrink: 0 }, { flexShrink: 0 }], { duration: timing.duration });
  }
}

/**
 * Eases a card from the height it had before a fold to the one it has after.
 *
 * The cards fold by leaving blocks out of the render, so the change itself is
 * instant; this plays it back as a movement — the card grows or shrinks, and
 * what appears is uncovered by the growing edge rather than popping in. Call
 * it with the height measured before the change, once the update is done.
 * Nothing happens under reduced motion, with `animation: off`, or when the
 * height did not change.
 *
 * @returns how much the card grows, negative when it closes, 0 when nothing plays
 */
export function easeFoldHeight(inner: HTMLElement | null, before: number, allowed: boolean): number {
  if (!inner || !allowed || !before) return 0;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return 0;
  // A fold still running holds the box at its own height: tapped again
  // mid-way, the card would measure no change and then jump the rest.
  freeHeight(inner);
  const after = inner.offsetHeight;
  if (!after || Math.abs(after - before) < 2) return 0;
  // Growing may overshoot a little — that is the spring. Shrinking may not:
  // below its end height a clipped box cuts into what stays (a heading, a
  // card's own header), so it closes on the effects spring, which never does.
  const timing = spring(after > before ? "default-spatial" : "slow-effects", inner);
  holdBlocks(inner, timing);
  inner.animate(
    [
      // alignContent: a grid held taller than its rows would stretch them.
      { height: `${before}px`, overflow: "hidden", alignContent: "start" },
      { height: `${after}px`, overflow: "hidden", alignContent: "start" },
    ],
    { ...timing, id: FOLD_ANIMATION_ID },
  );
  return after - before;
}

const FOLD_ANIMATION_ID = "m3-fold";
/** The height a grid of tiles moves the card by (shared/tile-flow.ts). */
export const FLOW_HEIGHT_ID = "m3-flow-height";

/** Ends whatever still holds the card at a height of its own, so it can be measured. */
export function freeHeight(inner: HTMLElement): void {
  for (const a of inner.getAnimations?.() ?? []) if (a.id === FOLD_ANIMATION_ID || a.id === FLOW_HEIGHT_ID) a.cancel();
}

/**
 * The blocks of a card's column before a fold changes it, so the ones an
 * unfold adds can be told from the ones that stayed.
 */
export function foldBlocks(inner: HTMLElement | null): Set<Element> {
  return new Set(inner ? Array.from(inner.children) : []);
}

/**
 * Lets the blocks an unfold has just added come in, rather than stand there
 * finished while the growing edge uncovers them: each fades in from a few
 * pixels up, one shortly after the other, over the same time the height
 * eases. Same conditions as `easeFoldHeight`.
 */
export function fadeInNewBlocks(inner: HTMLElement | null, before: Set<Element>, allowed: boolean): void {
  if (!inner || !allowed || !before.size) return;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  let index = 0;
  for (const child of Array.from(inner.children)) {
    // A new head whose icon travels here (folded-row.ts) is there at once.
    if (child.querySelector?.('[data-fold-part="icon"]')) continue;
    if (before.has(child) || !(child instanceof HTMLElement) || typeof child.animate !== "function") continue;
    // Opacity on the effects spring (never overshoots), the drop on the spatial one.
    const delay = Math.min(index, FOLD_FADE_MAX_STEPS) * FOLD_FADE_STAGGER_MS;
    child.animate([{ opacity: 0 }, { opacity: 1 }], { ...spring("default-effects", inner), delay, fill: "backwards" });
    child.animate(
      [{ transform: `translateY(-${FOLD_FADE_RISE}px)` }, { transform: "none" }],
      { ...spring("default-spatial", inner), delay, fill: "backwards" },
    );
    index++;
  }
}

/** How far a block that an unfold adds drops in from. */
const FOLD_FADE_RISE = 8;
/** The pause between one added block and the next. */
const FOLD_FADE_STAGGER_MS = 35;
/** After this many, the rest come in together, so a long card is not slow to settle. */
const FOLD_FADE_MAX_STEPS = 5;
