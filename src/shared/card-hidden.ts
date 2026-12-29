/** What a card needs to know about the wrapper around it while a dashboard is edited. */
interface Editable extends HTMLElement {
  editMode?: boolean;
  preview?: boolean;
}

/** While the dashboard is edited, and in the editor's preview, a card stays, or there is nothing to click. */
export function isBeingEdited(card: Editable): boolean {
  if (card.editMode || card.preview) return true;
  const wrapper = card.parentElement as Editable | null;
  return !!(wrapper?.editMode || wrapper?.preview);
}

/**
 * Takes a card off the dashboard, or puts it back. A card that only renders
 * nothing keeps its cell and the gap around it; Home Assistant's wrapper takes
 * away one whose element is `hidden`, and looks again on this event (#242).
 */
export function setCardHidden(card: HTMLElement, hide: boolean): void {
  if (card.hidden === hide) return;
  card.hidden = hide;
  card.dispatchEvent(new Event("card-visibility-changed", { bubbles: true, composed: true }));
}
