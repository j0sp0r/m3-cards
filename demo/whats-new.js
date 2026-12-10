// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

export const WHATS_NEW = {
  version: "2.17.0",
  date: "2026-12-10",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "The media card holds several players: hold it to switch between them and group them. The cost card subtracts what the export earned, the energy usage card shows each grid meter apart, a room category can follow its own entity, and labels filter every card that gathers entities.",
    de: "Die Medienkarte hält mehrere Player: gedrückt halten, um zwischen ihnen zu wechseln und sie zu koppeln. Die Kostenkarte zieht ab, was die Einspeisung verdient hat, die Verbrauchskarte zeigt jeden Netzzähler einzeln, eine Raumkategorie kann einer eigenen Entität folgen, und Labels filtern jede Karte, die Entitäten sammelt.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 0, features: 14 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("Several players", "Mehrere Player"), [
      { type: "custom:m3-media-card", entity: "media_player.living_room", players: ["media_player.kitchen", "media_player.bedroom", "media_player.living_room_tv"],
        variant: t("players · hold the card, or tap +3", "players · Karte gedrückt halten oder +3 antippen") },
    ]],
    [t("Energy", "Energie"), [
      { type: "custom:m3-cost-card", name: t("Electricity", "Strom"), price_source: "energy_dashboard", export_compensation: true, variant: "export_compensation" },
      { type: "custom:m3-energy-usage-card", period: "week", split_grid: true, sources: { grid_from: ["sensor.energy_day", "sensor.energy_night"] }, collection_key: "new_split", variant: "split_grid" },
    ]],
    [t("Rooms", "Räume"), [
      { type: "custom:m3-room-card", area: "living_room",
        categories: [{ domain: "climate", active_entity: "binary_sensor.living_room_heat_call", active_style: "badge", active_icon: "mdi:fire", active_color: "deep-orange" }, { domain: "light" }, { domain: "media_player" }],
        variant: t("active_entity · active_style: badge", "active_entity · active_style: badge") },
    ]],
    [t("Departures", "Abfahrten"), [
      { type: "custom:m3-departures-card", entity: "sensor.market_square", max: 4, hero_time_format: "both", variant: "hero_time_format: both" },
    ]],
  ],
};
