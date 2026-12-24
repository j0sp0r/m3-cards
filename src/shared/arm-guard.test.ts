import { describe, expect, it } from "vitest";
import { ARM_GUARD_MS, ArmGuard } from "./arm-guard";

describe("ArmGuard", () => {
  it("takes the second tap of a double tap for part of the first", () => {
    let now = 1000;
    const guard = new ArmGuard(() => now);
    guard.arm();
    now += 120;
    expect(guard.tooSoon).toBe(true);
    now += ARM_GUARD_MS;
    expect(guard.tooSoon).toBe(false);
  });

  it("lets a tap through when nothing was asked", () => {
    expect(new ArmGuard(() => 0).tooSoon).toBe(false);
  });
});
