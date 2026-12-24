/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { NO_DETAIL_CARDS, sheetMayShowLight, supportsDetailMode } from "./appearance-editor";

/**
 * `detail_mode` is offered in every editor whose card can open an entity's
 * details. A card can, when its source reaches the shared door to them —
 * directly, through the action runners, or through chip buttons, which run
 * actions of their own. The list of exceptions is checked against that both
 * ways: an option that does nothing is as wrong as one that is missing.
 */
const CARDS = import.meta.glob(["../m3-*-card.ts", "../m3-climate-card-mini.ts", "../m3-humidifier-card-mini.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// handleAction only opens details when it is handed an entity, its fourth
// argument; a call with three is a configured action and nothing more.
const DETAIL_PATH = /openEntityDetail|handleAction\([^)]*,[^)]*,[^)]*,|runHaAction\(|renderChipButtons|chipButtons/;

describe("detail_mode coverage", () => {
  // A card that extends another card inherits its taps: the system card is
  // the NAS card with a different source, and reads as "never opens details"
  // on its own text alone.
  const reaches = (path: string): boolean => {
    const src = CARDS[path];
    if (DETAIL_PATH.test(src)) return true;
    const parent = src.match(/extends (M3\w+)/)?.[1];
    const from = parent && src.match(new RegExp(`import \\{[^}]*\\b${parent}\\b[^}]*\\} from "\\.\\/([^"]+)"`))?.[1];
    return !!from && `../${from}.ts` in CARDS && reaches(`../${from}.ts`);
  };
  const cards = Object.keys(CARDS).map((path) => ({
    tag: path.replace(/^\.\.\//, "").replace(/\.ts$/, ""),
    reaches: reaches(path),
  }));

  it("finds the cards", () => {
    expect(cards.length).toBeGreaterThan(40);
  });

  it("offers the option exactly where a card can open details", () => {
    const wrong = cards
      .filter(({ tag, reaches }) => tag !== "m3-detail-card" && supportsDetailMode(`custom:${tag}`) !== reaches)
      .map(({ tag, reaches }) => `${tag}: ${reaches ? "opens details, option missing" : "never opens details, option offered"}`);
    expect(wrong).toEqual([]);
  });

  it("lists no card that does not exist", () => {
    const tags = new Set(cards.map((c) => c.tag));
    expect([...NO_DETAIL_CARDS].filter((t) => !tags.has(t))).toEqual([]);
  });

  it("ignores anything that is not one of ours", () => {
    expect(supportsDetailMode("tile")).toBe(false);
    expect(supportsDetailMode(undefined)).toBe(false);
  });
});

describe("sheetMayShowLight (#181)", () => {
  it("hides the light field when the card's entity is not a light", () => {
    expect(sheetMayShowLight({ type: "custom:m3-appliance-card", entity: "sensor.washer_state" } as never)).toBe(false);
    expect(sheetMayShowLight({ type: "custom:m3-button-card", entity: "switch.fan" } as never)).toBe(false);
  });
  it("keeps it for a light, and for cards without an entity of their own", () => {
    expect(sheetMayShowLight({ type: "custom:m3-light-card", entity: "light.desk" } as never)).toBe(true);
    expect(sheetMayShowLight({ type: "custom:m3-room-card" } as never)).toBe(true);
  });
});
