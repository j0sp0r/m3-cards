import type { ReactiveController, ReactiveControllerHost, TemplateResult } from "lit";
import type { HomeAssistant } from "../types";
import { foldOnIdle, readCollapsed, writeCollapsed, type CollapseMemory, type CollapseTarget } from "./collapse-state";
import { renderFoldArrow } from "./fold-arrow";
import { ScrollReveal, easeAndReveal } from "./scroll-reveal";
import { shouldAnimate } from "./animation";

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
  animation?: "auto" | "on" | "off";
}

type Host = ReactiveControllerHost & HTMLElement & { hass?: HomeAssistant; renderRoot: HTMLElement | DocumentFragment };

export class CardFold implements ReactiveController {
  folded = false;
  private _cfg?: CardFoldConfig;
  private _key = "";
  private _wasBusy?: boolean;
  private readonly _reveal: ScrollReveal;

  constructor(
    private readonly _host: Host,
    private readonly _prefix: string,
  ) {
    _host.addController(this);
    this._reveal = new ScrollReveal(_host);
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
      storageKey: `${this._prefix}:${location.pathname}:${this._key}`,
      defaultCollapsed: this._cfg?.default_collapsed,
      memory: this._cfg?.collapse_memory,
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
    const inner = this._host.renderRoot.querySelector(".card-inner") as HTMLElement | null;
    const before = inner?.offsetHeight ?? 0;
    this.folded = !this.folded;
    writeCollapsed(this._host.hass, this._target, this.folded);
    const opening = !this.folded;
    this._host.requestUpdate();
    void this._host.updateComplete.then(() =>
      easeAndReveal(this._reveal, inner, before, opening, {
        animate: shouldAnimate(this._cfg?.animation),
        scroll: this._cfg?.scroll_on_expand === true,
        duration: this._cfg?.scroll_duration,
      }),
    );
  };

  /** The chevron for the header, or nothing when the card does not fold. */
  arrow(accent: string, label: string): TemplateResult | undefined {
    if (!this.enabled) return undefined;
    return renderFoldArrow({ folded: this.folded, accent, host: this._host, label, onToggle: this.toggle });
  }
}
