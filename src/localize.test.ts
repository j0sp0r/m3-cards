/// <reference types="vite/client" />
import { afterEach, describe, expect, it } from "vitest";
import { localize, type CustomTranslationRegistry, type TranslationKey } from "./localize";
import fr from "./translations/fr";
import nlBe from "./translations/nl-be";
import pl from "./translations/pl";
import ptPt from "./translations/pt-pt";
import uk from "./translations/uk";
import zh from "./translations/zh";

/**
 * A string in `translations/en.ts` or `de.ts` carrying a `{placeholder}` is a promise that the
 * call site fills it in. Nothing enforces that: `_t("key")` without the
 * `.replace()` compiles, renders, and ships the braces to the user.
 *
 * That is not hypothetical. The counter card's calibration dialog asked
 * "Zähler auf {to} setzen?" in its title while its body said "von 85 auf 40" —
 * the body had the replace, the title did not, and tsc cannot tell them apart.
 *
 * The sources are read through `import.meta.glob` rather than `node:fs` so
 * that this needs no `@types/node`: vite is already here, node's types are not.
 */

const SOURCES = import.meta.glob("./**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/**
 * The substitution has to be chained onto *this* call — `_t("k").replace(…)`,
 * with a line break before the dot allowed. Looking "somewhere nearby" instead
 * is what let the original bug through a first version of this test: the title
 * had no replace, the `message:` on the very next line did, and a window-based
 * check counted that one for both.
 */
const CHAINED = /^\s*\.replace(All)?\s*\(/;

/**
 * Substituted, but not on the call itself — each entry says where instead, so
 * that an entry added to silence a failure has to name something checkable.
 */
const SUBSTITUTED_ELSEWHERE = new Map<string, string>([
  // Handed to formatSince() as a map of unit strings; it substitutes once it
  // knows which unit it picked.
  ["leak_since_minutes", "formatSince()"],
  ["leak_since_hours", "formatSince()"],
  ["leak_since_days", "formatSince()"],
  ["leak_dur_minutes", "formatSince()"],
  ["leak_dur_hours", "formatSince()"],
  ["leak_dur_days", "formatSince()"],
  ["occupancy_minutes", "formatSince()"],
  ["occupancy_hours", "formatSince()"],
  ["occupancy_days", "formatSince()"],
  ["printer_remaining_hm", "the printer card's duration formatter"],
  ["printer_remaining_m", "the printer card's duration formatter"],
  ["appliance_duration_hm", "the appliance card's _durationParts, which splits on the placeholders"],
  ["appliance_duration_m", "the appliance card's _durationParts, which splits on the placeholders"],
  // The replace is chained onto the parenthesised ternary around it, so both
  // branches get it.
  ["climate_overview_subtitle_one", "the .replace on the enclosing ternary"],
  // Goes into a `template` const first, because a configured
  // `status_text_running` may replace it; the const is then substituted.
  ["progress_status_running", "the `template` const one line down"],
  // A configured status_in/status_out may replace them, so they go into a
  // `template` const that fillStatus() then fills.
  ["checkin_status_in", "fillStatus() on the `template` const"],
  ["checkin_status_out", "fillStatus() on the `template` const"],
  // Handed to buildVehicleNotifyAutomation, which fills {name}, {level} and {n}.
  ["vehicle_notify_charge_done", "buildVehicleNotifyAutomation()"],
  ["vehicle_notify_low", "buildVehicleNotifyAutomation()"],
  ["vehicle_notify_unlocked", "buildVehicleNotifyAutomation()"],
  ["vehicle_notify_plug", "buildVehicleNotifyAutomation()"],
  // Handed to availabilityNotifyParts, which fills {geraet} and {minuten} with Jinja.
  ["editor_avail_notify_offline", "availabilityNotifyParts()"],
  ["editor_avail_notify_back_text", "availabilityNotifyParts()"],
  // Handed to energyReportParts, which fills the report's placeholders with Jinja.
  ["editor_usage_notify_message", "energyReportParts()"],
  ["editor_usage_notify_message_solar", "energyReportParts()"],
  // Handed to tariffNotifyParts, which fills {tarif}, {preis}, {bis}, {minuten}.
  ["editor_tariff_notify_now", "tariffNotifyParts()"],
  ["editor_tariff_notify_until", "tariffNotifyParts()"],
  ["editor_tariff_notify_soon", "tariffNotifyParts()"],
  // Handed to dynamicTariffNotifyParts, which fills {n}, {von}, {bis}, {preis}, {minuten}.
  ["editor_dt_notify_now", "dynamicTariffNotifyParts()"],
  ["editor_dt_notify_soon", "dynamicTariffNotifyParts()"],
  // Handed to plantNotifyParts, which fills {pflanze}, {feuchte}, {min}, {stunden}.
  ["editor_plant_notify_text", "plantNotifyParts()"],
  // Handed to airNotifyParts, which fills {room}, {kind}, {limit} and {min}.
  ["editor_air_notify_message", "airNotifyParts()"],
]);

/**
 * Keys whose braces are meant to reach the screen: editor hints that explain a
 * placeholder to the person writing the config.
 */
const LITERAL_BRACES = new Map<string, string>([
  ["editor_progress_status_text_running_helper", "documents {remaining} to the user"],
  ["editor_appliance_notify_start_text_hint", "documents {ende} to the user"],
  ["editor_checkin_status_helper", "documents {duration} and {time} to the user"],
]);

const ALLOWED = new Map([...SUBSTITUTED_ELSEWHERE, ...LITERAL_BRACES]);

function keysWithPlaceholders(): Set<string> {
  const keys = new Set<string>();
  for (const file of ["en", "de"]) {
    for (const m of SOURCES[`./translations/${file}.ts`].matchAll(/^\s{2}([a-z0-9_]+):\s*"((?:[^"\\]|\\.)*)"/gm)) {
      if (/\{[a-z_]+\}/.test(m[2])) keys.add(m[1]);
    }
  }
  return keys;
}

