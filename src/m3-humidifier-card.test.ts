import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TemplateResult } from "lit";
import type { DropdownMenuOptions } from "./shared/dropdown-menu";

const openDropdownMenu = vi.hoisted(() => vi.fn());
vi.mock("./shared/dropdown-menu", () => ({ openDropdownMenu }));

interface HumidifierInternals {
  _renderModes(unavailable: boolean): TemplateResult;
  _selectMode: ReturnType<typeof vi.fn>;
  _modeMenuOpen: boolean;
}

let prototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-humidifier-card")).M3HumidifierCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => openDropdownMenu.mockReset());

const mode = (name: string, active = false) => ({ mode: name.toLowerCase(), name, icon: "mdi:fan", color: "", isOff: false, active });

function card(): HumidifierInternals {
  const c = Object.create(prototype) as HumidifierInternals;
  const own = (key: string, value: unknown): void => {
    Object.defineProperty(c, key, { value, writable: true });
  };
  own("_config", { type: "custom:m3-humidifier-card", entity: "humidifier.h", mode_style: "dropdown" });
  own("_t", (key: string) => key);
  own("_modes", () => [mode("Off"), mode("Low", true), mode("Turbo")]);
  own("_selectMode", vi.fn());
  own("_modeMenuOpen", false);
  return c;
}

function open(c: HumidifierInternals): DropdownMenuOptions {
  const template = c._renderModes(false);
  const click = template.values.find((v) => typeof v === "function") as (e: Event) => void;
  click({ currentTarget: {} } as unknown as Event);
  return openDropdownMenu.mock.calls[0][0] as DropdownMenuOptions;
}

describe("humidifier mode dropdown (#240)", () => {
  it("opens the shared menu, not the browser's list", () => {
    const c = card();
    expect(c._renderModes(false).strings.join("")).not.toContain("<select");
    const menu = open(c);
    expect(menu.items.map((i) => [i.label, i.selected])).toEqual([["Off", false], ["Low", true], ["Turbo", false]]);
    expect(c._modeMenuOpen).toBe(true);
    menu.onClose?.();
    expect(c._modeMenuOpen).toBe(false);
  });

  it("switches to the picked mode and leaves the current one alone", () => {
    const c = card();
    const menu = open(c);
    menu.onSelect("low");
    expect(c._selectMode).not.toHaveBeenCalled();
    menu.onSelect("turbo");
    expect(c._selectMode).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mode: "turbo" }));
  });
});
