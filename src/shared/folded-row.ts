import { css, html, nothing, unsafeCSS, type TemplateResult } from "lit";
import { ICON_WELL_VAR, iconWellsOff } from "./icon-well";
import { foregroundColor, inkOn, tintInk, tintOn } from "./color-config";
import { formatNumber } from "./formatting";
import { HEAD_OUT } from "./leaving";
import { spring } from "./motion";
import { isReducedMotion } from "./animation";
import { TINT } from "./tokens";

// A folded card is one row, the same for every card: icon, name, a line under
// it, one reading or one chip, the chevron. The colour sits on the icon and
// the figures stay neutral, so a coloured chip always means "look here".
//
// The row itself is `renderCardHeader`; here is what goes into it while the
// card is folded.

/** What the icon says about the state of a folded card. */
export interface HeaderMark {
  /** `running`: filled. `off`: neutral. `attention`: tinted in the warning's colour. */
  kind: "running" | "off" | "attention";
  style?: string;
}

export function foldMark(host: HTMLElement, kind: HeaderMark["kind"], color?: string): HeaderMark {
  if (kind === "off" || !color) return { kind };
  // The same tint an open card's icon has: the colour must not jump on a fold.
  if (kind === "attention") {
    return {
      kind,
      style: `--fold-mark: ${tintOn(host, color, undefined, TINT.container)}; --fold-mark-ink: ${tintInk(host, color, undefined, TINT.container, 3)};`,
    };
  }
  // Without a well the dark ink would stand on the card itself.
  const ink = iconWellsOff(host) ? foregroundColor(host, color) : inkOn(color, host);
  return { kind, style: `--fold-mark: ${color}; --fold-mark-ink: ${ink};` };
}

/**
 * A figure for the folded row: three digits are enough there. From 100 none
 * after the separator, from 10 one, below that two.
 */
export function foldNumber(value: number, language: string, max = 2): string {
  const abs = Math.abs(value);
  const digits = Math.min(max, abs >= 100 ? 0 : abs >= 10 ? 1 : 2);
  return formatNumber(language, value, { maximumFractionDigits: digits });
}

/** The one reading a folded card keeps. */
export function foldReading(value: unknown, unit?: string, unitFirst = false): TemplateResult {
  const u = unit ? html`<span class="fold-unit">${unit}</span>` : nothing;
  return html`<div class="fold-reading" data-fold-part="reading">${unitFirst ? u : nothing}<span>${value}</span>${unitFirst ? nothing : u}</div>`;
}

/** The chip of a folded card: something needs looking at. */
export function foldChip(host: HTMLElement, color: string, icon: string, text: string): TemplateResult {
  return html`<div
    class="fold-chip"
    style=${`background: ${tintOn(host, color, undefined, TINT.container)}; color: ${tintInk(host, color, undefined, TINT.container)};`}
  >
    <ha-icon icon=${icon}></ha-icon><span>${text}</span>
  </div>`;
}

/** Watts, as opposed to a total. */
export const isPower = (unit: string | undefined): boolean => /^[kM]?W$/.test(unit ?? "");

/**
 * What is flowing right now, the same on a folded card and in an open header:
 * a pill in the card's colour with the bolt. Totals, days and degrees stay
 * plain figures, and a warning has its own icon and colour.
 */
export function powerPill(host: HTMLElement, color: string, text: string, opacity?: number): TemplateResult {
  return html`<div
    class="fold-chip power"
    data-fold-part="power"
    style=${`background: ${tintOn(host, color, opacity, TINT.container)}; color: ${tintInk(host, color, opacity, TINT.container)};`}
  >
    <ha-icon icon="mdi:lightning-bolt"></ha-icon><span>${text}</span>
  </div>`;
}

