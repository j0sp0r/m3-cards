import { describe, it, expect } from "vitest";
import { petNames } from "./pet-names";

describe("petNames", () => {
  it("keeps a plain list", () => {
    expect(petNames(["Minka", " Felix "])).toEqual(["Minka", "Felix"]);
  });
  it("splits two animals entered as one name", () => {
    expect(petNames(["Luna & Max"])).toEqual(["Luna", "Max"]);
    expect(petNames(["Luna und Max"])).toEqual(["Luna", "Max"]);
    expect(petNames(["Luna, Milo and Kiki"])).toEqual(["Luna", "Milo", "Kiki"]);
    expect(petNames(["Tom+Jerry"])).toEqual(["Tom", "Jerry"]);
  });
  it("leaves names that only contain the letters alone", () => {
    expect(petNames(["Undine", "Sandy"])).toEqual(["Undine", "Sandy"]);
  });
  it("is empty without names", () => {
    expect(petNames(undefined)).toEqual([]);
    expect(petNames(["", " "])).toEqual([]);
  });
});
