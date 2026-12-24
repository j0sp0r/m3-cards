import { customElement } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type { HomeAssistant, LovelaceCardEditor, M3CameraCardConfig, M3DoorbellCardConfig } from "./types";
import { M3CameraCard } from "./m3-camera-card";
import { doorbellToCameraConfig } from "./shared/doorbell-config";
import { CARD_VERSION } from "./const";
import { localizeConfigError } from "./localize";

console.info(
  `%c M3-DOORBELL-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #6ba7dc; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #6ba7dc; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

/**
 * A doorbell or intercom without video. It is the camera card with no camera:
 * the same ring that takes the card over, the same door slider and the same
 * timeline, found in the picker under a name people look for, with an editor
 * that asks only for what a doorbell has.
 */
@customElement("m3-doorbell-card")
export class M3DoorbellCard extends M3CameraCard {
  public setConfig(config: M3CameraCardConfig): void {
    const own = config as unknown as M3DoorbellCardConfig;
    if (!own.doorbell && !own.door && !own.door_action) {
      throw new Error(localizeConfigError("config_doorbell_required", this.hass));
    }
    super.setConfig(doorbellToCameraConfig(own));
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-doorbell-card-editor"));
    return document.createElement("m3-doorbell-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass?: HomeAssistant): M3CameraCardConfig {
    const states = hass?.states ?? {};
    const ids = Object.keys(states);
    // A ring event first, then a doorbell binary sensor; an intercom opener if there is one.
    const doorbell =
      ids.find((id) => id.startsWith("event.") && ((states[id]?.attributes?.event_types as string[] | undefined) ?? []).includes("ring")) ??
      ids.find((id) => id.startsWith("binary_sensor.") && states[id]?.attributes?.device_class === "doorbell") ??
      "event.front_door_ding";
    const stub: M3DoorbellCardConfig = { type: "custom:m3-doorbell-card", doorbell };
    return stub as unknown as M3CameraCardConfig;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-doorbell-card": M3DoorbellCard;
  }
}

const windowWithCards = window as unknown as { customCards: Array<Record<string, unknown>> };
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-doorbell-card",
  name: "M3 Doorbell Card",
  description: "Doorbells and intercoms without video: a ring that takes the card over, a slider that opens the door, and the day's rings.",
  preview: false,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
