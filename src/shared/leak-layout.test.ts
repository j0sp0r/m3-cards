import { describe, expect, it } from "vitest";
import type { M3LeakCardConfig } from "../types";
import { leakFoldConfig } from "./leak-layout";
import { unfoldedConfig } from "./expand-sheet";

const cfg = (c: Partial<M3LeakCardConfig>): M3LeakCardConfig => ({ type: "custom:m3-leak-card", ...c });

describe("leak card layouts: what folds", () => {
  it("leaves the classic look as configured", () => {
    const classic = cfg({ collapse_ok: true });
    expect(leakFoldConfig(classic)).toBe(classic);
  });

  it("collapse_ok folds the newer layouts, closed at first", () => {
    for (const layout of ["list", "grouped"] as const) {
      expect(leakFoldConfig(cfg({ layout, collapse_ok: true }))).toMatchObject({ collapsible: true, default_collapsed: true });
      expect(leakFoldConfig(cfg({ layout })).collapsible).toBeUndefined();
    }
  });

  it("the common options win over collapse_ok", () => {
    const c = leakFoldConfig(cfg({ layout: "list", collapse_ok: true, collapsible: false, default_collapsed: false }));
    expect(c).toMatchObject({ collapsible: false, default_collapsed: false });
  });

  it("the card in the sheet stands open", () => {
    expect(leakFoldConfig(unfoldedConfig(cfg({ layout: "list", collapse_ok: true, expand_mode: "sheet" }))).collapsible).toBe(false);
  });
});
