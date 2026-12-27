import type { HassEntity } from "../types";

// What a `fan` reports and how its speed maps to the slider. Feature flags as
// in Home Assistant's FanEntityFeature.

const SET_SPEED = 1;
const OSCILLATE = 2;
const DIRECTION = 4;
const PRESET_MODE = 8;

/** Up to this many speeds the slider snaps and shows a dot for each. */
export const FAN_COARSE_STEPS = 10;

export interface FanValues {
  on: boolean;
  /** Undefined when the device runs without naming a speed, as in an automatic mode. */
  percentage?: number;
  preset?: string;
  oscillating: boolean;
  reverse: boolean;
}

export interface FanReading extends FanValues {
  unavailable: boolean;
  canSpeed: boolean;
  canOscillate: boolean;
  canDirection: boolean;
  /** Number of speeds above off. */
  steps: number;
  presets: string[];
}

export function readFan(st: HassEntity | undefined): FanReading {
  const a = st?.attributes ?? {};
  const features = Number(a.supported_features ?? 0);
  const on = st?.state === "on";
  const pct = typeof a.percentage === "number" && a.percentage > 0 ? a.percentage : undefined;
  const step = Number(a.percentage_step);
  const presets = features & PRESET_MODE && Array.isArray(a.preset_modes) ? (a.preset_modes as unknown[]).map(String) : [];
  return {
    unavailable: !st || st.state === "unavailable" || st.state === "unknown",
    on,
    percentage: pct,
    preset: typeof a.preset_mode === "string" ? a.preset_mode : undefined,
    oscillating: a.oscillating === true,
    reverse: a.direction === "reverse",
    canSpeed: (features & SET_SPEED) !== 0,
    canOscillate: (features & OSCILLATE) !== 0,
    canDirection: (features & DIRECTION) !== 0,
    steps: step > 0 ? Math.max(1, Math.round(100 / step)) : 100,
    presets,
  };
}

/**
 * Which of `steps` speeds a percentage is, rounded up as Home Assistant does;
 * 0 is off. With few speeds a device's own 67 % for 66.7 % is still speed 2.
 */
export function fanLevel(percentage: number, steps: number): number {
  const slack = steps <= FAN_COARSE_STEPS ? 0.06 : 1e-9;
  return percentage <= 0 ? 0 : Math.min(steps, Math.max(1, Math.ceil((percentage * steps) / 100 - slack)));
}

/**
 * The percentage to send for a speed. Rounded down: Home Assistant's own
 * conversion back rounds up, so 67 % of a three-speed fan would be speed 3.
 */
export function levelPercentage(level: number, steps: number): number {
  return Math.floor((100 * level) / steps + 1e-9);
}

/** Snaps a position on the slider (0 to 1) to a speed's percentage. */
export function snapFan(position: number, steps: number): number {
  const p = Math.min(1, Math.max(0, position));
  return levelPercentage(Math.round(p * steps), steps);
}

/** One press of an arrow key: a speed, or 5 % where the speeds are finer than that. */
export function stepFan(percentage: number, direction: number, steps: number): number {
  const by = Math.max(1, Math.round(steps / 20));
  const level = fanLevel(percentage, steps) + direction * by;
  return levelPercentage(Math.min(steps, Math.max(0, level)), steps);
}

/**
 * What was just sent, shown until the device confirms it or the time is up.
 * A drag sends several speeds and their echoes arrive late and in turn: only
 * the last one counts, the others must not pull the handle back.
 */
export class FanDraft {
  private readonly _sent = new Map<keyof FanValues, { value: unknown; until: number }>();

  constructor(private readonly _ttlMs: number) {}

  set(patch: Partial<FanValues>, now: number): void {
    for (const [key, value] of Object.entries(patch)) this._sent.set(key as keyof FanValues, { value, until: now + this._ttlMs });
  }

  clear(): void {
    this._sent.clear();
  }

  apply(reading: FanReading, now: number): FanReading {
    if (!this._sent.size) return reading;
    const out: FanReading = { ...reading };
    for (const [key, { value, until }] of this._sent) {
      const same =
        key === "percentage" && typeof value === "number"
          ? fanLevel(reading.percentage ?? 0, reading.steps) === fanLevel(value, reading.steps)
          : reading[key] === value;
      if (same || now >= until || reading.unavailable) this._sent.delete(key);
      else (out as unknown as Record<string, unknown>)[key] = value;
    }
    return out;
  }
}

export type FanPresetKind =
  | "auto"
  | "sleep"
  | "turbo"
  | "boost"
  | "nature"
  | "baby"
  | "allergy"
  | "quiet"
  | "eco"
  | "normal"
  | "smart"
  | "manual"
  | "favorite";

const PRESETS: [FanPresetKind, RegExp, string][] = [
  ["auto", /^auto(matic)?( mode)?$/, "mdi:fan-auto"],
  ["sleep", /^(sleep|night)(ing)?( mode)?$/, "mdi:weather-night"],
  ["turbo", /^turbo( mode)?$/, "mdi:rocket-launch-outline"],
  ["boost", /^boost( mode)?$/, "mdi:rocket-launch-outline"],
  ["nature", /^(nature|natural)( wind| mode)?$/, "mdi:leaf"],
  ["baby", /^baby( mode)?$/, "mdi:baby-face-outline"],
  ["allergy", /^(allergy|allergen|pollen)( sleep| mode)?$/, "mdi:flower-pollen"],
  ["quiet", /^(quiet|silent|low noise)( mode)?$/, "mdi:volume-low"],
  ["eco", /^eco( mode)?$/, "mdi:sprout"],
  ["normal", /^(normal|standard)( mode)?$/, "mdi:fan"],
  ["smart", /^smart( mode)?$/, "mdi:brain"],
  ["manual", /^manual( mode)?$/, "mdi:hand-back-right-outline"],
  ["favorite", /^favou?rite( mode)?$/, "mdi:star-outline"],
];

const plain = (raw: string): string => raw.toLowerCase().replace(/[_-]+/g, " ").trim();

/** The presets most fans share, whatever the integration's spelling; undefined for the rest. */
export function fanPresetKind(raw: string): FanPresetKind | undefined {
  return PRESETS.find(([, re]) => re.test(plain(raw)))?.[0];
}

export function fanPresetIcon(raw: string): string {
  const kind = fanPresetKind(raw);
  return PRESETS.find(([k]) => k === kind)?.[2] ?? "mdi:tune-variant";
}

/** `night_mode` as "Night mode", for a preset nobody has a name for. */
export function prettyPreset(raw: string): string {
  return plain(raw).replace(/\s+/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export type AirLevel = "good" | "moderate" | "bad";

export function airLevel(pm25: number, good: number, moderate: number): AirLevel {
  return pm25 <= good ? "good" : pm25 <= moderate ? "moderate" : "bad";
}
