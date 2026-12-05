// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

export const WHATS_NEW = {
  version: "2.15.0",
  date: "2026-12-05",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "Card 64 is the heating at a glance, card 65 the timers of a voice speaker (Home Assistant 2026.12), and there is a badge for the top of a view. A light's tile can be its own brightness slider, sideways or upwards, a media card just a volume control, the vacuum shows how far it has got, and the camera zooms in full screen.",
    de: "Karte 64 zeigt die Heizung auf einen Blick, Karte 65 die Timer eines Sprachlautsprechers (Home Assistant 2026.12), und es gibt ein Badge für den Kopf einer Ansicht. Die Kachel einer Lampe kann ihr eigener Helligkeitsregler sein, seitlich oder nach oben, die Medienkarte nur eine Lautstärkeregelung, der Sauger zeigt, wie weit er ist, und die Kamera zoomt im Vollbild.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 2, features: 16 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("Heating", "Heizung"), [
      { type: "custom:m3-heating-card", entities: ["climate.living_room", "climate.bedroom", "climate.kids_room", "climate.office"], variant: t("card 64 · hold, then drag", "Karte 64 · halten, dann ziehen") },
      { type: "custom:m3-heating-card", entities: ["climate.living_room", "climate.bedroom", "climate.kids_room", "climate.office"], color_by_temperature: true, show_humidity: true, variant: "color_by_temperature · show_humidity" },
      { type: "custom:m3-heating-card", entities: ["climate.living_room", "climate.bedroom", "climate.kids_room", "climate.office"], collapsible: true, default_collapsed: true, variant: t("collapsible · tap the arrow", "collapsible · Pfeil antippen") },
      { type: "custom:m3-heating-card", entity: "climate.kids_room", variant: t("one tile on its own", "eine Kachel allein") },
    ]],
    [t("Timers", "Timer"), [
      { type: "custom:m3-timer-card", entity: "timer_list.kitchen", variant: t("card 65 · timer_list", "Karte 65 · timer_list") },
    ]],
    [t("Badges", "Badges"), [
      { type: "custom:m3-badge", entity: "sensor.outdoor_temperature", variant: "m3-badge" },
      { type: "custom:m3-badge", entity: "light.living_ceiling", tap_action: { action: "toggle" }, variant: t("on: the well fills", "an: die Mulde füllt sich") },
      { type: "custom:m3-badge", entity: "lock.front_door", variant: "lock" },
    ]],
    [t("Brightness by finger", "Helligkeit mit dem Finger"), [
      { type: "custom:m3-lights-overview-card", auto_discover: true, view: "entities", brightness_slider: true, variant: t("brightness_slider · tap or drag", "brightness_slider · tippen oder ziehen") },
      { type: "custom:m3-lights-overview-card", auto_discover: true, view: "entities", brightness_slider: true, slider_direction: "vertical", collapsible: true, include_area: ["living_room", "kitchen"], variant: t("slider_direction: vertical · hold, then drag · collapsible", "slider_direction: vertical · halten, dann ziehen · collapsible") },
      { type: "custom:m3-light-card", entity: "light.floor_lamp", update_on_release: true, variant: "update_on_release" },
    ]],
    [t("How far it has got", "Wie weit es ist"), [
      { type: "custom:m3-vacuum-card", entity: "vacuum.robo", show_progress: true, area_entity: "sensor.robo_cleaning_area", progress_area: 64, variant: "show_progress · progress_area: 64" },
      { type: "custom:m3-media-card", entity: "media_player.living_room", volume_only: true, icon: "mdi:speaker", variant: "volume_only" },
    ]],
  ],
};
