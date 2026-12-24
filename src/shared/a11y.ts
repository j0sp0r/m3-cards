/** What answers Enter and Space by itself. */
const INTERACTIVE = "button, a[href], input, select, textarea, [role=button], [role=switch], [role=slider], [role=tab]";

/** Whether a key was pressed on a control inside the element, not on the element itself. */
function fromInnerControl(e: KeyboardEvent): boolean {
  for (const node of e.composedPath?.() ?? []) {
    if (node === e.currentTarget) return false;
    if ((node as Element).matches?.(INTERACTIVE)) return true;
  }
  return false;
}

// Shared keyboard-activation handler for elements that use role="button"
// instead of a native <button> (rows, header tiles — swapping the element
// type would require a full CSS reset per usage; ARIA role + this handler
// gives the same keyboard/screen-reader behavior with far less risk).
//
// A key on a button inside the row is that button's: without the check the row
// opened its details and swallowed the button's own click with preventDefault.
export function activateOnKey(onClick: (e: Event) => void): (e: KeyboardEvent) => void {
  return (e: KeyboardEvent) => {
    if ((e.key === "Enter" || e.key === " ") && !fromInnerControl(e)) {
      e.preventDefault();
      onClick(e);
    }
  };
}

/**
 * Enter and Space on an element with the button role click it, running whatever its
 * `@click` does — for elements whose click handler is written inline, so the
 * keyboard path cannot drift from the pointer path.
 */
export const clickOnKey = activateOnKey((e) => (e.currentTarget as HTMLElement).click());
