import type { RoomCategoryConfig } from "../types";

/** "switch" for "switch.heater"; "" for something that is no entity id. */
export function domainOf(id: string): string {
  const dot = id.indexOf(".");
  return dot > 0 ? id.slice(0, dot) : "";
}

/**
 * The room's entities by the tile they go to (#171). Each goes to its own
 * domain, unless a category gathers it with `add_entities`: then it goes
 * there, from this room or another, and leaves its own. The first category
 * that names an entity gets it. Excluded entities stay out.
 */
export function groupByCategory(
  areaEntities: readonly string[],
  categories: readonly RoomCategoryConfig[] | undefined,
  excluded: ReadonlySet<string> = new Set(),
): Map<string, string[]> {
  const gatheredBy = new Map<string, string>();
  for (const c of categories ?? []) {
    for (const id of c.add_entities ?? []) {
      if (typeof id === "string" && domainOf(id) && !excluded.has(id) && !gatheredBy.has(id)) gatheredBy.set(id, c.domain);
    }
  }
  const out = new Map<string, string[]>();
  const add = (key: string, id: string) => out.set(key, [...(out.get(key) ?? []), id]);
  for (const id of areaEntities) if (!gatheredBy.has(id)) add(domainOf(id), id);
  for (const [id, key] of gatheredBy) add(key, id);
  return out;
}
