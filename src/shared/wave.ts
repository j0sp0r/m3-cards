// Shared M3-Expressive sine-wave math, used by every wavy slider/bar in
// this project (progress-card's indicator, the light-card's brightness and
// color-temperature sliders).

// Wider than any screen; a wave past it is drawn only this far.
const WAVE_MAX_WIDTH_PX = 10_000;

// Builds an SVG path string for a horizontal sine wave, offset by startX so
// it can be positioned anywhere along a longer logical wave (keeps the
// pattern continuous across active/track splits).
//
// The wave is sampled every `step` px, but consecutive samples are joined
// with cubic Béziers rather than straight lines: each segment is a Hermite
// curve built from the sine's analytic slope at both ends, so the path
// matches the true curve instead of faceting into visible chords.
export function buildWavePath(
  startX: number,
  widthPx: number,
  amplitude: number,
  wavelength: number,
  phase: number,
  midY: number,
  step = 4,
): string {
  // The loop below runs once per `step` pixels, so an infinite width, or a
  // step that cannot move x, would never end — a value an entity sends
  // (a volume of 1e308, a duration of 0) must not be able to hang the page.
  if (!(widthPx > 0) || !Number.isFinite(widthPx) || !(step > 0)) return "";
  widthPx = Math.min(widthPx, WAVE_MAX_WIDTH_PX);
  const k = (2 * Math.PI) / wavelength;
  const yAt = (absX: number) => midY + amplitude * Math.sin(absX * k + phase);
  const slopeAt = (absX: number) => amplitude * k * Math.cos(absX * k + phase);

  const parts: string[] = [`M${startX.toFixed(2)},${yAt(startX).toFixed(2)}`];
  for (let x = 0; x < widthPx; ) {
    const nextX = Math.min(x + step, widthPx);
    // A cubic's control points sit a third of the span in, displaced by the
    // endpoint slope — that reproduces a sine arc to well under a pixel.
    const third = (nextX - x) / 3;
    const a = startX + x;
    const b = startX + nextX;
    const c1y = yAt(a) + slopeAt(a) * third;
    const c2y = yAt(b) - slopeAt(b) * third;
    parts.push(
      `C${(a + third).toFixed(2)},${c1y.toFixed(2)} ` +
        `${(b - third).toFixed(2)},${c2y.toFixed(2)} ` +
        `${b.toFixed(2)},${yAt(b).toFixed(2)}`,
    );
    x = nextX;
  }
  return parts.join(" ");
}

// Exponential lerp step, used to smoothly animate wave amplitude toward a
// target (e.g. collapsing to 0 when a card goes idle/off).
// `factor` is the share covered in one frame at 60 Hz; `frames` (FrameClock)
// makes it the same per second on any display.
export function lerpStep(current: number, target: number, factor: number, frames = 1): number {
  return current + (target - current) * (1 - (1 - factor) ** frames);
}

const FRAME_MS = 1000 / 60;
/** Longer than any slow frame: the loop was resting, and must not catch up. */
const PAUSE_MS = 250;

/**
 * How many 60 Hz frames have passed since the last one drawn. The waves' speeds
 * are per frame at 60 Hz; counted per frame drawn, a 120 Hz phone ran them at
 * twice the speed and a slow tablet at half.
 */
export class FrameClock {
  private _last?: number;

  public frames(now = performance.now()): number {
    const gap = this._last === undefined ? Infinity : now - this._last;
    this._last = now;
    return gap > PAUSE_MS ? 1 : Math.max(0, gap) / FRAME_MS;
  }
}
