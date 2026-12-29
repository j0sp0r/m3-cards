// One step in the browser history for every open sheet, so that back (Android's
// gesture above all) closes the sheet and not the page behind it. Home
// Assistant's own dialogs do the same. The URL stays, so its router sees no
// navigation.
//
// The state carries the open sheets from the outside in. A sheet asks for its
// own id, not for a flag: with one sheet in another, back closes only the
// inner one, and closing the outer one takes both entries out.

const KEY = "m3Sheets";
let next = 0;
/** A step back still under way: an entry pushed before it lands would be the one it pops. */
let leaving: Promise<void> | undefined;

/** The ids in a history state; none for a state that is not ours. */
export function sheetsIn(state: unknown): string[] {
  const list = (state as Record<string, unknown> | null | undefined)?.[KEY];
  return Array.isArray(list) ? (list as string[]) : [];
}

/** How many entries closing `id` takes out: its own and what was opened from it. */
export function stepsBack(state: unknown, id: string): number {
  const list = sheetsIn(state);
  const at = list.indexOf(id);
  return at < 0 ? 0 : list.length - at;
}

export class SheetHistory {
  private _id?: string;

  constructor(private readonly _onBack: () => void) {}

  enter(): void {
    if (this._id) return;
    const id = (this._id = `${Date.now().toString(36)}-${next++}`);
    const push = (): void => {
      if (this._id !== id) return;
      const state = window.history.state as Record<string, unknown> | null;
      window.history.pushState({ ...(state ?? {}), [KEY]: [...sheetsIn(state), id] }, "");
      window.addEventListener("popstate", this._onPop);
    };
    if (leaving) void leaving.then(push);
    else push();
  }

  /**
   * Takes the entry out again. With `goBack` false (or after a navigation, when
   * the entry on top is not ours) it is only forgotten. Resolves once the
   * browser is done: whoever opens Home Assistant's dialog next pushes an entry
   * of its own, and a step back still in flight would pop that one.
   */
  leave(goBack: boolean): Promise<void> {
    const id = this._id;
    if (!id) return Promise.resolve();
    this._id = undefined;
    window.removeEventListener("popstate", this._onPop);
    const steps = goBack ? stepsBack(window.history.state, id) : 0;
    if (!steps) return Promise.resolve();
    const done = new Promise<void>((resolve) => {
      const settled = (): void => {
        window.removeEventListener("popstate", settled);
        window.clearTimeout(timer);
        if (leaving === done) leaving = undefined;
        resolve();
      };
      // A browser that never answers must not leave the next dialog waiting.
      const timer = window.setTimeout(settled, 300);
      window.addEventListener("popstate", settled);
      window.history.go(-steps);
    });
    leaving = done;
    return done;
  }

  private _onPop = (e: PopStateEvent): void => {
    if (!this._id || sheetsIn(e.state).includes(this._id)) return;
    void this.leave(false);
    this._onBack();
  };
}
