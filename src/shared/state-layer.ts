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
 * Only for what looks like a button. A header, a text block or a chart column
 * that opens the details has no surface of its own, and the veil drew a grey
 * box there out of nothing: those carry `m3-no-state`. Whatever is left without
 * corners of its own gets 16px ones, so no veil is ever a square.
 *
 * A control inside another (the power button in a header that opens the
 * details) is the one that is pressed: `:active` and `:hover` reach its
 * ancestors too, but only the innermost control shows its layer.
 *
 * Hover only where there is a pointer that hovers — on touch, :hover sticks
 * after a tap. Disabled controls get no layer.
 *
 * Shipped in the shared sheet every card adopts (motion.ts, syncStill).
 */
const LAYER = (percent: number) =>
  `box-shadow: inset 0 0 0 100vmax color-mix(in srgb, currentColor ${percent}%, transparent);`;

const CONTROLS = `button, [role="button"], [role="switch"], [role="checkbox"], [role="tab"], [role="menuitem"], [role="option"]`;
const TARGETS = `:where(${CONTROLS}):where(:not(:disabled, [aria-disabled="true"], .m3-no-state))`;
/** Anything in a control that takes the pointer for itself. */
const INNER = `:where(${CONTROLS}, input, [role="slider"])`;

export const STATE_LAYER_CSS = `
@media (hover: hover) {
  ${TARGETS}:where(:hover) { ${LAYER(8)} }
}
${TARGETS}:where(:focus-visible) { ${LAYER(10)} }
${TARGETS}:where(:active) { ${LAYER(10)} }
/* ha-card brings its corners from its own :host, which this would override. */
${TARGETS}:where(:not(ha-card)):where(:hover, :focus-visible, :active) { border-radius: 16px; }
@media (hover: hover) {
  ${TARGETS}:where(:has(${INNER}:hover)) { box-shadow: none; }
}
${TARGETS}:where(:has(${INNER}:active)) { box-shadow: none; }

/* A control that looks smaller than 48px still answers to a 48px touch:
   the hit area grows around it, the drawing does not. */
:where(.m3-target) { position: relative; }
:where(.m3-target)::after {
  content: "";
  position: absolute;
  inset: min(0px, calc((100% - 48px) / 2));
}
`;
