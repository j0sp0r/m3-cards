import type { M3LeakCardConfig } from "../types";

/**
 * What the leak card's fold goes by. `list` and `grouped` fold with the chevron
 * only; `collapse_ok`, the classic look's own button, means "folds, folded at
 * first" there, unless the common options say otherwise.
 */
export function leakFoldConfig(config: M3LeakCardConfig): M3LeakCardConfig {
  if ((config.layout ?? "classic") === "classic") return config;
  return {
    ...config,
    collapsible: config.collapsible ?? config.collapse_ok,
    default_collapsed: config.default_collapsed ?? config.collapse_ok,
  };
}
