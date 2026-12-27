import { RADIUS } from "./tokens";
import { isReducedMotion } from "./animation";
import { springTransition } from "./motion";

// `connect_cards` on a heading: the cards below it join into one list, the
// way Material 3 Expressive draws a segmented list — a hairline gap between
// them, tight corners where two meet, round ones at the ends. A card that
// folds and is open steps out of the list: its own corners, the usual gap.
//
// Cards side by side join the same way, a block of four buttons say: there the
// cards grow into the gap from both sides, so the block keeps its outline and
// the dashboard's grid is left alone. Buttons can also join without a heading,
// each with `connect_cards` of its own (joinNeighbours below).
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

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Which sides of a card meet another one, and which of its corners lie inside. */
export interface Contact {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  /** Top left, top right, bottom right, bottom left: true when tight. */
  corners: [boolean, boolean, boolean, boolean];
}

/**
 * How cards on a grid meet, from where they stand: next to each other means
 * the grid's own gap apart, a little less when a seam has closed it already.
 * A corner is inside when a card lies across it on either side; cards of
 * different heights leave some that are not.
 */
export function contacts(boxes: readonly (Box | undefined)[], gapX: number, gapY: number): Contact[] {
  const REACH = 12;
  const near = (distance: number, gap: number) => distance > -2 && distance < gap + 3;
  return boxes.map((a, i) => {
    const out: Contact = { top: false, right: false, bottom: false, left: false, corners: [false, false, false, false] };
    if (!a) return out;
    const right = a.left + a.width;
    const bottom = a.top + a.height;
    boxes.forEach((b, j) => {
      if (!b || i === j) return;
      const bRight = b.left + b.width;
      const bBottom = b.top + b.height;
      const overX = b.left < right - REACH && bRight > a.left + REACH;
      const overY = b.top < bottom - REACH && bBottom > a.top + REACH;
      const atLeft = b.left < a.left + REACH;
      const atRight = bRight > right - REACH;
      const atTop = b.top < a.top + REACH;
      const atBottom = bBottom > bottom - REACH;
      const mark = (side: "top" | "right" | "bottom" | "left", first: number, one: boolean, second: number, two: boolean) => {
        out[side] = true;
        if (one) out.corners[first] = true;
        if (two) out.corners[second] = true;
      };
      if (overX && near(a.top - bBottom, gapY)) mark("top", 0, atLeft, 1, atRight);
      if (overX && near(b.top - bottom, gapY)) mark("bottom", 3, atLeft, 2, atRight);
      if (overY && near(a.left - bRight, gapX)) mark("left", 0, atTop, 3, atBottom);
      if (overY && near(b.left - right, gapX)) mark("right", 1, atTop, 2, atBottom);
    });
    return out;
  });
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

  /** `buttons`: no list below a heading but single cards that asked to join. */
  constructor(private readonly _buttons = false) {}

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
    const cards = items.map(cardIn);
    const full = items.map((el) => !this._buttons && el.offsetWidth >= width - 24);
    const opened = cards.map((c) => !!c && isOpen(c));
    const places = listPlaces(cards.map((c, i) => ({ joins: !!c && full[i], open: opened[i] })));
    // Two across the full width share the seam above; every other pair grows together.
    const style = getComputedStyle(box);
    const gapX = parseFloat(style.columnGap) || 0;
    const gapY = parseFloat(style.rowGap) || 0;
    const boxes = items.map((el, i): Box | undefined =>
      cards[i] && !opened[i] ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : undefined,
    );
    const sides = gapX || gapY ? contacts(boxes, gapX, gapY) : [];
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
      const side = sides[i];
      const tight = (corner: 0 | 1 | 2 | 3) => (corner < 2 ? top : bottom) || !!side?.corners[corner];
      const corner = (c: 0 | 1 | 2 | 3) => (tight(c) ? `${INNER}px` : r);
      adopt(card);
      set(card, "--m3-list-radius", `${corner(0)} ${corner(1)} ${corner(2)} ${corner(3)}`);
      this._grow(card, {
        top: !top && !!side?.top ? (gapY - SEAM) / 2 : 0,
        right: side?.right ? (gapX - SEAM) / 2 : 0,
        bottom: !bottom && !!side?.bottom ? (gapY - SEAM) / 2 : 0,
        left: side?.left ? (gapX - SEAM) / 2 : 0,
      });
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

  /** Lets a card reach over its cell on the sides where it meets another. */
  private _grow(card: HTMLElement, by: { top: number; right: number; bottom: number; left: number }): void {
    const w = by.left + by.right;
    const h = by.top + by.bottom;
    if (!w && !h) {
      for (const p of ["margin", "width", "height"]) if (card.style.getPropertyValue(p)) card.style.removeProperty(p);
      return;
    }
    set(card, "margin", `${-by.top}px ${-by.right}px ${-by.bottom}px ${-by.left}px`);
    set(card, "width", `calc(100% + ${w}px)`);
    set(card, "height", `calc(100% + ${h}px)`);
  }

  private _clear(item: HTMLElement, card: HTMLElement): void {
    item.style.removeProperty("margin-top");
    item.style.removeProperty("transition");
    card.style.removeProperty("--m3-list-radius");
    this._grow(card, { top: 0, right: 0, bottom: 0, left: 0 });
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

/** The element holding a card among its neighbours in the section or column. */
export function gridItem(card: HTMLElement): HTMLElement | undefined {
  let node: HTMLElement | null = card;
  for (let depth = 0; depth < 6 && node; depth++) {
    const parent: HTMLElement | null = node.parentElement;
    if (!parent) return undefined;
    if (parent.classList.contains("container") || parent.classList.contains("column")) return node;
    node = parent;
  }
  return undefined;
}

/** While the dashboard is edited, cards stand as the editor laid them out. */
export function inEditMode(card: HTMLElement): boolean {
  const own = card as unknown as { editMode?: boolean; preview?: boolean };
  const wrapper = card.parentElement as unknown as { editMode?: boolean; preview?: boolean } | null;
  return !!(own.editMode || own.preview || wrapper?.editMode || wrapper?.preview);
}

interface Group {
  members: Map<HTMLElement, HTMLElement>;
  joined: ConnectedCards;
}

const groups = new WeakMap<HTMLElement, Group>();
const groupOf = new WeakMap<HTMLElement, HTMLElement>();

/** A heading that joins its cards already does it for the buttons among them. */
function underJoiningHeading(item: HTMLElement): boolean {
  for (let el = item.previousElementSibling; el; el = el.previousElementSibling) {
    const heading = el.querySelector("m3-heading-card") as (HTMLElement & { _config?: { connect_cards?: boolean } }) | null;
    if (heading) return heading._config?.connect_cards === true;
  }
  return false;
}

/** `connect_cards` on a single card: it joins those beside it that have it too. */
export function joinNeighbours(card: HTMLElement, on: boolean): void {
  const item = on && card.isConnected && !inEditMode(card) ? gridItem(card) : undefined;
  const box = item?.parentElement ?? undefined;
  const was = groupOf.get(card);
  if (was && was !== box) {
    const group = groups.get(was);
    group?.members.delete(card);
    groupOf.delete(card);
    if (group?.members.size) group.joined.apply();
    else {
      group?.joined.stop();
      groups.delete(was);
    }
  }
  if (!item || !box) return;
  let group = groups.get(box);
  if (!group) groups.set(box, (group = { members: new Map(), joined: new ConnectedCards(true) }));
  if (group.members.get(card) === item) return;
  group.members.set(card, item);
  groupOf.set(card, box);
  const { members, joined } = group;
  joined.start(box, () => [...members.values()].filter((el) => !underJoiningHeading(el)));
}
