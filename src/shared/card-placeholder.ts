import { html, type TemplateResult } from "lit";
import { localize, type TranslationKey } from "../localize";

// A card that has not been told what to show. It used to throw, and Home
// Assistant drew its red error box beside the editor — for a lock card in a
// house without locks that was the first thing one saw of it. Now the card
// says what to pick.

export type AskFor = "entity" | "sensor" | "room";

const ICONS: Record<string, string> = {
  "m3-alarm-card": "mdi:shield-home",
  "m3-calendar-card": "mdi:calendar",
  "m3-camera-card": "mdi:cctv",
  "m3-checkin-card": "mdi:account-check",
  "m3-climate-card": "mdi:thermostat",
  "m3-climate-card-mini": "mdi:thermostat",
  "m3-counter-card": "mdi:counter",
  "m3-cover-card": "mdi:window-shutter",
  "m3-cover-card-mini": "mdi:window-shutter",
  "m3-departures-card": "mdi:bus-clock",
  "m3-detail-card": "mdi:card-text-outline",
  "m3-doorbell-card": "mdi:doorbell-video",
  "m3-dynamic-tariff-card": "mdi:cash-clock",
  "m3-energy-card": "mdi:lightning-bolt",
  "m3-fan-card": "mdi:fan",
  "m3-inbox-card": "mdi:inbox-full-outline",
  "m3-schedule-card": "mdi:calendar-clock",
  "m3-irrigation-card": "mdi:sprinkler-variant",
  "m3-mower-card": "mdi:robot-mower",
  "m3-air-quality-card": "mdi:weather-windy",
  "m3-weather-alert-card": "mdi:cloud-alert-outline",
  "m3-scene-card": "mdi:palette-outline",
  "m3-humidifier-card": "mdi:air-humidifier",
  "m3-humidifier-card-mini": "mdi:air-humidifier",
  "m3-light-card": "mdi:lightbulb",
  "m3-lock-card": "mdi:lock",
  "m3-media-card": "mdi:speaker",
  "m3-power-summary-card": "mdi:transmission-tower",
  "m3-printer-card": "mdi:printer-3d",
  "m3-progress-card": "mdi:progress-clock",
  "m3-remote-card": "mdi:remote-tv",
  "m3-room-card": "mdi:sofa",
  "m3-solar-battery-card": "mdi:home-battery",
  "m3-tariff-card": "mdi:cash-clock",
  "m3-time-card": "mdi:clock-outline",
  "m3-timer-card": "mdi:timer-outline",
  "m3-vacuum-card": "mdi:robot-vacuum",
  "m3-vacuum-maintenance-card": "mdi:robot-vacuum",
  "m3-weather-card": "mdi:weather-partly-cloudy",
};

/** The card's frame with its icon, its name and one line. */
export function renderPlaceholder(host: HTMLElement, line: string): TemplateResult {
  const cards = (globalThis as { customCards?: { type?: string; name?: string; description?: string }[] }).customCards;
  const entry = cards?.find((c) => c.type === host.localName);
  const name = entry?.name ?? "";
  // In the "Add card" dialog there is no editor yet: what the card does says more.
  const text = (host.hasAttribute("m3-picker") && entry?.description) || line;
  return html`<ha-card style="border-radius: 28px; border: none; box-shadow: none; background: none;">
    <div
      class="card-inner glass"
      style="box-sizing: border-box; border-radius: 28px; padding: 12px; display: flex; flex-direction: row; align-items: center; gap: 12px;"
    >
      <div
        m3-icon
        style="flex: 0 0 44px; height: 44px; border-radius: 16px; display: flex; align-items: center; justify-content: center; --mdc-icon-size: 22px; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); color: var(--secondary-text-color);"
      >
        <ha-icon icon=${ICONS[host.localName] ?? "mdi:cards-outline"}></ha-icon>
      </div>
      <div style="flex: 1; min-width: 0; color: var(--primary-text-color);">
        <div style="font-size: calc(15px * var(--m3-font-scale, 1)); font-weight: 700; line-height: 1.2;">${name}</div>
        <div style="margin-top: 2px; font-size: max(11px, calc(12px * var(--m3-font-scale, 1))); line-height: 1.35; color: var(--secondary-text-color);">${text}</div>
      </div>
    </div>
  </ha-card>`;
}

export function askLine(what: AskFor, language: string | undefined): string {
  return localize(`card_choose_${what}` as TranslationKey, language);
}
