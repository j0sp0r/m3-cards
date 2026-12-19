import { describe, it, expect } from "vitest";
import { plantNotifyParts } from "./plant-notify";

describe("plantNotifyParts", () => {
  const texts = { message: "{pflanze} needs water: below {min} % for {stunden} h (now {feuchte} %)" };
  it("one trigger per plant, with its own minimum and delay", () => {
    const p = plantNotifyParts({
      plants: [
        { entity: "sensor.basil_moisture", name: "Basil", threshold: 35, overdueHours: 12 },
        { entity: "plant.cactus", name: "Cactus {x}", threshold: 10, overdueHours: 72 },
      ],
      texts,
    });
    expect(p.usable).toBe(true);
    expect(p.triggers[0]).toEqual({ trigger: "numeric_state", entity_id: "sensor.basil_moisture", below: 35, for: { hours: 12 }, id: "p0" });
    expect(p.triggers[1]).toMatchObject({ entity_id: "plant.cactus", attribute: "moisture", below: 10, id: "p1" });
    expect(p.variables.tbl).toContain('"n":"Cactus x"');
    expect(p.message).toBe("{{ p.n }} needs water: below {{ p.min }} % for {{ p.h }} h (now {{ feuchte }} %)");
  });
  it("is unusable without plants, and takes a custom text", () => {
    expect(plantNotifyParts({ plants: [], texts }).usable).toBe(false);
    expect(plantNotifyParts({ plants: [{ entity: "sensor.a", name: "A", threshold: 30, overdueHours: 24 }], texts: { ...texts, custom: "Water {pflanze}!" } }).message).toBe("Water {{ p.n }}!");
  });
});
