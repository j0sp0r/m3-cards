import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { M3WasteCardConfig } from "./types";

interface WasteInternals {
  _config: M3WasteCardConfig;
  _groupEvents(events: { summary?: string; start?: { date?: string } }[], start: Date): { name: string; icon: string; color: string; daysTo?: number }[];
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-waste-card")).M3WasteCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function card(config: Partial<M3WasteCardConfig>): WasteInternals {
  const c = Object.create(prototype) as WasteInternals;
  Object.defineProperty(c, "_config", { value: { type: "custom:m3-waste-card", calendar_entity: "calendar.waste", ...config }, writable: true });
  return c;
}

const start = new Date(2026, 11, 1);
const events = [
  { summary: "Hausmüll Sack", start: { date: "2026-12-03" } },
  { summary: "Papiermüll", start: { date: "2026-12-05" } },
  { summary: "Biomüll", start: { date: "2026-12-02" } },
  { summary: "Biomüll-Reinigung", start: { date: "2026-12-04" } },
  { summary: "Restmüll", start: { date: "2026-12-06" } },
];

describe("waste calendar events (#136, #142)", () => {
  it("renames, recolours and hides by exact summary", () => {
    const list = card({
      calendar_events: [
        { match: "hausmüll sack ", name: "Gelber Sack", icon: "mdi:sack", color: "#ffd600" },
        { match: "Papiermüll", name: "Altpapier" },
        { match: "Biomüll-Reinigung", hide: true },
      ],
    })._groupEvents(events, start);
    const names = list.map((s) => s.name).sort();
    expect(names).toEqual(["Altpapier", "Biomüll", "Gelber Sack", "Restmüll"]);
    const sack = list.find((s) => s.name === "Gelber Sack")!;
    expect(sack).toMatchObject({ icon: "mdi:sack", color: "#ffd600", daysTo: 2 });
  });

  it("shows only the listed events when asked, and merges two mapped to one name", () => {
    const list = card({
      calendar_only_listed: true,
      calendar_events: [
        { match: "Hausmüll Sack", name: "Restmüll" },
        { match: "Restmüll" },
      ],
    })._groupEvents(events, start);
    expect(list.map((s) => s.name)).toEqual(["Restmüll"]);
    expect(list[0].daysTo).toBe(2);
  });
});
