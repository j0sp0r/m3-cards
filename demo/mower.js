// The garden's mower, for the mower card: it answers after a moment, drives
// home before it is docked, and keeps its plan switch off while it is told not
// to mow, as the automation the card writes does (src/shared/mower-automation.ts).

export const holdIdOf = (mower) => `m3_mower_${mower.replace(".", "_")}`;

/** `get(id)` and `set(id, state, attributes)` are the house's own. */
export class Mower {
  constructor(get, set, ids, { delay = 900, home = 5000 } = {}) {
    Object.assign(this, { get, set, ids, delay, home });
  }

  to(state, after = this.delay) {
    clearTimeout(this.t);
    this.t = setTimeout(() => {
      this.set(this.ids.mower, state);
      if (state === "returning") this.to("docked", this.home);
    }, after);
  }

  /** Drives on while it mows, and goes home when it is done. */
  tick() {
    const { mower, progress } = this.ids;
    if (!progress || this.get(mower).state !== "mowing") return;
    const p = Number(this.get(progress).state) + 1;
    this.set(progress, String(Math.min(100, p)));
    if (p >= 100) this.to("returning");
  }

  hold() {
    const { mower, plan, until, winter } = this.ids;
    const held = this.get(winter)?.state === "on" || (this.get(until)?.attributes.timestamp ?? 0) * 1000 > Date.now();
    this.set(plan, held ? "off" : "on");
    if (held && !["docked", "returning", "error"].includes(this.get(mower).state)) this.to("returning");
  }

  /** Whether the call was one of the mower's. */
  service(domain, service, data = {}, ids = []) {
    if (domain === "lawn_mower" && ids.includes(this.ids.mower)) {
      if (service === "start_mowing" && this.ids.progress && Number(this.get(this.ids.progress).state) >= 100) this.set(this.ids.progress, "0");
      this.to({ start_mowing: "mowing", pause: "paused", dock: "returning" }[service]);
      return true;
    }
    if (domain === "input_datetime" && ids.includes(this.ids.until)) {
      const ts = data.timestamp ?? Date.parse(data.datetime) / 1000;
      this.set(this.ids.until, "x", { timestamp: ts });
      setTimeout(() => this.hold(), 300);
      return true;
    }
    if (domain === "input_boolean" && ids.includes(this.ids.winter)) {
      this.set(this.ids.winter, service === "turn_on" ? "on" : "off");
      setTimeout(() => this.hold(), 300);
      return true;
    }
    return false;
  }
}
