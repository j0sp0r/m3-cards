// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

export const WHATS_NEW = {
  version: "2.18.0",
  date: "2026-12-13",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "The printer card can take the appliance card's look, the openings card counts covers, the cover card says since when and takes icon rules and chips. Every card that gathers entities filters by area and floor.",
    de: "Die Druckerkarte kann wie die Gerätekarte aussehen, die Öffnungskarte zählt Rollläden mit, die Rollladenkarte zeigt, seit wann, und bekommt Symbolregeln und Chips. Jede Karte, die Entitäten sammelt, filtert nach Bereich und Etage.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 0, features: 15 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("Printer in the appliance look", "Drucker im Gerätelook"), [
      { type: "custom:m3-printer-card", entity: "sensor.printer_status", progress_entity: "sensor.printer_progress", remaining_entity: "sensor.printer_remaining",
        layer_entity: "sensor.printer_layer", total_layers_entity: "sensor.printer_total_layers", job_name_entity: "sensor.printer_job",
        show_temps: false, show_speed: false, show_ams: false, show_details: false, layout: "appliance", show_pause: false, variant: "layout: appliance",
        note: t(
          "New: the printer card can look like the appliance card beside it: the time left large in the header with the end time under it, a flat bar with the percentage. show_pause: false hides the Pause button. The classic look stays the default.",
          "Neu: Die Druckerkarte kann aussehen wie die Gerätekarte daneben: Restzeit groß im Kopf, darunter die Endzeit, ein flacher Balken mit Prozent. show_pause: false blendet den Pause-Knopf aus. Der klassische Look bleibt Standard.") },
    ]],
    [t("Covers", "Rollläden"), [
      { type: "custom:m3-openings-card", include_covers: true, variant: "include_covers",
        note: t(
          "New: the openings card counts covers too: a garage door or a blind counts as open by its position or its state.",
          "Neu: Die Öffnungskarte zählt auch Rollläden und Tore: offen nach Position oder Zustand.") },
      { type: "custom:m3-cover-card", entity: "cover.bedroom", show_since: true, variant: "show_since",
        note: t(
          "New: \"Closed · since 12:00\" in the header. The time if today, the weekday within a week, else the date.",
          "Neu: „Geschlossen · seit 12:00“ im Kopf. Heute die Uhrzeit, innerhalb einer Woche der Wochentag, sonst das Datum.") },
      { type: "custom:m3-cover-card", entity: "cover.living_room", name: t("Living room", "Wohnzimmer"), icon_attribute: "current_position", variant: "icon_states · chips",
        icon_states: [{ above: 50, icon: "mdi:window-shutter-open", color: "#f6c344" }, { icon: "mdi:window-shutter", color: "#5c6bc0" }],
        chips: [
          { entity: "automation.bedroom_shading", name: t("Shading", "Beschattung"), icon: "mdi:robot", tap_action: { action: "toggle" } },
          { entity: "binary_sensor.bedroom_window", name: t("Window", "Fenster"), icon: "mdi:window-open-variant", states: [{ value: "on", label: t("Open", "Offen"), color: "#e57368" }, { label: t("Closed", "Zu") }] },
        ],
        note: t(
          "New: the header icon and its colour follow a state, here the position: yellow above half open, blue below. Chips at the foot show and switch whatever belongs to the cover, the shading automation or a window.",
          "Neu: Symbol und Farbe im Kopf folgen einem Zustand, hier der Position: gelb ab halb offen, darunter blau. Chips am Fuß zeigen und schalten, was zum Rollladen gehört, etwa die Beschattung oder ein Fenster.") },
    ]],
  ],
};
