import { describe, expect, it } from "vitest";
import { inCardDialog, inCardPicker } from "./picker-tile";

const CARDS = import.meta.glob("../m3-*card*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const el = (localName: string, parent?: unknown, classes: string[] = []) =>
  ({ localName, parentElement: parent ?? null, classList: { contains: (c: string) => classes.includes(c) } }) as unknown as Element;

describe("a card in the Add card dialog", () => {
  it("is told from one on a dashboard and from the editor's preview", () => {
    const picker = el("div", { parentNode: { host: el("hui-card-picker") }, localName: "div", classList: { contains: () => true } });
    expect(inCardPicker(el("m3-battery-card", picker))).toBe(true);
    const edit = el("m3-battery-card", el("hui-card-preview"));
    expect(inCardPicker(edit)).toBe(false);
    expect(inCardDialog(edit)).toBe(true);
    expect(inCardDialog(el("m3-battery-card", el("hui-card")))).toBe(false);
  });

  it("shows a preview unless the card has a reason not to", () => {
    // A still from a real camera, a history call, long statistics, a network
    // nobody has set up, a sheet that is invisible until opened, a registry read.
    const without = ["availability", "camera", "energy-usage", "nas", "network", "popup"];
    const off = Object.entries(CARDS)
      .filter(([, text]) => /^\s+preview: false,/m.test(text))
      .map(([file]) => file.replace(/^.*\/m3-|-card\.ts$/g, ""));
    expect(off.sort()).toEqual(without);
  });
});
