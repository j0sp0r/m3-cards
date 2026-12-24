import type { HomeAssistant } from "../types";
import type { TranslationKey } from "../localize";

/**
 * What the store for community content is called on this Home Assistant. HACS
 * became the built-in Marketplace in 2026.11: its update entities moved to the
 * platform `marketplace`, and HACS itself cannot be installed any more. Older
 * versions still have HACS. In a card's config the group stays `hacs`.
 */
export function communityStoreLabel(hass: Pick<HomeAssistant, "config"> | undefined): TranslationKey {
  const components = (hass?.config as { components?: readonly string[] } | undefined)?.components;
  return components?.includes("marketplace") ? "updates_group_marketplace" : "updates_group_hacs";
}
