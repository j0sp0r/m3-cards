// The garden's valves, timers and guards, for the irrigation card: what the
// automations it writes do in Home Assistant (src/shared/irrigation-automation.ts).

const two = (n) => String(Math.floor(n)).padStart(2, "0");
const clock = (s) => `${Math.floor(s / 3600)}:${two((s % 3600) / 60)}:${two(s % 60)}`;
const seconds = (t) => String(t).split(":").reduce((s, p) => s * 60 + Number(p), 0);

export const guardOf = (valve) => `automation.irrigation_${valve.split(".")[1]}`;
export const guardIdOf = (valve) => `m3_irrigation_${valve.replace(".", "_")}`;

/** `get(id)` and `set(id, state, attributes)` are the house's own; `zones` are [valve, timer]. */
export class Garden {
  constructor(get, set, zones, { delay = 900, max = 3600 } = {}) {
    Object.assign(this, { get, set, zones, delay, max, line: [], slow: {}, timers: new Set() });
  }

  open(valve, on) {
    const word = valve.startsWith("valve.") ? ["open", "closed", "opening", "closing"] : ["on", "off", "on", "on"];
    const st = this.get(valve);
    if (!st || st.state === "unavailable" || st.state === word[on ? 0 : 1] || this.slow[valve] === (on ? "open" : "close")) return;
    clearTimeout(this.slow[`${valve}:t`]);
    this.slow[valve] = on ? "open" : "close";
    if (valve.startsWith("valve.")) this.set(valve, word[on ? 2 : 3]);
    this.slow[`${valve}:t`] = setTimeout(() => {
      this.slow[valve] = undefined;
      this.set(valve, word[on ? 0 : 1]);
      if (!on) this.next();
    }, this.delay);
  }

  start(timer, duration, now = Date.now()) {
    const s = seconds(duration);
    this.set(timer, "active", { duration: clock(s), remaining: clock(s), finishes_at: new Date(now + s * 1000).toISOString(), last_transition: "started" });
    this.line = this.line.filter((t) => t !== timer);
    const valve = this.zones.find(([, t]) => t === timer)?.[0];
    if (valve) this.open(valve, true);
  }

  wait(timer, duration) {
    this.line = [...this.line.filter((t) => t !== timer), timer];
    this.set(timer, "paused", { duration: clock(seconds(duration)), remaining: clock(seconds(duration)), finishes_at: undefined, last_transition: "paused" });
  }

  end(timer, how) {
    const st = this.get(timer);
    if (!st || st.state === "idle") return;
    this.line = this.line.filter((t) => t !== timer);
    this.finished = how === "finished" && st.state === "active";
    this.set(timer, "idle", { finishes_at: undefined, remaining: undefined, last_transition: how });
    const valve = this.zones.find(([, t]) => t === timer)?.[0];
    if (valve && st.state === "active") this.open(valve, false);
  }

  next() {
    if (!this.finished || !this.line.length || this.zones.some(([, t]) => this.get(t).state === "active")) return;
    const timer = this.line[0];
    this.start(timer, this.get(timer).attributes.duration);
  }

  /** The script the card calls. */
  run({ zones = [], parallel = false }) {
    let busy = this.zones.some(([, t]) => this.get(t).state === "active");
    for (const { valve, timer, duration } of zones) {
      if (this.get(timer)?.state !== "idle" || this.get(valve)?.state === "unavailable") continue;
      if (busy && !parallel) this.wait(timer, duration);
      else this.start(timer, duration);
      busy = true;
    }
  }

  tick(now = Date.now()) {
    for (const [, timer] of this.zones) {
      const st = this.get(timer);
      if (st?.state === "active" && Date.parse(st.attributes.finishes_at) <= now) this.end(timer, "finished");
    }
  }

  /** Answers the services the card uses; false when it is none of them. */
  service(domain, service, data = {}, ids = []) {
    if (domain === "script" && service === "m3_irrigation") this.run(data);
    else if (domain === "timer") {
      for (const id of ids) {
        if (service === "start") this.start(id, data.duration);
        else if (service === "cancel") this.end(id, "cancelled");
        else if (service === "finish") this.end(id, "finished");
      }
    } else if (ids.length && ids.every((id) => this.zones.some(([v]) => v === id))) {
      for (const id of ids) {
        const on = /open|on$/.test(service);
        const timer = this.zones.find(([v]) => v === id)[1];
        this.open(id, on);
        // Opened by hand: its guard gives it a limit.
        if (on && this.get(timer).state === "idle") this.start(timer, clock(this.max));
      }
    } else return false;
    return true;
  }
}
