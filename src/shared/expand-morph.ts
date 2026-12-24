// The move between a compact card (row, tile, pill) and the full card it
// opens into with `expand_on_tap`, and back.
//
// The two are different renders, so the switch itself is instant. This plays
// it back as one surface changing shape: the card's frame eases from the size
// and corners it had to the new ones, the growing edge uncovers the content,
// and the blocks inside come in one shortly after the other. Collapsing runs
// the same way, smaller.

import { isReducedMotion } from "./animation";
import { spring } from "./motion";

/** The frame before the switch. */
export interface MorphSnapshot {
  width: number;
  height: number;
  radius: string;
}

// The frame moves on M3's default spatial spring, the blocks fade on the
// default effects spring (shared/motion.ts).
const BLOCK_RISE_PX = 10;
const BLOCK_STAGGER_MS = 30;
const BLOCK_MAX_STEPS = 6;

/** Reads the card's frame. Call before the switch renders (in `willUpdate`). */
export function snapshotCard(root: ParentNode): MorphSnapshot | undefined {
  const card = root.querySelector("ha-card");
  if (!(card instanceof HTMLElement)) return undefined;
  const r = card.getBoundingClientRect();
  if (!r.width || !r.height) return undefined;
  return { width: r.width, height: r.height, radius: visibleRadius(getComputedStyle(card).borderRadius, r.width, r.height) };
}

/**
 * The corner radius as it shows. A pill is drawn with 999px, which the
 * browser caps at half its height; eased from 999px to 28px on a growing
 * frame, the corners pass through hundreds of pixels and the card turns
 * into an egg. Easing between the shown radii keeps a pill a pill.
 */
function visibleRadius(css: string, width: number, height: number): string {
  const px = parseFloat(css);
  if (!Number.isFinite(px)) return css;
  return `${Math.min(px, width / 2, height / 2)}px`;
}

/**
 * Eases the new frame from the snapshot's shape to its own and lets its
 * blocks come in. Call once the switch has rendered (in `updated`); no need
 * to await it. Nothing moves under reduced motion or with `animation: off`.
 */
export async function playExpandMorph(root: ParentNode, before: MorphSnapshot | undefined, allowed: boolean): Promise<void> {
  if (!before || !allowed || isReducedMotion()) return;
  const card = root.querySelector("ha-card");
  if (!(card instanceof HTMLElement) || typeof card.animate !== "function") return;
  // Home Assistant's ha-card is a Lit element: a new one shows its content
  // only after its own first render. Measured before that it is an empty
  // frame. Its render settles in microtasks, so waiting for it still comes
  // before the next frame is painted.
  const pending = (card as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete;
  if (pending) await pending.catch(() => undefined);
  if (!card.isConnected) return;
  const r = card.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const radius = visibleRadius(getComputedStyle(card).borderRadius, r.width, r.height);
  const widthChanges = Math.abs(r.width - before.width) > 1;
  const from: Keyframe = { height: `${before.height}px`, borderRadius: before.radius, overflow: "hidden" };
  const to: Keyframe = { height: `${r.height}px`, borderRadius: radius, overflow: "hidden" };
  if (widthChanges) {
    from.width = `${before.width}px`;
    to.width = `${r.width}px`;
  }
  // Measured before the frame starts moving, at its final size.
  const inner = card.querySelector(".card-inner");
  const ir = inner?.getBoundingClientRect();
  const innerRadius = inner && ir ? visibleRadius(getComputedStyle(inner).borderRadius, ir.width, ir.height) : radius;
  // Shrinking on the effects spring, which never overshoots: below its end
  // height the clipped frame cuts into what stays (as in fold-arrow.ts).
  const frame = spring(r.height > before.height ? "default-spatial" : "slow-effects", card);
  const fade = spring("default-effects", card);
  card.animate([from, to], frame);

  // The surface itself is often .card-inner, with its own 999px for a pill:
  // stretched over the growing or shrinking frame, that radius drew an egg
  // while the frame's corners were right. It eases with the frame.
  if (inner instanceof HTMLElement && typeof inner.animate === "function") {
    inner.animate([{ borderRadius: before.radius }, { borderRadius: innerRadius }], frame);
  }

  // The blocks of the new render: each fades in from a little above, in order.
  const blocks = inner ? Array.from(inner.children) : [];
  const growing = r.height > before.height;
  blocks.forEach((block, i) => {
    if (!(block instanceof HTMLElement) || typeof block.animate !== "function") return;
    // The first block starts with the frame, so the surface is never an
    // empty shape while it grows. Opacity on the effects spring (it must not
    // overshoot), the small drop on the spatial one.
    const delay = Math.min(i, BLOCK_MAX_STEPS) * BLOCK_STAGGER_MS;
    block.animate([{ opacity: 0 }, { opacity: 1 }], { ...fade, delay, fill: "backwards" });
    block.animate(
      [{ transform: growing ? `translateY(-${BLOCK_RISE_PX}px)` : "scale(0.96)" }, { transform: "none" }],
      { ...frame, delay, fill: "backwards" },
    );
  });
}
