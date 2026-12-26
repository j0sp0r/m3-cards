// The "Add card" dialog shows every card live, in tiles 288px wide. It gives
// them no height of its own: a row is as tall as its tallest card and the
// others are stretched to match, so one card that finds thirty rooms by itself
// pulled the whole row to 3000px and turned its neighbours into empty frames.
//
// Every card therefore carries one rule there, through the card base
// (templated-card.ts): its own height, and past PICKER_MAX it fades out. The
// configuration is not touched — once added, a card shows everything.

export const PICKER_MAX = 340;

/** Whether `host` is a thumbnail in the "Add card" dialog, which sets neither `preview` nor `editMode`. */
export function inCardPicker(host: Element): boolean {
  return within(host, ["hui-card-picker"]);
}

/** As above, or the live preview beside a card's editor. */
export function inCardDialog(host: Element): boolean {
  return (
    host.parentElement?.classList.contains("preview") === true ||
    within(host, ["hui-card-picker", "hui-card-preview", "hui-dialog-create-card"])
  );
}

function within(host: Element, names: string[]): boolean {
  let node: Node | null = host;
  for (let depth = 0; depth < 12 && node; depth++) {
    if (names.includes((node as Element).localName)) return true;
    const parent: Node | null = (node as Element).parentElement ?? (node as { parentNode?: Node }).parentNode ?? null;
    node = parent && (parent as ShadowRoot).host ? (parent as ShadowRoot).host : parent;
  }
  return false;
}

const PICKER_CSS = `
  :host([m3-picker]) {
    height: auto !important;
    max-height: ${PICKER_MAX}px;
    overflow: hidden;
  }
  :host([m3-picker]) ha-card,
  :host([m3-picker]) .card-inner {
    height: auto;
  }
  :host([m3-picker="cut"]) {
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 72px), transparent);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 72px), transparent);
  }
`;

let sheet: CSSStyleSheet | undefined;
const watching = new WeakMap<HTMLElement, ResizeObserver>();

/** Called when a card connects. Outside the dialog this is one walk up the tree. */
export function syncCardPicker(host: HTMLElement): void {
  if (!inCardPicker(host)) {
    releaseCardPicker(host);
    return;
  }
  const root = host.shadowRoot;
  if (!root || watching.has(host)) return;
  if ("adoptedStyleSheets" in root && typeof CSSStyleSheet !== "undefined") {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(PICKER_CSS);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  }
  host.setAttribute("m3-picker", "");
  const seen = new ResizeObserver(() => {
    host.setAttribute("m3-picker", host.scrollHeight > host.clientHeight + 1 ? "cut" : "");
  });
  seen.observe(host);
  watching.set(host, seen);
}

export function releaseCardPicker(host: HTMLElement): void {
  const seen = watching.get(host);
  if (!seen) return;
  seen.disconnect();
  watching.delete(host);
  host.removeAttribute("m3-picker");
}
