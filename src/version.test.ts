import { describe, expect, it } from "vitest";
import pkg from "../package.json?raw";
import { CARD_VERSION } from "./const";

// Printed in the console banner and stamped into configs; 2.20.0 went out
// still calling itself 2.19.0.
describe("CARD_VERSION", () => {
  it("is the version in package.json", () => {
    expect(CARD_VERSION).toBe(JSON.parse(pkg).version);
  });
});
