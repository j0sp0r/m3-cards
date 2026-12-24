import { describe, expect, it } from "vitest";
import deTable from "./translations/de";
import enTable from "./translations/en";

// The checkable rules of docs/GLOSSARY.md. Each failure names the keys.
const en: Record<string, string> = enTable;
const de: Record<string, string> = deTable;
const offenders = (table: Record<string, string>, test: (v: string) => boolean) =>
  Object.entries(table)
    .filter(([, v]) => typeof v === "string" && test(v))
    .map(([k]) => k);

describe("glossary", () => {
  it("English is US English", () => {
    expect(offenders(en, (v) => /colour/i.test(v))).toEqual([]);
  });
  it("German writes z. B. with a space", () => {
    expect(offenders(de, (v) => /z\.B\./.test(v))).toEqual([]);
  });
  it("German says An, not Ein, for on", () => {
    expect(offenders(de, (v) => v === "Ein")).toEqual([]);
  });
  it("an ellipsis is one character", () => {
    expect(offenders({ ...en, ...de }, (v) => /\w\.\.\.(\s|$|\))/.test(v))).toEqual([]);
  });
  it("German text says Entität and Aktion", () => {
    expect(offenders(de, (v) => /\bEntit(y|ies)\b|\bService\b/.test(v))).toEqual([]);
  });
  it("German says Symbol, as Home Assistant does", () => {
    expect(offenders(de, (v) => /Icon/.test(v))).toEqual([]);
  });
  it("German hours are Std.", () => {
    expect(offenders(de, (v) => /(\d|\}) h\b/.test(v))).toEqual([]);
  });
  it("a missing value is a dash, not n/a", () => {
    expect(offenders({ ...en, ...de }, (v) => /^n\/a$/i.test(v.trim()))).toEqual([]);
  });
  it("German quotes are typographic", () => {
    expect(offenders(de, (v) => /"[^"{}`]+"/.test(v) && !/[{`]/.test(v))).toEqual([]);
  });
});
