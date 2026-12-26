import { customElement } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import { CARD_VERSION } from "./const";
import { M3NasCard } from "./m3-nas-card";
import type { M3NasCardConfig, LovelaceCardEditor, HostSource } from "./types";
import type { TranslationKey } from "./localize";

// The Home Assistant host and a NAS are the same kind of subject — volumes,
// CPU, memory, temperature, network, uptime — so this card is the NAS card
// pointed at the System Monitor integration instead of Glances. Sharing the
// implementation keeps the two tiles visually identical, which is the whole
// point of having them side by side.
console.info(
  `%c M3-SYSTEM-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #6ba7dc; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #6ba7dc; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

@customElement("m3-system-card")
export class M3SystemCard extends M3NasCard {
  protected get _defaultName(): TranslationKey {
    return "system_default_name";
  }

  protected get _source(): HostSource {
    return this._config?.source ?? "systemmonitor";
  }

  public setConfig(config: M3NasCardConfig): void {
    super.setConfig({ source: "systemmonitor", ...config });
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-nas-card-editor"));
    return document.createElement("m3-nas-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): Partial<M3NasCardConfig> {
    return { source: "systemmonitor" };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-system-card": M3SystemCard;
  }
}

const windowWithCards = window as unknown as Window & {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-system-card",
  name: "M3 System Card",
  description:
    "Storage, CPU, RAM and temperature of the Home Assistant host through the System Monitor integration.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
