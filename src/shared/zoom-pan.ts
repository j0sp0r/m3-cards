/**
 * Zooming into a picture that fills a box: a scale and an offset, with the
 * transform origin at the box's top-left corner. Kept so the picture always
 * covers the box — no zooming out past the whole picture, no dragging its
 * edge into view.
 */
export interface ZoomState {
  s: number;
  x: number;
  y: number;
}

export const ZOOM_NONE: ZoomState = { s: 1, x: 0, y: 0 };
export const ZOOM_MAX = 5;
/** A double tap goes this far in, or back out. */
export const ZOOM_DOUBLE_TAP = 2.5;

export function clampZoom(z: ZoomState, w: number, h: number, max = ZOOM_MAX): ZoomState {
  const s = Math.min(max, Math.max(1, z.s));
  const x = Math.min(0, Math.max(w * (1 - s), z.x));
  const y = Math.min(0, Math.max(h * (1 - s), z.y));
  return { s, x, y };
}

/** Scale by `factor` around the point (px, py) of the box, which stays put. */
export function zoomAt(z: ZoomState, factor: number, px: number, py: number, w: number, h: number): ZoomState {
  const s = Math.min(ZOOM_MAX, Math.max(1, z.s * factor));
  const cx = (px - z.x) / z.s;
  const cy = (py - z.y) / z.s;
  return clampZoom({ s, x: px - cx * s, y: py - cy * s }, w, h);
}

export function panBy(z: ZoomState, dx: number, dy: number, w: number, h: number): ZoomState {
  return clampZoom({ s: z.s, x: z.x + dx, y: z.y + dy }, w, h);
}

/** In at the tapped point, or all the way out when already in. */
export function toggleZoomAt(z: ZoomState, px: number, py: number, w: number, h: number): ZoomState {
  return z.s > 1.05 ? { ...ZOOM_NONE } : zoomAt(ZOOM_NONE, ZOOM_DOUBLE_TAP, px, py, w, h);
}
