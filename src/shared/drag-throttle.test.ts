import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DragThrottle } from "./drag-throttle";

describe("DragThrottle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    vi.advanceTimersByTime(10_000);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sends a tap once, not once for the press and once for the release", () => {
    const fn = vi.fn();
    const t = new DragThrottle<number>(fn, 200);
    t.call(40);
    t.flush(40);
    expect(fn.mock.calls).toEqual([[40]]);
  });

  it("always sends the value a drag ends on", () => {
    const fn = vi.fn();
    const t = new DragThrottle<number>(fn, 200);
    t.call(40);
    t.call(41);
    t.call(42);
    t.flush(42);
    vi.advanceTimersByTime(1000);
    expect(fn.mock.calls).toEqual([[40], [42]]);
  });

  it("does not repeat a value sent while the finger rested", () => {
    const fn = vi.fn();
    const t = new DragThrottle<number>(fn, 200);
    t.call(40);
    t.call(45);
    vi.advanceTimersByTime(500);
    t.flush(45);
    expect(fn.mock.calls).toEqual([[40], [45]]);
  });

  it("sends the same value again in a new gesture", () => {
    const fn = vi.fn();
    const t = new DragThrottle<number>(fn, 200);
    t.call(40);
    t.flush(40);
    vi.advanceTimersByTime(1000);
    t.call(40);
    t.flush(40);
    expect(fn.mock.calls).toEqual([[40], [40]]);
  });
});
