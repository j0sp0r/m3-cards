import { css, svg, type TemplateResult } from "lit";

// Material 3 Expressive's loading indicator: one shape that morphs through a
// sequence of rounded shapes while it turns, instead of the circular
// spinner. The shapes are drawn as polar curves sampled at the same number
// of points, so SVG can morph one into the next with a plain <animate> on
// `d` — SMIL rather than CSS `d`, which Safari (the iOS companion app) does
// not animate.

const POINTS = 96;
const VIEW = 48;
const RADIUS = 19;

/** r(θ) for each shape, around 1; scaled so every shape fills the same box. */
const SHAPES: Array<(t: number) => number> = [
  (t) => 1 + 0.1 * Math.cos(10 * t), // soft burst
  (t) => 1 + 0.07 * Math.cos(9 * t), // cookie, 9
  (t) => 1 + 0.09 * Math.cos(5 * t), // pentagon
  (t) => 1 / Math.sqrt((Math.cos(t) / 1) ** 2 + (Math.sin(t) / 0.62) ** 2), // pill
  (t) => 1 + 0.06 * Math.cos(8 * t), // sunny
  (t) => 1 + 0.12 * Math.cos(4 * t), // cookie, 4
  (t) => 1 / Math.sqrt((Math.cos(t) / 1) ** 2 + (Math.sin(t) / 0.8) ** 2), // oval
];

function pathFor(r: (t: number) => number): string {
  const radii = Array.from({ length: POINTS }, (_, i) => r((i / POINTS) * Math.PI * 2));
  const scale = RADIUS / Math.max(...radii);
  const c = VIEW / 2;
  const pts = radii.map((rr, i) => {
    const t = (i / POINTS) * Math.PI * 2 - Math.PI / 2;
    return `${(c + Math.cos(t) * rr * scale).toFixed(2)} ${(c + Math.sin(t) * rr * scale).toFixed(2)}`;
  });
  return `M${pts.join("L")}Z`;
}

export const LOADER_PATHS = SHAPES.map(pathFor);
const PATHS = LOADER_PATHS;
/** Each shape holds a moment, then springs into the next; back to the first at the end. */
const VALUES = [...PATHS, PATHS[0]].join(";");
const STEP_MS = 650;
const DURATION = `${(STEP_MS * PATHS.length) / 1000}s`;
const KEY_TIMES = Array.from({ length: PATHS.length + 1 }, (_, i) => (i / PATHS.length).toFixed(4)).join(";");
const KEY_SPLINES = Array.from({ length: PATHS.length }, () => "0.42 0 0.2 1").join(";");

/**
 * The indicator, `size` px square. `contained` puts it on a round tonal
 * container, as Material does over busy backgrounds such as a picture.
 */
export function renderLoadingIndicator(options: { size?: number; contained?: boolean; label?: string } = {}): TemplateResult {
  const size = options.size ?? 48;
  return svg`<svg
    class="m3-loader ${options.contained ? "contained" : ""}"
    width=${size}
    height=${size}
    viewBox="0 0 ${VIEW} ${VIEW}"
    role="progressbar"
    aria-label=${options.label ?? ""}
  >
    ${options.contained ? svg`<circle class="m3-loader-bg" cx="24" cy="24" r="24"></circle>` : null}
    <g class="m3-loader-turn">
      <path class="m3-loader-shape" d=${PATHS[0]}>
        <animate
          attributeName="d"
          dur=${DURATION}
          repeatCount="indefinite"
          calcMode="spline"
          values=${VALUES}
          keyTimes=${KEY_TIMES}
          keySplines=${KEY_SPLINES}
        ></animate>
      </path>
    </g>
  </svg>`;
}

export const loadingIndicatorStyles = css`
  .m3-loader {
    display: block;
    flex: 0 0 auto;
    overflow: visible;
  }
  .m3-loader-shape {
    fill: var(--m3-loader-color, var(--primary-color));
  }
  .m3-loader.contained .m3-loader-shape {
    transform: scale(0.72);
    transform-origin: 24px 24px;
  }
  .m3-loader-bg {
    fill: var(--m3-loader-container, color-mix(in srgb, var(--primary-color) 24%, rgba(0, 0, 0, 0.55)));
  }
  .m3-loader-turn {
    transform-origin: 24px 24px;
    animation: m3-loader-turn 4.55s linear infinite;
  }
  @keyframes m3-loader-turn {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .m3-loader-turn {
      animation: none;
    }
  }
`;
