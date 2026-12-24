import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TemplateResult } from "lit";
import type { HomeAssistant, M3RoomCardConfig, RoomCategoryConfig } from "./types";
import { ROOM_CATEGORIES } from "./const";

interface PickerCategory {
  domain: string;
  name: string;
  icon: string;
  color: string;
  def: (typeof ROOM_CATEGORIES)[number];
  entities: string[];
  live: string[];
  active: boolean;
  activeCount: number;
  activeStyle: string;
  badge: string;
  override?: RoomCategoryConfig;
}

interface RoomInternals {
  _config: M3RoomCardConfig;
  _sheet?: string;
  _held: boolean;
  _pickerMode(category: PickerCategory): string;
  _onTileClick(category: PickerCategory, event: Event): void;
  _toggleCategory: ReturnType<typeof vi.fn>;
  _toggleOne: ReturnType<typeof vi.fn>;
  _renderPickerContent(category: PickerCategory, dialog: boolean): TemplateResult;
  updated(): void;
  _renderTile(category: PickerCategory): TemplateResult;
  _renderSheet(categories: PickerCategory[], animated: boolean): TemplateResult;
}

let prototype: object;
let editorPrototype: object;

beforeAll(async () => {
  vi.stubGlobal("window", { clearTimeout, setTimeout });
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    prototype = (await import("./m3-room-card")).M3RoomCard.prototype;
    editorPrototype = (await import("./m3-room-card-editor")).M3RoomCardEditor.prototype;
  } finally {
    info.mockRestore();
  }
});
afterAll(() => vi.unstubAllGlobals());

function fixture(config: Partial<M3RoomCardConfig> = {}, override?: RoomCategoryConfig) {
  // The card's real handlers and templates, without a DOM in Vitest's Node run.
  const card = Object.create(prototype) as RoomInternals;
  Object.defineProperty(card, "requestUpdate", { value: vi.fn() });
  Object.defineProperty(card, "_config", {
    value: { type: "custom:m3-room-card", area: "living_room", ...config }, writable: true,
  });
  const category: PickerCategory = {
    domain: "light", name: "Lights", icon: "mdi:lightbulb", color: "#ffc107",
    def: ROOM_CATEGORIES.find((c) => c.domain === "light")!,
    entities: ["light.one", "light.two"], live: ["light.one", "light.two"],
    active: false, activeCount: 0, activeStyle: "tint", badge: "0/2", override,
  };
  Object.defineProperty(card, "hass", { value: {
    states: {
      "light.one": { entity_id: "light.one", state: "off", attributes: { friendly_name: "One" } },
      "light.two": { entity_id: "light.two", state: "off", attributes: { friendly_name: "Two" } },
    },
  } as unknown as HomeAssistant });
  card._toggleCategory = vi.fn();
  card._toggleOne = vi.fn();
  return { card, category };
}

function event(): Event {
  return { stopPropagation: vi.fn(), currentTarget: {} } as unknown as Event;
}

// A Lit event binding's value follows the template string containing its name.
function keyHandler(template: TemplateResult): (event: KeyboardEvent) => void {
  const index = template.strings.findIndex((s) => s.includes("@keydown="));
  return template.values[index] as (event: KeyboardEvent) => void;
}

