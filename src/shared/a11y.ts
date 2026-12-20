// Shared keyboard-activation handler for elements that use role="button"
// instead of a native <button> (rows, header tiles — swapping the element
// type would require a full CSS reset per usage; ARIA role + this handler
// gives the same keyboard/screen-reader behavior with far less risk).
export function activateOnKey(onClick: (e: Event) => void): (e: KeyboardEvent) => void {
  return (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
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
