import type { HassEntity, HomeAssistant } from "../types";

// Switching devices off, and back on the way they were.

export interface OffCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
  ids: string[];
}

const MEDIA_PAUSE = 1;
const MEDIA_TURN_ON = 128;
const MEDIA_TURN_OFF = 256;
const MEDIA_STOP = 4096;

/** What switches one entity off; undefined when nothing does (a speaker that can neither turn off nor pause). */
export function offCall(st: HassEntity, mediaOff: "turn_off" | "pause" = "turn_off"): OffCall | undefined {
  const domain = st.entity_id.split(".")[0];
  const call = (service: string, data: Record<string, unknown> = {}): OffCall => ({ domain, service, data, ids: [st.entity_id] });
  if (domain === "climate") {
    const modes = st.attributes.hvac_modes as string[] | undefined;
    return !modes || modes.includes("off") ? call("set_hvac_mode", { hvac_mode: "off" }) : undefined;
  }
  if (domain === "media_player") {
    const has = (bit: number) => ((st.attributes.supported_features as number | undefined) ?? 0) & bit;
    const pause = has(MEDIA_PAUSE) ? "media_pause" : has(MEDIA_STOP) ? "media_stop" : undefined;
    const off = has(MEDIA_TURN_OFF) ? "turn_off" : undefined;
    const service = mediaOff === "pause" ? (pause ?? off) : (off ?? pause);
    return service ? call(service) : undefined;
  }
  return call("turn_off");
}

/** One call per service instead of one per device. */
export function groupCalls(calls: OffCall[]): OffCall[] {
  const out = new Map<string, OffCall>();
  for (const c of calls) {
    const key = `${c.domain}.${c.service} ${JSON.stringify(c.data)}`;
    const known = out.get(key);
    if (known) known.ids.push(...c.ids);
    else out.set(key, { ...c, ids: [...c.ids] });
  }
  return [...out.values()];
}

export function runCall(hass: HomeAssistant, c: OffCall): Promise<unknown> {
  return Promise.resolve(hass.callService(c.domain, c.service, { ...c.data, entity_id: c.ids.length === 1 ? c.ids[0] : c.ids }, undefined, false));
}

function lightData(a: Record<string, unknown>): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (typeof a.brightness === "number") data.brightness = a.brightness;
  const mode = a.color_mode as string | undefined;
  if (mode === "color_temp") {
    if (typeof a.color_temp_kelvin === "number") data.color_temp_kelvin = a.color_temp_kelvin;
  } else if (mode === "rgbw" && a.rgbw_color) data.rgbw_color = a.rgbw_color;
  else if (mode === "rgbww" && a.rgbww_color) data.rgbww_color = a.rgbww_color;
  else if (mode === "xy" && a.xy_color) data.xy_color = a.xy_color;
  else if ((mode === "hs" || mode === "rgb") && a.hs_color) data.hs_color = a.hs_color;
  return data;
}

/**
 * The calls that bring an entity back to the state it had, one after the
 * other. `off` is the call that switched it off: a paused player is resumed, a
 * switched-off one only turned on.
 */
export function restoreCalls(st: HassEntity, off: OffCall): OffCall[] {
  const domain = st.entity_id.split(".")[0];
  const a = st.attributes as Record<string, unknown>;
  const call = (service: string, data: Record<string, unknown> = {}): OffCall => ({ domain, service, data, ids: [st.entity_id] });
  switch (domain) {
    case "light":
      return [call("turn_on", lightData(a))];
    case "fan":
      return [call("turn_on", typeof a.percentage === "number" && a.percentage > 0 ? { percentage: a.percentage } : {})];
    case "climate": {
      const calls = [call("set_hvac_mode", { hvac_mode: st.state })];
      if (typeof a.target_temp_low === "number" && typeof a.target_temp_high === "number")
        calls.push(call("set_temperature", { target_temp_low: a.target_temp_low, target_temp_high: a.target_temp_high }));
      else if (typeof a.temperature === "number") calls.push(call("set_temperature", { temperature: a.temperature }));
      return calls;
    }
    case "media_player": {
      if (off.service !== "turn_off") return st.state === "playing" ? [call("media_play")] : [];
      if (!(((a.supported_features as number | undefined) ?? 0) & MEDIA_TURN_ON)) return [];
      const calls = [call("turn_on")];
      if (typeof a.volume_level === "number") calls.push(call("volume_set", { volume_level: a.volume_level }));
      return calls;
    }
    default:
      return [call("turn_on")];
  }
}
