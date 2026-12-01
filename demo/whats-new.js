// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

export const WHATS_NEW = {
  version: "2.14.0",
  date: "2026-12-01",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "Card 63 is a compact cover card. A camera can open two doors, the weather card colours its icons by the weather and knows night from the sun, the light card can drop its slider handle while off, and the detail card tells how long each state lasted.",
    de: "Karte 63 ist eine kompakte Rollladenkarte. Eine Kamera kann zwei Türen öffnen, die Wetterkarte färbt ihre Symbole nach dem Wetter und kennt die Nacht von der Sonne, die Lichtkarte kann ihren Reglergriff ausblenden, solange sie aus ist, und die Detail-Karte sagt, wie lange jeder Zustand dauerte.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 1, features: 6 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("Cover card mini", "Rollladenkarte Mini"), [
      { type: "custom:m3-cover-card-mini", entity: "cover.living_room", variant: t("card 63 · thanks to @luisfmelo", "Karte 63 · danke an @luisfmelo") },
      { type: "custom:m3-cover-card", entity: "cover.living_room", variant: t("the full one, for comparison", "die große, zum Vergleich") },
    ]],
    [t("Two doors on one camera", "Zwei Türen an einer Kamera"), [
      { type: "custom:m3-camera-card", variant: t("door_action as a list", "door_action als Liste"), cameras: [{
        camera: "camera.driveway", name: t("Driveway", "Einfahrt"), icon: "mdi:car-outline", motion: "binary_sensor.driveway_motion",
        door_action: [
          { name: t("Gate", "Tor"), icon: "mdi:gate", tap_action: { action: "perform-action", perform_action: "button.press", target: { entity_id: "button.driveway_gate" } } },
          { name: t("Wicket gate", "Gartentür"), icon: "mdi:gate-open", confirmation: false, feedback_entity: "lock.garden_gate", tap_action: { action: "perform-action", perform_action: "lock.open", target: { entity_id: "lock.garden_gate" } } },
        ],
      }] },
    ]],
    [t("Weather in its colours", "Wetter in seinen Farben"), [
      { type: "custom:m3-weather-card", entity: "weather.home", condition_colors: true, variant: "condition_colors" },
    ]],
    [t("How long it lasted", "Wie lange es dauerte"), [
      { type: "custom:m3-detail-card", entity: "binary_sensor.front_door", show_related: false, variant: t("hover or tap the bar", "über den Balken fahren oder tippen") },
    ]],
    [t("Quieter when off", "Ruhiger, wenn aus"), [
      { type: "custom:m3-light-card", entity: "light.hallway", hide_handle_when_off: true, variant: "hide_handle_when_off" },
      { type: "custom:m3-humidifier-card", entity: "humidifier.bathroom", variant: t("no modes: Off and On", "ohne Modi: Aus und An") },
    ]],
  ],
};
