import { describe, expect, it } from "vitest";
import { cardSize } from "./compact-card";
import { compactSizeSchema, dropCompactSizeDefaults } from "./compact-size-editor";

describe("size (#179)", () => {
  it("is the full card unless one of the sizes is named", () => {
    expect(cardSize(undefined)).toBe("full");
    expect(cardSize({})).toBe("full");
    expect(cardSize({ size: "huge" as never })).toBe("full");
    expect(cardSize({ size: "pill" })).toBe("pill");
  });

  const names = (cfg: Parameters<typeof compactSizeSchema>[0], always = false) =>
    compactSizeSchema(cfg, (k) => k, always).map((s) => s.name);

  it("asks only what applies", () => {
    expect(names({})).toEqual(["size"]);
    expect(names({ size: "row" })).toEqual(["size", "expand_on_tap"]);
    expect(names({ size: "row", expand_on_tap: true })).toEqual(["size", "expand_on_tap", "expand_mode"]);
    expect(names({ size: "row" }, true)).toEqual(["size", "expand_mode"]);
    expect(names({ size: "full" }, true)).toEqual(["size"]);
  });

  it("keeps defaults out of the YAML", () => {
    const next = { size: "full", expand_on_tap: false, expand_mode: "inline", entity: "x" };
    dropCompactSizeDefaults(next);
    expect(next).toEqual({ entity: "x" });
  });
});
