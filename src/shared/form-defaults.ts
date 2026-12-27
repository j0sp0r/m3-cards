import type { HomeAssistant } from "../types";

// What every field of an editor shows while nothing is set. An editor writes
// its defaults where it fills its forms (`this._config.x ?? DEFAULT`), so the
// answer is in there already: a second one, never put on the page, is given a
// config with nothing but the card's type and entity, and its forms are read
// from what it would render.

interface Template {
  strings: readonly string[];
  values: readonly unknown[];
}

const isTemplate = (x: unknown): x is Template => typeof x === "object" && x !== null && "_$litType$" in x && "values" in x;

/** The `.data` of every m3-form in a template, first one wins. */
export function readForms(part: unknown, into = new Map<string, unknown>()): Map<string, unknown> {
  if (Array.isArray(part)) for (const x of part) readForms(x, into);
  if (!isTemplate(part)) return into;
  part.values.forEach((value, i) => {
    if (/\.data=$/.test(part.strings[i]) && typeof value === "object" && value !== null) {
      for (const [key, x] of Object.entries(value)) if (!into.has(key)) into.set(key, x);
    } else readForms(value, into);
  });
  return into;
}

interface Editor extends HTMLElement {
  hass?: HomeAssistant;
  setConfig(config: unknown): void;
  render(): unknown;
}

export function formDefaults(tag: string, hass: HomeAssistant | undefined, config: Record<string, unknown>): Map<string, unknown> | undefined {
  try {
    const twin = document.createElement(tag) as Editor;
    twin.hass = hass;
    twin.setConfig({ type: config.type, ...(config.entity ? { entity: config.entity } : {}) });
    return readForms(twin.render());
  } catch {
    // An editor that cannot do without more: nothing is marked as changed.
    return undefined;
  }
}
