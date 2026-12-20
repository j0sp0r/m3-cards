import { describe, expect, it } from "vitest";

const SOURCES = import.meta.glob(["../m3-*.ts", "./*.ts", "!../**/*.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** The opening tag around `index`, with `${…}` expressions skipped over. */
function tagAround(text: string, index: number): string {
  const start = text.lastIndexOf("<", index);
  let depth = 0;
  let j = index;
  while (j < text.length) {
    if (text.startsWith("${", j)) {
      depth++;
      j += 2;
      continue;
    }
    if (text[j] === "}" && depth) depth--;
    else if (text[j] === ">" && !depth) break;
    j++;
  }
  return text.slice(start, j);
}

describe("keyboard", () => {
  it('every role="button" answers Enter and Space', () => {
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      for (const m of text.matchAll(/role=(?:"button"|\$\{[^}]*"button"[^}]*\})/g)) {
        const tag = tagAround(text, m.index!);
        // CSS selectors and comments, not markup.
        if (!/^<[a-z]/.test(tag)) continue;
        // Out of the tab order on purpose (the time card's steppers, whose
        // spinbutton takes the arrow keys): no key ever reaches it.
        if (/tabindex="-1"/.test(tag)) continue;
        if (!/@keydown/.test(tag)) offenders.push(`${file}:${text.slice(0, m.index).split("\n").length}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
