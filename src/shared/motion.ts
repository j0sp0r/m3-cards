import { STATE_LAYER_CSS } from "./state-layer";
// Motion as Material 3 defines it: springs, not fixed durations.
//
// M3 (and M3 Expressive) specify motion as six spring tokens. "Spatial"
// springs move position, size and shape and may overshoot; "effects" springs
// change colour and opacity and never do. Small things take the fast spring,
// cards and sheets the default one, full-screen moves the slow one. A spring
// decides its own duration — how long it takes to settle — so the scatter of
// fixed milliseconds the cards grew over time folds into these six.
//
// CSS cannot run a spring, but `linear()` can trace one: the curve is
// sampled here from the damped-oscillator solution and handed over as a
// piecewise-linear easing with the settle time as its duration. Browsers
// without `linear()` (Safari before 17.2 — old wall-panel iPads) get the
// standard bezier at the same duration instead.
//
// Two schemes: `expressive` (default; springier spatial motion) and
// `standard`. A theme picks one with `--m3-motion: standard`. The values are
// published as CSS custom properties on the page (`--m3-spring-<token>` and
// `--m3-spring-<token>-ms`), so card styles can use them in a `transition`,
// and `spring()` hands the same pair to the Web Animations API.
//
// `animation: off` and reduced motion are not this module's business: they
// decide *whether* something moves (shared/animation.ts), this decides how.

import { STANDARD_EASING } from "./animation";

export type SpringToken =
  | "fast-spatial"
  | "default-spatial"
  | "slow-spatial"
  | "fast-effects"
  | "default-effects"
  | "slow-effects";

export type MotionScheme = "expressive" | "standard";

interface SpringParams {
  /** Damping ratio: 1 is critically damped (no overshoot), below 1 overshoots. */
  damping: number;
  /** Stiffness with a unit mass: the natural frequency is its square root. */
  stiffness: number;
}

export const SPRING_TOKENS: readonly SpringToken[] = [
  "fast-spatial",
  "default-spatial",
  "slow-spatial",
  "fast-effects",
  "default-effects",
  "slow-effects",
];

const EFFECTS: Record<"fast-effects" | "default-effects" | "slow-effects", SpringParams> = {
  "fast-effects": { damping: 1, stiffness: 3800 },
  "default-effects": { damping: 1, stiffness: 1600 },
  "slow-effects": { damping: 1, stiffness: 800 },
};

/** M3's spring tokens, standard and expressive schemes (effects are shared). */
export const SPRINGS: Record<MotionScheme, Record<SpringToken, SpringParams>> = {
  standard: {
    "fast-spatial": { damping: 0.9, stiffness: 1400 },
    "default-spatial": { damping: 0.9, stiffness: 700 },
    "slow-spatial": { damping: 0.9, stiffness: 300 },
    ...EFFECTS,
  },
  expressive: {
    "fast-spatial": { damping: 0.6, stiffness: 800 },
    "default-spatial": { damping: 0.8, stiffness: 380 },
    "slow-spatial": { damping: 0.8, stiffness: 200 },
    ...EFFECTS,
  },
};

/** How close to rest counts as settled: well under a pixel on a card. */
const SETTLE = 0.002;
/** Samples in the traced curve. Enough that the overshoot keeps its shape. */
const SAMPLES = 40;

/** Progress (0 → 1) of a spring released from rest at 0 towards 1, at `t` seconds. */
export function springProgress({ damping, stiffness }: SpringParams, t: number): number {
  const w0 = Math.sqrt(stiffness);
  if (damping >= 1) {
    // Critically damped: the fastest approach without overshoot.
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  }
  const wd = w0 * Math.sqrt(1 - damping * damping);
  const decay = Math.exp(-damping * w0 * t);
  return 1 - decay * (Math.cos(wd * t) + ((damping * w0) / wd) * Math.sin(wd * t));
}

/** Milliseconds until the spring stays within SETTLE of rest. */
export function springDurationMs({ damping, stiffness }: SpringParams): number {
  const w0 = Math.sqrt(stiffness);
  // Walk the envelope rather than the curve: the curve crosses 1 on every
  // swing, the envelope only falls.
  const envelope = (t: number): number =>
    damping >= 1
      ? Math.exp(-w0 * t) * (1 + w0 * t)
      : Math.exp(-damping * w0 * t) / Math.sqrt(1 - damping * damping);
  let t = 0;
  while (envelope(t) > SETTLE && t < 5) t += 0.005;
  return Math.round(t * 1000);
}

/** The spring as a CSS `linear()` easing over its own duration. */
export function springLinear(params: SpringParams): string {
  const duration = springDurationMs(params) / 1000;
  const points: string[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const value = i === SAMPLES ? 1 : springProgress(params, (duration * i) / SAMPLES);
    points.push(String(Math.round(value * 10000) / 10000));
  }
  return `linear(${points.join(", ")})`;
}

/** Whether `linear()` easing is understood. False before Safari 17.2. */
export const SUPPORTS_LINEAR_EASING: boolean =
  typeof CSS !== "undefined" && typeof CSS.supports === "function"
    ? CSS.supports("transition-timing-function", "linear(0, 1)")
    : false;

export interface Spring {
  easing: string;
  duration: number;
}

