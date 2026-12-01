import { customElement } from "lit/decorators.js";
import { CARD_VERSION } from "./const";
import { M3CoverCard } from "./m3-cover-card";
import type { HomeAssistant, M3CoverCardConfig } from "./types";

console.info(
  `%c M3-COVER-CARD-MINI %c v${CARD_VERSION} `,
  "color: #222; background: #9fd6bf; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #9fd6bf; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

@customElement("m3-cover-card-mini")
export class M3CoverCardMini extends M3CoverCard {
  protected override get mini(): boolean {
    return true;
  }

  public static override getStubConfig(hass: HomeAssistant): M3CoverCardConfig {
    return { ...super.getStubConfig(hass), type: "custom:m3-cover-card-mini" };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-cover-card-mini": M3CoverCardMini;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-cover-card-mini",
  name: "M3 Cover Card Mini",
  description: "Kompakte Rollladensteuerung mit horizontalen Tasten und Positionsregler neben der Vorschau.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards#m3-cover-card-mini",
});
