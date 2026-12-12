import type { HomeAssistant } from "../types";

// Floors and areas from the frontend's registries, with no other imports, so
// entity-filter.ts can use them without pulling in ha-registry.ts.

/** The floor an area sits on, from the frontend's area registry. */
export function areaFloorId(hass: HomeAssistant, areaId: string | undefined | null): string | undefined {
  if (!areaId) return undefined;
  const area = (hass.areas as Record<string, { floor_id?: string | null }> | undefined)?.[areaId];
  return area?.floor_id ?? undefined;
}

/** Area and floor filters as discovery takes them (#135, #147). */
export interface AreaFloorFilter {
  includeAreas?: string[];
  excludeAreas?: string[];
  includeFloors?: string[];
  excludeFloors?: string[];
}

/** The same, read off a card config's include_area / exclude_area / include_floor / exclude_floor. */
export function areaFloorOpts(cfg: {
  include_area?: string[];
  exclude_area?: string[];
  include_floor?: string[];
  exclude_floor?: string[];
} | undefined): AreaFloorFilter {
  return {
    includeAreas: cfg?.include_area,
    excludeAreas: cfg?.exclude_area,
    includeFloors: cfg?.include_floor,
    excludeFloors: cfg?.exclude_floor,
  };
}

/** Whether an entity in `areaId` passes the area and floor filters. */
export function passesAreaFloor(hass: HomeAssistant, areaId: string | undefined | null, f: AreaFloorFilter): boolean {
  const area = areaId ?? undefined;
  if (area && f.excludeAreas?.includes(area)) return false;
  if (f.includeAreas?.length && (!area || !f.includeAreas.includes(area))) return false;
  if (f.excludeFloors?.length || f.includeFloors?.length) {
    const floor = areaFloorId(hass, area);
    if (floor && f.excludeFloors?.includes(floor)) return false;
    if (f.includeFloors?.length && (!floor || !f.includeFloors.includes(floor))) return false;
  }
  return true;
}

export function hasAreaFloorFilter(f: AreaFloorFilter): boolean {
  return !!(f.includeAreas?.length || f.excludeAreas?.length || f.includeFloors?.length || f.excludeFloors?.length);
}

/** An entity's area: its own, or its device's. */
export function entityAreaId(hass: HomeAssistant, entityId: string | undefined): string | undefined {
  if (!entityId) return undefined;
  const entry = (hass.entities as Record<string, { area_id?: string | null; device_id?: string | null }> | undefined)?.[entityId];
  if (entry?.area_id) return entry.area_id;
  const device = entry?.device_id
    ? (hass.devices as Record<string, { area_id?: string | null }> | undefined)?.[entry.device_id]
    : undefined;
  return device?.area_id ?? undefined;
}
