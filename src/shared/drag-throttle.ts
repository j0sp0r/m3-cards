// Throttles a fast-firing continuous value (drag / pointer-move) down to at
// most one service call per `ms`, always flushing the final value.
//
// Every wavy slider in the suite needs the same behaviour: call the service at
// most every N ms while the finger is down, but never miss the value the user
// released on. Written for the light card's three sliders; moved here when the
// humidifier card became the second user, rather than copied.

/** By content: some cards send an object with the entity and its value. */
const same = (a: unknown, b: unknown): boolean => Object.is(a, b) || (typeof a === "object" && JSON.stringify(a) === JSON.stringify(b));

export class DragThrottle<T> {
  private timer?: number;
  private pending?: T;
  private lastCallTs = 0;
  /** What `call` last sent, until the release: see `flush`. */
  private sent?: { value: T };

  constructor(
    private readonly fn: (value: T) => void,
    private readonly ms: number,
  ) {}

  call(value: T): void {
    this.pending = value;
    const elapsed = performance.now() - this.lastCallTs;
    if (elapsed >= this.ms) {
      this.send(value);
      this.sent = { value };
    } else if (this.timer === undefined) {
      this.timer = window.setTimeout(() => {
        this.timer = undefined;
        if (this.pending === undefined) return;
        const last = this.pending;
        this.send(last);
        this.sent = { value: last };
      }, this.ms - elapsed);
    }
  }

  /** The release. A value the drag has already sent is not sent a second time:
   *  a tap, or a finger that rests before it lifts, made two identical calls. */
  flush(value: T): void {
    const done = this.sent !== undefined && this.timer === undefined && same(this.sent.value, value);
    this.sent = undefined;
    if (done) return;
    this.send(value);
  }

  private send(value: T): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.pending = undefined;
    this.lastCallTs = performance.now();
    this.fn(value);
  }

  clear(): void {
    this.sent = undefined;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}
