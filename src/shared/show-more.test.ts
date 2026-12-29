import { beforeAll, describe, expect, it, vi } from "vitest";
import { ShowMoreMotion } from "./show-more";

function fakeEl(height: number, children: object[] = []) {
  return { offsetHeight: height, children, animate: vi.fn() };
}

function setup() {
  let open = false;
  const inner = fakeEl(100, [fakeEl(40)]);
  const host = {
    hasUpdated: false,
    renderRoot: { querySelector: () => inner },
    addController: vi.fn(),
  };
  const motion = new ShowMoreMotion(host as never, () => open, () => true);
  return { motion, inner, host, toggle: () => (open = !open) };
}

// Plain node: the fades check `instanceof HTMLElement`, which the fakes are not.
beforeAll(() => vi.stubGlobal("HTMLElement", class {}));

describe("ShowMoreMotion", () => {
  it("does nothing on the first render", () => {
    const { motion, inner } = setup();
    motion.hostUpdate();
    motion.hostUpdated();
    expect(inner.animate).not.toHaveBeenCalled();
  });

  it("eases the card to its new height when the watched value changes", () => {
    const { motion, inner, host, toggle } = setup();
    motion.hostUpdate();
    motion.hostUpdated();
    host.hasUpdated = true;
    toggle();
    motion.hostUpdate(); // measures 100
    inner.offsetHeight = 180;
    motion.hostUpdated();
    expect(inner.animate).toHaveBeenCalledTimes(1);
    const frames = inner.animate.mock.calls[0][0] as Array<{ height: string }>;
    expect(frames[0].height).toBe("100px");
    expect(frames[1].height).toBe("180px");
  });

  it("holds the blocks at their own height meanwhile, so no button is squeezed", () => {
    const { motion, inner, host, toggle } = setup();
    motion.hostUpdate();
    motion.hostUpdated();
    host.hasUpdated = true;
    toggle();
    motion.hostUpdate();
    inner.offsetHeight = 180;
    motion.hostUpdated();
    const block = inner.children[0] as ReturnType<typeof fakeEl>;
    const [frames, timing] = block.animate.mock.calls[0] as [Array<{ flexShrink: number }>, KeyframeAnimationOptions];
    expect(frames.every((f) => f.flexShrink === 0)).toBe(true);
    expect(timing.duration).toBe((inner.animate.mock.calls[0][1] as KeyframeAnimationOptions).duration);
    expect(timing.fill).toBeUndefined();
  });

  it("leaves an unchanged value alone", () => {
    const { motion, inner, host } = setup();
    motion.hostUpdate();
    motion.hostUpdated();
    host.hasUpdated = true;
    motion.hostUpdate();
    motion.hostUpdated();
    expect(inner.animate).not.toHaveBeenCalled();
  });
});
