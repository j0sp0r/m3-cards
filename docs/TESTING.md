# Test-Matrix

Manuelle QA-Checkliste für die M3-Card-Suite. Es gibt keine automatisierten UI-Tests
(Lit-Komponenten mit `hass`/WebSocket-Abhängigkeiten lassen sich nur mit
unverhältnismäßigem Aufwand sinnvoll unit-testen) — vor jedem Release wird stattdessen
diese Liste live in einer echten Home-Assistant-Instanz durchgegangen.

`npx tsc --noEmit` und `npm run build` müssen davor beide sauber durchlaufen; das
ersetzt aber keinen manuellen Durchlauf, da beide nichts über Laufzeitverhalten,
WebSocket-Antworten oder visuelles Rendering aussagen.

## Kontrastprüfung

Zwei Prüfungen, die nicht am Auge hängen:

**`npm run test:contrast`** — Unit-Test für `src/shared/contrast.ts`. Reine
Funktionen ohne DOM, deshalb die einzige Ausnahme von „keine automatisierten
Tests". Prüft, dass jede Palettenfarbe ihr Ziel erreicht, dass der Farbton
dabei erhalten bleibt, und dass im dunklen Theme nichts angefasst wird.

**`test/contrast-audit.js`** — misst die *gerenderte* Seite. In die
Browser-Konsole eines Dashboards einfügen, dann:

```js
m3ContrastAudit({ gruppiert: true })   // Anzahl je Karte
m3ContrastAudit()                      // Einzelfunde, schlechtester zuerst
```

**Einmal je Theme ausführen und die beiden Listen vergleichen.** Das ist der
eigentliche Punkt: Eine Stelle, die nur in *einem* Theme auffällt, ist ein
Theme-Fehler. Eine, die in beiden auffällt, ist eine Gestaltungsentscheidung —
weiße Initialen auf dem Präsenz-Avatar und der gedämpfte „Unverändert"-Knopf
der Zeitkarte stehen dort dauerhaft und sollen so bleiben.

Stand 2.1.0: hell 3, dunkel 4, und alle drei hellen Funde stehen auch in der
dunklen Liste.

Warum als Datei und nicht als Konsolenschnipsel: Die Ad-hoc-Fassung hat sich an
einem Nachmittag zweimal geirrt — einmal maß sie den Hintergrund ab dem
*Elternelement* und übersah damit jedes Chip, das Tönung und Beschriftung
zugleich trägt (25 Funde sahen aus wie 0), einmal kannte ihr Parser die
`color(srgb …)`-Schreibweise nicht und übersprang getönte Flächen stillschweigend.
Beide Fehler ließen die Seite besser aussehen, als sie war.

## Voraussetzungen

- Eine HA-Testinstanz mit: mindestens einer `climate`-Entität, einem `light` mit
  `brightness`-Unterstützung, mehreren `sensor.battery`-artigen Entitäten (für
  Auto-Discovery), Energy-Dashboard-Konfiguration mit Solar/Grid/Battery-Quellen,
  sowie ein paar Power-Sensoren (`device_class: power`) für Power-List/Summary/
  Top-Consumers.
- Zugriff auf HA-Dev-Tools → Zustände (zum gezielten Setzen von `unavailable`/
  `unknown`) und auf die Browser-Konsole (für Fehler-Checks).
- Ein Handy oder ein per DevTools emuliertes Touch-Gerät für alle Drag-Interaktionen
  (Wave-Slider, Wischen) — Maus-Events allein decken `touch-action`-Konflikte nicht ab.

## Cross-Cutting-Checkliste (für jede der 80 Karten)

Diese Punkte gelten kartenübergreifend, weil sie über gemeinsame `shared/*`-Module
implementiert sind. Ein Fehlschlag hier betrifft potenziell alle Karten gleichzeitig.

| # | Test | Schritte | Erwartung |
|---|------|----------|-----------|
| C1 | Fehlende Entität | `entity` (bzw. `grid_entity` o. Ä.) auf eine nicht existierende Entity-ID setzen | Karte zeigt einen Platzhalter-Hinweis statt Absturz/leerer Fläche; keine Konsolenfehler |
| C2 | Entität `unavailable`/`unknown` | Betroffene Entität in Dev-Tools auf `unavailable` setzen | Karte zeigt „–“/gedimmten Zustand statt `NaN`, `undefined` oder falscher Zahl |
| C3 | Leere/minimale Config | Nur Pflichtfelder setzen, alles andere weglassen | Karte rendert mit sinnvollen Defaults, kein Crash |
| C4 | Legacy-Config-Migration | Alte Config mit `animations: true` (bzw. `false`) statt `animation` laden | Nach dem Laden: `animation` ist `"auto"`/`"off"`, `animations` ist entfernt, `card_version` ist gesetzt (per Konsole: `document.querySelector('...').constructor` → `_config` prüfen) |
| C5 | Sichtbarer Editor | Karte im Dashboard-Editor öffnen | Alle Abschnitte (inkl. „Erscheinungsbild“) klappen auf, keine leeren/kaputten `ha-form`-Felder |
| C6 | Editor-Live-Update | Im Editor einen Wert ändern (z. B. Name, Farbe) | Kartenvorschau aktualisiert sich sofort, ohne Reload |
| C7 | Eckenradius-Presets | Editor → Erscheinungsbild → Radius-Preset wechseln (Standard/Eckig/Rund/Benutzerdefiniert) | Kartenform ändert sich sichtbar; bei „Benutzerdefiniert“ erscheinen 4 Eckenfelder |
| C8 | Glass/Solid-Hintergrund | `glass_background: false` setzen | Karte wechselt von transparent/geblurrt zu solidem `card-background-color` |
| C9 | Tastatur-Fokus | Mit der Maus wegklicken, dann Tab drücken, bis die Karte erreicht ist | Sichtbarer Fokusring auf jedem klickbaren Element (Header, Zeilen, Buttons) |
| C10 | Tastatur-Aktivierung | Auf einem fokussierten klickbaren Element Enter bzw. Leertaste drücken | Löst dieselbe Aktion wie ein Klick aus (i. d. R. More-Info-Dialog) |
| C11 | `prefers-reduced-motion` | Chrome DevTools → Rendering → „Emulate CSS prefers-reduced-motion: reduce“ aktivieren, Karte neu laden | Keine Wachstums-/Wellen-/Rotations-Animationen; Werte erscheinen sofort in Endposition |
| C12 | `animation: "off"` | In der Config explizit `animation: "off"` setzen (ohne Reduced-Motion) | Gleiches Verhalten wie C11 |
| C13 | Sprachumschaltung | HA-Profil-Sprache zwischen Deutsch und Englisch wechseln | Alle Karten-Texte (inkl. Editor-Labels) wechseln vollständig, keine deutschen Reste im Englischen oder umgekehrt |
| C14 | Grid-Optionen (Sections-Dashboard) | Karte auf einem Sections-Dashboard platzieren, Größe ändern | Karte skaliert sinnvoll, `getGridOptions` liefert plausible Min/Max-Werte |
| C15 | Konsole sauber | Nach jedem der obigen Schritte | `read_console_messages`/DevTools zeigen keine Fehler mit `m3-cards.js` als Quelle |
| C16 | Jinja2-Template in einem Feld | `name: "{{ states('sensor.x') }}"` (o. ä. Textfeld) setzen, dann `sensor.x` in den Dev-Tools ändern | Feld zeigt den gerenderten Wert und aktualisiert sich beim Zustandswechsel ohne Reload; kein Abo-Aufbau bei jedem State-Tick (Netzwerk-Tab: eine `render_template`-Nachricht pro unterschiedlichem Template) |
| C17 | Template in verschachtelter Karte | In `cards:` (bzw. Popup-Inhalt) eine `custom:mushroom-template-card` mit eigenem Template legen | Die innere Karte rendert ihr Template weiterhin selbst und folgt ihrem Sensor — der Wert friert nicht auf dem Stand beim Laden ein |
| C18 | Karte ohne Templates | Beliebige Karte ohne `{{`/`{%` in der Config laden | Verhalten unverändert; im Netzwerk-Tab kein `render_template` für diese Karte |
| C19 | `url`-Aktion mit fremdem Schema | `tap_action: {action: url, url_path: "javascript:alert(1)"}` an einer Button- und einer Statuskarte | Tippen tut **nichts** — kein Dialog, kein neuer Tab, kein Fehler in der Konsole. Mit `https://example.com` öffnet es normal |
| C20 | Bild mit krummem Wert | Entität mit `entity_picture` auf `data:image/svg+xml,<svg onload=alert(1)>` setzen (Dev-Tools → Zustände), Medien- bzw. Anwesenheitskarte ansehen | Es wird **kein** Bild gezeichnet, die Karte fällt auf Icon bzw. Initialen zurück; Layout bleibt heil |
| C21 | Benachrichtigungs-ID aus fremder Konfiguration | In einer Kartenkonfiguration `notify_automation_id` von Hand auf eine bestehende fremde Automatisierungs-ID setzen, dann im Editor die Benachrichtigung speichern | Die fremde Automatisierung bleibt **unverändert**; die Karte legt sich eine eigene `m3_…`-ID an |
| C22 | Safari 15 / iOS 15 (ohne Container-Queries) | Dashboard auf einem Gerät öffnen, das auf iOS 15 feststeckt (iPod touch 7, iPad Air 2) — ersatzweise in den Dev-Tools `CSS.supports('width','1cqh')` prüfen | Jede Karte behält Layout, Innenabstand und Icon-Größe. Insbesondere die Button Card: Icon ~44 px, **nicht** bildschirmfüllend; Flächentönungen erscheinen **ungetönt, aber deckend** (Fläche der Karte) statt durchsichtig — nirgends darf das Hintergrundbild durch eine Innenkachel scheinen. Die Hero-Temperatur der Expressive-Klimakarte muss sichtbar sein, nicht unsichtbar |
| C23 | Farbwert aus einem Template | In einer Karte eine Farboption auf `{{ states('input_text.test') }}` setzen und das `input_text` auf `red; position: fixed; top: 0; left: 0; width: 100vw; height: 100vh` stellen | Die Karte bleibt an ihrem Platz, nichts legt sich über den Bildschirm. Die Farboption verhält sich wie nicht gesetzt. Gegenprobe mit einem echten Wert (`#ff0000`, `var(--primary-color)`, `color-mix(…)`): der wird **übernommen** |
| C24 | Eigene Übersetzungen | HA-Profilsprache auf Niederländisch stellen. `config/www/m3-cards-nl.js` mit `window.m3CardsTranslations = { nl: { energy_weekday_today: "Vandaag", energy_subtitle_days: "Afgelopen {days} dagen" } }` und `window.dispatchEvent(new Event("m3-cards-translations-loaded"))` anlegen, als Ressource (JavaScript-Modul) eintragen, Dashboard mit Energiekarte laden; danach dieselbe Datei mit einem `nl-BE`-Eintrag und Profilsprache Niederländisch (Belgien) | „Vandaag“ und „Afgelopen 7 dagen“ statt „Today“/„Last 7 days“, alle nicht aufgeführten Texte bleiben englisch (keine rohen Schlüssel, keine `{days}`-Klammern). Auch wenn die Datei nach der Karte lädt (Netzwerk-Tab drosseln), wechseln die Texte ohne Neuladen. `nl-BE` übernimmt den `nl`-Text, wo es selbst keinen hat. Ohne die Datei: Deutsch und Englisch unverändert |

## M3 Climate Card

