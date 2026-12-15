// The tap of an M3 Expressive button group: the pressed button widens a
// little and springs back, and its neighbours give way and return with it.

import { MEDIA_PRESS_PULSE_GROW, MEDIA_PRESS_PULSE_MS } from "../const";
import { isReducedMotion } from "./animation";

/**
 * Widens a button for a moment and lets it spring back. Width, not scale:
 * the row lays out around it, so what sits beside it moves aside and back,
 * which is the jump the buttons either side make. A pulse already running
 * on the button is replaced, so quick taps do not stack.
 */
export function pressPulse(el: HTMLElement | null | undefined): void {
  if (!el?.animate || isReducedMotion()) return;
  for (const a of el.getAnimations()) if ((a as Animation & { id?: string }).id === "press-pulse") a.cancel();
  const w = el.getBoundingClientRect().width;
  if (!w) return;
  const wide = w * (1 + MEDIA_PRESS_PULSE_GROW);
  const anim = el.animate(
    [
      { width: `${w}px`, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
      { width: `${wide}px`, offset: 0.3, easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
      { width: `${w - (wide - w) * 0.15}px`, offset: 0.72, easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
      { width: `${w}px` },
    ],
    { duration: MEDIA_PRESS_PULSE_MS },
  );
  anim.id = "press-pulse";
}

/**
 * The same pulse for a button sharing a row by flex-grow: its share swells
 * and settles, and the others give it the room and take it back.
 */
export function pressPulseShare(el: HTMLElement | null | undefined): void {
  if (!el?.animate || isReducedMotion()) return;
  for (const a of el.getAnimations()) if ((a as Animation & { id?: string }).id === "press-pulse") a.cancel();
  const grow = 1 + MEDIA_PRESS_PULSE_GROW * 2;
  const anim = el.animate(
    [
      { flexGrow: 1, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
      { flexGrow: grow, offset: 0.3, easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
      { flexGrow: 1 - (grow - 1) * 0.15, offset: 0.72, easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
      { flexGrow: 1 },
    ],
    { duration: MEDIA_PRESS_PULSE_MS },
  );
  anim.id = "press-pulse";
}
