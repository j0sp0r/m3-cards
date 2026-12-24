import { BUTTON_SHAPE_ON_RADIUS, MINI_ACTIVE_FILL_TINT } from "../const";
import { foregroundOn, tintOn } from "./color-config";

// The button card's state channel, for the cards that sit beside buttons:
// while the device is on or busy, the corners tighten to the buttons' active
// radius (`shape_by_state`) and the card can take a wash of its colour
// (`active_fill`), as a lamp's brightness fill does. Off, a card keeps the
// radius it was given — a large card turned into a capsule would read as a
// different thing, not as the same thing switched off.

export interface StateShapeConfig {
  shape_by_state?: boolean;
  active_fill?: boolean;
  radius?: number;
}

/** The radius to draw, in px: the active one while on and asked for, else the card's own. */
export function stateRadius(cfg: StateShapeConfig | undefined, active: boolean, fallback: number): number {
  return cfg?.shape_by_state === true && active ? BUTTON_SHAPE_ON_RADIUS : (cfg?.radius ?? fallback);
}

/** A `background: …;` declaration for the card while on, or "" when not asked for or off. */
export function stateFill(host: HTMLElement, cfg: StateShapeConfig | undefined, active: boolean, color: string): string {
  if (cfg?.active_fill !== true || !active) return "";
  return ` background: ${tintOn(host, color, undefined, MINI_ACTIVE_FILL_TINT)};`;
}

/**
 * The accent as text or line on `active_fill`: the fill is the same colour, and
 * an ink picked for the card faded into it. Undefined without a fill.
 */
export function stateFillInk(
  host: HTMLElement,
  cfg: StateShapeConfig | undefined,
  active: boolean,
  color: string,
  ratio = 4.5,
): string | undefined {
  if (cfg?.active_fill !== true || !active) return undefined;
  return foregroundOn(color, tintOn(host, color, undefined, MINI_ACTIVE_FILL_TINT), ratio, host);
}
