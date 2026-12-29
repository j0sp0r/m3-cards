import { describe, it, expect } from "vitest";
import {
  deviceSiblings,
  discoverBatteryEntities,
  discoverClimateRooms,
  discoverLeakSensors,
  discoverLightRooms,
  discoverOccupancyRooms,
  discoverPersonEntities,
  entityShortName,
  isHiddenEntity,
  labelFilter,
} from "./ha-registry";
import type { HomeAssistant, HassEntity } from "../types";

interface RegistryFixture {
  states: Record<string, { state: string; attributes?: Record<string, unknown> }>;
  entities: { entity_id: string; area_id?: string; device_id?: string; labels?: string[] }[];
  devices?: { id: string; area_id?: string; labels?: string[] }[];
  areas?: { area_id: string; name: string; icon?: string }[];
}

function hassFromFixture(fixture: RegistryFixture): HomeAssistant {
  const states: Record<string, HassEntity> = {};
  for (const [id, s] of Object.entries(fixture.states)) {
    states[id] = { entity_id: id, state: s.state, attributes: s.attributes ?? {}, last_changed: "", last_updated: "" };
  }
  return {
    states,
    callWS: async <T,>(msg: Record<string, unknown>): Promise<T> => {
      switch (msg.type) {
        case "config/entity_registry/list":
          return fixture.entities as unknown as T;
        case "config/device_registry/list":
          return (fixture.devices ?? []) as unknown as T;
        case "config/area_registry/list":
          return (fixture.areas ?? []) as unknown as T;
        default:
          throw new Error(`unexpected callWS type: ${String(msg.type)}`);
      }
    },
  } as unknown as HomeAssistant;
}

