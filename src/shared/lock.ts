import type { HassEntity } from "../types";

// The lock card's logic, kept apart from the card so it can be tested: what
// state a lock is in, which buttons it gets, and whether it wants a code.

export type LockPhase =
  | "locked"
  | "unlocked"
  | "open"
  | "locking"
  | "unlocking"
  | "opening"
  | "jammed"
  | "unavailable";

export type LockAction = "lock" | "unlock" | "open";

/** LockEntityFeature.OPEN: the lock can pull the latch, not only unlock. */
export const LOCK_FEATURE_OPEN = 1;

export function lockPhase(state: string | undefined): LockPhase {
  switch (state) {
    case "locked":
    case "unlocked":
    case "open":
    case "locking":
    case "unlocking":
    case "opening":
    case "jammed":
      return state;
    default:
      return "unavailable";
  }
}

/** On its way somewhere: the card shows it working and holds the buttons. */
export function lockMoving(phase: LockPhase): boolean {
  return phase === "locking" || phase === "unlocking" || phase === "opening";
}

/** Whether the lock can open (pull the latch) as well as unlock. */
export function supportsOpen(entity: HassEntity | undefined): boolean {
  return ((Number(entity?.attributes?.supported_features) || 0) & LOCK_FEATURE_OPEN) !== 0;
}

/**
 * The lock's code format as the keypad wants it. Home Assistant gives a lock's
 * `code_format` as a regular expression (`^\d{4,6}$`), not as "number" or
 * "text" the way an alarm panel does. Digits only gets the keypad; anything
 * that admits letters gets a text field. No format: no code is asked for.
 */
export function lockCodeFormat(entity: HassEntity | undefined): "number" | "text" | undefined {
  const raw = entity?.attributes?.code_format;
  if (typeof raw !== "string" || !raw) return undefined;
  const rest = raw
    .replace(/\\d|\[0-9\]/g, "")
    .replace(/\{\d+(,\d*)?\}/g, "")
    .replace(/[\^$()+*?|]/g, "");
  return rest.length === 0 ? "number" : "text";
}

/**
 * Whether a typed code fits the lock's format. A pattern that does not compile
 * lets the code through: the lock is the judge then, and says no itself.
 */
export function codeFits(entity: HassEntity | undefined, code: string): boolean {
  const raw = entity?.attributes?.code_format;
  if (typeof raw !== "string" || !raw) return true;
  try {
    return new RegExp(raw).test(code);
  } catch {
    return true;
  }
}

/** The action a lock is in the middle of, or rests in, as a button would show it. */
export function activeAction(phase: LockPhase): LockAction | undefined {
  if (phase === "locked" || phase === "locking") return "lock";
  if (phase === "unlocked" || phase === "unlocking") return "unlock";
  if (phase === "open" || phase === "opening") return "open";
  return undefined;
}

/** Locked is the resting, secure state; everything else wants a look. */
export function lockSecure(phase: LockPhase): boolean {
  return phase === "locked";
}

/**
 * The card's summary over several locks: the worst state wins, in this order.
 * Jammed above open above unlocked above moving; all locked is the quiet case.
 */
export function worstPhase(phases: LockPhase[]): LockPhase {
  const order: LockPhase[] = ["jammed", "open", "opening", "unlocked", "unlocking", "locking", "unavailable", "locked"];
  for (const p of order) if (phases.includes(p)) return p;
  return "unavailable";
}
