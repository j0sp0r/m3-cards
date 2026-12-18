import { GROUP_MAX_COLUMNS } from "../const";

/** Cards to a row in a group (#173): a whole number from 1 to GROUP_MAX_COLUMNS, 1 for anything else. */
export function groupColumns(value: unknown): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, GROUP_MAX_COLUMNS) : 1;
}