describe("discoverLightRooms", () => {
  it("groups lights by area and names/icons the room from the area registry", async () => {
    const hass = hassFromFixture({
      states: { "light.kitchen_1": { state: "on" }, "light.kitchen_2": { state: "off" } },
      entities: [
        { entity_id: "light.kitchen_1", area_id: "kitchen" },
        { entity_id: "light.kitchen_2", area_id: "kitchen" },
      ],
      areas: [{ area_id: "kitchen", name: "Küche", icon: "mdi:silverware-fork-knife" }],
    });

    const rooms = await discoverLightRooms(hass, {});
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({
      areaId: "kitchen",
      name: "Küche",
      icon: "mdi:silverware-fork-knife",
      entities: ["light.kitchen_1", "light.kitchen_2"],
      toggleEntities: ["light.kitchen_1", "light.kitchen_2"],
    });
  });

  it("drops lights that resolve to no area at all", async () => {
    const hass = hassFromFixture({
      states: { "light.orphan": { state: "on" } },
      entities: [{ entity_id: "light.orphan" }],
    });
    expect(await discoverLightRooms(hass, {})).toEqual([]);
  });

  it("shows an area-less light named in include_entities under its own name (#190)", async () => {
    const hass = hassFromFixture({
      states: {
        "light.led_smart_5": { state: "on", attributes: { friendly_name: "LED Smart 5" } },
        "light.canape_2": { state: "off", attributes: { friendly_name: "Canapé 2" } },
        "light.orphan": { state: "on" },
      },
      entities: [
        { entity_id: "light.led_smart_5" },
        { entity_id: "light.canape_2" },
        { entity_id: "light.orphan" },
      ],
    });
    const rooms = await discoverLightRooms(hass, {
      filter: { include_entities: ["light.led_smart_5", "light.canape_2"] },
    });
    expect(rooms).toEqual([
      {
        areaId: undefined,
        name: "LED Smart 5",
        icon: undefined,
        entities: ["light.led_smart_5"],
        toggleEntities: ["light.led_smart_5"],
      },
      {
        areaId: undefined,
        name: "Canapé 2",
        icon: undefined,
        entities: ["light.canape_2"],
        toggleEntities: ["light.canape_2"],
      },
    ]);
  });

  it("applies a separate toggle filter independent of the display filter", async () => {
    const hass = hassFromFixture({
      states: { "light.a": { state: "on" }, "light.b": { state: "on" } },
      entities: [
        { entity_id: "light.a", area_id: "kitchen" },
        { entity_id: "light.b", area_id: "kitchen" },
      ],
      areas: [{ area_id: "kitchen", name: "Kitchen" }],
    });

    const rooms = await discoverLightRooms(hass, {
      toggleFilter: { exclude_entities: ["light.b"] },
    });
    expect(rooms[0].entities).toEqual(["light.a", "light.b"]);
    expect(rooms[0].toggleEntities).toEqual(["light.a"]);
  });

  it("prefer_groups keeps the group and drops its members", async () => {
    const hass = hassFromFixture({
      states: {
        "light.group": { state: "on", attributes: { entity_id: ["light.member_1", "light.member_2"] } },
        "light.member_1": { state: "on" },
        "light.member_2": { state: "off" },
      },
      entities: [
        { entity_id: "light.group", area_id: "living_room" },
        { entity_id: "light.member_1", area_id: "living_room" },
        { entity_id: "light.member_2", area_id: "living_room" },
      ],
      areas: [{ area_id: "living_room", name: "Living Room" }],
    });

    const rooms = await discoverLightRooms(hass, { groupHandling: "prefer_groups" });
    expect(rooms[0].entities).toEqual(["light.group"]);
  });

  it("prefer_members keeps the members and drops the group", async () => {
    const hass = hassFromFixture({
      states: {
        "light.group": { state: "on", attributes: { entity_id: ["light.member_1"] } },
        "light.member_1": { state: "on" },
      },
      entities: [
        { entity_id: "light.group", area_id: "living_room" },
        { entity_id: "light.member_1", area_id: "living_room" },
      ],
      areas: [{ area_id: "living_room", name: "Living Room" }],
    });

    const rooms = await discoverLightRooms(hass, { groupHandling: "prefer_members" });
    expect(rooms[0].entities).toEqual(["light.member_1"]);
  });

  it("resolves area via the device when the entity itself has none", async () => {
    const hass = hassFromFixture({
      states: { "light.a": { state: "on" } },
      entities: [{ entity_id: "light.a", device_id: "dev1" }],
      devices: [{ id: "dev1", area_id: "kitchen" }],
      areas: [{ area_id: "kitchen", name: "Kitchen" }],
    });
    const rooms = await discoverLightRooms(hass, {});
    expect(rooms[0].areaId).toBe("kitchen");
  });

  it("include_area/exclude_entities narrow the display filter", async () => {
    const hass = hassFromFixture({
      states: { "light.a": { state: "on" }, "light.b": { state: "on" } },
      entities: [
        { entity_id: "light.a", area_id: "kitchen" },
        { entity_id: "light.b", area_id: "bedroom" },
      ],
      areas: [
        { area_id: "kitchen", name: "Kitchen" },
        { area_id: "bedroom", name: "Bedroom" },
      ],
    });
    const rooms = await discoverLightRooms(hass, { filter: { include_area: ["kitchen"] } });
    expect(rooms.map((r) => r.areaId)).toEqual(["kitchen"]);
  });
});

// The fixture above hands the card only `callWS`, which exercises the
// fallback. In a current Home Assistant frontend that path never runs: the
// registries are already on `hass`, and reading them from there is the whole
// point of getRegistries. So this fixture provides the snapshots and makes
// `callWS` throw — if discovery still works, it demonstrably never asked the
// backend.
function hassFromSnapshots(fixture: {
  states: Record<string, { state: string; attributes?: Record<string, unknown> }>;
  entities: Record<string, { device_id?: string; area_id?: string; labels?: string[]; hidden?: boolean }>;
  devices?: Record<string, { area_id?: string; labels?: string[] }>;
  areas?: Record<string, { name: string; icon?: string }>;
}): HomeAssistant {
  const states: Record<string, HassEntity> = {};
  for (const [id, s] of Object.entries(fixture.states)) {
    states[id] = {
      entity_id: id,
      state: s.state,
      attributes: s.attributes ?? {},
      last_changed: "",
      last_updated: "",
    };
  }
  return {
    states,
    entities: fixture.entities,
    devices: fixture.devices ?? {},
    areas: fixture.areas ?? {},
    callWS: async () => {
      throw new Error("callWS must not be reached when hass carries the registries");
    },
  } as unknown as HomeAssistant;
}

