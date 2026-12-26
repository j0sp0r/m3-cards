import { describe, expect, it } from "vitest";
import { listPlaces, type ListItemState } from "./connected-cards";

const card: ListItemState = { joins: true, open: false };
const open: ListItemState = { joins: true, open: true };
const other: ListItemState = { joins: false, open: false };
const ends = (items: ListItemState[]) => listPlaces(items).map((p) => `${p.top ? "-" : "("}${p.bottom ? "-" : ")"}`);

describe("connect_cards", () => {
  it("rounds only the ends of a run", () => {
    expect(ends([card, card, card])).toEqual(["(-", "--", "-)"]);
    expect(ends([card])).toEqual(["()"]);
  });

  it("lets an open card step out", () => {
    expect(ends([card, card, open, card, card])).toEqual(["(-", "-)", "()", "(-", "-)"]);
  });

  it("ends the run at anything that is no M3 card across the full width", () => {
    expect(ends([card, card, other, card])).toEqual(["(-", "-)", "()", "()"]);
  });
});
