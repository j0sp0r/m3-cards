import { css, unsafeCSS } from "lit";
import { springTransition } from "./motion";

// The mode rows of the climate and humidifier cards, as M3 Expressive's button
// groups. `separate` is the cards' own look and adds nothing.
//
// - `connected`: the buttons close up to one bar with small inner corners, and
//   the chosen one morphs into a full pill — as on the alarm and lock cards.
// - `grow`: the chosen button is wider and the others make room for it.
//
// A card puts the class on the row and keeps its own buttons: direct children,
// the chosen one with `.active`.

export type ModeButtonsStyle = "separate" | "connected" | "grow";

const GAP = 3;
const RADIUS_INNER = 8;
const RADIUS_PRESSED = 4;

export function modeButtonsClass(style: string | undefined): string {
  return style === "connected" ? "mb-group mb-connected" : style === "grow" ? "mb-group mb-grow" : "";
}

// `.card-inner` in front: the cards' own rules for these rows and buttons go
// up to three classes, and some come later in the sheet.
export const modeButtonsStyles = css`
  .card-inner:not(.no-animations) .mb-group > button {
    transition:
      ${unsafeCSS(springTransition(["border-radius", "flex-grow"], "fast-spatial"))},
      ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
  }

  .card-inner .mb-group.mb-connected {
    gap: ${unsafeCSS(GAP)}px;
  }
  .card-inner .mb-group.mb-connected > button {
    --mb-outer: 26px;
    --mb-inner: ${unsafeCSS(RADIUS_INNER)}px;
    border-radius: var(--mb-inner);
  }
  .card-inner .mb-group.mb-connected > button:first-child {
    border-start-start-radius: var(--mb-outer);
    border-end-start-radius: var(--mb-outer);
  }
  .card-inner .mb-group.mb-connected > button:last-child {
    border-start-end-radius: var(--mb-outer);
    border-end-end-radius: var(--mb-outer);
  }
  .card-inner .mb-group.mb-connected > button:active:not(:disabled) {
    --mb-inner: ${unsafeCSS(RADIUS_PRESSED)}px;
  }
  .card-inner .mb-group.mb-connected > button.active {
    border-radius: var(--mb-outer);
  }

  .card-inner .mb-group.mb-grow > button.active {
    flex-grow: 1.55;
  }
  .card-inner .mb-group.mb-grow > button:active:not(:disabled) {
    flex-grow: 1.8;
  }
`;
