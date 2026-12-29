// The "New" view: what the latest release brought, shown on the pretend home.
//
// Update this with every release. `version` must match package.json — a unit
// test (src/demo-whats-new.test.ts) fails when a release bumps the version and
// this page still shows the release before.

import { AIR, ALERT, IRRIGATION, MOWER, SCENE } from "./configs.js";

export const WHATS_NEW = {
  version: "3.0.0-beta.4",
  date: "2026-12-29",
  /** The release in a sentence or two, for the head of the page. */
  summary: {
    en: "The fourth beta of 3.0 adds no card, but makes them fit better: a text size for every card, long names that slide through, two more layouts for the leak card, and headings with several buttons. Sheets close with the back gesture, waves run at the same speed on every display, and wall tablets have less to do. The nine new cards of beta 3 are below.",
    de: "Die vierte Beta von 3.0 bringt keine neue Karte, macht sie aber passender: eine Schriftgröße für jede Karte, lange Namen, die durchlaufen, zwei weitere Layouts für die Lecksensor-Karte und Überschriften mit mehreren Knöpfen. Fenster schließen mit der Zurück-Geste, Wellen laufen auf jedem Display gleich schnell, und Wandtablets haben weniger zu tun. Die neun neuen Karten aus Beta 3 stehen darunter.",
  },
  /** Counts for the chips beside the summary; a zero hides its chip. */
  counts: { cards: 11, features: 63 },
  /**
   * @param t (en, de) => the text in the demo's language
   * @param nav (view key) => that view's path
   */
  sections: (t) => [
    [t("New in beta 4", "Neu in Beta 4"), [
      { type: "custom:m3-leak-card", auto_discover: true, layout: "list", collapsible: true, valve_entity: "valve.main_water", variant: "layout: list",
        note: t("The leak card with the header of the other cards. Its chevron folds it.", "Die Lecksensor-Karte mit der Kopfzeile der anderen Karten. Der Pfeil klappt sie ein.") },
      { type: "custom:m3-leak-card", auto_discover: true, layout: "grouped", collapsible: true, variant: "layout: grouped",
        note: t("Dry sensors as chips: short, however many you have.", "Trockene Sensoren als Chips: kurz, egal wie viele es sind.") },
      { type: "custom:m3-climate-card", entity: "climate.living_room", font_scale: 1.3, variant: "font_scale: 1.3",
        note: t("Every card has a text size, and a theme can set it for all of them.", "Jede Karte hat eine Schriftgröße, und ein Theme kann sie für alle setzen.") },
      { type: "custom:m3-heading-card", style: "status", title: t("Rooms", "Räume"), icon: "mdi:sofa", variant: "actions",
        actions: [
          { icon: "mdi:window-open-variant", color: "orange", count_entities: ["binary_sensor.bedroom_window", "binary_sensor.terrace_door"], name: t("Windows", "Fenster") },
          { icon: "mdi:lightbulb", color: "amber", count_entities: ["light.living_ceiling", "light.floor_lamp", "light.kitchen"], name: t("Lights", "Lichter") },
        ],
        note: t("Several buttons in a heading, each counting what is on.", "Mehrere Knöpfe in einer Überschrift, und jeder zählt, was an ist.") },
      { type: "custom:m3-battery-card", auto_discover: true, max_visible: 4, long_names: "slide", font_scale: 1.2, variant: "long_names: slide",
        note: t("Names too long for their line slide through.", "Namen, die nicht in die Zeile passen, laufen durch.") },
    ]],
    [t("New cards in beta 3", "Neue Karten in Beta 3"), [
      { ...ALERT, note: t("Official weather warnings: what, how severe, how long, and what to do. Without one, there is no card.", "Amtliche Wetterwarnungen: was, wie schwer, wie lange und was zu tun ist. Ohne Warnung ist die Karte weg.") },
      { ...AIR, note: t("The air of every room, and whether airing helps.", "Die Luft in jedem Raum, und ob Lüften hilft.") },
      { ...SCENE, note: t("Scenes in the colors of their lamps, with an undo.", "Szenen in den Farben ihrer Lampen, mit Rückgängig.") },
      { ...MOWER, note: t("Where the mower is, how far it got, and “do not mow” for as long as you like.", "Wo der Mäher ist, wie weit er kam, und „nicht mähen“, so lange du willst.") },
      { ...IRRIGATION, note: t("Zones one after another; automations close every valve on time.", "Zonen nacheinander; Automationen schließen jedes Ventil rechtzeitig.") },
      { type: "custom:m3-schedule-card", entity: "schedule.living_room_heating", note: t("Home Assistant's schedule helper: drag a time, or tap it to type.", "Der Zeitplan-Helfer von Home Assistant: Zeit ziehen oder antippen und eingeben.") },
      { type: "custom:m3-fan-card", entity: "fan.living_room", note: t("The rotor is the slider's handle and turns as fast as the fan.", "Das Flügelrad ist der Griff des Reglers und dreht so schnell wie der Ventilator.") },
      { type: "custom:m3-active-card", entities: ["light.living_ceiling", "light.floor_lamp", "light.kitchen", { entity: "switch.desk_plug", in_use_above: 10 }, "switch.tv_plug"],
        note: t("Everything that is on right now. Tap to switch it off.", "Alles, was gerade an ist. Antippen schaltet es aus.") },
      { type: "custom:m3-inbox-card", rules: [{ title: t("Bedroom window open", "Schlafzimmerfenster offen"), text: t("It is cold outside, and the heating is on.", "Draußen ist es kalt, und die Heizung läuft."), icon: "mdi:window-open-variant", conditions: [{ entity: "binary_sensor.bedroom_window", state: "on" }] }],
        note: t("Home Assistant's notifications and your own notices. Swipe one away.", "Die Benachrichtigungen von Home Assistant und eigene Hinweise. Zum Entfernen wischen.") },
    ]],
    [t("New options in beta 3", "Neue Optionen in Beta 3"), [
      { type: "custom:m3-remote-card", entity: "remote.living_room_tv", name: "Google TV", navigation: "touchpad", variant: "navigation: touchpad" },
      { type: "custom:m3-multi-graph-card", name: t("Air in the living room", "Luft im Wohnzimmer"), icon: "mdi:molecule-co2", summary: "entity", summary_entity: "sensor.living_room_co2", entities: [{ entity: "sensor.living_room_co2", name: "CO₂" }], states: [{ below: 800, color: "green" }, { below: 1200, color: "orange" }, { color: "red" }], state_coloring: "smooth", variant: "state_coloring: smooth",
        note: t("Each part of the curve in the color of its own value.", "Jedes Stück der Kurve in der Farbe seines Werts.") },
      { type: "custom:m3-plant-card", readings: ["light", "conductivity"], variant: "readings",
        plants: ["fern", "monstera"].map((key) => ({ entity: `sensor.${key}_moisture`, light_min: 1500, light_max: 9000, conductivity_min: 350, conductivity_max: 2000 })) },
      { type: "custom:m3-weather-card", entity: "weather.home", icon_shape: "cookie_6", show_alerts: true, alert_entities: ["sensor.weather_warnings"], collapsible: true, default_collapsed: true, expand_mode: "sheet", variant: "show_alerts · icon_shape · expand_mode: sheet" },
    ]],
    [t("New in beta 2", "Neu in Beta 2"), [
      { type: "custom:m3-energy-card", name: t("Energy", "Energie"), statistic_type: "change", period: "day", days: 7, show_values: true, variant: "entities",
        entities: [
          { entity: "sensor.gas_energy", name: "Gas", color: "#f6c49b" },
          { entity: "sensor.grid_import", name: t("Grid", "Netz"), color: "#a9c7f5" },
          { entity: "sensor.heat_pump_energy", name: t("Heat pump", "Wärmepumpe"), color: "#a6dcc6" },
        ],
        note: t("Several meters in one card, stacked, with their total. Tap a bar for the breakdown.", "Mehrere Zähler in einer Karte, gestapelt, mit ihrer Summe. Tipp einen Balken an für die Aufteilung.") },
      { type: "custom:m3-battery-card", auto_discover: true, max_level: 30, max_visible: 0, variant: "max_level: 30",
        note: t("Only the batteries that need attention.", "Nur die Batterien, um die du dich kümmern musst.") },
      { type: "custom:m3-cover-card", entity: "cover.living_room", positions: [0, 25, 50, 75, 100], variant: "positions" },
      { type: "custom:m3-heading-card", style: "status", title: t("Car", "Auto"), icon: "mdi:car", badge: "sensor.car_battery", badge_position: "right", states: [{ below: 20, color: "red" }, { below: 70, color: "orange" }, { color: "green" }], variant: "states · badge_position: right" },
      { type: "custom:m3-lights-overview-card", view: "entities", brightness_slider: true, use_light_color: true, variant: "use_light_color" },
      { type: "custom:m3-lock-card", entity: "lock.front_door", state_labels: true, variant: "state_labels" },
    ]],
    [t("New card: History", "Neue Karte: Verlauf"), [
      { type: "custom:m3-history-card", entities: ["binary_sensor.front_door", "binary_sensor.terrace_door", "cover.garage_door", { entity: "sensor.washer_state", icon: "mdi:washing-machine" }],
        note: t(
          "New: what was open, on or running, and when. Run a finger along a bar to read all of them at that moment.",
          "Neu: was wann offen, an oder am Laufen war. Fahr mit dem Finger über einen Balken und lies alle zu diesem Zeitpunkt ab.") },
      { type: "custom:m3-detail-card", entity: "sensor.car_battery", show_related: false, details: "hidden",
        states: [{ below: 20, color: "red" }, { below: 70, color: "orange" }, { color: "green" }], variant: "states",
        note: t("The detail card takes its colour from the value, by your own rules.", "Die Detail-Karte nimmt ihre Farbe vom Wert, nach eigenen Regeln.") },
    ]],
    [t("New card: Mini humidifier", "Neue Karte: Luftbefeuchter, klein"), [
      { type: "custom:m3-humidifier-card-mini", entity: "humidifier.bedroom",
        note: t(
          "New: a humidifier or dehumidifier as a tile that matches the mini climate card: on and off, the humidity, and its target between minus and plus. Works with a switch, a number and a sensor too.",
          "Neu: ein Luftbefeuchter oder Entfeuchter als Kachel, passend zur kleinen Klimakarte: an und aus, die Feuchte und der Zielwert zwischen Minus und Plus. Geht auch mit einem Schalter, einer Zahl und einem Sensor.") },
      { type: "custom:m3-climate-card-mini", entity: "climate.living_room", variant: t("beside it: the mini climate card", "daneben: die kleine Klimakarte") },
    ]],
    [t("Opens in a sheet", "Öffnet sich im Sheet"), [
      { type: "custom:m3-humidifier-card", entity: "humidifier.bedroom", size: "row", expand_on_tap: true, expand_mode: "sheet", variant: "size: row · expand_mode: sheet",
        note: t(
          "Tap it: the full card comes up from below, and nothing around it moves. For the humidifier, printer, waste, solar battery, plant and dynamic tariff cards.",
          "Tipp darauf: Die volle Karte kommt von unten, und ringsum bewegt sich nichts. Für die Luftbefeuchter-, Drucker-, Müll-, Solarakku-, Pflanzen- und Strompreiskarte.") },
      { type: "custom:m3-solar-battery-card", name: t("Battery", "Akku"), soc: "sensor.battery_soc", battery_power: "sensor.battery_power", solar_power: "sensor.solar_power", layout: "row", expand_on_tap: true, expand_mode: "sheet", variant: "layout: row · expand_mode: sheet" },
    ]],
    [t("Expressive controls", "Ausdrucksstarke Regler"), [
      { type: "custom:m3-light-card", entity: "light.floor_lamp", wave_style: "expressive_wide", variant: "wave_style: expressive_wide",
        note: t(
          "M3 Expressive's slider for light, cover and media volume, in two sizes.",
          "Der Regler aus M3 Expressive für Licht, Rollladen und Lautstärke, in zwei Größen.") },
      { type: "custom:m3-climate-card", entity: "climate.living_room", mode_buttons: "connected", variant: "mode_buttons: connected" },
      { type: "custom:m3-media-card", entity: "media_player.living_room", volume_only: true, volume_style: "expressive", volume_on_release: true, variant: "volume_style: expressive · volume_on_release" },
    ]],
    [t("Twenty more cards fold", "Zwanzig weitere Karten klappen ein"), [
      { type: "custom:m3-weather-card", entity: "weather.home", collapsible: true, variant: "collapsible",
        note: t(
          "Folded, a card keeps its main reading in the header. It opens and closes on Material 3's springs.",
          "Eingeklappt behält eine Karte ihren wichtigsten Wert im Kopf. Sie öffnet und schließt mit den Federn von Material 3.") },
      { type: "custom:m3-battery-card", auto_discover: true, max_visible: 4, collapsible: true, default_collapsed: true, variant: "collapsible · default_collapsed" },
    ]],
  ],
};

