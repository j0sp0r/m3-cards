// An entity's states over time, as stretches: what the timeline draws and the
// tiles under it count.
//
// Only the History API knows this. Long-term statistics exist for numbers,
// and a door's "open for 14 minutes at 9:02" is not a number.

import type { HomeAssistant } from "../types";
import { DETAIL_RANGE_MS, type DetailRange } from "./entity-history";

export interface StateSegment {
  state: string;
  from: number;
  to: number;
}

export interface StateTimeline {
  segments: StateSegment[];
  source: "history" | "none";
  range: DetailRange;
}

interface HistoryPoint {
  s?: string;
  lu?: number;
}

const MISSING = new Set(["unavailable", "unknown", ""]);

export function isMissingState(state: string): boolean {
  return MISSING.has(state);
}

/** Local midnight before `now`. */
export function startOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Reads the timeline for `range`, ending now. */
export async function fetchStateTimeline(
  hass: HomeAssistant,
  entityId: string,
  range: DetailRange,
  now = Date.now(),
): Promise<StateTimeline> {
  const start = now - DETAIL_RANGE_MS[range];
  try {
    const response = await hass.callWS<Record<string, HistoryPoint[]>>({
      type: "history/history_during_period",
      start_time: new Date(start).toISOString(),
      end_time: new Date(now).toISOString(),
      entity_ids: [entityId],
      minimal_response: true,
      no_attributes: true,
    });
    const segments = historyToSegments(response[entityId] ?? [], start, now);
    if (segments.length) return { segments, source: "history", range };
  } catch {
    // Excluded from the recorder, or no recorder: the view says so.
  }
  return { segments: [], source: "none", range };
}

interface StreamConnection {
  subscribeMessage: <T>(callback: (msg: T) => void, msg: Record<string, unknown>) => Promise<() => void>;
}

/**
 * The timeline for `range`, kept up to date by Home Assistant itself.
 *
 * `history/stream` is what Home Assistant's own more-info dialog draws its
 * history from: it sends the recorded window first and then every new state
 * as it is recorded. A one-off read went stale the moment the entity changed
 * — switched on and off again, a switch's change counter never moved — and
 * reading again right after a change returned the old timeline, because the
 * recorder writes in batches. The stream has neither problem, and what it
 * shows is exactly what Home Assistant has.
 *
 * Without a websocket connection (a test, an old frontend) it falls back to a
 * single read. Returns the unsubscribe.
 */
export function subscribeStateTimeline(
  hass: HomeAssistant,
  entityId: string,
  range: DetailRange,
  onUpdate: (timeline: StateTimeline) => void,
  now = Date.now(),
): () => void {
  const start = now - DETAIL_RANGE_MS[range];
  const connection = (hass as unknown as { connection?: StreamConnection }).connection;
  if (!connection?.subscribeMessage) {
    void fetchStateTimeline(hass, entityId, range, now).then(onUpdate);
    return () => undefined;
  }
  const rows: HistoryPoint[] = [];
  let closed = false;
  let unsubscribe: (() => void) | undefined;
  const emit = () => {
    const segments = historyToSegments(rows, start, Date.now());
    onUpdate({ segments, source: segments.length ? "history" : "none", range });
  };
  connection
    .subscribeMessage<{ states?: Record<string, HistoryPoint[]> }>(
      (msg) => {
        const incoming = msg.states?.[entityId];
        if (!incoming) {
          // An empty first answer still means "nothing recorded", which the
          // view has to say rather than wait for.
          if (!rows.length) emit();
          return;
        }
        rows.push(...incoming);
        rows.sort((a, b) => (a.lu ?? 0) - (b.lu ?? 0));
        emit();
      },
      {
        type: "history/stream",
        start_time: new Date(start).toISOString(),
        entity_ids: [entityId],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      },
    )
    .then((unsub) => {
      if (closed) unsub();
      else unsubscribe = unsub;
    })
    .catch(() => {
      if (!closed) void fetchStateTimeline(hass, entityId, range, now).then(onUpdate);
    });
  return () => {
    closed = true;
    unsubscribe?.();
  };
}

/**
 * Several entities' stretches over the last `spanMs`, over one stream, for a
 * card that stays open: the window moves on with the clock, and rows that
 * have left it are dropped. `onUpdate` gets every entity asked for, with an
 * empty list where nothing is recorded.
 */
