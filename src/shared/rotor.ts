import { css, unsafeCSS } from "lit";
import { springTransition } from "./motion";

// A fan's rotor: a shape that turns as fast as the fan runs and gains petals
// with the speed. The turning is one Web Animation whose `playbackRate`
// changes, so a new speed eases in without a jump and the compositor does the
// work; the shape inside it morphs by `clip-path`.

/** The same number of points for every outline, so one morphs into the next. */
const POINTS = 96;

/** Scaled by the largest radius of all, so nothing sticks out while it turns. */
export function rotorOutline(radius: (angle: number) => number): string {
  const pts = Array.from({ length: POINTS }, (_, i) => {
    const t = (i / POINTS) * 2 * Math.PI;
    return [t, radius(t)] as const;
  });
  const max = Math.max(...pts.map(([, r]) => r));
  const at = ([t, r]: readonly [number, number]): string =>
    `${(50 + (50 * r * Math.sin(t)) / max).toFixed(1)}% ${(50 - (50 * r * Math.cos(t)) / max).toFixed(1)}%`;
  return `polygon(${pts.map(at).join(",")})`;
}

const petals =
  (count: number, distance: number) =>
  (t: number): number => {
    const s = (2 * Math.PI) / count;
    const a = t - Math.round(t / s) * s;
    return distance * Math.cos(a) + Math.sqrt(Math.max(0, (1 - distance) ** 2 - (distance * Math.sin(a)) ** 2));
  };

const SHAPES = [
  rotorOutline(() => 1),
  rotorOutline(petals(4, 0.42)),
  rotorOutline(petals(8, 0.66)),
  rotorOutline((t) => 1 + 0.07 * Math.cos(12 * t)),
] as const;

/** Circle while off, then four petals, eight, and twelve small lobes at the top. */
export function rotorShape(speed: number): string {
  return SHAPES[speed <= 0 ? 0 : speed <= 0.34 ? 1 : speed <= 0.67 ? 2 : 3];
}

/** Turns per second for a speed from 0 to 1; negative turns the other way. */
export function rotorRate(speed: number, reverse = false): number {
  return speed <= 0 ? 0 : (0.14 + 0.72 * Math.min(1, speed)) * (reverse ? -1 : 1);
}

const EASE_MS = 700;
/** Far from 0: a negative rate would otherwise run out at the start and end there. */
const MIDDLE = 1e8;

/** Turns one element. The four-bladed glyph always comes to rest upright. */
export class Rotor {
  private _el?: Element;
  private _anim?: Animation;
  private _rate = 0;
  private _goal = 0;
  private _raf?: number;
  private _paused = false;

  /** Call after every render: the element may be another one, or gone. */
  attach(el: Element | null | undefined): void {
    if ((el ?? undefined) === this._el) return;
    this.detach();
    this._el = el ?? undefined;
  }

  detach(): void {
    this._stopEasing();
    this._anim?.cancel();
    this._anim = undefined;
    this._el = undefined;
    this._rate = 0;
    this._goal = 0;
  }

  /** Off screen nothing turns. */
  set paused(paused: boolean) {
    if (paused === this._paused) return;
    this._paused = paused;
    if (!this._anim) return;
    if (paused) {
      this._stopEasing();
      this._anim.pause();
      this._rate = this._goal;
    } else if (this._goal) {
      this._anim.playbackRate = this._goal;
      this._anim.play();
    } else this._rest();
  }

  /** `animate` false: no motion at all, for `animation: off` and reduced motion. */
  to(rate: number, animate: boolean): void {
    if (!animate) {
      if (this._anim) {
        const el = this._el;
        this.detach();
        this._el = el;
      }
      return;
    }
    if (rate === this._goal || !this._el) return;
    if (!this._anim) {
      if (!rate || typeof this._el.animate !== "function") return;
      this._anim = this._el.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], {
        duration: 1000,
        iterations: Infinity,
      });
      this._anim.pause();
      this._anim.currentTime = MIDDLE;
    }
    this._goal = rate;
    this._stopEasing();
    if (this._paused) {
      this._rate = rate;
      return;
    }
    if (rate) this._ease(rate);
    else this._coast();
  }

  private _ease(rate: number): void {
    const anim = this._anim!;
    const from = this._rate;
    const start = performance.now();
    const step = (now: number): void => {
      const k = Math.min(1, Math.max(0, now - start) / EASE_MS);
      this._rate = from + (rate - from) * (1 - (1 - k) ** 3);
      // 0 would hold the animation; passing through it is what a reversal does.
      anim.playbackRate = this._rate || 0.001;
      if (anim.playState !== "running") anim.play();
      this._raf = k < 1 ? requestAnimationFrame(step) : undefined;
    };
    this._raf = requestAnimationFrame(step);
  }

  /** Runs out to the next quarter turn at the speed it had. */
  private _coast(): void {
    const anim = this._anim!;
    const from = this._rate;
    this._rate = 0;
    if (!from) return this._rest();
    const { begin, end, duration } = coastPath(Number(anim.currentTime ?? MIDDLE), from);
    const start = performance.now();
    anim.pause();
    const step = (now: number): void => {
      const k = Math.min(1, Math.max(0, now - start) / duration);
      anim.currentTime = begin + (end - begin) * (1 - (1 - k) ** 3);
      if (k < 1) this._raf = requestAnimationFrame(step);
      else this._rest();
    };
    this._raf = requestAnimationFrame(step);
  }

  private _rest(): void {
    this._raf = undefined;
    this._rate = 0;
    this._anim?.cancel();
    this._anim = undefined;
  }

  private _stopEasing(): void {
    if (this._raf !== undefined) cancelAnimationFrame(this._raf);
    this._raf = undefined;
  }
}

/** Where a rotor at `time` (1000 = one turn), turning at `rate`, comes to rest. */
export function coastPath(time: number, rate: number): { begin: number; end: number; duration: number } {
  const quarter = time / 250;
  const end = (rate > 0 ? Math.ceil(quarter + 0.4) : Math.floor(quarter - 0.4)) * 250;
  // Three: the cubic ease-out sets off at three times its mean speed.
  return { begin: time, end, duration: (3 * Math.abs(end - time)) / Math.abs(rate) };
}

/**
 * `.rotor > .rotor-spin > i + ha-icon`. Position sits on the outside, the
 * rotation inside it, the shape inside that. Size in `--rotor`; colours in
 * `--rotor-fill` and `--rotor-ink`.
 */
export const rotorStyles = css`
  .rotor {
    position: relative;
    flex: none;
    width: var(--rotor);
    height: var(--rotor);
  }
  .rotor-spin {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--rotor-ink);
    --mdc-icon-size: calc(var(--rotor) * 0.5);
  }
  .rotor-spin > i {
    position: absolute;
    inset: 0;
    background: var(--rotor-fill);
    transition:
      ${unsafeCSS(springTransition(["clip-path"], "default-spatial"))},
      ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
  }
  .rotor-spin > ha-icon {
    position: relative;
    display: flex;
    transition: ${unsafeCSS(springTransition(["color"], "default-effects"))};
  }
`;
