import { html, css, nothing, type TemplateResult } from "lit";
import { fillColor, foregroundColor, inkOn, resolveThemeColor } from "./color-config";

// M3 Expressive's continuous slider: a thick track cut open either side of a
// straight handle, a stop dot at the far end, and a handle that narrows while
// it is held.
//
// Only the drawing lives here. The element around it — role, pointer handling,
// keyboard, height — stays with the card, because each already has a slider
// and only its look changes. The card gives that element the class from
// `expressiveSliderClass` and the position as `--x-pos` (0..1).
//
// Two widths: the 16px track the cover card started with, and a 40px one with
// an icon inside it (`wide`), which is easier to hit with a thumb.
//
// Colours come in as custom properties: `--x-accent` (fill), `--x-track`
// (rest), `--x-handle`, `--x-ink` (the icon on the fill) and `--x-fg` (the
// stop dot, and the icon where the fill is too short to hold it) — the set
// `expressiveSliderColors` returns, without the leading dashes.

export type ExpressiveSliderStyle = "expressive" | "expressive_wide";

export function isExpressiveSlider(style: string | undefined): style is ExpressiveSliderStyle {
  return style === "expressive" || style === "expressive_wide";
}

/** The fill has to be at least this wide, in px, for the icon to sit in it. */
export const X_ICON_MIN_FILL = 52;

/** Whether the icon goes behind the handle, on the empty part of the track. */
export function iconOutsideFill(position: number, width: number): boolean {
  return position * width < X_ICON_MIN_FILL;
}

export function expressiveSliderClass(
  style: ExpressiveSliderStyle,
  state: { held?: boolean; bare?: boolean } = {},
): string {
  return ["x-slider", style === "expressive_wide" ? "wide" : "", state.held ? "held" : "", state.bare ? "bare" : ""]
    .filter(Boolean)
    .join(" ");
}

/**
 * The slider's colours for an accent, for `buildCssVars`. `track` and `handle`
 * are a card's own options and win.
 *
 * The fill stays close to the accent on a light theme (2:1 rather than the 3:1
 * of a bare bar): the handle beside it marks the value, and that one is dark
 * enough on any ground.
 */
export function expressiveSliderColors(
  host: HTMLElement,
  accent: string,
  own: { track?: string; handle?: string } = {},
): Record<string, string> {
  const fill = fillColor(host, accent, 2);
  return {
    "x-accent": fill,
    "x-ink": inkOn(fill, host),
    "x-track": own.track
      ? resolveThemeColor(own.track)
      : `color-mix(in srgb, ${accent} 24%, var(--ha-card-background, var(--card-background-color)))`,
    "x-handle": own.handle ? resolveThemeColor(own.handle) : foregroundColor(host, accent, 3),
    "x-fg": foregroundColor(host, accent),
  };
}

export interface ExpressiveTrackOptions {
  style: ExpressiveSliderStyle;
  /** 0..1, the same value the element carries as `--x-pos`. */
  position: number;
  /** The slider's width in px, which decides the side the icon is on. */
  width: number;
  /** Drawn on the wide track only. */
  icon?: string;
}

/** The parts of the slider, for inside the card's own slider element. */
export function renderExpressiveTrack(options: ExpressiveTrackOptions): TemplateResult {
  const { style, position, width, icon } = options;
  return html`
    <div class="x-fill"></div>
    <div class="x-rest"></div>
    <div class="x-handle"></div>
    ${style === "expressive_wide" && icon
      ? html`<ha-icon class="x-icon ${iconOutsideFill(position, width) ? "outside" : ""}" icon=${icon}></ha-icon>`
      : nothing}
  `;
}

export const expressiveSliderStyles = css`
  .x-slider {
    position: relative;
    --x-track-h: 16px;
    --x-track-r: 8px;
    --x-handle-h: 44px;
    --x-gap: 6px;
    --x-at: calc(2px + var(--x-pos, 0) * (100% - 4px));
  }
  .x-slider.wide {
    --x-track-h: 40px;
    --x-track-r: 14px;
    --x-handle-h: 52px;
    --x-gap: 8px;
  }
  .x-fill,
  .x-rest {
    position: absolute;
    top: 50%;
    height: var(--x-track-h);
    transform: translateY(-50%);
    pointer-events: none;
    transition:
      left 0.18s ease,
      right 0.18s ease;
  }
  .x-fill {
    left: 0;
    right: calc(100% - var(--x-at) + var(--x-gap));
    border-radius: var(--x-track-r) 2px 2px var(--x-track-r);
    background: var(--x-accent);
  }
  /* Clips its stop dot, so the dot goes as the handle reaches the end. */
  .x-rest {
    left: calc(var(--x-at) + var(--x-gap));
    right: 0;
    overflow: hidden;
    border-radius: 2px var(--x-track-r) var(--x-track-r) 2px;
    background: var(--x-track);
  }
  .x-rest::after {
    content: "";
    position: absolute;
    top: 50%;
    right: 6px;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    transform: translateY(-50%);
    background: var(--x-fg, var(--x-accent));
  }
  .x-slider.wide .x-rest::after {
    right: 12px;
  }
  .x-handle {
    position: absolute;
    top: 50%;
    left: var(--x-at);
    width: 4px;
    height: var(--x-handle-h);
    border-radius: 2px;
    transform: translate(-50%, -50%);
    background: var(--x-handle, var(--x-accent));
    pointer-events: none;
    transition:
      left 0.18s ease,
      width 0.12s ease,
      opacity 0.2s ease;
  }
  .x-slider:active .x-handle,
  .x-slider.held .x-handle {
    width: 2px;
  }
  /* Under the finger the handle is where the finger is; a transition there
     had it trail by 50px and more. */
  .x-slider.held .x-fill,
  .x-slider.held .x-rest {
    transition: none;
  }
  .x-slider.held .x-handle {
    transition: width 0.12s ease;
  }
  .x-icon {
    position: absolute;
    top: 50%;
    left: 12px;
    transform: translateY(-50%);
    color: var(--x-ink);
    pointer-events: none;
    --mdc-icon-size: 22px;
  }
  .x-icon.outside {
    left: calc(var(--x-at) + 18px);
    color: var(--x-fg, var(--x-accent));
  }
  /* Nothing set: the bare track, whole. */
  .x-slider.bare .x-fill {
    display: none;
  }
  .x-slider.bare .x-rest {
    left: 0;
    border-radius: var(--x-track-r);
  }
  .x-slider.bare .x-handle {
    opacity: 0;
  }
  .x-slider.bare .x-icon.outside {
    left: 12px;
  }
  .no-animations .x-fill,
  .no-animations .x-rest,
  .no-animations .x-handle {
    transition: none;
  }
`;
