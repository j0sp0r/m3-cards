import { FrameClock, buildWavePath, lerpStep } from "./wave";
import { VisibleTicker } from "./visible-ticker";

/**
 * The travelling wave of a progress bar, drawn frame by frame without
 * rendering the card. As reactive state, phase and amplitude rendered the whole
 * card sixty times a second for as long as a machine ran, on screen or not.
 *
 * The card's template says where a wave is (`data-wave`, `data-sweep`) and
 * leaves out its `d`; `paintWaves` fills it in, after every render and on every
 * frame while the card is on screen.
 */
export class WaveLoop {
  public phase = 0;
  public amplitude: number;
  /** Whether the wave is travelling, rather than only easing flat. */
  public travels = false;

  private _target: number;
  /** A folded card has no wave to move. */
  private _drawn = 0;
  private _ticking = false;
  private readonly _ticker: VisibleTicker;
  private readonly _frameClock = new FrameClock();

  constructor(
    host: HTMLElement,
    /** Draws the waves and says how many there are. */
    private readonly _paint: () => number,
    private readonly _opts: { speed: number; lerp: number; amplitude?: number },
  ) {
    this.amplitude = this._target = _opts.amplitude ?? 0;
    this._ticker = new VisibleTicker(host, () => this._tick());
    this._ticker.setCadence("frame");
  }

  /** Call from `updated`: draws what was just rendered and runs only while something moves. */
  public sync(travels: boolean, target: number): void {
    this.travels = travels;
    this._target = target;
    this._drawn = this._paint();
    this.resume();
  }

  /** Call from disconnectedCallback; `sync` starts it again. */
  public stop(): void {
    this._run(false);
  }

  /** Call from connectedCallback: a card put back on the page may not render. */
  public resume(): void {
    this._run(this._drawn > 0 && (this.travels || this.amplitude !== this._target));
  }

  private _run(on: boolean): void {
    if (on === this._ticking) return;
    this._ticking = on;
    if (on) this._ticker.connect();
    else this._ticker.disconnect();
  }

  private _tick(): void {
    const frames = this._frameClock.frames();
    if (this.travels) this.phase -= this._opts.speed * frames;
    this.amplitude = lerpStep(this.amplitude, this._target, this._opts.lerp, frames);
    if (Math.abs(this.amplitude - this._target) < 0.01) this.amplitude = this._target;
    this._paint();
    if (!this.travels && this.amplitude === this._target) this._run(false);
  }
}

/** Where a wave starts, how long it is and the height it swings around. */
export const waveAt = (startX: number, width: number, midY: number): string => `${startX},${width},${midY}`;

export interface WaveSweep {
  /** The moving part's share of the bar. */
  fraction: number;
  cycleMs: number;
  dotRadius: number;
}

/**
 * Draws every wave under `root`: `path[data-wave]` where it says, and in
 * `svg[data-sweep]` (its width) the segment that goes to and fro while there is
 * no percentage, with the track before and after it.
 */
export function paintWaves(root: ParentNode, loop: WaveLoop, wavelength: number, sweep: WaveSweep, now = performance.now()): number {
  for (const svg of root.querySelectorAll<SVGElement>("svg[data-sweep]")) {
    const width = Number(svg.dataset.sweep);
    const segment = width * sweep.fraction;
    // Parked in the middle while still.
    const t = loop.travels ? (now % sweep.cycleMs) / sweep.cycleMs : 0.5;
    const start = (t < 0.5 ? t * 2 : (1 - t) * 2) * Math.max(0, width - segment - sweep.dotRadius * 2);
    const end = start + segment;
    const trackEnd = Math.max(0, width - sweep.dotRadius);
    const wave = svg.querySelector<SVGElement>("path[data-wave]");
    if (wave) wave.dataset.wave = waveAt(start, segment, Number(wave.dataset.wave?.split(",")[2]));
    line(svg.querySelector(".before"), 0, start);
    line(svg.querySelector(".after"), end, trackEnd);
  }
  const waves = root.querySelectorAll<SVGElement>("path[data-wave]");
  for (const path of waves) {
    const [x, width, mid] = path.dataset.wave!.split(",").map(Number);
    path.setAttribute("d", buildWavePath(x, width, loop.amplitude, wavelength, loop.phase, mid));
  }
  return waves.length;
}

/** A line of no length would still show its round caps. */
function line(el: SVGElement | null, from: number, to: number): void {
  if (!el) return;
  el.style.display = to > from ? "" : "none";
  el.setAttribute("x1", String(from));
  el.setAttribute("x2", String(Math.max(from, to)));
}
