// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

export const WHATS_NEW = {
  version: "2.20.0",
  date: "2026-12-19",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "Two new cards: one for hourly electricity prices with the cheapest window, one for your plants' soil moisture. The solar battery card gets compact sizes, the group card puts cards side by side, the room card takes categories of your own, and the cards speak French.",
    de: "Zwei neue Karten: eine für stündliche Strompreise mit dem günstigsten Fenster, eine für die Bodenfeuchte deiner Pflanzen. Die Solarakku-Karte bekommt kompakte Größen, die Gruppenkarte stellt Karten nebeneinander, die Raumkarte nimmt eigene Kategorien, und die Karten sprechen Französisch.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 2, features: 14 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("New card: Dynamic tariff", "Neue Karte: Dynamischer Strompreis"), [
      { type: "custom:m3-dynamic-tariff-card", entity: "sensor.electricity_price",
        note: t(
          "New: the price now and how long it lasts, a chart with the cheapest window, the peak and the average, for today, tomorrow or the next 24 hours. Tap a bar for its hour. Reads Tibber, Nord Pool, EPEX Spot or aWATTar, from a sensor or a service. In Home Assistant the editor sets up a notification for when the cheapest window begins.",
          "Neu: der Preis jetzt und wie lange er gilt, ein Diagramm mit dem günstigsten Fenster, der Spitze und dem Schnitt, für heute, morgen oder die nächsten 24 Stunden. Ein Balken antippen zeigt seine Stunde. Liest Tibber, Nord Pool, EPEX Spot oder aWATTar, aus einem Sensor oder einem Dienst. In Home Assistant richtet der Editor eine Benachrichtigung ein, wenn das günstigste Fenster beginnt.") },
    ]],
    [t("New card: Plants", "Neue Karte: Pflanzen"), [
      { type: "custom:m3-plant-card", auto_discover: true, max_visible: 6,
        plants: [
          { entity: "sensor.calathea_moisture", threshold: 40 },
          { entity: "sensor.fern_moisture", threshold: 35 },
          { entity: "sensor.tomatoes_moisture", valve: "valve.tomatoes_drip" },
          { entity: "sensor.lemon_moisture", valve: "valve.lemon_drip" },
        ],
        note: t(
          "New: every plant's soil moisture, the thirstiest on top, with how long it has been dry. A plant on a valve gets a water button. The editor finds the moisture sensors and sets up a notification for plants dry too long.",
          "Neu: die Bodenfeuchte jeder Pflanze, die durstigste oben, mit der Dauer, seit sie trocken ist. Eine Pflanze an einem Ventil bekommt einen Gießknopf. Der Editor findet die Feuchtesensoren und richtet eine Benachrichtigung für zu lange trockene Pflanzen ein.") },
      { type: "custom:m3-plant-card", auto_discover: true, group_by: "area", sort: "area", layout: "row", expand_on_tap: true, variant: t("compact, by room", "kompakt, nach Raum"),
        plants: [
          { entity: "sensor.calathea_moisture", threshold: 40 },
          { entity: "sensor.fern_moisture", threshold: 35 },
          { entity: "sensor.tomatoes_moisture", valve: "valve.tomatoes_drip" },
          { entity: "sensor.lemon_moisture", valve: "valve.lemon_drip" },
        ],
        note: t(
          "Compact as a row, tile or pill; a tap opens the full card in place, grouped by room.",
          "Kompakt als Zeile, Kachel oder Pille; Antippen öffnet die volle Karte an Ort und Stelle, nach Raum gruppiert.") },
    ]],
    [t("Other cards", "Weitere Karten"), [
      { type: "custom:m3-group-card", columns: 2, variant: "columns: 2",
        cards: [
          { type: "custom:m3-solar-battery-card", name: t("Battery", "Akku"), soc: "sensor.battery_soc", battery_power: "sensor.battery_power", solar_power: "sensor.solar_power", layout: "tile", expand_on_tap: true },
          { type: "custom:m3-dynamic-tariff-card", entity: "sensor.electricity_price", layout: "tile" },
        ],
        note: t(
          "New: the group card's columns puts cards side by side. Here the solar battery card's new compact tile, which opens into the full card on a tap, beside the tariff card's.",
          "Neu: columns stellt in der Gruppenkarte Karten nebeneinander. Hier die neue kompakte Kachel der Solarakku-Karte, die auf Antippen zur vollen Karte aufklappt, neben der der Strompreiskarte.") },
    ]],
  ],
};
