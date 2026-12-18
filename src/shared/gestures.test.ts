import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TapHoldGesture } from "./gestures";

// Node has no DOM: a window and a document that are just event targets.
const win = new EventTarget() as EventTarget & { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };
const doc = new EventTarget() as EventTarget & { visibilityState: string };

const ptr = (pointerId: number) => ({ clientX: 10, clientY: 10, pointerId, preventDefault: () => {} }) as unknown as PointerEvent;

describe("TapHoldGesture: a press the system takes over (#177)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    win.setTimeout = setTimeout;
    win.clearTimeout = clearTimeout;
    doc.visibilityState = "visible";
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("navigator", {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const setup = () => {
    const onTap = vi.fn();
    const onHold = vi.fn();
    const l = new TapHoldGesture().listeners({ onTap, onHold });
    return { onTap, onHold, l };
  };

  it("taps on a release of the same pointer", () => {
    const { onTap, l } = setup();
    l["@pointerdown"](ptr(1));
    l["@pointerup"](ptr(1));
    expect(onTap).toHaveBeenCalledOnce();
  });

  it("ignores a release with no press of its own", () => {
    const { onTap, l } = setup();
    l["@pointerup"](ptr(1));
    l["@pointerdown"](ptr(1));
    l["@pointerup"](ptr(2));
    expect(onTap).not.toHaveBeenCalled();
  });

  it("drops the press when the page is hidden: no hold, no tap on return", () => {
    const { onTap, onHold, l } = setup();
    l["@pointerdown"](ptr(1));
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(1000);
    l["@pointerup"](ptr(1));
    expect(onHold).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
  });

  it("drops the press when the window loses focus", () => {
    const { onTap, onHold, l } = setup();
    l["@pointerdown"](ptr(1));
    win.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(1000);
    l["@pointerup"](ptr(1));
    expect(onHold).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
  });

  it("a hold still swallows its own release", () => {
    const { onTap, onHold, l } = setup();
    l["@pointerdown"](ptr(1));
    vi.advanceTimersByTime(600);
    l["@pointerup"](ptr(1));
    expect(onHold).toHaveBeenCalledOnce();
    expect(onTap).not.toHaveBeenCalled();
  });
});
