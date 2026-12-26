import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { HomeAssistant } from "../types";
import { shouldAnimate } from "./animation";
import { localize } from "../localize";
import "./popup-sheet";
import type { M3PopupSheet } from "./popup-sheet";

// `expand_mode: sheet` (#179): a compact card opens its full layout in the
// suite's bottom sheet instead of growing in place, so the cards around it
// stay where they are.
//
// The sheet holds a second instance of the same card, set to the full layout,
// and follows the host's `hass` while open — on the host's renders, which its
// shouldUpdate lets through for the same entities the full card reads.
// Closing removes both.

type Host = ReactiveControllerHost &
  HTMLElement & { hass?: HomeAssistant; renderRoot: HTMLElement | DocumentFragment };

interface ExpandableConfig {
  type?: string;
  layout?: unknown;
  collapsible?: boolean;
  size?: string;
  expand_on_tap?: boolean;
  expand_mode?: "inline" | "sheet";
  animation?: "auto" | "on" | "off";
  glass_background?: boolean;
}

type CardElement = HTMLElement & { setConfig(c: unknown): void; hass?: HomeAssistant };

/** Whether a tap on the compact layout should open the sheet. */
export function opensInSheet(cfg: ExpandableConfig | undefined): boolean {
  return cfg?.expand_mode === "sheet";
}

/**
 * The config of the card in the sheet: the full layout, and a tap there does
 * what a full card's tap does. Where the compact size is `size`, `layout`
 * means something else and stays as it is.
 */
export function fullCardConfig<T extends ExpandableConfig>(cfg: T): T {
  const full = cfg.size !== undefined ? { size: "full" } : { layout: "full" };
  // Opened to be read: a fold in the sheet would show the header alone.
  const unfolded = cfg.collapsible ? { collapsible: false } : {};
  return { ...cfg, ...full, ...unfolded, expand_on_tap: false, expand_mode: "inline" };
}

export class ExpandSheet implements ReactiveController {
  private _sheet?: M3PopupSheet;
  private _card?: CardElement;

  constructor(
    private readonly _host: Host,
    private readonly _config: () => ExpandableConfig | undefined,
  ) {
    _host.addController(this);
  }

  get isOpen(): boolean {
    return !!this._sheet;
  }

  open = async (): Promise<void> => {
    const cfg = this._config();
    if (!cfg || this._sheet) return;
    const tag = this._host.localName;
    const card = document.createElement(tag) as CardElement;
    card.setConfig(fullCardConfig(cfg));
    card.hass = this._host.hass;
    // The sheet lays its cards on a 12-column grid; this one takes the row.
    card.style.gridColumn = "1 / -1";
    const sheet = document.createElement("m3-popup-sheet") as M3PopupSheet;
    sheet.cards = [card];
    sheet.closeLabel = localize("detail_close", this._host.hass?.locale?.language ?? this._host.hass?.language ?? "en");
    sheet.animated = shouldAnimate(cfg.animation);
    sheet.glass = cfg.glass_background !== false;
    sheet.onClosed = () => {
      sheet.remove();
      if (this._sheet === sheet) {
        this._sheet = undefined;
        this._card = undefined;
      }
    };
    this._sheet = sheet;
    this._card = card;
    // Before everything Lit renders: Lit owns the range from its marker to the
    // end of the root and clears it when the card switches templates (see
    // detail-sheet.ts). Inside the card, so a view's theme reaches the sheet.
    const root = this._host.renderRoot;
    root.insertBefore(sheet, root.firstChild);
    await sheet.updateComplete;
    sheet.open(this._host);
  };

  hostUpdated(): void {
    if (this._card && this._card.hass !== this._host.hass) this._card.hass = this._host.hass;
  }

  hostDisconnected(): void {
    const sheet = this._sheet;
    if (sheet) void sheet.dismiss();
  }
}
