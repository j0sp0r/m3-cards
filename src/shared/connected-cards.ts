import { RADIUS } from "./tokens";
import { isReducedMotion } from "./animation";
import { springTransition } from "./motion";

// `connect_cards` on a heading: the cards below it join into one list, the
// way Material 3 Expressive draws a segmented list — a hairline gap between
// them, tight corners where two meet, round ones at the ends. A card that
// folds and is open steps out of the list: its own corners, the usual gap.
//
// The cards know nothing of it. The heading knows which cards are its own,
// and a style sheet adopted into each of them reads the corners from a custom
// property; taken off again, everything is as it was.

const SEAM = 2;
const INNER = 8;
const ATTR = "data-m3-list";

export interface ListItemState {
  /** A full-width M3 card. Anything else ends the run. */
  joins: boolean;
  /** Folds, and is open: it stands on its own. */
  open: boolean;
}

export interface ListPlace {
  /** The corners at this end are tight, and the gap there is the seam. */
  top: boolean;
  bottom: boolean;
}

/** Which ends of each card meet a neighbour. */
export function listPlaces(items: readonly ListItemState[]): ListPlace[] {
  const meets = (a: ListItemState | undefined, b: ListItemState | undefined) =>
    !!a && !!b && a.joins && b.joins && !a.open && !b.open;
  return items.map((item, i) => ({ top: meets(items[i - 1], item), bottom: meets(item, items[i + 1]) }));
}

let sheet: CSSStyleSheet | undefined;

function adopt(card: HTMLElement): void {
  const root = card.shadowRoot;
  if (!root || typeof CSSStyleSheet === "undefined" || !("adoptedStyleSheets" in root)) return;
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      :host([${ATTR}]) ha-card,
      :host([${ATTR}]) .card-inner {
        border-radius: var(--m3-list-radius) !important;
        transition: ${springTransition(["border-radius"], "slow-effects")};
      }
      :host([${ATTR}][m3-still]) ha-card,
      :host([${ATTR}][m3-still]) .card-inner {
        transition: none;
      }
      @media (prefers-reduced-motion: reduce) {
        :host([${ATTR}]) ha-card,
        :host([${ATTR}]) .card-inner {
          transition: none;
        }
      }
    `);
  }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

/** The M3 card a grid item holds, when it holds exactly one. */
function cardIn(item: HTMLElement): HTMLElement | undefined {
  const cards = Array.from(item.querySelectorAll("*")).filter((el) => /^m3-.+-card$/.test(el.localName));
  const card = cards.length === 1 ? (cards[0] as HTMLElement) : undefined;
  if (!card || card.localName === "m3-nav-card" || card.localName === "m3-heading-card") return undefined;
  return card.shadowRoot?.querySelector("ha-card") ? card : undefined;
}

// What a closing card fades out (leaving.ts) still has its open chevron.
// Counted, the card joined the list only once that was gone, with a jump.
const isOpen = (card: HTMLElement) =>
  Array.from(
    card.shadowRoot?.querySelectorAll('.m3-fold:not(.folded), .pill-toggle[aria-expanded="true"]') ?? [],
  ).some((el) => !el.closest("[data-m3-leaving]"));

const ownRadius = (card: HTMLElement): string => {
  const set = (card.shadowRoot?.querySelector("ha-card") as HTMLElement | null)?.style.borderRadius ?? "";
  return /^\d+(\.\d+)?px$/.test(set) ? set : `${RADIUS.card}px`;
};

/** Joins the cards of a heading, and keeps them joined while they load, fold and change. */
export class ConnectedCards {
  private _done = new Map<HTMLElement, HTMLElement>();
  private _open = new Map<HTMLElement, boolean>();
  private _size?: ResizeObserver;
  private _list?: MutationObserver;
  private _box?: HTMLElement;
  private _items: () => HTMLElement[] = () => [];

  start(box: HTMLElement, items: () => HTMLElement[]): void {
    this._items = items;
    if (this._box !== box) {
      this._unwatch();
      this._box = box;
      // A fold, a card that has loaded, a hidden one: each changes the height.
      this._size = new ResizeObserver(() => this.apply());
      this._size.observe(box);
      this._list = new MutationObserver(() => this.apply());
      this._list.observe(box, { childList: true });
    }
    this.apply();
  }

  stop(): void {
    this._unwatch();
    for (const [item, card] of this._done) this._clear(item, card);
    this._done.clear();
    this._open.clear();
  }

  apply(): void {
    const box = this._box;
    if (!box) return;
    const width = box.clientWidth;
    const items = this._items().filter((el) => el.offsetHeight > 0);
    const cards = items.map((el) => (el.offsetWidth >= width - 24 ? cardIn(el) : undefined));
    const places = listPlaces(cards.map((c) => ({ joins: !!c, open: !!c && isOpen(c) })));
    // The gap the view puts between two cards, less what is already taken off it.
    const gaps = items.map((el, i) => {
      const prev = items[i - 1];
      if (!prev) return 0;
      const own = parseFloat(getComputedStyle(el).marginTop) || 0;
      return el.offsetTop - (prev.offsetTop + prev.offsetHeight) - own;
    });
    const now = new Map<HTMLElement, HTMLElement>();
    // Only a fold moves the gap; while the page loads it is simply there.
    const open = new Map(cards.flatMap((c) => (c ? [[c, isOpen(c)] as const] : [])));
    const folding = [...open].some(([c, is]) => this._open.has(c) && this._open.get(c) !== is);
    this._open = open;
    items.forEach((item, i) => {
      const card = cards[i];
      if (!card) return;
      now.set(item, card);
      const { top, bottom } = places[i];
      const r = ownRadius(card);
      const t = top ? `${INNER}px` : r;
      const b = bottom ? `${INNER}px` : r;
      adopt(card);
      set(card, "--m3-list-radius", `${t} ${t} ${b} ${b}`);
      if (!card.hasAttribute(ATTR)) card.setAttribute(ATTR, "");
      if (folding && !isReducedMotion() && !card.hasAttribute("m3-still")) {
        item.style.transition = springTransition(["margin-top"], "slow-effects");
      }
      const margin = Math.round((SEAM - gaps[i]) * 10) / 10;
      // Measured in whole pixels, so on the way it reads a little off each time.
      if (top) {
        const has = parseFloat(item.style.marginTop);
        if (!(Math.abs(has - margin) < 1.6)) set(item, "margin-top", `${margin}px`);
      }
      else if (item.style.marginTop) item.style.removeProperty("margin-top");
    });
    for (const [item, card] of this._done) if (now.get(item) !== card) this._clear(item, card);
    this._done = now;
  }

  private _clear(item: HTMLElement, card: HTMLElement): void {
    item.style.removeProperty("margin-top");
    item.style.removeProperty("transition");
    card.style.removeProperty("--m3-list-radius");
    card.removeAttribute(ATTR);
  }

  private _unwatch(): void {
    this._size?.disconnect();
    this._list?.disconnect();
    this._size = this._list = this._box = undefined;
  }
}

/** Writes only what changed: the observers call this again for every write. */
function set(el: HTMLElement, prop: string, value: string): void {
  if (el.style.getPropertyValue(prop) !== value) el.style.setProperty(prop, value);
}
