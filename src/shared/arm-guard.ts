// The least time between a button asking "Sure?" and the tap that answers it.
//
// The buttons that ask do so in place: the first tap arms them, a second one
// within a few seconds goes through. A double tap — a nervous thumb, a bounce
// — was both at once, so the question was asked and answered before anyone
// could read it. Taps that follow this soon belong to the first one.

export const ARM_GUARD_MS = 500;

export class ArmGuard {
  private _at = -Infinity;

  constructor(private readonly _now: () => number = () => performance.now()) {}

  /** The question has just been asked. */
  arm(): void {
    this._at = this._now();
  }

  /** Whether a tap now still belongs to the one that asked. */
  get tooSoon(): boolean {
    return this._now() - this._at < ARM_GUARD_MS;
  }
}
