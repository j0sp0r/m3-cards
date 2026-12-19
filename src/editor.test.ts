import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { M3ClimateCardConfig } from "./types";

interface EditorInternals {
  _config: M3ClimateCardConfig;
  setConfig(config: M3ClimateCardConfig): void;
  _valueChanged(ev: CustomEvent): void;
  _behaviorSchema(): Array<{ name: string }>;
  _t(key: string): string;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./editor")).M3ClimateCardEditor.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function editor(config: Record<string, unknown>): EditorInternals {
  const ed = Object.create(prototype) as EditorInternals;
  Object.defineProperty(ed, "dispatchEvent", { value: vi.fn() });
  Object.defineProperty(ed, "_config", { value: undefined, writable: true });
  Object.defineProperty(ed, "_appearance", { value: undefined, writable: true });
  ed.setConfig({ type: "custom:m3-climate-card", entity: "climate.living", ...config } as M3ClimateCardConfig);
  return ed;
}

describe("climate card editor: animation", () => {
  it("offers the field the card reads", () => {
    const ed = editor({});
    const names = ed._behaviorSchema.call(Object.assign(Object.create(ed), { _t: (k: string) => k })).map((e) => e.name);
    expect(names).toContain("animation");
    expect(names).not.toContain("animations");
  });

  it("shows an old animations: false as off", () => {
    expect(editor({ animations: false })._config.animation).toBe("off");
  });

  it("a change reaches a config that already has animation set", () => {
    const ed = editor({ animation: "auto" });
    ed._valueChanged(new CustomEvent("value-changed", { detail: { value: { animation: "off" } } }));
    expect(ed._config.animation).toBe("off");
  });
});
