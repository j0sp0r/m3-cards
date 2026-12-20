import { afterEach, describe, expect, it } from "vitest";
import { localizeCount } from "./localize";

afterEach(() => {
  delete (globalThis as { m3CardsTranslations?: unknown }).m3CardsTranslations;
});

describe("localizeCount", () => {
  it("picks the singular for 1 and the plural otherwise", () => {
    expect(localizeCount("updates_uptodate", 1, "en")).toBe("1 component up to date");
    expect(localizeCount("updates_uptodate", 4, "en")).toBe("4 components up to date");
    expect(localizeCount("updates_uptodate", 1, "de")).toBe("1 Komponente aktuell");
    expect(localizeCount("updates_uptodate", 0, "de")).toBe("0 Komponenten aktuell");
  });

  it("follows French, where 0 is singular too", () => {
    expect(localizeCount("plant_areas", 0, "fr")).toBe("0 pièce");
    expect(localizeCount("plant_areas", 2, "fr")).toBe("2 pièces");
  });

  it("keeps the old _many key working as the plural", () => {
    expect(localizeCount("updates_status", 3, "en")).toMatch(/3/);
    expect(localizeCount("updates_status", 1, "en")).not.toMatch(/updates_status/);
  });

  it("uses a Polish few/many form when a language provides one", () => {
    (globalThis as { m3CardsTranslations?: unknown }).m3CardsTranslations = {
      pl: { plant_areas_one: "{n} obszar", plant_areas_few: "{n} obszary", plant_areas_many: "{n} obszarów" },
    };
    expect(localizeCount("plant_areas", 1, "pl")).toBe("1 obszar");
    expect(localizeCount("plant_areas", 3, "pl")).toBe("3 obszary");
    expect(localizeCount("plant_areas", 5, "pl")).toBe("5 obszarów");
  });

  it("does not use a numberless singular for Ukrainian 21", () => {
    (globalThis as { m3CardsTranslations?: unknown }).m3CardsTranslations = {
      uk: { pet_open_one: "Одне завдання", pet_open_many: "Завдань: {n}" },
    };
    expect(localizeCount("pet_open", 1, "uk")).toBe("Одне завдання");
    expect(localizeCount("pet_open", 21, "uk")).toBe("Завдань: 21");
  });

  it("formats the number for the language and fills other placeholders", () => {
    expect(localizeCount("cover_group_subtitle", 1200, "de", { m: 3 })).toBe("1.200 Fenster · 3 offen");
    expect(localizeCount("power_list_show_idle", 7, "en")).toBe("Show 7 idle devices");
  });
});
