import type { HassEntity, HomeAssistant, UpdateGroup } from "../types";

// "Update all" of the updates card: which updates are ticked, in what order
// they go, and how far the run is.
//
// The whole list is handed to Home Assistant as one script. Driven from the
// page, one call after another, it would stop at the phone's lock screen with
// half the list done. Progress is read from the entities, not from the call:
// its answer is lost with the connection, the entities are not.

/** UpdateEntityFeature in Home Assistant. */
const FEATURE_INSTALL = 1;
const FEATURE_BACKUP = 8;

/** The states settle a moment after the script is through (a mirrored instance, a broker). */
const SETTLE_MS = 4000;
/** After a lost connection nobody says when it is over: this long without anything installing is. */
const STALLED_MS = 180_000;
/** A Zigbee firmware takes this long. */
const STEP_TIMEOUT_MIN = 60;

export interface RunItem {
  entity: string;
  name: string;
  group: UpdateGroup;
}

export type RunStatus = "waiting" | "running" | "done" | "failed";

/** Installing one of these restarts the machine the script runs on. */
export const restarts = (group: UpdateGroup): boolean => group === "core" || group === "os";

export const canInstall = (st: HassEntity | undefined): boolean =>
  (Number(st?.attributes.supported_features ?? 0) & FEATURE_INSTALL) !== 0;

export const canBackup = (st: HassEntity | undefined): boolean =>
  (Number(st?.attributes.supported_features ?? 0) & FEATURE_BACKUP) !== 0;

/** A mirrored instance's devices are firmware too, whatever group the card puts them in. */
export const isFirmware = (group: UpdateGroup, st: HassEntity | undefined): boolean =>
  group === "firmware" || st?.attributes.device_class === "firmware";

/**
 * What is ticked: everything but firmware, which can take hours and brick a
 * device, unless the person decided otherwise. Core and operating system both
 * restart the machine, so only one of them fits in a run; core goes first.
 */
export function selection(
  rows: { entity: string; group: UpdateGroup; firmware: boolean }[],
  choice: ReadonlyMap<string, boolean>,
): Set<string> {
  const picked = rows.filter((r) => choice.get(r.entity) ?? !r.firmware);
  const last = picked.filter((r) => restarts(r.group));
  const keep = last.find((r) => choice.get(r.entity)) ?? last.find((r) => r.group === "core") ?? last[0];
  return new Set(picked.filter((r) => !restarts(r.group) || r === keep).map((r) => r.entity));
}

const rank = (group: UpdateGroup): number => (restarts(group) ? 2 : group === "supervisor" ? 1 : 0);

/** What restarts Home Assistant goes last. */
export const inOrder = <T extends { group: UpdateGroup }>(items: T[]): T[] =>
  [...items].sort((a, b) => rank(a.group) - rank(b.group));

/** One after the other, what restarts Home Assistant last. A failure does not stop the rest. */
export function installSequence(items: RunItem[], withBackup: ReadonlySet<string>): Record<string, unknown>[] {
  const steps: Record<string, unknown>[] = [];
  for (const item of inOrder(items)) {
    steps.push({
      action: "update.install",
      target: { entity_id: item.entity },
      data: withBackup.has(item.entity) ? { backup: true } : {},
      continue_on_error: true,
    });
    if (restarts(item.group)) continue;
    // Some integrations only pass the order on and return at once.
    steps.push(
      { delay: { seconds: 3 } },
      {
        wait_template: `{{ not state_attr('${item.entity}', 'in_progress') }}`,
        timeout: { minutes: STEP_TIMEOUT_MIN },
        continue_on_timeout: true,
      },
    );
  }
  return steps;
}

export function statusOf(st: HassEntity | undefined, over: boolean): RunStatus {
  if (!st || st.state === "unavailable" || st.state === "unknown") return "waiting";
  if (st.attributes.in_progress) return "running";
  if (st.state === "off") return "done";
  return over ? "failed" : "waiting";
}

export interface RunResult {
  done: string[];
  failed: string[];
  error?: unknown;
}

/** One run per page: it outlives the card, which goes with its view. */
class UpdateRun {
  public items: RunItem[] = [];
  public over = true;
  private _lost = false;
  private _stalled?: number;
  private _hass?: HomeAssistant;
  private _onEnd?: (r: RunResult) => void;
  private readonly _listeners = new Set<() => void>();

  public get active(): boolean {
    return !this.over;
  }

  public subscribe(fn: () => void): () => void {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  public status(entity: string, hass: HomeAssistant | undefined): RunStatus {
    return statusOf(hass?.states[entity], this.over);
  }

  public start(
    hass: HomeAssistant,
    items: RunItem[],
    withBackup: ReadonlySet<string>,
    connectionLost: (e: unknown) => boolean,
    onEnd: (r: RunResult) => void,
  ): void {
    if (this.active || !items.length) return;
    this.items = items;
    this.over = false;
    this._lost = false;
    this._hass = hass;
    this._onEnd = onEnd;
    this._notify();
    hass.callWS({ type: "execute_script", sequence: installSequence(items, withBackup) }).then(
      () => window.setTimeout(() => this._end(), SETTLE_MS),
      (e: unknown) => {
        if (connectionLost(e)) {
          this._lost = true;
          this.watch(this._hass);
        } else this._end(e);
      },
    );
  }

  /** Called with every new state while a card is on the page. */
  public watch(hass: HomeAssistant | undefined): void {
    if (hass) this._hass = hass;
    if (!this.active) return;
    const all = this.items.map((i) => this.status(i.entity, this._hass));
    if (all.every((s) => s === "done")) {
      this._end();
      return;
    }
    if (!this._lost) return;
    const quiet = this._hass?.connected !== false && !all.includes("running");
    if (!quiet) {
      window.clearTimeout(this._stalled);
      this._stalled = undefined;
    } else this._stalled ??= window.setTimeout(() => this._end(), STALLED_MS);
  }

  private _end(error?: unknown): void {
    if (this.over) return;
    window.clearTimeout(this._stalled);
    this._stalled = undefined;
    this.over = true;
    const by = (want: RunStatus): string[] =>
      this.items.filter((i) => this.status(i.entity, this._hass) === want).map((i) => i.name);
    this._onEnd?.({ done: by("done"), failed: by("failed"), error });
    this._notify();
  }

  private _notify(): void {
    for (const fn of this._listeners) fn();
  }
}

export const updateRun = new UpdateRun();