describe("discoverLightRooms on the hass registry snapshots", () => {
  it("resolves rooms without a websocket round-trip", async () => {
    const hass = hassFromSnapshots({
      states: { "light.a": { state: "on" }, "light.b": { state: "off" } },
      entities: { "light.a": { area_id: "kitchen" }, "light.b": { device_id: "dev1" } },
      devices: { dev1: { area_id: "kitchen" } },
      areas: { kitchen: { name: "Kitchen", icon: "mdi:silverware" } },
    });
    const rooms = await discoverLightRooms(hass, {});
    expect(rooms).toHaveLength(1);
    expect(rooms[0].name).toBe("Kitchen");
    expect(rooms[0].icon).toBe("mdi:silverware");
    expect(rooms[0].entities).toEqual(["light.a", "light.b"]);
  });

  it("takes labels from the device as well as the entity", async () => {
    const hass = hassFromSnapshots({
      states: { "light.a": { state: "on" }, "light.b": { state: "on" } },
      entities: {
        "light.a": { area_id: "kitchen", labels: ["ambient"] },
        "light.b": { area_id: "kitchen", device_id: "dev1" },
      },
      devices: { dev1: { area_id: "kitchen", labels: ["ambient"] } },
      areas: { kitchen: { name: "Kitchen" } },
    });
    const rooms = await discoverLightRooms(hass, { filter: { include_labels: ["ambient"] } });
    expect(rooms[0].entities).toEqual(["light.a", "light.b"]);
  });

  // A lamp on a smart plug is a `switch`, so the domains discovery sweeps are
  // configurable. Nothing in Home Assistant marks a switch as lighting, which
  // is why the default stays `light` alone.
  it("sweeps only the light domain unless told otherwise", async () => {
    const hass = hassFromSnapshots({
      states: { "light.a": { state: "on" }, "switch.lamp": { state: "on" } },
      entities: { "light.a": { area_id: "kitchen" }, "switch.lamp": { area_id: "kitchen" } },
      areas: { kitchen: { name: "Kitchen" } },
    });
    expect((await discoverLightRooms(hass, {}))[0].entities).toEqual(["light.a"]);
    expect((await discoverLightRooms(hass, { domains: ["light", "switch"] }))[0].entities).toEqual([
      "light.a",
      "switch.lamp",
    ]);
  });

  it("drops an area-less light rather than giving it a room of its own", async () => {
    const hass = hassFromSnapshots({
      states: { "light.nowhere": { state: "on" } },
      entities: { "light.nowhere": {} },
      areas: {},
    });
    expect(await discoverLightRooms(hass, {})).toEqual([]);
  });
});

describe("deviceSiblings", () => {
  it("keeps diagnostics after primaries and drops config, hidden and disabled", () => {
    const state = (id: string) => ({ entity_id: id, state: "1", attributes: {}, last_changed: "", last_updated: "" });
    const ids = ["sensor.h", "sensor.t", "sensor.bat", "sensor.rssi", "switch.lock", "sensor.hid", "sensor.off", "sensor.other"];
    const hass = {
      states: Object.fromEntries(ids.map((id) => [id, state(id)])),
      entities: {
        "sensor.h": { device_id: "d" },
        "sensor.t": { device_id: "d" },
        "sensor.rssi": { device_id: "d", entity_category: "diagnostic" },
        "sensor.bat": { device_id: "d", entity_category: "diagnostic" },
        "switch.lock": { device_id: "d", entity_category: "config" },
        "sensor.hid": { device_id: "d", hidden: true },
        "sensor.off": { device_id: "d", disabled_by: "user" },
        "sensor.other": { device_id: "e" },
      },
    } as unknown as HomeAssistant;
    expect(deviceSiblings(hass, "sensor.h")).toEqual(["sensor.t", "sensor.bat", "sensor.rssi"]);
    expect(deviceSiblings(hass, "sensor.none")).toEqual([]);
  });
});

