import { html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from "lit";
import type { HomeAssistant } from "../types";
import { foldOnIdle, homePath, readCollapsed, writeCollapsed, type CollapseMemory, type CollapseTarget } from "./collapse-state";
import { fadeInNewBlocks, foldBlocks, renderFoldArrow } from "./fold-arrow";
import { ScrollReveal, easeAndReveal } from "./scroll-reveal";
import { standing } from "./leaving";
import { shouldAnimate } from "./animation";
import { foldParts, moveFoldParts } from "./folded-row";
import { opensInSheet, unfoldInSheet } from "./expand-sheet";

// Folding for a card that did not fold before, the way the folding cards do
// it: a chevron in the header, the body left out while folded, the height
// eased, an opening card scrolled into view (scroll_on_expand), the state
// kept like the room card's (default_collapsed, collapse_state_entity,
// collapse_memory) and, if asked, a fold of its own when the device goes
// idle (fold_when_idle). All of it off unless `collapsible` is set.

export interface CardFoldConfig {
  collapsible?: boolean;
  default_collapsed?: boolean;
  collapse_state_entity?: string;
  collapse_memory?: CollapseMemory;
  scroll_on_expand?: boolean;
  scroll_duration?: number;
  fold_when_idle?: boolean;
  expand_mode?: "inline" | "sheet";
  animation?: "auto" | "on" | "off";
}

type Host = ReactiveControllerHost & HTMLElement & { hass?: HomeAssistant; renderRoot: HTMLElement | DocumentFragment };

export class CardFold implements ReactiveController {
  folded = false;
  private _cfg?: CardFoldConfig;
  private _key = "";
  private _wasBusy?: boolean;
  private readonly _reveal: ScrollReveal;

  /**
   * `busy`, when given, lets the controller sync itself after every render —
   * a card with no idle state of its own passes `() => false` and needs no
   * `sync()` call in its `updated`.
   */
  constructor(
    private readonly _host: Host,
    private readonly _prefix: string,
    private readonly _busy?: () => boolean,
  ) {
    _host.addController(this);
    this._reveal = new ScrollReveal(_host);
  }

  hostUpdated(): void {
    if (this._busy) this.sync(this._busy());
  }

  hostDisconnected(): void {
    this._reveal.cancel();
  }

  get enabled(): boolean {
    return this._cfg?.collapsible === true;
  }

  private get _target(): CollapseTarget {
    return {
      entity: this._cfg?.collapse_state_entity,
      storageKey: `${this._prefix}:${homePath(this._host)}:${this._key}`,
      oldKey: this._key ? `${this._prefix}:${homePath(this._host)}:` : undefined,
      defaultCollapsed: this._cfg?.default_collapsed,
      memory: this._cfg?.collapse_memory,
      always: opensInSheet(this._cfg),
    };
  }

  /** From setConfig: the options, and what tells this card's storage apart. */
  configure(cfg: CardFoldConfig, key: string): void {
    this._cfg = cfg;
    this._key = key;
    this.folded = this.enabled ? readCollapsed(this._host.hass, this._target) : false;
  }

  /** From updated: an entity-backed fold re-read, and fold_when_idle. */
  sync(busy: boolean): void {
    if (!this.enabled) return;
    const wanted = readCollapsed(this._host.hass, this._target);
    let changed = wanted !== this.folded;
    this.folded = wanted;
    if (foldOnIdle(this._cfg?.fold_when_idle, this._wasBusy, busy, this.folded)) {
      this.folded = true;
      writeCollapsed(this._host.hass, this._target, true);
      changed = true;
    }
    this._wasBusy = busy;
    if (changed) this._host.requestUpdate();
  }

  toggle = (e: Event): void => {
    e.stopPropagation();
    if (unfoldInSheet(this._host)) return;
    const inner = this._host.renderRoot.querySelector(".card-inner") as HTMLElement | null;
    const before = inner?.offsetHeight ?? 0;
    const stood = standing(inner);
    const blocks = foldBlocks(inner);
    const parts = foldParts(inner);
    this.folded = !this.folded;
    writeCollapsed(this._host.hass, this._target, this.folded);
    const opening = !this.folded;
    this._host.requestUpdate();
    void this._host.updateComplete.then(() => {
      const animate = shouldAnimate(this._cfg?.animation);
      easeAndReveal(this._reveal, inner, before, opening, {
        animate,
        before: stood,
        scroll: this._cfg?.scroll_on_expand === true,
        duration: this._cfg?.scroll_duration,
      });
      // The blocks an unfold brings back come in one after another rather
      // than stand there finished while the edge uncovers them.
      if (opening) fadeInNewBlocks(inner, blocks, animate);
      moveFoldParts(inner, parts, animate);
    });
  };

  /**
   * The header's right-hand slot with the chevron after it. What the card
   * shows there — the hero reading, the chips — stays while folded, so a
   * folded card still tells the one thing it is for (#179).
   */
  right(existing: unknown, label: string): TemplateResult | undefined {
    const arrow = this.arrow(label);
    const has = existing !== undefined && existing !== null && existing !== nothing && existing !== "";
    if (!arrow) return has ? html`${existing}` : undefined;
    return has ? html`<div class="m3-fold-right">${existing}${arrow}</div>` : arrow;
  }

  /** The chevron for the header, or nothing when the card does not fold. */
  arrow(label: string): TemplateResult | undefined {
    if (!this.enabled) return undefined;
    return renderFoldArrow({ folded: this.folded, host: this._host, label, onToggle: this.toggle });
  }
}

/**
 * What tells two cards of one type apart in the fold's storage key. The name
 * too: the day's and the month's chart of one meter share the entity, and
 * folded and opened together.
 */
export function foldKey(cfg: object): string {
  const c = cfg as { entity?: unknown; title?: unknown; name?: unknown; entities?: unknown; clients_entity?: unknown; rules?: unknown };
  // Without entities of its own: the network card's client list, the inbox's rules.
  const source = c.entities ?? c.clients_entity ?? c.rules;
  const first = Array.isArray(source) ? source[0] : source;
  const id = typeof first === "string" ? first : (first as { entity?: unknown } | undefined)?.entity;
  const label = c.title ?? c.name;
  if (c.entity && label) return `${String(c.entity)}:${String(label)}`;
  return String(c.entity ?? label ?? id ?? "");
}
