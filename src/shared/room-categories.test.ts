import { describe, expect, it } from "vitest";
import { domainOf, groupByCategory } from "./room-categories";

describe("groupByCategory (#171)", () => {
  const area = ["light.ceiling", "switch.heater_plug", "switch.desk", "climate.radiator"];

  it("groups by domain without add_entities", () => {
    const g = groupByCategory(area, undefined);
    expect(g.get("switch")).toEqual(["switch.heater_plug", "switch.desk"]);
    expect(g.get("climate")).toEqual(["climate.radiator"]);
  });

  it("moves a gathered entity to its category and out of its own", () => {
    const g = groupByCategory(area, [{ domain: "climate", add_entities: ["switch.heater_plug"] }]);
    expect(g.get("climate")).toEqual(["climate.radiator", "switch.heater_plug"]);
    expect(g.get("switch")).toEqual(["switch.desk"]);
  });

  it("takes entities from other rooms, and makes a category of its own", () => {
    const g = groupByCategory(area, [{ domain: "heaters", add_entities: ["switch.heater_plug", "fan.bathroom_heater"] }]);
    expect(g.get("heaters")).toEqual(["switch.heater_plug", "fan.bathroom_heater"]);
  });

  it("leaves excluded entities out, and the first category wins", () => {
    const g = groupByCategory(
      area,
      [
        { domain: "climate", add_entities: ["switch.heater_plug", "fan.gone"] },
        { domain: "heaters", add_entities: ["switch.heater_plug"] },
      ],
      new Set(["fan.gone"]),
    );
    expect(g.get("climate")).toEqual(["climate.radiator", "switch.heater_plug"]);
    expect(g.has("heaters")).toBe(false);
  });

  it("domainOf", () => {
    expect(domainOf("switch.a")).toBe("switch");
    expect(domainOf("nope")).toBe("");
  });
});
