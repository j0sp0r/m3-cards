import { NAV_MINI_TITLE_END_HOLD_MS, NAV_MINI_TITLE_HOLD_MS, NAV_MINI_TITLE_SPEED } from "../const";

// What a name too long for its place does (`long_names`): end in "…", slide
// through once when it comes on screen, or keep sliding with pauses, as the
// title in the nav card's music bar does. A theme sets it for a whole
// dashboard with `m3-long-names: once`; a card's own setting wins.
//
// It works on what the cards already draw: every single-line name with an
// ellipsis is a scroll container, so the text moves by its `scrollLeft`,
// without an element of its own around it and without a layout per frame.
// Readings never slide: they are there to be read at a glance.

export const LONG_NAMES_VAR = "--m3-long-names";
export const LONG_NAMES = ["cut", "once", "slide"] as const;
export type LongNames = (typeof LONG_NAMES)[number];

/** The music bar's title is the model and slides by itself (shared/text-slide.ts). */
export const OWN_LONG_NAMES_CARDS: ReadonlySet<string> = new Set(["m3-nav-card"]);

export function isLongNames(value: unknown): value is LongNames {
  return (LONG_NAMES as readonly unknown[]).includes(value);
}

/** What the theme asks for, or a card this one sits in. */
export function inheritedLongNames(host: HTMLElement): LongNames | undefined {
  if (!host.isConnected) return undefined;
  const value = getComputedStyle(host).getPropertyValue(LONG_NAMES_VAR).trim().replace(/^["']|["']$/g, "");
  return isLongNames(value) ? value : undefined;
}

const HOLD = NAV_MINI_TITLE_HOLD_MS;
/** Sliding once, there is nothing to wait for but the eye arriving. */
const HOLD_ONCE = 1200;

export interface Slide {
  /** How far the text is moved, in px. */
  at: number;
  /** Until something moves, in ms; 0 while it does, undefined when it is over. */
  rest?: number;
}

/** Where a text `overflow` px too long stands `t` ms after it came on screen. */
export function slideAt(t: number, overflow: number, mode: "once" | "slide"): Slide {
  const hold = mode === "once" ? HOLD_ONCE : HOLD;
  const way = Math.max(800, (overflow / NAV_MINI_TITLE_SPEED) * 1000);
  const total = hold + way + NAV_MINI_TITLE_END_HOLD_MS + way;
  if (mode === "once" && t >= total) return { at: 0 };
  let p = t % total;
  if (p < hold) return { at: 0, rest: hold - p };
  p -= hold;
  const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;
  if (p < way) return { at: overflow * ease(p / way), rest: 0 };
  p -= way;
  if (p < NAV_MINI_TITLE_END_HOLD_MS) return { at: overflow, rest: NAV_MINI_TITLE_END_HOLD_MS - p };
  return { at: overflow * (1 - ease((p - NAV_MINI_TITLE_END_HOLD_MS) / way)), rest: 0 };
}

const NAME = /name|title|label|sub|area|where|preview|text/i;
const READING = /value|num|unit|time|price|state|status/i;

/** By its class: a name or a line under one, never a reading. */
export function isNameClass(cls: string): boolean {
  return NAME.test(cls) && !READING.test(cls);
}

const CANDIDATES = ["name", "title", "label", "sub", "area", "where", "preview", "text"].map((c) => `[class*="${c}"]`).join(",");

interface Line {
  key: string;
  overflow: number;
  since?: number;
}

/** Slides the long names of one card. Idle, it holds no timer and no frame. */
export class LongNameSlider {
  private _mode: LongNames = "cut";
  private _lines = new Map<HTMLElement, Line>();
  private _seen?: IntersectionObserver;
  private _size?: ResizeObserver;
  private _scan?: number;
  private _timer?: number;
  private _frame?: number;

  constructor(private readonly _host: HTMLElement) {}

  /** After every render: takes the mode over and looks for long names, soon. */
  public sync(mode: LongNames): void {
    if (mode !== this._mode) {
      this.stop();
      this._mode = mode;
    }
    if (mode === "cut") return;
    if (!this._size && typeof ResizeObserver !== "undefined") {
      this._size = new ResizeObserver(() => this._later());
      this._size.observe(this._host);
    }
    this._later();
  }

  public stop(): void {
    window.clearTimeout(this._scan);
    this._scan = undefined;
    this._rest();
    this._seen?.disconnect();
    this._seen = undefined;
    this._size?.disconnect();
    this._size = undefined;
    for (const el of this._lines.keys()) this._put(el, 0);
    this._lines.clear();
    this._mode = "cut";
  }

  /** Once per half second at most: a card may render far more often than its names change. */
  private _later(): void {
    this._scan ??= window.setTimeout(() => {
      this._scan = undefined;
      this._find();
    }, 500);
  }

  private _find(): void {
    const root = this._host.shadowRoot;
    if (!root || !this._host.isConnected || typeof IntersectionObserver === "undefined") return;
    this._seen ??= new IntersectionObserver((entries) => {
      for (const e of entries) {
        const line = this._lines.get(e.target as HTMLElement);
        if (!line) continue;
        if (e.isIntersecting) line.since ??= performance.now();
        else {
          line.since = undefined;
          this._put(e.target as HTMLElement, 0);
        }
      }
      this._run();
    });
    const found = new Set<HTMLElement>();
    for (const el of root.querySelectorAll<HTMLElement>(CANDIDATES)) {
      const overflow = el.scrollWidth - el.clientWidth;
      if (overflow <= 1 || !el.clientWidth || el.closest("[data-slide-key]:not([data-slide-key=''])")) continue;
      if (!isNameClass(el.getAttribute("class") ?? "")) continue;
      if (!this._lines.has(el)) {
        const style = getComputedStyle(el);
        if (style.textOverflow !== "ellipsis" || style.whiteSpace !== "nowrap" || style.overflowX !== "hidden") continue;
      }
      found.add(el);
      const key = `${el.textContent ?? ""}|${overflow}`;
      const line = this._lines.get(el);
      if (line?.key === key) continue;
      // Another text or another width: from the start, if it is on screen already.
      this._put(el, 0);
      this._lines.set(el, { key, overflow, since: line?.since === undefined ? undefined : performance.now() });
      if (!line) this._seen.observe(el);
    }
    for (const el of [...this._lines.keys()]) {
      if (found.has(el)) continue;
      this._put(el, 0);
      this._seen.unobserve(el);
      this._lines.delete(el);
    }
    this._run();
  }

  private _put(el: HTMLElement, at: number): void {
    // With the ellipsis on, the "…" would travel along over the text.
    const moved = at > 0;
    if (moved !== (el.style.textOverflow === "clip")) el.style.textOverflow = moved ? "clip" : "";
    if (moved || el.scrollLeft !== 0) el.scrollLeft = getComputedDirection(el) * at;
  }

  private _rest(): void {
    window.clearTimeout(this._timer);
    this._timer = undefined;
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
  }

  private readonly _run = (): void => {
    this._rest();
    if (this._mode === "cut") return;
    const now = performance.now();
    let next = Infinity;
    for (const [el, line] of this._lines) {
      if (line.since === undefined) continue;
      const { at, rest } = slideAt(now - line.since, line.overflow, this._mode);
      this._put(el, at);
      if (rest !== undefined) next = Math.min(next, rest);
    }
    if (next === 0) this._frame = requestAnimationFrame(this._run);
    else if (next < Infinity) this._timer = window.setTimeout(this._run, next + 5);
  };
}

/** scrollLeft counts backwards from the start in a right-to-left page. */
const getComputedDirection = (el: HTMLElement): 1 | -1 => (el.ownerDocument.documentElement.dir === "rtl" ? -1 : 1);
