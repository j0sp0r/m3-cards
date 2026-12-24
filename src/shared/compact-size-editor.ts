import type { TranslationKey } from "../localize";
import type { SchemaEntry } from "./editor-helpers";

// The editor's side of `size` (shared/compact-card.ts), for every card that
// has it: the size, what a tap does, and where the full card opens.

type Config = { size?: string; expand_on_tap?: boolean; expand_mode?: string };

export const COMPACT_SIZE_LABELS: Record<string, TranslationKey> = {
  size: "editor_waste_layout",
  expand_on_tap: "editor_waste_expand_on_tap",
  expand_mode: "editor_expand_mode",
};

/** `alwaysExpands`: the card's compact sizes open the full card without being told to. */
export function compactSizeSchema(cfg: Config, t: (key: TranslationKey) => string, alwaysExpands = false): SchemaEntry[] {
  const select = (name: string, options: [string, TranslationKey][]): SchemaEntry => ({
    name,
    selector: { select: { mode: "dropdown", options: options.map(([value, key]) => ({ value, label: t(key) })) } },
  });
  const compact = !!cfg.size && cfg.size !== "full";
  const expands = compact && (alwaysExpands || cfg.expand_on_tap === true);
  return [
    select("size", [
      ["full", "editor_size_full"],
      ["row", "editor_size_row"],
      ["tile", "editor_waste_layout_tile"],
      ["pill", "editor_waste_layout_pill"],
    ]),
    ...(compact && !alwaysExpands ? [{ name: "expand_on_tap", selector: { boolean: {} } }] : []),
    ...(expands
      ? [
          select("expand_mode", [
            ["inline", "editor_expand_mode_inline"],
            ["sheet", "editor_expand_mode_sheet"],
          ]),
        ]
      : []),
  ];
}

export function compactSizeData(cfg: Config): Record<string, unknown> {
  return { size: cfg.size ?? "full", expand_on_tap: cfg.expand_on_tap ?? false, expand_mode: cfg.expand_mode ?? "inline" };
}

/** The defaults stay out of the YAML. */
export function dropCompactSizeDefaults(next: Record<string, unknown>): void {
  if (next.size === "full") delete next.size;
  if (next.expand_on_tap === false) delete next.expand_on_tap;
  if (next.expand_mode === "inline") delete next.expand_mode;
}