const cache = new Map<string, Spring>();

function resolve(scheme: MotionScheme, token: SpringToken, linear: boolean): Spring {
  const key = `${scheme}|${token}|${linear}`;
  let hit = cache.get(key);
  if (!hit) {
    const params = SPRINGS[scheme][token];
    hit = {
      easing: linear ? springLinear(params) : STANDARD_EASING,
      duration: springDurationMs(params),
    };
    cache.set(key, hit);
  }
  return hit;
}

/** The scheme a theme asked for on or above `host`; expressive unless it says standard. */
export function motionSchemeOf(host?: Element | null): MotionScheme {
  if (!host || typeof getComputedStyle !== "function") return "expressive";
  return getComputedStyle(host).getPropertyValue("--m3-motion").trim() === "standard" ? "standard" : "expressive";
}

/** Easing and duration for a Web Animations call. */
export function spring(token: SpringToken, host?: Element | null): Spring {
  return resolve(motionSchemeOf(host), token, SUPPORTS_LINEAR_EASING);
}

/** The custom properties a scheme publishes, for the page or one card. */
export function springCssVars(scheme: MotionScheme, linear = SUPPORTS_LINEAR_EASING): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const token of SPRING_TOKENS) {
    const s = resolve(scheme, token, linear);
    vars[`--m3-spring-${token}`] = s.easing;
    vars[`--m3-spring-${token}-ms`] = `${s.duration}ms`;
  }
  return vars;
}

const STYLE_ID = "m3-cards-motion";

/**
 * Publishes the expressive springs on the page once, as custom properties on
 * `:root` that every card's shadow tree inherits. A theme that sets its own
 * values wins, as with any theme variable.
 */
export function installMotionVars(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  const body = Object.entries(springCssVars("expressive"))
    .map(([k, v]) => `${k}: ${v};`)
    .join(" ");
  // `:where` keeps the specificity at zero, below anything a theme sets.
  style.textContent = `:where(:root) { ${body} }`;
  document.head.appendChild(style);
}

/**
 * A card under a theme with `--m3-motion: standard` carries the standard
 * springs on its own element instead. Called when the card connects.
 */
export function applyMotionScheme(host: HTMLElement): void {
  if (motionSchemeOf(host) !== "standard") return;
  for (const [k, v] of Object.entries(springCssVars("standard"))) host.style.setProperty(k, v);
}

/** `transition` shorthand for properties on one spring, through the published variables. */
export function springTransition(properties: string[], token: SpringToken): string {
  return properties
    .map((p) => `${p} var(--m3-spring-${token}-ms, ${resolve("expressive", token, false).duration}ms) var(--m3-spring-${token}, ${STANDARD_EASING})`)
    .join(", ");
}

// ---- "off means off" ----------------------------------------------------------
//
// `animation: off` used to be honoured card by card, and an audit found the
// gaps: a fold arrow that still turned, info chips with no gate at all, a
// detail card whose `no-animations` class no rule read. So the card base
// (shared/templated-card.ts) marks a still card with the `m3-still`
// attribute, and this one sheet — adopted into every card's shadow root —
// stops every CSS transition in it, and does the same under reduced motion.
//
// Transitions only. Keyframe animations can carry information (the doorbell's
// countdown drain, a spinner while something loads) and stay with each card.
// A transition that *is* information — the check-in card's hold-to-confirm
// fill — opts out with the `m3-keep-motion` class.

// Keyframe animations are not switched off but run in an instant: a fill of
// `forwards` still lands, so an entrance from opacity 0 ends visible, and a
// loop (a pulse, a spinner) plays once and stops.
const STILL_RULES = `
  transition: none !important;
  animation-duration: 0.01ms !important;
  animation-delay: 0s !important;
  animation-iteration-count: 1 !important;
`;
const STILL_CSS = `
:host([m3-still]) :not(.m3-keep-motion),
:host([m3-still]) :not(.m3-keep-motion)::before,
:host([m3-still]) :not(.m3-keep-motion)::after {${STILL_RULES}}
@media (prefers-reduced-motion: reduce) {
  :host :not(.m3-keep-motion),
  :host :not(.m3-keep-motion)::before,
  :host :not(.m3-keep-motion)::after {${STILL_RULES}}
}
`;

let stillSheet: CSSStyleSheet | undefined | null;

function sharedStillSheet(): CSSStyleSheet | null {
  if (stillSheet !== undefined) return stillSheet;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STILL_CSS + STATE_LAYER_CSS);
    stillSheet = sheet;
  } catch {
    stillSheet = null; // No constructable sheets (Safari < 16.4): a <style> instead.
  }
  return stillSheet;
}

const adopted = new WeakSet<Node>();

/** Marks the card still or moving, and makes sure the sheet that acts on it is in its shadow root. */
export function syncStill(host: HTMLElement, still: boolean): void {
  host.toggleAttribute("m3-still", still);
  const root = host.shadowRoot;
  if (!root || adopted.has(root)) return;
  adopted.add(root);
  const sheet = sharedStillSheet();
  if (sheet && "adoptedStyleSheets" in root) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } else if (typeof document !== "undefined") {
    const style = document.createElement("style");
    style.textContent = STILL_CSS + STATE_LAYER_CSS;
    root.appendChild(style);
  }
}
