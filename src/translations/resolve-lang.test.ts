import { describe, expect, it } from "vitest";
import { resolveLang } from "./resolve-lang";

describe("resolveLang", () => {
  it.each([
    ["pt", "pt-PT"],
    ["pt-PT", "pt-PT"],
    ["pt-BR", "pt-PT"],
    ["nl", "nl-BE"],
    ["zh-Hans", "zh"],
    ["de-CH", "de"],
    ["es", "en"],
    [undefined, "en"],
  ])("%s reads the %s table", (tag, lang) => {
    expect(resolveLang(tag)).toBe(lang);
  });
});
