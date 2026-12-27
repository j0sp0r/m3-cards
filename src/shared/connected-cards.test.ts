import { describe, expect, it } from "vitest";
import { contacts, listPlaces, type ListItemState } from "./connected-cards";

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

describe("cards side by side", () => {
  const box = (left: number, top: number, width = 180, height = 56) => ({ left, top, width, height });
  const shape = (c: { corners: boolean[] }) => c.corners.map((t) => (t ? "-" : "o")).join("");

  it("rounds the outer corners of a block of four", () => {
    const four = contacts([box(0, 0), box(188, 0), box(0, 64), box(188, 64)], 8, 8);
    // top left, top right, bottom right, bottom left
    expect(four.map(shape)).toEqual(["o---", "-o--", "---o", "--o-"]);
    expect(four[0]).toMatchObject({ top: false, right: true, bottom: true, left: false });
  });

  it("follows cards of different heights", () => {
    // Two rows and one on the left, one and two on the right.
    const four = contacts([box(0, 0, 180, 120), box(188, 0), box(188, 64, 180, 120), box(0, 128)], 8, 8);
    expect(four.map(shape)).toEqual(["o---", "-o--", "--o-", "---o"]);
  });

  it("leaves a card alone that stands apart or is not there", () => {
    expect(contacts([box(0, 0), box(0, 200)], 8, 8).map(shape)).toEqual(["oooo", "oooo"]);
    expect(contacts([box(0, 0), undefined], 8, 8).map(shape)).toEqual(["oooo", "oooo"]);
  });
});
