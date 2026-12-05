// The media card's output picker: move what is playing to another set of
// speakers, or add speakers to it.
//
// Home Assistant has no single "audio output" for a player. Two things come
// close, and which one a card uses depends on what the player can do:
//
// - `transfer`: Music Assistant's `music_assistant.transfer_queue` moves the
//   queue, and with it the playback, from this player to the one picked. The
//   card itself stays on its own entity, which then stops.
// - `join`: `media_player.join` groups the picked speaker with this player so
//   both play the same; picking a grouped one again takes it out
//   (`media_player.unjoin`). Sonos, Music Assistant, Squeezebox, Cast groups
//   and others support it, flagged by the GROUPING feature.
//
// `auto` takes transfer where Music Assistant is installed and the player
// cannot group, and join wherever the player can.

/** media_player GROUPING feature (MediaPlayerEntityFeature.GROUPING). */
export const FEATURE_GROUPING = 524288;

export type MediaOutputMode = "auto" | "transfer" | "join";

export interface MediaOutputPlayer {
  entity: string;
  name?: string;
  icon?: string;
}

export interface OutputItem {
  value: string;
  label: string;
  icon: string;
  selected: boolean;
}

export interface ServiceCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

interface StateLike {
  state: string;
  attributes: Record<string, unknown>;
}

/** `output_players` entries as objects; strings become `{ entity }`, blanks drop. */
export function normaliseOutputPlayers(list: unknown): MediaOutputPlayer[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((e) => (typeof e === "string" ? { entity: e } : (e as MediaOutputPlayer)))
    .filter((e): e is MediaOutputPlayer => !!e && typeof e.entity === "string" && e.entity.startsWith("media_player."));
}

/** Which of the two the card actually does, given what is installed and what the player supports. */
export function resolveOutputMode(
  mode: MediaOutputMode | undefined,
  features: number,
  hasTransferService: boolean,
): "transfer" | "join" | undefined {
  const canJoin = (features & FEATURE_GROUPING) !== 0;
  const wanted = mode ?? "auto";
  if (wanted === "transfer") return hasTransferService ? "transfer" : undefined;
  if (wanted === "join") return canJoin ? "join" : undefined;
  if (canJoin) return "join";
  return hasTransferService ? "transfer" : undefined;
}

/** The menu's rows: the player itself first (where it plays now), then the others. */
export function outputItems(
  current: string,
  players: MediaOutputPlayer[],
  states: Record<string, StateLike | undefined>,
  mode: "transfer" | "join",
): OutputItem[] {
  const members = new Set(
    Array.isArray(states[current]?.attributes.group_members) ? (states[current]!.attributes.group_members as string[]) : [],
  );
  const seen = new Set<string>();
  const ids = [current, ...players.map((p) => p.entity)].filter((id) => !seen.has(id) && seen.add(id));
  const byId = new Map(players.map((p) => [p.entity, p]));
  return ids
    .filter((id) => id === current || states[id])
    .map((id) => {
      const own = byId.get(id);
      const st = states[id];
      const label = own?.name ?? (st?.attributes.friendly_name as string | undefined) ?? id;
      const grouped = mode === "join" && id !== current && members.has(id);
      return {
        value: id,
        label,
        icon: own?.icon ?? (grouped ? "mdi:speaker-multiple" : "mdi:speaker"),
        selected: id === current || grouped,
      };
    });
}

/** What picking `target` does; undefined when it changes nothing (the player itself). */
export function outputCall(
  current: string,
  target: string,
  mode: "transfer" | "join",
  states: Record<string, StateLike | undefined>,
): ServiceCall | undefined {
  if (target === current) return undefined;
  if (mode === "transfer") {
    return { domain: "music_assistant", service: "transfer_queue", data: { entity_id: target, source_player: current } };
  }
  const members = states[current]?.attributes.group_members;
  if (Array.isArray(members) && members.includes(target)) {
    return { domain: "media_player", service: "unjoin", data: { entity_id: target } };
  }
  return { domain: "media_player", service: "join", data: { entity_id: current, group_members: [target] } };
}
