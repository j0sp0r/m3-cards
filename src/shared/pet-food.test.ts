import { describe, expect, it } from "vitest";
import { afterFeeding, afterRefill, defaultRefill, foodDecimals, formatAmount, reachDays, readNumber } from "./pet-food";

describe("pet food", () => {
  it("reach = stock / (portion × feedings a day)", () => {
    expect(reachDays(12, 1, 2)).toBe(6);
    expect(reachDays(800, 80, 2)).toBe(5);
    expect(reachDays(undefined, 1, 1)).toBeUndefined();
    expect(reachDays(5, 0, 1)).toBeUndefined();
  });

  it("a feeding takes one portion off, never below zero; a refill adds and respects the max", () => {
    expect(afterFeeding(3, 1)).toBe(2);
    expect(afterFeeding(0.3, 0.5)).toBe(0);
    expect(afterFeeding(1.1, 0.1)).toBe(1);
    expect(afterRefill(2, 24)).toBe(26);
    expect(afterRefill(90, 24, 100)).toBe(100);
    expect(defaultRefill(0.5, 2)).toBe(7);
  });

  it("decimals by unit", () => {
    expect(foodDecimals("g", 80)).toBe(0);
    expect(foodDecimals("kg", 0.08)).toBe(1);
    expect(foodDecimals("Dosen", 0.5)).toBe(1);
    expect(foodDecimals("Dosen", 1)).toBe(1);
    expect(formatAmount(6, "Dosen", 1, "de")).toBe("6 Dosen");
    expect(foodDecimals("Beutel", 0.25)).toBe(2);
    expect(formatAmount(6.5, "Dosen", 0.5, "de")).toBe("6,5 Dosen");
    expect(formatAmount(1234, "g", 80, "de")).toBe("1.234 g");
  });

  it("reads numbers with a comma too", () => {
    expect(readNumber("2,5")).toBe(2.5);
    expect(readNumber("unavailable")).toBeUndefined();
    expect(readNumber(3)).toBe(3);
  });
});
