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
        variant: "players",
        note: t(
          "New: one card for every speaker. Hold the card or tap \"+3\" beside the room's name: a menu lists the other players, and picking one shows it here. The + on a row groups that speaker with this one so both play the same; the slider at the bottom sets the whole group's volume. Until you pick one, the card follows whichever plays.",
          "Neu: eine Karte für alle Lautsprecher. Karte gedrückt halten oder „+3“ neben dem Raumnamen antippen: Ein Menü zeigt die anderen Player, und wer gewählt wird, erscheint hier. Das + in einer Zeile koppelt den Lautsprecher mit diesem, beide spielen dann dasselbe; der Regler unten stellt die Lautstärke der ganzen Gruppe. Solange nichts gewählt ist, folgt die Karte dem, der gerade spielt.") },
    ]],
    [t("Energy", "Energie"), [
      { type: "custom:m3-cost-card", name: t("Electricity", "Strom"), price_source: "energy_dashboard", export_compensation: true, variant: "export_compensation",
        note: t(
          "New: what the solar export earned comes off the cost, so the amount is the net, as in Home Assistant's energy dashboard. The line under it shows both parts. Before, the card only counted what the import cost.",
          "Neu: Was die Einspeisung verdient hat, wird von den Kosten abgezogen; der Betrag ist also netto, wie im Energie-Dashboard von Home Assistant. Die Zeile darunter zeigt beide Teile. Bisher zählte die Karte nur, was der Bezug kostet.") },
      { type: "custom:m3-energy-usage-card", period: "week", split_grid: true, sources: { grid_from: ["sensor.energy_day", "sensor.energy_night"] }, collection_key: "new_split", variant: "split_grid",
        note: t(
          "New: with several grid meters, such as day and night tariff or a heat pump on its own meter, each gets its own row in the table instead of one \"Grid\" row.",
          "Neu: Bei mehreren Netzzählern, etwa Tag- und Nachtstrom oder einer Wärmepumpe mit eigenem Zähler, bekommt jeder eine eigene Zeile in der Tabelle statt einer Zeile „Netz“.") },
    ]],
    [t("Rooms", "Räume"), [
      { type: "custom:m3-room-card", area: "living_room",
        categories: [{ domain: "climate", active_entity: "binary_sensor.living_room_heat_call", active_style: "badge", active_icon: "mdi:fire", active_color: "deep-orange" }, { domain: "light" }, { domain: "media_player" }],
        variant: "active_entity · active_style: badge",
        note: t(
          "New: a category can decide by an entity of its own when it counts as active. Here the heating tile follows the heat call instead of the thermostat's mode, and shows it as a small flame badge instead of a coloured tile.",
          "Neu: Eine Kategorie kann über eine eigene Entität entscheiden, wann sie aktiv ist. Hier folgt die Heizungskachel der Heizanforderung statt dem Modus des Thermostats und zeigt das als kleines Flammen-Abzeichen statt als eingefärbte Kachel.") },
    ]],
    [t("Label filters", "Label-Filter"), [
      { type: "custom:m3-battery-card", auto_discover: true, include_label: ["water"], variant: "include_label: water",
        note: t(
          "New in many more cards: filter what a card finds by label, to keep things in or out. The three leak sensors carry the label \"water\" on their device, so this battery card lists only them. Battery, openings, power list, presence, updates, leak, occupancy, top consumers and room cards all take it.",
          "Neu in vielen weiteren Karten: Was eine Karte findet, lässt sich per Label ein- oder ausschließen. Die drei Wassermelder tragen am Gerät das Label „water“, deshalb zeigt diese Akkukarte nur sie. Das geht jetzt in Akku, Öffnungen, Leistungsliste, Anwesenheit, Updates, Wassermelder, Belegung, Top-Verbraucher und Raumkarte.") },
    ]],
    [t("Departures", "Abfahrten"), [
      { type: "custom:m3-departures-card", entity: "sensor.market_square", max: 4, hero_time_format: "both", variant: "hero_time_format: both",
        note: t(
          "New: the next departure on top shows the clock time beside the minutes. All clock times now follow the profile's 12/24-hour setting.",
          "Neu: Die nächste Abfahrt oben zeigt neben den Minuten auch die Uhrzeit. Alle Uhrzeiten folgen jetzt der 12/24-Stunden-Einstellung des Profils.") },
    ]],
    [t("Folding and compact", "Einklappen und kompakt"), [
      { type: "custom:m3-climate-overview-card", auto_discover: true, collapsible: true, variant: "collapsible",
        note: t(
          "New: the climate overview folds like the lights overview. Tap the header; folded, the average temperature stays.",
          "Neu: Die Klima-Übersicht klappt ein wie die Licht-Übersicht. Kopfzeile antippen; eingeklappt bleibt die Durchschnittstemperatur stehen.") },
      { type: "custom:m3-calendar-card", entities: [{ entity: "calendar.family", label: "mdi:home-heart" }, { entity: "calendar.school", label: "🎒" }], all_day_style: "compact", variant: "all_day_style: compact",
        note: t(
          "New: all-day events as slim rows, about half as tall.",
          "Neu: Ganztägige Termine als schmale Zeilen, etwa halb so hoch.") },
    ]],
  ],
};