// A group created with "hide members" hides every member; the user has said
// they do not want to see those on automatically built dashboards (#33).
describe("discovery leaves hidden entities out", () => {
  const groupHass = () =>
    hassFromSnapshots({
      states: {
        "light.living": { state: "on", attributes: { entity_id: ["light.living_1", "light.living_2"] } },
        "light.living_1": { state: "on" },
        "light.living_2": { state: "on" },
      },
      entities: {
        "light.living": { area_id: "living" },
        "light.living_1": { area_id: "living", hidden: true },
        "light.living_2": { area_id: "living", hidden: true },
      },
      areas: { living: { name: "Living room" } },
    });

  it("shows the group but not its hidden members, and still switches them", async () => {
    const [room] = await discoverLightRooms(groupHass(), { groupHandling: "all" });
    expect(room.entities).toEqual(["light.living"]);
    expect(room.toggleEntities).toEqual(["light.living", "light.living_1", "light.living_2"]);
  });

  it("shows a hidden light that is named in include_entities", async () => {
    const [room] = await discoverLightRooms(groupHass(), {
      filter: { include_entities: ["light.living", "light.living_1"] },
    });
    expect(room.entities).toEqual(["light.living", "light.living_1"]);
  });

  it("drops a room whose only lights are hidden", async () => {
    const hass = hassFromSnapshots({
      states: { "light.a": { state: "on" } },
      entities: { "light.a": { area_id: "attic", hidden: true } },
      areas: { attic: { name: "Attic" } },
    });
    expect(await discoverLightRooms(hass, {})).toEqual([]);
  });

  it("reads hidden_by from the full registry as well as hidden from the display one", () => {
    const hass = { states: {}, entities: { "light.a": { hidden: true } } } as unknown as HomeAssistant;
    expect(isHiddenEntity(hass, "light.a")).toBe(true);
    expect(isHiddenEntity(hass, "light.b")).toBe(false);
    expect(isHiddenEntity(hass, "light.b", { hidden_by: "integration" })).toBe(true);
    expect(isHiddenEntity(hass, "light.b", { hidden_by: null })).toBe(false);
  });

  it("skips hidden batteries, people, leak and occupancy sensors", async () => {
    const hass = hassFromSnapshots({
      states: {
        "sensor.remote_battery": { state: "80", attributes: { device_class: "battery" } },
        "sensor.hidden_battery": { state: "80", attributes: { device_class: "battery" } },
        "person.alex": { state: "home" },
        "person.guest": { state: "home" },
        "binary_sensor.sink_leak": { state: "off", attributes: { device_class: "moisture" } },
        "binary_sensor.old_leak": { state: "off", attributes: { device_class: "moisture" } },
        "binary_sensor.hall_motion": { state: "off", attributes: { device_class: "motion" } },
        "binary_sensor.raw_motion": { state: "off", attributes: { device_class: "motion" } },
      },
      entities: {
        "sensor.hidden_battery": { hidden: true },
        "person.guest": { hidden: true },
        "binary_sensor.old_leak": { area_id: "kitchen", hidden: true },
        "binary_sensor.sink_leak": { area_id: "kitchen" },
        "binary_sensor.hall_motion": { area_id: "hall" },
        "binary_sensor.raw_motion": { area_id: "office", hidden: true },
      },
      areas: { kitchen: { name: "Kitchen" }, hall: { name: "Hall" }, office: { name: "Office" } },
    });
    expect(await discoverBatteryEntities(hass, {})).toEqual(["sensor.remote_battery"]);
    expect(await discoverPersonEntities(hass, {})).toEqual(["person.alex"]);
    expect((await discoverLeakSensors(hass, {})).map((s) => s.entity)).toEqual(["binary_sensor.sink_leak"]);
    expect((await discoverOccupancyRooms(hass, {})).flatMap((r) => r.entities)).toEqual(["binary_sensor.hall_motion"]);
  });

  it("skips a hidden temperature sensor unless include_entities names it", async () => {
    const hass = hassFromSnapshots({
      states: {
        "sensor.office_temperature": { state: "21", attributes: { device_class: "temperature" } },
        "sensor.trv_temperature": { state: "24", attributes: { device_class: "temperature" } },
      },
      entities: {
        "sensor.office_temperature": { area_id: "office" },
        "sensor.trv_temperature": { area_id: "bedroom", hidden: true },
      },
      areas: { office: { name: "Office" }, bedroom: { name: "Bedroom" } },
    });
    expect((await discoverClimateRooms(hass, {})).map((r) => r.name)).toEqual(["Office"]);
    const named = await discoverClimateRooms(hass, {
      filter: { include_entities: ["sensor.office_temperature", "sensor.trv_temperature"] },
    });
    expect(named.map((r) => r.name).sort()).toEqual(["Bedroom", "Office"]);
  });
});

