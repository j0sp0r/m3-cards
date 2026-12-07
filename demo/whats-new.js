// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

const AQUARIUM = {
  type: "custom:m3-aquarium-card", name: "Aquarium",
  water_temperature_entity: "sensor.aquarium_temperature", target: 25.5, tolerance: 0.8,
  light_day: { entity: "switch.aquarium_light" }, light_night: { entity: "switch.aquarium_moonlight" },
  pump: { entity: "switch.aquarium_pump" }, heater: { entity: "switch.aquarium_heater" }, co2: { entity: "switch.aquarium_co2" },
  heater_power_entity: "sensor.aquarium_heater_power", ph_entity: "sensor.aquarium_ph",
  schedule: [{ type: "day", from: "09:00", to: "20:30" }, { type: "night", from: "20:30", to: "23:00" }, { type: "co2", from: "08:00", to: "19:30" }],
  feeding_entity: "input_datetime.aquarium_fed", feeding_due_time: "09:00:00",
  cleaning_entity: "input_datetime.aquarium_cleaned", cleaning_interval: 7,
};

export const WHATS_NEW = {
  version: "2.16.0",
  date: "2026-12-07",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "Card 66 shows a stop's live departures, the aquarium card is redesigned, and the vacuum comes in four smaller sizes. The media card can play a cassette and send the music to other speakers, the calendar filters and adds events, the energy cards follow the energy dashboard's period, and the battery card shows what is charging.",
    de: "Karte 66 zeigt die Live-Abfahrten einer Haltestelle, die Aquariumkarte ist neu gestaltet, und den Sauger gibt es in vier kleineren Größen. Die Medienkarte spielt eine Kassette und schickt die Musik an andere Lautsprecher, der Kalender filtert und legt Termine an, die Energiekarten folgen dem Zeitraum des Energie-Dashboards, und die Akkukarte zeigt, was gerade lädt.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 1, features: 20 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("Departures", "Abfahrten"), [
      { type: "custom:m3-departures-card", entity: "sensor.market_square", max: 5, variant: t("card 66", "Karte 66") },
      { type: "custom:m3-departures-card", entity: "sensor.central_station", layout: "grouped", variant: "layout: grouped" },
    ]],
    [t("Aquarium, redesigned", "Aquarium, neu gestaltet"), [
      { ...AQUARIUM, variant: t("one accent, every fact once", "ein Akzent, jede Angabe einmal") },
    ]],
    [t("Vacuum in four sizes", "Sauger in vier Größen"), [
      { type: "custom:m3-vacuum-card", entity: "vacuum.robo", layout: "row", variant: "layout: row" },
      { type: "custom:m3-vacuum-card", entity: "vacuum.robo", layout: "medium", variant: "layout: medium" },
      { type: "custom:m3-vacuum-card", entity: "vacuum.robo", layout: "tile", variant: "layout: tile" },
      { type: "custom:m3-vacuum-card", entity: "vacuum.robo", layout: "compact", variant: "layout: compact" },
    ]],
    [t("Music", "Musik"), [
      { type: "custom:m3-media-card", entity: "media_player.living_room", style: "cassette", year: 1994, variant: "style: cassette" },
      { type: "custom:m3-media-card", entity: "media_player.living_room", output_players: ["media_player.living_room_tv"], artwork_action: "output", variant: t("output_players · tap the cover", "output_players · Cover antippen") },
    ]],
    [t("Calendar", "Kalender"), [
      { type: "custom:m3-calendar-card", entities: [{ entity: "calendar.family", label: "mdi:home-heart" }, { entity: "calendar.school", label: "🎒" }], show_calendar_filter: true, variant: t("label · show_calendar_filter · tap a chip", "label · show_calendar_filter · Chip antippen") },
    ]],
    [t("Headings", "Überschriften"), [
      { type: "custom:m3-heading-card", style: "card", title: t("Living room", "Wohnzimmer"), icon: "mdi:sofa", variant: "style: card" },
    ]],
  ],
};
