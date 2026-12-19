import { describe, it, expect } from "vitest";
import { dynamicTariffNotifyParts, windowTemplate } from "./dynamic-tariff-notify";

const base = {
  hours: 3,
  advance: 0,
  factor: 100,
  decimals: 1,
  unit: "ct",
  decimalComma: true,
  texts: { now: "Cheapest {n} h from now: {von}–{bis}, Ø {preis}", soon: "In {minuten} min: cheapest {n} h {von}–{bis}" },
};

describe("dynamicTariffNotifyParts", () => {
  it("reads a sensor's lists and checks every quarter hour", () => {
    const p = dynamicTariffNotifyParts({ ...base, entity: "sensor.price" });
    expect(p.usable).toBe(true);
    expect(p.triggers).toEqual([{ trigger: "time_pattern", minutes: "/15" }]);
    expect(p.actions[0]).toHaveProperty("variables.win");
    expect(p.message).toBe("Cheapest 3 h from now: {{ von }}–{{ bis }}, Ø {{ preis }} ct/kWh");
    const cond = p.actions.find((a) => a.condition === "template") as { value_template: string };
    expect(cond.value_template).toContain("- 0");
  });

  it("calls a price service first and reads its response", () => {
    const p = dynamicTariffNotifyParts({ ...base, service: "tibber.get_prices", advance: 30 });
    expect(p.actions[0]).toEqual({ action: "tibber.get_prices", data: {}, response_variable: "resp" });
    expect(String((p.actions[1] as { variables: { win: string } }).variables.win)).toContain("resp.response");
    expect(p.message).toContain("In 30 min");
  });

  it("is unusable without a source, and uses a custom text", () => {
    const p = dynamicTariffNotifyParts({ ...base, texts: { ...base.texts, custom: "Go {von}" } });
    expect(p.usable).toBe(false);
    expect(p.message).toBe("Go {{ von }}");
  });

  it("puts own keys first", () => {
    const t = windowTemplate({ ...base, entity: "sensor.p", priceKey: "cost", todayAttribute: "heute" });
    expect(t).toContain("['heute','raw_today'");
    expect(t).toContain("['cost','total'");
  });
});
