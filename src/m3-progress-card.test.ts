import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

interface ProgressInternals {
  _config: Record<string, unknown>;
  _classifyStatus(raw: string): string;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-progress-card")).M3ProgressCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function card(config: Record<string, unknown> = {}): ProgressInternals {
  const c = Object.create(prototype) as ProgressInternals;
  Object.defineProperty(c, "_config", { value: { type: "custom:m3-progress-card", entity: "sensor.washer", ...config }, writable: true });
  return c;
}

describe("progress status", () => {
  it("an unreadable status is not 'Ready'", () => {
    expect(card()._classifyStatus("unavailable")).toBe("unavailable");
    expect(card()._classifyStatus("unknown")).toBe("unavailable");
    expect(card()._classifyStatus("")).toBe("unavailable");
  });

  it("anything else unmatched still is", () => {
    expect(card()._classifyStatus("standby")).toBe("ready");
  });
});
