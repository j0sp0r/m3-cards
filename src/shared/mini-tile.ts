import { css, unsafeCSS } from "lit";
import { BUTTON_SHAPE_ON_ICON_RADIUS } from "../const";
import { glassCardStyles } from "./glass-card";

// The tile of the mini cards: icon and on/off button on top, name and status
// under them, minus / target / plus at the bottom. The mini climate card and
// the mini humidifier card (#187) share it, so that side by side on a
// dashboard they are one pair rather than two designs.
export const miniTileStyles = css`
  ${glassCardStyles}

  /* See the note in m3-button-card: ha-card is a size container, so a
     percentage height that does not resolve leaves it at 0. This card had no
     min-height at all, so in a masonry column it collapsed entirely — host
     included.

     112px is the smallest height at which the compact layout still fits
     without clipping — measured, not chosen. A floor has to be low enough
     that it never overrides a height someone configured: 168px, the natural
     full-layout height, looked right on its own but silently forced a
     configured 110px tile up to 168 and broke the compact mode that exists
     for exactly those sizes. The three sizes below 112px that this does
     raise were already clipping their own content before it. */
  :host {
    display: grid;
    min-height: calc(112px + 24px * max(0, var(--m3-font-scale, 1) - 1));
  }

  /* Hides itself (shared/card-hidden.ts): no place taken in any container. */
  :host([hidden]) {
    display: none !important;
  }

  ha-card {
    border-radius: 28px;
    container-type: size;
  }

  /* .card-inner's glass/solid background and border come from
     glassCardStyles. Only the layout this card differs on is set here. */
  /* Rounding follows the state, as on the button cards. */
  .card-inner,
  ha-card {
    transition: border-radius 0.35s cubic-bezier(0.2, 0, 0, 1), background 0.35s ease;
  }
  .card-inner {
    gap: 10px;
    padding: var(--m3-group-padding, 12px 10px);
    border-radius: 28px;
  }

  ha-card.unavailable .power-btn,
  ha-card.unavailable .stepper-row {
    opacity: 0.4;
    pointer-events: none;
  }

  .header {
    display: grid;
    grid-template-columns: auto 1fr auto;
    grid-template-areas:
      "icon .    power"
      "text text text";
    gap: 8px 10px;
    align-items: start;
  }

  .icon-swatch {
    grid-area: icon;
    flex-shrink: 0;
    width: 48px;
    height: 48px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--m3-icon-background, var(--m3-icon-inactive-bg));
    color: var(--m3-icon-inactive-color);
    cursor: pointer;
    transition: all 0.35s cubic-bezier(0.2, 0, 0, 1);
  }

  .icon-swatch.active {
    background: var(--m3-icon-background, var(--m3-icon-active-bg));
    color: var(--m3-icon-active-color);
  }

  .icon-swatch:focus-visible,
  .text-block:focus-visible,
  .stepper-value:focus-visible {
    outline: 2px solid var(--m3-icon-active-color, var(--primary-color));
    outline-offset: 2px;
    border-radius: 8px;
  }

  .icon-swatch ha-icon {
    --mdc-icon-size: 24px;
  }

  .power-btn {
    grid-area: power;
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    border: none;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--m3-power-inactive-bg);
    color: var(--m3-power-inactive-color);
    cursor: pointer;
    padding: 0;
    transition: all 0.35s cubic-bezier(0.2, 0, 0, 1);
  }

  /* shape_by_state: the button cards' icon well — a circle while off, a
     squircle while on — instead of the other way round. */
  .power-btn.shaped {
    border-radius: 50%;
  }
  .power-btn.shaped.active {
    border-radius: ${unsafeCSS(BUTTON_SHAPE_ON_ICON_RADIUS)};
  }

  .power-btn:disabled {
    cursor: default;
  }

  .power-btn.active {
    border-radius: 50%;
    background: var(--m3-power-active-bg);
    color: var(--m3-power-active-color);
  }

  .power-btn ha-icon {
    --mdc-icon-size: 18px;
  }

  .card-inner.no-animations .icon-swatch,
  .card-inner.no-animations .power-btn,
  .card-inner.no-animations .stepper-btn,
  .card-inner.no-animations .bound {
    transition: none;
  }

  .card-inner.no-animations .stepper-btn:active {
    transform: none;
  }

  .text-block {
    grid-area: text;
    display: flex;
    flex-direction: column;
    gap: 2px;
    cursor: pointer;
    min-width: 0;
  }

  .name {
    font-size: calc(16px * var(--m3-font-scale, 1));
    font-weight: 700;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--primary-text-color);
  }

  .status {
    font-size: calc(13px * var(--m3-font-scale, 1));
    opacity: 0.7;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--primary-text-color);
  }

  .stepper-row {
    display: flex;
    height: 40px;
    flex-shrink: 0;
    gap: 2px;
    margin-top: auto;
  }

  .target-input {
    width: 3.6ch;
    padding: 0;
    margin: 0;
    border: none;
    border-bottom: 2px solid var(--primary-color);
    border-radius: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: center;
    outline: none;
  }

  /* Held for a repeat: no text selection, no callout, no double-tap zoom. */
  .stepper-btn {
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .stepper-btn {
    flex: 1;
    border: none;
    font-size: calc(18px * var(--m3-font-scale, 1));
    font-weight: 500;
    color: var(--primary-text-color);
    background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    transition:
      background 0.35s cubic-bezier(0.2, 0, 0, 1),
      border-radius 0.35s cubic-bezier(0.2, 0, 0, 1),
      transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .stepper-btn:active {
    transform: scale(0.88);
  }

  .stepper-btn:disabled {
    cursor: default;
  }

  .stepper-btn.minus {
    border-radius: 20px 8px 8px 20px;
    background: var(--m3-minus-bg);
  }

  .stepper-btn.plus {
    border-radius: 8px 20px 20px 8px;
    background: var(--m3-plus-bg);
  }

  .stepper-value {
    flex: 1.3;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-low, 4%), var(--ha-card-background, var(--card-background-color)));
    text-align: center;
    font-size: calc(16px * var(--m3-font-scale, 1));
    font-weight: 600;
    color: var(--primary-text-color);
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A band has two numbers where a single setpoint has one, and this row is
     40px tall on a tile meant to sit two-up on a phone — there is no room
     for a second pair of buttons. So the buttons shrink to the width of
     their glyph, both bounds are printed at full strength in the colour of
     the end they are, and the lit one is the one the buttons move. */
  .stepper-row.range .stepper-btn {
    flex: 0 0 40px;
  }

  .bound {
    flex: 1;
    min-width: 0;
    border: none;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-low, 4%), var(--ha-card-background, var(--card-background-color)));
    font-family: inherit;
    font-size: calc(15px * var(--m3-font-scale, 1));
    font-weight: 700;
    color: var(--m3-bound-ink, var(--primary-text-color));
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: all 0.35s cubic-bezier(0.2, 0, 0, 1);
  }

  /* Only the fill and the ink change between the two, never the size: the
     unlit bound is a number to read, not a number to squint at. */
  .bound.selected {
    background: var(--m3-bound-bg);
    color: var(--m3-bound-color);
  }

  .bound:disabled {
    cursor: default;
  }

  .bound:focus-visible {
    outline: 2px solid var(--m3-icon-active-color, var(--primary-color));
    outline-offset: -2px;
  }

  @container (max-width: 230px) {
    .stepper-row.range .stepper-btn {
      flex: 0 0 32px;
    }

    .bound {
      font-size: calc(13px * var(--m3-font-scale, 1));
    }
  }

  @container (max-height: 150px) {
    .header {
      grid-template-areas: "icon text power";
      align-items: center;
    }

    .icon-swatch {
      width: 32px;
      height: 32px;
      border-radius: 50%;
    }

    .icon-swatch ha-icon {
      --mdc-icon-size: 16px;
    }
  }

  @container (max-height: 150px) and (max-width: 230px) {
    .header {
      grid-template-columns: 1fr auto;
      grid-template-areas: "text power";
    }

    .icon-swatch {
      display: none;
    }
  }

  /* Safari gained color-mix() in 16.2, and an iPod touch 7 or an iPad Air 2
     stops at iOS 15. A plain declaration before each mix cannot serve as the
     fallback: every one of them contains var(), which defers the check until
     after substitution, where failure yields unset rather than the previous
     declaration — the tint did not fade, the fill disappeared entirely. This
     block is the one those browsers alone can see; the tint is what it gives
     up. Backticks are not allowed in here: this is a css template literal. */
  @supports not (color: color-mix(in srgb, red 50%, blue)) {
    .stepper-btn {
      background: var(--ha-card-background, var(--card-background-color));
    }
    .stepper-value {
      background: var(--ha-card-background, var(--card-background-color));
    }
    .bound {
      background: var(--ha-card-background, var(--card-background-color));
    }
  }
`;
