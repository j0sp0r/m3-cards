/**
 * The Energy dashboard nests devices: a device can be "included in" another
 * (`included_in_stat`), e.g. single plugs behind a main plug. Its untracked
 * consumption is the parent's power minus what its children draw (#185).
 */

export interface NestedPowerDevice {
  /** The device's energy statistic, which `parent` refers to. */
  stat: string;
  /** Its power sensor, where the Energy dashboard has one. */
  power?: string;
  /** The statistic of the device it is included in. */
  parent?: string;
}

/** Power sensor of each parent → the power sensors of its direct children. */
export function childPowerSensors(devices: NestedPowerDevice[]): Map<string, string[]> {
  const powerByStat = new Map(devices.map((d) => [d.stat, d.power]));
  const out = new Map<string, string[]>();
  for (const d of devices) {
    if (!d.parent || !d.power) continue;
    const parentPower = powerByStat.get(d.parent);
    if (!parentPower || parentPower === d.power) continue;
    const list = out.get(parentPower) ?? [];
    list.push(d.power);
    out.set(parentPower, list);
  }
  return out;
}

/**
 * What the parent draws that no child accounts for. Children whose value is
 * not a number count as 0; the result never goes below 0, since meters drift.
 */
export function untrackedPower(parent: number, children: number[]): number {
  const tracked = children.reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0);
  return Math.max(0, parent - tracked);
}
