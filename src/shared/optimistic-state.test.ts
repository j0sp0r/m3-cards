import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OptimisticState } from "./optimistic-state";

describe("OptimisticState", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("holds the guess until the real state agrees", () => {
    const state = new OptimisticState<string>();
    state.set("paused", "printing");
    expect(state.resolve("printing")).toEqual({ value: "paused", pending: true });
    expect(state.resolve("paused")).toEqual({ value: "paused", pending: false });
    expect(state.resolve("printing")).toEqual({ value: "printing", pending: false });
  });

  it("drops it for a third state: the print finished instead of pausing", () => {
    const state = new OptimisticState<string>();
    state.set("paused", "printing");
    expect(state.resolve("idle")).toEqual({ value: "idle", pending: false });
    expect(state.resolve("printing")).toEqual({ value: "printing", pending: false });
  });

  it("gives up after its time and says so", () => {
    const onExpire = vi.fn();
    const state = new OptimisticState<string>({ ttlMs: 5000, onExpire });
    state.set("paused", "printing");
    vi.advanceTimersByTime(5001);
    expect(onExpire).toHaveBeenCalledOnce();
    expect(state.resolve("printing")).toEqual({ value: "printing", pending: false });
  });
});
