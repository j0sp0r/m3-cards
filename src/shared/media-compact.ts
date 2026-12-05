import type { M3MediaCardConfig } from "../types";

export type MediaPlayingLayout = NonNullable<M3MediaCardConfig["playing_layout"]>;

export interface CompactMediaExtras {
  showDevice: boolean;
  showVolume: boolean;
}

export function isCompactPlayingLayout(layout?: string): boolean {
  return layout === "compact" || layout === "mini";
}

/**
 * Resolves optional player-name and volume elements for `compact` and `mini`
 * playing layouts. Both default off in compact modes so existing cards keep
 * their single-row height until opted in (`show_device_chip: true` /
 * `show_volume: true`). A `full` card folded via `collapsible` suppresses both
 * extras so its collapsed row stays minimal.
 */
export function resolveCompactExtras(
  config: Pick<M3MediaCardConfig, "show_device_chip" | "show_volume"> | undefined,
  folded: boolean,
): CompactMediaExtras {
  if (folded || !config) {
    return { showDevice: false, showVolume: false };
  }
  return {
    showDevice: config.show_device_chip === true,
    showVolume: config.show_volume === true,
  };
}

/**
 * Returns the player label for the compact eyebrow line, suppressing it when
 * the track title already fell back to the player's own name (e.g. a device in
 * state `on` with no `media_title`).
 */
export function compactDeviceLabel(
  name: string,
  title: string,
  showDevice: boolean,
): string | undefined {
  if (!showDevice || !name || name === title) return undefined;
  return name;
}

/**
 * Merges a `ha-form` content patch while preventing hydrated defaults from one
 * layout (`full` defaults on, `compact`/`mini` defaults off) from locking in
 * when the user switches `playing_layout` across that boundary.
 */
export function mergeMediaEditorPatch(
  prev: M3MediaCardConfig,
  incoming: Record<string, unknown>,
): M3MediaCardConfig {
  const next = { ...incoming };
  const prevLayout = prev.playing_layout ?? "full";
  const nextLayout = (next.playing_layout as string | undefined) ?? prevLayout;
  if (isCompactPlayingLayout(prevLayout) !== isCompactPlayingLayout(nextLayout)) {
    if (prev.show_volume === undefined) delete next.show_volume;
    if (prev.show_device_chip === undefined) delete next.show_device_chip;
  }
  return { ...prev, ...next };
}
