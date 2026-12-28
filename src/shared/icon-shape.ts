import { SHAPE_PRESETS } from "./shapes";

// The shape of a card's own icon, top left (`icon_shape`): the rounded square
// every card starts with, or one of Material 3 Expressive's shapes. A theme
// sets it for a whole dashboard with `m3-icon-shape: cookie_7`; a card's own
// setting wins.
//
// A card marks the element that carries its icon with the `m3-icon` attribute.
// The card base (templated-card.ts) puts the chosen shape on the host, and one
// style sheet, adopted when a shape is first asked for, cuts the icon to it.
// The outlines are percentages, so one definition fits an icon of any size.

export const ICON_SHAPE_VAR = "--m3-icon-shape";

type Point = readonly [number, number];

const STEPS = 96;

/** A closed curve from a radius per angle; 1 touches the box. */
function polar(radius: (t: number) => number): Point[] {
  const raw = Array.from({ length: STEPS }, (_, i) => {
    const t = (i / STEPS) * Math.PI * 2 - Math.PI / 2;
    return { t, r: radius(t + Math.PI / 2) };
  });
  const most = Math.max(...raw.map(({ t, r }) => r * Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)))));
  return raw.map(({ t, r }) => [50 + (50 * r * Math.cos(t)) / most, 50 + (50 * r * Math.sin(t)) / most] as const);
}

const lobes = (n: number, amp: number) => polar((t) => 1 + amp * Math.cos(n * t));

/** Round petals: `n` circles of radius 1 - `d`, their centres `d` out; `turn` is the first one's angle. */
const petals = (n: number, d: number, turn = 0) =>
  polar((t) => {
    const step = (Math.PI * 2) / n;
    const off = t - turn;
    const near = off - Math.round(off / step) * step;
    return d * Math.cos(near) + Math.sqrt(Math.max(0, (1 - d) ** 2 - (d * Math.sin(near)) ** 2));
  });

/** Straight edges with every corner rounded; `cut` is the share of an edge a corner takes. */
function rounded(corners: readonly Point[], cut: number): Point[] {
  const out: Point[] = [];
  const mix = (a: Point, b: Point, k: number): Point => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  corners.forEach((c, i) => {
    const from = mix(c, corners[(i + corners.length - 1) % corners.length], cut);
    const to = mix(c, corners[(i + 1) % corners.length], cut);
    for (let s = 0; s <= 10; s++) out.push(mix(mix(from, c, s / 10), mix(c, to, s / 10), s / 10));
  });
  return out;
}

/** Regular polygon, a corner at the top, moved so it sits in the middle of the box. */
function regular(n: number, cut: number): Point[] {
  const pts = rounded(
    Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2 - Math.PI / 2;
      return [Math.cos(t), Math.sin(t)] as const;
    }),
    cut,
  );
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(x1 - x0, y1 - y0);
  return pts.map(([x, y]) => [50 + ((x - (x0 + x1) / 2) / size) * 100, 50 + ((y - (y0 + y1) / 2) / size) * 100] as const);
}

function arch(): Point[] {
  const top = Array.from({ length: 41 }, (_, i) => {
    const t = Math.PI + (i / 40) * Math.PI;
    return [50 + 50 * Math.cos(t), 50 + 50 * Math.sin(t)] as const;
  });
  const foot = (cx: number, from: number) =>
    Array.from({ length: 9 }, (_, i) => {
      const t = from + (i / 8) * (Math.PI / 2);
      return [cx + 20 * Math.cos(t), 80 + 20 * Math.sin(t)] as const;
    });
  return [...top, ...foot(80, 0), ...foot(20, Math.PI / 2)];
}

/** Drawn with a corner radius, so an outline and a shadow follow them. */
const RADII = { square: "36%", circle: "50%" } as const;

const OUTLINES = {
  arch: arch(),
  slanted: rounded([[14, 2], [100, 2], [86, 98], [0, 98]], 0.3),
  pentagon: regular(5, 0.28),
  gem: regular(6, 0.28),
  cookie_4: polar((t) => 1 - 0.1 * Math.cos(4 * t)),
  cookie_6: lobes(6, 0.08),
  cookie_7: lobes(SHAPE_PRESETS.cookie.lobes, SHAPE_PRESETS.cookie.amp),
  cookie_9: lobes(9, 0.065),
  cookie_12: lobes(12, 0.05),
  clover: petals(4, 0.53, Math.PI / 4),
  flower: petals(8, 0.69),
  burst: polar((t) => 1 - 0.2 * Math.abs(Math.sin(6 * t))),
} as const;

export type IconShape = keyof typeof RADII | keyof typeof OUTLINES;

export const ICON_SHAPES = [...Object.keys(RADII), ...Object.keys(OUTLINES)] as IconShape[];

/** An outline's corners in percent of its box, for a card that turns or layers it. */
export const iconShapePoints = (shape: keyof typeof OUTLINES): readonly (readonly [number, number])[] => OUTLINES[shape];

export function isIconShape(value: unknown): value is IconShape {
  return typeof value === "string" && (ICON_SHAPES as string[]).includes(value);
}

/** The declarations that cut an element to a shape; also the editor's preview. */
export function iconShapeCss(shape: IconShape): string {
  if (shape in RADII) return `border-radius: ${RADII[shape as keyof typeof RADII]};`;
  const points = OUTLINES[shape as keyof typeof OUTLINES].map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`);
  return `border-radius: 0; clip-path: polygon(${points.join(", ")});`;
}

const important = (css: string) => css.replace(/;/g, " !important;");

/** `shape_by_state` keeps its circle while off; a cut-out picture keeps its outline. */
export function iconShapeSheetText(): string {
  const icon = "[m3-icon]:not(.has-image, .shaped:not(.on))";
  return (
    ICON_SHAPES.map((s) => `:host([m3-icon-shape="${s}"]) ${icon} { ${important(iconShapeCss(s))} }`).join("\n") +
    // The clip would take the focus ring with it.
    "\n:host([m3-icon-shape]) [m3-icon]:focus-visible { clip-path: none !important; }"
  );
}

let sheet: CSSStyleSheet | undefined;
const adopted = new WeakSet<ShadowRoot>();

function adopt(root: ShadowRoot | null): void {
  if (!root || adopted.has(root)) return;
  adopted.add(root);
  if ("adoptedStyleSheets" in root && typeof CSSStyleSheet !== "undefined") {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(iconShapeSheetText());
    }
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } else {
    const style = document.createElement("style");
    style.textContent = iconShapeSheetText();
    (root as ShadowRoot).appendChild(style);
  }
}

/** What the theme asks for, if anything. */
export function themeIconShape(host: HTMLElement): IconShape | undefined {
  if (!host.isConnected) return undefined;
  const value = getComputedStyle(host).getPropertyValue(ICON_SHAPE_VAR).trim().replace(/^["']|["']$/g, "");
  return isIconShape(value) ? value : undefined;
}

/** Puts the shape on the card; anything unknown leaves the card as it is. */
export function syncIconShape(host: HTMLElement, configured: unknown, theme: IconShape | undefined): void {
  const shape = isIconShape(configured) ? configured : theme;
  if (!shape) {
    if (host.hasAttribute("m3-icon-shape")) host.removeAttribute("m3-icon-shape");
    return;
  }
  adopt(host.shadowRoot);
  if (host.getAttribute("m3-icon-shape") !== shape) host.setAttribute("m3-icon-shape", shape);
}
