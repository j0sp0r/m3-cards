import { describe, expect, it } from "vitest";

const SOURCES = import.meta.glob("../**/*.ts", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

// M3's smallest type role, label-small, is 11sp. Smaller text is not shown
// as smaller, it is shown as unreadable on a phone at arm's length.
describe("typography", () => {
  it("no text is set below 11px", () => {
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      if (file.endsWith(".test.ts")) continue;
      for (const m of text.matchAll(/font-size: ?(\d+(?:\.\d+)?)px/g)) {
        if (Number(m[1]) < 11) offenders.push(`${file}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
