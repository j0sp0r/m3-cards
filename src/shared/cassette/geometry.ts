// The cassette's reels, as a real tape behaves.
//
// The tape is wound from one reel onto the other at a constant speed past the
// head. Its length is fixed, so the area of the two wound discs together stays
// the same: what leaves the left reel arrives on the right one. With r0 the
// hub and r1 a full reel, the left reel at progress p holds (1 − p) of the
// tape and the right one p:
//
//   r_left  = √(r0² + (1 − p)·(r1² − r0²))
//   r_right = √(r0² + p·(r1² − r0²))
//
// At a constant tape speed v each hub turns at ω = v / r: the full reel
// slowly, the nearly empty one fast — and over a track the two swap.

/** The cassette is drawn in this box; everything below is in its units. */
export const CASSETTE_W = 300;
export const CASSETTE_H = 190;

/** Hub (the bare spool) and a full reel. */
export const REEL_R0 = 9;
export const REEL_R1 = 30;

/** Reel centres, inside the window. */
export const REEL_LEFT_X = 110;
export const REEL_RIGHT_X = 190;
export const REEL_Y = 87;

/** Tape speed past the head, in drawing units per second — fast enough for the hubs to read as turning. */
export const TAPE_SPEED = 60;

const clamp01 = (p: number): number => (Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0);

/** Both reels' radii at progress p (0 = start of side, 1 = end). */
export function reelRadii(p: number, r0 = REEL_R0, r1 = REEL_R1): { left: number; right: number } {
  const q = clamp01(p);
  const span = r1 * r1 - r0 * r0;
  return {
    left: Math.sqrt(r0 * r0 + (1 - q) * span),
    right: Math.sqrt(r0 * r0 + q * span),
  };
}

/** Angular speed (rad/s) of a hub whose reel has radius r. */
export function hubSpeed(r: number, v = TAPE_SPEED): number {
  return r > 0 ? v / r : 0;
}

/** Progress (0–1) from position and duration; 0 when either is missing. */
export function progressOf(position: number | undefined, duration: number | undefined): number {
  if (!duration || duration <= 0 || position === undefined || !Number.isFinite(position)) return 0;
  return clamp01(position / duration);
}

/**
 * The position now, carried forward from the player's last report while it
 * plays — as Home Assistant's own player does between state updates.
 */
export function livePosition(
  position: number | undefined,
  updatedAt: string | undefined,
  playing: boolean,
  now: number,
  duration?: number,
): number {
  if (position === undefined || !Number.isFinite(position)) return 0;
  let p = position;
  if (playing && updatedAt) {
    const t = new Date(updatedAt).getTime();
    if (Number.isFinite(t)) p += Math.max(0, (now - t) / 1000);
  }
  return duration && duration > 0 ? Math.min(p, duration) : p;
}
