import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WaveLoop, waveAt } from "./wave-loop";

/** One animation frame at a time, by hand. */
let frames: (() => void)[] = [];
const frame = (): void => {
  const due = frames;
  frames = [];
  for (const f of due) f();
};

beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
  vi.stubGlobal("document", { hidden: false, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("IntersectionObserver", undefined);
});
afterEach(() => vi.unstubAllGlobals());

const setUp = (waves = 1) => {
  const paint = vi.fn(() => waves);
  return { paint, loop: new WaveLoop({} as HTMLElement, paint, { speed: 0.1, lerp: 0.5 }) };
};

describe("WaveLoop", () => {
  it("travels while asked to, and draws every frame", () => {
    const { loop, paint } = setUp();
    loop.sync(true, 4);
    const before = loop.phase;
    paint.mockClear();
    frame();
    frame();
    expect(paint).toHaveBeenCalledTimes(2);
    expect(loop.phase).toBeCloseTo(before - 0.2);
    expect(frames).toHaveLength(1);
  });

  it("eases flat and then rests", () => {
    const { loop } = setUp();
    loop.sync(true, 4);
    for (let i = 0; i < 30; i++) frame();
    expect(loop.amplitude).toBe(4);
    loop.sync(false, 0);
    const phase = loop.phase;
    for (let i = 0; i < 30; i++) frame();
    expect(loop.amplitude).toBe(0);
    expect(loop.phase).toBe(phase);
    expect(frames).toHaveLength(0);
  });

  it("does nothing on a card without a wave", () => {
    const { loop } = setUp(0);
    loop.sync(true, 4);
    expect(frames).toHaveLength(0);
  });

  it("stops off the page and goes on when it is back", () => {
    const { loop } = setUp();
    loop.sync(true, 4);
    loop.stop();
    expect(frames).toHaveLength(0);
    loop.resume();
    expect(frames).toHaveLength(1);
  });

  it("writes where a wave is", () => {
    expect(waveAt(0, 120.5, 12)).toBe("0,120.5,12");
  });
});
