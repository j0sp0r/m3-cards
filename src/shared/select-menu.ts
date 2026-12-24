import type { HassEntity, HomeAssistant } from "../types";
import { openDropdownMenu, type DropdownMenuItem } from "./dropdown-menu";
import { isSelectDomain, selectOptionDomain } from "./entity-actions";

// `select_menu` on the button card and on chips: a tap on a select or an
// input_select opens its options as a menu, so choosing one takes a single
// row's height instead of a button per option.

/** The entity, if `select_menu` can work on it: a reachable select with options. */
export function selectMenuEntity(
  hass: Pick<HomeAssistant, "states"> | undefined,
  entityId: string | undefined,
  enabled: boolean | undefined,
): HassEntity | undefined {
  if (enabled !== true || !entityId || !isSelectDomain(entityId.split(".")[0])) return undefined;
  const st = hass?.states[entityId];
  if (!st || st.state === "unavailable") return undefined;
  return Array.isArray(st.attributes.options) && st.attributes.options.length > 0 ? st : undefined;
}

/** The menu's entries, named as Home Assistant names the entity's state. */
export function selectMenuItems(hass: Pick<HomeAssistant, "formatEntityState">, st: HassEntity): DropdownMenuItem[] {
  return (st.attributes.options as unknown[]).map(String).map((option) => ({
    value: option,
    label: hass.formatEntityState?.(st, option) || option,
    selected: option === st.state,
  }));
}

export function openSelectMenu(params: {
  anchor: HTMLElement;
  hass: HomeAssistant;
  entity: HassEntity;
  label: string;
  onClose?: () => void;
}): void {
  const { anchor, hass, entity, label, onClose } = params;
  const id = entity.entity_id;
  openDropdownMenu({
    anchor,
    label,
    items: selectMenuItems(hass, entity),
    onSelect: (option) => {
      if (option === entity.state) return;
      // Home Assistant says so itself when it refuses.
      void Promise.resolve(
        hass.callService(selectOptionDomain(id.split(".")[0]), "select_option", { option }, { entity_id: id }),
      ).catch(() => undefined);
    },
    onClose,
  });
}
