import type { HomeAssistant, VehicleCondition } from "../types";
import { isTemplate, templateTruthy } from "./template-sub";
import { allMet, conditionEntities } from "./vehicle";

/**
 * Whether a nested card in a room card should be shown right now.
 *
 * Mirrors `chipVisible`: `hidden: true` (or a truthy rendered template) hides
 * the card unconditionally, and `visible` conditions use `allMet` with the
 * card's own `entity` as fallback.
 */
export function roomCardVisible(
  hass: HomeAssistant | undefined,
  card: Record<string, unknown> | undefined,
  now = Date.now(),
): boolean {
  if (!card) return false;
  const hidden = card.hidden;
  if (hidden === true) return false;
  if (typeof hidden === "string" && !isTemplate(hidden) && templateTruthy(hidden)) return false;
  const fallback = typeof card.entity === "string" ? card.entity : undefined;
  return allMet(
    hass,
    card.visible as VehicleCondition | VehicleCondition[] | undefined,
    fallback,
    now,
  );
}

/**
 * Every entity read by `visible` conditions on the room card's nested cards,
 * so `shouldUpdate` wakes up when any of them changes state.
 */
export function roomCardConditionEntities(
  cards: Record<string, unknown>[] | undefined,
): string[] {
  return (cards ?? []).flatMap((card) => {
    const visible = card.visible as VehicleCondition | VehicleCondition[] | undefined;
    if (!visible) return [];
    const fromCond = conditionEntities(visible);
    const list = Array.isArray(visible) ? visible : [visible];
    const fallback = typeof card.entity === "string" ? card.entity : undefined;
    const needsFallback = Boolean(fallback && list.some((c) => !c.entity));
    return needsFallback ? [...fromCond, fallback!] : fromCond;
  });
}