describe("entityShortName", () => {
  const st = (name: string) => ({ state: "off", attributes: { friendly_name: name } }) as unknown as HassEntity;
  const hass = {
    states: {
      "light.kitchen": st("KitchenSwitch Kitchen Light"),
      "light.hall": st("HallSwitch"),
      "light.hallway": st("Hall way lamp"),
      "light.loose": st("Porch"),
      "light.hallway2": st("Hallway lamp"),
    },
    entities: {
      "light.kitchen": { device_id: "d1" },
      "light.hall": { device_id: "d2" },
      "light.hallway": { device_id: "d3" },
      "light.hallway2": { device_id: "d3" },
    },
    devices: { d1: { name: "KitchenSwitch" }, d2: { name: "HallSwitch" }, d3: { name: "Old name", name_by_user: "Hall" } },
  } as unknown as HomeAssistant;
  it("drops the device's name in front of the entity's own (#87)", () => {
    expect(entityShortName(hass, "light.kitchen")).toBe("Kitchen Light");
    expect(entityShortName(hass, "light.hallway")).toBe("way lamp");
  });
  it("keeps a name that is only the device's, one without a device, and a prefix that is not a whole word", () => {
    expect(entityShortName(hass, "light.hall")).toBe("HallSwitch");
    expect(entityShortName(hass, "light.loose")).toBe("Porch");
    expect(entityShortName(hass, "light.hallway2")).toBe("Hallway lamp");
  });
});

describe("labelFilter (#118)", () => {
  const hass = {
    entities: {
      "switch.crib": { entity_id: "switch.crib", device_id: "plug", labels: [] },
      "switch.hcl": { entity_id: "switch.hcl", device_id: "hue", labels: ["helper"] },
      "light.ceiling": { entity_id: "light.ceiling", device_id: "hue", labels: [] },
    },
    devices: { plug: { labels: ["room"] }, hue: { labels: [] } },
  } as unknown as HomeAssistant;

  it("passes everything without labels to filter by", () => {
    expect(["switch.crib", "switch.hcl"].filter(labelFilter(hass, undefined, []))).toEqual(["switch.crib", "switch.hcl"]);
  });

  it("drops an entity whose own label is excluded", () => {
    const keep = labelFilter(hass, undefined, ["helper"]);
    expect(["switch.crib", "switch.hcl", "light.ceiling"].filter(keep)).toEqual(["switch.crib", "light.ceiling"]);
  });

  it("keeps only what carries an included label, its device's counting too", () => {
    const keep = labelFilter(hass, ["room"], undefined);
    expect(["switch.crib", "switch.hcl", "light.ceiling"].filter(keep)).toEqual(["switch.crib"]);
  });
});

describe("discovery label filters (#118)", () => {
  const hass = hassFromSnapshots({
    states: {
      "sensor.remote_battery": { state: "80", attributes: { device_class: "battery" } },
      "sensor.phone_battery": { state: "55", attributes: { device_class: "battery" } },
      "sensor.lock_battery": { state: "90", attributes: { device_class: "battery" } },
    },
    entities: {
      "sensor.remote_battery": { device_id: "remote", labels: [] },
      "sensor.phone_battery": { labels: ["mobile"] },
      "sensor.lock_battery": { device_id: "lock", labels: [] },
    },
    devices: { remote: { labels: ["living"] }, lock: { labels: ["mobile", "living"] } },
  });

  it("leaves out what carries an excluded label, on the entity or its device", async () => {
    expect(await discoverBatteryEntities(hass, { excludeLabels: ["mobile"] })).toEqual(["sensor.remote_battery"]);
  });

  it("includes by the device's labels too, and an exclusion still wins", async () => {
    expect(await discoverBatteryEntities(hass, { includeLabels: ["living"] })).toEqual(["sensor.remote_battery", "sensor.lock_battery"]);
    expect(await discoverBatteryEntities(hass, { includeLabels: ["living"], excludeLabels: ["mobile"] })).toEqual(["sensor.remote_battery"]);
  });
});

