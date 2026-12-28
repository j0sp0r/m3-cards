import { css, html, nothing, unsafeCSS, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from "lit";
import { COMPACT_PILL_MIN_HEIGHT_PX, COMPACT_ROW_MIN_HEIGHT_PX, COMPACT_TILE_MIN_HEIGHT_PX } from "../const";
import type { HomeAssistant, LovelaceGridOptions } from "../types";
import { activateOnKey } from "./a11y";
import { shouldAnimate } from "./animation";
import { playExpandMorph, snapshotCard, type MorphSnapshot } from "./expand-morph";
import { ExpandSheet, opensInSheet } from "./expand-sheet";
import { glassCardClass } from "./glass-card";

// `size` (#179): a card's most important reading as a row, a half-width tile
// or a pill, opened into the full card by a tap. The waste, solar battery,
// plant and dynamic tariff cards have the same sizes under `layout`; here the
// option has a name of its own, because on the humidifier and printer cards
// `layout` already means something else.

export type CardSize = "full" | "row" | "tile" | "pill";

export interface CompactSizeConfig {
  /** The whole card (default), or its main reading as a row, a half-width tile or a pill (#179). */
  size?: CardSize;
  /** Where a tap opens the full card: in place (default) or in the bottom sheet. */
  expand_mode?: "inline" | "sheet";
}

type HostConfig = CompactSizeConfig & {
  expand_on_tap?: boolean;
  animation?: "auto" | "on" | "off";
  glass_background?: boolean;
};

type Host = ReactiveControllerHost & HTMLElement & { hass?: HomeAssistant; renderRoot: HTMLElement | DocumentFragment };

export function cardSize(cfg: CompactSizeConfig | undefined): CardSize {
  const s = cfg?.size;
  return s === "row" || s === "tile" || s === "pill" ? s : "full";
}

/** Whether a compact card has been opened, and the move between the two. */
export class CompactCard implements ReactiveController {
  private _opened = false;
  private _morph?: MorphSnapshot;
  private readonly _sheet: ExpandSheet;

  constructor(
    private readonly _host: Host,
    private readonly _config: () => HostConfig | undefined,
  ) {
    this._sheet = new ExpandSheet(_host, _config);
    _host.addController(this);
  }

  /** The compact size to draw now, or nothing while the full card is shown. */
  get size(): Exclude<CardSize, "full"> | undefined {
    const size = cardSize(this._config());
    return size === "full" || this._opened ? undefined : size;
  }

  /** The full card standing where a compact one was. */
  get opened(): boolean {
    return this._opened && cardSize(this._config()) !== "full";
  }

  open = (): void => {
    if (opensInSheet(this._config())) void this._sheet.open();
    else this._switch(true);
  };

  close = (): void => this._switch(false);

  private _switch(opened: boolean): void {
    if (opened === this._opened) return;
    this._morph = snapshotCard(this._host.renderRoot);
    this._opened = opened;
    this._host.requestUpdate();
  }

  hostUpdated(): void {
    const morph = this._morph;
    if (!morph) return;
    this._morph = undefined;
    void playExpandMorph(this._host.renderRoot, morph, shouldAnimate(this._config()?.animation));
  }

  gridOptions(full: LovelaceGridOptions): LovelaceGridOptions {
    switch (cardSize(this._config())) {
      case "row":
        return { columns: 12, rows: "auto" };
      case "tile":
        return { columns: 6, rows: "auto", min_columns: 3 };
      case "pill":
        return { columns: 4, rows: "auto", min_columns: 3 };
      default:
        return full;
    }
  }

  masonrySize(full: number): number {
    const size = this.size;
    return size === undefined ? full : size === "tile" ? 3 : 1;
  }
}

export interface CompactCardParams {
  size: Exclude<CardSize, "full">;
  icon: string;
  /** Stands where the icon does, instead of it: the fan's rotor. */
  figure?: TemplateResult;
  name: string;
  /** The line under the name on a row, under the figure on a tile. */
  sub: string;
  /** The tile's large figure; without a unit it is taken for a word, unless `figure` says otherwise. */
  big: { value: string; unit?: string; figure?: boolean };
  /** The pill's text. */
  short: string;
  /** A control in the place of a pill's icon, beside the button that opens the card. */
  lead?: TemplateResult;
  /** Right of a row and in a tile's corner. Handles its own taps. */
  trailing?: TemplateResult | typeof nothing;
  onTap: () => void;
  /** A tap opens the full card, rather than something else. */
  expands: boolean;
  hostClass?: string;
  cssVars: string;
  radius: string;
  /** The surface's own background, as a declaration; empty for the theme's. */
  surface?: string;
  glass?: boolean;
  animate: boolean;
}

/** A control keeps its tap; a reading, such as a percentage, leaves it to the card. */
function keepFromCard(e: Event): void {
  if ((e.target as Element).closest("button, a, input, [role=button], [role=switch]")) e.stopPropagation();
}

/**
 * The compact card. Colours come from three variables the card sets:
 * `--m3c-icon-bg`, `--m3c-icon-ink` and `--m3c-value` for the figure.
 *
 * The whole surface takes the tap; for the keyboard and a screen reader the
 * button is the part that says what the card is, so that a control in
 * `trailing` is not nested in another one.
 */
export function renderCompactCard(p: CompactCardParams): TemplateResult {
  const icon = p.figure ?? html`<div class="c-icon"><ha-icon icon=${p.icon}></ha-icon></div>`;
  const trailing =
    p.trailing && p.trailing !== nothing
      ? html`<div class="c-trailing" @click=${keepFromCard}>${p.trailing}</div>`
      : nothing;
  const main = (content: TemplateResult) => html`<div
    class="c-main m3-no-state"
    role="button"
    tabindex="0"
    aria-label=${[p.name, p.size === "row" ? "" : p.short, p.sub].filter(Boolean).join(", ")}
    aria-expanded=${p.expands ? "false" : nothing}
    @keydown=${activateOnKey(p.onTap)}
  >
    ${content}
  </div>`;
  const body =
    p.size === "row"
      ? html`${main(html`${icon}
            <div class="c-text">
              <div class="c-name">${p.name}</div>
              <div class="c-sub">${p.sub}</div>
            </div>`)}
          ${trailing}`
      : p.size === "tile"
        ? html`<div class="c-top">${icon}${trailing}</div>
            ${main(html`<div class="c-text">
              <div class="c-big ${p.big.unit || p.big.figure ? "" : "word"}">
                ${p.big.value}${p.big.unit ? html`<span class="c-unit">${p.big.unit}</span>` : nothing}
              </div>
              <div class="c-sub">${p.sub}</div>
            </div>`)}`
        : p.lead
          ? html`<div class="c-trailing" @click=${keepFromCard}>${p.lead}</div>
              ${main(html`<span class="c-short">${p.short}</span>`)}`
          : main(html`${icon}<span class="c-short">${p.short}</span>`);
  const radius = p.size === "pill" ? "999px" : p.radius;
  return html`
    <ha-card class="compact-host ${p.size} ${p.hostClass ?? ""}" style=${`${p.cssVars} border-radius: ${radius};`}>
      <div
        class="card-inner compact ${p.size} ${glassCardClass(p.glass)} ${p.animate ? "" : "no-animations"}"
        style=${`border-radius: ${radius};${p.surface ?? ""}`}
        @click=${p.onTap}
      >
        ${body}
      </div>
    </ha-card>
  `;
}

/** A round control for `trailing`, the size of the mini cards' on/off button. */
export function compactButton(p: { icon: string; label: string; on: boolean; disabled?: boolean; onTap: () => void }): TemplateResult {
  return html`<button
    class="c-btn ${p.on ? "on" : ""}"
    ?disabled=${p.disabled === true}
    aria-label=${p.label}
    aria-pressed=${p.on ? "true" : "false"}
    @click=${p.onTap}
  >
    <ha-icon icon=${p.icon}></ha-icon>
  </button>`;
}

export const compactCardStyles = css`
  .card-inner.compact {
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    box-sizing: border-box;
    /* A pill is as wide as its content, which a query container cannot be. */
    container-type: normal;
  }
  .compact .c-main {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    outline: none;
  }
  .compact .c-main:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 4px;
    border-radius: 12px;
  }
  .compact .c-icon {
    flex: 0 0 auto;
    width: 44px;
    height: 44px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--m3-icon-background, var(--m3c-icon-bg));
    color: var(--m3c-icon-ink);
    --mdc-icon-size: 22px;
  }
  .compact .c-trailing {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    cursor: default;
  }
  .c-btn {
    width: 40px;
    height: 40px;
    padding: 0;
    border: none;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--m3c-btn-bg);
    color: var(--m3c-btn-ink);
    cursor: pointer;
    --mdc-icon-size: 18px;
    transition:
      background-color 0.35s cubic-bezier(0.2, 0, 0, 1),
      border-radius 0.35s cubic-bezier(0.2, 0, 0, 1);
  }
  .c-btn.on {
    border-radius: 20px;
  }
  .c-btn:disabled {
    cursor: default;
  }
  .c-btn:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .no-animations .c-btn {
    transition: none;
  }
  .compact .c-text {
    min-width: 0;
  }
  .compact .c-name {
    font-size: calc(16px * var(--m3-font-scale, 1));
    line-height: 1.2;
    font-weight: 700;
    color: var(--m3c-text, var(--primary-text-color));
  }
  .compact .c-sub {
    font-size: calc(13px * var(--m3-font-scale, 1));
    line-height: 1.2;
    color: var(--m3c-secondary, var(--secondary-text-color));
  }
  .compact .c-name,
  .compact .c-sub,
  .compact .c-big.word {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-inner.compact.row {
    flex-direction: row;
    align-items: center;
    gap: 12px;
    min-height: ${unsafeCSS(COMPACT_ROW_MIN_HEIGHT_PX)}px;
  }
  .compact.row .c-main {
    flex: 1;
  }

  .card-inner.compact.tile {
    min-height: ${unsafeCSS(COMPACT_TILE_MIN_HEIGHT_PX)}px;
    justify-content: space-between;
  }
  .compact.tile .c-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
  }
  .compact .c-big {
    font-size: calc(36px * (1 + var(--m3-font-scale, 1)) / 2);
    font-weight: 700;
    line-height: 1.05;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: var(--m3c-value);
  }
  .compact .c-big.word {
    font-size: calc(22px * var(--m3-font-scale, 1));
    line-height: 1.3;
  }
  .compact .c-unit {
    font-size: calc(18px * var(--m3-font-scale, 1));
    font-weight: 600;
    margin-left: 4px;
  }

  .card-inner.compact.pill {
    min-height: ${unsafeCSS(COMPACT_PILL_MIN_HEIGHT_PX)}px;
    flex-direction: row;
    align-items: center;
    padding: 6px 18px 6px 6px;
  }
  .compact.pill .c-main {
    gap: 10px;
  }
  .compact.pill .c-icon {
    width: 36px;
    height: 36px;
    border-radius: 18px;
    --mdc-icon-size: 20px;
  }
  .compact.pill .c-trailing {
    margin-right: 10px;
  }
  .compact.pill .c-btn {
    width: 36px;
    height: 36px;
    border-radius: 18px;
  }
  .compact .c-short {
    font-size: calc(15px * var(--m3-font-scale, 1));
    font-weight: 600;
    white-space: nowrap;
    color: var(--m3c-value);
  }

  /* A compact card keeps its own padding inside a group card, which zeroes
     --m3-group-padding: its rounded corner would clip what is at the edge. */
  .card-inner.compact.row,
  .card-inner.compact.tile,
  .card-inner.opened {
    padding: 12px;
  }
  /* And its own height, when Home Assistant stretches it to a taller
     neighbour in the same grid row. */
  ha-card.compact-host.tile,
  ha-card.compact-host.pill {
    height: auto;
  }
  ha-card.compact-host.pill {
    width: fit-content;
    max-width: 100%;
  }
`;
