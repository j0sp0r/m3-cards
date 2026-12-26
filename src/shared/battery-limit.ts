/**
 * `max_level` as a number from 0 to 100, or undefined for no limit. YAML may
 * hand over a quoted number; anything else is ignored rather than guessed at.
 */
export function parseMaxLevel(raw: unknown): number | undefined {
  if (typeof raw !== "number" && !(typeof raw === "string" && raw.trim() !== "")) return undefined;
  const level = Number(raw);
  return level >= 0 && level <= 100 ? level : undefined;
}

/**
 * How many of the sorted rows (unavailable first, then ascending) show as full
 * rows. With a level limit, unavailable rows always show and take no
 * `maxVisible` slot, so dead sensors cannot push a low battery out of view.
 */
export function visibleRowCount(
  rows: readonly { value: number; unavailable: boolean }[],
  maxVisible: number,
  maxLevel: number | undefined,
): number {
  const cap = (n: number) => (maxVisible > 0 ? Math.min(n, maxVisible) : n);
  if (maxLevel === undefined) return cap(rows.length);
  const unavailable = rows.filter((r) => r.unavailable).length;
  // Rounded, as the row shows it: a row reading "30 %" is within a limit of 30.
  const within = rows.filter((r) => !r.unavailable && Math.round(r.value) <= maxLevel).length;
  return unavailable + cap(within);
}