/**
 * Earlier releases, newest first, for the list under the latest one: someone
 * away for a few days sees what they missed. On a release, move the entry
 * above into this list before replacing it.
 */
export const HISTORY = [
  {
    version: "2.20.0",
    date: "2026-12-19",
    counts: { cards: 2, features: 14 },
    summary: {
      en: "Two new cards: one for hourly electricity prices with the cheapest window, one for your plants' soil moisture. The solar battery card gets compact sizes, the group card puts cards side by side, the room card takes categories of your own, and the cards speak French.",
      de: "Zwei neue Karten: eine für stündliche Strompreise mit dem günstigsten Fenster, eine für die Bodenfeuchte deiner Pflanzen. Die Solarakku-Karte bekommt kompakte Größen, die Gruppenkarte stellt Karten nebeneinander, die Raumkarte nimmt eigene Kategorien, und die Karten sprechen Französisch.",
    },
  },
  {
    version: "2.19.0",
    date: "2026-12-16",
    counts: { cards: 1, features: 18 },
    summary: {
      en: "A pet card for feedings, chores, the food stock and smart feeders. The navbar gets a mini player, with a television's remote one swipe from its player. The media card takes buttons of your own, the waste card unfolds on a tap, and the cards speak Simplified Chinese.",
      de: "Eine Haustierkarte für Fütterungen, Aufgaben, den Futtervorrat und smarte Futterautomaten. Die Navbar bekommt einen Mini-Player, die Fernbedienung des Fernsehers liegt einen Wisch neben seinem Player. Die Medienkarte nimmt eigene Knöpfe, die Müllkarte klappt auf Antippen auf, und die Karten sprechen vereinfachtes Chinesisch.",
    },
  },
  {
    version: "2.18.0",
    date: "2026-12-13",
    counts: { cards: 0, features: 15 },
    summary: {
      en: "The printer card can take the appliance card's look, the openings card counts covers, the cover card says since when and takes icon rules and chips. Every card that gathers entities filters by area and floor.",
      de: "Die Druckerkarte kann wie die Gerätekarte aussehen, die Öffnungskarte zählt Rollläden mit, die Rollladenkarte zeigt, seit wann, und bekommt Symbolregeln und Chips. Jede Karte, die Entitäten sammelt, filtert nach Bereich und Etage.",
    },
  },
  {
    version: "2.17.0",
    date: "2026-12-10",
    counts: { cards: 0, features: 14 },
    summary: {
      en: "The media card holds several players: hold it to switch between them and group them. The cost card subtracts what the export earned, the energy usage card shows each grid meter apart, a room category can follow its own entity, and labels filter every card that gathers entities.",
      de: "Die Medienkarte hält mehrere Player: gedrückt halten, um zwischen ihnen zu wechseln und sie zu koppeln. Die Kostenkarte zieht ab, was die Einspeisung verdient hat, die Verbrauchskarte zeigt jeden Netzzähler einzeln, eine Raumkategorie kann einer eigenen Entität folgen, und Labels filtern jede Karte, die Entitäten sammelt.",
    },
  },
  {
    version: "2.16.0",
    date: "2026-12-07",
    counts: { cards: 1, features: 20 },
    summary: {
      en: "Card 66 shows a stop's live departures, the aquarium card is redesigned, and the vacuum comes in four smaller sizes. The media card can play a cassette and send the music to other speakers, the calendar filters and adds events, the energy cards follow the energy dashboard's period, and the battery card shows what is charging.",
      de: "Karte 66 zeigt die Live-Abfahrten einer Haltestelle, die Aquariumkarte ist neu gestaltet, und den Sauger gibt es in vier kleineren Größen. Die Medienkarte spielt eine Kassette und schickt die Musik an andere Lautsprecher, der Kalender filtert und legt Termine an, die Energiekarten folgen dem Zeitraum des Energie-Dashboards, und die Akkukarte zeigt, was gerade lädt.",
    },
  },
  {
    version: "2.15.0",
    date: "2026-12-05",
    counts: { cards: 2, features: 16 },
    summary: {
      en: "Card 64 is the heating at a glance, card 65 the timers of a voice speaker (Home Assistant 2026.12), and there is a badge for the top of a view. A light's tile can be its own brightness slider, sideways or upwards, a media card just a volume control, the vacuum shows how far it has got, and the camera zooms in full screen.",
      de: "Karte 64 zeigt die Heizung auf einen Blick, Karte 65 die Timer eines Sprachlautsprechers (Home Assistant 2026.12), und es gibt ein Badge für den Kopf einer Ansicht. Die Kachel einer Lampe kann ihr eigener Helligkeitsregler sein, seitlich oder nach oben, die Medienkarte nur eine Lautstärkeregelung, der Sauger zeigt, wie weit er ist, und die Kamera zoomt im Vollbild.",
    },
  },
  {
    version: "2.14.0",
    date: "2026-12-01",
    counts: { cards: 1, features: 6 },
    summary: {
      en: "Card 63 is a compact cover card. A camera can open two doors, the weather card colours its icons by the weather and knows night from the sun, the light card can drop its slider handle while off, and the detail card tells how long each state lasted.",
      de: "Karte 63 ist eine kompakte Rollladenkarte. Eine Kamera kann zwei Türen öffnen, die Wetterkarte färbt ihre Symbole nach dem Wetter und kennt die Nacht von der Sonne, die Lichtkarte kann ihren Reglergriff ausblenden, solange sie aus ist, und die Detail-Karte sagt, wie lange jeder Zustand dauerte.",
    },
  },
  {
    version: "2.13.0",
    date: "2026-12-01",
    counts: { cards: 2, features: 12 },
    summary: {
      en: "Locks and doorbells get cards of their own: card 61 is a doorbell without video, card 62 shows door locks — one or several, with a keypad for a code. Cards can now square off and fill with their colour while on, more of them fold, the keypad is M3 Expressive, and the cards speak Polish and European Portuguese.",
      de: "Schlösser und Türklingeln bekommen eigene Karten: Karte 61 ist eine Klingel ohne Video, Karte 62 zeigt Türschlösser — eins oder mehrere, mit Tastenfeld für einen Code. Karten können jetzt eckiger und farbig werden, solange sie an sind, mehr von ihnen klappen ein, das Tastenfeld ist M3 Expressive, und die Karten sprechen Polnisch und europäisches Portugiesisch.",
    },
  },
  {
    version: "2.12.0",
    date: "2026-11-27",
    counts: { cards: 1, features: 9 },
    summary: {
      en: "Cameras and doorbells: card 60 shows any camera, rings with the doorbell and opens the door with a slide or a lock that springs open and shuts again. Bins fit in a row, a tile or a pill, a folded room still shows its sensors, and the cards now speak Dutch as well.",
      de: "Kameras und Türklingeln: Karte 60 zeigt jede Kamera, klingelt mit der Türklingel und öffnet die Tür per Schieber oder mit einem Schloss, das aufspringt und wieder zufällt. Die Müllabfuhr passt in eine Zeile, eine Kachel oder eine Pille, ein eingeklappter Raum zeigt weiter seine Sensoren, und die Karten sprechen jetzt auch Niederländisch.",
    },
  },
  {
    version: "2.11.0",
    date: "2026-11-24",
    counts: { cards: 0, features: 5 },
    summary: {
      en: "Navigation in motion: a tap slides the page over the way a swipe does, and the nav bar's pill can spring or stretch to the new entry, at a pace you set. Ukrainian joins German and English, and this live demo opens with it. Tap an entry in the bars below: all three pills move at once, each its own way, and the page stays.",
      de: "Navigation in Bewegung: Ein Tipp schiebt die Seite herüber wie ein Wischen, und die Pille der Navbar federt oder dehnt sich zum neuen Eintrag, im Tempo deiner Wahl. Ukrainisch kommt zu Deutsch und Englisch dazu, und diese Live-Demo startet mit dem Release. Tipp unten einen Eintrag an: Alle drei Pillen wandern gleichzeitig, jede auf ihre Art, und die Seite bleibt.",
    },
  },
  {
    version: "2.10.0",
    date: "2026-11-23",
    counts: { cards: 1, features: 4 },
    summary: {
      en: "A new card for the home network — the router and every device on it, with the ones that need a look lit up. The detail card draws a second sensor and shows the peaks its curve smooths away; chips go frameless, the weather card takes decimals and a room card can keep to the devices you name.",
      de: "Eine neue Karte fürs Heimnetz — der Router und jedes Gerät darin, auffällige hervorgehoben. Die Detailkarte zeichnet einen zweiten Sensor und zeigt die Spitzen, die ihre Kurve glättet; Chips gehen ohne Rahmen, die Wetterkarte kann Nachkommastellen und eine Raumkarte sich auf genannte Geräte beschränken.",
    },
  },
];
