export interface ShareSegment<T> {
  /** Unset for the "Other" segment. */
  row?: T;
  value: number;
  /** Share of the total in percent, unrounded: the segment's width. */
  share: number;
  /** Rounded share of the total, as the rows show it. */
  percent: number;
}

/**
 * The parts of a 100 % bar: the first `topCount` rows, and one segment without
 * a row for all the others, so the parts always add up to the total.
 */
export function shareSegments<T>(
  rows: readonly T[],
  valueOf: (row: T) => number,
  topCount: number,
): ShareSegment<T>[] {
  const total = rows.reduce((sum, r) => sum + valueOf(r), 0);
  if (total <= 0) return [];
  const segment = (value: number, row?: T): ShareSegment<T> => ({
    row,
    value,
    share: (value / total) * 100,
    percent: Math.round((value / total) * 100),
  });
  const segments = rows.slice(0, topCount).map((r) => segment(valueOf(r), r));
  const rest = rows.slice(topCount).reduce((sum, r) => sum + valueOf(r), 0);
  if (rest > 0) segments.push(segment(rest));
  return segments;
}
