import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedStatsCall } from "./ha-statistics";
import type { HomeAssistant } from "../types";

afterEach(() => vi.useRealTimers());

describe("cachedStatsCall", () => {
  it("shares an answer for a while and lets go of it afterwards", async () => {
    vi.useFakeTimers();
    const callWS = vi.fn(async (_params: unknown) => ({}));
    const hass = { callWS } as unknown as HomeAssistant;
    const deleted = vi.spyOn(Map.prototype, "delete");
    await cachedStatsCall(hass, { end_time: "a" });
    await cachedStatsCall(hass, { end_time: "a" });
    expect(callWS).toHaveBeenCalledTimes(1);
    // Every request that ends "now" has a key of its own; the old one has to go.
    vi.advanceTimersByTime(31_000);
    await cachedStatsCall(hass, { end_time: "b" });
    expect(deleted).toHaveBeenCalledWith(JSON.stringify({ end_time: "a" }));
    deleted.mockRestore();
  });
});
