import { describe, expect, it, vi } from "vitest";
import { CardFold, foldKey } from "./card-fold";

function host() {
  return {
    addController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
    renderRoot: { querySelector: () => null },
    hass: undefined,
  } as never;
}

describe("CardFold.right", () => {
  it("passes the header's own content through when the card does not fold", () => {
    const fold = new CardFold(host(), "t");
    fold.configure({}, "k");
    expect(fold.right(undefined, "Name")).toBeUndefined();
    expect(fold.right("12", "Name")?.values).toEqual(["12"]);
  });

  it("adds the chevron after the content when it folds (#179)", () => {
    vi.stubGlobal("location", { pathname: "/lovelace/test" });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => undefined });
    const fold = new CardFold(host(), "t");
    fold.configure({ collapsible: true }, "k");
    const alone = fold.right(undefined, "Name");
    expect(alone?.strings.join("")).toContain("m3-fold");
    const both = fold.right("12", "Name");
    expect(both?.strings.join("")).toContain("m3-fold-right");
  });
});

describe("foldKey", () => {
  it("prefers the entity, then title and name, then the first listed entity", () => {
    expect(foldKey({ entity: "sensor.a", title: "T" })).toBe("sensor.a:T");
    expect(foldKey({ title: "T" })).toBe("T");
    expect(foldKey({ entities: [{ entity: "sensor.b" }] })).toBe("sensor.b");
    expect(foldKey({ entities: ["sensor.c"] })).toBe("sensor.c");
    expect(foldKey({ clients_entity: "sensor.d" })).toBe("sensor.d");
    expect(foldKey({ clients_entity: [{ entity: "sensor.e" }] })).toBe("sensor.e");
    expect(foldKey({ rules: [{ entity: "sensor.f" }] })).toBe("sensor.f");
    expect(foldKey({})).toBe("");
  });
});