export function subscribeStateHistory(
  hass: HomeAssistant,
  entityIds: readonly string[],
  spanMs: number,
  onUpdate: (byEntity: Map<string, StateSegment[]>) => void,
  now = Date.now(),
): () => void {
  const start_time = new Date(now - spanMs).toISOString();
  const rows = new Map<string, HistoryPoint[]>(entityIds.map((id) => [id, []]));
  let closed = false;
  let unsubscribe: (() => void) | undefined;
  const take = (states: Record<string, HistoryPoint[]> | undefined) => {
    if (closed) return;
    const end = Date.now();
    const start = end - spanMs;
    const out = new Map<string, StateSegment[]>();
    for (const [id, list] of rows) {
      const incoming = states?.[id];
      if (incoming?.length) {
        list.push(...incoming);
        list.sort((a, b) => (a.lu ?? 0) - (b.lu ?? 0));
      }
      // The last row before the window says what state it opens in.
      let gone = 0;
      while (gone + 1 < list.length && (list[gone + 1].lu ?? 0) * 1000 <= start) gone++;
      if (gone) list.splice(0, gone);
      out.set(id, historyToSegments(list, start, end));
    }
    onUpdate(out);
  };
  const readOnce = () =>
    hass
      .callWS<Record<string, HistoryPoint[]>>({
        type: "history/history_during_period",
        start_time,
        end_time: new Date(now).toISOString(),
        entity_ids: [...entityIds],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      })
      .then(take)
      // No recorder: every row says that nothing is recorded.
      .catch(() => take(undefined));

  const connection = (hass as unknown as { connection?: StreamConnection }).connection;
  if (!connection?.subscribeMessage) {
    void readOnce();
  } else {
    connection
      .subscribeMessage<{ states?: Record<string, HistoryPoint[]> }>((msg) => take(msg.states), {
        type: "history/stream",
        start_time,
        entity_ids: [...entityIds],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      })
      .then((unsub) => {
        if (closed) unsub();
        else unsubscribe = unsub;
      })
      .catch(() => {
        if (!closed) void readOnce();
      });
  }
  return () => {
    closed = true;
    unsubscribe?.();
  };
}

/**
 * Rows of state changes as stretches, merged where a row repeats the state
 * before it (an attribute change with no state change still makes a row).
 * The first row may be stamped long before `start` — it is the state the
 * entity was already in — and is pulled to `start`. The last stretch runs to
 * `now`.
 */
export function historyToSegments(rows: readonly HistoryPoint[], start: number, now: number): StateSegment[] {
  const out: StateSegment[] = [];
  for (let i = 0; i < rows.length; i++) {
    const state = rows[i].s ?? "";
    const from = Math.max(start, (rows[i].lu ?? 0) * 1000);
    const to = i + 1 < rows.length ? Math.max(start, (rows[i + 1].lu ?? 0) * 1000) : now;
    if (to <= from) continue;
    const last = out[out.length - 1];
    if (last && last.state === state && last.to >= from) last.to = to;
    else out.push({ state, from, to });
  }
  return out;
}

/** The stretches inside [t0, t1], cut at the edges. */
export function clipSegments(segments: readonly StateSegment[], t0: number, t1: number): StateSegment[] {
  const out: StateSegment[] = [];
  for (const s of segments) {
    const from = Math.max(t0, s.from);
    const to = Math.min(t1, s.to);
    if (to > from) out.push({ state: s.state, from, to });
  }
  return out;
}

/**
 * What a bar draws between `t0` and `t1`: the stretches a state is known for,
 * and the gaps where nothing is — the entity unavailable, or a time before
 * the recorder's first entry. A gap shorter than `minMs` is too narrow to be
 * read as one; the state before it runs on, as a restart at night is not
 * something the entity did.
 */
export function splitGaps(
  segments: readonly StateSegment[],
  t0: number,
  t1: number,
  minMs: number,
): { states: StateSegment[]; gaps: { from: number; to: number }[] } {
  const states: StateSegment[] = [];
  const gaps: { from: number; to: number }[] = [];
  let at = t0;
  for (const s of clipSegments(segments, t0, t1)) {
    if (isMissingState(s.state)) continue;
    const prev = states[states.length - 1];
    let from = s.from;
    if (s.from - at >= minMs) gaps.push({ from: at, to: s.from });
    else if (s.from > at) {
      if (prev) prev.to = s.from;
      else from = at;
    }
    if (prev && prev.state === s.state && prev.to >= from) prev.to = s.to;
    else states.push({ state: s.state, from, to: s.to });
    at = Math.max(at, s.to);
  }
  const last = states[states.length - 1];
  if (t1 - at >= minMs || !last) gaps.push({ from: at, to: t1 });
  else last.to = t1;
  return { states, gaps };
}

/** The time between the gaps: where the bar has its full height. */
export function knownSpans(gaps: readonly { from: number; to: number }[], t0: number, t1: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let at = t0;
  for (const g of gaps) {
    if (g.from > at) out.push({ from: at, to: g.from });
    at = g.to;
  }
  if (t1 > at) out.push({ from: at, to: t1 });
  return out;
}

export interface StateShare {
  state: string;
  ms: number;
  /** How many times the entity went into this state inside the window. */
  count: number;
}

/**
 * Time spent in each state inside [t0, t1], longest first. Unavailable and
 * unknown are left out: "unavailable for 3 hours" is a fact about the device,
 * not one of the entity's states, and the timeline shows it as a gap already.
 */
export function stateShares(segments: readonly StateSegment[], t0: number, t1: number): StateShare[] {
  const by = new Map<string, StateShare>();
  for (const s of clipSegments(segments, t0, t1)) {
    if (isMissingState(s.state)) continue;
    const share = by.get(s.state) ?? { state: s.state, ms: 0, count: 0 };
    share.ms += s.to - s.from;
    share.count += 1;
    by.set(s.state, share);
  }
  return [...by.values()].sort((a, b) => b.ms - a.ms);
}

/**
 * Changes between two real states inside [t0, t1]. A dropout and back to the
 * same state is not a change; a dropout between two different states is one.
 */
export function countChanges(segments: readonly StateSegment[], t0: number, t1: number): number {
  let changes = 0;
  let previous: string | undefined;
  for (const s of segments) {
    if (isMissingState(s.state)) continue;
    if (previous !== undefined && s.state !== previous && s.from >= t0 && s.from <= t1) changes++;
    previous = s.state;
  }
  return changes;
}
