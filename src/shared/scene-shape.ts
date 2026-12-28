import { iconShapePoints } from "./icon-shape";
import type { SceneLook } from "./scenes";

// A scene as a shape: the brighter it is, the more rays; a soft square for
// "off" and a circle where the brightness is not known. Up to three colours lie
// behind each other, each turned by half a lobe. Every outline has 96 corners,
// so `clip-path` can go from one to the other.

type Points = readonly (readonly [number, number])[];
type Kind = "off" | "plain" | "dim" | "mid" | "bright";

const STEPS = 96;

function around(radius: (t: number) => number): Points {
  const raw = Array.from({ length: STEPS }, (_, i) => {
    const t = (i / STEPS) * 2 * Math.PI - Math.PI / 2;
    const r = radius(t);
    return [r * Math.cos(t), r * Math.sin(t)] as const;
  });
  const most = Math.max(...raw.flat().map(Math.abs));
  return raw.map(([x, y]) => [50 + (50 * x) / most, 50 + (50 * y) / most] as const);
}

const SQUIRCLE = 4.5;
const OUTLINES: Record<Kind, { points: Points; lobes: number }> = {
  off: { points: around((t) => (Math.abs(Math.cos(t)) ** SQUIRCLE + Math.abs(Math.sin(t)) ** SQUIRCLE) ** (-1 / SQUIRCLE)), lobes: 4 },
  plain: { points: around(() => 1), lobes: 1 },
  dim: { points: iconShapePoints("cookie_4"), lobes: 4 },
  mid: { points: iconShapePoints("cookie_7"), lobes: 7 },
  bright: { points: iconShapePoints("cookie_12"), lobes: 12 },
};
/** How large each colour is, the one in front first. */
const SIZES = [[1], [0.84, 1], [0.72, 0.87, 1]] as const;

export function sceneShape(look: SceneLook | undefined): Kind {
  const b = look?.brightness;
  return b === undefined ? "plain" : b <= 0 ? "off" : b <= 25 ? "dim" : b <= 65 ? "mid" : "bright";
}

/** Turning the shape by this many degrees brings it back onto itself. */
export const sceneStep = (kind: Kind): number => 360 / OUTLINES[kind].lobes;

const made = new Map<string, readonly (readonly [string, string])[]>();

/** The outline of layer `i`, turned and as large as the box allows. */
function layer(kind: Kind, i: number, size: number): readonly (readonly [string, string])[] {
  const key = `${kind}|${i}|${size}`;
  let out = made.get(key);
  if (!out) {
    const { points, lobes } = OUTLINES[kind];
    const a = (i * Math.PI) / lobes;
    const turned = points.map(([x, y]) => [(x - 50) * Math.cos(a) - (y - 50) * Math.sin(a), (x - 50) * Math.sin(a) + (y - 50) * Math.cos(a)] as const);
    const most = Math.max(50, ...turned.flat().map(Math.abs));
    out = turned.map(([x, y]) => [(50 + (x * size * 50) / most).toFixed(1), (50 + (y * size * 50) / most).toFixed(1)] as const);
    made.set(key, out);
  }
  return out;
}

/** One `clip-path` per colour, the one in front first. */
export function sceneLayers(kind: Kind, colors: number): string[] {
  const n = Math.min(3, Math.max(1, colors));
  return SIZES[n - 1].map((size, i) => `polygon(${layer(kind, i, size).map(([x, y]) => `${x}% ${y}%`).join(",")})`);
}

/** The outermost outline as an SVG path in a box of 100. */
export function sceneRim(kind: Kind, colors: number): string {
  const n = Math.min(3, Math.max(1, colors));
  return `M${layer(kind, n - 1, 1).map((p) => p.join(" ")).join("L")}Z`;
}
