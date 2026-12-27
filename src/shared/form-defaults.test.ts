import { html, nothing } from "lit";
import { describe, expect, it } from "vitest";
import { readForms, twinOf } from "./form-defaults";
import { flatten, isChanged, keepOthers, matches, splitLabel, strengthKey } from "./form-logic";

const row = (data: object, names = Object.keys(data)) =>
  html`<m3-form .hass=${{}} .data=${data} .schema=${names.map((name) => ({ name, selector: {} }))}></m3-form>`;

describe("readForms", () => {
  it("finds every form, however deep", () => {
    const page = html`<m3-frame>${row({ a: 1, list: [] })}<m3-panel>${[row({ b: "x" }), nothing, html`<div>${row({ a: 2 })}</div>`]}</m3-panel></m3-frame>`;
    expect(readForms(page)).toEqual([
      { names: ["a", "list"], data: { a: 1, list: [] } },
      { names: ["b"], data: { b: "x" } },
      { names: ["a"], data: { a: 2 } },
    ]);
  });

  it("has nothing for an editor that renders nothing", () => {
    expect(readForms(nothing)).toEqual([]);
  });
});

describe("twinOf", () => {
  const card = { names: ["tap", "mode", "strip"], data: { mode: "inline" } };
  it("does not give an entry the default of the card's option of the same name", () => {
    expect(twinOf(["name", "icon", "badge", "mode"], [card])).toBeUndefined();
    expect(twinOf(["mode"], [card])).toBeUndefined();
  });
  it("still knows a form that shows a further field now", () => {
    expect(twinOf(["tap", "mode", "strip", "more"], [card])).toBe(card);
  });
  it("takes two alike for entries of a list", () => {
    const entry = (name: string) => ({ names: ["name", "icon"], data: { name } });
    expect(twinOf(["name", "icon"], [entry("a"), entry("b")])).toBeUndefined();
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

describe("keepOthers", () => {
  it("keeps what the editor does not know, and lets go of what was cleared", () => {
    expect(keepOthers<object>({ name: "a", icon: "b", mine: 1 }, { name: "c" }, ["name", "icon"])).toEqual({ mine: 1, name: "c" });
  });
});

describe("search and titles", () => {
  it("finds a row by its YAML key, not by the name the helper gave it", () => {
    const color = { name: "color-row", label: "Accent", selector: { color: {} }, keys: ["opacity-row", "accent_color"] };
    expect(matches(color, "accent_color")).toBe(true);
    expect(matches(color, "row")).toBe(false);
    // The key is for the search alone: it is no strength.
    expect(strengthKey(color)).toBeUndefined();
    expect(strengthKey({ ...color, selector: { color: { opacity: 18 } } })).toBe("opacity-row");
  });
  it("leaves units and keys as they are written", () => {
    expect(splitLabel("Capacity (kWh, for the forecast)")[1]).toBe("kWh, for the forecast");
    expect(splitLabel("Meter (collection_key)")[1]).toBe("collection_key");
    expect(splitLabel("Name (title of the card)")[1]).toBe("Title of the card");
  });
});
