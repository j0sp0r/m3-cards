import { describe, expect, it } from "vitest";
import en from "../translations/en";

/**
 * The same setting is called the same on every card. That only holds while the
 * cards share one text: a card with its own copy of "Layout" gets its own
 * translation of it, and in German it was "Layout", "Darstellung" and
 * "Anordnung" depending on the card. So a section, or a field of one name,
 * whose English text already exists has to use the key that is there.
 */

const SOURCES = import.meta.glob("../**/*editor*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const TEXTS = en as Record<string, string>;

const collect = (pattern: RegExp, id: (m: RegExpMatchArray) => [group: string, key: string]): string[] => {
  const seen = new Map<string, Set<string>>();
  for (const [file, source] of Object.entries(SOURCES)) {
    if (file.endsWith(".test.ts")) continue;
    for (const match of source.matchAll(pattern)) {
      const [group, key] = id(match);
      if (!(key in TEXTS)) continue;
      const name = `${group}: ${TEXTS[key]}`;
      seen.set(name, (seen.get(name) ?? new Set()).add(key));
    }
  }
  expect(seen.size).toBeGreaterThan(20);
  return [...seen].filter(([, keys]) => keys.size > 1).map(([name, keys]) => `${name} → ${[...keys].join(", ")}`);
};

describe("settings are called the same on every card", () => {
  it("one key per section title", () => {
    expect(collect(/\.header=\$\{this\._t\("(editor_[a-z0-9_]+)"\)\}/g, (m) => ["section", m[1]])).toEqual([]);
  });

  it("one key per field", () => {
    expect(collect(/\b([a-z][a-z0-9_]*): "(editor_[a-z0-9_]+)"/g, (m) => [m[1], m[2]])).toEqual([]);
  });
});
