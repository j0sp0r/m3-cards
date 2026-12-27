import { html, nothing } from "lit";
import { describe, expect, it } from "vitest";
import { readForms } from "./form-defaults";
import { flatten, isChanged } from "./form-logic";

describe("readForms", () => {
  it("finds the data of every form, however deep, and the first one wins", () => {
    const row = (data: object) => html`<m3-form .hass=${{}} .data=${data} .schema=${[]}></m3-form>`;
    const page = html`<m3-frame>${row({ a: 1, list: [] })}<m3-panel>${[row({ b: "x" }), nothing, html`<div>${row({ a: 2, c: undefined })}</div>`]}</m3-panel></m3-frame>`;
    expect([...readForms(page)]).toEqual([
      ["a", 1],
      ["list", []],
      ["b", "x"],
      ["c", undefined],
    ]);
  });

  it("has nothing for an editor that renders nothing", () => {
    expect(readForms(nothing).size).toBe(0);
  });
});

describe("changed", () => {
  const field = (value: unknown) => ({ name: "x", selector: { text: {} }, default: value });
  it("takes the ways of saying nothing for the same", () => {
    expect(isChanged(field(undefined), { x: [] })).toBe(false);
    expect(isChanged(field([]), { x: undefined })).toBe(false);
    expect(isChanged(field(""), { x: "a" })).toBe(true);
    expect(isChanged(field([]), { x: ["a"] })).toBe(true);
    expect(isChanged(field(true), { x: false })).toBe(true);
  });

  it("looks into a grid", () => {
    const icon = { name: "icon", selector: { icon: {} } };
    expect(flatten([{ name: "", selector: {}, schema: [icon] } as never, icon])).toEqual([icon, icon]);
  });
});
