// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

export const WHATS_NEW = {
  version: "2.19.0",
  date: "2026-12-15",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "A pet card for feedings, chores, the food stock and smart feeders. The navbar gets a mini player, with a television's remote one swipe from its player. The media card takes buttons of your own, the waste card unfolds on a tap, and the cards speak Simplified Chinese.",
    de: "Eine Haustierkarte für Fütterungen, Aufgaben, den Futtervorrat und smarte Futterautomaten. Die Navbar bekommt einen Mini-Player, die Fernbedienung des Fernsehers liegt einen Wisch neben seinem Player. Die Medienkarte nimmt eigene Knöpfe, die Müllkarte klappt auf Antippen auf, und die Karten sprechen vereinfachtes Chinesisch.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 1, features: 18 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("New card: Pet", "Neue Karte: Haustier"), [
      { type: "custom:m3-pet-card", pet_type: "cat", name: t("Cats", "Katzen"), pets: ["Minka", "Felix"], feedings_per_day: 2, feeding_entity: "input_datetime.cats_fed",
        tasks: [
          { id: "litter", name: t("Litter box", "Klo"), icon: "mdi:emoticon-poop", type: "ring", entity: "input_datetime.cats_litter" },
          { id: "water", name: t("Water", "Wasser"), icon: "mdi:water-outline", type: "ring", entity: "input_datetime.cats_water" },
          { id: "clean", name: t("Deep clean", "Großreinigung Klo"), icon: "mdi:spray-bottle", type: "interval", interval_days: 42, entity: "input_datetime.cats_clean" },
        ],
        food: { entity: "input_number.cat_food", unit: t("cans", "Dosen"), portion: 1 },
        note: t(
          "New: one card per animal. Tap a feeding to tick it off, Undo puts it back. Daily chores are rings that count down the time left, occasional ones bars that fill toward due. The stock goes down with every feeding and says how long it lasts. In Home Assistant the editor adds a smart feeder, litter box or fountain, sets up the notifications and creates the helpers.",
          "Neu: eine Karte je Tier. Eine Fütterung antippen hakt sie ab, Rückgängig nimmt das zurück. Tägliche Aufgaben sind Ringe, die die Restzeit herunterzählen, gelegentliche Balken, die sich bis zur Fälligkeit füllen. Der Vorrat sinkt mit jeder Fütterung und sagt, wie lange er reicht. In Home Assistant fügt der Editor einen smarten Futterautomaten, ein Klo oder einen Brunnen hinzu, richtet die Benachrichtigungen ein und legt die Helfer an.") },
    ]],
    [t("Media", "Medien"), [
      { type: "custom:m3-media-card", entity: "media_player.living_room", variant: "custom_buttons",
        custom_buttons: [{ icon: "mdi:heart-outline", tap_action: { action: "none" } }],
        note: t(
          "New: custom_buttons, icons with an action of your own beside the playback controls. In the navbar, media_bar shows a mini player above the bar while something plays; a tap opens this card in a sheet, and a television's remote is one swipe away.",
          "Neu: custom_buttons, Symbole mit eigener Aktion neben den Wiedergabeknöpfen. In der Navbar zeigt media_bar einen Mini-Player über der Leiste, solange etwas läuft; Antippen öffnet diese Karte im Sheet, die Fernbedienung des Fernsehers liegt einen Wisch daneben.") },
    ]],
    [t("Household", "Haushalt"), [
      { type: "custom:m3-waste-card", entities: ["sensor.waste_recycling", "sensor.waste_paper", "sensor.waste_organic", "sensor.waste_residual"], layout: "row", expand_on_tap: true, variant: "expand_on_tap",
        note: t(
          "New: a tap opens the compact layout into the full card; a tap on its header folds it back.",
          "Neu: Antippen klappt das kompakte Layout zur vollen Karte auf, ein Tipp auf den Kopf wieder zu.") },
      { type: "custom:m3-humidifier-card", entity: "humidifier.bedroom", wave_style: "flat", variant: "wave_style: flat",
        note: t("New: a flat bar instead of the wave, as on the light card.", "Neu: ein flacher Balken statt der Welle, wie bei der Lichtkarte.") },
      { type: "custom:m3-detail-card", entity: "sensor.living_room_temperature", show_related: false, details: "hidden", variant: t("trend chip", "Trend-Chip"),
        note: t("New: the trend chip names its period, and the age sits under the reading.", "Neu: Der Trend-Chip nennt seinen Zeitraum, das Alter steht unter dem Wert.") },
    ]],
  ],
};
