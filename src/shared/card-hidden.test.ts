import { describe, expect, it, vi } from "vitest";
import { isBeingEdited, setCardHidden } from "./card-hidden";

const SOURCES = import.meta.glob(["../m3-*-card.ts", "../m3-*-mini.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("a card that hides itself", () => {
  it("is marked hidden and says so once per change", () => {
    const card = { hidden: false, dispatchEvent: vi.fn() };
    const set = (hide: boolean) => setCardHidden(card as unknown as HTMLElement, hide);
    set(false);
    expect(card.dispatchEvent).not.toHaveBeenCalled();
    set(true);
    set(true);
    expect(card.hidden).toBe(true);
    expect(card.dispatchEvent).toHaveBeenCalledTimes(1);
    expect((card.dispatchEvent.mock.calls[0][0] as Event).type).toBe("card-visibility-changed");
    set(false);
    expect(card.dispatchEvent).toHaveBeenCalledTimes(2);
  });

  it("stays while it is edited, on itself or on its wrapper", () => {
    const is = (card: object) => isBeingEdited(card as HTMLElement);
    expect(is({ parentElement: null })).toBe(false);
    expect(is({ preview: true, parentElement: null })).toBe(true);
    expect(is({ parentElement: { editMode: true } })).toBe(true);
  });

  it("leaves no gap, whichever option hides it (#242)", () => {
    const hiding = Object.entries(SOURCES).filter(([, src]) => /\bhide_when_(empty|idle|ready)\b|when_empty !== "row"|unavailable_style === "hidden"/.test(src));
    expect(hiding.length).toBeGreaterThanOrEqual(12);
    for (const [file, src] of hiding) expect(/setCardHidden\(|card-visibility-changed/.test(src), file).toBe(true);
  });
});
