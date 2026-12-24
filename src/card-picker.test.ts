import { expect, it, vi } from "vitest";
import { germanBadgeDescriptions, germanCardDescriptions } from "./translations/de-card-descriptions";
import { frenchBadgeDescriptions, frenchCardDescriptions } from "./translations/fr-card-descriptions";
import { dutchBeCardDescriptions } from "./translations/nl-be-card-descriptions";
import { polishCardDescriptions } from "./translations/pl-card-descriptions";
import { ukrainianBadgeDescriptions, ukrainianCardDescriptions } from "./translations/uk-card-descriptions";

it("registers localized picker descriptions for M3 cards and badges", { timeout: 20_000 }, async () => {
  const otherCard = { type: "other-card", description: "Another custom card" };
  const otherBadge = { type: "other-badge", description: "Another custom badge" };
  const cards = [otherCard];
  const badges = [otherBadge];
  vi.stubGlobal("window", Object.assign(new EventTarget(), { customCards: cards, customBadges: badges }));
  vi.stubGlobal("customElements", { define: vi.fn(), get: () => undefined });
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

  try {
    await import("./index");
    const m3Cards = cards.filter((card) => card.type.startsWith("m3-"));
    expect(m3Cards.map(({ type }) => type).sort()).toEqual([...ukrainianCardDescriptions.keys()].sort());
    expect(m3Cards.map(({ type }) => type).sort()).toEqual([...dutchBeCardDescriptions.keys()].sort());
    expect(m3Cards.map(({ type }) => type).sort()).toEqual([...polishCardDescriptions.keys()].sort());
    expect(m3Cards.map(({ type }) => type).sort()).toEqual([...frenchCardDescriptions.keys()].sort());
    expect(m3Cards.map(({ type }) => type).sort()).toEqual([...germanCardDescriptions.keys()].sort());

    const root: { hass?: { locale?: { language: string }; language?: string } } = {};
    vi.stubGlobal("document", {
      querySelector: (selector: string) => (selector === "home-assistant" ? root : null),
    });
    const weather = m3Cards.find(({ type }) => type === "m3-weather-card")!;
    const original = weather.description;
    expect(original).toContain("Weather with the hourly course");
    // The fallback is English for every card (#140).
    for (const card of m3Cards) expect(card.description, card.type).not.toMatch(/[äöüß]|\b(und|mit|für|eine?)\b/);
    const badge = badges.find(({ type }) => type === "m3-badge")!;
    const originalBadge = badge.description;
    expect(originalBadge).toContain("Material 3 Expressive badge");

    root.hass = { locale: { language: "uk-UA" }, language: "en" };
    for (const card of m3Cards) {
      expect(card.description, card.type).toBe(ukrainianCardDescriptions.get(card.type));
    }
    expect(otherCard.description).toBe("Another custom card");
    expect(badge.description).toBe(ukrainianBadgeDescriptions.get(badge.type));
    expect(otherBadge.description).toBe("Another custom badge");

    root.hass = { locale: { language: "nl-BE" }, language: "en" };
    for (const card of m3Cards) {
      expect(card.description, card.type).toBe(dutchBeCardDescriptions.get(card.type));
    }
    expect(otherCard.description).toBe("Another custom card");

    root.hass = { locale: { language: "pl" }, language: "en" };
    for (const card of m3Cards) {
      expect(card.description, card.type).toBe(polishCardDescriptions.get(card.type));
    }
    expect(otherCard.description).toBe("Another custom card");

    root.hass = { locale: { language: "fr-FR" }, language: "en" };
    for (const card of m3Cards) {
      expect(card.description, card.type).toBe(frenchCardDescriptions.get(card.type));
    }
    expect(otherCard.description).toBe("Another custom card");
    expect(badge.description).toBe(frenchBadgeDescriptions.get(badge.type));
    expect(otherBadge.description).toBe("Another custom badge");

    root.hass = { locale: { language: "de" }, language: "uk" };
    expect(weather.description).toBe(germanCardDescriptions.get(weather.type));
    expect(badge.description).toBe(germanBadgeDescriptions.get(badge.type));
    root.hass = { locale: { language: "en" }, language: "uk" };
    expect(weather.description).toBe(original);
    expect(badge.description).toBe(originalBadge);
    root.hass = { language: "uk" };
    expect(weather.description).toBe(ukrainianCardDescriptions.get(weather.type));
    root.hass = { language: "nl-BE" };
    expect(weather.description).toBe(dutchBeCardDescriptions.get(weather.type));

    weather.description = "Custom weather description";
    expect(weather.description).toBe("Custom weather description");
  } finally {
    info.mockRestore();
    vi.unstubAllGlobals();
  }
});
