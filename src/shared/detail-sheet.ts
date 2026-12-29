import { html } from "lit";
import { customElement, property } from "lit/decorators.js";
import type { DetailModeConfig, HomeAssistant } from "../types";
import type { M3DetailCard } from "../m3-detail-card";
import { isReducedMotion, shouldAnimate } from "./animation";
import { M3SheetBase } from "./sheet-base";
import { registerDetailSheet } from "./entity-detail";
import { detailKind } from "./detail-kind";
import "../m3-detail-card";

// The detail sheet: m3-detail-card in a bottom sheet, opened in place of Home
// Assistant's more-info dialog for a card set to `detail_mode: sheet`.
//
// WHERE IT LIVES
//
// In the opening card's shadow root, not on document.body. A <dialog> opened
// with showModal() goes to the top layer wherever it sits in the tree, so it
// overlays the dashboard either way — but a view's theme is set on the view
// element, and only a node inside the card inherits it. It is inserted
// *before* everything Lit renders there: Lit owns the range from its own
// marker to the end of the root and clears it whenever a card switches
// templates, which would take a sheet appended at the end with it.
//
// HOW IT STAYS LIVE
//
// The card it opened from hands it each new `hass`. Cards filter their
// renders through shouldUpdate, so the forwarding cannot happen in the render
// path; templated-card.ts does it in requestUpdate, which every property write
// goes through whether or not a render follows.

const sheets = new WeakMap<HTMLElement, M3DetailSheet>();

/**
 * Whether the sheet has a layout for the entity. Release notes, press-only
 * entities and the like do not (see detail-kind.ts) and stay with more-info.
 */
function canShow(hass: HomeAssistant | undefined, entityId: string): boolean {
  return detailKind(hass?.states[entityId]) !== undefined;
}

function openDetailSheet(host: HTMLElement, entityId: string): boolean {
  const hass = (host as { hass?: HomeAssistant }).hass;
  const root = host.shadowRoot;
  if (!root || !canShow(hass, entityId)) return false;
  let sheet = sheets.get(host);
  if (!sheet) {
    sheet = document.createElement("m3-detail-sheet") as M3DetailSheet;
    sheets.set(host, sheet);
  }
  if (!sheet.isConnected) root.insertBefore(sheet, root.firstChild);
  sheet.hass = hass;
  // Frosted like the card it opened from: a card set to a solid background
  // opens a solid sheet.
  sheet.glass = (host as { _config?: { glass_background?: boolean } })._config?.glass_background !== false;
  sheet.animated = shouldAnimate((host as { _config?: { animation?: "auto" | "on" | "off" } })._config?.animation);
  sheet.show(entityId, host);
  return true;
}

/** On every `hass` write, through templated-card.ts. Cheap when no sheet exists. */
function forwardHass(host: HTMLElement, hass: unknown): void {
  const sheet = sheets.get(host);
  if (sheet?.isConnected) sheet.hass = hass as HomeAssistant | undefined;
}

/** When the card leaves the page, through templated-card.ts. */
function closeSheet(host: HTMLElement): void {
  sheets.get(host)?.dismiss(true);
}

registerDetailSheet({ open: openDetailSheet, forward: forwardHass, close: closeSheet });

@customElement("m3-detail-sheet")
export class M3DetailSheet extends M3SheetBase {
  @property({ attribute: false }) public hass?: HomeAssistant;

  /** The detail_options the card was last configured with. */
  private _optionsKey = "{}";

  public show(entityId: string, opener: HTMLElement): void {
    this.present(opener, () => {
      // Configured imperatively, as Lovelace does it. The card may have moved
      // on to a sibling since it was last open, so it is asked which entity it
      // shows rather than trusted to still show the last one asked for.
      const card = this.renderRoot.querySelector<M3DetailCard>("m3-detail-card");
      // The opening card's detail_options ride along (#151); a change to them
      // configures the card afresh, as a new entity does.
      // A card may add to them: the media card hands its sheet buttons over (#158).
      const options =
        (opener as { detailSheetOptions?: DetailModeConfig["detail_options"] }).detailSheetOptions ??
        (opener as { _config?: DetailModeConfig })._config?.detail_options;
      const optionsKey = JSON.stringify(options ?? {});
      if (card && (card.entity !== entityId || optionsKey !== this._optionsKey)) {
        this._optionsKey = optionsKey;
        card.setConfig({ ...(options ?? {}), type: "custom:m3-detail-card", entity: entityId });
      }
      // The same entity again: configured, but its graph was read when it was
      // last open.
      else card?.refresh();
      if (this._body) this._body.scrollTop = 0;
    });
  }

  /** A sibling opened from the bottom of the list starts at its own top. */
  private _toTop = (): void => {
    this._body?.scrollTo({ top: 0, behavior: isReducedMotion() ? "auto" : "smooth" });
  };

  protected renderContent() {
    return html`<m3-detail-card
      in-sheet
      .hass=${this.hass}
      .closeHandler=${this._close}
      @m3-detail-switched=${this._toTop}
    ></m3-detail-card>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-detail-sheet": M3DetailSheet;
  }
}