describe("localize placeholders", () => {
  it("finds strings with placeholders at all", () => {
    // Guards the regex above: if the file's shape changes and this finds
    // nothing, the real test below would pass by being empty.
    expect(keysWithPlaceholders().size).toBeGreaterThan(10);
  });

  it("every call site either substitutes its placeholders or is allowed to skip", () => {
    const withPlaceholders = keysWithPlaceholders();
    const unsubstituted: string[] = [];

    for (const [path, src] of Object.entries(SOURCES)) {
      if (path.endsWith(".test.ts")) continue;
      for (const hit of src.matchAll(/_t\("([a-z0-9_]+)"\)/g)) {
        const key = hit[1];
        if (!withPlaceholders.has(key) || ALLOWED.has(key)) continue;
        if (!CHAINED.test(src.slice(hit.index + hit[0].length))) {
          const line = src.slice(0, hit.index).split("\n").length;
          unsubstituted.push(`${path}:${line} — _t("${key}") leaves its braces in`);
        }
      }
    }

    expect(unsubstituted).toEqual([]);
  });

  it("the allow list has no entries for keys that no longer carry placeholders", () => {
    const withPlaceholders = keysWithPlaceholders();
    const stale = [...ALLOWED.keys()].filter((k) => !withPlaceholders.has(k));
    expect(stale).toEqual([]);
  });
});

