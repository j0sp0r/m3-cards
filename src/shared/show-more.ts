import type { ReactiveController, ReactiveControllerHost } from "lit";
import { easeFoldHeight, fadeInNewBlocks } from "./fold-arrow";
import { playLeaving, standing, type Standing } from "./leaving";

// "Show N more" — and any other toggle that adds or removes rows in place —
// moving instead of jumping.
//
// Thirteen list cards had the toggle and only turned its chevron: the rows
// appeared or vanished in one frame. The plant card did it properly by hand
// (measure the height before the render, ease to the new one, let the added
// rows fade in); this is that, once, for any card.
//
//   private _moreMotion = new ShowMoreMotion(this, () => this._showAll,
//     () => shouldAnimate(this._config?.animation));
//
// The controller watches the value the first callback returns. When it
// changes between two renders, it measures `.card-inner` before the render
// and eases it to its new height afterwards, on the same spring as a fold
// (shared/motion.ts); rows that are new — direct children of `.card-inner` or
// of one of its blocks — fade in one after another, and rows a "show less"
// takes away fade out while the card closes over them.

type Host = ReactiveControllerHost & HTMLElement & { renderRoot: ParentNode; hasUpdated?: boolean };

export class ShowMoreMotion implements ReactiveController {
  private _last: unknown;
  private _pending?: { height: number; stood: Standing; blocks: Set<Element> };

  constructor(
    private readonly host: Host,
    private readonly watch: () => unknown,
    private readonly allowed: () => boolean,
  ) {
    host.addController(this);
  }

  /** `.card-inner` and its blocks' children, the rows an expand can add to. */
  private _rows(inner: HTMLElement | null): Set<Element> {
    const out = new Set<Element>();
    if (!inner) return out;
    for (const block of Array.from(inner.children)) {
      out.add(block);
      for (const row of Array.from(block.children)) out.add(row);
    }
    return out;
  }

  private _inner(): HTMLElement | null {
    return this.host.renderRoot.querySelector<HTMLElement>(".card-inner");
  }

  hostUpdate(): void {
    const now = this.watch();
    if (now === this._last) return;
    const first = this._last === undefined && !this.host.hasUpdated;
    this._last = now;
    if (first) return;
    const inner = this._inner();
    if (inner) this._pending = { height: inner.offsetHeight, stood: standing(inner), blocks: this._rows(inner) };
  }

  hostUpdated(): void {
    const pending = this._pending;
    if (!pending) return;
    this._pending = undefined;
    const inner = this._inner();
    const allowed = this.allowed();
    if (easeFoldHeight(inner, pending.height, allowed) < 0) playLeaving(inner, pending.stood, allowed);
    if (!inner || !allowed) return;
    // fadeInNewBlocks fades the children of one container that were not there
    // before: run it on `.card-inner` and on each of its blocks.
    fadeInNewBlocks(inner, pending.blocks, allowed);
    for (const block of Array.from(inner.children)) {
      if (block instanceof HTMLElement && pending.blocks.has(block)) fadeInNewBlocks(block, pending.blocks, allowed);
    }
  }
}
