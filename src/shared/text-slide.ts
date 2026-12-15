// A line of text too long for its box slides to its end now and then, and
// back: still for a while first, so it mostly reads as a line. Used by the
// nav card's mini player and the media card's titles.
//
// The line (the clipping box) carries `scrolling` while it slides, so its CSS
// can drop the ellipsis and make the text an inline-block; the text element
// is what moves. Measured on every render but restarted only when the text or
// the room for it changed, which is kept on the line itself — a hass update
// every second would otherwise never let it move.

export interface TextSlideTiming {
  /** Still at the start this long, in ms. */
  hold: number;
  /** Still at the end this long, in ms. */
  endHold: number;
  /** Sliding speed, px per second. */
  speed: number;
}

export function syncTextSlide(line: HTMLElement, text: HTMLElement, enabled: boolean, timing: TextSlideTiming): void {
  // offsetWidth ignores the slide's transform, so this reads the same mid-slide.
  const overflow = Math.round(text.offsetWidth - line.clientWidth);
  const still = !enabled || overflow <= 1 || typeof text.animate !== "function";
  const key = still ? "" : `${text.textContent ?? ""}|${overflow}`;
  if (key === (line.dataset.slideKey ?? "")) return;
  line.dataset.slideKey = key;
  for (const a of text.getAnimations?.() ?? []) a.cancel();
  line.classList.toggle("scrolling", !still);
  if (still) return;
  const slide = Math.max(800, (overflow / timing.speed) * 1000);
  const total = timing.hold + slide + timing.endHold + slide;
  const at = (ms: number) => ms / total;
  const start = "translateX(0)";
  const end = `translateX(-${overflow}px)`;
  text.animate(
    [
      { transform: start, offset: 0 },
      { transform: start, offset: at(timing.hold), easing: "ease-in-out" },
      { transform: end, offset: at(timing.hold + slide) },
      { transform: end, offset: at(timing.hold + slide + timing.endHold), easing: "ease-in-out" },
      { transform: start, offset: 1 },
    ],
    { duration: total, iterations: Infinity },
  );
}