/** Joins what a line has to say, leaving out what is missing. */
export function foldLine(...parts: (string | undefined | null | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

/** "Seit 19 Std." after another word: "Bereit · seit 19 Std.". */
export function midSentence(text: string | undefined, language: string): string | undefined {
  return text ? text.charAt(0).toLocaleLowerCase(language) + text.slice(1) : undefined;
}

// ---- the move between the row and an open card with a larger head ----------

export type FoldParts = Map<string, { el: Element; x: number; y: number; h: number }>;

/** Where the icon and the reading stand. Call before the fold changes. */
export function foldParts(inner: HTMLElement | null): FoldParts {
  const out: FoldParts = new Map();
  if (!inner) return out;
  // Against the card, not the window: an opening card may scroll meanwhile.
  const card = inner.getBoundingClientRect();
  for (const el of Array.from(inner.querySelectorAll("[data-fold-part]"))) {
    const box = el.getBoundingClientRect();
    out.set((el as HTMLElement).dataset.foldPart!, { el, x: box.left - card.left, y: box.top - card.top, h: box.height });
  }
  return out;
}

/**
 * Lets the icon and the reading travel from where they stood to where the new
 * head has them, growing or shrinking on the way, instead of being swapped.
 */
export function moveFoldParts(inner: HTMLElement | null, before: FoldParts, allowed: boolean): void {
  if (!inner || !allowed || isReducedMotion()) return;
  for (const [name, now] of foldParts(inner)) {
    const was = before.get(name);
    // Its twin sets off from the same spot.
    const leaving = was && was.el !== now.el ? was.el.closest("[data-m3-leaving]") : null;
    if (leaving) {
      (was!.el as HTMLElement).style.visibility = "hidden";
      // The text of the new head once the old one is off the spot.
      if (name === "icon") {
        for (const el of Array.from(inner.querySelectorAll(".m3-text-block, .fold-chip"))) {
          if (el.closest("[data-m3-leaving]")) continue;
          el.animate([{ opacity: 0 }, { opacity: 1 }], { ...spring("default-effects", inner), delay: HEAD_OUT.duration * 0.6, fill: "backwards" });
        }
      }
    }
    if (!was || was.el === now.el || !(now.el instanceof HTMLElement) || !was.h || !now.h) continue;
    now.el.animate(
      [
        { transformOrigin: "0 0", transform: `translate(${was.x - now.x}px, ${was.y - now.y}px) scale(${was.h / now.h})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      spring("default-spatial", now.el),
    );
  }
}

export const foldedRowStyles = css`
  /* A transform does nothing on an inline element. */
  span[data-fold-part] {
    display: inline-block;
  }

  .fold-reading {
    flex: 0 0 auto;
    display: flex;
    align-items: baseline;
    gap: 3px;
    font-size: calc(20px * var(--m3-font-scale, 1));
    font-weight: 700;
    line-height: 1.2;
    color: var(--m3p-text, var(--primary-text-color));
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .fold-unit {
    font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
    font-weight: 500;
    opacity: 0.7;
  }

  .fold-chip {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 30px;
    padding: 0 12px 0 10px;
    border-radius: 15px;
    font-size: calc(13px * var(--m3-font-scale, 1));
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    --mdc-icon-size: 16px;
  }

  .fold-chip ha-icon {
    display: flex;
  }

  .m3-icon-swatch.mark-running,
  .m3-icon-swatch.mark-attention {
    background: var(${unsafeCSS(ICON_WELL_VAR)}, var(--fold-mark));
    color: var(--fold-mark-ink);
  }

  .m3-icon-swatch.mark-off {
    background: var(
      ${unsafeCSS(ICON_WELL_VAR)},
      color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), transparent)
    );
    color: var(--m3p-secondary-text, var(--secondary-text-color));
  }

  /* A chevron alone never takes a line of its own. */
  .card-inner .m3-header:has(> .header-trailing > .m3-fold:only-child) {
    flex-wrap: nowrap;
  }
  .card-inner .m3-header > .header-trailing:has(> .m3-fold:only-child) {
    flex: 0 0 auto;
  }

  /* Half a phone's width: the figure takes the line under the name, so the
     name keeps its words and the row its height. */
  .card-inner:has(.m3-fold.folded) {
    container-type: inline-size;
  }

  @container (max-width: 260px) {
    .card-inner .m3-header:has(.m3-fold.folded):has(.fold-reading, .fold-chip) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      column-gap: 12px;
      row-gap: 2px;
    }
    .card-inner .m3-header:has(.m3-fold.folded):has(.fold-reading, .fold-chip) .m3-icon-swatch {
      display: flex;
      grid-row: 1 / 3;
    }
    .card-inner .m3-header:has(.m3-fold.folded):has(.fold-reading, .fold-chip) .m3-text-block {
      grid-area: 1 / 2;
      align-self: end;
    }
    .card-inner .m3-header:has(.m3-fold.folded):has(.fold-reading, .fold-chip) .m3-subtitle {
      display: none;
    }
    .card-inner .m3-header .m3-fold-right:has(.m3-fold.folded):has(.fold-reading, .fold-chip),
    .card-inner .m3-header .header-trailing:has(.m3-fold.folded):has(.fold-reading, .fold-chip) {
      display: contents;
    }
    .card-inner .m3-header .fold-reading,
    .card-inner .m3-header .fold-chip {
      grid-area: 2 / 2;
      align-self: start;
      justify-self: start;
    }
    .card-inner .m3-header .fold-reading {
      font-size: calc(15px * var(--m3-font-scale, 1));
    }
    .card-inner .m3-header .fold-chip {
      height: 20px;
      padding: 0 8px 0 6px;
      font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
      --mdc-icon-size: 14px;
    }
    .card-inner .m3-header:has(.fold-reading, .fold-chip) .m3-fold.folded {
      grid-area: 1 / 3 / 3 / 4;
      align-self: center;
    }
  }
`;
