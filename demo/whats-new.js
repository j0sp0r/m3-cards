// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

export const WHATS_NEW = {
  version: "2.13.0",
  date: "2026-12-01",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "Locks and doorbells get cards of their own: card 61 is a doorbell without video, card 62 shows door locks — one or several, with a keypad for a code. Cards can now square off and fill with their colour while on, more of them fold, the keypad is M3 Expressive, and the cards speak Polish and European Portuguese.",
    de: "Schlösser und Türklingeln bekommen eigene Karten: Karte 61 ist eine Klingel ohne Video, Karte 62 zeigt Türschlösser — eins oder mehrere, mit Tastenfeld für einen Code. Karten können jetzt eckiger und farbig werden, solange sie an sind, mehr von ihnen klappen ein, das Tastenfeld ist M3 Expressive, und die Karten sprechen Polnisch und europäisches Portugiesisch.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 2, features: 12 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => {
    const locks = [
      { entity: "lock.front_door", battery: "sensor.front_door_battery" },
      { entity: "lock.patio_door", battery: "sensor.patio_door_battery" },
      { entity: "lock.garden_gate", icon: "mdi:gate" },
    ];
    return [
      [t("Locks", "Schlösser"), [
        { type: "custom:m3-lock-card", name: t("Doors", "Türen"), entities: locks, variant: t("several locks · the patio door wants a code (any four digits)", "mehrere Schlösser · die Terrassentür will einen Code (vier beliebige Ziffern)") },
        { type: "custom:m3-lock-card", entity: "lock.garden_gate", variant: t("one lock · open asks twice", "ein Schloss · Öffnen fragt nach") },
      ]],
      [t("A doorbell without video", "Klingel ohne Video"), [
        { type: "custom:m3-doorbell-card", name: t("Front door", "Haustür"), doorbell: "event.front_door_ding", door: "lock.front_door", variant: "door: lock.front_door" },
      ]],
      [t("Shape and colour by state", "Form und Farbe nach Zustand"), [
        { type: "custom:m3-climate-card-mini", entity: "climate.living_room", shape_by_state: true, active_fill: true, variant: "shape_by_state · active_fill" },
        { type: "custom:m3-climate-card-mini", entity: "climate.bedroom", shape_by_state: true, power_fill: "solid", variant: "power_fill: solid" },
        { type: "custom:m3-media-card", entity: "media_player.living_room", shape_by_state: true, active_fill: true, variant: "shape_by_state · active_fill" },
      ]],
      [t("More cards fold", "Mehr Karten klappen ein"), [
        { type: "custom:m3-climate-card", entity: "climate.office", style: "expressive", collapsible: true, variant: "collapsible" },
        { type: "custom:m3-vacuum-card", entity: "vacuum.robo", collapsible: true, fold_when_idle: true, variant: "fold_when_idle" },
      ]],
      [t("A clock on the weather", "Uhr auf dem Wetter"), [
        { type: "custom:m3-weather-card", entity: "weather.home", show_clock: true, variant: "show_clock" },
      ]],
    ];
  },
};