| Test | Schritte | Erwartung |
|---|---|---|
| HVAC-Modi | Jeden verfügbaren Modus-Pill antippen | `climate.set_hvac_mode` wird korrekt aufgerufen, Pill-Farbe wechselt |
| Zieltemperatur | Plus/Minus antippen, danach mit `target_tap_action: more_info` auf die Anzeige tippen | Stepper ändert Temperatur in `target_temp_step`-Schritten; Tippen auf die Anzeige öffnet More-Info |
| Gedrückt halten | Plus oder Minus 3 s halten, loslassen; dann dreimal schnell tippen | Wert läuft nach kurzer Pause weiter, dann schneller; kein Kontextmenü, keine Textmarkierung. Ein einziger `set_temperature` nach dem Loslassen bzw. nach dem dritten Tipp (Logbuch), Wert springt nicht zurück |
| Wert eintippen | Ohne Einstellung (Standard) auf die Zahl tippen, 21,5 eingeben, Enter; dann 40 eingeben; dann Escape | Feld mit Tastatur, 21,5 wird gesetzt; 40 wird auf das Maximum gesetzt; Escape lässt den Wert stehen. Bei einem Band bleiben die Grenzen einen Schritt auseinander |
| Sollwert ohne Beschriftung | Thermostat mit **einem** Sollwert, Stil `tiles` | Unter der Zahl steht **nichts** mehr — kein „Zieltemperatur". Die Zahl sitzt mittig in ihrer Fläche |
| Band behält seine Beschriftung | Thermostat im Modus `heat_cool`, Stil `tiles` | „Heizen bis" und „Kühlen ab" stehen weiterhin unter den beiden Zahlen — sonst wäre nicht erkennbar, welche welche ist |
| Vorlesesoftware | Mit Tab auf die Sollwert-Anzeige | Sie wird weiterhin als „Zieltemperatur" angesagt, obwohl nichts gezeichnet ist |
| Presets (Pill-Style) | `preset_style: "pill"`, Preset wechseln | Zusätzlicher Pill erscheint, Klick zyklet durch `preset_modes` |
| Presets (Chip-Style) | `preset_style: "chip"` | Chip statt Pill, gleiche Funktion |
| Sensor-Chips | `show_sensors: true`, externe `temperature_sensor`/`humidity_sensor` konfigurieren | Chips zeigen externen statt internen Wert |
| Temp-Chip-Platzierung | `temperature_chip_placement: "header"` vs. `"info_row"` | Chip wandert sichtbar zwischen Header und Info-Zeile |
| Batterie-Warnchip | `battery_sensor` unter `battery_threshold` setzen | Warn-Chip erscheint im Header |
| `hidden_modes` | Einen Modus in `hidden_modes` eintragen, der aber in `hvac_modes` der Entität steckt | Pill für diesen Modus wird nicht gerendert |
| `unavailable_style: "hidden"` | Entität auf `unavailable`, Style auf `hidden` | Karte verschwindet komplett (kein leeres Gerüst) |
| Mode-Farben-Override | `mode_colors.heat` auf eigene Farbe setzen | Pill/Header-Akzent für „heat“ übernimmt die Farbe |
| Band-Sollwerte eingefärbt | Thermostat im Modus `heat_cool` (zwei Sollwerte) | „Heizen bis“ steht in der Heizfarbe, „Kühlen ab“ in der Kühlfarbe. Beide Zahlen auf hellem **und** dunklem Theme lesbar — die Farben werden gegen die echte Fläche korrigiert, sind also nicht in beiden Themes derselbe Hex |
| Band-Farben folgen `mode_colors` | `mode_colors.heat` und `mode_colors.cool` auf eigene Farben setzen, Modus `heat_cool` | Die beiden Sollwert-Zahlen übernehmen den Override, nicht die Palette. Es gibt keine zweite Option dafür |
| Band ohne Wert | Sollwert fehlt oder Entität ist `unavailable` | Statt einer gefärbten Zahl steht „–“ in der normalen Textfarbe, nicht in Heiz- oder Kühlfarbe |
| Sollwert bricht nicht um | Karte in eine schmale Spalte legen (Handy-Breite oder mehrspaltiges Grid), bis der Stepper eng wird | „18,0 °C“ bleibt **einzeilig**: die Zahl wird kleiner, die Einheit rutscht nicht unter die Zahl. Die Einheit ist dabei spürbar kleiner als die Zahl gesetzt |
| Sollwert auf breiter Karte | Dieselbe Karte über die volle Dashboard-Breite | Die Zahl steht wieder in voller Größe (21px) — die Verkleinerung greift nur, solange der Platz fehlt |
| Lange Lesung | Instanz auf °F stellen oder einen Sollwert ≥ 100 einstellen | Auch „100,0 °F“ bleibt einzeilig und läuft nicht über die ± Tasten |
| `style: "expressive"` | Stil auf `expressive` umstellen | Aktuelle Temperatur wird zur dominanten, fetten Figur, Zielwert als eine verbundene Stepper-Zeile (rund außen, eckig innen), Modus-Zeile wird zu einem Modus-Button |
| Lüfterstufen (#53) | Klimaanlage mit `fan_modes`: `show_fan_modes: true` in `tiles` und `expressive`, eine Stufe wählen; dann `fan_modes_when: fan_only` und zwischen Kühlen und „Nur Lüfter“ wechseln | `tiles`: eigene Zeile, aktive Stufe in der Lüfterfarbe; `expressive`: Knopf neben dem Modus, Menü mit den Stufen; Auswahl ruft `climate.set_fan_mode`. Mit `fan_only` erscheinen die Stufen nur im Lüftermodus. Ohne die Option keine Zeile |
| Modus-Dropdown (expressive) | Entität mit mehr als zwei `hvac_modes`, Modus-Button antippen | Dropdown öffnet **über** der Karte (nicht abgeschnitten, nicht hinter der nächsten Karte), Auswahl ruft `climate.set_hvac_mode` |
| Modus-Button bei zwei Modi | `hidden_modes` so setzen, dass nur zwei Modi bleiben, Button antippen | Kein Menü — Tippen schaltet direkt auf den anderen Modus um |
| Dropdown schließen (Touch) | Am Handy weit nach unten scrollen, Modus-Menü einer Karte öffnen, Eintrag wählen oder daneben tippen | Dashboard bleibt stehen, springt nicht zu einem früher fokussierten Element |
| Einheit im Sollwert (expressive) | Instanz auf °F bzw. °C | Sollwert zeigt die Einheit von Home Assistant, kein nacktes „°“ |
| Dropdown beim Verlassen | Menü öffnen, dann View wechseln bzw. Karteneditor schließen | Menü verschwindet mit der Karte, bleibt nicht auf `document.body` zurück |
| Modus-/Preset-Pille morpht | Modus- oder Preset-Button gedrückt halten bzw. Dropdown öffnen | Radius verengt sich sichtbar (18px → 11px), federt beim Loslassen zurück |
| Heiz-/Kühl-Rahmen | Entität mit `hvac_action: heating` vs. `idle` bei `hvac_mode: heat` | Rahmen voll bzw. gedämpft; bei `off` kein Rahmen; `show_action_glow: false` schaltet ihn ganz ab |
| Band-Thermostat (expressive) | Entität mit `target_temp_low`/`target_temp_high` (heat_cool), Stil `expressive` | Zwei gestapelte verbundene Stepper-Zeilen mit Beschriftung „Heizen bis“/„Kühlen ab“, die obere in der Heiz-, die untere in der Kühlfarbe (wie bei `tiles`) |
| `show_control_labels: false` | Flag setzen (expressive) | Modus- und Preset-Button werden zu Icon-Kreisen |
| `show_header_status: false` | Flag setzen (beide Stile) | Modus-Zeile unter dem Kartennamen verschwindet |
- [ ] `mode_buttons: connected` und `grow`: der gewählte Modus wechselt die Form,
      auch in halber Breite und in der Lüfterreihe

## M3 Climate Card Mini

| Test | Schritte | Erwartung |
|---|---|---|
| Power-Button | Antippen bei `off`/aktivem Modus | Schaltet zwischen `off` und letztem aktiven Modus, Radius morpht rund↔eckig |
| Icon/Text-Klick | Auf Icon-Swatch bzw. Namens-Block tippen | Öffnet More-Info (nicht den Power-Toggle) |
| Stepper | Plus/Minus/Wert-Anzeige antippen | Wie bei der großen Karte; Wert-Anzeige öffnet More-Info |
| Kompaktes Layout | Karte auf sehr schmaler Spaltenbreite (Handy) platzieren | Kein Text-Overflow, Buttons bleiben antippbar (min. 40×40px) |
| Band-Sollwerte eingefärbt | `heat_cool`-Thermostat, Kachel auf schmaler Spalte | Linke Zahl warm, rechte Zahl kalt. Auf der Kachel ist für eine Beschriftung kein Platz — die Farbe ist das Einzige, was die beiden auseinanderhält, also gegenprüfen, dass sie nicht vertauscht sind |
| Band-Stepper trifft den richtigen Rand | In der Kachel + und − jeweils links und rechts antippen | Die linke Hälfte verstellt `target_temp_low`, die rechte `target_temp_high`; die Farbe der Zahl wandert nicht mit |
| Feuchte aus, solange nicht gewünscht | Bestehende Mini-Karte ohne neue Optionen | Statuszeile unverändert `21,2 °C · Aus` — nichts kommt ungefragt dazu |
| Feuchte über Sensor | `humidity_sensor` auf den Raumsensor setzen, **ohne** `show_humidity` | Zeile liest `21,2 °C · 59 % · Aus`; der Sensor allein genügt als Einschalter |
| Feuchte aus dem Thermostat | Thermostat mit `current_humidity` (z.B. Tado), nur `show_humidity: true` | Wert kommt aus dem Thermostat selbst, kein Sensor nötig |
| Sensor nicht verfügbar | `humidity_sensor` auf eine `unavailable` Entität | Segment entfällt ganz, kein „–" und kein doppelter Mittelpunkt |
| Editor | Karteneditor öffnen, Abschnitt „Inhalt" | Schalter „Luftfeuchte anzeigen" und Feld „Feuchte-Sensor" sind da und greifen sofort |

## M3 Button Card

| Test | Schritte | Erwartung |
|---|---|---|
| Tap/Hold/Double-Tap-Actions | Alle drei `*_action`-Varianten konfigurieren (z. B. `toggle`, `more-info`, `navigate`) | Jede Geste löst die konfigurierte Aktion aus, keine Überschneidung |
| Icon-Tap-Action separat | `icon_tap_action` abweichend von `tap_action` setzen | Klick auf das Icon löst die eigene Aktion aus, Klick auf die restliche Karte die Haupt-Aktion |
| Slider-Modus | `show_slider: true` an einem `light`/`cover` mit Helligkeit/Position | Ziehen auf der Karte ändert den Wert live (optimistisch), `touch-action: none` verhindert Seiten-Scroll beim Wischen auf dem Handy |
| `state_colors` | Für einen benutzerdefinierten State (z. B. `media_player`-State) Farbe setzen | Icon-Hintergrund übernimmt die State-spezifische Farbe |
| `invert_colors` | Aktivieren bei einem `off`-Zustand | Aktiv-/Inaktiv-Farblogik dreht sich sichtbar um |
| Vertikales Layout | `vertical: true` | Icon über Text statt daneben, zentriert |
| Nested-ARIA-Grenzfall | Screenreader/Tab-Test bei aktivem `icon_tap_action` | Icon-Bereich ist bewusst *nicht* separat fokussierbar (vermeidet verschachtelte `role="button"`); Haupt-Tap-Ziel bleibt vollständig erreichbar |
| Icon-Größe ohne Container-Queries | In den Dev-Tools am `ha-card` der Karte `--m3-icon-box` und `--m3-icon-glyph` von Hand auf `min(56px, 78cqh)` bzw. `min(28px, 39cqh)` setzen und einen Browser ohne `cqh` simulieren (oder ein iOS-15-Gerät verwenden) | Icon-Topf und Glyphe behalten ihre Größe; das `<svg>` fällt **nicht** auf seine Standardgröße von 300×150 px zurück |
| Langer Name zweizeilig (#40) | Halbe Breite, `name: Nginx Proxy Manager`, einmal ohne, einmal mit `name_wrap: true` | Ohne: eine Zeile mit „…“. Mit: zwei Zeilen, die Karte wird etwas höher (72 px), das Icon bleibt so groß wie bei den Nachbarkarten, nichts ragt über den Rand |

## M3 Progress Card

| Test | Schritte | Erwartung |
|---|---|---|
| Status-Übergänge | Entität durch `running_states`/`preparing_states`/`done_states` durchschalten | Wellenfarbe/Text wechseln passend zum Status |
| `percentage_entity` getrennt von `entity` | Separate Prozent-Quelle konfigurieren | Fortschritt folgt der separaten Entität, Status weiter der Haupt-Entität |
| `hide_when_ready` | Status auf „ready“, Option aktiv | Karte blendet sich aus (Grid-Size 0) statt leer zu bleiben |
| `wave_style: "flat"` | Umschalten | Keine Wellenanimation, gerader Balken |
| Reduced-Motion-Sonderfall | `_reducedMotion` per OS/Browser aktivieren bei `wave_style: "wavy"` | Welle wird trotzdem flach gerendert (eigene Prüfung, nicht nur `shouldAnimate`) |

## M3 Energy Card

| Test | Schritte | Erwartung |
|---|---|---|
| `mode: consumption`, `period: day/hour/month` | Alle drei Perioden durchklicken | Balken, Achsenbeschriftung und Summen wechseln korrekt; keine hängenden Ladezustände |
| Gestapelte Balken (`entities`) | Zwei und sechs Sensoren, `period: day/hour/month`, auch auf Handybreite, hell und dunkel, Deutsch und Englisch; Balken antippen; Legende per Tastatur öffnen; reduzierte Bewegung; `m³` neben `kWh`; im Editor einen zweiten Sensor hinzufügen | Kopfwert = Summe, Legende je Sensor, Aufschlüsselung bleibt in der Karte, Einheiten-Meldung statt Diagramm, der erste Sensor bleibt unten; Karten mit nur `entity` unverändert |
| `mode: solar` | Mit `forecast_entity` | Balken zeigen Ist-Werte + gestrichelten Forecast-Rest korrekt übereinander |
| History-Fallback | Eine Entität ohne Long-Term-Statistics verwenden | Karte lädt trotzdem (über History-API), keine Fehlermeldung |
| Lebenszeit-Zähler, `statistic_type: change` | `period: day` und `period: hour` mit einem nie zurückgesetzten Zähler (z. B. P1-Netzbezug) | Heutiger Balken und Kopfwert zeigen den Verbrauch seit Mitternacht bzw. seit Beginn der Stunde, nicht den Zählerstand |
| Monats-Hochrechnung | `period: month`, `show_projection: true` | Hochrechnung erscheint plausibel (nicht negativ/riesig) |
| Vergleichs-Chip | `show_comparison: true`, `higher_is_better` in beide Richtungen testen | Farbe (besser/schlechter) und Pfeilrichtung stimmen zur Einstellung |
| Balken-Tap | Auf einen einzelnen Balken tippen | Value-Bubble mit exaktem Wert erscheint über dem Balken |
| Lade-Zustand | Periode wechseln, währenddessen beobachten | `.bars-row.loading`-Dimmung kurz sichtbar, dann normale Deckkraft |

## M3 Gauge Card

| Test | Schritte | Erwartung |
|---|---|---|
| `source: energy` | Mit Energy-Dashboard-Grid-Import/Export | A/B-Segmente summieren sich korrekt zu 100 % |
| `source: entities` | Zwei beliebige `sensor`-Entitäten mit unterschiedlichen Einheiten | Angezeigte Einheit folgt der tatsächlichen Entity-Einheit, kein hartkodiertes „kWh“ |
| Eine Entität `unavailable` | Nur `value_a_entity` auf `unavailable` | Segment A zeigt 0 statt Absturz, B bleibt korrekt |
| Lerp-Animation | Wert live ändern (Dev-Tools → Zustand setzen) | Zeiger/Segmente gleiten sanft zum neuen Wert statt zu springen |

## M3 Energy Flow Card

| Test | Schritte | Erwartung |
|---|---|---|
| `source: energy` vs. `entities` | Beide Quellmodi konfigurieren | Gleiches Diagramm-Layout, Werte stimmen mit der jeweiligen Quelle überein |
| `show_battery: "auto"` | Mit und ohne konfigurierte Batterie testen | Batterie-Knoten erscheint nur, wenn eine Battery-Quelle vorhanden ist |
| Flow-Punkte-Animation | Reduced-Motion aktivieren | Punkte-Animation (`.flow-dots`) wird komplett weggelassen (nicht nur pausiert) |
| `flow_speed` | `slow`/`normal`/`fast` durchschalten | Sichtbar unterschiedliche Punktgeschwindigkeit |
| Autarkie-Balken | `show_self_sufficiency: true` bei 0 % und 100 % Grenzfällen | Balkenbreite clamped korrekt auf 0–100 %, kein Überlauf |
| Leistungssensoren (#29) | `source: entities` mit drei W-Sensoren | „Jetzt“, Werte in W bzw. ab 1000 W in kW, „Autarkie jetzt“; Werte folgen jeder Änderung sofort |
| Eigene Texte | `pv_name`, `grid_name`, `home_name`, `subtitle`, `unit` setzen | Texte erscheinen; `unit: kW` rechnet um, `unit: Watt` beschriftet nur |
| Energie-Verbrauch (#56) | `m3-energy-usage-card` mit `period: month`; Tag/Woche/Monat umschalten, zurück und vor blättern; zweite Karte mit `show_date: false` | Werte gleich dem HA-Energie-Dashboard (Gesamt, Netz, Solar, Akku, Einspeisung, Kosten); „Weiter“ in der Zukunft gesperrt; beide Karten wechseln gemeinsam; Tipp auf Balken zeigt Aufschlüsselung, auf Zeile öffnet den Zähler |
| Tarif-Karte (#56) | Zwei Tarife HP/HC mit `active_tariff` (utility_meter-select) und Preisen; dann drei Tarife nur mit `schedule` | Kopf mit Gesamtkosten, „Jetzt …“ mit Preis, „bis HH:MM“ und Ersparnis-Pill; Split-Balken und Kacheln mit kWh/€/%; Verlauf teurer Tarif oben, heute kräftig; Tipp zeigt Aufschlüsselung. Nicht verfügbarer Zähler: „–“ |
| Tarif-Benachrichtigung | Tarif-Karte mit Zeitplan, `notify_advance: 10`, nur Niedertarif; dann ohne Zeitplan mit `active_tariff` | Automatisierung mit Startzeit und 10 Min. davor; Meldung „Ab jetzt Niedertarif (NT), 0,24 €/kWh, bis 06:00“ und vorher „In 10 Min. beginnt …“; mit Entität bei jedem Wechsel, unbekannter Zustand meldet nichts |
| Verbrauchsbericht | Energieverbrauch-Karte, Bericht täglich 08:00; in der Automatisierung „Ausführen“ | Meldung mit gestrigem Verbrauch, Kosten, Solar und Autarkie wie die Karte für gestern (Tag zurückblättern); wöchentlich nur montags, monatlich nur am 1. |
| Gauge Tacho (#56) | `style: needle`, `min: 0`, `max: 4000`, drei `segments`; Wert 2350, dann 5200, dann `unavailable` | Zeiger bei 2,35k, Bogen bis dorthin kräftig, Pill „Erhöht“; bei 5200 Zeiger am Anschlag, Wert 5.200; unavailable: kein Zeiger, „–“, Pill neutral. Wertwechsel federt leicht über, schnelle Wechsel stapeln nicht. Bestehende Gauge-Karten unverändert |
| Einspeisung (#57) | PV 2,4 kW, Einspeisung 1,5 kW, Bezug 0; dann ein Netzsensor mit −1500 W als `grid_entity` | Netz-Knoten „Einspeisung · kW“ mit 1,5 und Pfeil-Symbol; mit Tageswerten in beide Richtungen die größere als Zahl, „Bezug 3,1“ darunter |
| Kompakt (#54) | `layout: compact` in halber Breite, mit Akku und Ladestand | Eine Zeile PV, Netz, Haus, Batterie, ~130 px hoch; Pfeile zum Haus bzw. weg; Haus mit Blatt und Autarkie-%; Batterie-Symbol zeigt den Ladestand; keine Kopfzeile |
| Akku mit Vorzeichen (#54) | `source: entities`, Netz 1907 W, Akku-Sensor +9 W beim Laden mit `battery_invert: true`; dann −9 W ohne `invert` | Akku-Knoten „lädt“ mit 9 W, Haus 1898 W (nicht 1925) |
| Versteckter Akku (#54) | Solar 58 W, Netz 427 W, Akku lädt 58 W, `show_battery: never` | Haus 427 W, nicht 485 |
| Ladestand, eigener Hausverbrauch (#54) | `battery_soc_entity` setzen (beide Quellen); `home_entity` setzen | „Batterie 76 % · W“ unter dem Knoten; Haus zeigt den Sensorwert |

## M3 Counter Card

| Test | Schritte | Erwartung |
|---|---|---|
| Ziffern-Roll-Animation | Entitätswert live ändern | Betroffene Ziffern rollen einzeln, unveränderte Ziffern bleiben stehen |
| `digits: "auto"` vs. fest | Beide testen mit unterschiedlich langen Werten | „auto“ passt Ziffernanzahl dynamisch an, fester Wert schneidet/padded konsistent |
| Leistungs-Chip + Schwellwerte | `power_entity` + `power_thresholds` mit mehreren Stufen | Chip-Farbe wechselt an den konfigurierten Schwellen |
| Ticker | `daily_entity` + `show_ticker: true` | „+X heute“-Zeile erscheint, Format nutzt korrekte Einheit |
| Reduced-Motion | Aktivieren, Wert ändern | Ziffern springen direkt zum neuen Wert, keine Roll-Animation |
| `utility_meter` korrigieren | `adjustable: true`, `entity` ist ein `utility_meter`. Stift antippen, neuen Stand eingeben, bestätigen | Erst eine Rückfrage — der Stand trägt Historie und ist aus der Karte nicht zurückzuholen. Nach dem Bestätigen `utility_meter.calibrate`, der neue Wert steht sofort. **An einem Wegwerf-Zähler üben, nicht am Strom- oder Wasserzähler** |
| Zähler nie über die Quelle | `adjust_entity` auf einen Helfer zeigen lassen, der selbst einen `utility_meter` speist | Der Helfer bekommt den Offset, der Zähler wird **nicht** über seine Quelle verschoben. Die Gegenprobe ist der Zählerstand nach dem nächsten Anstieg: er darf nicht um den ganzen neuen Wert springen |
| Stift ohne Ziel | `adjustable: true` auf einem reinen `sensor` ohne `adjust_entity` | Stift wird grau gezeichnet, mit dem Grund daran — nicht weggelassen. Früher verschwand er wortlos, was wie ein defektes `adjustable` aussah |

## M3 Power List Card

| Test | Schritte | Erwartung |
|---|---|---|
| Auto-Discovery | `auto_discover: true` ohne `entities` | Alle passenden `power`-Sensoren erscheinen, sortiert nach `sort` |
| `include_area`/`include_label`/`exclude_entities` | Je einzeln testen | Filterung greift korrekt, ausgeschlossene Entität bleibt versteckt (auch im „mehr anzeigen“) |
| Erzeuger vs. Verbraucher | Eine Entität als `type: "producer"` markieren | Eigene Sektion/Farbe, wird nicht mit Verbrauchern vermischt |
| `threshold` + Idle-Toggle | Werte unter Threshold + `show_idle_toggle: true` | „N weitere“-Button klappt versteckte Zeilen mit FLIP-Animation auf/zu |
| `max_visible` | Mit mehr Entitäten als `max_visible` | Nur die Top-N sichtbar, Rest hinter Toggle |
| Manuelle Entity-Reihenfolge | `sort: "config"` mit expliziter `entities`-Liste | Zeilenreihenfolge entspricht exakt der Config-Reihenfolge |

## M3 Power Summary Card

| Test | Schritte | Erwartung |
|---|---|---|
| `grid_sign: "negative_is_export"` vs. `"positive_is_export"` | Beide mit demselben Sensor testen | Import/Export-Anzeige bleibt inhaltlich korrekt trotz invertiertem Vorzeichen |
| `consumption_entity` fehlt | Weglassen | Verbrauch wird aus `grid_import + solar` berechnet, kein Fehler |
| Split-Bar | `show_split_bar: true` bei Netzbezug 0 kW | Balken zeigt sinnvollen Leerzustand, nicht NaN-Breite |
| Metrik-Klick | Auf eine `metrics`-Kachel tippen | Öffnet More-Info der zugehörigen Entität |
| Autarkie bei Export | Zeitpunkt mit Solarüberschuss/Export | Autarkie-Anzeige zeigt 100 % bzw. sinnvollen Wert, kein negativer Prozentwert |
| Kompakt (#45) | `layout: compact` in halber Breite, mit `consumption_entity`, `solar_entity` und einem Akku-Prozent als `metrics`; einmal `main_value: consumption` | Eine Zeile hoch wie eine Button-Karte. Der große Wert ist das Netz bzw. der Verbrauch; darunter Symbole mit Werten, was nicht passt, fällt **ganz** weg. Tipp öffnet More-Info des Hauptwerts, mit `tap_action` die eigene Aktion |
| Halbe Breite, volle Darstellung (#45) | Standard-Darstellung in halber Breite | Der Autarkie-Chip steht unter der Zahl, nicht über ihr; ein Akku in `metrics` zeigt „54 %“, nicht „54 W“ |

## M3 Top Consumers Card

| Test | Schritte | Erwartung |
|---|---|---|
| Zeiträume | `today`/`yesterday`/`week`/`month` durchklicken | Ranking und Summen aktualisieren sich korrekt pro Zeitraum |
| `layout: bar` | Zwei Geräte; dann mehr als `top_count`; `rest_mode` durchschalten; `unit_mode: cost`; schmale Spalte; Segment und Legende antippen; Feld im Editor | Ein 100-%-Balken mit Legende; Rest als „Sonstige“, bei `collapse` aufklappbar, bei `show_all` jedes Gerät einzeln; kleine Anteile bleiben sichtbar, Prozent in der Legende; ohne `layout` wie bisher |
| `rest_mode: "collapse"` | Mehr Geräte als `top_count` | „N weitere“-Button mit FLIP-Animation beim Auf-/Zuklappen |
| `unit_mode: "cost"` | Mit `price_source` konfiguriert | Ranking sortiert nach Kosten statt kWh, Währungsformat korrekt |
| `name_strip` | Entitätsnamen mit Suffix wie „ Steckdose“ | Suffix wird im Zeilennamen entfernt |
| Statistics-Cache | Zwei Top-Consumers-Karten mit identischer Config auf einem Dashboard | Nur eine WS-Anfrage im Netzwerk-Tab pro Zeitfenster (Cache-Dedup), beide Karten zeigen trotzdem korrekte Daten |

## M3 Cost Card

| Test | Schritte | Erwartung |
|---|---|---|
| `price_source: energy_dashboard/input_number/fixed` | Alle drei testen | Jede Quelle liefert einen plausiblen Tarif-Wert in der Tarif-Zeile |
| Durchlaufender Zähler (#55) | `price_source: input_number`, `entity` einmal ein Zählerstand (`state_class: total`, läuft durch), einmal ein täglich zurückgesetzter Zähler | Beide zeigen dieselben Monatskosten in plausibler Höhe; der Zählerstand wird nicht pro Tag voll berechnet. `statistic_type: state` am Zählerstand zeigt den alten, zu hohen Wert |
| `price_entity` auf `unavailable` | Bei `price_source: "input_number"` | Tarif-Zeile zeigt „–“, **nicht** „NaN“ |
| Perioden-Navigation | Vor/Zurück-Buttons am Rand des verfügbaren Zeitraums | „Weiter“-Button deaktiviert sich korrekt an der Gegenwart (`atPresent`) |
| Budget-Überschreitung | `budget` unter den erwarteten Monatswert setzen | Hochrechnung/Anzeige markiert Budget-Überschreitung visuell |
| Balken-Tap | Einzelnen Tagesbalken antippen | Value-Bubble mit Betrag + Währungssymbol erscheint |
| `period: "day"` | Umschalten | Balkendiagramm wird ausgeblendet (`showBars = false`), nur Tageswert sichtbar |

## M3 Light Card

| Test | Schritte | Erwartung |
|---|---|---|
| Wave-Slider Drag (Maus) | Mit der Maus auf dem Slider ziehen | Helligkeit folgt optimistisch, `light.turn_on` mit `brightness_pct` wird gedrosselt (~200 ms) aufgerufen |
| Wave-Slider Drag (Touch, echtes Handy) | Auf dem Handy in HA öffnen, auf dem Slider vertikal wischen | Kein Seiten-Scroll während des Ziehens (`touch-action: none` greift) |
| Tastatur-Steuerung | Slider fokussieren, Pfeiltasten / Shift+Pfeiltasten | ±5 % bzw. ±1 % Helligkeit pro Tastendruck |
| Power-Button | Bei `on`/`off` antippen | Schaltet Licht, Button-Radius morpht |
| Ohne Helligkeitsunterstützung | Entität ohne `brightness` in `supported_color_modes` | Wave-Slider wird nicht gerendert, nur Header + Power-Button |
| Entität `unavailable` während Drag | Während des Ziehens Entität extern auf `unavailable` setzen | Kein Absturz, Drag-Session bricht sauber ab |
| Helligkeit nur einmal im Bild | Eingeschaltete Lampe ansehen, dann am Regler ziehen | Die Prozentangabe steht **ausschließlich** unter dem Namen und folgt dem Ziehen; am Reglergriff steht keine zweite |
| Eigene Lichtfarbe (#28) | Farblampe auf Rot, Lampe mit Farbtemperatur auf warm, Lampe nur mit Helligkeit — je eine Karte, `use_light_color` Standard | Slider, Icon und Power-Button rot bzw. warmweiß; die Lampe ohne Farbe zeigt `accent_color`. Am Farbrad ziehen: die Farbe folgt sofort. Mit `use_light_color: false` überall `accent_color` |
| Aktionen (#42) | `compact: true`, `tap_action: toggle`, `icon_tap_action: more-info`, `hold_action: navigate` | Tipp auf die Kachel schaltet (mit `transition`), Tipp aufs Icon öffnet More-Info, langes Drücken navigiert und schaltet **nicht** zusätzlich. Ohne die drei Optionen verhält sich die Karte wie vorher (Icon schaltet, Rest öffnet More-Info) |
- [ ] `wave_style: expressive` und `expressive_wide`: Ziehen und Pfeiltasten;
      bei wenig Helligkeit steht das Symbol rechts vom Griff; mit
      `hide_handle_when_off` ist der Balken bei ausgeschaltetem Licht leer

## M3 Battery Card

| Test | Schritte | Erwartung |
|---|---|---|
| Auto-Discovery-Anzahl | `auto_discover: true`, Konsole/Editor prüfen | Anzahl gefundener Batterie-Entities plausibel (`device_class: battery` + `%`-Sensoren) |
| Namens-Override in Auto-Discover-Modus | `entities: [{entity: ..., name: "Custom"}]` **zusätzlich zu** `auto_discover: true` | Eintrag wirkt als Override (Name/Icon), ersetzt nicht die automatische Liste |
| `name_strip` | Entität mit „ Battery Level“-Suffix | Suffix verschwindet aus der Zeilenbeschriftung |
| Stufenfarben | Werte in critical/low/medium/ok-Bereiche verschieben | Füllfarbe der Zeile und Textfarbe wechseln an den `thresholds`-Grenzen |
| `max_level` | `max_level: 30`, `max_visible: 0`; dann mit `max_visible: 3` und drei nicht verfügbaren Sensoren; `show_healthy_toggle: false`; Feld im Editor setzen und leeren | Nur Batterien bis 30 % und nicht verfügbare als Zeilen, Rest hinter „N weitere“; tote Sensoren belegen keinen der 3 Plätze; ohne Schalter kein Button; leeres Feld entfernt die Option |
| Zeilenfüllung | Werte 0 %, 5 %, 50 %, 100 % | Die Zeile selbst ist bis zum Ladestand getönt, wie die Zeilen der Power-List-Karte; kein separater Balken unter dem Namen. Bei 0 % keine Füllung, die Prozentzahl steht weiter rechts |
| Füllung kompakter Zeilen | `max_visible` überschreiten, Erweitern-Button tippen | Auch die kompakten Zusatzzeilen sind bis zum Ladestand gefüllt; Name und Prozent bleiben über der Füllung lesbar |
| Füllung ändert sich | Wert eines Sensors in Dev-Tools ändern, einmal ohne und einmal mit Umsortierung | Die Füllung gleitet in 600 ms auf die neue Breite, in Haupt- und kompakten Zeilen, auch wenn die Zeile dabei den Platz wechselt; unter Reduced Motion bzw. `animation: off` springt sie |
| Sortierung | Mehrere Entitäten mit unterschiedlichen Werten + eine `unavailable` | `unavailable` immer zuerst, danach aufsteigend nach Wert |
| `max_visible` + Erweitern-Button | Mehr Entitäten als `max_visible` | „N weitere anzeigen“/„Einklappen“ toggelt kompakte Zusatzzeilen mit FLIP-Animation |
| Manuelle Ausschlüsse | `exclude_entities` mit einer Entity-ID aus der Auto-Discovery | Diese Entität erscheint nirgends, auch nicht hinter dem Erweitern-Button |
| Ausschluss bei fester Liste | `auto_discover: false`, eine Entität in `entities` **und** in `exclude_entities` | Die Entität erscheint trotzdem: `exclude_entities` wirkt nur auf die Auto-Discovery. Aus einer festen Liste wird sie entfernt, indem man sie aus `entities` nimmt |
| Ladezustand (#112) | `show_charging: true`, Handy mit Companion-App am Ladegerät | Prozentwert wird zum grünen Chip mit pulsierendem Blitz, Icon zum Lade-Akku; Icon und Balken behalten die Stufenfarbe. iOS „Not Charging“ und Android „discharging“ zählen als nicht ladend |
| `charging_entity` / `charging_color` | Gerät ohne eigenen Ladesensor, `charging_entity` am Eintrag setzen; `charging_color: blue` | Blitz-Chip erscheint nach dem gesetzten Sensor; Chip in der gesetzten Farbe |

## M3 Media Card

| Test | Schritte | Erwartung |
|---|---|---|
| Feature-Erkennung | Player ohne `PREVIOUS_TRACK`/`NEXT_TRACK` (Chromecast mit lokaler Datei) gegen einen mit (derselbe Player über Spotify) | Fehlende Knöpfe fehlen ganz, kein ausgegrauter Platzhalter; über Spotify erscheinen sie |
| Play/Pause-Morph | Zwischen Wiedergabe und Pause umschalten | Fläche morpht Kreis ↔ Squircle, Symbol blendet über, kein Layout-Sprung |
| Ohne Pause-Feature | Player, der nur `STOP` meldet | Stopp-Symbol statt Pause, Aufruf geht an `media_stop` |
| Repeat dreistufig | Repeat mehrfach tippen | aus → alle → einer → aus, bei „einer" das `repeat-once`-Symbol |
| Fortschrittswelle | Wiedergabe pausieren | Welle ebbt animiert auf eine gerade Linie ab, springt nicht |
| Live-Stream | Radio-Stream ohne `media_duration` | Wanderndes Wellensegment, „Live"-Chip statt Restzeit |
| Restzeit | `time_display` umschalten | `remaining` zeigt `-2:21`, `total` die Gesamtdauer |
| Spulen | Auf dem Fortschritt ziehen | Zeitangabe links folgt dem Griff, nicht dem Player; höchstens ein `media_seek` je 200 ms |
| Ohne Metadaten | Chromecast mit lokaler Datei (Default Media Receiver) | Interpret/Album/Titel aus dem Pfad abgeleitet, Interpret nicht doppelt im Titel |
| Tracknummer | Titel `07 - Enjoy the Silence` und `365 Dreams - My Way` | Erster gekürzt, zweiter unangetastet |
| Cover-Farbe | Dunkles Cover mit kleinem farbigem Motiv | Akzent nimmt die Motivfarbe an, Symbol auf gefüllter Fläche bleibt lesbar |
| Ohne Cover | Player ohne `entity_picture` | Verlaufsfläche mit Album-/Noten-Symbol, keine leere Kachel |
| Bibliothek | Zeile aufklappen, zwei Ebenen tief navigieren, Breadcrumb zurück | Skeletons beim Laden, Breadcrumb stimmt, Zurück funktioniert |
| Bibliothek: große Ebene | Ordner mit >100 Einträgen öffnen | 100 Zeilen plus Hinweis „… und N weitere", Oberfläche bleibt flüssig |
| Bibliothek: abspielen | Abspielbaren Eintrag antippen | Wiedergabe startet, Karte übernimmt den neuen Titel |
| Warteschlange | Player mit und ohne Queue | Mit: zweiter Reiter und „Als Nächstes: …"; ohne: kein leerer Reiter, Zeile liest „Bibliothek durchsuchen" |
| `hide_when_idle` (#244) | Dashboard mit inaktivem Player und leerer Warteschlange neu laden, dann Wiedergabe starten und stoppen | Beim Laden blitzt die Karte nicht auf. Beim Stopp bleibt sie bis zur Antwort sichtbar und verschwindet nur bei leerer Warteschlange. |
| `show_browser: false` | Option setzen | Bereich verschwindet vollständig |
| Cover über Music Assistant (#49) | MA-Player, Dashboard über https (Nabu Casa/App) | Cover erscheint, Akzent nimmt die Coverfarbe an (Bild kommt aus `entity_picture_local`) |
| Lautstärke-Aktionen (#49) | `volume_down_action`/`volume_up_action` auf Skripte setzen | Statt Regler zwei Knöpfe Leiser/Lauter, jeder ruft sein Skript; ist nur eine Aktion gesetzt, ist der andere Knopf ausgegraut |
| Nur Lautstärke-Stufen | Player mit `VOLUME_STEP`, ohne `VOLUME_SET` | Knöpfe Leiser/Lauter rufen `volume_down`/`volume_up` |
| Ohne Lautstärke/Chips (#49) | `show_volume: false`, `show_device_chip: false`, `show_source_chip: false` | Zeile bzw. Chips verschwinden, kein leerer Abstand |
| Kompakt-Layout (#49) | `playing_layout: compact`, Titel abspielen, pausieren, vor/zurück | Eine Zeile mit Cover, Titel (bis zwei Zeilen), Interpret, Zurück/Play/Weiter; darunter Welle mit Zeiten, spulbar; Musik-Knopf am Ende der Welle |
| Mini-Layout (#49) | `playing_layout: mini` | Nur die Zeile, dünner Fortschrittsbalken unter dem Titel, Knöpfe Musik/Play/Weiter |
| Kompakt/Mini mit Playername & Lautstärke | `playing_layout: compact` bzw. `mini` mit `show_device_chip: true`, `show_volume: true` | Spielername erscheint als dezente Zeile über dem Titel (nicht doppelt, wenn Titel = Name); schmale Lautstärke-Welle (oder Leiser/Lauter) unter dem Fortschritt; ohne die Optionen unverändert. Im Editor folgen die Standardwerte dem Layout, reine `full`-Optionen bleiben ausgeblendet |
| Kassette (#97) | `style: cassette`, Titel abspielen, pausieren, spulen; `year: 1975` und ohne Jahr; Player aus | Etikett mit Cover, Papierstreifen (Titel, Künstler · Album · Jahr, rotes A); Naben drehen nur beim Abspielen gegen den Uhrzeigersinn, volle Spule langsam, leere schnell; Pause läuft sanft aus; Spulen setzt die Wickel sofort; altes Jahr vergilbt das Etikett, gleiches Album sieht immer gleich aus; aus: leeres Etikett, Tipp öffnet Details |
| Lautsprecher wählen | `output_players` mit zwei Playern, `artwork_action: output` | Lautsprecher-Knopf (und Cover) öffnen die Liste; gruppierbarer Player: Auswahl nimmt dazu, zweiter Tipp nimmt raus; Music Assistant: Wiedergabe zieht um |
| Musikauswahl als Sheet (#49) | Im Kompakt-Layout den Musik-Knopf tippen, Titel wählen; erneut öffnen, nach unten wischen; Zurück-Geste am Handy | Sheet von unten mit Warteschlange/Bibliothek, Karte wird nicht höher; Titel startet und Sheet schließt; Wischen und Zurück-Geste schließen es, ohne die Ansicht zu verlassen |
| Kompakt auf dem Handy (#49) | Kompakt-Layout auf schmalem Handy | Knöpfe rücken zusammen, Titel bleibt lesbar (zweizeilig) |
| Sheet am Kopf wegwischen (#50) | Am Handy ein Popup, das Detail-Sheet und das Musik-Sheet öffnen, auf dem Kopf bzw. im Inhalt (oben) nach unten wischen; dann eine lange Liste scrollen, nach oben, seitlich wischen | Sheet folgt dem Finger und schließt; gescrollte Liste scrollt erst zurück, statt das Sheet zu ziehen; seitliche Wischer und Schieberegler im Sheet funktionieren weiter |
- [ ] `volume_style: expressive_wide`: kein Stumm-Knopf; einen stummen Player
      mit dem Regler lauter ziehen hebt „Stumm“ auf

## M3 Weather Card

| Test | Schritte | Erwartung |
|---|---|---|
| Vorhersagearten | Entität nur mit täglicher bzw. nur mit stündlicher Vorhersage | Kurve rendert oder fällt sauber weg, kein leerer Bereich |
| Sonnenmarker | `sun.sun` beobachten | Auf-/Untergangsmarker sitzen an der richtigen Stelle der Zeitachse |
| Niederschlagsbalken | Vorhersage ohne Niederschlagsdaten | Balkenreihe entfällt, Kurve bleibt |
| 12/24 Stunden | `show_clock: true`, `hours: 12`; Profil Englisch, `time_format: "24"`; dann `auto` mit Englisch (UK) | Uhr und Stunden unter der Kurve zeigen immer dasselbe Format: beide Male 24 h |
| Eigene Sensoren (#46) | `sensors.temperature` und `sensors.uv_index` auf zwei Sensoren, Chip `uv_index` an; dann einen Sensor `unavailable` setzen | Temperatur und UV kommen aus den Sensoren (UV ohne Einheit, Temperatur aktualisiert sich mit dem Sensor). Der nicht erreichbare Sensor fällt auf den Wert der Wetter-Entität zurück; fehlt der auch, verschwindet der Chip |
| `tap_action` (#46) | `tap_action: navigate` | Tipp auf die aktuelle Wetterzeile navigiert; ohne Option öffnet er wie bisher die More-Info, mit `action: none` ist die Zeile nicht klickbar |

## M3 Presence Card

| Test | Schritte | Erwartung |
|---|---|---|
| Auto-Discovery | Ohne `entities` konfigurieren | Alle `person`-Entitäten erscheinen |
| Ohne Bild | Person ohne `entity_picture` | Initialen statt Avatar |
| Kartenintegration | `show_map: true` | Karte lädt, keine Konsolenfehler bei fehlenden Koordinaten |
| Karte ohne native Map-Card (#26) | `show_map: true` auf einer Ansicht ohne HA-Kartenkarte, Seite neu laden | Karte erscheint trotzdem |
| Kompakt | `layout: compact` mit zwei und mit fünf Personen | Keine Kopfzeile, je Person eine 44px-Kachel (Avatar, Name, „unterwegs · 2 h“); bis zwei Personen 80px hoch; bricht auf schmaler Karte um; zu Hause solide Personenfarbe, sonst Tönung |
| Aktion pro Person (#39) | `person_actions` mit `navigate` für zwei Personen, eine dritte ohne Eintrag, dazu ein karten-weites `hold_action` | Jede der zwei öffnet ihre Seite, die dritte die More-Info (oder die karten-weite `tap_action`); langes Drücken nimmt die eigene `hold_action` der Person, sonst die der Karte |
| Ohne Rahmen (#39) | `layout: compact`, `frameless: true`, zwischen anderen Karten in einer Sections-Ansicht | Keine Fläche, kein Rand, kein Innenabstand um die Pillen; die Pillen stehen bündig im Raster wie Button-Karten |

## M3 Climate Overview Card

| Test | Schritte | Erwartung |
|---|---|---|
| Bereichserkennung | `auto_discover: true` ohne Räume | Räume aus HA-Bereichen, Temperatur und Feuchte je Raum |
| Raum ohne Feuchtesensor | Raum mit nur Temperatur | Feuchtewert entfällt, Zeile bleibt intakt |
| Trend | Verlauf abwarten | Trendpfeil erscheint erst mit ausreichend Historie |
| Feuchte öffnet ihre eigene Entität | Raum mit eigenem Feuchtesensor, auf die Prozentzeile unten tippen | more-info **des Feuchtesensors** öffnet sich, nicht das der Temperatur |
| Temperatur bleibt oben | Auf Namen oder Temperatur derselben Kachel tippen | Es öffnet weiterhin, was `tap_action` sagt — die beiden Zonen verwechseln sich nicht |
| Trefferfläche | Am Handy knapp über dem unteren Kachelrand und ganz links/rechts auf Höhe der Prozentzahl tippen | Zählt überall als Feuchte-Tipp; die Zone ist die volle Kachelbreite, nicht nur der Text |
| Nur ein Dialog pro Tipp | Auf die Feuchte tippen | Genau **ein** Dialog öffnet sich; die Kachel darunter feuert nicht zusätzlich |
| Halten geht überall | Auf der Feuchtezeile lange drücken | `hold_action` läuft (Standard: Popup) — wie auf dem Rest der Kachel |
| Feuchte aus Thermostat-Attribut | Raum ohne eigenen Feuchtesensor, Wert kommt aus `current_humidity` | Zeile ist **nicht** tippbar, kein Press-Effekt; die ganze Kachel tippt wie bisher |
| Abschalten | `humidity_tap_action: {action: none}` | Zone verschwindet, die ganze Kachel tippt wieder als eine |
| Tastatur | Mit Tab auf die Feuchtezeile, Enter | Fokusrahmen sichtbar, Enter öffnet den Feuchte-Dialog |

## M3 Aquarium Card

| Test | Schritte | Erwartung |
|---|---|---|
| Fehlende Slots | Nur `water_temperature_entity` gesetzt | Übrige Kacheln entfallen, kein Platzhalter mit „–" |
| Kamera | `camera_entity` gesetzt, Banner aufklappen | Bild lädt, Aufklappanimation ruckelt nicht |
| Reinigungsintervall | Datum in Vergangenheit und Zukunft | Fälligkeit korrekt, Zustandsfarbe wechselt |
| Schloss als Gerätekachel | Ein `lock` als Geräte-Slot eintragen, auf- und abschließen | Aufgeschlossen zählt als „an" (Akzentfarbe, Text „An"), abgeschlossen als „aus" — seit dem Schloss-Farbtausch umgekehrt zu vorher |
| Füttern: Kachel | `feeding_entity` auf ein `input_datetime` mit Datum und Uhrzeit, Kachel „Füttern" tippen | Helfer steht auf jetzt; Kachel leuchtet, darunter „Um HH:MM"; Chip „Gefüttert HH:MM" |
| Füttern: Kalendertag | Helfer auf gestern 23:50 setzen | Kachel aus, „Nicht gefüttert" — es zählt der Kalendertag, nicht die letzten 24 Stunden |
| Füttern: überfällig | Helfer auf gestern, `feeding_due_time` auf eine Minute in der Vergangenheit | Chip „Nicht gefüttert" warnt (Warnfarbe); vor der Uhrzeit noch ohne Warnung. Der Wechsel kommt ohne Reload (Minutentakt der Karte) |
| Füttern: `input_button` | `feeding_entity` auf ein `input_button` | Tippen drückt den Button; Zustand und Uhrzeit kommen aus dessen Zeitstempel |
| Füttern: frischer Helfer | Neues `input_datetime` anlegen, ohne es zu setzen | Steht auf heute 00:00 und liest sich als „gefüttert" — bekannte Eigenheit von HA, einmal zurücksetzen |
| Füttern: Erinnerung anlegen | Editor → Wartung → Füttern → Dienst wählen, Erinnerung einschalten | Eine Automation entsteht (Zeit, Benachrichtigungs-Aktion, Helferwechsel); ausschalten entfernt sie wieder |
| Füttern: Benachrichtigung | Uhrzeit kurz in die Zukunft, nicht füttern | Benachrichtigung mit Knopf „Gefüttert ✓" kommt; Knopf tippen setzt den Helfer und die Benachrichtigung verschwindet. Bereits gefüttert: keine Benachrichtigung |
| Füttern: Taster | Helfer anders setzen (Kachel, Taster), während die Benachrichtigung offen ist | Benachrichtigung verschwindet auf allen Handys (per `tag`) |
| Neues Layout: alte Konfiguration | Eine Karte von vor 2.16 ohne Änderung laden | Neues Layout, alle Geräte, Füttern und Säubern da; Heizer und Pumpe schalten nicht, ein Tipp öffnet die Details |
| Neues Layout: Temperatur | Wasser unter den Sollbereich (z. B. Soll höher stellen) | Zahl und Punkt koralle, Pill „X K unter Soll“, bei laufendem Heizer „· Heizer läuft“; Heizer an mit 0 W: Zeile „zieht keinen Strom“ |
| Neues Layout: Lichtplan | Plan mit Pause und Phase über Mitternacht | „Tag“/„Pause“/„Nachtruhe“ und „Licht bis/ab“ stimmen; Balken teilt die Mitternachtsphase richtig |
| Neues Layout: Pflege | Bei fälligem Füttern „Gefüttert“ tippen, dann „Rückgängig“ | Helfer steht auf jetzt, Zeile „Heute erledigt“; Rückgängig setzt den alten Zeitpunkt zurück |
| Neues Layout: Rückfrage | Ein Gerät mit `mode: confirm` tippen | Dialog fragt; Abbrechen schaltet nicht, Bestätigen schaltet |
| Neues Layout: nicht erreichbar | Ein Gerät auf `unavailable` | Gedimmt mit Warn-Badge, Tippen tut nichts |
| Kompakt / eingeklappt | `variant: compact`; bzw. `collapsible: true` und einklappen | Eine Zeile: Phase, offene Aufgaben, Temperatur; Tippen öffnet die Details bzw. `tap_action` |
| Kamera | `camera_mode: button` bzw. `banner` | Knopf öffnet das Livebild im Sheet; Banner zeigt das Standbild hinter dem Kopf, ohne Bild wieder der Knopf |
| Klassisch | `variant: classic` | Exakt das alte Layout |

## M3 Updates Card

| Test | Schritte | Erwartung |
|---|---|---|
| Ohne Updates | Alle `update.*` auf „aktuell" | Ruhezustand statt leerer Liste |
| Installation | Update auslösen | Knopf morpht in den Busy-Zustand, Fortschritt sichtbar |
| Backup-Warnung | Letztes Backup älter als `backup_warn_days` | Warnhinweis erscheint |

## M3 NAS Card

| Test | Schritte | Erwartung |
|---|---|---|
| Offline | NAS-Entitäten auf `unavailable` | Offline-Zustand nach `offline_minutes`, keine `NaN`-Werte |
| Schwellwerte | Disk-/Temperaturwerte über Warn- und Kritisch-Schwelle | Farbwechsel an beiden Schwellen |

## M3 System Card

| Test | Schritte | Erwartung |
|---|---|---|
| Reines Rendering | Karte platzieren | Rendert ohne `hass`-Zustand, keine Konsolenfehler |

## M3 Supply Card

| Test | Schritte | Erwartung |
|---|---|---|
| Hero-Wechsel | Zeile antippen | Angetippter Vorrat wird zum Hero, Animation sauber |
| Punkte vs. Balken | Vorrat unter und über 40 Einheiten | Unter 40 ein Punkt je Einheit, darüber ein Balken |
| Stepper-Wiederholung | +/- gedrückt halten | Wert läuft weiter, stoppt beim Loslassen |
| Nachfüllen | „Packung nachgefüllt" antippen | Zähler springt um die Packungsgröße |

## M3 Todo Card

| Test | Schritte | Erwartung |
|---|---|---|
| Hinzufügen | Eintrag oben und unten (`add_position`) | Landet an der konfigurierten Stelle |
| Duplikat | Vorhandenen Eintrag erneut eingeben | Bestehender Eintrag pulst, keine zweite Zeile |
| Abhaken | Häkchen antippen | Morph vom Ring zum gefüllten Squircle |
| Schnellwahl-Chips | Quelle auf Supply-Karten stellen | Knappster Vorrat zuerst als Chip |
| Umbenennen/Löschen | Zeile lange drücken | Dialog erscheint, beide Aktionen wirken |
| Nicht-Admin (#32) | Dashboard mit einem Benutzer ohne Adminrechte öffnen | Einträge erscheinen; im HA-Log kein „Unauthorized“ |
| Listenauswahl | `entities` mit drei `todo.*`-Listen setzen, Kopfzeile antippen | Menü öffnet unter dem Namen, aktuelle Liste markiert; Auswahl wechselt die Liste ohne Flackern der alten Einträge |
| Auswahl merken | Liste wechseln, Dashboard neu laden, dann auf einem zweiten Gerät desselben Benutzers öffnen | Gewählte Liste bleibt; `entity` gilt nur, solange noch nichts gewählt wurde |
| Auswahl per Tastatur | Namen mit Tab fokussieren, Enter oder Leertaste | Menü öffnet; Escape schließt, Fokus bleibt am Namen; Screenreader nennt Liste und „Liste auswählen“ |
| Liste fehlt | Eine der Listen in HA entfernen oder umbenennen | Karte zeigt die nächste vorhandene Liste, keine Fehlerkarte |
| Eine Liste | Nur `entity` oder `entities` mit einer Liste | Kopfzeile wie bisher, kein Pfeil, `name` wirkt |
| Hell/Dunkel, schmal | Menü in beiden Themes und auf Handybreite öffnen; Name sehr lang | Menü lesbar, Name wird gekürzt, Pfeil bleibt sichtbar |
| Alle Listen | Weder `entity` noch `entities` setzen | Kopfzeile zeigt eine Auswahl mit allen `todo.*`-Listen, nach Name sortiert |
| Filter | `include_labels`, `exclude_entities` und `include_area` einzeln setzen | Nur passende Listen im Menü; in HA ausgeblendete Listen fehlen (mit `entities` benannt erscheinen sie) |
| Neue Liste | Eine zum Filter passende Liste anlegen, Dashboard offen lassen | Liste erscheint im Menü ohne Neuladen; die gespeicherte Auswahl bleibt |
| Keine Treffer | Filter so setzen, dass nichts passt | Hinweis „Keine Todo-Listen gefunden“ statt einer leeren Karte |
| Editor | `entity` leeren und Filter im Editor setzen | Felder zeigen die Auswahl; geleerte Felder verschwinden aus dem YAML |

## M3 Time Card

| Test | Schritte | Erwartung |
|---|---|---|
| Darstellungsvarianten | Stepper und Scroll-Räder durchschalten | Beide bedienbar, gleicher Wert |
| Rad-Drag vs. Swipe | Auf einem Dashboard mit Swipe-Plugin am Rad ziehen | Ansicht wechselt nicht |
| 12-Stunden-Format | HA-Locale auf 12h stellen | AM/PM korrekt, ARIA-Bereich passend |
| Übernehmen-Knopf | Sichtbarkeit umschalten | Wert wird sofort bzw. erst beim Übernehmen geschrieben |

## M3 Occupancy Card

| Test | Schritte | Erwartung |
|---|---|---|
| Auto-Discovery | Ohne Sensorliste | Räume aus HA-Bereichen, „X von Y Räumen belegt" |
| Zeitleiste | Sensor auslösen | Streifen aktualisiert sich ohne Wartezeit auf den Minutentakt |
| „belegt seit" | Sensor länger als eine Stunde aktiv | Wechsel von Minuten- auf Stundenangabe |

## M3 Cover Card

| Test | Schritte | Erwartung |
|---|---|---|
| Fähigkeiten | Cover mit Position, mit Lamellen, nur Auf/Zu | Nur die tatsächlich unterstützten Bedienelemente |
| `switch_pair` | FingerBot-artiges Paar ohne Rückmeldung | Tastenfeedback zeigt den ausgelösten Befehl |
| Gruppenmodus | Mehrere Zeilen, davon eine `switch_pair` | Jede Zeile eigenständig bedienbar |
| Drag | Position ziehen | Höchstens ein Aufruf je 200 ms, Wert setzt sich nach dem Loslassen |
| Vorschau-Stil (#51) | `preview_style` auf `shutter`, `curtain`, `curtain_split`, dann `auto` an einem Rollladen und einem Vorhang | Rollladen von oben, Vorhang von einer Seite, zwei Hälften zur Mitte; Symbol und Knöpfe passen jeweils dazu (übereinander hoch/runter; beim Vorhang nebeneinander links/rechts bzw. auseinander/zusammen); `auto` folgt der Geräteklasse |
| Anordnung der Knöpfe (#51) | `button_layout: stacked` an einem Vorhang, `side` an einem Rollladen, dann `side` mit `show_preview: false` | Vorhang übereinander, Rollladen nebeneinander; ohne Vorschau bleiben die Knöpfe gut antippbar hoch |

## M3 Availability Card

| Test | Schritte | Erwartung |
|---|---|---|
| Ein Gerät, mehrere Entitäten | Zigbee-Gerät mit mehreren Entitäten vom Strom nehmen | Erscheint genau einmal; Knöpfe, Update- und Diagnose-Entitäten halten es nicht „online“ |
| Gruppen und Farben | Ein Gerät frisch offline, eins seit Stunden, eins seit über einem Tag | „Gerade ausgefallen“ bis `recent_minutes`, dann „Länger offline“; Bernstein, ab `critical_hours` rot; Untertitel „1 seit über einem Tag“ |
| Neustart | HA neu starten, während ein Gerät seit Tagen offline ist | Danach weiter „seit X Tagen“, nicht „seit 2 Min.“ |
| Ausschlüsse | `exclude` mit Gerät, Integration, Bereich, Muster `sensor.*_linkquality` | Ausgeschlossenes taucht nicht auf, „von Y“ zählt es nicht |
| Stummschalten | Glocke tippen, dann „Rückgängig“; Glocke halten (Rechtsklick, Kontextmenü-Taste, Umschalt+Enter) | Snackbar 5 s mit Rückgängig; Menü 1 Std./24 Std./7 Tage/Bis wieder online |
| Dauerhaft stumm (#Wunsch 12.11.) | Gerät „dauerhaft“ stummschalten, wieder einschalten, erneut ausschalten | Bleibt stumm, steht in der Stumm-Liste mit „dauerhaft“; Aufheben dort zeigt es wieder |
| Geräteübergreifend | Am Rechner stummschalten, am Handy öffnen | Auch dort stumm; kommt das Gerät zurück, ist die Stummschaltung weg |
| Alles online | Alle Geräte erreichbar | Eine Zeile mit grünem WLAN-Symbol, „Y Geräte überwacht“, „Alle online“ |
| Tipp auf eine Zeile | Als Admin und als Nicht-Admin | Admin: Geräteseite; sonst Details der Hauptentität |
| Still-Erkennung | `stale_hours` + `stale_integrations` | Nur Geräte dieser Integrationen, mit Uhr-Symbol und „still seit …“ |
| Benachrichtigung | Im Editor Empfänger wählen, `notify_minutes: 1`, „auch wenn wieder da“; Gerät mit mehreren Entitäten vom Strom, nach 2 Min. wieder an | Eine Meldung „… seit 1 Min. nicht erreichbar“, nicht eine pro Entität; nach dem Einschalten eine „wieder erreichbar“. Dauerhaft stumme Geräte melden nichts; „Ausführen“ in der Automatisierung schickt eine Testmeldung |

## M3 Network Card

| Test | Schritte | Erwartung |
|---|---|---|
| Mehrere Quellen | Ein Gerät per `device_trackers` und per `clients_entity` | Eine Zeile; Werte der zuerst genannten Quelle, Lücken aus der zweiten |
| Erststart | Speicher leer (`frontend/get_user_data` → null), Karte öffnen | Nichts als neu; alle Geräte im Speicher als bekannt |
| Neues Gerät | Danach ein Gerät dazu | „neu vor X“ in Blau, blauer Hinweis „1 neues Gerät im Netz“; Tipp setzt Filter Neu |
| Bekannt/Benennen | „Bekannt“, „Benennen“ (Name, Icon), jeweils Rückgängig; an anderem Gerät öffnen | Snackbar mit Rückgängig; Zustand auch am anderen Gerät |
| Private MAC | Gerät mit `x2/x6/xA/xE`-MAC; `random_mac_handling` flag / merge_by_name / ignore | „private Adresse“; mit gleichnamigem Gerät zusammengeführt; ausgeblendet |
| Probleme | Signal −80 dBm, zwei MACs mit einer IP, `reconnects` mit 12 Wechseln, `problem_template` | Bernstein-Text, mehrere als „… +1“; Hinweis bernstein nur ohne neue Geräte |
| Router-Kacheln | Nur `download` gemappt | Eine Kachel über die ganze Breite, keine Lücke; `unavailable` → Kachel fehlt |
| Suche + Filter | Filter WLAN, Suche nach IP-Teil | Beides zusammen; bei Suche/Filter alle Treffer, sonst `max_items` + „weitere anzeigen“ |
| Datenschutz | Liste und Detail-Sheet ansehen | MAC nur im Sheet vollständig |

## M3 Leak Card

| Test | Schritte | Erwartung |
|---|---|---|
| Alarm | Feuchtesensor auf `on` | Lauter Alarmzustand, Karte hebt sich ab |
| Veraltet | Sensor lange ohne Update | „veraltet"-Zustand statt fälschlich „OK" |
| Absperren | Mit `confirm_shutoff` zweimal tippen | Erster Tap schärft, zweiter löst aus; nach 4 s wieder entschärft |
| Absperr-Domänen | `valve`, `switch` und `cover` als Absperrentität | Jeweils korrekter Dienstaufruf |

## M3 Waste Card

| Test | Schritte | Erwartung |
|---|---|---|
| Hero | Sensor mit 0, 1 und mehreren Tagen | „nächste Abfuhr in N Tagen" korrekt, heute als Sonderfall |
| Mehrere Tonnen am selben Tag | Zwei Sensoren mit gleichem Tag | Hero zeigt „N Tonnen" mit Mehrfach-Icon |
| Zeitleiste | Zwei Wochen Vorschau | Marker an den richtigen Tagen |
| Zeitleiste: Punkte am Rand | Eine Tonne mit **0** Tagen und eine mit genau `timeline_days` | Beide Punkte liegen **vollständig** innerhalb der Leiste, nichts hängt links oder rechts über |
| Zeitleiste abschaltbar | `show_timeline: false` | Leiste samt Beschriftung verschwindet, Hero und Zeilen rücken zusammen, kein Leerraum |
| Eskalation ist rot, nicht grau | `mode: reminder`, nächste Tonne ist **Restabfall** (graue Vorgabefarbe), Frist unterschritten | Hero-Fläche und Kartenrand werden rot getönt; das Hero-Icon behält das Grau der Tonne, damit erkennbar bleibt **welche** Tonne |
| Eskalation färbt die Zeilen nicht um | Derselbe Zustand | Die Zeilen darunter behalten ihre Tonnenfarben, nur der Hero wechselt |
| Erinnerung: Auswahl der Tonnen | Im Editor unter „Welche Tonnen erinnern" nur Altpapier wählen, Automatisierung speichern | In der erzeugten Automatisierung steht **nur** der Papier-Sensor in `bins`; die anderen lösen nichts aus |
| Erinnerung: ohne Auswahl gelten alle | Auswahl leer lassen, speichern | Alle konfigurierten Tonnen stehen in `bins` — Verhalten wie vor der Option |
| Erinnerung: eine Nachricht, nicht vier | Zwei Tonnen am selben Tag fällig, Erinnerung auslösen | **Eine** Benachrichtigung, die beide Tonnen nennt |
| Entfernte Tonne in der Auswahl | Eine Tonne aus `entities` löschen, die noch in `notify_entities` steht | Sie wird ignoriert, die Automatisierung bleibt gültig, kein Fehler beim Speichern |

## M3 Clock Card

Reine Anzeigekarte — sie liest keine Entität, nur die optionalen Extras tun das.

- [ ] Alle fünf Stile rendern: `tiles`, `shapes`, `lockscreen`, `scallop`, `ring`
- [ ] **Sichtbarkeit:** Karte aus dem Sichtbereich scrollen und in den
      Entwicklerwerkzeugen prüfen, dass keine Frames mehr laufen. Wieder
      hereinscrollen — die Uhr springt sofort auf die aktuelle Zeit, statt dort
      weiterzulaufen, wo sie stehengeblieben ist.
- [ ] **Takt:** Ohne Sekunden und ohne Formbewegung darf kein
      `requestAnimationFrame` mehr laufen; die Karte wacht nur zur vollen Minute auf.
- [ ] Minutenwechsel: bei `tiles` rollt **nur** die Kachel, die sich ändert;
      bei `shapes` poppt nur die geänderte Ziffer
- [ ] Stundenwechsel: `15:59 → 16:00` — die führende „1" bleibt stehen
- [ ] `ring` mit `ring_animation: drain`: beim Umlauf leeren sich die Segmente
      **rückwärts**, nicht alle gleichzeitig
- [ ] `ring` mit `show_seconds: false` wird zum Stundenring (ein Segment je Minute)
- [ ] `animation: off` und Systemeinstellung „Bewegung reduzieren": Formen
      **stehen still, verschwinden aber nicht**
- [ ] Zeitzone: gültige IANA-Zone wirkt; unsinnige Zone fällt auf Systemzeit
      zurück, ohne die Karte zu zerstören
- [ ] 12-Stunden-Format: führende Null der Stunde entfällt, AM/PM-Chip erscheint
- [ ] Karte schmaler als 240 px: Kacheln und Schriftgrößen schrumpfen
- [ ] **Masonry-Ansicht:** alle fünf Stile rendern mit Höhe > 0
- [ ] Editor: Sektion „Formen" nur bei shapes/lockscreen/scallop, „Kacheln" nur
      bei tiles, `ring_animation` nur bei ring
- [ ] Editor: Zeitzonenfeld leeren → die Option verschwindet aus der Konfiguration
      (statt als leerer String gespeichert zu werden)
- [ ] Extras: Sonnen-Chip zeigt Untergang, solange die Sonne steht, sonst Aufgang
- [ ] Extras: `progress_range: custom` mit `08:00`/`17:00` rechnet gegen diesen
      Bereich, nicht gegen den ganzen Tag

## M3 Status Card

Die Zuordnung ist der eigentliche Prüfgegenstand, nicht das Layout.

- [ ] Alle vier Layouts rendern: `auto` (Hero bei einem, Raster ab zwei),
      `hero`, `grid`, `row`
- [ ] **Regelreihenfolge:** eigene `states` gewinnen vor der `preset`-Liste;
      innerhalb der Liste gewinnt die erste passende Regel
- [ ] Regel ganz ohne Bedingung fängt alles ab — als letzter Eintrag gedacht,
      als erster Eintrag verdeckt sie absichtlich alles danach
- [ ] Kaputter regulärer Ausdruck (z. B. `[` im Editor halb getippt) zerstört
      die Karte nicht, die Regel greift einfach nicht
- [ ] `above`/`below` gegen einen nicht-numerischen Zustand greifen nicht,
      statt auf `NaN` hereinzufallen
- [ ] Vorlagen sprechen die Sprache des Dashboards (`yes_no` → „Ja"/„Yes"),
      eine selbst gesetzte `label` bleibt dagegen wörtlich stehen
- [ ] Getroffene Regel mit `label`: die Einheit verschwindet („Ja kWh" ist
      falsch), ein eigenes `suffix` bleibt stehen
- [ ] **Optimistischer Tap:** `tap_action: toggle` schaltet die Anzeige sofort
      um. Entität anschließend absichtlich unerreichbar machen — die Anzeige
      fällt nach 2,5 s auf den echten Zustand zurück, statt hängen zu bleiben
- [ ] Nicht verfügbare Entität: „—", alles auf 0.4 gedimmt, **neutrale** Farbe
      statt der grünen des letzten guten Werts
- [ ] Fehlendes `attribute`: verhält sich wie nicht verfügbar
- [ ] `value_size: auto` stuft herunter: Zahl 40 px, kurzer Text 34 px, ab 12
      Zeichen 26 px; Karte schmaler als 200 px eine Stufe tiefer und Raster
      einspaltig
- [ ] Trend: `trend_inverted` dreht die Farbe, nicht die Pfeilrichtung; unter
      1 % Änderung steht „unverändert" statt „+0 %"
- [ ] Trend ohne Verlaufsdaten (frisch angelegte Entität): kein Chip, keine
      Fehlermeldung
- [ ] Beide Themes mit `test/contrast-audit.js` prüfen — der Wert im Hero sitzt
      auf der **getönten** Karte, nicht auf der Kartenfarbe

## M3 Heading Card

Die Karte zeichnet keine Karte — geprüft wird, dass sie sich trotzdem sauber
in das Raster einfügt und das Einklappen nichts kaputt macht.

- [ ] Alle vier Varianten rendern: `simple`, `status`, `divider`, `collapsible`
- [ ] Kein Rahmen, kein Glas, kein Schatten — die Überschrift schwebt zwischen
      den Karten, statt wie eine weitere Kachel zu wirken
- [ ] `show_icon: false` rückt den Titel an den linken Rand
- [ ] Sehr langer Titel: Ellipsis, vollständiger Text im `title`-Attribut
- [ ] Karte schmaler als 260 px: der Aktions-Button behält nur sein Icon
- [ ] **Zähler:** `count_entities` mit einer nicht verfügbaren Entität — sie
      zählt weder als an noch als aus, der Chip zeigt die verbleibende Zahl
- [ ] Aktions-Button: nach dem Tap morphen die Ecken und die Tönung hebt sich
      für eine halbe Sekunde (die einzige Rückmeldung, die er geben kann)
- [ ] **Einklappen:** genau die Karten bis zur nächsten Überschrift
      verschwinden; die nächste Überschrift und alles darunter bleiben stehen
- [ ] Zwei aufklappbare Überschriften in einem Abschnitt: jede besitzt nur
      ihren eigenen Block
- [ ] Reload: der Zustand bleibt (localStorage), mit `collapse_state_entity`
      auch auf einem zweiten Gerät
- [ ] `collapse_state_entity` zeigt auf eine nicht verfügbare Entität: es gilt
      `default_collapsed`, nicht stillschweigend „ausgeklappt"
- [ ] **Bearbeitungsmodus:** im Dashboard-Editor wird nicht eingeklappt, sonst
      wären ausgeblendete Karten nicht mehr erreichbar
- [ ] Eingeklappte Überschrift löschen: die ausgeblendeten Karten kommen zurück
      (kein `display: none` bleibt zurück)
- [ ] Masonry-Ansicht: erkennt die Karte das Layout nicht, fällt sie still auf
      `simple` zurück — kein Pfeil, der nichts tut
- [ ] Beide Themes prüfen: die Karte sitzt auf dem **Ansichts**-Hintergrund,
      nicht auf einer Kartenfläche; der Trennstrich mischt aus der Textfarbe
      und muss in beiden Themes sichtbar sein

## M3 Room Card

Die Erkennung ist der Prüfgegenstand — was die Karte anzeigt, hat sie selbst
gefunden.

- [ ] **Rauschfilter:** In einem Raum mit vielen Zigbee-Geräten enthält die
      Schalter-Kachel nur echte Schalter, keine Kindersicherungen und
      Status-LEDs (Entitäten mit `entity_category`)
- [ ] Bereich ohne erkennbare Geräte: nur Header und Chips, dazu der Hinweis —
      keine leeren Kacheln
- [ ] Neues Gerät im Bereich: die Kachel erscheint ohne Reload der Karte
      (Registry-Änderung lässt den Tick durch)
- [ ] Badge bei mehreren Geräten `{an}/{gesamt}`, bei genau einem der konkrete
      Zustand — Lüfterstufe, Zieltemperatur, Medientitel, Rollo-Position
- [ ] Kategorie, in der **jede** Entität nicht verfügbar ist: Badge „—",
      gedimmt auf 0.4, kein `role="button"`, kein Tap möglich
- [ ] Kategorie mit teilweise nicht verfügbaren Entitäten: der Tap schaltet
      **nur** die erreichbaren; der Nenner im Badge bleibt die Gesamtzahl
- [ ] **Geräteauswahl:** Kachel mit mehreren Geräten öffnet beim Tap die Liste;
      ein Tap auf eine Zeile schaltet **nur** dieses Gerät
- [ ] `category_picker_mode` fehlt oder ist `inline`: Geräteauswahl bleibt in
      der Karte; `dialog`: gemeinsamer M3-Dialog über dem Dashboard, auch bei
      minimaler Kartengröße und auf dem Handy, im hellen und dunklen Theme
- [ ] `categories[].category_picker_mode`: `inline` überschreibt globales
      `dialog`, `dialog` überschreibt globales `inline`; ohne Angabe wird die
      Karteneinstellung geerbt. Im Editor auf „Karteneinstellung übernehmen"
      zurücksetzen: der YAML-Override verschwindet
- [ ] Im Dialog: lange Liste scrollt per Touch in beide Richtungen, X und
      „Alles aus" / „Alle an" bleiben
      sichtbar; Zustandsänderungen erscheinen live, ausgeschlossene Geräte
      fehlen und nicht verfügbare Geräte werden nicht geschaltet
- [ ] Dialog mit Enter/Leertaste öffnen; Tab bleibt im Dialog, Escape,
      Hintergrund und X schließen ihn. Fokus kehrt ohne Scrollsprung zur
      Kachel zurück. Info-Button per Tastatur öffnet nur die Detailansicht
- [ ] Dialog mit `detail_mode: sheet` und `more_info`: Details öffnen sich über
      der Geräteauswahl; nach dem Schließen ist die Auswahl weiter bedienbar
- [ ] Dialog bei `animation: off` und reduzierter Bewegung ohne Animation;
      nach Entfernen der Karte bleibt kein blockierender Dialog zurück
- [ ] `category_tap: toggle`, eigene `tap_action` und einzelne Geräte behalten
      ihr Verhalten unabhängig von `category_picker_mode`
- [ ] In der Liste: nicht verfügbare Zeilen sind gedimmt und nicht antippbar,
      das Info-Icon öffnet die Detailansicht statt zu schalten
- [ ] „Alles aus" / „Alle an" wirken auf alle erreichbaren Geräte der Kategorie
- [ ] Liste schließt per Escape, per Klick auf den Hintergrund und per X —
      **mit** Ausblende-Animation, die Karte darunter bleibt bedienbar
- [ ] Zeilen laufen gestaffelt ein (26 ms Abstand), verlassen die Bühne aber
      gemeinsam; bei `animation: off` erscheint alles ohne Bewegung
- [ ] `badge`-Modus je Kategorie: `count` zählt immer, `state` zeigt immer den
      Zustand, `none` lässt die Zeile weg (nicht nur leer — sie fehlt)
- [ ] `category_tap: toggle` überspringt die Liste; eine Kachel mit genau einem
      Gerät schaltet immer direkt
- [ ] **Abgewählte Geräte** (`excluded_entities`) verschwinden aus der Kachel,
      aus dem Nenner im Badge und aus allem, was die Kachel schaltet
- [ ] Editor: die Geräteliste zeigt auch die abgewählten Geräte — sonst ließen
      sie sich nicht zurückholen
- [ ] Sauger und Schloss: der Tap öffnet die Detailansicht statt zu schalten
- [ ] Langer Druck öffnet `detail_path`, ohne dass beim Loslassen zusätzlich
      geschaltet wird
- [ ] Präsenz: Punkt pulsiert, Karte bekommt die Färbung, Untertitel „belegt · …"
- [ ] `presence_style: dot_only` — Punkt bleibt, Färbung weg; `none` — beides weg
- [ ] `animation: off` und „Bewegung reduzieren": der Punkt bleibt stehen,
      verschwindet aber nicht
- [ ] Temperatur-/Feuchte-Chip: eine in den HA-Bereichseinstellungen gesetzte
      Entität gewinnt gegen die device_class-Suche
- [ ] Verbrauchs-Chip erscheint erst über `power_threshold`
- [ ] Fenster-Chip: erscheint auch bei „alles zu"; bernstein mit Anzahl, sobald
      etwas offen ist; fehlt ganz, wenn der Bereich keinen solchen Sensor hat
- [ ] Fenstersensoren ohne Bereichszuordnung werden **nicht** erkannt —
      `window_entities` ist dafür da
- [ ] Kachel mit genau einem Gerät trägt dessen Namen, nicht die Gattung; der
      Raumname ist herausgestrichen, auch wenn er hinten oder in der Mitte steht
- [ ] Gerät, das genau wie der Raum heißt: die Kachel fällt auf den
      Kategorienamen zurück statt den Raumnamen zu wiederholen
- [ ] `strip_area_name` ist **aus** per Default — der Gerätename steht so da,
      wie er in HA heißt; die Beschriftung je Kachel überschreibt ihn immer
- [ ] `collapsible`: Pfeil in der Kopfzeile, Antippen der ganzen Kopfzeile
      klappt zusammen; der Untertitel bleibt sichtbar
- [ ] Eingeklappt bleibt kein toter Streifen unter der Kopfzeile stehen
- [ ] Zustand übersteht einen Reload; mit `collapse_state_entity` auch auf
      einem zweiten Gerät, und eine Automatisierung kann ihn setzen
- [ ] `animation: off`: klappt ohne Übergang, aber vollständig
- [ ] **Während** des Einklappens: die Sensor-Chips bleiben stehen, wo sie sind —
      kein Sprung nach oben in den ersten Frames
- [ ] Karte in einem Hintergrund-Tab einklappen, dann zurückwechseln: sie ist
      eingeklappt (ein gedrosselter Übergang friert sonst auf dem Startwert ein)
- [ ] Editor: die Kategorieliste zeigt genau die im Bereich erkannten Domains
      mit ihrer Anzahl; Auf/Ab schreibt `category_order`
- [ ] Editor: eine Kategorie-Überschreibung, die nur noch `domain` enthält,
      verschwindet wieder aus der Konfiguration
- [ ] Beide Themes mit `test/contrast-audit.js` prüfen — aktive Kacheln tragen
      Tinte auf einer Volltonfläche, inaktive auf einer neutralen Tönung
- [ ] **Chip öffnet seinen Verlauf:** Auf den Temperatur-Chip tippen — es
      öffnet More-Info *dieses* Sensors mit Graph; auf den Feuchte-Chip tippen
      öffnet den Feuchtesensor, nicht den Temperatursensor
- [ ] Fenster-Chip bei **einem** Kontakt ist tippbar und zeigt, wann zuletzt
      offen war; bei **mehreren** Kontakten bleibt er stumm — kein
      Press-Effekt, kein Zeigefinger, weil es keinen einzelnen Verlauf gibt
- [ ] Strom-Chip aus `power_entities` (Summe) bleibt stumm; ein einzelnes
      `power_entity` ist tippbar
- [ ] Ein Tipp auf einen Chip öffnet **nur** den Dialog — die Karte klappt
      nicht zusätzlich auf oder zu
- [ ] Mit Tab auf einen Chip, Enter: Fokusrahmen sichtbar, gleicher Dialog
- [ ] Bereichsbild (#43): `area_picture: icon` füllt das Icon-Feld (Karte gleich hoch, Punkt bleibt); `banner` zeigt einen Streifen oben über die volle Breite; ohne Option oder ohne Bild wie vorher
| `icon_tap_action` (#113) | `collapsible: true`, `icon_tap_action: navigate` | Tipp aufs Raum-Icon navigiert und klappt nicht; Tipp auf den restlichen Kopf klappt weiter auf und zu. Ohne die Option gehört das Icon zum Kopf |

## M3 Climate Overview — Thermostat-Tap

- [ ] Ohne `tile_tap_action`: ein Tap öffnet wie bisher den Sensordialog
- [ ] `tile_tap_action: thermostat`: der Tap öffnet das Thermostat des Raums,
      das sich in der Karte bedienen lässt
- [ ] Raum ohne auffindbares Thermostat: fällt auf den Verlauf zurück, der Tap
      läuft **nicht** ins Leere
- [ ] Über das Gerät gruppierter Raum (ohne Bereich): ein Thermostat, das am
      selben Gerät hängt wie der Temperatursensor, wird gefunden
- [ ] Raum ohne Bereich, dessen Thermostat an einem **anderen** Gerät hängt:
      findet nichts automatisch, `climate_entity` je Raum ist dafür da
- [ ] `climate_entity` sticht beide Automatiken
- [ ] Schließen per X und per Klick auf den Hintergrund, mit Ausblenden
- [ ] Das X quittiert den Druck (Radius-Morph) und dreht sich beim Schließen
      eine Vierteldrehung mit heraus — in beiden Blättern gleich
- [ ] `animation: off`: öffnet und schließt ohne Übergang

## M3 Leak Card — Liste kürzen

- [ ] `max_visible: 3` zeigt drei Sensoren plus „N weitere anzeigen"; der
      Umschalter klappt auf und wieder zu
- [ ] Ohne `max_visible` (oder 0) stehen alle Sensoren da wie bisher
- [ ] **Im Alarmfall** greift die Begrenzung nicht — alle Sensoren sind ohne
      zweiten Tap sichtbar
- [ ] Mit `collapse_ok` zusammen: erst öffnet sich die OK-Liste, darin gilt
      dann die Begrenzung; beide Umschalter sind unabhängig
- [ ] Weniger Sensoren als `max_visible`: kein Umschalter

## Touch-Feedback (alle Karten)

- [ ] **Auf einem Touchgerät** eine Kachel, Zeile oder Kopfzeile gedrückt
      halten: es erscheint **kein** graues Rechteck über dem Element. Die
      Rückmeldung ist der Radius-Morph, sonst nichts
- [ ] Besonders dort prüfen, wo ein antippbares Element bis an eine gerundete
      Kartenkante reicht — dort trat es zuerst auf (Kopfzeile der Raumkarte)

## M3 Humidifier Card

Der Prüfaufbau steht auf `m3-neu` und läuft absichtlich **ohne** humidifier-Entität:
`input_boolean.m3_entfeuchter`, `input_number.m3_ziel`, `input_select.m3_modus`,
`input_select.m3_luefter`, `input_number.m3_tank`, `input_boolean.m3_ionisator`.
Genau das ist der Fall, für den die Karte offen gebaut ist.

- [ ] Regler ziehen: der Zielwert folgt sofort, `input_number.m3_ziel` zieht
      gedrosselt nach (~200 ms), der Endwert kommt beim Loslassen an
- [ ] Pfeiltasten auf dem fokussierten Regler: ±1 %, mit Shift ±5 %
- [ ] Welle animiert nur, solange das Gerät läuft; bei „Aus" flacht sie ab
- [ ] Modus-Pillen: Tap schaltet `input_select.m3_modus` wirklich um, die
      aktive Pille morpht auf Radius 15 und volle Modusfarbe
- [ ] „Aus"-Pille schaltet das Gerät aus, ohne einen Modus zu setzen
- [ ] `mode_style: dropdown` (oder mehr als fünf Modi): Tap öffnet das Menü der
      Suite statt der Browser-Liste, der aktive Modus ist markiert, ein Tap auf
      einen anderen schaltet um
- [ ] Lüfterstufen: Balken-Icon füllt sich mit der Stufe, Tap schaltet
      `input_select.m3_luefter`
- [ ] Chips: Ionisator schaltet und morpht, Tank wird ab 70 % orange und ab
      95 % rot mit Text „Tank voll"
- [ ] Bei vollem Tank erscheint die Hinweiszeile „Tank leeren – Gerät pausiert"
- [ ] `layout: [slider, modes]` lässt Lüfterzeile und Chips wirklich weg
- [ ] Karte schmaler als 320 px: Modus-Pillen fallen auf reine Icons zurück
- [ ] Hauptentität auf `unavailable`: alles gedimmt, nichts bedienbar
- [ ] Mit einer echten `humidifier`-Entität (falls vorhanden): Modi kommen aus
      `available_modes`, Bereich aus `min_humidity`/`max_humidity`
- [ ] `size: row`, `tile`, `pill`: Tap öffnet die volle Karte (mit
      `expand_mode: sheet` im Bottom Sheet), Tap auf den Kopf schließt sie; der
      Ein/Aus-Knopf schaltet, ohne zu öffnen
- [ ] `mode_buttons: connected` und `grow` für Modi und Lüfterstufen

## M3 Humidifier Card Mini

- [ ] Neben `m3-climate-card-mini` gleich hoch, Knöpfe auf gleicher Höhe
- [ ] − und + mehrmals tippen, dann halten: der Wert läuft mit, gesendet wird
      einmal kurz nach dem letzten Schritt
- [ ] Tap auf den Zielwert: Feld zum Tippen; Enter sendet, Esc verwirft
- [ ] `switch` mit `current_entity` und `target_entity` (`number`): Schrittweite
      und Bereich kommen vom `number`
- [ ] Tap auf Name oder Icon öffnet die Details

## M3 Calendar Card

Prüfaufbau auf `m3-neu` mit `calendar.m3_testkalender` (angelegt für den Test),
`calendar.workday_sensor_kalender` und einem absichtlich **nicht erreichbaren**
dritten Kalender.

- [ ] Agenda: Gruppierung nach Tagen, „Heute" in Akzentfarbe, dann „Morgen",
      dann Wochentagsnamen
- [ ] Ein laufender Termin ist getönt und trägt das **Jetzt**-Abzeichen
- [ ] Ein ganztägiger Termin zeigt „GANZTÄGIG" und trägt **nie** das Abzeichen
- [ ] Vergangene Termine sind blass; mit `hide_past_today: true` verschwinden
      die von heute ganz
- [ ] Mehrtägiger Termin erscheint an jedem Tag mit „Tag 2 von 3"
- [ ] Zeitspalte bricht nicht um — besonders im 12-Stunden-Format („10:30 AM")
- [ ] Nicht erreichbarer Kalender: Hinweiszeile erscheint, die anderen liefern
      trotzdem
- [ ] Nicht-Admin (#32): mit einem Benutzer ohne Adminrechte erscheinen
      dieselben Termine, im HA-Log kein „Unauthorized“
- [ ] `max_events`: Liste wird gekürzt, „+n weitere" steht am Ende
- [ ] Leerer Zeitraum: „Keine Termine in den nächsten n Tagen"
- [ ] Monatsraster: Wochenstart folgt `hass.locale.first_weekday`
- [ ] Bis zu drei Punkte je Tag, der dritte wird zum „+" bei mehr Terminen
- [ ] Heute getönt; ein angetippter Tag füllt sich und listet darunter
- [ ] Monatswechsel lädt nach; Tap auf den Monatsnamen springt zurück auf heute
- [ ] Tap auf einen Termin öffnet das Detailfenster; X und Hintergrund schließen
- [ ] Umschalter Agenda/Monat morpht; `show_view_switch: false` blendet ihn aus
- [ ] Beim Verlassen des Sichtbereichs hört der Minutentakt auf (VisibleTicker)
- [ ] `font_scale: 1.4` (#48): Termintexte, Zeiten und Tagesüberschriften größer, Zeitspalte wächst mit und bricht nicht um; Kopfzeile bleibt gleich
- [ ] `text_color` an einem Kalender (#48): Titel seiner Termine in dieser Farbe, in Agenda und Tagesliste des Monats; die anderen Kalender unverändert
- [ ] `show_calendar_name: true` (#48): Kalendername hinter dem Ort („Grundschule · Familie“) bzw. allein; in der Tagesliste vor der Uhrzeit

| Füllung hinter dem Icon | `icon_fill: solid` an einer eingeschalteten Entität | Die Fläche trägt die Akzentfarbe, die Glyphe wird dunkel. Mit `tint` (Standard) umgekehrt: zarte Fläche, farbige Glyphe |
| Icon je Zustand | `icon: mdi:power-plug` mit `icon_off: mdi:power-plug-off`, dann schalten | Aus zeigt das durchgestrichene Symbol, An das normale. Ohne `icon_off` bleibt es in beiden Zuständen dasselbe |
| Formwechsel legt den ganzen Weg zurück | Beim Schalten den Umriss beobachten | Die Ecken wandern gleichmäßig über die volle Dauer. Sie dürfen nicht fast stillstehen und am Ende umklappen — das passierte, solange der Aus-Radius eine große Zahl statt der tatsächlichen halben Kachelhöhe war |
| Beide Formen im Gleichschritt | Beim Schalten genau hinsehen | Icon-Feld und Kachelumriss verändern sich gemeinsam; die innere Form darf nicht früher fertig sein als die äußere |
| Feste Farbe blockiert den Zustand nicht | `static_color: true` zusammen mit `icon_off` und `shape_by_state` an einer eingeschalteten Entität | Farben bleiben unverändert, Icon und Form folgen aber dem Zustand — die Kachel darf nicht als ausgeschaltet erscheinen |
| Form auf flacher Kachel | `shape_by_state` auf einer Kachel mit `grid_options.rows: 1` | Beide Zustände sind unterscheidbar. Der Standardradius von 28px wäre auf 56px Höhe schon eine Kapsel gewesen und hätte im An genauso ausgesehen wie im Aus |
| Form folgt dem Zustand | `shape_by_state: true` an einer Steckdose, dann schalten | An: Kachel eckig (Standardradius), Icon auf abgerundetem Quadrat. Aus: Kachel als Kapsel, Icon rund. Der Wechsel wird weich animiert |
| Form ohne Animation | Dasselbe mit `animation: off` | Die beiden Formen stimmen weiterhin, der Wechsel springt aber ohne Übergang |
| Form abgeschaltet | Ohne `shape_by_state` | Der Eckenradius bleibt in beiden Zuständen der konfigurierte, das Icon bleibt rund |

| Themefarbe je Karte | In einem beliebigen Karten-Editor den Palettenknopf neben einem Farbfeld drücken | Das Feld steht auf `primary`, der Knopf ist markiert, die Karte trägt den Themeton. Nochmal drücken leert das Feld und stellt die Kartenfarbe wieder her |
| Raumkarte: Karten nebeneinander | `cards_columns` auf 1 und auf 2 | Eine bzw. zwei Karten je Zeile |
| Raumkarte: Karten im Editor | Im Editor Entitäten über „Entitäten als Kacheln hinzufügen" wählen | Für jede entsteht eine Kachel. Reihenfolge über die Pfeile, Entfernen im aufgeklappten Eintrag |
| Raumkarte: voller Karten-Editor | Einen Eintrag aufklappen | Der komplette Editor **dieser** Karte erscheint — bei einer Button-Kachel also auch Zustandsfarben, invertierte Farben und alles Weitere, nicht nur eine Auswahl |
| Raumkarte: gemischte Typen | Eine Button- und eine Licht-Kachel eintragen | Jeder Eintrag zeigt den Editor seines eigenen Kartentyps |
| Raumkarte: Schreiben trifft nur eine | In einem Eintrag etwas ändern | Nur diese Karte ändert sich; die übrigen und die Einstellungen der Raumkarte selbst bleiben unberührt |
| Raumkarte: Tipp-Aktion je Kachel | Einen Eintrag aufklappen und `tap_action` auf „Info anzeigen" stellen | Nur diese Kachel öffnet die Details statt zu schalten; die übrigen bleiben unverändert |
| Raumkarte: Kategorien im manuellen Modus | `mode: manual` und den Editor öffnen | Der Bereich „Kategorien" fehlt — er konfiguriert Kacheln, die in diesem Modus niemand zeichnet |
| Raumkarte: Scrollen ohne Animationen | `scroll_on_expand: true` zusammen mit `animation: off` | Die Karte springt ohne Übergang ins Sichtfeld — der Weg ohne Animation darf das Scrollen nicht überspringen |
| Raumkarte: Scrollen unter der Leiste | Mit angedockter Nav-Leiste eine Karte am unteren Rand aufklappen | Die letzte Zeile der Karte steht **über** der Leiste, nicht darunter. Das Scrollen läuft gleichzeitig mit dem Aufklappen, nicht danach |
| Raumkarte: ins Sichtfeld holen | `scroll_on_expand: true`, eingeklappte Karte am unteren Bildrand aufklappen | Die Seite scrollt nach dem Aufklappen so weit, dass die Karte ganz sichtbar ist. Eine bereits vollständig sichtbare Karte darf sich **nicht** bewegen |
| Raumkarte: Kontakte trennen | Einen Kontakt in `door_entities` eintragen | Er erscheint als eigener Chip mit Tür-Symbol und wird **nicht** mehr bei den Fenstern gezählt |
| Raumkarte: keine Doppelzählung | Denselben Kontakt in `window_entities` **und** `door_entities` | Er zählt nur bei den Türen |
| Raumkarte: Leistung summieren | Mehrere Leistungssensoren über den Wähler eintragen | Ein Chip mit der Summe. Nicht verfügbare Messwerte werden übersprungen, nicht als 0 gezählt |
| Raumkarte: Summe schlägt Einzelsensor | `power_entities` gesetzt, dazu ein Leistungssensor im Bereich | Die Summe gewinnt; der zufällig gefundene Einzelsensor wird nicht mehr angezeigt |
| Raumkarte: eigene Karten | `cards:` mit zwei `custom:m3-button-card` füllen | Beide erscheinen im aufklappbaren Bereich, zeigen echte Zustände und lassen sich bedienen — das beweist, dass `hass` bei ihnen ankommt |
| Raumkarte: manueller Modus | `mode: manual` | Keine automatisch erkannten Kacheln mehr, nur die eigenen Karten. Ohne `cards` steht dort ein Hinweis statt einer leeren Fläche |
| Raumkarte: beides zusammen | `mode: auto` **und** `cards:` | Erkannte Kacheln oben, eigene Karten darunter |
| Filterchips (#109) | `show_calendar_filter: true`, zwei Kalender | Chip antippen blendet den Kalender aus und wieder ein; der Zustand bleibt nach Neuladen |
| Termin anlegen (#109) | `show_add_event: true`, beschreibbarer Kalender | +-Knopf öffnet das Formular; ganztägig und mit Uhrzeit landen richtig im Kalender. Ohne beschreibbaren Kalender kein +-Knopf |
| Ansicht-Umschalter | Agenda/Monat wechseln | Die gewählte Taste folgt der Rundung der Leiste (konzentrisch) |

## M3 Lights Overview Card

Die Karte entdeckt selbst und hat zwei Filter, die leicht verwechselt werden:
einer entscheidet, was ein Raum **zeigt**, der andere, was ein Tippen
**schaltet**. Die meisten Fallen liegen dort.

| Test | Schritte | Erwartung |
|---|---|---|
| Versteckte Mitglieder (#33) | Lichtgruppe mit „Mitglieder ausblenden“ anlegen, `group_handling: all` | Nur die Gruppe hat eine Kachel; der Raumschalter schaltet trotzdem alle Lampen. Mit dem Mitglied in `include_entities` erscheint es wieder |
| Erkennung | `auto_discover: true`, sonst nichts | Räume mit Lichtern erscheinen, jeder mit Name aus dem Bereich; Lichter ohne Bereich tauchen **nicht** als eigener Raum auf |
| Kopfzeile zählt richtig | Alle Lichter aus, dann eines anschalten | Die Kopfzeile zählt Räume **mit eingeschaltetem Licht**, nicht alle Räume — bei allem aus steht dort 0 |
| Zwei Ansichten | `view` auf `rooms` und `entities` | Einmal eine Kachel je Raum, einmal eine je Licht; in `entities` zeigt `show_area` den Bereich unter dem Namen |
| Sortierung | `sort` auf `name`, `area`, `on_first` | Bei `on_first` stehen eingeschaltete Lichter oben und rutschen beim Ausschalten nach unten |
| Anzeigen ≠ Schalten | `toggle_filter` enger als der Anzeigefilter setzen | Der Raum zeigt weiterhin alle Lichter, ein Tippen schaltet aber nur die des `toggle_filter` |
| Gruppen nicht doppelt | Eine `light.group` und ihre Mitglieder im selben Bereich, `group_handling` auf `prefer_groups` bzw. `prefer_members` | Einmal zählt nur die Gruppe, einmal nur die Mitglieder — nie beide |
| Zustand wirkt sofort | Ein Licht per Schalter außerhalb der Karte anschalten | Kachel färbt sich sofort um; die Erkennung läuft dabei **nicht** neu (Zustände sind bewusst nicht Teil des Erkennungsschlüssels) |
| Steckdosen als Licht | `include_domains: [light, switch]`, dann mit `include_entities` eingrenzen — oder die Entitäten je Raum unter `rooms` aufzählen | Die Steckdose erscheint in ihrer Raumkachel, zeigt ihren Zustand und **schaltet beim Tippen wirklich** (der Aufruf geht an `homeassistant`, nicht an `light`) |
| Popup | `popup` konfigurieren, eine Raumkachel antippen | Popup zeigt nur diesen Raum; Tippen darin öffnet **kein** zweites Popup |
| Leerer Zustand | Filter so setzen, dass nichts übrig bleibt | Hinweistext statt leerem Raster |

## M3 Chip Buttons Card

| Test | Schritte | Erwartung |
|---|---|---|
| Scrollen ist der Standard | Mehr Pillen als in eine Zeile passen, Karte schmal machen, `wrap` nicht setzen | Die Reihe bleibt einzeilig und scrollt waagerecht. (Die drei Stellen haben absichtlich verschiedene Vorgaben: diese Karte scrollt, eine eingebettete Reihe bricht um) |
| Umbruch | Dieselbe Config mit `wrap: true` | Die Reihe bricht auf eine zweite Zeile um und scrollt nicht; keine Kante an den Rändern |
| Weiche Kanten beim Scrollen | Überlaufende Reihe ganz nach links, in die Mitte und ganz nach rechts scrollen | Die Kante liegt nur auf der Seite, hinter der wirklich etwas liegt: links nur rechts, in der Mitte beidseitig, rechts nur links. Passt alles in die Breite, gibt es gar keine Kante |
| Zustandsfarbe | `use_entity_color: true` an einer farbigen Lampe | Pille nimmt die Farbe der Entität, nicht die aus `color` |
| Feste Farbe | `static_color: true` | Pille bleibt „aktiv" eingefärbt, auch wenn die Entität aus ist |
| Nur Anzeige | `interactive: false` | Kein Tipp-Feedback, kein Zeiger, keine Button-Rolle für Screenreader |
| Zustandstext | `show_state: true` | Zustand steht neben dem Namen und aktualisiert sich live |
| Ohne Entität | Pille nur mit `name` und `icon` | Rendert als Beschriftung, wirft nichts |
| Smarte Breiten | `stretch: smart`, eine Pille mit langem Namen neben zwei kurzen Sensor-Pillen (z. B. „15,2 °C", „71 %"), Karte schmal ziehen | Die kurzen Pillen behalten ihre volle Breite, nur die lange gibt Platz ab. Mit reichlich Platz bekommt jede Pille ihren Inhalt plus einen gleichen Anteil am Rest. Eine runde Icon-Pille wächst und schrumpft dabei nie |
| Laufschrift | Pille mit einem Namen, der nicht in ihre Breite passt | Der Text läuft bis zu seinem Ende und zurück — nur diese Pille, die anderen stehen still. Mit `animation: false` oder „Bewegung reduzieren" im System stattdessen Auslassungszeichen. Dasselbe in der eingebetteten Reihe der Button Card und in der Pillenreihe der Vacuum Card |
| Farbe je Zustand | `state_colors: { unlocked: red, locked: green }` an einem Schloss | Abgeschlossen grün, aufgeschlossen rot — beide Zustände, obwohl nur einer als aktiv zählt. Ist die Entität `unavailable`, sieht die Pille trotzdem nicht verfügbar aus, ohne Zustandsfarbe |
| Ohne Namen | `show_name: false`, einmal mit und einmal ohne `show_state` | Der Name verschwindet, der Zustand bleibt. Ohne beides wird die Pille ein runder Icon-Knopf |
| Schloss-Farben nach dem Update | Ein bestehendes Schloss **ohne** `state_colors`, als Pille und als M3 Button Card | Aufgeschlossen ist jetzt der hervorgehobene, akzentfarbene Zustand, abgeschlossen der ruhige — vorher war es umgekehrt. Eine Button Card mit `state_colors.locked` zeigt diese Farbe nicht mehr (so im CHANGELOG beschrieben) |
| Inaktiv mit Entitätsfarbe | Theme, das `--state-light-off-color` setzt; Pille mit `use_entity_color: true` an einer ausgeschalteten Lampe | Die Pille nimmt die Theme-Farbe statt Grau. Mit einem Theme ohne diese Variable bleibt sie grau wie bisher |
| Chips nach Bedingung (#37) | Pillen mit `visible: {}` (an einem Fenstersensor), `visible: { value: unlocked }` (Schloss), `visible: { above: 0 }` (Zähler), `hidden: "{{ … }}"`; die Zustände von Hand wechseln | Jede Pille erscheint und verschwindet mit ihrem Zustand, ohne Neuladen; die anderen rücken nach, ohne zu springen |
| Alle Chips verborgen (#37) | Alle Bedingungen falsch, Sections-Ansicht, Karten darunter | Die Karte ist ganz weg, **auch keine Lücke** im Raster. Wird eine Bedingung wahr, kommt sie an derselben Stelle zurück. Im Bearbeitungsmodus stehen die verborgenen Pillen blass da und die Karte lässt sich öffnen |
| Eingebettete Chips (#37) | `visible` an einer Pille in `chip_buttons` der Button Card und in `buttons` der Vacuum Card | Dasselbe Verhalten |

## M3 Group Card

| Test | Schritte | Erwartung |
|---|---|---|
| Eine Fläche | Zwei Karten in `cards` legen | Beide sitzen auf **einer** Fläche mit einer Rundung — keine zwei Kacheln mit Lücke |
| Abstand | `gap` auf 0 und auf 16 | Karten liegen aneinander bzw. deutlich getrennt, die äußere Fläche bleibt eine |
| Zustände kommen an | Eine interaktive Karte (z. B. Light-Card) einsetzen und bedienen | Sie reagiert und zeigt aktuelle Werte — beweist, dass `hass` an die Kindkarten weitergereicht wird |
| Kaputte Kindkarte | Eine Karte mit ungültigem `type` eintragen | HA's eigene Fehlerkarte erscheint an ihrer Stelle; die übrigen Karten rendern weiter |
| Leere Gruppe | `cards: []` | Karte rendert leer statt zu werfen |

## M3 Search Card

Die Karte ruft Dialoge des Frontends über dessen eigene Tastenkürzel auf.
Alles Interessante steckt darin, ob dieser Weg noch trägt — Testen also bitte
in der aktuellen HA-Version und mindestens einmal auf einem echten Telefon.

| Test | Schritte | Erwartung |
|---|---|---|
| Minimalkonfiguration | Nur `type: custom:m3-search-card` | Pille mit Lupe, Platzhaltertext und Assist-Knopf; ein Tipp öffnet die Entitätssuche |
| Befehlsmodus | `mode: command` als Administrator | Die Befehls-Schnellsuche öffnet sich, nicht die Entitätssuche |
| Ohne Admin-Rechte | `mode: command` mit einem Nicht-Admin-Konto | Ein Tipp öffnet die Entitätssuche statt gar nichts zu tun; der Editor weist darauf hin |
| Tastenkürzel aus | Profil → Tastenkürzel abschalten, Dashboard neu laden | Leiste ist blass, `aria-disabled="true"`, Tooltip erklärt es; kein Tipp öffnet etwas |
| Assist fehlt | Instanz ohne `conversation` | Kein Assist-Knopf — statt eines Knopfes, der nichts tut |
| Assist | Assist-Knopf antippen | Der Sprachdialog öffnet sich, nicht die Suche |
| Schmaler Bildschirm | Auf dem Telefon, wo die Kopfzeile keinen Such-Knopf zeichnet | Die Karte ist der einzige Weg zur Suche und funktioniert |
| Tastatur | Mit Tab auf die Leiste, dann Enter, dann Leertaste | Beide öffnen den Dialog; der Fokusring ist sichtbar; der Assist-Knopf ist ein eigenes Tab-Ziel |
| Tap-Aktion | `tap_action: {action: navigate, ...}` setzen | Es wird navigiert; die Suche öffnet **nicht** zusätzlich |
| Markierter Text | Text auf der Seite markieren, dann die Leiste antippen | Der Dialog öffnet trotzdem — die Auswahl wird vorher aufgehoben, sonst blockiert das Frontend jedes Kürzel |
| Druck-Feedback | Finger auf der Leiste halten | Die Ecken ziehen sich zusammen und federn zurück; mit `animation: off` und bei reduzierter Bewegung passiert nichts |
| Kontrast | In hellem und dunklem Theme, mit und ohne `accent_color` | Platzhalter und Icons bleiben lesbar |

## M3 Nav Card

Die Karte ist Navigations-Chrome statt Datenkachel: sie positioniert sich gegen
den Bildschirm, hängt an der URL und hört auf Gesten. Entsprechend liegen die
Fallen woanders als bei den übrigen Karten.

| Test | Schritte | Erwartung |
|---|---|---|
| Vier statische Varianten | `style` nacheinander auf `header`, `footer`, `segmented`, `floating` | `header`/`footer` kleben an der jeweiligen Kante über die volle Breite; `floating` schwebt mit 8px Abstand; `segmented` bleibt eine Pille im Kartenfluss und scrollt mit |
| Aktiver Eintrag | Zwischen den konfigurierten Seiten navigieren | Genau der Eintrag der aktuellen Seite ist eingefärbt; eine Unterseite (`/lovelace/garten/detail`) hält den Eintrag `/lovelace/garten` aktiv |
| Kein Aufblitzen beim Wechsel | Mehrfach zwischen benachbarten Seiten wechseln und die Leiste beobachten | Zu keinem Zeitpunkt ist kurz ein anderer Eintrag umrandet, auch nicht für einen Frame |
| Rückkehr auf eine besuchte Seite | Von A nach B wechseln, dann zurück auf A — mehrfach, und die Leiste dabei filmen | Die Markierung steht sofort auf A. Sie darf **nicht** von B nach A gleiten: die zwischengespeicherte Ansicht kommt mit der Markierung auf B zurück, und die Korrektur muss ohne Übergang passieren |
| Scrollende Leiste auf schmalem Schirm | So viele Einträge konfigurieren, dass sie nicht auf den Schirm passen, dann auf einem schmalen Gerät (320 CSS-px, z. B. iPod touch 7) öffnen | Der **erste** Eintrag beginnt am linken Rand der Leiste und ist vollständig sichtbar. Er darf weder halb außerhalb liegen noch durch Wischen unerreichbar bleiben; die Markierung sitzt bündig auf ihm |
| Wisch-Plugin blättert nicht mit | Mit installiertem `hass-swipe-navigation` auf dem Handy: erst irgendwo auf der Seite wischen, dann einen Eintrag der Leiste antippen | Es wird nur die angetippte Seite geöffnet. Kein kurzes Aufblitzen der Nachbarseite, die das Plugin aus der vorherigen Wischgeste errechnet hätte |
| Aktiver Eintrag nach Rückkehr | Auf Seite A, dann B, dann über die Leiste zurück auf A — nicht neu laden | Die Markierung steht sofort auf A. Sie blieb einen Schritt zurück, solange die Karte aus dem Ansichts-Cache mit ihrem alten Pfad zurückkam |
| Eigenes Icon für den aktiven Eintrag (#38) | `icon: mdi:home-outline`, `active_icon: mdi:home`, zwischen Seiten wechseln | Nur der aktive Eintrag zeigt das gefüllte Icon; beim Wechsel tauscht es mit |
| Alle Einträge ausgeblendet (#38) | Jeder Eintrag mit `hidden: "{{ true }}"` | Die Leiste verschwindet ganz, kein „Noch keine Einträge“. Eine Karte ganz ohne Einträge zeigt den Hinweis weiterhin |
| Einträge pro Nutzer (#38) | Ein Eintrag mit `users: [<dein Name>]`, einer mit einem anderen Namen; dann als anderer Nutzer anmelden | Jeder sieht nur seine Einträge; ohne `users` sehen alle alles |
| Profilbild (#38) | `picture: person.<jemand>` an einem Eintrag | Rundes Foto statt Icon, gleich groß wie die anderen; aktive Markierung liegt wie gewohnt dahinter. Person ohne Bild: Icon |
| Eine Leiste für mehrere Ansichten (#38) | Auf Ansicht A die volle Navigationskarte, auf B und C nur `config_from: <Pfad von A>`, auf C zusätzlich `style: floating`; dann auf A einen Eintrag ändern und B neu öffnen | B und C zeigen A's Leiste, C schwebend; die Änderung auf A ist auf B da. Ein falscher Pfad zeigt den Hinweis statt einer leeren Leiste. Funktioniert auch als Nutzer ohne Admin-Rechte |
| Regex-Override | `match` auf einem Eintrag setzen, das nicht zur `path` passt | Aktiv-Zustand folgt dem Regex; ein kaputtes Muster macht den Eintrag nie aktiv, wirft aber nichts |
| Template live | In zwei Browser-Tabs öffnen, in Tab A den Zustand einer im Template gelesenen Entität ändern | In Tab B ändert sich Name/Icon/Badge **ohne Reload** — das beweist das Abo statt eines einmaligen Renderns |
| Template-Abos schließen | Karte aus der Ansicht löschen, Netzwerk-Tab beobachten | Keine weiteren `render_template`-Nachrichten für diese Karte |
| Badge-Quellen | Je einmal `template`, `entity`, `count_entities` | Zeigt Text/Zustand/Anzahl; bei 0, `off`, leer, `unavailable` verschwindet der Badge ganz |
| Badge-Darstellung | `badge_style` auf `dot`, `count`, `text` | Punkt ohne Text, Zahl, freier Text — jeweils an der Ecke des Icons |
| Umschaltpunkt | Karte in eine schmale Dashboard-**Spalte** legen (nicht das Fenster verkleinern) | Mobil-Layout greift; das beweist die ResizeObserver-Messung statt einer Media Query |
| Beschriftungen | `label_visibility` auf `always`, `active_only`, `never` | Alle, nur am aktiven Eintrag, keine |
| Tap/Hold/Doppeltipp | Alle drei Aktionen auf einem Eintrag setzen | Jede löst genau einmal aus; ein Tipp ohne konfigurierte Doppeltipp-Aktion fühlt sich **nicht** verzögert an |
| Haptik | Auf dem Handy in der Companion-App tippen | Kurze Vibration; mit `haptics: false` keine |
| Ausblenden beim Scrollen | `auto_hide_on_scroll: true`, lange Ansicht scrollen | Leiste fährt beim Runterscrollen weg und beim Hochscrollen zurück |
| Untermenü öffnen | Eintrag mit `submenu` antippen | Menü wächst aus dem Knopf heraus; schließt bei Auswahl, Klick daneben und Escape |
| Wischen (Handy) | `swipe_navigation: true`, auf der Leiste nach links und rechts wischen, loslassen und abbrechen | Pille folgt dem Finger (nach links wischen → linker Eintrag), unter der Pille Icon + Text in Endposition; unbeteiligte Einträge stehen still; Seite gleitet ohne Aufblitzen; Abbruch federt zurück. `swipe_direction: inverted` dreht es um |
| Wischen, Leiste breiter als Schirm | Schmales Gerät, Leiste läuft über; einmal `bar_scroll` Standard, einmal `false` | Standard: Leiste scrollt, kein Seitenwechsel per Wischen. `false`: Wischen wechselt die Seite, die Leiste hält den aktiven Eintrag im Blick |
| Untermenü am Rand | Denselben Eintrag ganz links und ganz rechts platzieren | Menü bleibt vollständig im Bild, statt über den Rand zu laufen |
| Untermenü per Halten | `submenu_trigger: hold` | Tipp navigiert, langes Drücken öffnet das Menü |
| Untermenü mit Tastatur | Menü öffnen, Tab drücken | Fokus erreicht die Menüzeilen; Escape schließt |
| Sheet: Tippen | `style: sheet`, auf den Griff tippen | Schublade fährt auf und zu |
| Sheet: Inhalt | `sheet_cards` mit einer **interaktiven** Karte füllen (z. B. Light-Card) | Karte rendert, reagiert auf Bedienung und zeigt aktuelle Zustände — beweist, dass `hass` weitergereicht wird |
| Sheet: Ziehen | Am Griff auf und ab ziehen | Schublade folgt dem Finger ohne Nachlauf |
| Sheet: Schwung | Schnell nach oben bzw. unten schnippen, aus halber Position | Öffnet bzw. schließt ganz, unabhängig von der Position beim Loslassen |
| Sheet: Rastpunkte | `snap_points: [0, 0.5, 1]`, langsam auf halbe Höhe ziehen und loslassen | Rastet auf halber Höhe ein |
| **Sheet: Scroll-Konflikt** | Schublade mit mehr Inhalt füllen, als hineinpasst. Dann: (a) mitten im Inhalt nach unten ziehen, (b) Inhalt ganz nach oben scrollen und weiter nach unten ziehen | (a) der Inhalt scrollt, das Sheet bewegt sich **nicht**; (b) das Sheet folgt dem Finger |
| Abstand einstellen | `edge_distance` auf 0 und auf 40 stellen | Leiste klebt am Rand bzw. schwebt deutlich höher. Auch bei 0 bleibt der Platz für die Gestenleiste erhalten |
| Abstand zur Bildschirmkante | `floating` auf einem Handy mit Gestensteuerung in der Companion-App | Die Leiste sitzt über dem Gestenbalken, nicht darauf. Im Android-WebView ist `env(safe-area-inset-bottom)` 0 — nur Home Assistants `--safe-area-inset-bottom` kennt den echten Wert |
| Aktiver Eintrag außer Sicht | Leiste mit mehr Einträgen als Platz (`max_width: fit`), auf den letzten Eintrag navigieren | Die Leiste scrollt den aktiven Eintrag von selbst ins Bild. Beim Scrollen von Hand darf sie **nicht** zurückspringen, auch wenn ein Badge-Template währenddessen aktualisiert |
| Scrollen bleibt ruhig | Zwischen zwei benachbarten Einträgen wechseln, die beide sichtbar sind | Die Leiste bewegt sich **gar nicht**, nur die Markierung wechselt den Platz |
| Leiste über Seiten hinweg | Ganz nach rechts scrollen, auf den letzten Eintrag wechseln, dann auf den vorletzten | Die Leiste steht auf jeder Seite dort, wo sie auf der vorigen stand; nur die Markierung wechselt. Kein Zurückspringen nach links, keine Animation |
| `fit` begrenzt wirklich | `max_width: fit` auf einem breiten Fenster | Die Leiste ist so breit wie ihre Einträge und mittig, **nicht** über die volle Breite mit auseinandergezogenen Einträgen |
| `fit` neben dem runden Knopf | Dasselbe mit `action_button` | Leiste und Knopf stehen zusammen in der Mitte; die Leiste dehnt sich nicht bis zum Knopf |
| Angedockt trotz `fit` | `header`/`footer` mit `max_width: fit` | Die Glasfläche geht über die volle Breite, nur die Einträge rücken zusammen — keine sichtbare Kante links und rechts der Einträge |
| Angedockt über die volle Breite | `header`/`footer` am Desktop, Karte in einer schmalen Spalte einer Sections-Ansicht | Die Glasfläche geht über den ganzen Inhaltsbereich, nicht nur über die Spalte, in der die Karte steckt |
| Angedockt bis an den Rand | `header` bzw. `footer` auf dem Handy | Die Leiste reicht links und rechts bis an den Bildschirmrand. Am Desktop mit ausgeklappter Seitenleiste beginnt sie weiterhin neben dieser, nicht darunter |
| Form der aktiven Pille | `label_position: right`, aktiven Eintrag ansehen | Die Pille ist eine Kapsel — die Enden sind vollständig rund, nicht abgeflacht. Das Icon sitzt ohne eigenen Kasten direkt darauf, links und rechts gleich viel Luft |
| Farbe folgt dem Theme | Ohne `accent_color` unter einem Material-You-Theme | Die Markierung trägt den Themeton (`--primary-color`), kein festes Blau. Mit `accent_color` gilt weiterhin die eigene Farbe |
| Größe der Markierung | `pill_size` auf 0,8 und auf 1,4 | Nur die Markierung wird kleiner bzw. größer; Icon- und Textgröße bleiben unverändert. Wirkt bei den gestapelten Varianten auf die Fläche ums Icon, bei waagerechtem Text auf den ganzen Eintrag |
| Kacheln und Markierung | `item_background: true`, einmal mit gestapelter Variante (`footer`/`floating`), einmal mit `header` | Die graue Kachel eines nicht gewählten Eintrags hat genau dieselbe Größe und denselben Radius wie die Markierung des gewählten — bei den gestapelten Varianten sitzen beide auf dem Icon, bei `header` beide auf dem Eintrag |
| Markierung ohne Text | Eine Leiste nur mit Icons (`label_visibility: never`) | Die Markierung ist eine liegende Kapsel wie bei den Leisten mit Text — **kein** Kreis um das Icon |
| Textgröße neben dem Icon | `label_position: right` und einmal ohne, einmal mit `label_size` | Neben dem Icon steht der Text auf 14px statt 11px; `label_size` überschreibt beides. Unter dem Icon bleibt es bei 11px |
| Markierung gleitet | `marker_motion: slide`, zwischen zwei Einträgen wechseln | Eine einzelne Fläche wandert sichtbar hinüber. Sie deckt den aktiven Eintrag danach exakt, auch wenn dieser durch sein Icon breiter wird |
| Markierung beim Ankommen | Mit `slide` eine Seite direkt über die URL aufrufen | Die Markierung steht sofort richtig und gleitet **nicht** von irgendwo herein |
| Seitenübergang | `page_transition: fade`, Eintrag antippen | Die alte Seite blendet weich in die neue über. In einem Browser ohne View-Transitions wechselt sie wie bisher, ohne Fehler |
| Einschweben | `page_transition: up` zwischen zwei ähnlich aussehenden Seiten | Die alte Seite blendet zuerst aus, dann steigt die neue leicht von unten ein. Kein gleichzeitiges Ineinanderblenden — genau das macht den Wechsel zwischen zwei Seiten mit gleichem Hintergrund überhaupt sichtbar |
| Dauer des Übergangs | `page_transition_ms` auf 80 und auf 500 | Sichtbar schneller bzw. träger. Ohne Angabe sind es 180 ms, nicht die 250 ms des Browsers |
| Übergang nur beim Navigieren | Mit `fade` einen Eintrag mit `toggle`-Aktion antippen | Kein Überblenden — nur Navigationen bekommen einen Seitenwechsel |
| Textposition | `label_position` auf `below`, `above`, `right`, `left` | Text sitzt unter, über, rechts bzw. links vom Icon. Bei `right`/`left` umschließt die aktive Pille **Icon und Text** zusammen, nicht nur das Icon |
| Umgekehrte Sichtbarkeit | `icon_visibility: inactive_only` mit `label_visibility: active_only` | Die aktive Seite zeigt nur Text, alle anderen nur ihr Icon |
| Knopf an- und abschalten | Im Editor unter Darstellung den Schalter „Runden Knopf neben der Leiste zeigen“ umlegen | Aus: Knopf und Menüfelder verschwinden, `action_button` ist aus der Konfiguration entfernt. An: der Knopf ist sofort da, mit einem Lupensymbol als Startwert |
| Knopf-Menü | `action_button.menu` mit drei Einträgen | Antippen lässt die Pillen nacheinander aufsteigen, der Knopf wird zum X, der Hintergrund dunkelt ab. Schließen per X, Tipp daneben, Escape oder Auswahl — die Pillen klappen in umgekehrter Reihenfolge zurück |
| Knopf ohne Menü | `action_button` ohne `menu` | Führt wie bisher direkt seine `tap_action` aus, kein Menü, kein X |
| Swipe-Navigation | Mit installiertem `hass-swipe-navigation` eine Leiste bauen, deren Einträge breiter sind als der Bildschirm, und sie seitlich scrollen | Die Leiste scrollt, die Ansicht wechselt **nicht**. Ohne die Abschirmung liest das Plugin den Wisch als Seitenwechsel |
| Sheet: Wisch von der Leiste | Von der Navigationsleiste nach oben wischen | Schublade öffnet; ein Tipp auf einen Eintrag navigiert weiterhin normal |
| Sheet: Zustand merken | `sheet_default: remember`, öffnen, Seite neu laden | Bleibt offen. Mit `sheet_state_entity` zusätzlich auf einem zweiten Gerät prüfen |
| Sheet: beim Navigieren | Schublade offen lassen, Eintrag antippen | Schublade schließt (außer `collapse_on_navigate: false`) |
| Sheet: Bearbeiten-Modus | Dashboard in den Bearbeiten-Modus schalten | Sheet wird **im Kartenfluss** und aufgeklappt gezeichnet, nicht am Bildschirm fixiert |
| Sheet: zwei Instanzen | Zwei Sheet-Karten auf eine Ansicht legen | Nur die erste dockt an; die zweite rendert inline |
| Sheet: kleines Fenster | Fenster auf unter 600px Höhe bringen (DevTools, Handy quer) | Höhe der Schublade ist auf 50vh begrenzt |
| Sheet: Safe Area | Auf einem iPhone in Safari öffnen | Leiste sitzt über der Home-Bar, nicht darunter |
| Reduced Motion | C11/C12 mit `style: sheet` | Schublade springt zwischen den Rastpunkten, ohne Nachfedern |
| Ganze Karte ausblenden | `hidden` auf ein Template setzen, das wahr wird | Leiste verschwindet vollständig |
| Kartenauswahl | Bearbeiten → „+“ → „Nach Karte“ → „M3 Nav“ suchen | Vorschau steht in ihrer Kachel; nichts schwebt über dem Dialog, „Abbrechen“ bleibt frei |

## M3 Vacuum Card

Der Prüfgegenstand ist, was die Karte **nicht** zeichnet: fast alles ist von
der Entdeckung auf dem Gerät abhängig und fällt still weg. Ein fehlender Block
sieht aus wie ein Feature, das es nicht gibt.

- [ ] Zustandsfarben durchspielen: Reinigen blau, Station grün, Pause amber,
      Rückkehr violett, Fehler rot
- [ ] **Unerreichbar ist grau, nicht rot.** Roborock trennt kurz und oft; Rot
      ist dem echten Fehler vorbehalten, sonst verliert es seine Bedeutung
- [ ] Icon bleibt in jedem Zustand `robot-vacuum` — die Farbe trägt den
      Zustand. Nur Fehler → `robot-vacuum-alert`, unerreichbar →
      `robot-vacuum-off`
- [ ] Primärbutton folgt dem Zustand: Start / Pause / Fortsetzen
- [ ] **Optimistischer Tap:** Start drücken und mitzählen. Die Karte malt den
      angefragten Zustand sofort und dimmt den Button, solange er unbestätigt
      ist; Roborock pollt alle 30 s, bestätigt also erst danach
- [ ] Gegenprobe dazu: Dock blockieren oder Befehl ins Leere laufen lassen —
      die Vermutung verfällt nach `optimistic_timeout` (70 s) von selbst, die
      Karte bleibt nicht auf dem falschen Zustand stehen
- [ ] Saugstufen kommen aus `fan_speed_list` und zeigen vier steigende Balken,
      keinen Text. Bei weniger als zwei Stufen fehlt die Reihe ganz
- [ ] Räume: ohne `rooms` kein Block. Mit Räumen wird der Primärbutton zu
      „N Räume reinigen“
- [ ] **Reihenfolge der Tipps wird weitergereicht, nicht sortiert** — drei
      Räume in ungewöhnlicher Reihenfolge antippen und im Dienst-Aufruf
      (Entwicklerwerkzeuge → Protokoll) gegenprüfen
- [ ] Räume, die nichts tun: fehlt `CLEAN_AREA` in den Supported Features oder
      die Segment-Zuordnung auf der Entität, wird der Dienst gerufen und der
      Roboter ignoriert ihn. Das ist kein Kartenfehler — vor dem Melden beides
      prüfen
- [ ] `map_fit: plan` (Standard) gegen `picture`: `plan` schneidet den leeren
      Rand weg, der Grundriss füllt die Box. `picture` zeigt die Datei wie sie
      kommt
- [ ] Valetudo mit MQTT Vacuum Camera, Home Assistant ab 2026.8, ohne
      `map_entity`: die Karte zeigt das Bild der Kamera, obwohl diese auf einem
      eigenen Gerät liegt
- [ ] Karte im Firefox öffnen: ohne `object-view-box` erscheint das ganze Bild,
      ohne Fehler und ohne kaputtes Layout
- [ ] **Die Karte selbst nimmt keine Pinch-Geste** — am Handy über die Karte
      nach unten wischen, das Dashboard muss scrollen und das Bild still
      stehen. Die Lupe unten in der Ecke ist der Weg zum Zoom
- [ ] Im Vollbild: Pinch, Ziehen, Mausrad, Doppeltipp schaltet 1×↔2×
- [ ] Im Vollbild seitlich ziehen: `hass-swipe-navigation` darf **nicht** die
      Ansicht wechseln
- [ ] `map_tap_action: { action: none }` macht das Bild unempfindlich, die Lupe
      bleibt
- [ ] Reinigungsmodus ist ein **Menü**, kein Schieberegler, und sitzt unten.
      Eine Auswahl setzt den `select` und **startet nichts**
- [ ] `collapsible: true` faltet; `collapse_blocks: [map, mop, buttons]` faltet
      nur diese drei und lässt Saugstufe und Chips stehen
- [ ] Faltzustand überlebt einen Reload (`collapse_memory: device`), bzw. nur
      die Sitzung bei `session`, bzw. liegt im `input_boolean` bei
      `collapse_state_entity` — dann faltet auch eine Automation
- [ ] `popup` konfiguriert: Tipp auf den Header öffnet das Popup statt
      More-Info. Ein ausdrückliches `tap_action` gewinnt über beides
- [ ] `states`-Regel mit eigenem `label`: gewinnt über den Text des
      Status-Sensors (Override, nicht nur Rückfall)
- [ ] Chips haben einen Rand und keine Füllung — sie sind Anzeige. Ein fälliger
      Reminder-Chip ist gefüllt, weil man ihn abhaken kann
- [ ] `max_chips: 4` mit mehr Chips: der Rest klappt zu „+n“, **ein Fehler-Chip
      niemals**
- [ ] Fehler-Benachrichtigung: sie hängt an den beiden Fehler-Sensoren, nicht
      am `error`-Zustand des Saugers. Also auch einen **Dock**-Fehler auslösen
      (Wassertank leer) — der erreicht die Vacuum-Entität gar nicht
- [ ] Sie feuert einmal und bleibt still, solange derselbe Fehler steht; ein
      HA-Neustart spielt keine alten Fehler nach
- [ ] Chip-Reihe mit Kanten: `buttons:` mit mehr Einträgen als in die Breite
      passen, dazu `buttons_wrap: false`. Ganz nach links, in die Mitte und
      ganz nach rechts scrollen — die Kante liegt nur auf der Seite, hinter der
      wirklich etwas liegt
- [ ] Dieselben `buttons:` ohne `buttons_wrap`: die Reihe bricht um und hat
      keine Kante. Das ist hier der Standard, und der Grund, warum die Kanten
      an einer gewöhnlichen Config nie zu sehen sind
- [ ] Ganz ohne `buttons:` wird keine Reihe gezeichnet, auch keine leere
| `layout: row` / `tile` / `medium` | Jede Variante, angedockt und reinigend | Ein großer Knopf: Start an der Station (breite Pille mit runden Enden), Pause beim Reinigen (eckigere Kachel), Stopp auf der Rückfahrt; Kachel mit Akku-Pill |
| `layout: compact` | Zwei Karten nebeneinander in halber Breite | Kopf mit Icon, Akku vorn in der Statuszeile; Start/Pause, Stopp, Station als verbundene Gruppe, alle drei gleich groß; gesperrte Knöpfe behalten ihre Fläche, nur das Symbol ist blass |
| Halbe Breite, `layout: full` | Volle Karte in 6 Spalten | Name und Status lesbar, Modus-Wert umbricht auf zwei Zeilen, Karte nicht höher als breit |
- [ ] `start_button: split`: der Pfeil öffnet Räume, andere Reinigungsmodi und
      „Suchen“; Esc schließt; ein Raum startet sofort

## M3 Vacuum Maintenance Card

Die Karte rechnet mit Zahlen, die die Sensoren nicht liefern — Lebensdauern,
Bezugspunkte für Reminder. Dort sitzen die Fehler, nicht im Layout.

- [ ] Dock-Verschleißteile (Sieb, Reinigungsbürste) stehen neben den eigenen
      Bürsten. Roborock meldet das Dock als **zweites Gerät**, das weder über
      `via_device` noch `parent_device` verknüpft ist — fehlen die beiden
      Zeilen, greift die Suche über den Identifier nicht mehr
- [ ] Ein Teil ohne hinterlegte Lebensdauer zeigt seine **Stunden ohne Balken**
      — kein Balken gegen einen erfundenen Nenner
- [ ] `max_hours` an einem Verschleißteil setzen: der Balken rechnet dagegen
- [ ] Ein überfälliges Teil meldet negative Stunden. Es muss „überfällig“
      lesen, nicht „−12 h“
- [ ] `warn_below: 25` → amber, `alert_below: 10` → rot
- [ ] **`show_reset: true`, der wichtigste Punkt hier.** Home Assistant liefert
      Roborocks Reset-Buttons **deaktiviert** aus, und eine deaktivierte
      Entität steht nicht in der Registry — die Karte kann „abgeschaltet“ nicht
      von „gibt es nicht“ unterscheiden. Erwartung im Auslieferungszustand:
      graues Icon mit dem Grund daran, nicht weggelassen
- [ ] Danach unter *Einstellungen → Geräte → Entitäten* einen Reset-Button
      aktivieren: das Icon wird scharf, ein Druck fragt zuerst und drückt dann
      den HA-Button. **Nur an einem Teil prüfen, der tatsächlich neu ist** — es
      gibt kein Zurück, der Zähler sagt danach „neu“
- [ ] Reminder ohne `counter_entity`: feuert auf jedem Vielfachen (Lauf 3, 6,
      9) und lässt sich nicht abhaken
- [ ] Reminder mit `counter_entity`: liest sich als „vor 2 Läufen“, die Zeile
      ist abhakbar, und der Zustand überlebt einen Browserwechsel
- [ ] **„Zähler-Helfer anlegen“ im Editor** setzt den Helfer auf den heutigen
      Zählerstand, nicht auf 0. Gegenprobe am Wert: ein Sauger mit 400 Läufen
      und einem Helfer auf 0 meldet den Mopp 397 Läufe überfällig
- [ ] Abhaken vor der Fälligkeit: das stille Reset-Icon neben der Zahl setzt
      den Zähler ebenfalls zurück
- [ ] `every_runs` und `every_hours` zusammen: die Stunden gewinnen
- [ ] Derselbe `reminders`-Block auf der Steuerkarte: ein fälliger Reminder
      erscheint dort als Chip und lässt sich antippen
- [ ] `collapsible`: der **Header faltet nie** — die Zeile „3 Teile bald fällig“
      ist der Grund, auf die Karte zu sehen
- [ ] Tagesdigest-Automation: nichts fällig → **nichts gesendet**. Ohne diese
      Bedingung käme jeden Morgen eine leere Liste, und der Kanal wird
      stummgeschaltet
- [ ] Den Schalter wieder ausschalten: die Automation wird pausiert, nicht
      gelöscht — Ziel und Wortlaut stehen danach noch

## M3 Printer Card

Der Zustand entscheidet das Layout, und der Zustand kommt aus einer
Zeichenkette, über die sich vier Integrationen nicht einig sind. Beides prüfen.

- [ ] `size: row`, `tile`, `pill`: druckend Prozent und Restzeit, sonst der
      Zustand; offline gedimmt; Tap öffnet die Details, mit `expand_on_tap` die
      volle Karte
- [ ] Die fünf Layouts durchspielen: **druckend/pausiert** zeigt alles;
      **leerlauf/fertig** keinen Fortschritt, keine Prozente, keine Lagenzahl;
      **Fehler** roter Rahmen und „Fehler quittieren“ als Primärbutton;
      **offline** gedimmt und **gar keine Steuerung**
- [ ] **Offline ist grau, nicht rot.** Ein am Netzschalter ausgeschalteter
      Drucker ist ein normaler Zustand; ihn als Fehler zu färben, erzieht zum
      Wegsehen
- [ ] Offline, aber der Detail-Block lebt: die Steckdose bleibt schaltbar —
      sie ist der Weg zurück — und **der Block wird dabei nie eingeklappt, was
      immer `collapse_blocks` sagt**
- [ ] `state_map` gewinnt vor allem anderen: eigene Wörter (`beschaeftigt:
      printing`) eintragen und das Layout umspringen sehen
- [ ] Ein Wert, den nichts erkennt, liest als **Leerlauf, nie als Fehler**.
      Einen Fantasiezustand setzen: Status unscharf ist besser als ein roter
      Rahmen um eine gesunde Maschine
- [ ] Die Substring-Regel greift ohne Liste: `heatbed_preheating`,
      `filament_loading`, `auto_bed_leveling` müssen alle als „druckend“ lesen
- [ ] **Als `entity` den Druckstatus nehmen, nicht die Stage.** Mit der Stage
      als `entity` gegenprüfen, wie unruhig das Layout wird — achtzig Werte
      entscheiden dann, ob der Fortschrittsbalken da ist
- [ ] Kein Start-Button an einem leerlaufenden Drucker. Erst mit `start_action`
      kommt er zurück
- [ ] **Der Notaus darf nicht gefunden werden.** An einem Moonraker-Drucker
      prüfen, dass der Stop-Button den Job abbricht und nicht
      `emergency_stop` drückt — dessen Id endet ebenfalls auf `_stop`, und die
      Rückfrage verspräche einen abgebrochenen Druck und lieferte einen toten
      Drucker. Es gibt dazu einen Unit-Test, aber einmal an echter Firmware
      gegenprüfen
- [ ] Stop fragt zuerst und nennt, was verloren geht; `confirm_stop: false`
      nimmt die Rückfrage weg
- [ ] Zubehör **aus**schalten fragt ebenso (`confirm_power_off`), Zubehör
      **ein**schalten fragt nie. Die Schieflage ist Absicht
- [ ] Geschwindigkeits-Reihe: den `select` unerreichbar machen (hybrides MQTT
      an einer P1S) — die Reihe zeigt weiter, was der Drucker tut, die Pillen
      sind nur zurückgenommen. Keine Reihe mit vier dunklen Pillen
- [ ] AMS: ein Sensor pro Slot, Material, Restmenge als Zahl und als Balken.
      Unter `filament_warn` (40 %) beides amber
- [ ] Eine Spule, die ihren Rest nicht kennt, meldet `-1` — es darf **weder
      eine Zahl noch ein leerer Balken** erscheinen
- [ ] Zwei AMS-Einheiten bleiben zwei Reihen zu vier. Beide zählen 1–4; würden
      sie zusammengelegt, verschwände die Hälfte
- [ ] Kamera ist ein Standbild, und das Abzeichen sagt das auch. Mit
      `camera_live: true` muss es **LIVE** sagen — ein Zehn-Sekunden-Standbild
      mit LIVE-Abzeichen ist genau, wie ein abgebrochener Druck wie ein
      laufender aussieht
- [ ] Das Standbild aktualisiert nur, solange die Karte sichtbar ist: auf eine
      andere Ansicht wechseln und im Netzwerk-Tab prüfen, dass nichts mehr
      geholt wird
- [ ] `camera_card` mit `type: custom:webrtc-camera`, `url:` auf einen
      go2rtc-Stream, `ui: true`: der Stream steht im Kamerafeld, ohne eigenen
      Rahmen, Hintergrund oder Schatten, in den runden Ecken des Feldes. Kein
      LIVE/STANDBILD-Abzeichen, kein Vollbild-Button der Druckerkarte; der
      Lichtschalter sitzt **oben links**, die Stream-Anzeige der WebRTC-Karte
      (RTC/MSE) oben rechts bleibt frei. Ihr eigener Vollbild-Button vergrößert
      den laufenden Stream
- [ ] Mit `camera_card` baut sich der Stream bei normalen Zustandswechseln
      **nicht neu auf** (kein Ladekreisel alle paar Sekunden). Drucker aus
      oder Karte gefaltet: das Feld verschwindet und der Stream schließt
      (go2rtc zeigt keinen Zuschauer mehr); wieder an oder aufgeklappt: er
      kommt zurück
- [ ] Mit `camera_card` und `finished_picture`: nach Druckende zeigt das Feld
      das Ergebnisbild mit **ERGEBNIS**-Abzeichen statt des Streams; der
      Stream kommt zurück, sobald der Drucker nicht mehr „fertig“ meldet
- [ ] Ohne `camera_card` ist das Kamerafeld genau wie vorher: Standbild,
      Abzeichen links, Licht und Vollbild rechts
- [ ] Fortschrittswelle fließt beim Drucken und **flacht bei Pause ab** — die
      Form sagt es vor dem Wort. Am Handy gegenprüfen: in echter Breite
      gezeichnet, keine lange träge Dünung
- [ ] Prozente sitzen in der Pille im Header, Lage und Restzeit unter der
      Welle. Eine gefaltete Karte beantwortet weiter „wie weit ist er“
- [ ] Chips im Detail-Block: Rand ohne Füllung. Die Zubehör-Zeilen darunter
      sind Schalter und gefüllt
- [ ] Ein kleiner Button ohne Aktion wird nicht gezeichnet. `secondary_actions`
      auf `[stop, files, filament]` setzen, ohne `files_action` und
      `filament_action`: nur Stop erscheint
- [ ] `bed_target_entity` auf eine `number.*`-Entität setzen: die Kachel wird
      antippbar (Mauszeiger ändert sich) und öffnet beim Antippen deren
      Detailansicht. Mit einer `sensor.*`-Entität bleibt sie wie bisher reine
      Anzeige, ohne Antippen. Mit der Tastatur: Kachel per Tab fokussieren,
      Eingabetaste oder Leertaste öffnet dieselbe Detailansicht
- [ ] Dasselbe für `chamber_target_entity` an einem geschlossenen Drucker mit
      beheiztem Bauraum

## M3 Appliance Card

Die Karte setzt nichts über das Gerät voraus, also ist der Prüfgegenstand der
leere Fall: was passiert, wenn ein Block nicht konfiguriert oder seine Entität
weg ist.

- [ ] `layout: [progress, buttons]` — bestimmt Reihenfolge **und** Sichtbarkeit.
      Was nicht in der Liste steht, wird nicht gezeichnet; es gibt dafür keine
      zweiten `show_*`-Schalter, die widersprechen könnten
- [ ] Die vier Kombinationen aus `wave_style` und `animation` durchgehen:
      wavy+on wandert, wavy+off ist eine eingefrorene Welle, flat+on ist eine
      Gerade die füllt, flat+off eine Gerade ohne Bewegung. `flat` ist ein
      Aussehen, keine Animationseinstellung
- [ ] Unter `prefers-reduced-motion` **behält die Welle ihre Form** und hört nur
      auf zu wandern. Die Welle ist die Identität, die Bewegung die Dekoration
- [ ] `states`: erste passende Regel gewinnt, eine Regel ganz ohne Bedingung
      fängt alles ab. Eine getroffene Regel setzt auch Icon und **Akzentfarbe
      der ganzen Karte**
- [ ] Ganz ohne `states`: `heavy_duty` liest als „Heavy duty“, eine Zahl behält
      ihre Einheit
- [ ] Fortschritt ohne `percentage_entity`, aber mit `remaining_entity`: der
      Balken läuft unbestimmt, solange eine Restzeit bekannt ist
- [ ] `remaining_entity` in allen vier Formen prüfen, die Integrationen
      liefern: Minuten, Sekunden, `1:24:00` und ein absoluter Zeitstempel
- [ ] Ein Button ohne eigenes `tap_action` bekommt die Aktion seiner Domain
      (`button.press`, `script.turn_on`, Toggle bei `switch`). Ein `switch`
      füllt sich mit seiner Farbe, solange er an ist
- [ ] `confirmation` an einem Button: fragt, bevor sie schaltet
- [ ] Ein Chip ist Anzeige, bis er ein `tap_action` bekommt — dann ist er
      gefüllt wie ein Button
- [ ] **Der leere Fall, blockweise:** Slider und Pillenreihe mit unerreichbarer
      Entität werden **nicht gezeichnet** (eine tote Spur lädt zum Ziehen ein,
      das nichts tut); ein Button bleibt sichtbar, aber gedimmt und nicht
      klickbar, weil er zum Aufbau gehört; ein Chip fällt ganz weg
- [ ] Ist die Status-Entität selbst unerreichbar, dimmt die ganze Karte
- [ ] `selects[].options` schneidet die Reihe auf eine Teilmenge zu, **in der
      geschriebenen Reihenfolge**; `icons` gibt einzelnen Optionen ein Glyph
- [ ] `popup` konfiguriert: ein Tipp öffnet es ohne jedes `tap_action`. Mit
      `tap_action: more-info` und `hold_action: popup` wandert es auf die
      lange Geste
- [ ] `[[entity_id]]` und `[[name]]` im `content` lösen auf die Werte dieser
      Karte auf — denselben Popup-Block an zwei Geräten verwenden und prüfen,
      dass jedes sein eigenes zeigt
- [ ] `action: popup` ohne konfiguriertes `popup` fällt auf More-Info zurück
      statt einen leeren Dialog zu öffnen
- [ ] Ohne `entity` (#41): Kachel mit Name, Icon und Aktion, ohne Statuszeile,
      nicht ausgegraut; ohne `tap_action` passiert beim Tipp nichts. Im Editor
      ist die Benachrichtigung gesperrt mit Hinweis
- [ ] `name_wrap: true` (#40) in halber Breite mit Status-Pill: der Name nimmt
      zwei Zeilen statt „…“
- [ ] Eine Entität, die nie in Ruhe ist (Kühlschrank-Temperatur), mit
      `status_chip` (#188): die Pill zeigt den eigenen Text mit dem Icon der
      Regel. Läuft eine Maschine mit Restzeit, steht dort weiter die Zeit

## M3 Detail Card und `detail_mode: sheet`

Zwei Prüfgegenstände: die Karte selbst und das Sheet, das sie an Stelle von
More-info zeigt. Beim Entwickeln auf der Testinstanz gesehen wurde alles, was
unten nicht als „ungesehen“ markiert ist. Am Handy war davon bisher nichts.

- [ ] **Am Handy:** Das Sheet fährt von unten ein, Wischen am Griff schließt
      es, und ein Wisch im Inhalt scrollt, solange der Inhalt nicht oben ist
- [ ] **Am Handy, ungesehen:** Mit dem Finger über die Kurve fahren zeigt den
      Tooltip, ohne dass das Sheet mitzieht. Nach dem Loslassen bleibt er
      2,5 s stehen
- [ ] Schließen per Griff, Hintergrund, Escape und X. Danach steht die Seite
      dort, wo sie war (Fokus-Anker)
- [ ] Ein Sensor **mit** Langzeitstatistik und einer **ohne** (`state_class`
      fehlt): Beide zeichnen eine Kurve, der zweite aus der History. Ganz ohne
      Aufzeichnung steht statt der Kurve ein Hinweis
- [ ] Zeitraum wechseln: Der alte Verlauf bleibt gedimmt stehen, bis der neue
      da ist. Die Wahl ist nach dem Neuladen noch da (pro Entität)
- [ ] Zähler (`total_increasing`): Die Summen-Kachel stimmt mit dem Anstieg
      der Kurve überein, auch über einen Reset hinweg
- [ ] Türkontakt: Zeitleiste, Zeit offen/geschlossen, „Wechsel“ (im gewählten Zeitraum). Ein
      kurzer Ausfall zählt nicht als Wechsel
- [ ] Licht (`control`): Die Lichtkarte ist eingebettet und schaltet. Ein Tap
      in ihr, der More-info öffnen würde, bleibt im Sheet
- [ ] **Ungesehen:** Rollo, Klima, Media, Saugroboter, Luftbefeuchter,
      Schalter und Schloss eingebettet — jede rendert, und ihre Taps landen
      richtig
- [ ] „Gleiches Gerät“: Ein Tap gleitet seitlich zur Nachbar-Entität, das
      Sheet bleibt offen und springt nach oben
- [ ] `update`, `button`, `script`, `scene` öffnen auch bei
      `detail_mode: sheet` weiter den HA-Dialog
- [ ] Einstellungs-Knopf: Das Sheet schließt sich, HAs Einstellungsseite der
      Entität öffnet sich allein
- [ ] Editor: `detail_mode` steht im Erscheinungsbild jeder Karte, die Details
      öffnen kann, und bei Uhr, Gauge, Heading, Suche usw. **nicht**
- [ ] Helles Theme: Kurve, Kacheln und Zeitleiste bleiben lesbar
- [ ] **Die Regel:** Sichtbar ist, was HAs Dialog zeigt (Kurve bzw.
      Zeitleiste mit Aktivität bzw. die Bedienung). Alles Weitere liegt
      hinter genau einer Zeile „Weitere Details“ bzw. „Verlauf und
      Details“, zu Beginn eingeklappt und pro Entität gemerkt
- [ ] Steckdose/`input_boolean`: großer Schalter, Daumen fährt hoch,
      Zustand wird bestätigt. **Nicht an der 3D-Drucker-Steckdose testen**
- [ ] Mit eingebetteter Karte (Licht): Name und Icon stehen nur einmal
- [ ] Zeitraum wechseln: Zeitleiste zoomt, Kurve wischt, Trend-Chip und
      Kacheln gleiten, nichts springt in der Höhe
- [ ] Temperatur: Farbe nach Wert (kalt blau, angenehm grün, heiß rot)
- [ ] `states` (#207): Batterie mit `below: 20` rot, `below: 50` orange, Rest
      grün: Symbol, Wert und Kurve in der Farbe der zutreffenden Regel; bei
      einer Tür jeder Abschnitt, jeder Punkt und jede Kachel in der Farbe ihres
      Zustands; der Wechsel zu einer anderen Entität im Sheet nimmt die Regeln
      nicht mit
- [ ] Android-Zurück schließt das Sheet, nicht die App

## M3 Popup Card

Pop-up mit `hash: "#test"` und zwei, drei Karten anlegen, dazu einen Button mit
`tap_action: { action: navigate, navigation_path: "#test" }`.

- [ ] Auf dem Dashboard nimmt die Karte keinen Platz ein, auch nicht als leere Zelle im Sections-Raster
- [ ] Im Bearbeiten-Modus erscheint ein gestrichelter Platzhalter mit dem Hash
- [ ] Button tippen: das Sheet gleitet von unten herein, die Adresse endet auf `#test`
- [ ] Schließen per X, Hintergrund, Griff nach unten ziehen, Escape: Sheet gleitet hinaus, `#test` ist aus der Adresse verschwunden
- [ ] Android-Zurück schließt das Pop-up, und erst der zweite Druck verlässt die Seite
- [ ] Seite direkt mit `#test` in der Adresse laden: das Pop-up öffnet sich; Schließen entfernt den Hash, ohne die Seite zu verlassen
- [ ] Karten im Pop-up sind bedienbar und aktualisieren sich live; Zustand bleibt beim erneuten Öffnen erhalten
- [ ] Ein Detail-Sheet (`detail_mode: sheet`) aus einer Karte im Pop-up öffnet sich darüber; Zurück schließt zuerst das Detail, dann das Pop-up
- [ ] Theme der Ansicht gilt auch im Pop-up
- [ ] Desktop: zentriert, alle vier Ecken rund, blendet ein
- [ ] `width: 700px`, `height: 500px` (#58): am Desktop 700 × 500, Inhalt scrollt, wenn er mehr braucht; am Handy volle Breite, 500 hoch
- [ ] Dazu `mobile_width: 92vw`, `mobile_height: 80dvh`: am Handy schmaler und 80 % hoch, am Desktop unverändert 700 × 500; `mobile_height: auto` → Höhe nach Inhalt
- [ ] `width: 2000px`, `height: 120vh`: bleibt mit Rand im Bildschirm; `width: abc` wird ignoriert (Standardbreite)

## M3 Router Card

Am besten gegen einen echten LTE/5G-Router; Schlüsselnamen und Einheiten
unterscheiden sich je Integration. Siehe `docs/cards/router-card.md`,
„What is actually verified".

| Test | Schritte | Erwartung |
|---|---|---|
| Discovery | Nur `type` setzen, ein Router vorhanden | Verbindung, Signal, Durchsatz und Volumen werden gefunden; Titel „<PREFIX> Router" |
| Zwei Router | Zwei Router-Integrationen, `entity_prefix` setzen | Nur die Entitäten des gewählten Routers |
| Signal-Einstufung | RSRP in Dev-Tools über die Schwellen schieben | Stufe (Wort, Balken, Farbe) wechselt an den `rsrp_thresholds`; die Zahl steht klein daneben |
| 5G-Zeile | Router mit NR-Werten / ohne | Zweite Signalzeile erscheint nur mit 5G-Wert; `show_nr_signal: false` blendet sie aus |
| Glasfaser | Keine Funkwerte, nur `optical_rx_entity` | Signal wird aus der optischen Leistung eingestuft; über `optical_rx_max` als Fehler, nicht als „perfekt" |
| Durchsatz | Raten ändern | Kacheln folgen; Einheit kommt von der Entität; Sparkline füllt sich, beim ersten Laden aus dem Recorder vorbefüllt |
| Volumen | `data_limit` setzen | Balken wird zum Budget; ohne Limit Down/Up-Aufteilung. Dezimaltrennzeichen nach Sprache |
| Verbindung weg | Verbindungsentität auf `off` | Icon `router-wireless-off`, Offline-Pill; keine Werte als falsch-aktuell |
| `value_map` | Rohzustand der Netzart auf einen Text abbilden | Untertitel zeigt den gemappten Text |
| Monatssumme | Ein Gesamtvolumen-Sensor mit Monatssumme | Wird nicht als Live-Rate gelesen |

## M3 Router Diagnostics Card

| Test | Schritte | Erwartung |
|---|---|---|
| Urteil | Alle Werte im grünen Bereich | Header „Alles im grünen Bereich", OK-Pill |
| Temperatur | Modemtemperatur über `temp_warn`, dann über `temp_hot` | Balken erst gelb, dann rot; erst `temp_hot` zählt als Befund im Urteil |
| Drosselung | Einen Throttle-Sensor auf einen Wert ≠ 0 | Ein Chip meldet die Drosselung; kein Graph |
| Zelle & Band | `info_entities` mit `warn_value` | Der passende Wert ist hervorgehoben (z. B. Carrier Aggregation „Aus") |
| Erreichbarkeit | `check_entities` mit `ok_state`, eine davon auf Fehler | Kachel wechselt auf Fehler und zählt im Urteil; ohne `check_entities` kein Block |
| Neustart, Abbrechen | „Router neu starten" einmal tippen, warten | Knopf scharf, fällt nach `confirm_timeout` zurück; nichts passiert |
| Neustart | Zweimal tippen — **nur, wenn ein Neustart gerade in Ordnung ist** | Aktion läuft, Spinner bis die Verbindung zurück ist |
| Header-Chips | `show_uptime`/`show_firmware`/`show_clients: true` | Chips erscheinen nur, wenn die Entität existiert |

## M3 Remote Card

Mit dem echten Gerät testen; Tastennamen aus Dokumentationen waren mehrfach
falsch. `docs/cards/remote-card.md` vorher lesen. Eingangstasten mit Bedacht:
eine PlayStation-Taste kann die Konsole per CEC wecken.

| Test | Schritte | Erwartung |
|---|---|---|
| Profil | `entity` auf ein `remote.*` bzw. `media_player.*` | Profil (Samsung, Google TV, …) wird aus der Entität erkannt; Tasten, die das Gerät nicht kann, fehlen |
| Ring | Jede Richtung und OK tippen | Gerät reagiert; gedrückte Richtung zeigt Feedback; gehalten wiederholt sie im `repeat_interval` |
| Tastatur | Karte fokussieren, Pfeiltasten und Enter | Steuern das Gerät (`keyboard_control: false` schaltet es ab) |
| Ein/Aus | Einschaltknopf | Geht über die `remote`-Entität, wo es eine gibt; mit `power_entity` über diese |
| Zwei Entitäten | Chromecast mit Google TV: `cast` und `androidtv_remote` | Karte grau nur, wenn beide aus sind; kein „Default Media Receiver" als Titel |
| Apps | App-Chip tippen | App startet; aktive App ist umrandet. Beim Prüfen `current_activity` mehrfach abfragen, nicht einmal |
| Lautstärke / Stumm | VOL ±, Stumm | Funktioniert auch auf Keycode-Profilen |
| Texteingabe | Texteingabe öffnen, Text senden | Dialog aus einfachen Elementen, Text kommt am Gerät an |
| Rechte Spalte | `right_column: custom` mit `right_buttons` | Eigene Knöpfe statt CH ±; `none` lässt die Spalte weg |
| Breite Spalte | Karte über 440 px breit | Ring bleibt rund, keine eckige Box in einer runden Karte |

## M3 Check-in Card

Mit einem harmlosen `input_boolean` testen.

| Test | Schritte | Erwartung |
|---|---|---|
| `segmented` | Andere Hälfte tippen | Wechselt sofort; Karte im Akzent getönt (ein), neutral grau (aus); Untertitel „Eingecheckt seit …" |
| Bestätigung bleibt aus | `optimistic_timeout: 2000`, `checkin_action` auf eine Aktion, die den Zustand nicht ändert | Nach 2 s springt die Anzeige zurück, mit einem kurzen Hinweis |
| Dauer aus dem Recorder | HA neu starten bzw. gespiegelte Entität neu verbinden | „seit 2 Std." zählt weiter vom echten Wechsel, nicht vom Neustart |
| `status` | `style: status` | Laufzeit groß (H:MM, ab 48 h in Tagen), pulsierender Punkt solange eingecheckt, ein Knopf, der die Aktion nennt |
| `swipe` | `style: swipe`, Griff ziehen | Unter drei Vierteln federt er zurück, darüber schaltet es; Tippen auf den Griff stupst nur an. Seite scrollt beim Ziehen nicht mit |
| `swipe` per Tastatur | Griff fokussieren, Leertaste/Enter | Schaltet (role=switch) |
| `swipe` reduziert | Reduced Motion an | Ein Tippen schaltet, ohne Ziehen |
| `confirm` | `confirm: double_tap`, dann `hold` | Einmal tippen fragt „Sicher?" und schaltet erst beim zweiten Tippen bzw. nach 600 ms Halten; bei `swipe` wirkungslos |
| Mehrere Personen | `user_entity_map` mit zwei HA-Benutzern | Jeder schaltet nur seine eigene Entität; Eingecheckte als Avatare (Bild oder Initialen, „+N") |
| `person` als Entität | `entity: person.x` | Eingecheckt = `home` bzw. `home_state`; Schalten über die konfigurierten Aktionen |
| Editor | Karte im Dashboard-Editor | Abschnitte je Stil; Wechsel des Stils blendet die passenden Felder ein |
| Wisch-Plugin | Mit installiertem `hass-swipe-navigation` den Swipe-Griff seitlich ziehen | Nur der Griff bewegt sich, die Dashboard-Ansicht wechselt nicht |

## M3 Openings Card

| Test | Schritte | Erwartung |
|---|---|---|
| Discovery | Ohne `entities` | Findet Tür-, Fenster-, Öffnungs- und Garagentor-Sensoren; `include_area`/`include_label`/`exclude_entities` grenzen ein |
| Etwas offen | Zwei Sensoren auf `on` | Zahl „2 offen" am Header, die offenen als verbundene Gruppe, am längsten offen zuerst, mit Dauer; die geschlossenen als grüne Chips, Rest als „+N" |
| Kältewarnung | `outdoor_temperature` unter `cold_below`, ein Sensor länger als `warn_after_minutes` offen | Dauer der Zeile in Warnfarbe, rote Pill mit Außentemperatur. Warm draußen: keine Warnung |
| Alles zu | Alle Sensoren auf `off` | Karte schrumpft auf eine Zeile: Schloss, „Zuletzt geöffnet: X, bis HH:MM", Pill „Alles zu" |
| Animation beim Schließen | Einen von zwei offenen Sensoren schließen | Keine Sprünge: bleibende Zeilen gleiten an ihren Platz, die geschlossene blendet an ihrer Stelle aus, die Zahl rollt, die Höhe gleitet. Gleiches beim Öffnen |
| Animation aus | Reduced Motion an bzw. `animation: off` | Wechsel ohne Animation, Endzustand stimmt |
| Nicht erreichbar | Einen Sensor auf `unavailable` | Als nicht erreichbar gezeigt, nie als geschlossen gezählt |
| Dauer nach Neustart | HA neu starten, während ein Fenster offen ist | Dauer kommt aus dem Recorder, beginnt nicht bei „2 Min." |
| Am Handy | Karte in 390 px Breite | Chips brechen um, nichts läuft über den Rand |

## M3 Vehicle Card

| Test | Schritte | Erwartung |
|---|---|---|
| Elektro, geparkt | Ladestand, Reichweite, Schloss | Ladestand eine Zeile, Reichweite, Schloss-Pille |
| Elektro, lädt | Lade-Entität auf laden | Ladestand wird Hero über der Welle, Limit am Track markiert, „11 kW · voll um 18:40“ nur mit gemeldetem Ende oder `capacity_kwh` |
| Hybrid / Verbrenner | Tank und ggf. Akku | Beide Werte korrekt beschriftet, kein Ladezustand beim Verbrenner |
| Nicht erreichbar | Ladestand-Entität `unavailable` | Strich statt 0 % |
| Warnungen | Bedingung einer Warnung erfüllen und wieder aufheben | Erscheint nur, solange sie gilt |
| Editor | Karte im HA-Dialog neu anlegen und bearbeiten | Alle Slots wählbar, Vorschau folgt, Benachrichtigungs-Automation lässt sich erzeugen |
| Am Handy | 390 px Breite | Nichts läuft über, Schloss-Pille klappt die Karte |

## M3 Multi Graph Card

| Test | Schritte | Erwartung |
|---|---|---|
| Automatisch | Karte ohne `rooms` anlegen | Pro Bereich ein Thermometer, Bereichsname als Chip — dieselben Räume wie in der Climate Overview mit gleichen Filtern; „Als feste Liste übernehmen“ im Editor schreibt sie nach `rooms` |
| Raumliste übernehmen | `rooms` aus einer Climate-Overview-Karte hineinkopieren | Lädt ohne Fehler; `humidity_entity`/`climate_entity` werden ignoriert |
| Zusatzinfos aus | `show_chips`, `show_extremes`, `show_axis`, `show_focus_range`, `show_ranges` je auf `false` | Das jeweilige Element verschwindet ohne Lücke; ohne beide Fußzeilen-Teile keine Fußzeile |
| Ohne Chips scrubben | `show_chips: false`, `height: 90`, auf den Graph tippen und ziehen | Statt der Pill eine Liste aller Räume mit Farbpunkt, Name und Wert, wärmster zuerst, Fokus fett; liegt auf der dem Finger abgewandten Seite und wird nicht abgeschnitten |
| Andere Klasse | `device_class: carbon_dioxide` (oder `power`, `illuminance`) ohne Liste | Pro Bereich ein Sensor der Klasse; Kopf „CO₂“ bzw. Klassentitel, „<Name> am höchsten“; Werte mit Einheit (ppm), ohne Nachkommastelle |
| Freie Liste | `entities` mit drei beliebigen Sensoren einer Klasse, `summary: sum` | Genau diese Kurven; im Kopf die Summe |
| Luftfeuchtigkeit | `device_class: humidity`, einmal ohne `rooms`, einmal mit einer Raumliste aus der Climate Overview | Feuchtesensor pro Bereich bzw. `humidity_entity`; Räume ohne Feuchtesensor fehlen; Werte in % ohne Nachkommastelle; Kopf „Luftfeuchtigkeit“, „<Raum> am feuchtesten“, Icon Wassertropfen |
| Fünf Sensoren | Fünf Raumthermometer als `rooms` | Fünf Chips mit Farbpunkt, Raum (Bereichsname) und Wert; fünf Kurven auf einer Skala; Kopf „<Raum> am wärmsten“ und Durchschnitt rechts |
| Fokus per Chip | Nacheinander jeden Chip antippen | Die Kurve des Chips wird dick mit Fläche und Endpunkt, die vorige blendet zurück; der Chip wird eckiger und getönt; kein Datenabruf im Netzwerk-Tab |
| Tastatur | Tab auf die Chips, Pfeiltasten; Tab auf den Graph, Pfeiltasten, Escape; Tab auf den Zeitraum, Pfeiltasten | Fokus wandert und wechselt; Scrub-Linie wandert; Zeitraum wechselt |
| Zeitraumwechsel | 24 Std. → 7 Tage → zurück | 7 Tage holt `recorder/statistics_during_period` (period hour), 24 Std. `history/history_during_period` mit allen Sensoren in **einem** Aufruf; der alte Graph bleibt gedimmt stehen, bis die Daten da sind; zurück auf 24 Std. lädt nicht neu |
| Scrubbing | Mit dem Finger waagerecht über den Graph ziehen | Senkrechte Linie, Pill mit Uhrzeit und Wert der Fokus-Kurve; Chips zeigen die Werte zu diesem Zeitpunkt; Loslassen stellt die aktuellen Werte wieder her |
| Scrollen | Auf dem Graph senkrecht wischen | Die Seite scrollt, kein Scrubbing |
| Lücke | Einen Sensor kurz `unavailable` werden lassen (oder einen mit Ausfall in der History wählen) | Die Kurve bricht dort ab, keine Verbindungslinie; beim Scrubbing in der Lücke zeigt der Chip „–“ |
| Live | Warten, bis ein Sensor einen neuen Wert meldet | Chip und Kurvenende folgen ohne Neuladen |
| Ohne Daten | Einen Sensor ohne Recorder-Daten und ohne Zustand eintragen | Gedimmter Chip mit „–“, keine Kurve, kein Fehler |
| Einheiten | Einen °F-Sensor zu °C-Sensoren | Editor zeigt die Warnung; der °F-Sensor wird nicht gezeichnet und nicht gemittelt |
| Editor | Sensor hinzufügen, umbenennen, Farbe setzen, hoch/runter, entfernen; Zeiträume und Hero-Wert ändern | Vorschau folgt; Standardwerte landen nicht im YAML |
| Hell/Dunkel | Theme umschalten | Kurven und Chips bleiben unterscheidbar und lesbar |
| Am Handy | 390 px Breite | Chips brechen um, Fußzeile bricht bei vielen Zeiträumen um, nichts läuft über |
| Hilfslinien und „jetzt“ (#36) | `grid_lines: both`, `y_ticks: 5`, `show_y_labels: true`, `show_now_marker: true`; dann `grid_lines: none` und `vertical` in „7 Tage“ | Waagerechte Linien mit Wert am linken Rand, keiner davon auf der Höchst-/Tiefstwert-Pille; senkrechte Linien genau über den Zeitmarken; gestrichelte Linie am rechten Rand. `none` zeigt keine Linien. Ohne die Optionen sieht die Karte aus wie vorher |
| Eigener Name unter dem großen Wert (#52) | `summary: entity`, `summary_entity` und `summary_name` setzen, dann `summary_name` leeren | Unter dem Wert steht der eigene Name; leer wieder der Name aus HA |

## M3 Alarm Card

Getestet mit der Software-Alarmanlage `alarm_control_panel.m3_test_alarm`
(Plattform `manual`, 15 s Scharfschalt- und Eingangsverzögerung, Code nur zum
Unscharfschalten; Code steht in der `configuration.yaml`).

| Test | Schritte | Erwartung |
|---|---|---|
| Unscharf → scharf | „Abwesend“ tippen | Kein Code nötig (`code_arm_required: false`). Kopf in Warnfarbe, pulsiert, „Ziel: Abwesend“; laufender Balken ohne Zahl (die manual-Plattform nennt keine Dauer). Nach 15 s Akzent, „Scharf · Abwesend“, Pill „Gesichert“ |
| Zwischen scharfen Modi | Scharf, dann „Nacht“ tippen | Wechselt ohne Unscharf dazwischen |
| Unscharf mit Code | Scharf, „Unscharf“ tippen | Ziffernblock; Punkte zählen mit; Bestätigen schaltet unscharf, das Feld schließt sich |
| Falscher Code | Falschen Code bestätigen | Punkte wackeln, „Abgelehnt – Code prüfen“, Feld geleert |
| Eingangsverzögerung | Scharf, dann `alarm_control_panel.alarm_trigger` (Entwicklerwerkzeuge) | Warnfarbe „Eingangsverzögerung“, der Ziffernblock öffnet sich von selbst |
| Ausgelöst | Verzögerung ablaufen lassen | Ganze Karte in Fehlerfarbe, „Alarm ausgelöst · um HH:MM“, breiter Knopf „Unscharf schalten“ öffnet den Ziffernblock |
| Kompakt | `compact: true` | Eine Zeile; Tipp klappt die Knöpfe auf; bei Eingangsverzögerung und Alarm von selbst offen |
| Sensoren | `sensors` mit einem offenen und zwei geschlossenen Kontakten | Chip mit dem offenen in Warnfarbe (Tipp öffnet ihn), „2 Sensoren ok“ |
| Hell / dunkel | Theme umschalten | Alle Zustände lesbar, ohne UIX; Farben aus dem Theme |
| Alarmo (vom Nutzer aus #47) | Mit `delay` und `open_sensors` | Countdown mit Sekunden und schrumpfendem Balken; offene Sensoren als Chips |

## M3 Solar Battery Card

Getestet mit der EcoFlow STREAM Ultra (`ecoflow_cloud`) und der Testseite
`dev/poster/solarbatterytest.html` (laden, entladen, voll, Erweiterungsakku,
minimal, nicht erreichbar; `?light`).

| Test | Schritte | Erwartung |
|---|---|---|
| Laden | `battery_power` positiv über `idle_threshold_w` | Pill „Lädt“, Blitz im Icon, gestreifter Balken, „voll um HH:MM“ nach der Formel, Punkte Solar → Akku |
| Entladen | `battery_power` negativ | Pill „Versorgt“ (lila), „reicht bis ca. HH:MM“ bis zur Reserve, „−X W Entladen“ |
| Leerlauf | Leistung unter der Schwelle | Pill „Bereit“, keine Prognose, Strich statt Punkte, Wert ohne Vorzeichen |
| Voll | `soc` ≥ `charge_limit` | Pill „Voll“, auch bei ein paar Watt Erhaltungsladung |
| invert / getrennte Sensoren | `invert: true`; `charge_power` + `discharge_power` | Richtung stimmt in beiden Fällen |
| Reserve und Limit | `reserve: 15` (oder Entität), `charge_limit: 90` | Marker an 15 % und 90 %, Beschriftung darunter |
| Fehlende Werte | Sensor `unavailable` | „–“, nie 0; Prognose entfällt |
| Nicht konfiguriert | ohne `output_power` / ohne `mppt` | Kachel samt Pfeil fehlt, keine Lücke |
| Solareingänge | `max_watts` je Eingang | Säulen skalieren, „Spitze PVx · Y W“ bzw. „Keine Sonne“; `hide_mppt_without_sun` blendet aus |
| Erweiterungsakku | `batteries` | Gewichteter Ladestand, Gesamtkapazität im Untertitel, eigene Zeile |
| Tippen | Kacheln, Säulen, Chips, Icon | more-info des jeweiligen Sensors bzw. die konfigurierte Aktion |
| Animation aus | `animation: off` / reduzierte Bewegung | Keine Punkte, Streifen oder Balkenanimation |
| Hell / dunkel | Theme umschalten | Werte in den Kacheln lesbar (4,5:1) |

## M3 Camera Card

Getestet mit einer Tapo-Kamera (WebRTC über go2rtc), einer Ring-Klingel samt
Türöffner und der Demo-Ansicht „Sicherheit“ (gemalte Standbilder).

| Test | Schritte | Erwartung |
|---|---|---|
| Standbild ↔ live | Live einschalten, wieder aus | Das Standbild bleibt stehen, bis das Video Bilder zeigt; beim Zurück bleibt das letzte Videobild, bis ein neues Standbild geladen ist. Kein grüner oder schwarzer Blitz |
| Erster Stream nach dem Laden | Seite neu laden, sofort live | Auch wenn der Stream > 10 s braucht, kein leerer Player, das Standbild bleibt |
| Klingeln | `doorbell`-Event auslösen | Karte springt in den Klingel-Modus, Sprechen-Knopf, Türöffner darunter |
| Türknopf | `door_action` ohne `style` tippen | Schloss → „Öffnet …“ (Formwechsel) → offen, nach ein paar Sekunden sichtbar wieder zu |
| Schieber | `door_action.style: slide` | Erst ab 85 % Weg öffnet die Tür; loslassen davor schnappt zurück; bei reduzierter Bewegung der normale Knopf |
| Mehrere Kameras | `cameras` mit zwei Einträgen | Chips wechseln die Kamera; Wischen auf Bild, Chips und Zeitleiste ändert nicht die Ansicht (Swipe-Navigation) |
| Ereignisse | Bewegung, Person, Paket | Zeitleiste „Heute“ mit Einträgen; ohne Ereignis „Noch keine Ereignisse“ |
| Hell / dunkel | Theme umschalten | Chips und Knöpfe lesbar |

| Steuerung | `ptz`, `presets`, `power` | Pfeilkreuz und Positionsknöpfe nur, solange die Kamera erreichbar ist; gehaltener Pfeil dreht weiter; am Anschlag ein Hinweis im Bild statt eines Fehler-Toasts |
| Ein/Aus | `power_entity`, `collapsible`, `busy`, `busy_off` | Pill schaltet und klappt; beim Ein- und Ausschalten Ladeanimation mit Text, alle Knöpfe ausgegraut, bis die Kameras fertig sind |
| `show_header: false` / `live_button_color` (#105) | Beide setzen, Karte auf- und zuklappen | Ohne Kopf nur das Bild; „Live ansehen“ in der gesetzten Farbe und in der Knopfzeile, nie über dem Kopf |

## M3 Doorbell Card

Getestet in der Demo (Ansichten „Neu“ und „Sicherheit“) und mit der Testseite
`dev/poster/readme-shots.html?card=doorbell`.

| Test | Schritte | Erwartung |
|---|---|---|
| Ruhe | Klingel ohne aktuelles Ereignis | Akku als Pill, „Zuletzt: Klingel um HH:MM“, Schieber „Zum Öffnen schieben“ |
| Klingeln | `doorbell`-Event auslösen | Karte färbt sich, „Jemand ist an der Tür“ |
| Tür öffnen | Schieber bis zum Ende | Je nach `door`: Button gedrückt, Schloss entriegelt, Schalter/Skript an; davor losgelassen schnappt er zurück |
| Zeitleiste | Mehrere Klingel-Ereignisse heute | „Heute · N Ereignisse“ mit Kacheln |

## M3 Lock Card

Getestet mit Mock-Schlössern auf der Testansicht (keine echten Schlösser im
Haus) und in der Demo (Terrassentür mit Code, Gartentor mit Öffnen).

| Test | Schritte | Erwartung |
|---|---|---|
| Ein Schloss | `entity` | Kopf ist das Schloss: Name, „Verriegelt · seit HH:MM“, Akku-Chip; Knöpfe Verriegeln · Entriegeln · Öffnen (nur mit Feature OPEN) |
| Mehrere | `entities` mit drei Schlössern | Zusammenfassung im Kopf („Alle verriegelt“ / „Nicht verriegelt: …“ / „Blockiert: …“), eine Zeile je Schloss |
| Übergänge | Entriegeln | „Wird entriegelt …“, Symbol pulsiert, Knöpfe gesperrt, dann „Entriegelt“ in Warnfarbe |
| Öffnen | „Öffnen“ tippen | „Wirklich öffnen?“, die anderen Knöpfe nur noch mit Symbol; zweiter Tipp binnen 4 s öffnet; `confirm_open: false` öffnet sofort |
| Code | Schloss mit `code_format: ^\d{4}$` | Ziffernblock klappt auf; zu kurzer Code: „Der Code passt nicht zum Schloss“, Feld wackelt; passender Code geht raus, Feld schließt sich |
| Blockiert | Zustand `jammed` | Pill „Blockiert“, Knöpfe in Fehlerfarbe, erneut versuchen möglich |
| Hell / dunkel | Theme umschalten | Alle Zustände lesbar |

## M3 Heating Card

Getestet auf der Testansicht mit den echten Thermostaten und in der Demo
(Ansicht „Neu“).

| Test | Schritte | Erwartung |
|---|---|---|
| Alle Thermostate | ohne `entities` | Eine Kachel je `climate`-Entität, zwei pro Zeile; Füllung von unten bis zum Ziel zwischen `min_temp` und `max_temp` |
| Ziel ändern | Kachel kurz halten, dann hoch/runter ziehen | Ziel folgt dem Finger in Schritten; ein normales Wischen scrollt weiter; die Swipe-Navigation wechselt nicht die Ansicht |
| Pfeile / Tippen / Symbol | Pfeil, Kachel, Symbol tippen | Ziel ±1 Schritt; Details öffnen; Thermostat an/aus |
| Status | Heizt / erreicht / aus | „Heizt“, „Erreicht“, „Aus“ neben der Ist-Temperatur, kein doppeltes „Aus“ |
| Eine Kachel | `entity` statt `entities` | Nur die Kachel, ohne Kopf und Rahmen |
| Farben | `color_by_temperature`, `show_humidity` | Kühl blau, warm rotorange; Luftfeuchte neben der Ist-Temperatur |

## M3 Timer Card

Getestet nur mit simulierten Daten (Demo, Ansicht „Neu“): auf dem eigenen
Home Assistant gibt es noch keine `timer_list`-Entität.

| Test | Schritte | Erwartung |
|---|---|---|
| Laufende Timer | `entity: timer_list.…` mit aktiven Timern | Je Timer eine Zeile, Restzeit zählt sekundengenau herunter, Wellenlinie wandert |
| Steuerung | Pause, Fortsetzen, +1 Min., Abbrechen | `timer_list.pause_timer` / `unpause_timer` / `add_time` / `cancel_timer`; Liste aktualisiert sich |
| Fertig | Timer läuft ab | Zeile rückt nach oben, „Fertig“, Knopf „Entfernen“; nach 5 Minuten weg |
| Älteres HA | Home Assistant vor 2026.12 | Hinweis, dass 2026.12 nötig ist, kein Fehler |

## M3 Departures Card

Getestet in Home Assistant 2026.12 mit Sensoren in der Form von Berlin
Transport, DB Infoscreen und Wiener Linien (Attribute wie die Integrationen
sie schreiben, Zeiten gesetzt), mit der Datenform einer echten
Berlin-Transport-Installation, und im Demo (Ansicht „Haushalt“, Abschnitt
„Abfahrten“).

| Test | Schritte | Erwartung |
|---|---|---|
| Automatisch erkennen | `entity: sensor.…` einer Abfahrts-Integration, ohne `source` | Zeilen mit Linie in Linienfarbe, Ziel, Gleis, Minuten und Uhrzeit |
| Verspätung | Abfahrt mit Verspätung | Minuten rot, darunter „+N · geplant HH:MM“; pünktlich: „pünktlich“ grün |
| Ausfall | Abfahrt `cancelled: true` | Ziel und Minuten durchgestrichen, „fällt aus“ |
| Gleiswechsel | `platform` ≠ `planned_platform` | Gleis-Chip „Gl. 12 → 13“ rot |
| Fußweg | `walking_time: 4` | Hero „jetzt losgehen“ / „in N min losgehen“; Abfahrten unter 4 min ausgegraut, „nicht mehr erreichbar“; Hero zeigt die nächste erreichbare |
| Nicht erreichbare ausblenden | `hide_unreachable: true` | Ausgegraute Zeilen verschwinden |
| Gruppiert | `layout: grouped` | Eine Zeile je Linie + Ziel, „dann 9 · 19 min“ |
| Eine Zeile | `layout: row` | Nur die nächste erreichbare Abfahrt, ohne Hero |
| Uhrzeit im Hero | `hero_time_format: both`, dann `clock` | Hero „in N min · HH:MM“, die Uhrzeit schwächer; `clock`: nur „HH:MM“; ohne Option wie bisher nur „in N min“ |
| Mehrere Haltestellen | `entities: [a, b]` | Eine Liste nach Zeit, doppelte Abfahrten einmal |
| Filter | `lines`, `types`, `exclude_destinations` | Nur passende Abfahrten |
| Eigene Zuordnung | `fields:` mit Punktpfaden | Felder werden aus den genannten Schlüsseln gelesen |
| 12/24 Stunden | Profil → Zeitformat 12 h bzw. 24 h, Sprache unverändert | Uhrzeiten (Zeilen, „geplant HH:MM“) folgen dem Profil, nicht der Sprache |
| Countdown | Karte eine Minute offen lassen | Minuten zählen herunter ohne neues Sensor-Update; Abgefahrene verschwinden nach 30 s |
| Nicht verfügbar | Sensor `unavailable` | „Abfahrten nicht verfügbar“, kein Fehler |
| Tippen | Zeile oder Hero tippen / Enter | Mehr-Infos des Sensors |

## M3 Pet Card

Getestet in Home Assistant 2026.12 mit `input_datetime`-, `input_number`- und
`input_select`-Helfern (Katzen, Hund, Kaninchen) und auf der lokalen Testseite.

| Test | Schritte | Erwartung |
|---|---|---|
| Ohne Helfer | `pet_type: cat`, keine Entitäten | Aufgaben zeigen „Nicht verknüpft“, kein Fehler; der Editor bietet an, die Helfer anzulegen |
| Füttern | `feeding_entity`, 2× täglich, Morgens antippen | Helfer auf jetzt, Knopf „um HH:MM“, Snackbar mit Rückgängig |
| Doppelt tippen | erledigte Fütterung erneut antippen | Nichts wird doppelt gezählt, nur „um HH:MM“ |
| Rückgängig | in der Snackbar | Alte Zeit zurück, Futter wieder drauf |
| Tagesringe | Klo / Wasser | Ring leert sich über das Intervall, Antippen füllt ihn |
| Gelegentliches | `type: interval`, `interval_days: 42` | Balken, „fällig in N Tagen“; überfällig rot |
| Futtervorrat | `food.entity` + `portion` | Je Fütterung abgezogen, „reicht etwa N Tage“, „Aufgefüllt“, ⋯ für den genauen Wert |
| Tagesbeginn | `day_start: 03:00` | Fütterung um 01:00 zählt noch zum Vortag |
| Benachrichtigungen | im Editor einschalten und speichern (Admin) | Eine Automation wird angelegt; „Test senden“ schickt die Tageszusammenfassung |
| Kein Einstellknopf | Karte ansehen | Im Kopf nur Name, Stimmung und nächste Fütterung, kein Regler-Symbol |

## M3 Dynamic Tariff Card

Getestet in Home Assistant 2026.12 mit einem Skript als Dienst-Quelle
(48 erfundene Stundenpreise, zwei davon negativ, `response_variable`), auf
der Testansicht in voller Größe, als Zeile, Kachel und Pille in Handybreite
(390-px-iframe), und in der Demo (Ansichten „Energie“ und „Neu“).

| Test | Schritte | Erwartung |
|---|---|---|
| Sensor-Quelle | `entity` mit `today`/`tomorrow` (Tibber/Nord-Pool-Form) | Preis jetzt, Stufe, „bis HH:MM“, Diagramm mit günstigstem Fenster, Spitze und Schnitt |
| Dienst-Quelle | `service` mit Antwort `{prices: [{start, price}]}` | Wie oben; ohne Einheit liest die Karte ct, wenn die Preise ≤ 5 sind |
| Morgen / 24 h | Segmente umschalten | Diagramm wechselt; ohne Preise für morgen ist „Morgen“ ausgegraut |
| Negativ | Stunde mit Preis < 0 | Balken unter der Nulllinie, Text „negativ“ |
| Balken antippen | eine Stunde antippen | Hinweis mit Uhrzeit und Preis über dem Diagramm, innerhalb der Karte |
| Feste Stufen | `levels: fixed` mit `cheap_below` / `expensive_above` | Farben folgen den Grenzen statt dem Tagesschnitt |
| 12/24 Stunden | Profil → Zeitformat 12 h bzw. 24 h | Uhrzeiten folgen dem Profil, nicht der Sprache |
| Kompakt | `layout: row / tile / pill`, `expand_on_tap` | Kompakte Größe; Antippen öffnet die volle Karte an Ort und Stelle, Kopf antippen schließt; die Ecken bleiben rund, keine Ei-Form |
| Halbe Spalte | Karte in 6 Spalten auf dem Handy | Nichts läuft über; Symbole und Sparhinweis fallen weg, der Text bleibt |
| Benachrichtigung | im Editor einschalten und speichern (Admin) | Eine Automation wird angelegt; sie meldet das günstigste Fenster beim Beginn |

## M3 Plant Card

Getestet in Home Assistant 2026.12 mit zwei echten Bodenfeuchtesensoren,
vier Template-Sensoren mit gesetzten Werten und einem `input_boolean` als
Ventil, als Zeile, Kachel und Pille in Handybreite (390-px-iframe), und in
der Demo (Ansicht „Haushalt“, Abschnitt „Pflanzen“).

| Test | Schritte | Erwartung |
|---|---|---|
| Automatisch erkennen | `auto_discover: true`, ohne `plants` | Alle Sensoren mit `device_class: moisture`, die durstigste oben |
| Trocken seit | Sensor unter `threshold` fallen lassen | „Seit N Std. trocken“ ab dem Unterschreiten; ein neuer Sensor ohne Verlauf zählt ab seinem ersten Wert |
| Überfällig | `overdue_after` überschreiten | Rote Form mit Ausrufezeichen, „jetzt gießen“, Chip „N überfällig“ im Kopf |
| Zu nass | Wert über `moisture_max` | Blau, „Zu nass“ |
| Kein Wert | Sensor `unavailable` | „Kein Messwert“, „–“, nie 0 % |
| Ventil | `valve` an einer Pflanze, Gießknopf | Rückfrage, dann Ventil auf, Zeile „Wird gegossen“; mit `end_time` ein Countdown |
| Nach Raum | `group_by: area` | Ein Abschnitt je Bereich mit seinem Klima |
| Mehr anzeigen | `max_visible: 3` bei sechs Pflanzen | „N weitere“ klappt weich auf und zu |
| Kompakt | `layout: row / tile / pill`, `expand_on_tap` | Formen nebeneinander, keine Überlappung; Antippen öffnet die volle Karte an Ort und Stelle, Kopf antippen schließt; keine Ei-Form beim Öffnen oder Schließen |
| Nachbar in der Reihe | Kachel und Pille nebeneinander, Pille aufklappen | Die Kachel behält ihre Höhe |
| Halbe Spalte | Karte in 6 Spalten auf dem Handy | Bereich und Minimum fallen weg, Text bleibt lesbar |
| Benachrichtigung | im Editor einschalten und speichern (Admin) | Eine Automation wird angelegt; sie meldet Pflanzen, die zu lange trocken sind |

## M3 History Card

Getestet in der Demo (Ansichten „Sicherheit“ und „Neu“) in Handybreite, als
halbe Spalte (170 px) und am Desktop, hell und dunkel.

| Test | Schritte | Erwartung |
|---|---|---|
| Zeitleisten | `entities` mit Tür, Fenster, Garagentor, Waschmaschine | Ein Balken je Entität auf einer Zeitachse; bei zwei Zuständen ist nur der aktive gefärbt, „aus“ bleibt die leere Spur |
| Mit dem Finger lesen | waagerecht über einen Balken fahren | Strich durch alle Zeilen, Uhrzeit unten, rechts je Entität Zustand und Dauer zu diesem Zeitpunkt; Loslassen zeigt wieder den aktuellen |
| Tippen | auf einen Balken tippen | Dasselbe für zwei Sekunden |
| Scrollen | auf einem Balken senkrecht wischen | Die Seite scrollt, kein Strich; ein waagerechter Zug wechselt nicht die Ansicht |
| Zeitraum | 24 Std. → 7 Tage | Balken zoomen um „jetzt“; Zustände behalten ihre Farbe |
| Live | Tür öffnen | Balken und Text wechseln sofort |
| Viele Wechsel | Bewegungsmelder über 30 Tage | Bleibt flüssig, auch kurze Auslösungen sind zu sehen |
| Regeln | `states` an der Karte und an einer Entität | Die der Entität gewinnen; `label` ersetzt den Zustandstext |
| Zahl | Batterie ohne und mit `states` | Ohne: Hinweis statt Balken, auch im Editor; mit: Bänder in den Farben der Regeln |
| Ereignis | `event.…` oder `button.…` | Eine Marke je Auslösung |
| Ohne Verlauf | vom Recorder ausgeschlossene Entität | „Für diesen Zeitraum ist kein Verlauf aufgezeichnet.“ |
| Anordnung | `layout: inline`, `value: duration` | Name neben dem Balken, aktive Zeit darunter |
| Klappen | `collapsible`, `max_visible: 3` | Kopf allein beziehungsweise „N weitere anzeigen“, beides weich |

## M3 Badge

| Test | Schritte | Erwartung |
|---|---|---|
| Sensor | `entity: sensor.…` in der Badge-Leiste | Pille mit Symbol in der Mulde, Name über dem Wert |
| An / aus | Licht als Badge, `tap_action: toggle` | An: Mulde wird eckig und gefüllt; aus: rund |
| Halten | lange drücken | Details öffnen |

## Bekannte Einschränkungen

Beide Punkte, die hier bis 2.0 standen — die Akzentfarben im hellen Theme und
der Masonry-Kollaps von `m3-climate-card-mini` und `m3-button-card` — sind mit
2.1.0 behoben. Was bewusst offen bleibt, steht in
[`light-theme-colors.md`](light-theme-colors.md) unter „Was bewusst offen
bleibt": drei Kontrastfunde, die in beiden Themes auftreten und damit
Gestaltungsentscheidungen sind, keine Fehler.

Für die Masonry-Ansicht gilt weiter: Beide Karten haben dort eine Mindesthöhe
(56 px beziehungsweise 112 px), weil ihre Karte ein Größen-Container ist und
eine Masonry-Spalte keine Höhe vorgibt. Beim Durchgang also prüfen, dass eine
kleiner konfigurierte Kachel angehoben und nicht abgeschnitten wird.

## Posteingang (`m3-inbox-card`)

- HA-Meldung anlegen (`persistent_notification.create`): erscheint ohne Neuladen,
  auch wenn die Karte vorher leer und damit ausgeblendet war.
- Wegwischen in beide Richtungen, schnell und langsam; zu kurz federt zurück.
  Senkrecht scrollt die Seite, seitlich wechselt nicht die Ansicht.
- Rückgängig innerhalb von 6 s holt zurück; danach ist die Meldung in HA gelöscht.
- „Alle löschen“ nimmt nur, was gezeigt wurde, nicht, was in den 6 s dazukommt.
- Eigene Regel endet: „Erledigt“, dann schließt sich die Lücke. Sensor nicht
  erreichbar: Eintrag geht ohne „Erledigt“.
- Regel ausblenden, Seite neu laden: bleibt ausgeblendet. Regel endet und beginnt
  neu: ist wieder da. Nach einem HA-Neustart ebenfalls noch ausgeblendet.
- Lange Meldung: „Ganz lesen“. Letzter Eintrag geht: Karte klappt weg.
- `layout`: Gruppen (Standard), Liste, Stapel. Geht der letzte Eintrag einer
  Gruppe, schließt sich auch ihre Überschrift. Stapel: „Später“ legt nach hinten
  und löscht nichts, nach dem letzten kommt wieder der erste.
- Tastatur: Pfeile, Enter, Entf; der Fokus geht auf den nächsten Eintrag.
- `animation: off`: nichts bewegt sich, die Zeile folgt trotzdem dem Finger.

## Wochenplan (`m3-schedule-card`)

Nur an einem Test-Zeitplan prüfen: Jede Änderung wird von selbst gespeichert.

- Zeile öffnen, Block verschieben, Enden ziehen: Die Blase zeigt die Uhrzeit, am
  Nachbarn und um Mitternacht hält der Block an. Senkrecht scrollt die Seite,
  seitlich wechselt nicht die Ansicht.
- 1,5 s nach dem Loslassen steht „Gespeichert“ im Kopf; in HA stehen die neuen
  Zeiten, `data` (Temperatur) und die anderen Tage sind unverändert.
- Plus und Minus, auch gehalten; auf die Uhrzeit tippen und eine eintippen.
  Ende vor dem Beginn: Der nächste Tag bekommt den Rest.
- Tag dazunehmen und wieder herausnehmen: Er hat seine alten Zeiten zurück.
- Freie Stelle: Der erste Tipp bietet an, der zweite trägt ein.
- Plan nebenbei in HA ändern, während die Zeile offen ist: anderer Tag bleibt
  neben der eigenen Änderung stehen, beim selben Tag kommt „Meine nehmen“.
- Verbindung trennen und ändern: rote Meldung, die alten Zeiten sind zurück.
- Ohne Administratorrechte und bei einem Plan aus YAML: nur ansehen, mit Grund.
- `layout`: `grouped`, `week`, `ring`. `save: confirm`: nichts gilt vor „Speichern“.

## Bewässerung (`m3-irrigation-card`)

- Zonen antippen: Nummern in der Reihenfolge des Tippens; Plus/Minus ändert die
  zuletzt gewählte. Ein Doppeltipp auf „Alle wählen“ startet nichts.
- Start: Karte wächst in einer Bewegung, erste Zone öffnet, die anderen warten.
  „+5 Min.“, „Weiter“, „Danach“ und Stopp; Dashboard schließen, das Ventil
  schließt trotzdem.
- Ventil von Hand öffnen: bekommt die Höchstdauer. Am Ventil schließen: die
  nächste Zone beginnt.
- Home Assistant im Lauf neu starten: der Lauf geht weiter. War die Zeit
  inzwischen um: Ventil zu, der Rest entfällt.
- Ventil, das nicht schließt: rote Meldung, auch zugeklappt; neue Versuche ohne Ende.
- Zone ohne Zeitgrenze (Automation aus oder fehlend): lässt sich nicht starten.
- Plan, Regenpause, Regen, Winterpause. `layout`: `tiles`, `list`, `line`.

## Wetterwarnungen (`m3-weather-alert-card`)

- Ohne Warnung ist die Karte samt Lücke weg; im Bearbeitungsmodus bleibt sie sichtbar.
- Quelle nicht erreichbar: nach zwei Minuten erscheint die Karte und sagt es, nie
  „Keine Warnung“. Bekannte Warnungen bleiben bis zu ihrem Ende.
- Stufe 3 und 4 füllen die Fläche nur, solange sie jetzt gelten.
- Auge: blendet Stufe 1 und 2 aus, „Rückgängig“ holt sie zurück; ändert sich Stufe
  oder Zeit, ist sie wieder da. Stufe 3 und 4 haben kein Auge.
- Meldung: jede neue Warnung ab Stufe 3 einmal, höhere Stufe noch einmal.
- Wetterkarte mit `show_alerts`: Streifen nur mit Warnung, Tipp öffnet alle.
- `layout`: `lead`, `list`, `timeline`; `size`: `row`, `tile`, `pill`.

## Szenen (`m3-scene-card`)

- Ohne Einstellung: jede Szene erscheint in ihrem Raum, ohne Raum unter „Zuhause“.
- Tippen: Form dreht sich, dann Umrandung und Haken; Meldung mit „Rückgängig“ stellt
  nur die Lampen zurück. Weitere Tipps währenddessen zählen nicht.
- Danach eine Lampe von Hand ändern: „seitdem geändert“, Umrandung weg.
- Lampe stromlos: „1 Lampe fehlt“, nach dem Start namentlich genannt.
- `confirm_scenes`: fragt vorher. Skript: dreht sich, zweiter Tipp bietet „Stopp“.
- Halten öffnet die Details und startet nichts.
- Raum wechseln: gleitet zur Seite, wechselt nicht die Ansicht.
- Editor: „Farben übernehmen“ (nur als Administrator); eigene Farbe bleibt.
- `layout`: `shapes`, `tiles`, `stage`; `size`: `row`, `tile`, `pill`.

## Luftqualität (`m3-air-quality-card`)

- Ohne Einstellung: jeder Raum mit Luftsensor erscheint, der schlechteste groß.
- Raum antippen, öffnen, Wert wählen, Finger auf der Kurve. Zweiter Tipp auf den
  gewählten Wert: Detailansicht.
- Fenster öffnen: „Lüftet“, danach „Wird besser“ und bei CO₂ eine Zeit; gut:
  „Fenster kann zu“. Ohne Wirkung nach zehn Minuten „Weiter öffnen“.
- Außenwerte: mehr Feinstaub draußen → nicht lüften. Frost → „Kurz lüften“.
- CO-Sensor (nur mit einem Test-Helfer, nie mit echtem Gas): ab 9 orange, ab 30
  rot, auch zugeklappt; Melder an → rot. Fällt er aus, steht es im Untertitel.
- Sensor weg: „Keine Werte“, der Raum zählt nicht als gut.
- `layout`: `rooms`, `list`, `day`; `size`: `row`, `tile`, `pill`.

## Mähroboter (`m3-mower-card`)

- Start: fragt „Ist der Rasen frei?“, ein Doppeltipp startet nichts, ohne Antwort
  geht die Frage nach zwölf Sekunden wieder weg. Pause: ein Tipp.
- Die Karte zeigt erst „Mäht“, wenn der Mäher es meldet. Ohne Antwort nach 20 s
  rote Meldung, der Knopf bleibt.
- Fehler: rot mit Grund, kein Start; „Fehler ist behoben“ fragt nach den Händen.
  Auch zugeklappt sichtbar. Nicht erreichbar: keine Knöpfe.
- Direkt nach dem Anhalten nimmt Start kurz nichts an.
- „Nicht mähen“: Plan-Schalter geht aus, der Mäher fährt heim; Aufheben fragt
  nach. Home Assistant währenddessen neu starten: bleibt aus und geht zur Zeit an.
- Plan vorher selbst ausgeschaltet: bleibt danach aus. Winterpause ebenso.
- Ohne Plan-Schalter: kein „Nicht mähen“. `layout`: `lawn`, `figure`, `day`.

## Ventilator (`m3-fan-card`)

- Rotor ziehen: folgt dem Finger, bis zehn Stufen rastet er ein; ganz links aus,
  erst beim Loslassen. Nach dem Loslassen springt er nicht zurück.
- Tippen auf die Schiene setzt die Stufe, auf den ruhenden Rotor schaltet ein, auf
  den laufenden tut nichts.
- Senkrecht über den Regler wischen scrollt die Seite, seitlich wechselt nicht die
  Ansicht.
- Drehtempo folgt der Stufe ohne Sprung, rückwärts dreht er andersherum, beim
  Ausschalten läuft er aus. `animation: off` und reduzierte Bewegung: steht still.
- Gerät ohne gemeldete Stufe (Automatik): durchgehender Balken, „Auto“.
- Ohne Stufen: Schiene ist ein Schalter, kein zweiter Knopf im Kopf.
- Fünf Programme: Menü; vier: Knöpfe. Feinstaub, Filter knapp, Temperatur als Chips.

## Aktive Geräte (`m3-active-card`)

- Tippen schaltet aus; die Kachel steht rund 2,5 s als „Aus“ da und geht dann.
  Ein zweiter Tipp in dieser Zeit schaltet wieder ein, „Rückgängig“ ebenso.
- Geht das letzte Gerät aus, verschwindet die Karte ohne Lücke (Sections und
  Masonry). Beim Bearbeiten des Dashboards bleibt sie sichtbar.
- Bewegung: Die ausgeschaltete Kachel verblasst, schrumpft weg, und die übrigen
  gleiten in die Lücke, auch seitlich. Beim Filtern (auch schnell
  hintereinander) springt nichts. Mit `animation: off` geht alles sofort.
- Steckdose mit `in_use_above`: darunter sofort aus, darüber und ohne Messwert
  mit Nachfrage; „Alle aus“ lässt sie an und nennt sie.
- Ein Gerät, das nicht reagiert, bleibt an und wird gemeldet.

## Vor jedem Release

1. Alle Cross-Cutting-Punkte (C1–C15) auf mindestens 3 unterschiedlichen Karten
   durchgehen (eine einfache, eine mit Editor-Unterinhalten wie Battery/Power-List,
   eine mit Animation wie Progress/Light).
2. Jede der 80 Karten mindestens einmal mit einer Minimal-Config und einmal mit
   einer voll ausgereizten Config (alle Farben/Optionen gesetzt) rendern.
3. `CHANGELOG.md` gegen die tatsächlich getesteten Änderungen abgleichen.
4. Die Kartenzahl abgleichen. Zwei der vier Stellen zählen sich seit der
   Doku-Generierung selbst: `README.md` und die `description` in `package.json`
   bekommen sie von `npm run docs` aus der Zahl der `docs/cards/*.md`, und der
   CI-Step "Docs up to date" schlägt fehl, wenn jemand sie von Hand verstellt.
   Von Hand bleiben die Überschrift der Cross-Cutting-Checkliste zusammen mit
   Punkt 2 dieser Liste — und die **Beschreibung des GitHub-Repos**, die in
   keiner Datei liegt und deshalb bei jedem Release übersehen wird. Sie stand
   bei 2.3 noch auf 29, sieben Karten und vier Releases zu spät:
   `gh repo edit j0sp0r/m3-cards --description "…"`
   Gegenprobe, statt zu zählen — die Zahl muss der entsprechen, die
   `npm run docs` am Ende ausgibt:
   `grep -rho 'type: "m3-[a-z0-9-]*"' src/*.ts | grep -v editor | sort -u | wc -l`
5. `CARD_VERSION` in `src/const.ts` und `version` in `package.json` auf die neue
   Nummer setzen. Beides passiert erst zum Release, nicht während der Arbeit.
6. Alles, was öffentlich wird, auf sensible Daten prüfen: die Commits seit dem
   letzten Release (`git diff origin/main..HEAD`), Commit-Autoren, das gebaute
   Bundle, die Release Notes und **jedes neue Bild**. Gesucht wird nach
   Tokens und Schlüsseln, internen IP-Adressen und Hostnamen, E-Mail-Adressen,
   Gerätekennungen (IMEI, ICCID, MAC, Zellen-ID) und Adressen. Screenshots von
   einer echten Instanz zeigen schnell mehr als gedacht — eine Zellen-ID
   verrät ungefähr den Standort, ein Kalendereintrag die Wohnadresse.
