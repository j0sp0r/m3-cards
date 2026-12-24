import type { ReactiveController, ReactiveControllerHost } from "lit";

type Host = ReactiveControllerHost & HTMLElement & { readonly renderRoot: HTMLElement | DocumentFragment };

/** Room kept between two labels, and between a bubble and the card's edge. */
const LABEL_GAP_PX = 4;
const EDGE_PX = 6;

export interface LabelBox {
  /** Middle of the text. */
  center: number;
  /** Width of its text; 0 for an empty label. */
  width: number;
}

/**
 * Which labels of an axis fit beside each other, and how far each has to move
 * to stay inside. Read from the end: the last one ("Today", "Now") is the one
 * to keep.
 */
export function fitLabels(boxes: readonly LabelBox[], left: number, right: number): Array<{ show: boolean; shift: number }> {
  const out = boxes.map(() => ({ show: false, shift: 0 }));
  let limit = Infinity;
  for (let i = boxes.length - 1; i >= 0; i--) {
    const { center, width } = boxes[i];
    if (!width) continue;
    const half = width / 2;
    let shift = 0;
    if (center + half > right) shift = right - (center + half);
    else if (center - half < left) shift = left - (center - half);
    if (center + half + shift + LABEL_GAP_PX > limit) continue;
    out[i] = { show: true, shift };
    limit = center - half + shift;
  }
  return out;
}

/**
 * Keeps a chart's axis readable at any width: labels that would run into the
 * next one are left out, and the outermost stay inside the row.
 */
export class AxisLabels implements ReactiveController {
  private _observer?: ResizeObserver;
  private _row?: Element;

  constructor(
    private readonly _host: Host,
    private readonly _rowSelector: string,
    private readonly _labelSelector: string,
  ) {
    _host.addController(this);
  }

  hostUpdated(): void {
    const row = this._host.renderRoot?.querySelector(this._rowSelector) ?? undefined;
    if (row !== this._row) {
      this._observer?.disconnect();
      this._row = row;
      if (row && typeof ResizeObserver !== "undefined") {
        this._observer ??= new ResizeObserver(() => this._fit());
        this._observer.observe(row);
      }
    }
    this._fit();
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    this._row = undefined;
  }

  private _fit(): void {
    const row = this._row;
    if (!row) return;
    const bounds = row.getBoundingClientRect();
    if (!bounds.width) return;
    const labels = Array.from(row.querySelectorAll<HTMLElement>(this._labelSelector));
    const range = document.createRange();
    const boxes = labels.map((el): LabelBox => {
      if (!el.textContent?.trim()) return { center: 0, width: 0 };
      // The text itself, not its column: a longer one starts at the column's edge.
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      return { center: text.left + text.width / 2, width: text.width };
    });
    // A label's own shift from last time does not count.
    labels.forEach((el, i) => (boxes[i].center -= parseFloat(el.dataset.shift ?? "0") || 0));
    fitLabels(boxes, bounds.left, bounds.right).forEach(({ show, shift }, i) => {
      const el = labels[i];
      el.style.visibility = show || !boxes[i].width ? "" : "hidden";
      el.style.translate = shift ? `${shift}px 0` : "";
      if (shift) el.dataset.shift = String(shift);
      else delete el.dataset.shift;
    });
  }
}

/** Moves a chart's open bubble or tooltip sideways until it is inside the card. */
export class TipInside implements ReactiveController {
  constructor(
    private readonly _host: Host,
    private readonly _selector: string,
  ) {
    _host.addController(this);
  }

  hostUpdated(): void {
    const root = this._host.renderRoot;
    const tips = root?.querySelectorAll<HTMLElement>(this._selector);
    if (!tips?.length) return;
    const card = root.querySelector(".card-inner")?.getBoundingClientRect();
    if (!card?.width) return;
    for (const tip of tips) {
      tip.style.translate = "";
      const r = tip.getBoundingClientRect();
      const over = r.right - (card.right - EDGE_PX);
      const under = card.left + EDGE_PX - r.left;
      // The start of a tooltip wider than the card matters more than its end.
      const shift = under > 0 ? under : over > 0 ? -Math.min(over, Math.max(0, r.left - card.left - EDGE_PX)) : 0;
      if (shift) tip.style.translate = `${shift}px 0`;
    }
  }
}

/**
 * Scales a row of fixed-size pieces — a clock's digits, a counter's drums —
 * down until it fits its card. Never up.
 */
export class FitRow implements ReactiveController {
  private _observer?: ResizeObserver;
  private _row?: HTMLElement;
  private _shape = "";

  constructor(
    private readonly _host: Host,
    private readonly _selector: string,
  ) {
    _host.addController(this);
  }

  hostUpdated(): void {
    const row = this._host.renderRoot?.querySelector<HTMLElement>(this._selector) ?? undefined;
    if (row !== this._row) {
      this._observer?.disconnect();
      this._row = row;
      this._shape = "";
      if (row?.parentElement && typeof ResizeObserver !== "undefined") {
        this._observer ??= new ResizeObserver(() => this._fit());
        this._observer.observe(row.closest(".card-inner") ?? row.parentElement);
      }
    }
    if (!row) return;
    // Digits change every second; the room they take only with their number.
    const shape = `${row.childElementCount}|${row.textContent?.replace(/\s+/g, "").length}`;
    if (shape === this._shape) return;
    this._shape = shape;
    this._fit();
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    this._row = undefined;
  }

  private _fit(): void {
    const row = this._row;
    if (!row?.firstElementChild) return;
    row.style.zoom = "";
    // The card's own room as well: a row in a box that grows with it is
    // always exactly as wide as it wants to be.
    const inner = row.closest(".card-inner");
    const pad = inner ? getComputedStyle(inner) : undefined;
    const card = inner && pad ? inner.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) : Infinity;
    const room = Math.min(row.getBoundingClientRect().width, card);
    const needed = row.lastElementChild!.getBoundingClientRect().right - row.firstElementChild.getBoundingClientRect().left;
    if (room > 0 && needed > room) row.style.zoom = String(Math.floor((room / needed) * 1000) / 1000);
  }
}
