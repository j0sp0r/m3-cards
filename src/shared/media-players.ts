// The media card's player switcher (#125): one card for several players.
// Holding the card, or tapping the "+N" beside the player's name, opens a
// list of them; picking one shows that player in the card. Where the players
// can be grouped (the GROUPING feature: Sonos, Music Assistant, Squeezebox,
// LinkPlay and others; not Google Cast), each row also has a toggle that
// groups it with the player shown, or takes it out again.
//
// This module is the logic without the DOM: which players are rows, which one
// the card shows, and which service calls a toggle or the group volume makes.

import { FEATURE_GROUPING, type ServiceCall } from "./media-output";

interface StateLike {
  state: string;
  attributes: Record<string, unknown>;
}

type States = Record<string, StateLike | undefined>;

/** A row of the list: a player, and the listed players grouped under it. */
export interface PlayerRow {
  id: string;
  members: string[];
}

/** Playing, paused or buffering: what the card follows without being told. */
const ACTIVE = new Set(["playing", "paused", "buffering"]);

/** The card's own entity first, then `players`, each once. */
export function playerList(entity: string, players: unknown): string[] {
  const extra = Array.isArray(players)
    ? players
        .map((p) => (typeof p === "string" ? p : (p as { entity?: unknown } | null)?.entity))
        .filter((p): p is string => typeof p === "string" && p.startsWith("media_player."))
    : [];
  return [...new Set([entity, ...extra])];
}

/** A player's group as Home Assistant reports it: the leader first, itself included. */
export function groupOf(id: string, states: States): string[] {
  const members = states[id]?.attributes.group_members;
  return Array.isArray(members) ? members.filter((m): m is string => typeof m === "string") : [];
}

/**
 * The rows: every listed player, except one grouped under another listed
 * player, which shows under that one instead of as a row of its own.
 */
export function playerRows(list: string[], states: States): PlayerRow[] {
  const under = new Map<string, string>();
  for (const id of list) {
    const group = groupOf(id, states);
    if (group.length > 1 && group[0] === id) {
      for (const m of group.slice(1)) if (m !== id && list.includes(m)) under.set(m, id);
    }
  }
  return list.filter((id) => !under.has(id)).map((id) => ({ id, members: list.filter((m) => under.get(m) === id) }));
}

/**
 * The player the card shows: the one picked by hand while it is still a row,
 * else the first that plays, else the first paused, else the one shown while
 * it is idle, else the card's own.
 *
 * `shown` keeps a paused player that went idle: Google Cast drops from paused
 * to idle after a few seconds with the queue still there, and the card jumped
 * back to its own player as if the music had gone (#158). Only off, standby
 * or gone hands it back.
 */
export function activePlayer(
  rows: PlayerRow[],
  states: States,
  picked: string | undefined,
  shown?: string,
): string {
  if (picked && rows.some((r) => r.id === picked)) return picked;
  const idleShown = shown && states[shown]?.state === "idle" && rows.some((r) => r.id === shown) ? shown : undefined;
  return (
    rows.find((r) => states[r.id]?.state === "playing")?.id ??
    rows.find((r) => ACTIVE.has(states[r.id]?.state ?? ""))?.id ??
    idleShown ??
    rows[0]?.id ??
    ""
  );
}

/**
 * Another listed player plays while the card shows `shown` and the player is
 * not grouped with it (#158): the "+N" says so, rather than only counting.
 */
export function otherPlaying(rows: PlayerRow[], states: States, shown: string): boolean {
  const own = rows.find((r) => r.id === shown)?.members ?? [];
  return rows.some((r) => r.id !== shown && !own.includes(r.id) && states[r.id]?.state === "playing");
}

/**
 * The volume steps for the player shown (#158): the card's own
 * `volume_down_action` / `volume_up_action` belong to its own entity — an IR
 * soundbar behind the TV — and a `players` entry carries its own, so a Sonos
 * listed beside it keeps its slider.
 */
export function volumeActionsFor<A>(
  cfg: { entity: string; volume_down_action?: A; volume_up_action?: A; players?: unknown[] },
  id: string,
): { down?: A; up?: A } {
  if (id === cfg.entity) return { down: cfg.volume_down_action, up: cfg.volume_up_action };
  const entry = cfg.players?.find(
    (p): p is { entity: string; volume_down_action?: A; volume_up_action?: A } =>
      typeof p === "object" && p !== null && (p as { entity?: unknown }).entity === id,
  );
  return entry ? { down: entry.volume_down_action, up: entry.volume_up_action } : {};
}

/** Playing, paused or buffering. */
export function isActive(id: string, states: States): boolean {
  return ACTIVE.has(states[id]?.state ?? "");
}

/**
 * Whether a hand pick should be let go: it played and then went quiet while
 * another listed player plays, so the card follows the music again. A player
 * picked while it was off stays, to be switched on or started.
 */
export function releasePick(
  picked: string | undefined,
  pickedPlayed: boolean,
  rows: PlayerRow[],
  states: States,
): boolean {
  if (!picked || !pickedPlayed) return false;
  if (isActive(picked, states)) return false;
  return rows.some((r) => r.id !== picked && states[r.id]?.state === "playing");
}

export function canGroup(id: string, states: States): boolean {
  const st = states[id];
  if (!st || st.state === "unavailable") return false;
  return ((st.attributes.supported_features as number | undefined) ?? 0) & FEATURE_GROUPING ? true : false;
}

/** Whether `id` plays along with `leader` right now. */
export function isGroupedWith(leader: string, id: string, states: States): boolean {
  return id !== leader && groupOf(leader, states).includes(id);
}

/** The toggle on a row: group `id` with the player shown, or take it out again. */
export function groupToggleCall(active: string, id: string, states: States): ServiceCall | undefined {
  if (id === active) return undefined;
  if (isGroupedWith(active, id, states)) {
    return { domain: "media_player", service: "unjoin", data: { entity_id: id } };
  }
  return { domain: "media_player", service: "join", data: { entity_id: active, group_members: [id] } };
}

/** Everyone in the group of the player shown, itself first; just itself when it plays alone. */
export function groupMembers(active: string, states: States): string[] {
  const group = groupOf(active, states);
  return group.length > 1 ? [active, ...group.filter((m) => m !== active)] : [active];
}

/** The group's volume: the mean of the members that report one. */
export function groupVolume(members: string[], states: States): number | undefined {
  const levels = members
    .map((m) => states[m]?.attributes.volume_level)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (levels.length === 0) return undefined;
  return levels.reduce((a, b) => a + b, 0) / levels.length;
}

/**
 * Setting the group's volume keeps the rooms' balance: each member is scaled
 * by the same factor, so a quiet kitchen stays quieter than the living room.
 * From silence (a mean of zero) every member goes to the new level.
 */
export function groupVolumeCalls(members: string[], states: States, level: number): ServiceCall[] {
  const target = Math.min(1, Math.max(0, level));
  const mean = groupVolume(members, states);
  return members
    .filter((m) => typeof states[m]?.attributes.volume_level === "number")
    .map((m) => {
      const own = states[m]!.attributes.volume_level as number;
      const next = mean && mean > 0 ? own * (target / mean) : target;
      return {
        domain: "media_player",
        service: "volume_set",
        data: { entity_id: m, volume_level: Math.round(Math.min(1, Math.max(0, next)) * 100) / 100 },
      };
    });
}
