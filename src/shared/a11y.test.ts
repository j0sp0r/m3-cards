import { describe, expect, it, vi } from "vitest";
import { activateOnKey } from "./a11y";

const el = (interactive: boolean) => ({ matches: () => interactive });
const press = (key: string, path: unknown[], currentTarget: unknown) =>
  ({ key, currentTarget, composedPath: () => path, preventDefault: vi.fn() }) as unknown as KeyboardEvent;

describe("activateOnKey", () => {
  it("activates on Enter and Space on the element itself", () => {
    const run = vi.fn();
    const row = el(true);
    activateOnKey(run)(press("Enter", [row], row));
    activateOnKey(run)(press(" ", [row], row));
    activateOnKey(run)(press("a", [row], row));
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("leaves a key on a button inside to that button", () => {
    const run = vi.fn();
    const row = el(true);
    const e = press("Enter", [el(false), el(true), row], row);
    activateOnKey(run)(e);
    expect(run).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it("takes a key from plain content inside", () => {
    const run = vi.fn();
    const row = el(true);
    activateOnKey(run)(press("Enter", [el(false), row], row));
    expect(run).toHaveBeenCalledOnce();
  });
});
