import { localize, type TranslationKey } from "../localize";

// Labels for the state-colour keys in const.ts. The one map for both
// state-colors panels: this chip editor (CHIP_STATE_COLOR_KEYS) and
// m3-button-card's own (EDITABLE_STATE_COLOR_KEYS, a subset of it).
const stateKeyLabelMap: Record<string, TranslationKey> = {
  on: "editor_state_on",
  open: "editor_state_open",
  unlocked: "editor_state_unlocked",
  locked: "editor_state_locked",
  home: "editor_state_home",
  playing: "editor_state_playing",
  active: "editor_state_active",
  detected: "editor_state_detected",
  wet: "editor_state_wet",
};

export function stateKeyLabel(key: string, language: string): string {
  const translationKey = stateKeyLabelMap[key];
  return translationKey ? localize(translationKey, language) : key.charAt(0).toUpperCase() + key.slice(1);
}
