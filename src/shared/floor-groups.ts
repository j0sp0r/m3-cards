import { html, css, type TemplateResult } from "lit";
import type { HomeAssistant } from "../types";
import { areaFloorId } from "./area-floor";

interface FloorLike {
  name?: string;
  level?: number | null;
}

export interface FloorGroup<T> {
  floorId?: string;
  /** The floor's name; undefined for the group without a floor. */
  name?: string;
  items: T[];
}

/**
 * Items grouped by the floor of their area (#143), the floors in Home
 * Assistant's order (level, then as arranged), each group keeping the items'
 * own order. Anything without a floor comes last. With no floors at all there
 * is one group, which callers draw without a heading.
 */
export function groupByFloor<T>(
  hass: HomeAssistant,
  items: T[],
  areaOf: (item: T) => string | undefined,
): FloorGroup<T>[] {
  const floors = (hass.floors as Record<string, FloorLike> | undefined) ?? {};
  const ids = Object.keys(floors);
  const rank = new Map(ids.map((id, i) => [id, [floors[id]?.level ?? Number.POSITIVE_INFINITY, i] as const]));
  const groups = new Map<string, FloorGroup<T>>();
  const none: FloorGroup<T> = { items: [] };
  for (const item of items) {
    const floor = areaFloorId(hass, areaOf(item));
    if (!floor || !rank.has(floor)) {
      none.items.push(item);
      continue;
    }
    let g = groups.get(floor);
    if (!g) groups.set(floor, (g = { floorId: floor, name: floors[floor]?.name ?? floor, items: [] }));
    g.items.push(item);
  }
  const sorted = [...groups.values()].sort((a, b) => {
    const [la, ia] = rank.get(a.floorId!)!;
    const [lb, ib] = rank.get(b.floorId!)!;
    return la !== lb ? (la === Infinity ? 1 : lb === Infinity ? -1 : la - lb) : ia - ib;
  });
  return none.items.length ? [...sorted, none] : sorted;
}

/**
 * The groups as one flat template list for a grid: a heading spanning the row
 * before each group, then its items. One group alone gets no heading.
 */
export function renderFloorGroups<T>(
  groups: FloorGroup<T>[],
  renderItem: (item: T) => unknown,
  otherLabel: string,
): unknown[] {
  if (groups.length <= 1) return groups.flatMap((g) => g.items.map(renderItem));
  return groups.flatMap((g) => [
    html`<div class="floor-heading" role="heading" aria-level="3">${g.name ?? otherLabel}</div>` as TemplateResult,
    ...g.items.map(renderItem),
  ]);
}

export const floorHeadingStyles = css`
  .floor-heading {
    grid-column: 1 / -1;
    font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--m3-floor-heading-color, var(--secondary-text-color));
    padding: 4px 2px 0;
  }
  .floor-heading:first-child {
    padding-top: 0;
  }
`;