describe("user translations (window.m3CardsTranslations)", () => {
  const scope = globalThis as { m3CardsTranslations?: unknown };
  const register = (registry: CustomTranslationRegistry | Record<string, unknown>): void => {
    scope.m3CardsTranslations = registry;
  };

  afterEach(() => {
    delete scope.m3CardsTranslations;
  });

  it("without a registry, behaves exactly as the built-in tables", () => {
    expect(localize("energy_weekday_today", "de")).toBe("Heute");
    expect(localize("energy_weekday_today", "de-AT")).toBe("Heute");
    expect(localize("energy_weekday_today", "en")).toBe("Today");
    expect(localize("energy_weekday_today", "es")).toBe("Today");
    expect(localize("energy_weekday_today")).toBe("Today");
  });

  it.each(["uk", "uk-UA", "UK-ua"])("selects Ukrainian for %s", (language) => {
    expect(localize("energy_weekday_today", language)).toBe("Сьогодні");
    expect(localize("editor_entity", language)).toBe("Сутність");
  });

  it("resolves regional and base overrides before built-in Ukrainian", () => {
    register({
      uk: { energy_weekday_today: "Нині", multigraph_summary_mean: "Середнє значення" },
      "uk-UA": { energy_weekday_today: "Цього дня" },
    });
    expect(localize("energy_weekday_today", "uk-UA")).toBe("Цього дня");
    expect(localize("energy_weekday_today", "uk")).toBe("Нині");
    expect(localize("multigraph_summary_mean", "uk-UA")).toBe("Середнє значення");
    expect(localize("editor_entity", "uk-UA")).toBe("Сутність");
  });

  it.each(["nl-BE", "nl-be", "NL-be", "nl", "nl-NL"])("selects Belgian Dutch for %s", (language) => {
    expect(localize("energy_weekday_today", language)).toBe(nlBe.energy_weekday_today);
    expect(localize("editor_entity", language)).toBe(nlBe.editor_entity);
  });

  it("resolves regional and base overrides before built-in Belgian Dutch", () => {
    register({
      nl: { energy_weekday_today: "Heden", multigraph_summary_mean: "Gemiddeld (NL)" },
      "nl-BE": { energy_weekday_today: "Vandaag (custom)" },
    });
    expect(localize("energy_weekday_today", "nl-BE")).toBe("Vandaag (custom)");
    expect(localize("multigraph_summary_mean", "nl-BE")).toBe("Gemiddeld (NL)");
    expect(localize("editor_entity", "nl-BE")).toBe(nlBe.editor_entity);
  });

  it("a partial map overrides its keys and leaves the rest in English", () => {
    register({ es: { energy_weekday_today: "Hoy" } });
    expect(localize("energy_weekday_today", "es")).toBe("Hoy");
    expect(localize("multigraph_summary_mean", "es")).toBe("Average");
    // Other languages are not touched.
    expect(localize("energy_weekday_today", "en")).toBe("Today");
    expect(localize("energy_weekday_today", "de")).toBe("Heute");
  });

  it("keeps placeholders for the call site to fill", () => {
    register({ nl: { energy_subtitle_days: "Laatste {days} dagen" } });
    expect(localize("energy_subtitle_days", "nl").replace("{days}", "7")).toBe("Laatste 7 dagen");
  });

  it("a regional tag falls back to its base language, and the regional map wins where it has a key", () => {
    register({
      nl: { energy_weekday_today: "Vandaag", multigraph_summary_mean: "Gemiddeld" },
      "nl-BE": { multigraph_summary_mean: "Gemiddelde" },
    });
    expect(localize("energy_weekday_today", "nl-BE")).toBe("Vandaag");
    expect(localize("multigraph_summary_mean", "nl-BE")).toBe("Gemiddelde");
    expect(localize("multigraph_summary_mean", "nl")).toBe("Gemiddeld");
  });

  it("a custom German map overrides German, and built-in German still wins over English for the rest", () => {
    register({ de: { energy_weekday_today: "Heut'" } });
    expect(localize("energy_weekday_today", "de")).toBe("Heut'");
    expect(localize("multigraph_summary_mean", "de")).toBe("Durchschnitt");
  });

  it("ignores values that are not strings, and a registry that is not an object", () => {
    register({ es: { energy_weekday_today: 42, multigraph_summary_mean: { text: "Media" }, energy_hour_now: null } });
    expect(localize("energy_weekday_today", "es")).toBe("Today");
    expect(localize("multigraph_summary_mean", "es")).toBe("Average");
    expect(localize("energy_hour_now", "es")).toBe("Now");

    register({ es: "Hoy" });
    expect(localize("energy_weekday_today", "es")).toBe("Today");

    scope.m3CardsTranslations = "es";
    expect(localize("energy_weekday_today", "es")).toBe("Today");
  });

  it("reads the registry at call time, so translations that load after the bundle still apply", () => {
    expect(localize("energy_weekday_today", "es")).toBe("Today");
    register({ es: { energy_weekday_today: "Hoy" } });
    expect(localize("energy_weekday_today", "es")).toBe("Hoy");
  });
});

describe("Ukrainian translation placeholders", () => {
  it("preserves the placeholders used by the English strings", () => {
    const placeholders = /\{[a-z_]+\}|\[\[[a-z_]+\]\]/g;
    const mismatches = (Object.keys(uk) as TranslationKey[]).filter((key) => {
      const english = localize(key, "en").match(placeholders) ?? [];
      const ukrainian = localize(key, "uk").match(placeholders) ?? [];
      return english.sort().join() !== ukrainian.sort().join();
    });
    expect(mismatches).toEqual([]);
  });
});

