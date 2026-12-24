import { localize } from "../localize";
import type { SchemaEntry } from "./editor-helpers";

/** The look of a light's or a player's slider; one list, so both offer the same. */
export function sliderStyleField(name: string, language: string): SchemaEntry {
  return {
    name,
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "wavy", label: localize("editor_light_wave_style_wavy", language) },
          { value: "flat", label: localize("editor_light_wave_style_flat", language) },
          { value: "expressive", label: localize("editor_cover_slider_expressive", language) },
          { value: "expressive_wide", label: localize("editor_slider_expressive_wide", language) },
        ],
      },
    },
  };
}

/** The shape of a mode row (climate, humidifier). */
export function modeButtonsField(language: string): SchemaEntry {
  return {
    name: "mode_buttons",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "separate", label: localize("editor_mode_buttons_separate", language) },
          { value: "connected", label: localize("editor_mode_buttons_connected", language) },
          { value: "grow", label: localize("editor_mode_buttons_grow", language) },
        ],
      },
    },
  };
}
