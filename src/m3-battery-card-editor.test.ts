import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { M3BatteryCardConfig } from "./types";

interface EditorInternals {
  _config: M3BatteryCardConfig;
  _valueChanged(ev: { detail: { value: Record<string, unknown> } }): void;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-battery-card-editor")).M3BatteryCardEditor.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function changed(config: Partial<M3BatteryCardConfig>, value: Record<string, unknown>): M3BatteryCardConfig {
  const editor = Object.create(prototype) as EditorInternals;
  Object.defineProperties(editor, {
    _config: { value: { type: "custom:m3-battery-card", ...config }, writable: true },
    _refreshDiscoveredCount: { value: () => undefined },
    dispatchEvent: { value: () => true },
  });
  editor._valueChanged({ detail: { value } });
  return editor._config;
}

describe("battery card editor, level limit", () => {
  it("stores an entered value, 0 included", () => {
    expect(changed({}, { max_visible: 3, max_level: 30 }).max_level).toBe(30);
    expect(changed({}, { max_visible: 3, max_level: 0 }).max_level).toBe(0);
  });

  it.each([{ max_level: undefined }, { max_level: "" }, {}])("removes the key when cleared (%j)", (cleared) => {
    expect(changed({ max_level: 30 }, { max_visible: 3, ...cleared })).not.toHaveProperty("max_level");
  });

  it("keeps the limit when another form changes", () => {
    expect(changed({ max_level: 30 }, { auto_discover: true }).max_level).toBe(30);
  });
});