describe.each([
  { name: "Belgian Dutch", language: "nl-BE", strings: nlBe },
  { name: "European Portuguese", language: "pt-PT", strings: ptPt },
])("$name translation placeholders", ({ language, strings }) => {
  it("preserves the placeholders used by the English strings", () => {
    const placeholders = /\{[a-z_]+\}|\[\[[a-z_]+\]\]/g;
    const mismatches = (Object.keys(strings) as TranslationKey[]).filter((key) => {
      const english = localize(key, "en").match(placeholders) ?? [];
      const localized = localize(key, language).match(placeholders) ?? [];
      return english.sort().join() !== localized.sort().join();
    });
    expect(mismatches).toEqual([]);
  });
});

describe("Polish translation", () => {
  it.each(["pl", "pl-PL", "PL-pl"])("selects Polish for %s", (language) => {
    expect(localize("energy_weekday_today", language)).toBe(pl.energy_weekday_today);
    expect(localize("editor_entity", language)).toBe(pl.editor_entity);
  });

  it("preserves the placeholders and Jinja delimiters used by the English strings", () => {
    const tokens = /\{[a-z_]+\}|\[\[[a-z_]+\]\]|\{\{|\}\}|\{%|%\}/g;
    const mismatches = (Object.keys(pl) as TranslationKey[]).filter((key) => {
      const english = localize(key, "en").match(tokens) ?? [];
      const polish = localize(key, "pl").match(tokens) ?? [];
      return english.sort().join() !== polish.sort().join();
    });
    expect(mismatches).toEqual([]);
  });
});

describe("Chinese translation", () => {
  it.each(["zh", "zh-Hans", "zh-CN", "zh-Hans-CN", "zh-TW", "ZH-cn"])("selects Chinese for %s", (language) => {
    expect(localize("energy_weekday_today", language)).toBe(zh.energy_weekday_today);
    expect(localize("editor_entity", language)).toBe(zh.editor_entity);
  });

  it("every key it defines exists in the English table, so nothing renders as its own key", () => {
    // localize() falls back to the key itself for an unknown one; a typo in
    // the Chinese table would otherwise only show up on screen as e.g.
    // "editor_naem".
    const unknown = (Object.keys(zh) as TranslationKey[]).filter((key) => localize(key, "en") === key);
    expect(unknown).toEqual([]);
  });

  it("preserves the placeholders and Jinja delimiters used by the English strings", () => {
    const tokens = /\{[a-z_]+\}|\[\[[a-z_]+\]\]|\{\{|\}\}|\{%|%\}/g;
    const mismatches = (Object.keys(zh) as TranslationKey[]).filter((key) => {
      const english = localize(key, "en").match(tokens) ?? [];
      const chinese = localize(key, "zh").match(tokens) ?? [];
      return english.sort().join() !== chinese.sort().join();
    });
    expect(mismatches).toEqual([]);
  });
});

describe("French translation", () => {
  it.each(["fr", "fr-FR", "fr-CA", "fr-BE", "fr-CH", "FR-fr"])("selects French for %s", (language) => {
    expect(localize("energy_weekday_today", language)).toBe(fr.energy_weekday_today);
    expect(localize("editor_entity", language)).toBe(fr.editor_entity);
  });

  it("every key it defines exists in the English table, so nothing renders as its own key", () => {
    const unknown = (Object.keys(fr) as TranslationKey[]).filter((key) => localize(key, "en") === key);
    expect(unknown).toEqual([]);
  });

  it("preserves the placeholders and Jinja delimiters used by the English strings", () => {
    const tokens = /\{[a-z_]+\}|\[\[[a-z_]+\]\]|\{\{|\}\}|\{%|%\}/g;
    const mismatches = (Object.keys(fr) as TranslationKey[]).filter((key) => {
      const english = localize(key, "en").match(tokens) ?? [];
      const french = localize(key, "fr").match(tokens) ?? [];
      return english.sort().join() !== french.sort().join();
    });
    expect(mismatches).toEqual([]);
  });
});
