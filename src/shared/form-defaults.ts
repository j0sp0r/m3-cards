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

/** One form as it stands untouched: the names it asks for, and what they show. */
export interface FormSample {
  names: readonly string[];
  data: Record<string, unknown>;
}

const isTemplate = (x: unknown): x is Template => typeof x === "object" && x !== null && "_$litType$" in x && "values" in x;

/** The names in a schema, also those in a grid. */
export function namesOf(schema: unknown): string[] {
  if (!Array.isArray(schema)) return [];
  return (schema as { name: string; schema?: unknown }[]).flatMap((f) => (f.schema ? namesOf(f.schema) : [f.name]));
}

/** Every m3-form in a template, however deep. */
export function readForms(part: unknown, into: FormSample[] = []): FormSample[] {
  if (Array.isArray(part)) for (const x of part) readForms(x, into);
  if (!isTemplate(part)) return into;
  let data: Record<string, unknown> | undefined;
  part.values.forEach((value, i) => {
    if (/\.data=$/.test(part.strings[i]) && typeof value === "object" && value !== null) data = value as Record<string, unknown>;
    else if (/\.schema=$/.test(part.strings[i]) && data) {
      into.push({ names: namesOf(value), data });
      data = undefined;
    } else readForms(value, into);
  });
  return into;
}

/**
 * The untouched twin of a form. The same name can stand in several forms and
 * mean something else in each (an option of the card and the same one of an
 * entry), so it is the form as a whole that is looked for: at least half of all
 * names in common. Two that fit equally well are entries of a list, and what an
 * entry holds is no default.
 */
export function twinOf(names: readonly string[], samples: readonly FormSample[]): FormSample | undefined {
  let best = 0;
  let found: FormSample | undefined;
  let several = false;
  for (const sample of samples) {
    const common = sample.names.filter((n) => names.includes(n)).length;
    const fit = common / (new Set([...sample.names, ...names]).size || 1);
    if (fit < 0.5 || fit < best) continue;
    several = fit === best;
    best = fit;
    found = sample;
  }
  return several ? undefined : found;
}

interface Editor extends HTMLElement {
  hass?: HomeAssistant;
  setConfig(config: unknown): void;
  render(): unknown;
}

export function formSamples(tag: string, hass: HomeAssistant | undefined, config: Record<string, unknown>): FormSample[] {
  try {
    const twin = document.createElement(tag) as Editor;
    twin.hass = hass;
    twin.setConfig({ type: config.type, ...(config.entity ? { entity: config.entity } : {}) });
    return readForms(twin.render());
  } catch {
    // An editor that cannot do without more: nothing is marked as changed.
    return [];
  }
}
