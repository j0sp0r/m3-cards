// The 24-hour ring of m3-schedule-card: midnight on top, clockwise.
import { SCHEDULE_RING, SCHEDULE_RING_BAND, SCHEDULE_RING_MID } from "../const";
import { DAY_S } from "./schedule";

const C = SCHEDULE_RING / 2;
/** The blocks are drawn with a round line 10 thick, so their shape is 5 smaller all round. */
const LINE = 5;
const OUT = SCHEDULE_RING_MID + SCHEDULE_RING_BAND / 2 - LINE;
const IN = SCHEDULE_RING_MID - SCHEDULE_RING_BAND / 2 + LINE;
const PX = (2 * Math.PI * SCHEDULE_RING_MID) / DAY_S;

const on = (s: number, r: number, c: number): [number, number] => {
  const a = (s / DAY_S) * 2 * Math.PI;
  return [c + r * Math.sin(a), c - r * Math.cos(a)];
};
const text = ([x, y]: [number, number]): string => `${x.toFixed(1)} ${y.toFixed(1)}`;

export const ringPoint = (s: number, r: number): [number, number] => on(s, r, C);

/** The time a point beside the centre stands for. */
export function turnOf(x: number, y: number): number {
  const s = (Math.atan2(x, -y) / (2 * Math.PI)) * DAY_S;
  return (s + DAY_S) % DAY_S;
}

/** A block as a piece of the band; the whole day closes the ring. */
export function ringSector(f: number, t: number): string {
  const p = (s: number, r: number): string => text(ringPoint(s, r));
  if (t - f >= DAY_S) {
    const end = DAY_S - 60;
    return `M${p(0, OUT)}A${OUT} ${OUT} 0 1 1 ${p(end, OUT)}L${p(end, IN)}A${IN} ${IN} 0 1 0 ${p(0, IN)}Z`;
  }
  // The line's own width and a hair of air, but never less than a sliver.
  const inset = (LINE + 1.5) / PX;
  const mid = (f + t) / 2;
  const a = Math.min(f + inset, mid - 60);
  const z = Math.max(t - inset, mid + 60);
  const long = z - a > DAY_S / 2 ? 1 : 0;
  return `M${p(a, OUT)}A${OUT} ${OUT} 0 ${long} 1 ${p(z, OUT)}L${p(z, IN)}A${IN} ${IN} 0 ${long} 0 ${p(a, IN)}Z`;
}

/** The same in a day's small ring, 34 across. */
export function miniArc(f: number, t: number): string {
  const end = Math.min(t, f + DAY_S - 60);
  return `M${text(on(f, 13, 17))}A13 13 0 ${end - f > DAY_S / 2 ? 1 : 0} 1 ${text(on(end, 13, 17))}`;
}
