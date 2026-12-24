import type { HassEntity, HomeAssistant } from "../types";
import { HUMIDIFIER_MAX_DEFAULT, HUMIDIFIER_MIN_DEFAULT, HUMIDIFIER_STEP_DEFAULT } from "../const";
import type { TranslationKey } from "../localize";

// What a (de)humidifier reports, for the full card and the mini one. The
// device need not be a `humidifier` entity: a switch with a number and a
// sensor beside it works too, through the `*_entity` options.

/** What the device is doing right now, normalised across the shapes HA uses. */
export type HumidifierAction = "drying" | "humidifying" | "idle" | "off";

export const HUMIDIFIER_ACTION_KEYS: Record<HumidifierAction, TranslationKey> = {
  drying: "humidifier_action_drying",
  humidifying: "humidifier_action_humidifying",
  idle: "humidifier_action_idle",
  off: "humidifier_action_off",
};

export interface HumidifierSource {
  entity: string;
  device_kind?: "humidifier" | "dehumidifier";
  current_entity?: string;
  target_entity?: string;
  action_entity?: string;
  humidity_step?: number;
  min_humidity?: number;
  max_humidity?: number;
}

export interface HumidifierReading {
  main?: HassEntity;
  unavailable: boolean;
  on: boolean;
  /**
   * Decides the wording and the default icon, and it is worth overriding:
   * plenty of integrations set no device_class at all, and a `switch`-based
   * device has none by definition.
   */
  kind: "humidifier" | "dehumidifier";
  current?: number;
  target?: number;
  range: { min: number; max: number };
  /** The option, else the step the device (or the number standing in for it) names. */
  step: number;
  action: HumidifierAction;
}

function num(st: HassEntity | undefined, attribute?: string): number | undefined {
  if (!st) return undefined;
  const raw = attribute ? st.attributes?.[attribute] : st.state;
  const n = typeof raw === "number" ? raw : parseFloat(String(raw));
  return Number.isFinite(n) ? n : undefined;
}

export function readHumidifier(hass: HomeAssistant | undefined, cfg: HumidifierSource | undefined): HumidifierReading {
  const state = (id?: string): HassEntity | undefined => (id ? hass?.states[id] : undefined);
  const main = state(cfg?.entity);
  const unavailable = !main || main.state === "unavailable" || main.state === "unknown";
  const on = !unavailable && main.state !== "off";
  const current = cfg?.current_entity ? num(state(cfg.current_entity)) : num(main, "current_humidity");
  const target = cfg?.target_entity ? num(state(cfg.target_entity)) : num(main, "humidity");

  const src = cfg?.target_entity ? state(cfg.target_entity) : main;
  const min = cfg?.min_humidity ?? num(src, "min_humidity") ?? num(src, "min") ?? HUMIDIFIER_MIN_DEFAULT;
  const max = cfg?.max_humidity ?? num(src, "max_humidity") ?? num(src, "max") ?? HUMIDIFIER_MAX_DEFAULT;
  const step = cfg?.humidity_step ?? num(src, "target_humidity_step") ?? num(src, "step") ?? HUMIDIFIER_STEP_DEFAULT;

  return {
    main,
    unavailable,
    on,
    kind: cfg?.device_kind ?? (main?.attributes?.device_class === "dehumidifier" ? "dehumidifier" : "humidifier"),
    current,
    target,
    range: max > min ? { min, max } : { min: HUMIDIFIER_MIN_DEFAULT, max: HUMIDIFIER_MAX_DEFAULT },
    step: step > 0 ? step : HUMIDIFIER_STEP_DEFAULT,
    action: readAction(on, current, target, cfg?.action_entity ? state(cfg.action_entity)?.state : main?.attributes?.action),
  };
}

/**
 * What the device reports doing. `action` is the documented attribute, but it
 * is optional and many integrations omit it — then the state plus the
 * direction of travel is the best available answer, which is still better
 * than showing nothing.
 */
function readAction(on: boolean, current: number | undefined, target: number | undefined, reported: unknown): HumidifierAction {
  const known = String(reported ?? "").toLowerCase();
  if (known === "drying" || known === "humidifying" || known === "idle" || known === "off") return known;
  if (!on) return "off";
  if (current === undefined || target === undefined || Math.abs(current - target) < 1) return "idle";
  return current > target ? "drying" : "humidifying";
}

/** Sends a target to whatever holds it: the humidifier, or the number standing in for it. */
export function setHumidityTarget(hass: HomeAssistant | undefined, cfg: HumidifierSource, value: number): void {
  const id = cfg.target_entity ?? cfg.entity;
  const domain = id.split(".")[0];
  if (cfg.target_entity && (domain === "number" || domain === "input_number")) {
    hass?.callService(domain, "set_value", { value, entity_id: id });
    return;
  }
  hass?.callService("humidifier", "set_humidity", { humidity: value, entity_id: id });
}