describe("leak and occupancy label filters (#118)", () => {
  const hass = hassFromSnapshots({
    states: {
      "binary_sensor.sink_leak": { state: "off", attributes: { device_class: "moisture" } },
      "binary_sensor.cellar_leak": { state: "off", attributes: { device_class: "moisture" } },
      "binary_sensor.hall_motion": { state: "off", attributes: { device_class: "motion" } },
      "binary_sensor.shed_motion": { state: "off", attributes: { device_class: "motion" } },
    },
    entities: {
      "binary_sensor.sink_leak": { labels: [] },
      "binary_sensor.cellar_leak": { device_id: "cellar", labels: [] },
      "binary_sensor.hall_motion": { labels: [] },
      "binary_sensor.shed_motion": { labels: ["garden"] },
    },
    devices: { cellar: { labels: ["garden"] } },
  });

  it("leaves out leak sensors by the device's label", async () => {
    expect((await discoverLeakSensors(hass, { excludeLabels: ["garden"] })).map((s) => s.entity)).toEqual(["binary_sensor.sink_leak"]);
    expect((await discoverLeakSensors(hass, { includeLabels: ["garden"] })).map((s) => s.entity)).toEqual(["binary_sensor.cellar_leak"]);
  });

  it("leaves out occupancy sensors by label", async () => {
    const rooms = await discoverOccupancyRooms(hass, { excludeLabels: ["garden"] });
    expect(rooms.flatMap((r) => r.entities)).toEqual(["binary_sensor.hall_motion"]);
  });
});

describe("areaOrder (#141, #143)", () => {
  it("orders by floor level, then the registry's floor and area order; no area last", async () => {
    const { areaOrder } = await import("./ha-registry");
    const hass = {
      floors: { og: { name: "OG", level: 1 }, eg: { name: "EG", level: 0 }, garden: { name: "Garden", level: null } },
      areas: {
        bad: { floor_id: "og" },
        kueche: { floor_id: "eg" },
        wohnzimmer: { floor_id: "eg" },
        schuppen: { floor_id: "garden" },
        flur: {},
      },
    } as never;
    const ids = ["flur", undefined, "schuppen", "bad", "wohnzimmer", "kueche"];
    expect([...ids].sort(areaOrder(hass))).toEqual(["kueche", "wohnzimmer", "bad", "schuppen", "flur", undefined]);
  });
});

describe("excludeIntegrations", () => {
  it("leaves out what an integration brought, and keeps what has no registry entry", async () => {
    const battery = (id: string) => ({ entity_id: id, state: "50", attributes: { device_class: "battery" } });
    const hass = {
      states: { "sensor.a": battery("sensor.a"), "sensor.b": battery("sensor.b"), "sensor.c": battery("sensor.c") },
      entities: { "sensor.a": { platform: "mqtt" }, "sensor.b": { platform: "remote_homeassistant" } },
    } as never;
    expect(await discoverBatteryEntities(hass, { excludeIntegrations: ["remote_homeassistant"] })).toEqual(["sensor.a", "sensor.c"]);
    expect(await discoverBatteryEntities(hass, {})).toEqual(["sensor.a", "sensor.b", "sensor.c"]);
  });
});

describe("a battery reported twice", () => {
  const battery = (id: string, state: string) => ({ entity_id: id, state, attributes: { device_class: "battery" } });
  const hass = {
    states: {
      "binary_sensor.leak_low": battery("binary_sensor.leak_low", "off"),
      "sensor.leak": battery("sensor.leak", "80"),
      "binary_sensor.window_low": battery("binary_sensor.window_low", "off"),
      "binary_sensor.loose_low": battery("binary_sensor.loose_low", "off"),
      "sensor.loose": battery("sensor.loose", "70"),
    },
    entities: {
      "binary_sensor.leak_low": { device_id: "leak" },
      "sensor.leak": { device_id: "leak" },
      "binary_sensor.window_low": { device_id: "window" },
    },
  } as never;

  it("shows the level only, and keeps a low sensor that is all there is", async () => {
    expect(await discoverBatteryEntities(hass, {})).toEqual(["sensor.leak", "binary_sensor.window_low", "binary_sensor.loose_low", "sensor.loose"]);
  });

  it("keeps one the config names", async () => {
    expect(await discoverBatteryEntities(hass, { keep: ["binary_sensor.leak_low"] })).toContain("binary_sensor.leak_low");
  });
});
