/**
 * M3 state layers for every card: a veil of the element's own content colour
 * over a button while it is hovered (8 %), focused or pressed (10 %).
 *
 * Painted as an inset box-shadow rather than a ::before/::after layer, because
 * many buttons already use their pseudo-elements (rings, badges, ink). An
 * inset shadow sits above the background and below the content, follows the
 * border radius, and needs no positioning. Everything is wrapped in :where(),
 * so it has no specificity: a card that styles its own box-shadow, or its own
 * hover, wins without having to know about this.
 *
 * Hover only where there is a pointer that hovers — on touch, :hover sticks
 * after a tap. Disabled controls get no layer.
 *
 * Shipped in the shared sheet every card adopts (motion.ts, syncStill).
 */
const LAYER = (percent: number) =>
  `box-shadow: inset 0 0 0 100vmax color-mix(in srgb, currentColor ${percent}%, transparent);`;

const TARGETS = `:where(button, [role="button"], [role="switch"], [role="checkbox"], [role="tab"], [role="menuitem"], [role="option"]):where(:not(:disabled, [aria-disabled="true"], .m3-no-state))`;

export const STATE_LAYER_CSS = `
@media (hover: hover) {
  ${TARGETS}:where(:hover) { ${LAYER(8)} }
}
${TARGETS}:where(:focus-visible) { ${LAYER(10)} }
${TARGETS}:where(:active) { ${LAYER(10)} }

/* A control that looks smaller than 48px still answers to a 48px touch:
   the hit area grows around it, the drawing does not. */
:where(.m3-target) { position: relative; }
:where(.m3-target)::after {
  content: "";
  position: absolute;
  inset: min(0px, calc((100% - 48px) / 2));
}
`;
