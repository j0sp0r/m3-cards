// What an entity looks like where nothing is configured: its icon and its
// colour, by device class, then by domain. Shared by the detail card and the
// history card, so a door is the same amber in both.

import type { HassEntity } from "../types";
import {
  DEFAULT_DETAIL_ICON,
  DETAIL_BINARY_CLASS_COLORS,
  DETAIL_BINARY_CLASS_ICONS,
  DETAIL_DEFAULT_ACCENT,
  DETAIL_DEVICE_CLASS_COLORS,
  DETAIL_DEVICE_CLASS_ICONS,
  DETAIL_DOMAIN_COLORS,
  DETAIL_DOMAIN_ICONS,
} from "../const";
import { temperatureColor } from "./temperature-color";

/** A binary sensor's own class has an icon per state — the door shows open. */
function binaryIcon(st: HassEntity, deviceClass: string): string | undefined {
  if (!st.entity_id.startsWith("binary_sensor.")) return undefined;
  const pair = DETAIL_BINARY_CLASS_ICONS[deviceClass];
  return pair ? pair[st.state === "on" ? 0 : 1] : undefined;
}

export function entityIcon(st: HassEntity): string {
  const deviceClass = String(st.attributes.device_class ?? "");
  return (
    (st.attributes.icon as string | undefined) ||
    binaryIcon(st, deviceClass) ||
    DETAIL_DEVICE_CLASS_ICONS[deviceClass] ||
    DETAIL_DOMAIN_ICONS[st.entity_id.split(".")[0]] ||
    DEFAULT_DETAIL_ICON
  );
}

/** A temperature takes its colour from its value, anything else from its class or domain. */
export function entityAccent(st: HassEntity): string {
  const domain = st.entity_id.split(".")[0];
  const deviceClass = String(st.attributes.device_class ?? "");
  if (deviceClass === "temperature") {
    const byValue = temperatureColor(Number(st.state), st.attributes.unit_of_measurement as string | undefined);
    if (byValue) return byValue;
  }
  const byClass = domain === "binary_sensor" ? DETAIL_BINARY_CLASS_COLORS : DETAIL_DEVICE_CLASS_COLORS;
  return byClass[deviceClass] ?? DETAIL_DOMAIN_COLORS[domain] ?? DETAIL_DEFAULT_ACCENT;
}
