import { describe, expect, it } from "vitest";
import { passesAreaFloor } from "./area-floor";
import { buildEntityFilterPredicate } from "./entity-filter";

const hass = {
  areas: { kitchen: { floor_id: "ground" }, bath: { floor_id: "upper" }, shed: { floor_id: "garden" }, hall: {} },
} as never;

describe("area and floor filters (#135, #147)", () => {
  it("excludes areas and floors, includes floors", () => {
    expect(passesAreaFloor(hass, "kitchen", { excludeAreas: ["kitchen"] })).toBe(false);
    expect(passesAreaFloor(hass, "shed", { excludeFloors: ["garden"] })).toBe(false);
    expect(passesAreaFloor(hass, "hall", { excludeFloors: ["garden"] })).toBe(true);
    expect(passesAreaFloor(hass, undefined, { excludeFloors: ["garden"] })).toBe(true);
    expect(passesAreaFloor(hass, "bath", { includeFloors: ["upper"] })).toBe(true);
    expect(passesAreaFloor(hass, "hall", { includeFloors: ["upper"] })).toBe(false);
    expect(passesAreaFloor(hass, undefined, { includeAreas: ["kitchen"] })).toBe(false);
  });

  it("works the same in the shared entity filter", () => {
    const pass = buildEntityFilterPredicate({ exclude_floor: ["garden"], include_floor: ["ground", "garden"] }, hass);
    expect(pass({ entityId: "light.a", areaId: "kitchen", labels: [] })).toBe(true);
    expect(pass({ entityId: "light.b", areaId: "shed", labels: [] })).toBe(false);
    expect(pass({ entityId: "light.c", areaId: "bath", labels: [] })).toBe(false);
  });
});

describe("groupByFloor (#143)", () => {
  it("groups by floor in Home Assistant's order, keeping each group's order, no floor last", async () => {
    const { groupByFloor } = await import("./floor-groups");
    const h = {
      floors: { upper: { name: "OG", level: 1 }, ground: { name: "EG", level: 0 } },
      areas: { kitchen: { floor_id: "ground" }, bath: { floor_id: "upper" }, living: { floor_id: "ground" }, hall: {} },
    } as never;
    const rooms = ["bath", "hall", "living", "kitchen"];
    const groups = groupByFloor(h, rooms, (r) => r);
    expect(groups.map((g) => [g.name, g.items])).toEqual([
      ["EG", ["living", "kitchen"]],
      ["OG", ["bath"]],
      [undefined, ["hall"]],
    ]);
  });
});
