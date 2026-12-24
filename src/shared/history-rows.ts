// The history card's rows, as pure functions of the recorded stretches:
// numbers turned into bands, moments into marks, and what a bar draws.

import type { HassEntity, StatusRule } from "../types";
import { clipSegments, isMissingState, type StateSegment } from "./state-timeline";
import { findStateRule, numericState } from "./state-rules";

/** `state`: words, as recorded. `band`: a number under rules. `moment`: every state is a time. `number`: one without rules. */
export type HistoryKind = "state" | "band" | "moment" | "number";

/** Domains whose state is when it last happened. */
const MOMENT_DOMAINS = new Set(["button", "event", "input_button", "scene"]);

export function historyKind(st: HassEntity, rules: StatusRule[] | undefined): HistoryKind {
  if (MOMENT_DOMAINS.has(st.entity_id.split(".")[0]) || st.attributes.device_class === "timestamp") return "moment";
  const number = st.attributes.unit_of_measurement !== undefined || st.attributes.state_class !== undefined;
  if (!number) return "state";
  return rules?.length ? "band" : "number";
}

/** The band a reading is in: the index of the first rule that matches, "-" for none. */
export function bandOf(state: string, rules: StatusRule[] | undefined): string {
  if (isMissingState(state)) return state;
  const rule = findStateRule(rules, state, numericState(state));
  return rule ? String(rules!.indexOf(rule)) : "-";
}

export function bandRule(band: string, rules: StatusRule[] | undefined): StatusRule | undefined {
  return band === "-" ? undefined : rules?.[Number(band)];
}

/** What a band is called: the rule's label, else its condition. */
export function bandLabel(band: string, rules: StatusRule[] | undefined, unit: string): string {
  const rule = bandRule(band, rules);
  if (!rule) return "–";
  if (rule.label) return rule.label;
  const u = unit ? ` ${unit}` : "";
  if (rule.below !== undefined) return `< ${rule.below}${u}`;
  if (rule.above !== undefined) return `> ${rule.above}${u}`;
  if (rule.value !== undefined) return `${rule.value}${u}`;
  return "–";
}

/** Each stretch under the band its reading is in, neighbours in one band joined. */
export function bandSegments(segments: readonly StateSegment[], rules: StatusRule[] | undefined): StateSegment[] {
  const out: StateSegment[] = [];
  for (const s of segments) {
    const state = bandOf(s.state, rules);
    const last = out[out.length - 1];
    if (last && last.state === state && last.to >= s.from) last.to = s.to;
    else out.push({ ...s, state });
  }
  return out;
}

/**
 * The stretches carried to `now` with the state the entity has at this
 * moment: the recorder writes a few seconds late, and the text beside the bar
 * already says "open".
 */
export function withLiveState(segments: readonly StateSegment[], st: HassEntity | undefined, now: number): StateSegment[] {
  const last = segments[segments.length - 1];
  if (!last) return [];
  const out = segments.slice(0, -1);
  const changed = Date.parse(st?.last_changed ?? "");
  if (st && st.state !== last.state && changed >= last.from && changed <= now) {
    if (changed > last.from) out.push({ ...last, to: changed });
    out.push({ state: st.state, from: changed, to: now });
  } else {
    out.push({ ...last, to: Math.max(last.to, now) });
  }
  return out;
}

/** The stretch at `t`, or undefined outside what is recorded. */
export function segmentAt(segments: readonly StateSegment[], t: number): StateSegment | undefined {
  return segments.find((s) => s.from <= t && t < s.to);
}

/** Times something happened inside [t0, t1], as marks `width` long. The state it opens in happened before. */
export function momentMarks(segments: readonly StateSegment[], t0: number, t1: number, width: number): StateSegment[] {
  return segments
    .filter((s, i) => !isMissingState(s.state) && s.from > t0 && s.from < t1 && (i > 0 || s.from > t0 + 1000))
    .map((s) => ({ state: s.state, from: Math.min(s.from, t1 - width), to: Math.min(s.from + width, t1) }));
}

/**
 * What to draw between `t0` and `t1`. Up to `slots` stretches are drawn as
 * they are. A sensor that switches more often than that is drawn in `slots`
 * equal pieces: each shows the state it held longest, except that a loud
 * state wins over a quiet one however short it was, so a door opened for ten
 * seconds is still there.
 */
export function drawnSegments(
  segments: readonly StateSegment[],
  t0: number,
  t1: number,
  slots: number,
  quiet: (state: string) => boolean,
): StateSegment[] {
  const clipped = clipSegments(segments, t0, t1);
  if (clipped.length <= slots) return clipped;
  const width = (t1 - t0) / slots;
  const out: StateSegment[] = [];
  let first = 0;
  for (let i = 0; i < slots; i++) {
    const from = t0 + i * width;
    const to = from + width;
    while (first < clipped.length && clipped[first].to <= from) first++;
    const held = new Map<string, number>();
    for (let j = first; j < clipped.length && clipped[j].from < to; j++) {
      const s = clipped[j];
      held.set(s.state, (held.get(s.state) ?? 0) + Math.min(to, s.to) - Math.max(from, s.from));
    }
    if (!held.size) continue;
    const rank = (state: string) => (isMissingState(state) ? 0 : quiet(state) ? 1 : 2);
    const [state] = [...held].sort((a, b) => rank(b[0]) - rank(a[0]) || b[1] - a[1])[0];
    const last = out[out.length - 1];
    if (last && last.state === state && Math.abs(last.to - from) < 1) last.to = to;
    else out.push({ state, from, to });
  }
  return out;
}
