/** Whether `node` is `host` or somewhere below it, shadow roots included. */
export function isWithin(node: Node | null | undefined, host: Node): boolean {
  while (node && node !== host) node = node.parentNode ?? (node as ShadowRoot).host;
  return !!node;
}

/**
 * Closes the dialogs still open below `root`, through shadow roots, innermost
 * first. A modal dialog inside a closed one keeps the page blocked without
 * being visible, and one put back with its view stands open in the middle of
 * its card. `cancel` first: that is where a card without a `close` handler
 * forgets what the dialog was for. `skip` is the dialog that is closing itself.
 */
export function closeDialogsIn(root: ParentNode | null | undefined, skip?: Element): void {
  if (!root) return;
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (el.shadowRoot) closeDialogsIn(el.shadowRoot, skip);
    if (el.localName !== "dialog" || el === skip) continue;
    const dialog = el as HTMLDialogElement;
    if (!dialog.open) continue;
    // A sheet undoes its scroll lock and its history entry itself.
    const owner = (dialog.getRootNode() as ShadowRoot).host as (HTMLElement & { dismiss?: (immediate?: boolean) => unknown }) | undefined;
    if (typeof owner?.dismiss === "function") owner.dismiss(true);
    else dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    if (dialog.open) dialog.close();
  }
}
