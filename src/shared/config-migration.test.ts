import { describe, expect, it } from "vitest";
import { filterAliases } from "./config-migration";

describe("filterAliases", () => {
  it("maps the plural label keys onto a discovery card's singular ones", () => {
    expect(filterAliases({ include_labels: ["a"], exclude_labels: ["b"] }, "include_label")).toEqual({
      include_label: ["a"],
      exclude_label: ["b"],
    });
  });

  it("maps the singular label keys onto a list card's plural ones", () => {
    expect(filterAliases({ include_label: ["a"] }, "include_labels")).toEqual({ include_labels: ["a"] });
  });

  it("accepts plural areas and floors, and excluded_entities", () => {
    expect(
      filterAliases({ include_areas: ["k"], exclude_floors: ["f"], excluded_entities: ["x"] }, "include_label"),
    ).toEqual({ include_area: ["k"], exclude_floor: ["f"], exclude_entities: ["x"] });
  });

  it("gives the room card excluded_entities", () => {
    expect(filterAliases({ exclude_entities: ["x"] }, "include_labels", "excluded_entities")).toEqual({
      excluded_entities: ["x"],
    });
  });

  it("keeps the card's own spelling when both are given", () => {
    expect(filterAliases({ include_label: ["own"], include_labels: ["alias"] }, "include_label")).toEqual({
      include_label: ["own"],
    });
  });

  it("returns the same object when there is nothing to map", () => {
    const config = { entity: "sensor.x" };
    expect(filterAliases(config, "include_label")).toBe(config);
  });
});

const EDITORS = import.meta.glob("../m3-*-editor.ts", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

describe("editor parity", () => {
  // The badge has no animation of its own; the group card's cards each keep theirs.
  const WITHOUT = ["m3-badge-editor.ts", "m3-group-card-editor.ts"];

  it("every editor offers the animation option", () => {
    const missing = Object.entries(EDITORS)
      .filter(([file]) => !WITHOUT.some((w) => file.endsWith(w)))
      .filter(([, text]) => !/name: "animation"|_select\("animation"|renderAnimationPanel|renderSimpleAppearance/.test(text))
      .map(([file]) => file);
    expect(missing).toEqual([]);
  });
});
