import type { SchemaEntry } from "./editor-helpers";

// What the settings form (m3-form.ts) decides without drawing: which fields
// count as changed, which the search finds, how a label splits in two.

export interface FormField extends SchemaEntry {
  label?: string;
  helper?: string;
  /** The value the card uses while nothing is set. With the key present, the form marks changes and can reset. */
  default?: unknown;
  /** Joins the field above it in one block. */
  child?: boolean;
  /** False while the option has no effect: left out, dimmed in a search. */
  active?: boolean;
  /** A picture instead of a list. */
  look?: "shape" | "radius" | "corners" | "fill" | "color" | "states";
  /** Further keys the field writes, or words the search should find. */
  keys?: readonly string[];
}

export type FormData = Record<string, unknown>;

/** Nothing chosen comes as a missing key, "", [] or {}, depending on the field. */
const settled = (x: unknown): unknown => (x === "" || (typeof x === "object" && x !== null && Object.keys(x).length === 0) ? null : (x ?? null));

const same = (a: unknown, b: unknown): boolean => JSON.stringify(settled(a)) === JSON.stringify(settled(b));

/** What a form asks the frame around it (m3-frame.ts); without one it stands alone. */
export interface FormFrame extends HTMLElement {
  readonly query: string;
  readonly changedOnly: boolean;
  readonly language: string;
  /** What each field shows while nothing is set, or undefined while not known. */
  defaultOf(form: HTMLElement, name: string): { value: unknown } | undefined;
  add(form: HTMLElement): void;
  drop(form: HTMLElement): void;
  /** A form was drawn anew: counts and hits may have changed. */
  touch(): void;
}

/** What a closed panel and the search need to know of a form, drawn or not. */
export interface FormStats {
  changed: number;
  titles: string[];
  hit: boolean;
}

/** The nearest ancestor of that name, also out of a shadow root. */
export function around<T extends HTMLElement>(from: HTMLElement, name: string): T | undefined {
  let node: HTMLElement | undefined = from;
  while (node) {
    const hit: T | null = node.closest<T>(name);
    if (hit && hit !== from) return hit;
    node = (node.getRootNode() as ShadowRoot).host as HTMLElement | undefined;
  }
  return undefined;
}

/** The fields of a schema in one list; a grid only sets them side by side. */
export function flatten(schema: readonly FormField[]): FormField[] {
  return schema.flatMap((f) => {
    const inner = (f as { schema?: readonly FormField[] }).schema;
    return inner ? flatten(inner) : [f];
  });
}

/** The key of a colour's strength: the first of its further keys, if the selector gives a strength at all. */
export function strengthKey(field: FormField): string | undefined {
  return (field.selector.color as { opacity?: number } | undefined)?.opacity === undefined ? undefined : field.keys?.[0];
}

/** An entry written anew by its editor, with the keys that editor knows nothing of. */
export function keepOthers<T extends object>(before: T | undefined, next: T, known: readonly string[]): T {
  const others = Object.fromEntries(Object.entries(before ?? {}).filter(([key]) => !known.includes(key)));
  return { ...others, ...next };
}

/** Changed means another value than the default, not that the key is there. */
export function isChanged(field: FormField, data: FormData): boolean {
  const value = data[field.name];
  if (field.look === "states") return Object.keys((value as object | undefined) ?? {}).length > 0;
  if (field.look === "corners") return value !== undefined;
  if (field.look === "color") {
    const opacity = data[strengthKey(field) ?? ""];
    return !!value || (opacity !== undefined && opacity !== (field.selector.color as { opacity?: number }).opacity);
  }
  if (!("default" in field) || value === undefined || value === null || value === "") return false;
  return !same(value, field.default);
}

/** A name colorRow and its like gave their field: no key of the YAML. */
export const isRow = (name: string): boolean => name.endsWith("-row");

export function matches(field: FormField, query: string): boolean {
  const hay = [field.label, field.helper, ...[field.name, ...(field.keys ?? [])].filter((k) => !isRow(k))].join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => hay.includes(word));
}

/** "Soft — light surface" or "Own corners (each one)": the name, and the line below it. */
export function splitLabel(label: string): [string, string] {
  const m = label.match(/^(.+?) ?— ?(.+)$/) ?? label.match(/^(.+?) ?[(（](.+)[)）]$/);
  if (!m || m[2].length <= 3) return [label, ""];
  // "kWh" and "collection_key" are written that way.
  const own = /^\S*[A-Z_]/.test(m[2]);
  return [m[1], own ? m[2] : m[2].charAt(0).toUpperCase() + m[2].slice(1)];
}

/**
 * The config after a change in the form. Only what was touched is written, and
 * a value set back to its default leaves the YAML.
 */
export function applyPatch<T extends object>(config: T, patch: FormData, fields: readonly FormField[]): T {
  const next: FormData = { ...(config as FormData) };
  for (const [key, value] of Object.entries(patch)) {
    const field = fields.find((f) => f.name === key);
    const isDefault = !!field && "default" in field && !field.look?.startsWith("corner") && same(value, field.default);
    if (value === undefined || value === null || value === "" || isDefault) delete next[key];
    else next[key] = value;
  }
  return next as T;
}
