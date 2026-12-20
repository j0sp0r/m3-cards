import { CARD_VERSION } from "../const";
import type { AnimationMode } from "./animation";

// The 3 oldest cards (climate, climate-mini, button) predate the
// `animation: "auto"|"on"|"off"` convention every other card uses and still
// accept the old `animations: boolean` field. This maps a legacy config to
// the new field without discarding it, so existing YAML/dashboards keep
// working unchanged after the rename.
export function migrateAnimationsField<
  T extends { animations?: boolean; animation?: AnimationMode },
>(config: T): T {
  if (config.animation !== undefined || config.animations === undefined) {
    return config;
  }
  const { animations, ...rest } = config;
  return { ...rest, animation: animations ? "auto" : "off" } as T;
}

// Stamps the config with the card version that last touched it. Only takes
// effect for configs a visual editor re-saves (fired via config-changed);
// hand-written YAML that's never resaved is left as the user wrote it.
export function stampVersion<T extends { card_version?: string }>(config: T): T {
  if (config.card_version === CARD_VERSION) return config;
  return { ...config, card_version: CARD_VERSION };
}

// Filter options grew two spellings: the list cards built on entity-filter.ts
// say `include_labels`, the discovery cards `include_label`; the room card
// alone says `excluded_entities`. Rather than rename anything, every card
// accepts the other spelling too. A key the card already has wins.
const SHARED_ALIASES: Record<string, string> = {
  include_areas: "include_area",
  exclude_areas: "exclude_area",
  include_floors: "include_floor",
  exclude_floors: "exclude_floor",
};

export function filterAliases<T extends object>(
  config: T,
  labels: "include_label" | "include_labels",
  entities: "exclude_entities" | "excluded_entities" = "exclude_entities",
): T {
  const aliases: Record<string, string> = { ...SHARED_ALIASES };
  if (labels === "include_label") {
    aliases.include_labels = "include_label";
    aliases.exclude_labels = "exclude_label";
  } else {
    aliases.include_label = "include_labels";
    aliases.exclude_label = "exclude_labels";
  }
  aliases[entities === "exclude_entities" ? "excluded_entities" : "exclude_entities"] = entities;
  const src = config as Record<string, unknown>;
  if (!Object.keys(aliases).some((k) => k in src)) return config;
  const out: Record<string, unknown> = { ...src };
  for (const [alias, key] of Object.entries(aliases)) {
    if (!(alias in out)) continue;
    if (out[key] === undefined) out[key] = out[alias];
    delete out[alias];
  }
  return out as T;
}
