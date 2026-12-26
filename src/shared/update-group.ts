import type { HassEntity, HomeAssistant, UpdateGroup } from "../types";

// Which registry platform an update entity comes from is a far more reliable
// signal than its entity_id: a mirrored second instance exposes entities named
// exactly like the local ones (home_assistant_core_update_2), so matching on
// "home_assistant_core" alone would render two indistinguishable core boxes.
const PLATFORM_GROUPS: Record<string, UpdateGroup> = {
  hacs: "hacs",
  // HACS since Home Assistant 2026.11; the group keeps its name in the config.
  marketplace: "hacs",
  remote_homeassistant: "remote",
};

const CORE_PATTERNS: [RegExp, UpdateGroup][] = [
  [/home_?assistant_core/, "core"],
  [/operating_system/, "os"],
  [/supervisor/, "supervisor"],
];

/** The group an update belongs to, for the card's list and the editor's notification alike. */
export function updateGroup(
  hass: HomeAssistant | undefined,
  entityId: string,
  st: HassEntity,
  patterns?: Record<string, UpdateGroup>,
  registryPlatform?: string,
): UpdateGroup {
  for (const [needle, group] of Object.entries(patterns ?? {})) {
    if (entityId.includes(needle)) return group;
  }
  // The page's own registry copy knows it from the first render on; until the
  // full one arrived, a mirrored instance's updates showed for a moment.
  const platform = registryPlatform ?? (hass?.entities?.[entityId] as { platform?: string } | undefined)?.platform;
  const mapped = platform ? PLATFORM_GROUPS[platform] : undefined;
  if (mapped) return mapped;
  if (platform === "hassio" || !platform) {
    for (const [re, group] of CORE_PATTERNS) if (re.test(entityId)) return group;
    if (platform === "hassio") return "addon";
  }
  // Everything else that isn't the supervisor or the Marketplace is device firmware —
  // including integrations that never set device_class (e.g. tapo_control).
  if (platform) return "firmware";
  return st.attributes.device_class === "firmware" ? "firmware" : "other";
}
