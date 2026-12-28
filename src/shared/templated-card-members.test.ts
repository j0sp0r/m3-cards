import { describe, expect, it } from "vitest";
import mixin from "./templated-card.ts?raw";

// Nearly every card is a TemplatedCard. A private member of the mixin that a card
// names too is one and the same field at run time, and TypeScript does not see it.
const cards = import.meta.glob("../m3-*-card*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const own = (code: string): string[] =>
  [...code.matchAll(/^ {2,4}(?:@\w+\([^)]*\) )?(?:private|protected) (?:static |readonly |async |get |set )*(_\w+)/gm)].map((m) => m[1]);

describe("the members of the shared card class", () => {
  const shared = new Set(own(mixin));
  it("are found", () => expect(shared.has("_nameSlider")).toBe(true));
  it("are named by no card", () => {
    const templated = Object.entries(cards).filter(([, code]) => /extends TemplatedCard\(/.test(code));
    expect(templated.length).toBeGreaterThan(60);
    expect(templated.flatMap(([f, code]) => own(code).filter((m) => shared.has(m)).map((m) => `${f}: ${m}`))).toEqual([]);
  });
});
