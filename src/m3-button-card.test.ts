import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HaActionConfig, HomeAssistant } from "./types";

interface ButtonInternals {
  _config: Record<string, unknown>;
  hass: HomeAssistant;
  _handleAction(action: HaActionConfig | undefined): void;
}

let prototype: object;
const confirm = vi.fn();

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout, confirm });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-button-card")).M3ButtonCard.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => confirm.mockReset());

function fixture(entity = "switch.pump") {
  // The card's real action handler, without a DOM in Vitest's Node run.
  const card = Object.create(prototype) as ButtonInternals;
  const callService = vi.fn(() => Promise.resolve());
  Object.defineProperty(card, "_config", { value: { type: "custom:m3-button-card", entity }, writable: true });
  Object.defineProperty(card, "hass", { value: { callService } as unknown as HomeAssistant, writable: true });
  return { card, callService };
}

describe("button card actions", () => {
  it("asks first when the action has a confirmation, and stops on no", () => {
    const { card, callService } = fixture();
    confirm.mockReturnValue(false);
    card._handleAction({ action: "toggle", confirmation: { text: "Really?" } });
    expect(confirm).toHaveBeenCalledWith("Really?");
    expect(callService).not.toHaveBeenCalled();
  });

  it("runs the action after a yes", () => {
    const { card, callService } = fixture();
    confirm.mockReturnValue(true);
    card._handleAction({ action: "toggle", confirmation: true });
    expect(callService).toHaveBeenCalledWith("homeassistant", "toggle", { entity_id: "switch.pump" });
  });

  it("does not ask without a confirmation", () => {
    const { card, callService } = fixture();
    card._handleAction({ action: "toggle" });
    expect(confirm).not.toHaveBeenCalled();
    expect(callService).toHaveBeenCalledTimes(1);
  });

  it("an explicit service target replaces the card's entity", () => {
    // An entity_id target overwrote the card's entity even before; an area,
    // device or label target was sent alongside it, so one more thing switched.
    const { card, callService } = fixture();
    card._handleAction({
      action: "perform-action",
      perform_action: "light.turn_off",
      target: { area_id: "kitchen" },
    });
    expect(callService).toHaveBeenCalledWith("light", "turn_off", { area_id: "kitchen" });
  });

  it("a service without a target still defaults to the card's entity", () => {
    const { card, callService } = fixture();
    card._handleAction({ action: "perform-action", perform_action: "switch.turn_on" });
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", { entity_id: "switch.pump" });
  });
});
