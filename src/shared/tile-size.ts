// Square tiles that a user can size: the heating card's room tiles and the
// lights overview's vertical slider tiles share them.

/** Bounds for `tile_size` and `tile_height`, in px. */
export const TILE_SIZE_MIN = 90;
export const TILE_SIZE_MAX = 400;

const clampPx = (v: number | undefined): string | undefined =>
  typeof v === "number" && Number.isFinite(v) && v > 0
    ? `${Math.round(Math.min(TILE_SIZE_MAX, Math.max(TILE_SIZE_MIN, v)))}px`
    : undefined;

/**
 * The custom properties for a tile grid: `--<p>-size` the least tile width,
 * and with a fixed height `--<p>-height` plus `--<p>-ratio: auto`, which
 * lets go of the square. Left out, the stylesheet's defaults apply.
 */
export function tileSizeVars(
  prefix: string,
  size?: number,
  height?: number,
): Record<string, string | undefined> {
  const h = clampPx(height);
  return {
    [`${prefix}-size`]: clampPx(size),
    [`${prefix}-height`]: h,
    [`${prefix}-ratio`]: h ? "auto" : undefined,
  };
}