describe("room category picker", () => {
  it.each([
    [undefined, undefined, "inline"],
    ["inline", undefined, "inline"],
    ["dialog", undefined, "dialog"],
    [undefined, "dialog", "dialog"],
    ["inline", "dialog", "dialog"],
    ["dialog", "inline", "inline"],
  ] as const)("resolves card %s and category %s to %s", (general, own, expected) => {
    const { card, category } = fixture({ category_picker_mode: general }, {
      domain: "light", category_picker_mode: own,
    });
    expect(card._pickerMode(category)).toBe(expected);
  });

  it.each(["inline", "dialog"] as const)("opens the %s picker without switching devices", (mode) => {
    const { card, category } = fixture({ category_picker_mode: mode });
    card._onTileClick(category, event());
    expect(card._sheet).toBe("light");
    expect(card._toggleCategory).not.toHaveBeenCalled();
    const rendered = card._renderSheet([category], false);
    expect(rendered.strings.join("").includes("<m3-room-category-sheet")).toBe(mode === "dialog");
  });

  it.each(["Enter", " "])("opens the picker from the tile with %s", (key) => {
    const { card, category } = fixture({ category_picker_mode: "dialog" });
    const preventDefault = vi.fn();
    keyHandler(card._renderTile(category))({ ...event(), key, preventDefault } as unknown as KeyboardEvent);
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(card._sheet).toBe("light");
    expect(card._toggleCategory).not.toHaveBeenCalled();
  });

  it("opens the inline picker by keyboard, as a tap does", () => {
    const { card, category } = fixture();
    keyHandler(card._renderTile(category))({
      key: "Enter", preventDefault: vi.fn(), stopPropagation: vi.fn(),
    } as unknown as KeyboardEvent);
    expect(card._toggleCategory).not.toHaveBeenCalled();
    expect(card._sheet).toBe("light");
  });

  it.each(["Enter", " "])("keeps %s on the info button available to native keyboard activation", (key) => {
    const { card, category } = fixture({ category_picker_mode: "dialog" });
    const rows = card._renderPickerContent(category, true).values.find(Array.isArray) as TemplateResult[];
    const handler = keyHandler(rows[0]);
    const row = {};
    const preventDefault = vi.fn();
    handler({ key, target: {}, currentTarget: row, preventDefault } as unknown as KeyboardEvent);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(card._toggleOne).not.toHaveBeenCalled();
    handler({ key, target: row, currentTarget: row, preventDefault } as unknown as KeyboardEvent);
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(card._toggleOne).toHaveBeenCalledWith(category, "light.one");
  });

  it("opens a newly rendered dialog once and preserves it on live updates", () => {
    const { card } = fixture({ category_picker_mode: "dialog" });
    const picker = { open: vi.fn() };
    Object.defineProperty(card, "renderRoot", { value: { querySelector: () => picker } });
    card._sheet = "light";
    card.updated();
    card.updated();
    expect(picker.open).toHaveBeenCalledOnce();
    expect(picker.open).toHaveBeenCalledWith(card);
  });

  it("keeps category_tap: toggle and explicit tile actions", () => {
    for (const { card, category } of [
      fixture({ category_picker_mode: "dialog", category_tap: "toggle" }),
      fixture({ category_picker_mode: "dialog" }, { domain: "light", tap_action: { action: "none" } }),
    ]) {
      card._onTileClick(category, event());
      expect(card._sheet).toBeUndefined();
      expect(card._toggleCategory).toHaveBeenCalledWith(category);
    }
  });

  it("keeps a single reachable device and non-toggle categories on their existing route", () => {
    const { card, category } = fixture({ category_picker_mode: "dialog" });
    category.live = ["light.one"];
    card._onTileClick(category, event());
    expect(card._sheet).toBeUndefined();
    expect(card._toggleCategory).toHaveBeenCalledWith(category);
    category.live = category.entities;
    category.def = ROOM_CATEGORIES.find((c) => c.domain === "lock")!;
    card._onTileClick(category, event());
    expect(card._sheet).toBeUndefined();
  });

  it("does not open a picker after a hold already opened details", () => {
    const { card, category } = fixture({ category_picker_mode: "dialog" });
    card._held = true;
    card._onTileClick(category, event());
    expect(card._sheet).toBeUndefined();
    expect(card._toggleCategory).not.toHaveBeenCalled();
  });
});

interface EditorInternals {
  _config: M3RoomCardConfig;
  _emit: ReturnType<typeof vi.fn>;
  _categoryValueChanged(domain: string, event: CustomEvent): void;
}

describe("room picker editor", () => {
  it.each(["inline", "dialog", "inherit"])("stores category mode %s with inheritance preserved", (mode) => {
    const editor = Object.create(editorPrototype) as EditorInternals;
    Object.defineProperty(editor, "_config", { value: {
      type: "custom:m3-room-card", area: "living_room", category_picker_mode: "dialog",
      categories: [{ domain: "light", category_picker_mode: "inline", name: "My lights" }],
    } });
    editor._emit = vi.fn();
    editor._categoryValueChanged("light", { detail: { value: {
      tile_name: "My lights", category_picker_mode: mode,
    } } } as CustomEvent);
    const emitted = editor._emit.mock.calls[0][0] as M3RoomCardConfig;
    expect(emitted.category_picker_mode).toBe("dialog");
    expect(emitted.categories?.[0].name).toBe("My lights");
    if (mode === "inherit") expect(emitted.categories?.[0]).not.toHaveProperty("category_picker_mode");
    else expect(emitted.categories?.[0].category_picker_mode).toBe(mode);
  });
});
