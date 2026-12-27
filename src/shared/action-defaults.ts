// An editor shows what a card does while an action is not set. The form hands
// back everything it shows with every change, so these keep the shown defaults
// from being written as if they had been chosen.

/** The entries of `config` that are set, of those named. */
export function definedOnly<T extends object, K extends keyof T>(config: T, keys: readonly K[]): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const key of keys) if (config[key] !== undefined) out[key] = config[key];
  return out;
}

/** `value` without the entries that `config` lacks and that still show the default. */
export function withoutUnsetDefaults(
  value: Record<string, unknown>,
  config: object,
  defaults: Record<string, unknown>,
): Record<string, unknown> {
  const has = config as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, v]) => has[key] !== undefined || !(key in defaults) || JSON.stringify(v) !== JSON.stringify(defaults[key]),
    ),
  );
}
