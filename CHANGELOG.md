# Changelog

Alle nennenswerten Änderungen an diesem Projekt werden hier dokumentiert.
Format angelehnt an [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
Versionierung folgt [SemVer](https://semver.org/lang/de/).

## [Unreleased]

### Fixed

- **Media card** (#244). With `hide_when_idle`, an idle player no longer flashes
  on dashboard load while the card checks the queue. A playing card stays
  visible when playback stops until the queue answers.

## [3.0.0-beta.4] – 2026-12-29

### Added

- **Leak card: two more layouts** (#179). `layout: list` has the header of the other
  cards and a row for each sensor, `layout: grouped` shows dry sensors as chips and
  gives rows only to wet and silent ones. Both fold with the chevron at the top
  right, in place or as a sheet. The banner stays the default.
- **Text size.** Every card has a "Text size" slider under Appearance
  (`font_scale`, 85 to 130 %), and `m3-font-scale` in a theme sets it for the
  whole dashboard. Icons keep their size, large figures grow half as much, and
  nothing gets smaller than 11 px.
- **Long names can slide through**, as the title in the nav card's music bar
  does: once when the card comes on screen, or again and again with pauses
  (`long_names: once` or `slide`, "Long names" in the editor, `m3-long-names` in
  a theme). Cut off with "…" stays the default.
- **Battery card: leave out integrations.** `exclude_integration` keeps the devices of
  whole integrations off the card, such as those of a second Home Assistant.
- **Energy usage card folds.** `collapsible` gives it a header with the period and its
  total, and folds the card to it, as the other data cards do.
- **Clear out what is gone.** A card's settings name the entries of its list that Home
  Assistant no longer knows, with a button to take them off the card.
- **Battery card: report silent batteries.** `notify_unavailable` adds devices without
  a value for 12 hours to the daily or weekly message.
- **Battery card: each device once.** Discovery leaves out the "battery low" sensor of
  a device that also reports its level in percent.
- **Irrigation card: a factor for each zone** (#238). `factor_entity` names a sensor
  or number the plan multiplies the time by, for example by soil moisture; `0`
  leaves the zone out. The docs now say that zones run one after the other, with an
  example of a schedule (#239).
- **Room card: actions for the sensor chips** (#237). `sensor_actions` sets tap and
  hold for temperature, humidity and power, `extra_sensors` takes them per entry.
- **Room card: `cover_active: moving`** (#236) counts a cover as active only while it
  moves, not all day because it is open.
- **Weather alert card: Switzerland** (#235). Finds the MeteoSwiss warnings of Swiss
  Meteo and the Alertswiss alerts of Swiss Public Alerts by itself.
- **Heading card: several buttons with a value** (#234). `actions` lists buttons
  that show an entity's state or how many of some entities are on, each with its
  own icon, color and tap. At 0 a button is hidden, unless `show_zero` keeps it.

### Changed

- **Less work for phones and wall tablets.** The appliance, progress and timer
  cards draw only their wave while something runs, instead of the whole card
  sixty times a second, and the appliance card rests while it is scrolled away.
  So do the media card's volume wave, and the mower card while the mower stands.
  The clock no longer builds two time formatters per frame.
- **Remote and updates cards** take the integration of an entity from what Home
  Assistant already sent, instead of loading the whole entity registry.

### Fixed

- **Nav card**: a docked bar is centered on the content again in browsers with a visible scrollbar
  (Windows, Linux). It sat half a sidebar too far left (#243).
- Leak card: the text is no longer squeezed when valve and test chip show together, the
  folded icon is readable in a light theme, and the editor keeps a sensor's last-seen
  entity.
- Back with a menu or sheet open inside another sheet no longer leaves the page blocked
  by something invisible, and pulling an inner sheet down moves that one, not the one
  behind it.
- Back closes every sheet: also the ones of `expand_mode: sheet`, the room card's
  picker, network and updates.
- A dropdown menu closes when its card leaves the page.
- A popup opened by holding a tile stays open when the finger lifts outside it.
- Cover and media sliders no longer follow the mouse after a view change during a drag.
- A slider's last value is sent once, also in the active and lights overview cards.
- A button waiting for its second tap ("Sure?") is no longer still armed after a view
  change: updates, to-do, leak and check-in acted on a single tap on coming back.
- After a view change: the time card's wheels keep their time, the power summary, energy
  usage and gauge show the final figure, the room card is not cut off, hidden popup and
  chip cards take no space again, connected buttons stay connected, a calendar event opens
  again, and cards follow a new width.
- A time set with `apply_mode: instant` is sent when the view is left right after.
- Active card: a room no longer turns invisible while other devices in it are still on.
- Inbox: unfolding no longer sticks and jumps.
- Network and availability cards: a filter whose last entry has gone does not come back by
  itself, a second tap on the hint shows everything again, and filtering moves smoothly.
- Untitled network, weather alert and inbox cards on one page no longer fold together.
- Long names in dropdown menus, dialogs, the network sheet, the calendar event and the
  detail sheet wrap instead of running over each other or out of the frame.
- Editors: the move and remove buttons of an entry go below its fields on a phone.
- Texts for exactly one plant, day, room or device.
- A sheet or dialog left open, or still sliding out, while the view changes no longer
  stands in the middle of its card when the view comes back.
- Network card: naming a device no longer draws its icon over the "Icon" label.
- **"Show more" buttons no longer shrink for a moment** while a list opens, on every
  card that opens or folds; the share bar of the top consumers card no longer
  vanishes for that moment either.
- **Humidifier card:** the mode dropdown opened the browser's own list, which ignored
  the theme. It now opens the same menu as the appliance card, with the mode icons
  (#240, thanks @vishalhabib99 for #241). So does the choice of calendar for a new
  event on the calendar card.
- **Timer card:** `hide_when_empty` leaves no gap in the dashboard anymore (#242).
  Nor does `hide_when_ready` on the progress card, nor `unavailable_style: hidden` on
  the button, climate, appliance, printer and both mini cards. All of them now stay
  while the dashboard is edited.
- **Fewer controls drawn by the browser:** the "All day" switch of the calendar's
  new-event form, the group volume in the list of players, the food field on the pet
  card, and the scrollbars of lists and popups match the rest of the suite.
- **Active card: a lamp's tile dims.** It showed the brightness as a bar but could not
  be dragged, and a dashboard with swipe navigation changed the page instead. A
  sideways drag now sets it (`brightness_slider: false` turns that off).
- **Nav card:** with the menu open, the play button of the music bar works again;
  the menu lay over it unseen.
- **Inbox card** without `rules` no longer fails inside a popup.
- **Camera card:** "Watch live" is sized like the rest of the card.
- **A number stays with its unit:** "55 min" no longer breaks across two lines.
- **Waves run at the same speed on every display.** They moved a step per frame,
  so a 120 Hz phone showed them twice as fast and a slow tablet at half speed.
- **Energy cards:** answers from the statistics are dropped after half a minute.
  They were kept for as long as the page was open, which added up on a wall
  tablet.
- **Appliance card:** the wave goes on after the card was taken off the page and
  put back, and a slider's wave rests once the machine is done.

## [3.0.0-beta.3] – 2026-12-28

### Added

- **New card: Active (`m3-active-card`, card 72)** — the lamps, sockets and
  players that are on right now, each a tile, and a tap switches it off;
  nothing on, no card. It shows only what you list or label. A socket can
  carry a threshold (`in_use_above`): above it the computer or monitor behind
  it counts as in use, switching it off asks first and "All off" leaves it on.
  With undo, protected devices, filters by kind, a view by room and devices
  that have been on for long at the top.
- **New card: Inbox (`m3-inbox-card`, card 74)** — Home Assistant's notifications
  and your own notices, such as "window open and it rains", in one place, the
  most urgent first. Three layouts: in groups, as one list with the most urgent
  entry open, or one at a time. Swipe an entry away, with an undo; with nothing
  to show there is no card. As a row, tile or pill too.
- **New card: Schedule (`m3-schedule-card`, card 75)** — shows and changes a
  schedule helper of Home Assistant. Days with the same times share a row and
  are changed together; times are dragged, stepped or typed, and saved by
  themselves with an undo, or with a button. Also as seven lanes or as a
  24-hour ring, and as a row, tile or pill. What a time carries, such as a
  temperature, is shown and kept.
  Its editor can write the automation that switches thermostats, lights or
  valves by the plan, waits for open windows, and makes a plan for each
  further thermostat; one card then switches between the rooms.
- **New card: Irrigation (`m3-irrigation-card`, card 76)** — starts and stops the
  zones of a garden, one after another or at once. Its editor writes the
  automations that close every valve on time: without a dashboard, after a
  restart, and when a valve was opened by hand. It says so when a valve does not
  close or water flows although everything is shut, by message too. With a plan,
  a rain pause, a winter break, soil moisture and water use. As tiles, a list or
  one line, and as a row, tile or pill.
- **New card: Mower (`m3-mower-card`, card 77)** — a robot mower: where it is, how
  far it got and when it starts next. Starting asks first, pausing is one tap,
  and an error is loud. "Do not mow" for today, some days or the winter: its
  editor writes the automation that holds the plan back, also after a restart.
  With zones, blades, cutting height and a message on the phone. As a lawn, one
  large figure, or today and tomorrow, and as a row, tile or pill.
- **New card: Air Quality (`m3-air-quality-card`, card 78)** — the air of every
  room and what to do about it. It finds the sensors and windows itself, says
  "air the room" only when that helps, and with the window open whether it works.
  Carbon monoxide is shown as danger, also on a folded card; it does not replace a
  CO alarm. Each value has its limits and its past, and messages on the phone can
  be set up. As rooms, a list or a day, and as a row, tile or pill.
- **New card: Scenes (`m3-scene-card`, card 79)** — the scenes of every room as
  shapes in the colors of their lamps. It says which was started last and whether
  a lamp has changed since, but never that one is "active", because Home Assistant
  does not know. Lamps that do not answer are named, "Undo" puts the light back,
  and scenes with a lock or garage door can ask first. Scripts too, if you name
  them. As shapes, tiles or one large scene, and as a row, tile or pill.
- **New card: Weather warnings (`m3-weather-alert-card`, card 80)** — official
  warnings from Deutscher Wetterdienst and MeteoAlarm: what, how severe, for how
  long and what to do. The card is gone while there is none, but shows when its
  source does not answer, because then nobody knows. Mild warnings can be hidden
  until they change, severe ones only folded. A message on the phone can be set up.
  As one large warning, a list or a time line, and as a row, tile or pill.
- **Weather card: `show_alerts`** — the most severe warning as a strip under the
  current conditions; a tap opens all of them.
- **New card: Fan (`m3-fan-card`, card 73)** — for fans and air purifiers. The
  rotor is the slider's handle and turns as fast as the device runs, backwards
  in reverse. With presets, oscillation, direction, fine dust, filter and
  temperature, and only what the device can do. As a row, tile or pill too. The
  details of a fan open with it.
- **Room card: `heating_tint`** — the temperature turns orange while the room is
  being heated. The area's thermostats are found by themselves;
  `heating_entities` names a pump, a relay or a valve instead.
- **Updates card: update all** — a tap on the counter lists every pending update
  with a tick and installs what is ticked with one button. Home Assistant works
  through the list by itself, even with the app closed, and what restarts the
  system goes last. Firmware starts unticked. `update_all: false` turns it off.
- **Six more cards fold** (`collapsible`): power summary, solar battery, gauge,
  cost, energy flow and waste; the system card could already, and now has the
  switch in its editor. Folded, each keeps its main reading: the power, the
  charge level, the amount, the next collection.
- **`icon_shape`, on every card with an icon at the top left:** the shape of its
  surface, picked in the editor from fourteen Material 3 Expressive shapes —
  rounded square, circle, arch, pentagon, cookies, clover, flower and more. A
  theme sets it for the whole dashboard with `m3-icon-shape`. Left out, nothing
  changes.
- **The settings of every card in Material 3:** sections as a joined list that say
  what is set inside, a search, a filter for what differs from the default, and
  shapes, corners and colors to pick from as pictures. A few choices are chips or
  buttons instead of a menu. Home Assistant's own pickers for entities, icons and
  actions stay and are drawn to match, with their lists, menus and extra fields.
  In the button card a value set back to its default leaves the YAML.
  Entries of a list keep keys their editor does not know (tariff, vehicle,
  waste, humidifier, aquarium).
  Options that only YAML had are in the settings now: the heating card's buttons,
  the clock's other time zones, the first camera and its folding, more colors and
  tap actions, and others.
  A closed section says what is set in it, and a time is picked from the device's
  own clock.
- **`expand_mode: sheet` for every card that folds** (#179): the card stays folded
  and its chevron opens it in the bottom sheet, so no other card moves. In the
  editor under "Opens", once the card is collapsible.
- **Button card: `connect_cards`** joins neighbouring buttons into one block,
  side by side and of different heights too. The heading's `connect_cards` now
  does the same for cards beside each other.
- **Heading card: `connect_cards`** joins the cards below it, up to the next
  heading, into one list with tight inner corners. A card you unfold steps out.
- **Heating card: `power_position`** — `right` puts each tile's on/off button
  on the right, the name on the left. The editor also has fields for the name,
  icon and humidity sensor of each listed thermostat now.
- **Remote card: a touchpad instead of the ring** (`navigation: touchpad`, #229) —
  swipe for a direction, keep the finger down to repeat it, tap for OK, hold for
  a long press.
- **Remote card: `full_width`** fills the column instead of stopping at 440px (#227).
- **Timer card: `time_buttons`** picks the buttons that change the time, such as
  −5, −1, +1 and +5 minutes (#230).
- **Multi graph card: `state_coloring`** colors each part of a curve by the value
  it has there, with hard steps or a gradient (#225).
- **Plant card: `readings`** — light, nutrients, temperature, humidity and
  battery under each plant, with a small bar that shows the good range. Found
  on the plant's own device, or set per plant (#233).
- **Departures card: Swiss Transport** — its sensors are recognized by
  themselves, with delays and the kind of vehicle (#231).

### Changed

- **The same setting is called the same on every card.** Sections and fields
  such as Display, Layout, Notification or Excluded areas had a text of their
  own per card, and often a translation of their own; they now share one. A
  number of wrong translations went with it, most of them in Ukrainian and
  Portuguese. A translation of your own registered in `window.m3CardsTranslations`
  may name keys that are gone (`editor_leak_notify` is now `editor_notify`);
  those lines are ignored, the new names are in `docs/translations/template.js`.
- **Folded cards look alike.** Every folded card is one row of the same height:
  icon, name, a line under it, one reading, the chevron. The colour sits on the
  icon, which also tells the state: filled while something runs, grey when it
  is off, tinted in the warning's colour when something needs attention, and the
  same folded and open. A coloured
  chip now only appears for a warning. Power summary, cost, weather and waste
  shrink from their large head to the row, and the icon and the figure travel
  between the two.
- **The chevron is separate and neutral on every card.** Appliance, vacuum,
  camera and vehicle card had it inside the status pill, and at phone width the
  vacuum card lost it altogether. Room cards keep theirs.

- **Power is a pill wherever it is the current draw** (W, kW): with the bolt, in
  the card's colour, folded and open alike. Totals, days and degrees stay plain
  figures; a warning keeps its own icon and colour.
- **The "Add card" dialog shows thirteen more cards live**, among them battery,
  calendar, leak, lights overview, occupancy, plants and updates. A card there
  is as tall as its content and fades out at 340px, so one that finds thirty
  rooms no longer stretches the whole row.
- **New cards start with something that suits them:** a thermostat rather than a
  fan controller, a lamp in reach, a real meter; nothing hidden, no diagnostics.
- **A card without its entity says what to pick** instead of showing Home
  Assistant's red error, also after clearing the field in the editor.

### Fixed

- **Plant card: a `plant.*` entity of the current plant integration has a
  reading again.** It no longer carries `moisture`; the card reads it from the
  sensor on the plant's device, with the minimum and maximum set there (#233).
- **Camera card: an older UniFi Protect event plays its clip** instead of
  opening the details. Its id is not in Home Assistant's history; the card now
  looks it up in the integration's media source (#200).
- **Camera card: a clip starts without sound**, so that it starts by itself in
  the Android app too, with a button for the sound (#200).
- **Appliance card:** a folded card keeps the colour its rule gives to "off"
  instead of turning grey.
- **Camera card:** `accent_color` colours the icon too, on or off, and is in the
  editor.
- **Vacuum, printer and vehicle cards:** the icon's ground is as strong as on
  the other cards, so cards in a column match.
- **Remote card:** the gaps in the ring are equally wide from the middle to the
  rim (#228).
- **Light, humidifier and appliance cards:** leaving the page within half a second
  of moving a slider no longer leaves the card stuck on that value; the light
  card showed a lamp as on although it was off (#226).
- **Light themes:** sheets are light instead of muddy grey, small secondary text
  and icons on tinted grounds are legible, the short message bar and the tariff
  tooltips are dark on light, and buttons in the theme's primary have readable
  ink.
- **Nothing found is no longer "all fine":** leak and router diagnostics cards
  say that no sensor or router was found. The system card calls itself Home
  Assistant and names System Monitor, not Glances.
- **Status and appliance cards:** a version such as "24.2.1" is no longer cut to
  24.2.
- **Folding a card up in a connected list** is one movement: its corners and the
  gap close along with the height instead of jumping at the end, and the old
  head is gone before the text of the row appears in its place.
- **A subscript in a card's name** ("CO₂") is no longer cut off (#224).
- **Button card editor:** shows what a tap really does by default, and changing one
  action no longer writes the others; setting a long press on a light stopped its
  tap from switching it.
- **Aquarium card:** a heater that draws nothing is only flagged while the water is
  below its target band; its own thermostat rests otherwise.
- **Remote card:** the volume and channel keys wrap in time on a narrow card.
- **Heating, climate overview and lights overview card:** the editor has the
  switch for `scroll_on_expand` too; it was YAML only.
- **Battery card:** the icon is red as soon as one battery is nearly empty. A
  sensor out of reach turned it grey, beside a red count.
- **Folding cards stay folded** when you leave the page and come back. A card
  folded by hand looked itself up under the next page's address on the way out,
  found nothing and opened.
- **Two folding cards for one entity** on a page, such as a meter's day and month
  chart, no longer fold together. Cards with a name forget their fold once.
- **Updates card:** the notification follows `include_types` like the list does
  (set it up again to apply it), and updates of a hidden group no longer show
  for a moment after loading.
- **Error messages say what failed and why.** After a lost connection the camera
  card showed "That did not work: [object Object]". All cards and editors now
  read Home Assistant's errors the same way, name the action or device, and say
  so when the connection dropped and it is unclear whether a command arrived.
  Camera movement, lock, pet, counter and active card have clearer texts.
- **Red message bar in the Material 3 Expressive look:** larger, with what
  failed as a title, an icon in a cookie shape, a spring as it comes in and a
  close button. It stays for nine seconds, and its text is readable on themes
  with a light error color. Errors in the editors and on the lock card have a
  surface of their own.

## [3.0.0-beta.2] – 2026-12-26

### Added

- **Multi graph card: `smoothing`** — `none` draws real readings, so a short
  peak such as a heat pump's start keeps its full height; `strong` leaves the
  trend. Without it nothing changes (#208).
- **Button card and chips: `select_menu`** — a tap on a `select` or an
  `input_select` opens its options as a menu, one row high instead of a button
  per option.
- **Battery card: `max_level`** — only batteries at or below this level show as
  rows, plus unavailable ones; the rest sit behind "show more". Without it
  nothing changes (#220).
- **Heading card: `states`, `decimals` and `badge_position`** — the badge's color,
  icon or text by its value, its decimal places, and a place at the right end of
  the row (#211, #212, #213).
- **Lights overview: `use_light_color`** — a tile that is on takes the color its
  lamp shines in (#215).
- **Lock card: `state_labels`** — the active button names the state, "Locked"
  instead of "Lock" (#223).
- **Multi graph card: `states`** — a curve's color by its reading now, for all of
  them or per entry in `entities` (#209).
- **To-do card: `show_due` and `sort_by: due`** — when an item is due, and the
  earliest first (#217).
- **Cover card: `positions`** — buttons that move the cover to favorite
  positions (#218).
- **Top consumers card: `layout: bar`** — one 100 % bar with a legend instead
  of the rows. Without it nothing changes (#221).
- **Energy card: stacked bars** — `entities` draws one segment per sensor, for
  example gas, grid and heat pump in one card, with the total in the header, a
  legend with each sensor's value and a breakdown on tap. Before, comparing
  meters took one card each and their sum was shown nowhere. Cards with
  `entity` alone are unchanged (#219).

### Changed

- **Heading card: a badge showing an entity** writes its number and state as Home
  Assistant does, "23,1 %" on a German profile instead of "23.1 %" (#212).
- **State bars (history card, detail sheet):** a stretch where nothing is known,
  such as a sensor that was unavailable, is an outlined, hatched block instead
  of a thin line, so it is easy to see.

### Fixed

- **Energy card: gas meters that count energy in Wh or MWh** were not converted
  to kWh, because a `gas` device class was always read as a volume.
- **Updates card: updates from the Marketplace** are a group of their own again.
  Since Home Assistant 2026.11, where HACS became the Marketplace, they were
  listed as firmware and had no install button. In the config the group is still
  called `hacs`.
- **Media card: a playing Plex player** no longer leaves the card blank. Plex
  reports `media_content_id` as a number, which the card tried to read as a file
  path (#214).
- **Tariff card: `offpeak` no longer counts as "Peak".** With tariffs named
  "Peak" and "Off-peak", a `utility_meter` on `offpeak` showed the peak tariff
  and its price as the active one (#222).
- **Multi graph card: the dot under the pointer** sits on the line. The line is
  softened, the dot was not (#210).

## [3.0.0-beta.1] – 2026-12-24

### Added

- **Light card: `wave_style: expressive` and `expressive_wide`** — M3
  Expressive's slider for the brightness: a track cut open either side of a
  straight handle, 16px or 40px with an icon in it.
- **Media card: `volume_style`** — the same choice for the volume: `wavy`,
  `flat`, `expressive`, or `expressive_wide`, which holds the speaker icon in
  place of the mute button. The slider also answers to the arrow keys now.
- **Media card: `volume_on_release`** — the slider sends the volume once, on
  letting go, for a receiver that falls behind. While dragging it now sends
  whole percents only, so a slow drag makes fewer calls either way (#205).
- **Climate and humidifier card: `mode_buttons`** — `connected` closes the mode
  and fan rows up to one bar, `grow` makes the chosen button wider.
- **Vacuum card: `start_button: split`** — an arrow beside Start with the rooms,
  the other cleaning modes and the second small button in a menu.
- **Nav card: `action_button.shape: square`** — the button beside the bar as M3's
  floating action button: a rounded square that turns round while its menu is
  open.
- **Mini humidifier card** (`m3-humidifier-card-mini`) — a humidifier or
  dehumidifier as the mini climate card's tile: on and off, the humidity, and
  its target between minus and plus. Works with a switch, a number and a sensor
  too (#187).
- **History card** (`m3-history-card`) — several entities' states as timelines
  below each other, like Home Assistant's history graph: doors, switches, a
  washing machine. A finger along any bar reads all of them at that moment.
  Periods from 6 hours to 30 days, the name above or beside its bar, and rules
  that colour a state or turn a number into bands (#206).
- **Detail card: `states`** — colour and icon by value with the status card's
  rules: a battery red below 20 %, orange below 50 %, green above. On a
  timeline each stretch takes its state's colour (#207).
- **Humidifier and printer card: `size`** — `row`, `tile` or `pill` shows the
  one reading that matters, and the full card opens from it in place or, with
  `expand_mode: sheet`, in the bottom sheet (#179).
- **Humidifier card: the step comes from the device** when it names one
  (`target_humidity_step`) and `humidity_step` is not set.
- **`name_source` on the lights overview, plant, openings and occupancy
  cards** — found entities under their full name, without the device's name in
  front, under the device's name alone or the area's (#203).
- **Room card: `extra_sensors` with a look of their own** — `icon`, `color` and
  `states` per chip, the first two in the editor (#198).
- **Camera card: `chip_layout`** — the camera chips wrap onto more rows
  (`wrap`) or show icons only, with the name on the chosen one (`icons`)
  (#204).
- **Camera card: an event's clip plays over the dashboard** when `event_tap`
  has a `media-source://` path with a placeholder, as for UniFi Protect
  (#200).
- **Timer card: `tap_action`** for the header and **`timer_tap_action`** for
  each timer (#196).
- **Cover and light card: `show_slider: false`** leaves the slider out (#197).
- **Climate overview card** — a room under the mouse is picked out on the
  comparison scale too, and the other way round (#194).
- **Vacuum card: the map entity can be picked in the editor** (#195).
- **Printer card: `camera_card`** — any card in the place of the printer's own
  camera picture (#201).

- **Cover card: `slider_style: expressive`** — M3 Expressive's slider for the
  position: a 16px track cut open either side of a straight handle, a stop
  dot at the closed end, and a handle that narrows while it is held. Opt-in
  beside `plain` and `wavy`, in the editor.

- **Counts read right for 1, and for the languages that count further**:
  "1 component up to date", "1 plant needs water", "Show 7 idle devices"
  rather than "1 components" and "7 show idle devices". Plurals follow the
  language's own rules (`localizeCount`, CLDR categories), so Polish and
  Ukrainian translations can give their 2–4 and 5+ forms as `_few` and
  `_many`.
- **The profile's number format is followed**: a decimal point or comma, no
  grouping, or the browser's setting, as set under Profile → Number format,
  whatever the language. The NAS card's sizes and percentages too.
- **`expand_mode: sheet`** for the compact waste, solar battery, plant and
  dynamic tariff cards: `expand_on_tap` opens the full card in the bottom
  sheet instead of growing it in place, so the cards around it stay where
  they are (#179).
- **Twenty more cards fold to their header** (`collapsible`, off by default,
  switch in the editor's appearance section): battery, calendar, counter,
  energy, multi-graph, NAS, openings, power list, presence, updates, light,
  availability, network, tariff, occupancy, router, router diagnostics,
  weather, top consumers and leak. The header keeps its reading — the hero
  number, the count chip — so a folded card still says the one thing it is
  for. `default_collapsed`, `collapse_state_entity`, `collapse_memory` and
  `scroll_on_expand` work as on the room card. The leak card opens itself
  while a sensor is wet (#179).
- **Dynamic tariff card: `tomorrow_entity`**, a second sensor for tomorrow's
  prices, for integrations that keep the days apart (#191).

### Changed

- **Detail card: a state keeps its colour** whatever the period, and "off",
  "idle" and other states that mean nothing is going on are a quiet neutral
  where an entity has more than two. The most frequent state used to take the
  accent, which for a washing machine was "off".
- **Ukrainian is complete again**: the plant and dynamic tariff cards and 44
  other texts were still in English.
- **Dutch (Belgium), Polish and European Portuguese are complete**: 986, 845
  and 877 texts were still in English. They are first drafts by the maintainer,
  open to correction by anyone who speaks the language.
- **Brazilian Portuguese reads the European Portuguese texts** instead of
  English, until someone writes its own.
- **Nav card: menus and marker move on M3's springs.** The entries of the round
  button's menu grow out of the button, `marker_motion: spring` is a real
  spring, and a submenu folds back into its entry on closing.
- **Less to load: the cards also ship as several files** (#199). Installed
  through the Marketplace of Home Assistant 2026.12 or later, a dashboard
  loads about 0.65 MB (compressed) instead of 1.55 MB: an editor comes when it
  is opened, and only your own language is fetched. HACS, older versions and
  manual installs keep the single `m3-cards.js`, now 15 % smaller.
- **Surfaces step through four named levels** instead of fifteen
  percentages: `--m3-tone-low` (4 %), `--m3-tone` (6 %), `--m3-tone-high`
  (8 %) and `--m3-tone-highest` (12 %). Rows, wells and chips that were a
  shade apart now match, and a theme can set any level for every card at once.
- **Accent tints follow one scale** (`TINT` in `shared/tokens.ts`: 5, 8, 12,
  16, 20, 28 %) instead of two dozen percentages: icon wells, pills and
  chips that carry the same role carry the same strength in every card.
- **No text below 11 px**, M3's smallest type role: axis labels, AMS and
  speed labels on the printer, aquarium tiles, remote app tiles and some
  seventy other spots were 7–10 px. The weather card's hour axis shows the
  hour alone ("20" rather than "20 Uhr") so it still fits on a phone.
- **Big numbers on M3's display scale**: 36 px for a card's big value, 45 px
  for the hero cards (weather, cost, supply) and the single-value cards
  (lights overview, heating, energy usage, multi-graph, status), 57 px for
  the detail sheet, aquarium and vehicle — instead of six sizes from 30 to
  52 px. All take tabular figures and the same tight letter-spacing.
- **Calmer weights**: only hero numbers, titles and the selected state stay
  bold (700). Row values and chips are 600, row and tile names 500, so the
  number that matters stands out. Three buttons that fell back to the
  browser's 13.3 px font (humidifier modes, calendar days, media browse)
  take the card's font.
- **Buttons answer hover, focus and press** in every card with M3's state
  layer: a veil of the button's own colour, 8 % on hover (mouse only), 10 %
  focused or pressed. Cards that style their own states keep them, and headers
  and text areas that open the details stay plain.
- **Small buttons take a 48 px touch** without looking bigger: calendar add,
  pet food edit, vacuum map, the updates and maintenance row buttons and the
  navbar mini player.
- **Press morph** on the cover buttons, the light's power button and the
  updates and maintenance row buttons: pressed, they square up on a spring.
- **Light theme contrast**: the pastel accents no longer serve as text or
  icon colour on light surfaces — printer, updates, NAS, calendar, vacuum,
  progress, humidifier, camera and doorbell, leak valve, climate, remote app
  tiles, battery, energy flow, presence, aquarium and more now take a
  readable twin of their accent. Labels on tints are held to 4.5:1 (count
  chips, segment labels, pills), the helpers keep 15 % headroom, and a tint
  so strong it has no hue-keeping ink falls back to dark ink or white. The
  demo's light-theme audit went from 124 findings to 21 (the rest are
  measuring limits and a disabled button); dark is unchanged.
- **Shape scale**: every corner now sits on the M3 shape scale (0, 4, 8, 12,
  16, 20, 28, 32, 48 or full). 236 off-scale radii in CSS and `const.ts`
  were rounded to the nearest step; pills keep their exact half height so
  press morphs still start from them. A test keeps new radii on the scale.
- **Leak card**: the last-seen line no longer wraps out of a narrow row.
- **Solar battery card**: the `tile` layout no longer sits 12px lower than a
  neighbour of the same height. The flow tiles' padding rule also matched
  the card itself.
- **Texts and formats** (review findings):
  - Clocks follow the profile's 12/24-hour setting everywhere (openings,
    vehicle, printer, detail, energy usage tooltip), set once like the
    number format.
  - The time and pet cards use the language's AM/PM words.
  - The light and mini climate power buttons are announced as "Turn on/off"
    with their state, not as "mdi:power"; media custom buttons without a
    name read their icon name without the prefix.
  - The aquarium says "All devices on" instead of "2 of 2 devices on".
  - The room sheet's buttons say "Turn all on/off"; "All off" stays the
    status.
  - German gains the gauge's default name and five other missing texts.
  - The climate overview's mold digest uses a decimal comma for every
    language that writes one, not only German.
- **Unavailable is not "all good"**: cards no longer claim a good state
  when their entities cannot be read.
  - Plants: "No reading" (and "· 3 without a reading" for a partial
    outage) instead of "All 9 well watered" and a check mark.
  - Pet: "Unavailable" instead of "is content" when no feeding could be
    read.
  - Vacuum maintenance: "Unavailable" instead of "All good" when no part
    has a number.
  - Progress: an unavailable or unknown status is no longer "Ready".
  - To-do: an unavailable list shows no stale entries and no "nothing to
    do".
  - Network: every source unavailable reads "Unavailable", not "0 devices
    online · All 0 · Offline 11".
  - Solar battery: neither charge nor power reads "Unavailable", not
    "Ready".
- **One word for unavailable**: lock, alarm, vacuum, remote, occupancy,
  camera and timer say "Unavailable" like Home Assistant; "Unreachable" is
  kept for network reachability (NAS, leak sensors). Dimmed controls share
  one opacity (0.4).

- **One word per concept** (`docs/GLOSSARY.md`, checked by a test): German
  says „An“ for on, „Entität“, „Aktion“ instead of Service, „z. B.“,
  „anzeigen“ and typographic quotes; English is US English throughout
  ("color") and writes "5 %" like the rest of the cards. German says
  „Symbol“ like Home Assistant, and „Std.“ for hours everywhere.

- **Motion on M3's springs.** Folding, the compact-to-full expand and the
  blocks that come in with them now move on Material 3's spring tokens instead
  of fixed durations: the expressive scheme by default, the standard one for a
  theme that sets `--m3-motion: standard`. The springs are also published as
  `--m3-spring-*` custom properties for themes and card styles. Browsers
  without CSS `linear()` (Safari before 17.2) keep the previous curve.
- **"Show more" moves.** In the battery, power list, top consumers, weather,
  updates, NAS, occupancy, to-do, leak, waste, availability, network and
  climate overview cards the extra rows no longer appear in one frame: the
  card eases to its new height and the rows fade in.
- **The heading card's fold moves.** A tap fades the cards below out and
  eases the section up to the heading, or eases it down and lets the cards
  come in one after another, instead of hiding them in one frame.
- **Every fold closes without undershoot and opens with the fold's fade.**
  A shrinking card or section closes on a spring that never dips below its
  end height (which clipped the header for a moment); cards that fold through
  the shared controller let their blocks come in one after another on opening.
  Room, alarm, aquarium camera, detail and media folds use the M3 springs.
- **`animation: off` stops every transition and keyframe animation in a
  card**, and reduced motion does the same: before, some parts (the fold
  arrow, info chips, the detail sheet, pulses and spinners) kept moving. A
  keyframe animation runs in an instant, so it still ends where it should.
  The calendar's event dialog no longer waits out a closing animation it
  does not play, and the badge follows reduced motion too.
- **The M3 detail sheet is the default.** A tap that would open Home
  Assistant's more-info dialog now opens the suite's own detail sheet on every
  card, without `detail_mode` set. `detail_mode: more_info` keeps the dialog;
  entities the sheet cannot show (updates, buttons, scripts, scenes) open the
  dialog as before.
- **An action's `confirmation` asks in the cards' own dialog** instead of the
  browser's plain confirm box: the question as the title, Cancel and Confirm,
  in the theme's colours and the user's language. Every card that runs
  configured tap, hold or double-tap actions uses it.
- **One header, one chip, one row.** The cards that drew their own header
  (availability, dynamic tariff, lock, network, tariff, progress, time, to-do)
  now match the shared one: 44px icon with a 22px glyph, name 15px bold,
  subtitle 12px at the same softness. Remote, router and solar battery glyphs
  follow. Status and count chips are 30px with one weight (600); chips you
  press (chip buttons, scenes, multi-graph series, waste pickups) are 36px.
  Single-line list rows are 52px (updates, supply, status, to-do) and every
  list row has the same corner.
- **Every editor offers `animation`.** Twenty-two editors had no field for it
  although every card reads it, among them alarm, availability, camera,
  doorbell, departures, dynamic tariff, heading, heating, lock, nav, network,
  pet, plant, printer, router, solar battery, tariff, timer and vacuum
  maintenance.
- **The December cards' editors gain the appearance section**: departures,
  heating, timer, doorbell and pet now set the radius, single corners, the
  detail view and haptics without YAML; their glass switch moves there.
- **Filter options accept both spellings**: `include_label` and
  `include_labels` (and `exclude_…`), `include_areas`/`include_floors` beside
  `include_area`/`include_floor`, `excluded_entities` beside
  `exclude_entities`. Nothing is renamed; existing YAML keeps working.
- **Docs: `animation` on every card page** that lacked it (20 pages), the
  time card's options written out for the first time, and the button and
  climate-mini pages moved from the old `animations` to `animation`.
- **Compact layouts share their sizes**: a pill is 50px and a row 70px tall in
  the plant, waste, solar battery and dynamic tariff cards.

### Fixed

- **Climate cards: scrolling the page with a finger on + or − no longer changes
  the target.** A step is taken as the finger lifts, or once it has held still
  for a moment; one that slides off takes none. The mini climate and mini
  humidifier card too.
- **Heating card** — a target set just before leaving the page is sent; a
  thermostat in °F is shown in °F; a target band no longer runs into the
  header; the button of an unavailable room does nothing.
- **Vacuum card** — a call that fails takes the new state back at once instead
  of showing it for 70 seconds; a chosen cleaning mode no longer sticks after a
  change of suction; the start menu closes on a tap beside it and on Escape,
  and the card no longer jumps when a run starts from it; the map can be
  dragged with the mouse; warning and error chips are readable on a light
  theme.
- **Folding a card again while it still moves** starts from where it is, instead
  of running on and then jumping. All cards that fold.
- **Sliders send a value once**: a tap on the humidifier's, the light's or the
  vacuum's made two identical calls.
- **Climate overview: the thermostat sheet answers to the keyboard** — Escape
  closes it, and the focus goes in and back again.
- **Half-width cards**: weather, aquarium, pet, plant, vacuum maintenance and
  climate put on a second line what ran over one another or out of the card.
- **Weather card on a phone: the fold arrow** stands at the end of the
  condition's line, not on a line of its own.
- **Humidifier card** — the chosen fan step is readable on a light theme, and
  `mode_buttons` applies to the fan row in a narrow card too.
- **Plant card, `layout: row`** — the headline is no longer cut on a phone.
- **"Sure?" is no longer answered by a double tap.** The second tap counts only
  half a second after the first: lock, updates, leak, router diagnostics,
  availability, and clearing the done items of a list.
- **Keyboard: a button inside a tappable header does its own thing.** Enter on
  a light's power button or a fold arrow opened the details instead.
- **Leak card** — "water shut off" follows the valve itself, so a valve opened
  again later is no longer shown as shut; the button to acknowledge appears
  only with something to acknowledge.
- **Camera and doorbell** — ignoring a ring while talking ends the call; a ring
  does not end while someone talks; scrolling the page with a finger on the
  arrows no longer turns the camera; a clip that is gone says so; a door set to
  `style: slide` always asks where it is drawn as a button.
- **Alarm card** — can be disarmed during the entry delay; the keypad takes the
  focus and answers to the keyboard.
- **Router diagnostics** — restarts only a button of the same router; no
  restart button without an action behind it.
- **Network card** — hidden devices can be found and shown again, with the new
  filter "Hidden".
- **Light and cover sliders grabbed again right after letting go** no longer
  freeze half way. The colour temperature slider and the colour wheel work with
  the arrow keys. A cover that is unavailable no longer takes a new position.
- **Expressive sliders** follow the finger without trailing behind it.
- **Media card** — the volume no longer springs back while a slow player
  answers; each press of an arrow key counts; moving the slider of a muted
  player unmutes it with every `volume_style`; the title ends before the fold
  arrow.
- **Room card** — Enter on a tile with several devices opens the picker, as a
  tap does, instead of switching all of them; the picker answers to Escape; a
  folded card's tiles can no longer be reached with Tab.
- **Collapsible heading** — tapped twice quickly, the cards below stayed
  invisible; the next heading now moves with the fold instead of jumping.
- **Chips and tiles** no longer fire when the mouse was pressed on another one.
- **Button card** — `chip_buttons` no longer push the name out, and scroll;
  `vertical: true` is tall enough for its icon and text.
- **Remote card** — the text entry closes on Escape from anywhere and its Send
  button has its colour.
- **Details opened by holding a tile** no longer close as the finger lifts.
- **Lights overview** — "1 room · 1 light on" instead of "1 rooms".
- **Half-width cards**: lock, alarm, camera, updates, network, router, cover
  group, remote, media and light fit a half column on a phone.
- **Some 340 texts in Portuguese, Ukrainian, Polish, Dutch and Chinese were
  wrong or read badly** — "put out the bins" as putting out a fire, a volume slider
  labelled with a volume in litres, "for 5 min" as "in order to 5 minimum".
- **The card picker describes every card in German.** 28 of them still had
  their English text.
- **Nav card: the round button's menu vanished at once on closing** instead of
  folding back, and Escape left the keyboard focus on an entry no longer
  there.
- **Light card: the slider's track shows on a light theme.** It was a fixed
  white at 13 %, which a light card swallowed.
- **Compact rows are 70px tall as meant.** Home Assistant's own line height
  made them 72px, a little taller than the cards beside them.
- **The version in the console is the installed one.** 2.20.0 still called
  itself 2.19.0.
- **Room card** — chips from `extra_sensors` show the entity's own icon, or its
  device class's, instead of a gauge for all of them (#198).

- **Vacuum card: no map from MQTT Vacuum Camera.** Since Home Assistant 2026.8
  another integration's camera sits on its own device, and the card only looked
  on the vacuum's. It now also looks on devices with the same identifiers
  (#195, #202).
- **Compact cards opened inside a group card** (plant, waste, solar battery,
  dynamic tariff) keep their 12px padding: the group zeroes it, and the
  rounded corner cut off the header's first letter.
- **Dynamic tariff:** "Tomorrow" before its prices arrive puts "from ~13:00"
  under the label, instead of truncating both to "Tom… from ~13:…" on a phone.
- **Plant card** in a narrow column: the status wraps to a second line too.

- **Dynamic tariff card** — the average's "Ø" label and a window's "Peak"
  label ran into the "now" tag over the bars. The average moves to the side
  "now" is not on; a window that holds "now" drops its label in the chart
  (the chips below name it with its hours).
- **Compact tiles and rows in a group card** lost their padding, and the
  rounded corner clipped the number and the price strip.
- **Plant card** — the status was cut at 360–390px ("Dry for 16 h …"). It now
  takes the next line, and wraps once more before it is cut.
- **Remote card, keyboard** — Enter or Space on any focused key sent OK
  instead, and swallowed the key's own action: the card's arrow-key handler
  claimed them. It now leaves them to the focused key. The volume and channel
  rockers and the ring's arrows, which only listened for a pointer, answer
  the keyboard too.
- **Keyboard on every button-like element**: counter adjust buttons, the cover
  group's names, the leak card's valve and test chips, the NAS sync row and
  stat tiles, printer AMS slots, waste rows and its fold-back header, and the
  updates card's backup chip now answer Enter and Space. A test keeps it so.
- **Waste card** — acknowledging a pickup in the opened compact card also
  folded it back.
- **Documented options that did nothing now work**:
  - Heading: `scroll_on_expand`, `scroll_duration` and `collapse_memory`, also
    in the editor.
  - Cost: `subtitle` replaces the period's name.
  - Vacuum: `optimistic_timeout` and `map_max_zoom`.
  - Router: `rssi_entity` adds an RSSI chip; a discovered RSSI sensor shows
    too.
  - Vacuum maintenance: `tap_action` runs on the header.
  - Counter: `power_entities` was never an option there and leaves the docs.
- **Solar battery card** — the compact pill rendered 30px tall, a pill inside
  a pill: the status chip's `.pill` rule also matched the card's own pill
  layout. The chip is now `.phase-pill`.
- **Check-in card** — the green "checked in" status line dropped below 4.5:1
  in the light theme, softened a second time by the header's subtitle style.
- **Dynamic tariff card** — a sensor whose state is not the price (Frank
  Energie counts the day's 96 blocks) no longer shows that count as the
  price: the running slot wins, and the state is used only when its unit is
  a price. Prices under a name like `total_price_eur_kwh` are read without
  `price_key` (#191).
- **Appliance card: a `status_line` or `status_chip` template that renders
  empty hides the line or the pill** (`{{ … else '' }}`), instead of falling
  back to the default text (#192).
- **Lights overview card** — lights picked by hand in `include_entities` now
  show even when they sit in no area, and an explicit entity list still
  resolves with `auto_discover: false` instead of leaving the card empty
  (#190, #193).
- **Appliance card** — `status_chip` never showed for an entity that is never
  idle or done, a fridge's temperature say: the card counts it as running, and
  a running machine had no pill. It now gets one with the own text whenever
  there is no remaining time to show there (#188, #189).
- **Solar battery card: the bars no longer overshoot** the reading on their
  way to it.
- **Button card: `confirmation` is honoured.** An action set to ask first ran
  on the first tap; the card now asks, as the other cards already did. A
  service call with an area, device or label `target` no longer switches the
  card's own entity along with it.
- **Leak card: a sensor reading `unknown` is no longer "dry".** After a
  restart, or for a sensor that never reported, the row now reads n/a like an
  unavailable one instead of giving an all-clear it cannot back.
- **Climate card editor: the animation setting works.** It wrote the old
  `animations` switch, which the card ignores once `animation` is set, so it
  showed the wrong state and changing it did nothing. It is now the same
  auto / on / off choice as on the other cards.
- **Aquarium card (classic): device tiles follow their switches.** A pump or
  light turning on or off was missed until another watched sensor changed.
  The slot names and "Clean" are in the user's language instead of German.
- **Router and router diagnostics cards** repaint when their entities appear
  after the dashboard has loaded, instead of staying empty.
- **"–" instead of a believable 0** for a missing reading: the gauge card with
  `source: entities` when one of the two entities has no number, the NAS
  card's network tile, the vacuum maintenance card's volume.
- **Times follow the profile's 12/24-hour setting** in the camera and
  doorbell, multi-graph, aquarium, tariff, check-in and network cards, which
  went by the language.
- **Energy cards: wrong numbers.** The energy card reads meters in Wh and MWh
  and labels everything in kWh; the power list converts sensors in kW; the
  dynamic tariff takes the current price from the quarter hour rather than the
  hour's mean; the tariff and energy usage cards name the right days after the
  clocks change; `top_consumers` with `unit_mode: cost` finds the prices of the
  energy dashboard without `price_source`.
- **Energy flow card** — a grid that charges the battery is drawn as that; a
  sensor without a value shows "–" rather than 0, and no self-sufficiency is
  worked out from it; the solar label no longer sits under the line.
- **Cost card** — paging twice in a row lands on the right month, past periods
  are compared too, the forecast shows its amount, and a year counts by month.
- **Tariff card on a light theme** — the dearest tariff's bars and the current
  tariff's icon are no longer near-white on white. The cost card's budget chip
  is readable there as well.
- **Charts** — tooltips stay inside the card and the labels of an axis no
  longer run into each other: energy, energy usage, tariff, dynamic tariff,
  cost, detail and multi graph card. Two sensors in one room go by their own
  names in the multi graph.
- **Climate card** — the header and the setpoint show the keyboard focus again.
- **Supply card** — a scroll that starts on + or − no longer changes the count.
- **Detail sheet, nav bar** — `animation: off` stops the sheet a tap opens and
  the bar's row with an action button.
- **Multi graph, needle gauge and pet card** — the profile's decimal sign in
  every figure.
- **Alarm card** — a mode's name wraps on a narrow card instead of losing its
  end.
- **Folding a card, and "show less"** — what goes fades while the card closes
  over it. It was gone in the first frame, and an empty box shrank.
- **Detail card** — where an entity was unavailable, or nothing is recorded yet,
  the state bar thins to a line. The hatching there was hard to see, and a
  short dropout left specks of it; those are no longer drawn.
- **Detail card** — a door opened for a few seconds shows on the state bar; the
  "closed" that followed was painted over it.
- **Detail card** — a second curve is drawn only when it covers the same span,
  and its axis lines up with the plot.
- **Progress card** — `detecting_load` counts as preparing, as documented, and
  the text on `active_fill` is readable on a light theme.
- **Half-width cards, energy** — energy, energy usage, tariff, dynamic tariff,
  cost, top consumers, power list, power summary, solar battery, battery,
  supply, gauge, multi graph and detail card fit half a phone's width.
- **Calendar card** — an event that ends at midnight no longer counts for the
  next day, and one late on the day the clocks change is no longer missing; both
  dialogs keep the keyboard inside, close on Escape and give the focus back;
  switching the view or the month moves the card's height instead of jumping;
  "All day" is small again, as it was before the new-event form.
- **Time card** — scrolling the page with a finger on an arrow no longer changes
  the time; typing "0930" lands in hours and minutes.
- **Counter card** — "1.250,5" is read as written, in the number format of the
  language; a correction the meter refuses says so; long readings are drawn
  smaller instead of running out of the card.
- **To-do card** — Escape while renaming keeps the old name; a double Enter adds
  an item once; a cancelled drag leaves no gap.
- **Waste card** — an evening's "done" still holds after midnight; the button
  works with the keyboard in the `row` and `tile` layouts; the right day when the
  clocks change in between; a calendar that failed once is asked again after a
  minute.
- **Timer card** — the wave no longer runs twice as fast after a pause; colours
  readable on a light theme.
- **Printer card** — `optimistic_timeout` counts; a print that ends while "pause"
  is on its way shows as ended; `active_fill` is readable on a light theme.
- **Appliance and vehicle card** — "done" and "full" name the day when it is not
  today; a programme called "Eco 40-60" keeps its hyphen.
- **Status card** — only what can be switched jumps ahead of the answer; long
  words are set smaller instead of being cut.
- **Compact cards** — a tap on the badge or the text at the end opens the card
  too; only real buttons there keep the tap.
- **Half-width cards, household and time**: clock, counter, timer, time, calendar,
  departures, appliance and occupancy fit half a phone.
- **Nav card** — swiping along the bar works with labels on the active entry
  only, and the pill grows and shrinks with the way; a tap beside an open menu
  closes it and nothing else; a submenu of a segmented bar opens where there is
  room; `marker_motion` moves the pill without a page transition too; a tap on
  the page already open, and the second of a double tap, no longer fill the
  browser history; `auto_hide_on_scroll` hides the round button, the sheet and a
  bar with `edge_distance` completely; labels of the header and segmented bar
  scroll instead of shrinking to a letter; pulling up the drawer no longer
  scrolls the page, and Escape closes it.
- **Popups and detail sheets** — the page behind no longer scrolls.
- **Editors** — the badge of a nav entry, a counter's fixed number of digits and
  the light's slider in the detail sheet can be set again; twelve editors show
  every value they have stored; the text for the aquarium's cleaning reminder is
  used.
- **Cost and top consumers card** — a `currency` like "€" no longer empties the
  card.
- **Media card** — `active_fill` is readable on a light theme.
- **Camera and doorbell card** — a door whose lock does not answer says so
  instead of offering the slide.
- **Alarm card** — a mode of two words takes two lines instead of being cut off.
- **Closing a dialog** gives the focus to the row that opened it, not to a word
  in it.

## [2.20.0] – 2026-12-19

### Added

- **Dynamic tariff card** (new) — hourly prices from Tibber, Nord Pool, EPEX
  Spot or aWATTar, from a sensor's attributes or a service: the price now and
  its level, how long it lasts, a chart with the cheapest window, the peak
  and the average, today, tomorrow or the next 24 hours. Levels relative to
  the day's average or fixed, negative prices below zero, compact sizes, and
  a notification when the cheapest window begins (#170).
- **Plant card** (new) — every plant's soil moisture, the thirstiest on top,
  how long each has been dry, overdue and too-wet states, grouping by room
  with its climate, a valve per plant or per area, compact sizes, and a
  notification for plants dry too long (#165).
- **Power list card** — `energy_untracked` (with `source: energy`): a device
  the Energy dashboard has others included in, a main plug with single plugs
  behind it, shows only the power those leave untracked (#185).
- **Room card** — `categories[].add_entities` brings devices of any kind,
  from other rooms too, into a tile: a heater on a smart plug under climate.
  With a name of its own in `extra_domains`, a category of your own (#171).
- **Solar battery card** — compact sizes as on the waste card: `layout: row |
  tile | pill` show the charge and what the battery does, and
  `expand_on_tap` opens the full card in place (#176).
- **Group card** — `columns` puts the cards side by side, up to six to a
  row (#173).
- **Appliance card** — `show_status_line` and `status_line`, `show_status_chip`
  and `status_chip`: the line under the name and the pill on the right can be
  left out or given own text, a template included (#183, #184).
- **Cover card** — `set_on_release` sends the position once, when the slider
  is let go; while dragging, only the handle and the window preview follow
  (#169).
- **French** — the cards, editors and card picker in French, for `fr` and
  every regional tag (PR #172, thanks @IPv777).

### Changed

- **Waste card, solar battery card** — with `expand_on_tap`, the compact
  card now opens and closes as one moving surface: the frame eases to its
  new size and corners and the content comes in, instead of switching in
  a single frame.
- **Ukrainian** — complete again for everything 2.19.0 added (PR #178,
  thanks @rodion981).

### Fixed

- **Appliance card** — "Done 258 h ago" in a browser that had been closed
  through the last run: it kept the moment from the run before. A
  remembered moment now only counts if the browser was watching when the
  sensor's timestamp moved.
- **Waste card, solar battery card** — a pill or tile beside a taller card
  in the same grid row, one opened in place included, was stretched to
  that card's height; it keeps its own.
- **Timer card** — with `hide_when_empty` it stays visible while the
  dashboard is edited, as the media card does (#174).
- **Camera card** — live keeps playing when going full screen in the Android
  app: while full screen opens or closes, the page briefly reported as hidden
  no longer stops the stream, and in full screen the card counts as on screen
  (#175).
- **Tap and hold** (lights overview, badge, button and chip buttons, vacuum,
  climate overview) — a press is dropped when the page loses focus or
  visibility, as when Android's home or recents swipe starts on a tile, and a
  release without a press of its own no longer taps (#177).
- **Editors** — the "light card in the detail sheet" choice only shows where
  the sheet can open on a light: not on an appliance card or any card whose
  entity is something else (#181).
- **Multi graph** — each chip writes its own sensor's unit: a power sensor on
  a card without `device_class` reads "699 W", not "699°". New `chip_unit:
  full` writes "21.4 °C" instead of "21.4°" (#180).
- **Documentation** — pictures and links in `docs/cards/*.md` are relative to
  the file itself, so they show when the source is read on GitHub (#182).

## [2.19.0] – 2026-12-16

### Added

- **New card: M3 Pet Card** — looking after a cat, a dog or any pet. Today's
  feedings as buttons (1×, 2×, 3× or own times; each counts in its own
  window, `day_start` for late feeders), daily chores as rings that count down
  the time left, occasional ones as bars, and the header's animal as the mood,
  in Material 3 Expressive shapes. A tap ticks off with Undo; a feeding
  already done is never counted twice. Optional food stock: taken off once per
  feeding, "lasts about 6 days", Refilled, Buy more and exact entry. A smart
  feeder, litter box or fountain picked in the editor gets a block of its own:
  status, problems, levels, and its feed or clean button, which also ticks the
  task off. Presets per animal; the theme's primary colour, or `color: pet` for one per animal,
  `collapsible`. Notifications, set in the editor: forgotten feedings and
  walks, due chores, occasional tasks, low food, "fed at 07:10 · Alex", a daily
  recap, quiet hours and a Done button on the phone. They are one automation
  that also keeps their settings. The editor creates missing helpers.
- Appliance and printer cards: `unavailable_style` (`dimmed`, `normal`, `hidden`), as on the button and climate cards. `normal` keeps the card in full colour while the device is unavailable or offline, for a 3D printer switched off at the plug. In the editor, under Colours.
- Humidifier card: `wave_style` (`wavy` or `flat`), as on the light card (#168).
- Waste card: `expand_on_tap`. A compact layout opens into the full card on a tap, and a tap on the full card's header folds it back (#166).
- Sheets: scrolled, the content fades out under the grip instead of being cut off hard through the header's buttons.
- Navbar media bar: Spotify's own player is left out while it plays on a speaker that is already listed, or plays nowhere; playing on a phone it stays, as the only sign of the music.
- Media card: Spotify at the top of the library when the Spotify integration is set up and can play on the player (Cast lists no Spotify of its own); a pick moves Spotify to the speaker and plays it there. `show_spotify: false` leaves it out.
- Media card: `library_sources: music` keeps camera, picture, speech and recording sources out of the library; the navbar's player sheet uses it.
- Media card: `artwork_size`, the cover's side in the full layout, and `artwork_layout: top`, the cover large above the title and artist, which slide when too long.
- Simplified Chinese (`zh`), with Traditional Chinese tags reading the same table. Thanks to @justone623 (#157).
- Chips: `hide_unmatched` leaves a chip out while none of its state rules matches, for warning chips such as a blocked cover or an obstacle (#159).
- Media card: `custom_buttons`, icons with an action of your own beside the playback controls, on the card, in the detail sheet or both (#160, #158).
- Media card: a `players` entry takes its own `volume_down_action` / `volume_up_action` (#158).
- Nav card: `media_bar`, a mini player above the bar while something plays. A tap opens the media card in a sheet; play/pause works from the strip. For a television the sheet has two pages, the player and its remote card, a swipe apart. A TV shows the app in front (SmartTube, Netflix), and its Cast twin's stale session is left out. The strip draws in beside the open action menu. A TV that names no app (only Android TV's remote service) still shows, as "TV on". Beside play, a TV's strip has its remote instead of the speaker button. The strip reads "Title • Artist" over the player, and a line too long for it slides to its end now and then. While music plays, its progress line is a travelling wave; the sheet shows the cover large above the title. Swiped sideways, as on Spotify, the strip skips to the next track (left) or the previous one (right); `swipe_tracks: false` turns that off. Over a footer or under a header the strip keeps to a floating bar's width instead of running across a desktop screen, in the middle or where `align` puts it.
- Templates: the card's own `entity` is available as the variable `entity`, as in `{{ device_name(entity) }}` (#161).
- Badge: `detail_mode`, so a tap can open the M3 detail sheet instead of Home Assistant's dialog (#162).
- Media card: the "+N" fills and carries a note while another listed player plays (#158).

### Changed

- `action: url` opens the custom schemes of apps on a wall panel or a phone (`ks://`, `fully://`, `homeassistant://`, `tel:`, `mailto:`), as Home Assistant's own cards do. Schemes that carry a payload of their own (`javascript:`, `data:`, `vbscript:`, `blob:`, `file:`, `about:`) stay refused (#164).
- Media card, navbar media bar and remote card's transport row: a tap on play, previous or next widens the button for a moment and lets it spring back, and the buttons beside it give way and return — the M3 Expressive button group.
- Media card: the tap morph on its buttons shows again — it sat in a class that the button's own re-render wiped, and under the playing shape. Navbar media bar: the play button moves exactly as the media card's: it turns over at once on a tap, round paused, a squircle playing in the same proportion, the corners pulling in under the finger, the glyphs cross-fading.
- Media card: play/pause turns over at once on a tap instead of when the player reports back a second later; the library unfolds and folds, and scrolls into view when it opens. Spotify as the source is a link to Spotify: on a phone it opens the app as it is, so the playing song goes on instead of starting over; on a computer it shows the track on Spotify's web page. With `artwork_layout: top` the cover keeps the same gap above as at its sides.
- Media card: a television that says only "on" gets a play/pause toggle instead of a play button its app ignores, and an app reported as a package name ("org.smarttube.stable") is named ("SmartTube"). A television with nothing reported playing shows no "Live" bar, and no library while its app list is empty.
- Detail card: the trend chip names its period ("+426 · 1 h"), and the age moved under the reading as "Changed 3 minutes ago", so the two no longer read as one; `show_changed: false` leaves the age out (#163).
- Media card: the card's own `volume_down_action` / `volume_up_action` apply to its own `entity` only, no longer to every player in `players` (#158).

### Fixed

- Waste card editor: the size field shows the layout that is set, instead of staying empty (#167).
- Nav card: the TV sheet is as tall as the page in view, so the remote no longer sits over the player's empty height, and the player page no longer shows its edge as a hairline beside the remote.
- Nav card: a docked bar follows Home Assistant's sidebar being opened or closed, instead of staying at the old edge, under the sidebar or short of it; the active entry's highlight goes with it.
- Nav card: a bar docked at the top (`header`, or `position: top`) holds the top of the view open, bar and mini player together, instead of lying over the first cards. With `style: sheet`, the mini player no longer runs off the right edge when the bar's entries scroll sideways.
- Media card: `hide_when_idle` keeps the card visible in edit mode and in the editor's preview (#158).
- Media card: a paused Google Cast player that turns idle stays in the card instead of handing back to the card's own player (#158).
- The gauge card's default title, the heading card's placeholder, the colour and value-map placeholders, the remote's rocker labels and the aquarium's device count no longer show German in other languages (#157).

## [2.18.0] – 2026-12-13

### Added

- **Printer card:** `layout: appliance`, a second look matching the appliance
  card: the time left large in the header with the end time under it, a flat
  bar with the percentage. The classic look stays the default. And
  `show_pause: false` hides the Pause button. Thanks, @nicknol (#145).

- **Departures card, `line`, `line_color`, `line_type`:** some integrations,
  IDFM for Paris among them, put each departure in an entity of its own and
  leave the line out, so the badge showed "?". The line, its colour and its
  vehicle type can now be set for the card or per stop; they fill in only
  what the sensor leaves out. In the editor. Thanks, @adelatour11 (#127).

- **Room card, `category_picker_mode`:** the device picker was confined to the
  card, leaving little space on compact dashboards. `dialog` opens the same
  live list and controls in the shared M3 modal; `inline` remains the default.
  Each category can override the card's mode or inherit it when unset. Both
  settings are available in the visual editor. Thanks, @TheMark-M (#134, #138).

- **Departures card, human-readable countdowns:** 423 minutes reads "7 hr
  3 min", a departure on another day shows its date, and due or stale
  departures never count below zero. Thanks, @rodion981 (#149).

- **Departures card, `show_arrival_options`:** all arrival stops and times of
  a trip on the hero and the rows, read from `arrival_options` or mapped
  fields; the same trip listed by several sensors shows once. Thanks,
  @rodion981 (#150).

- **Area and floor filters:** `exclude_area` for the battery, power list,
  leak, occupancy, openings and presence cards, and `include_floor` /
  `exclude_floor` for those and the climate overview, lights overview,
  multi-graph and to-do cards, all in the editors. Leaving out the garden
  floor now takes one entry. Thanks, @nicknol (#135, #147).

- **Climate overview, lights overview, occupancy, `group_by_floor`:** a heading
  per floor in Home Assistant's order, the rooms under it in the card's order.
  Thanks, @nicknol (#143).

- **Waste card, `calendar_events` and `calendar_only_listed`:** calendar events
  renamed, given an icon and colour, or hidden, matched by their exact title;
  two events given the same name become one bin. The editor has a Calendar
  section now. Thanks, @nicknol (#136, #142).

- **Cover card, `show_since`:** "Closed · since 12:00" in the header. Thanks,
  @inspectorgit (#139).

- **Cover card, `icon_states`:** the header icon and its colour follow a
  state, first match wins: the cover's own, an attribute such as
  `current_position`, or another entity's (`icon_entity`), a problem sensor
  for one. The controls keep the accent. Thanks, @nicknol (#156).

- **Cover card, `chips`:** readings and buttons at the foot of the card, as on
  the appliance card: whether the shading automation is on, with a tap to
  switch it, or a blocked motor in red. Both in the editor. Thanks, @nicknol
  (#155).

- **Openings card, covers:** a cover counts as open above `cover_open_above`
  percent, or by its state without a position; `include_covers` lets
  discovery take them. Thanks, @joselsegura (#137).

- **Detail sheet, `detail_options`:** a card's options for the sheet it opens;
  the editor offers the light card there with a flat bar instead of the wave.
  Thanks, @nicknol (#151).

- **Appliance card, `progress.done_at_full`:** `false` lets the state decide
  when an estimate such as WashData's reaches 0 before the machine stops.
  Thanks, @nicknol (#146).

- **Ukrainian:** every gap against 2.17 filled and older wording revised.
  Thanks, @rodion981 (#148).

### Fixed

- **Departures card:** with one entity per departure (IDFM, Entur, GTFS),
  every row named its sensor, as if each were a stop of its own. Such
  entities now count as one stop; a stop given a `name` is still named.

- **Departures card:** stops written as a list with `walking_time` were
  deleted by any change in the visual editor. Thanks, @mistic100 (#144).

- **Card picker:** 38 cards described themselves in German; English is now
  the fallback, German a translation. The detail card has a preview, and the
  heating card's preview shows three rooms, not the whole house. Thanks,
  @mistic100 and @tutruie63 (#140, #154).

- **Climate overview, `sort: area`:** kept the order the sensors were found in.
  Both overviews now follow Home Assistant's floors and area order. Thanks,
  @nicknol (#141).

- **Lights overview:** icons on a lit tile vanished in light themes. Thanks,
  @nicknol (#152).

- **Info chips:** a number ignored the precision set in the entity's
  settings and showed up to two decimals. Thanks, @nicknol (#153).

## [2.17.0] – 2026-12-10

### Added

- **Departures card, `hero_time_format`:** the next departure on top could
  only say "in 14 min", never when that is: `time_format` only reached the
  rows. Now it can show the clock time too — `clock` ("19:05") or `both`
  ("in 14 min · 19:05", the time quieter than the minutes) — formatted like
  the rows and from the same real-time estimate. Default `countdown`, as
  before. Thanks, @mrjrozycki (#120).
- **Cost card:** `daily_fee_entity` reads the fixed charge per day from a
  sensor, such as a smart meter's standing charge, with `daily_fee` as the
  fallback; `currency_position: before` puts the currency symbol in front of
  the amount ("£12.34"). Both in the editor. Thanks, @Nuuki9 (#124).
- **Cost card, `export_compensation`:** with the energy dashboard as the
  price source, the card counted only what the grid import cost. Turned on,
  what the export earned comes off it, so the amount is the net, as the
  energy dashboard shows it; a line under the amount gives both ("Import
  12.56 € · Export −7.68 €"), and a day that earned more than it cost has a
  green bar. Off by default, in the editor. Thanks, @joselsegura (#133).
- **Energy usage card, `split_grid`:** several grid imports, such as an
  apartment and a heat pump on a two-rate meter of its own, were added up
  into one "Grid" row. `split_grid: true` gives every import its own row,
  named after its meter, with its kWh and its cost. The bars keep the grid as
  one. Off by default, in the editor. Thanks, @shogun160 (#132).
- **Room card, `active_entity` per category:** a floor heating's tile was
  active all season, because its thermostat stays in heat mode. A category
  can now take its active state from an entity of its own, such as the
  heating relay. `active_style` sets the look while active — `tint` (as
  before), `badge` (a neutral tile with a small icon in the corner), `dot` or
  `none` — and `active_icon` and `active_color` replace the icon and colour.
  All in the editor's category list. Thanks, @CharlieLuemmel (#131).
- **Labels to leave out, in more cards:** the battery, openings, power list
  and presence cards take `exclude_label` beside their `include_label`, and
  the updates, leak, occupancy and top consumers cards take both (top
  consumers on the Energy dashboard's devices). Labels count on the entity
  and on its device, as in the overview cards, and an excluded label always
  wins; a list named by hand is taken as it is. All in the editors. Thanks,
  @nicknol and @commanderf (#118).
- **Climate overview card:** `collapsible`, with `default_collapsed`,
  `collapse_memory` and `collapse_state_entity`, as on the lights overview.
  Folded, the header with its average and the outlier chip stays. Thanks,
  @commanderf (#126).
- **Media card:** `hide_when_idle` hides the card while there is nothing to
  resume: it shows while the player plays or is paused, and while it is idle
  with a queue left where the integration reports one. Hidden, it takes no
  space, so the conditional card around it can go. Thanks, @ilCapitano25
  (#125).
- **Media card:** `players` — more players in the same card. Holding the card
  (or tapping the "+N" beside the player's name) opens a Material 3 Expressive
  menu of them, a sheet on a phone that a swipe down closes; picking one shows
  it in the card. Until one is picked the card follows whichever plays. Where
  the players support grouping (Sonos, Music Assistant, Squeezebox and others,
  not Google Cast), each row has a toggle to group it with the player shown,
  and a slider sets the whole group's volume, keeping the rooms' balance;
  `player_grouping: false` leaves that out. Both in the editor. Thanks,
  @ilCapitano25 (#125).
- **Calendar card:** `all_day_style: compact` — all-day events in the agenda
  as a slim row of bar, marker and title, without the "all day" column, about
  half as tall. Thanks, @ilCapitano25 (#115).
- **Aquarium card:** `leak_entities` — leak sensors around the tank. While one
  is wet, a red "Water leak" row naming it heads the care list. Thanks,
  @duylong (#117).
- **Room card:** `include_labels` and `exclude_labels`, the label filters of
  the overview cards, so helper switches can be kept off every room card with
  one label instead of a long `excluded_entities` list. Thanks, @commanderf
  (#118).
- **Openings card:** `show_chips_when_closed` keeps the sensors' chips when
  everything is closed, so each stays a tap away from its history. Thanks,
  @duylong (#119).

### Changed

- **Network card:** the latency thresholds (`latency_thresholds`, good up to
  30 ms, fair up to 80 ms) can be set in the editor, right under the latency
  sensor, which now follows the signal thresholds instead of splitting them
  from their sensor. The editor also kept dropping thresholds set in YAML.
  Thanks, @Nuuki9 (#102).

### Fixed

- **Weather card, 12/24-hour forecast hours:** the hours under the chart
  ignored the card's `time_format` and showed 12-hour for any English
  language, en-GB included, so they could disagree with the clock above
  them. They now resolve like the clock: `time_format` first, then the
  profile's time format and locale. Thanks, @mrjrozycki (#128, #129).
- **Departures card, 12/24-hour clock:** the clock times followed the
  language only, so a profile set to 12-hour in German or 24-hour in
  English still showed the language's default. They now follow the
  profile's time format, as the alarm and lock cards already do. Thanks,
  @mrjrozycki (#121).
- **Energy usage, tariff and top consumers cards:** `collection_key` takes
  effect without reloading the page. A changed key on the energy usage card
  kept following the old one, a Home Assistant date picker added after the
  card was never followed, and a date change that came in while the top
  consumers card was loading was dropped (#111, thanks @mistic100).
- **Calendar card:** the event and new-event dialogs open in the middle of the
  part of the card that is on screen, and stay there while the page scrolls.
  On a tall agenda they used to open in the middle of the card, off screen
  (#115).
- **Media card:** a custom `icon` now shows everywhere the player is named —
  also when it is off or idle and on the `full` layout's device chip — and an
  emptied icon field falls back to the speaker instead of a blank. The icon
  field sits under the name in the editor, whatever the layout. Thanks,
  @vcdx71 (#114).
- **Room card:** a template in a nested card's `visible` or `hidden` was never
  rendered, so the card stayed hidden. It is now resolved by the room card,
  while the nested card's own templates are still left to it. Thanks, @eikw
  (#116).
- **Vacuum card:** `show_battery: not_full` now hides the battery at 100 % on
  the dock too. A docked robot counts as charging, and that kept the pill on
  screen. Thanks, @SanderRutten (#105).

## [2.16.0] – 2026-12-07

### Upgrading

- **The aquarium card has a new layout.** An existing card shows in it
  without any change to its config, and nothing is lost: the device slots
  become the equipment group, feeding and cleaning become the care list, the
  chips' facts move into the temperature pill and the list. The heater and the
  pump no longer switch on a tap — set `mode: toggle` on them to keep that —
  and `camera_style: thumbnail` / `live` become a camera button. The old
  layout stays as `variant: classic`.

### Changed

- **Aquarium card, redesigned:** one accent colour, and every fact once. The
  water temperature large, in the accent or coral outside its band, with a
  pill ("2.4 K below target"), the target and "heater on", over a band with
  the target range. The lighting day as a tonal panel with "Light until
  18:00" and a 24-hour bar that knows pauses, CO₂ time and midnight. The
  equipment as a row of buttons — off a pill with round ends, on a squarer tile in
  the accent — each device `toggle`, `confirm` or
  `readonly`; unavailable ones dimmed with a badge. Care as a list group
  ("Care · 1 open") with a button on what is due and an undo after it; amber
  when due, red more than two days late (a feeding missed for three days). The
  camera as a round button opening the live view in a sheet, or a narrow
  banner. New options: `variant` (`full`, `compact` — one row — or
  `classic`), `subtitle`, `devices`, `max_devices_per_row`, `target`,
  `target_entity`, `tolerance`, `scale_min`/`scale_max`, `tasks`,
  `camera_mode`, `tap_action` and `collapsible` (folded, the compact row).
  The old options all still read; the editor has the new ones.

### Added

- **Room card, nested cards (#110):** each card in `cards` takes `visible`
  (`{ entity, value? }` or `{ template }`) and `hidden`, to show it only when
  it matters, and the editor's tile picker offers a status card too. Thanks
  to @eikw!

- **Room card, `icon_tap_action` (#113):** the room icon can have an action
  of its own — open the room's view from the icon while a tap on the rest of
  the header still folds the card.

- **Battery card, `show_charging` (#112):** while a device charges, its level
  becomes a chip with a breathing bolt and its icon the charging battery; the
  icon and the bar keep the level's colour. The card finds the device's
  own charging sensor — a `battery_charging` binary sensor such as the
  companion app's `is_charging`, or a `battery_state` sensor — or takes
  `charging_entity` per entry; `charging_color` sets the chip's colour (default
  the healthy green). Off by default.

- **Vacuum card, `layout`:** three smaller sizes from the same config — `row`
  (one line, battery, one large round button), `tile` (half width, with the
  battery pill), `medium` (header, small map, two buttons) and `compact`
  (half width, short: the header, then start, stop and home as a connected
  button group). The button is
  the one action that matters now: start at the dock, pause while cleaning,
  stop on the way home; a wide pill with round ends when idle, a squarer tile
  while busy.

- **Calendar card, filter chips and new events (#109):** with
  `show_calendar_filter`, a chip per calendar switches it off and on, and each
  device remembers the choice; with `show_add_event`, a + button opens a short
  form for a new event, on the calendars that take one.

- **Energy cards (#111):** the tariff card takes `collection_key` and then
  follows a date selection, its history showing the selected period by hour,
  day or month as the energy usage graph does. The top consumers card takes
  `collection_key` too and then follows a date selection — an M3 energy usage card with the same key,
  or Home Assistant's own energy date picker — instead of its fixed
  `period`; with `source: energy` it shows the display names set in the
  Energy dashboard. The power list card takes `source: energy`: the power
  sensors the Energy dashboard has for its devices, named as there.

- **Editors, drag and drop and duplicate:** the cards in the group and popup
  card editors are dragged into place by their handle, and a copy button
  duplicates one right below with the same options; the camera card's
  editor drags its cameras the same way. Through Home Assistant's own
  sortable list; the arrows stay (#105).

- **Multi graph card:** `summary: focus` puts the chip in focus large in the
  header, its name under the value; `show_subtitle: false` hides the "…
  warmest" line; `show_chip_values: false` leaves the chips with their names
  only (#105).

- **Camera card:** `show_header: false` leaves the header out, the picture
  alone; `show_still_time: false` hides the time chip on the still picture;
  `live_button_color` colours the Watch live button (#105).

- **Vacuum card at half width, and `show_battery`:** two vacuums side by side
  (grid columns 6) now fit — below about 340px the side buttons narrow and
  the battery pill drops its icon, below 250px Start shows only its icon.
  `show_battery: not_full` hides the battery pill at 100 %, `never` always
  (#105).

- **Power list card, `show_idle`:** every device listed at all times, the
  idle ones below the active ones, with no toggle to open first (#105).

- **Network card, `router.latency`:** a ping sensor as a tile beside
  download, upload and signal, rated good, fair or weak against
  `latency_thresholds` (30 / 80 ms by default, lower is better). Four tiles
  stand two by two (#102).

- **Calendar card, per calendar:** `label` sets a marker before each title —
  an emoji, an `mdi:` icon or a person's picture (#108); `include` and
  `exclude` filter a calendar's events by title, and `all_day_until` takes
  today's all-day events off the list from a time on (#109). All in the
  editor.

- **New card: M3 Departures Card (`custom:m3-departures-card`).** Live
  public-transport departures, from whichever transit integration provides
  them: Berlin Transport, DB Infoscreen, Wiener Linien, HVV, HAFAS and RMV
  are recognised by their attributes, integrations with one entity per
  departure (Entur, GTFS…) read from the entity's state, and `fields` maps
  any other one by key or dotted path. Each departure is a row with the line
  in its colour, destination, platform (marked when it changed), minutes left
  and clock time, the delay against the timetable, and a struck-through row
  when it is cancelled. With a walking time the hero shows the next departure
  you can still make and when to leave, and greys out the ones you cannot.
  Layouts `list`, `grouped` (per line: "then 9 · 19 min") and `row`; filters
  by line, vehicle type and destination; several stops merge into one list. Thanks to
  @chochb (#106)!

- **Ukrainian:** complete again for every 2.15.0 string, and the M3 Badge
  description in the badge picker is translated too (#103). Thanks to
  @rodion981!

- **Heating card, `off_style: plain`:** a switched-off tile on the bare glass,
  like a switched-off button card beside it, instead of grey.
- **Media card, `style: cassette`:** what is playing as a compact cassette —
  the cover as its label under a paper strip with the title, artist, album,
  year and side, and two reels that wind from one side to the other at a
  real tape's speeds while the track plays (the full reel slow, the empty one
  fast, swapping over the track). The label yellows with the record's age,
  the same way every time for the same album. The year comes from `year` or the
  player; nothing is looked up anywhere. Only the hubs and reels move per frame, and
  only while playing and on screen. Idea from @Anonyzer0's rolling-tape
  player (#97), itself based on brick-tapedeck.

- **Media card, `output_players`:** a speaker button opens a list of other
  players; picking one moves the playback there (Music Assistant's
  `transfer_queue`) or groups it with this player (`media_player.join`,
  picked again to leave). `output_mode` chooses, `auto` groups where the
  player can. `artwork_action: output` opens the list from the cover.
- **Media card, `volume_only`:** `volume_only_title: source` shows the source
  playing as the title, and `icon_toggle` makes the icon the power switch in
  place of the power button (#86).
- **Heading card, `style: card`:** the heading drawn as the other cards' own
  header — the 44px icon well, the title over a `subtitle` (templates
  welcome), the action at the right — with no padding of its own, so at the
  top of a group card it lines up with the cards below (#99).

- **Media card, player name and volume in `compact` / `mini`:** previously
  `show_device_chip` and `show_volume` were ignored while playing in the
  `compact` and `mini` layouts (even though both toggles remained visible in
  the editor), leaving multi-player views without a way to identify which
  player was playing or adjust its volume without switching to the full layout.
  Both remain off by default in `compact` and `mini` so existing cards keep
  their height; setting `show_device_chip: true` adds a compact player label
  above the title (suppressed when the title already falls back to the player's
  name), and `show_volume: true` renders a slimmer volume row (mute button +
  animated wave slider or step buttons/actions) below the progress bar.

### Fixed

- **Multi graph, detail and calendar cards:** the selected option in the
  24 h / 7 days and the agenda / month switches had squarer corners than the
  round track around it; it now follows the track's curve.

- **Vacuum card at half width:** the name and the status lost their words to
  the battery ("Dob…", "Wird …"), the cleaning mode's value ran out of the
  card, and the map stood in a narrow, towering frame. Under 250px the header
  drops its icon, the cleaning mode shows only its value, on up to two lines,
  and the map is never taller than the card is wide.

- **Tariff card:** on a day under 1 kWh, a bar in the history and the split
  bar stayed partly empty, the bar floating above its base.

- **Waste card:** Afvalbeheer states such as "Vrijdag, 05-12-2026" were
  handed to the browser's date parser, which read them in US order, put the
  collection months in the past and showed it as today. A word before the
  date is now dropped, and an integration's own day count (`Days_until`,
  `days_until`, `days`) is preferred over the state (#105).

- **Badge:** with `show_name` and `show_state` both off, the empty text
  block no longer leaves a gap beside the icon; the badge is a round 44px
  button (#104).

- **Media card, editor and volume observer for layout switches:** the editor
  now defaults `show_device_chip` and `show_volume` to off in `compact`/`mini`
  without locking in unset defaults across `full` ↔ `compact` switches, and
  hides options that only apply to the `full` layout. The volume slider's
  `ResizeObserver` now tracks its observed element when switching between
  layouts, matching the progress observer.

## [2.15.0] – 2026-12-05

### Added

- **Printer card, `finished_picture`:** once a job has finished, a shot
  taken just before the end takes the camera's place, badged "Result" — by
  then the bed has gone down and the camera sees an empty chamber. An image
  or camera entity, or a URL; the docs carry the automation that takes it.
- **Printer card, unfolding:** the blocks that come in fade down into place
  while the card grows, instead of standing there finished.
- **Vacuum card, progress bar:** `show_progress` puts the printer card's
  wave under the header while the vacuum is out, flat while it is paused.
  It reads the vacuum's own percentage where there is one, and otherwise
  the area cleaned so far against `progress_area`, the area of a whole run
  — Roborock reports no percentage. Off by default; both are in the editor.
- **New card: M3 Timer Card (`custom:m3-timer-card`)** (#96). The timers
  of a `timer_list` entity, new in Home Assistant 2026.12 — a voice
  satellite's "ten minutes for the pasta" — each as a row with the time left
  counting down, the progress card's wavy line, and pause / resume, +1 min
  and cancel. A finished timer moves to the top and stays five minutes with a
  button to clear it. The entity only counts the running timers, so the card
  asks for the list itself (`timer_list.get_timers`). On an older Home
  Assistant it says that it needs 2026.12 instead of breaking.
- **Printer card, settable target temperatures:** `nozzle_target_entity`,
  `bed_target_entity` and `chamber_target_entity` accept a `number.*` entity,
  not only `sensor.*`. Where the integration lets the target be set rather
  than only read back, the tile becomes tappable and opens that entity's own
  detail view to change it. Discovery finds a number entity on its own, with
  Klipper's own `extruder_target` naming included.
- **New card: M3 Heating Card (`custom:m3-heating-card`).** Every
  thermostat as a tile that fills from the bottom to its target, between
  the thermostat's minimum and maximum, with a dashed line at the room's
  temperature now and *Heating* / *Reached* / *Off* beside it. Hold a tile
  for a moment, then drag up or down to change the target (a plain swipe
  still scrolls); the arrows step it, a tap opens the details, the icon
  switches it on and off. Action chips (e.g. everything to eco) go under
  the tiles. With `entity` instead of `entities` it is one thermostat's
  tile alone, with nothing round it, to sit in a room card or a grid.
  `color_by_temperature` colours each tile by its setpoint (blue when cool,
  red-orange when hot, blending as it changes); `show_humidity` adds the
  room's humidity beside the temperature now. `collapsible` folds the card to
  its header and summary, as the appliance, vacuum and printer cards do. A
  switched-off thermostat's tile is grey. The tiles are square and as many
  share a row as fit (two on a phone); `tile_size` sets their least width,
  `tile_height` a fixed height instead, and `columns` a fixed count.

- **Lights overview, `hide_device_name`:** in the entities view a light's
  name can leave out its device's name in front ("KitchenSwitch Kitchen
  Light" becomes "Kitchen Light"), as Home Assistant's own cards show it;
  a switch shown as a light was the common case (#87).
- **Camera card, `live_audio`:** live is still muted by default. `button`
  adds a speaker button beside the full-screen one, starting muted; `on`
  starts with sound when live is started by a tap. A ring or motion always
  starts muted, since browsers refuse to autoplay sound no one tapped for
  (#92).
- **Climate overview, `show_humidity_trend`:** an arrow beside the humidity
  when it changed by more than 5 points in the last hour, as `show_trend`
  does for the temperature (#95).
- **Light card, `update_on_release`:** the sliders change the light once,
  when let go, instead of while dragging (#88).
- **Lights overview, `brightness_slider`:** in the entities view, and so in
  the room popups, a dimmable light's tile is its own brightness slider, as
  in Google Home: it fills from the left to the brightness, and the tile is
  the track — a tap sets the brightness under the finger and a sideways
  drag follows it. A tap on the icon or name toggles, a hold still opens the
  details and a vertical swipe still scrolls. `update_on_release` works here too, and
  `slider_direction: vertical` fills the tile from the bottom instead: hold
  it for a moment, as on the heating card, then drag up or down (the
  tile then takes the heating card's square tile and layout, `tile_size`
  and `tile_height` included, and
  only its icon toggles); let go without dragging and the details open
  (#88).
- **Lights overview, `collapsible`:** a fold arrow in the header, as on the
  appliance, vacuum, printer and heating cards; folded, the card is its
  header with the summary. A slider tile drops the bulb beside its
  percentage, which repeated the icon above it. `columns` sets the tiles per
  row, so a single light need not be a full-width bar.
- **Popup card, `return_to_origin`:** popups can live on a view of their
  own. A button on another view navigates there with the hash, and closing
  the popup goes back to the view the button was on, as Bubble Card's
  pop-ups do (#89).
- **Media card, `volume_only`:** the player as a volume control and nothing
  else — name, volume, power and the wave slider — for an AV receiver whose
  source is a PC or a console. The wave flows while it is on and makes
  sound, not only while a track plays (#86).
- **M3 Badge (`custom:m3-badge`):** a badge, not a card, for the badge row
  at the top of a view: an entity as a frosted Material 3 Expressive pill,
  the icon in a tonal well, the name over the value. On, the well squares up
  and fills. Layout, parts, colour and per-state rules are configurable
  (#86).
- **Appliance card, icons:** option rows and the progress bar take an
  `icon`; a tile chip without an icon shows the entity's own, as Home
  Assistant resolves it (#94).

- **Camera card, zoom in full screen:** two fingers pinch into the picture
  or the live video, one finger moves around a zoomed picture, a double tap
  goes in at that spot (2.5×) and out again, and the mouse wheel zooms on a
  desktop — up to 5×, never past the picture's edges. Leaving full screen or
  switching cameras starts at the whole picture again.

### Fixed

- **Printer card, unfolding:** the camera picture no longer shrinks to
  nothing and grows back down from the top while the card opens; it stays
  as it is and only the blocks below it come in.
- **Camera card, full screen in portrait:** above and below the picture the
  screen is black, instead of a blown-up copy of the last picture filling
  it.
- **Camera card, saved positions:** each position is as wide as its name,
  so "Terrace" or "Rain barrels" no longer shrink to "Ter…". When the
  longest name does not fit beside the arrows, the positions go below them.
- **Camera card, still:** the label on the picture is a small time instead
  of "Still · 14:12", so it hides less of the picture (the full wording
  stays as its tooltip and for screen readers).
- **Camera card, times:** "Motion detected" older than an hour reads
  "3 h ago" or "2 d ago" instead of "1427 min ago", and the timeline says
  "Today" only while every event in it is from today — with yesterday's
  in the row it names the hours it covers.
- **Nav card, bar at the top:** a `header` (or any bar at the top edge) now
  docks below Home Assistant's own header instead of over it. Over it, the
  bar hid the menu button and the three-dot menu, which on a phone left no
  way to the sidebar or the editor. With the header hidden (kiosk-mode) the
  bar still goes to the top of the screen.
- **Waste card, one day early west of Greenwich:** an all-day collection
  from the calendar ("2026-12-03") was read as midnight UTC, which in the
  Americas is the evening before, so the card announced Thursday's bins
  for Wednesday. It now reads the date as the local day (#90).
- **Camera card, a stream that is not 16:9:** the live video is letterboxed
  on black; before, the still showed through at the sides (#91).
- **Detail card, state bar:** a finger dragged along the bar now moves the
  tooltip with it, stretch by stretch, as on the curve and in Home
  Assistant's history (#93).
- **Appliance card (#94):**
  - A progress `label` did nothing; set (or with an `icon`), it now draws a
    row above the bar with the percentage at its end.
  - Small icons beside labels and dividers sat a pixel or two low.
  - A dropdown row opens the suite's own menu instead of the browser's.
  - Two tiles on a row with room for three now share the width; the whole
    text shows on hover or a long press.
  - The editor says that a row with more than six options is always a
    dropdown, and the button picker offers lights, fans, sirens, locks and
    covers.

## [2.14.0] – 2026-12-01

### Added

- **Camera card, several doors:** `door_action` takes a list, so a camera
  that watches a gate and a wicket gate gets a button for each, with its own
  name, icon, question and feedback entity. The editor offers a second door
  (#85).
- **Cover card mini (`m3-cover-card-mini`, card 63):** the cover card with
  its preview on the left and open, stop and close in a row beside it, the
  position slider under them. Same options and editor as the cover card.
  Thanks to @luisfmelo (#82)!
- **Light card, `hide_handle_when_off`:** the brightness slider drops its
  handle while the light is off or unavailable (#86).
- **Weather card, `condition_colors`:** the current and forecast icons take
  the colour of their weather (#86).
- **Detail card and details dialog, state intervals:** hovering a stretch of
  the state bar, or tapping it on a phone, shows its state, start, end and
  length; the list of changes under the bar says how long each lasted (#83).

### Fixed

- **Humidifier card:** a dehumidifier or humidifier without modes could not
  be turned on or off from the card. Its modes row is now the two pills Off
  and On (#84).
- **Humidifier card:** a layout without the slider measured no width and
  kept its mode pills as bare icons; it now measures the card.
- **Weather card:** night icons follow `sun.sun` instead of a fixed 6 to 20,
  so a December evening shows the moon, not the sun.
- **Camera card:** the full-screen button leaves full screen again, so a
  touch-only tablet without an Esc key can get out (#85).

## [2.13.0] – 2026-12-01

### Added

- **Lock card (`m3-lock-card`):** door locks on their own, without a camera
  or a doorbell — one lock, or several as rows. Each says its state in the
  theme's colours (green locked, warning unlocked or open, error jammed) and
  gets lock, unlock and, where the lock supports it, open; a lock with a code
  asks for it on the alarm card's keypad, and opening wants a second tap
  unless `confirm_open: false`: the button grows into the question while
  the other buttons keep only their icons (in a row the name fades away to
  make room). A narrow single lock puts its buttons' icons above the words. Battery chips, a summary over several locks,
  an editor, and `shape_by_state`. With several locks each gets a plate
  of its own, the battery a quiet note after the state. 62 cards.

- **Weather card, `show_clock`:** a large clock with the date above the
  current conditions, for a wall tablet's screensaver. It grows with the card,
  follows the profile's 12/24-hour setting unless `time_format` names one, and
  ticks only while on screen.
- **Camera card, `sensors`:** up to two readings per camera beside its name,
  such as a nursery's temperature and humidity. A tap opens the sensor.
- **Doorbell card (`m3-doorbell-card`).** Doorbells and intercoms without
  video got their own card: the ring that takes the card over, the door
  slider and the timeline from the camera card, under a name the picker
  finds, with an editor that asks only for what a doorbell has. The door is
  one entity (`door`): a button is pressed, a lock unlocked, a switch or
  script turned on.
- **Camera card, `collapsible` and `power_entity`:** the card folds to its
  header, with an On/Off pill for the cameras' power that opens and closes it,
  and folds by itself when the power goes off. A ring always opens it. With
  `scroll_on_expand` an unfolding card scrolls itself into view the way the
  room card does; the two now share that code.
- **Camera card, `ptz`, `presets` and `power`:** a cross of arrows for pan
  and tilt, which keep turning while held, and a button per saved position
  beside it, while the camera is reachable. A camera at the end of its travel
  gets a few words on the picture rather than an error toast; with the camera's plug as `power`, a camera switched off
  says "Camera is off" at once instead of "unavailable", and for three
  minutes after the plug comes on, "Camera is starting …" with the ring.
- **Material 3 Expressive loading indicator** (`shared/loading-indicator.ts`):
  one shape that morphs through soft burst, cookie, pentagon, pill, sunny,
  cookie and oval while it turns, in place of the circular spinner. The
  camera card uses it, contained, over the picture; "starting" and
  "switching off" put the word under it in one block, so the two no longer
  overlap on a short picture.
- **Camera card, loading and the last picture:** switching cameras or starting
  live shows the camera's last picture with a turning ring until the new one
  is in — that picture lies under the still and the video at all times, so
  there is never a grey stage between two pictures — and a camera that is off keeps its last picture, dimmed, under
  "Camera unavailable". A snapshot that fails while the camera's entity is
  there never makes the card call it unavailable: the last picture stays,
  retried after 1.5 s, 4 s, 10 s, 30 s and then once a minute, with a "No
  current picture" pill once the quick retries are spent. A camera that has
  not delivered one picture since it was chosen and does not answer (an MJPEG
  camera that is switched off stays "idle" and each request waits ten
  seconds) is shown as unavailable at once, while the card keeps asking —
  unless its plug (`power`) is known to be on: then it is busy, not gone. The
  still refresh no longer replaces a still that is still loading — with Home
  Assistant's ten-second wait equal to the refresh, such a camera never got
  to fail and the ring turned for ever — and a still that has not arrived
  after 12 s counts as failed. A button with an `entity` shows a running
  ring after a tap until that entity changes, and with `busy` for as long as
  the automations or scripts named there run — cameras calibrating and
  turning to their positions after the power comes on. With `busy_off` the
  picture dims and says "Camera is switching off …" until that camera's
  plug is really off, and a card that folds itself on power-off waits for
  them to finish. While the cameras switch on or off, Live, the arrows, the
  positions and the buttons are greyed out, so nothing cuts in. A camera that
  drops off while switching off says only that, not "unavailable" as well.
- **Camera card, `actions[].entity`:** a button of your own turns green while
  that entity is on, so a power button shows whether the cameras are on.
- **Energy usage and cost cards, `daily_fee`:** a fixed charge per day, such as
  a subscription, for every day of the period begun so far. The usage card
  shows it as its own table row, the cost card adds it to the total in any
  period and to its notification (#56).
- **`action: edit-dashboard`:** opens the current view in edit mode, with
  kiosk-mode off for that load, so a dashboard without a header can still be
  edited — from the navbar's menu or any M3 card's `tap_action`. On Done the
  page reloads without the switch, so kiosk-mode hides the header again.
- **European Portuguese (#79).** The cards speak European Portuguese, with
  the card descriptions in the "Add card" picker; Home Assistant's `pt` picks
  it, Brazilian `pt-BR` stays on English. Thanks to @luisfmelo!
- **Polish (#76).** The cards speak Polish as a fifth built-in language,
  including the card descriptions in the "Add card" picker. Thanks to
  @Jurny123!

### Changed

- **Keypad (alarm and lock cards):** M3 Expressive. The keys fill the card's
  width (up to 420 px) as pills that square off and give a little when
  pressed; the code sits in a field of its own with dots that pop in; the
  last row is delete, 0 and a filled confirm; cancel is a close button by
  the title.
  It unfolds when it opens, its keys popping in row by row, and the remote
  card's number pad (`show_numpad`) follows the same look, enter filled.

- **The new options are in the editors:** `shape_by_state`, `active_fill`,
  `collapsible`, `default_collapsed`, `scroll_on_expand` and `fold_when_idle`
  appear in the appearance panel of every card that reads them.
- **Climate, humidifier, remote and media cards can fold** (`collapsible`,
  off by default): to their header with a chevron, the media card to its
  mini row while playing. They share the folding cards' options —
  `default_collapsed`, `collapse_state_entity`, `collapse_memory`,
  `scroll_on_expand` and `fold_when_idle` — through one controller
  (`shared/card-fold.ts`).
- **Navbar, `submenu_style: grid` (#81):** a submenu can lay its entries out
  as the sheet's tiles — icon above, label under — with `submenu_columns`
  per row; the list stays the default.
- **Folding cards scroll into view, and can fold when done:** the appliance,
  printer, vacuum, vehicle and vacuum maintenance cards take
  `scroll_on_expand` (and `scroll_duration`), the room card's scroll-into-view
  on opening, now shared (`easeAndReveal`). The appliance, printer and vacuum
  cards take `fold_when_idle`: they fold once when a run or print ends or the
  robot is back at its dock. Both off by default.

- **`shape_by_state` and `active_fill` beyond the button card:** the climate,
  compact climate, appliance, vacuum, media, printer, humidifier and
  progress cards can tighten their corners while on or busy, and take a
  wash of their colour; the check-in, alarm, camera and remote cards can
  tighten theirs while checked in, armed, powered or on
  (`shared/state-shape.ts`); off, they keep their own radius. The compact
  climate card's on/off button also follows the buttons' icon well (a circle
  off, a squircle on), and `power_fill: solid` fills it with the colour.
- **Room card, nested `cards`:** a card with `grid_options.columns: full` (or
  12) spans the whole row, and `rows: 2` (up to 4) makes it that many rows
  tall with the other cards beside it — a thermostat next to two buttons.

- **Room card, `folded_sensors`:** a list of two or more kinds now keeps only
  those under the header while the card is folded, not the whole chip row;
  `[temperature, humidity]` no longer brings the power and windows along.
  The other chips sit in the folding part and slide in with the tiles, so
  the row never jumps when the card opens; `true` still keeps them all in
  the row.

### Fixed

- **Waste card:** the timeline's label said "Next two weeks" whatever
  `timeline_days` was set to; it now says "Next week", "Next two weeks" or
  "Next N days". Sensors whose state is a date in another order than
  `2026-12-04` — `04.12.2026`, `04/12/2026`, `2026/12/04`, `2026-12-4` or a
  written date — are read as that date, and a bare year is never a day
  count.

- **Climate card, expressive, inside a group card (#80):** the group takes
  its children's padding away, but the heat/cool glow is a frame the card
  draws itself, so the icon, the name and the buttons sat on it. While the
  glow can show, the card keeps its own padding.

- **Humidifier and cover sliders:** dragging them could change the view with
  the navbar's `swipe_navigation` or hass-swipe-navigation; they now shield
  the gesture as the other sliders do.

- **Cost card:** `base_fee` on a past month was prorated by the length of the
  current month, and the comparison with the period before left it out of
  that period, so a base fee read as more use.

## [2.12.0] – 2026-11-27

### Added

- **Camera card (card 60).** Cameras and video doorbells from any integration
  — Ring, Frigate, Reolink, UniFi Protect, any `camera` entity. A still with
  its time at rest, live through Home Assistant's own player only on demand
  (stopping after a spell without a touch, off screen or in a background tab),
  chips to switch cameras and a timeline of the day's events from the history
  of their event entities, with pictures from a URL template where there is a
  source. A ring turns the card into the blue info container, switches to that
  camera, goes live and offers Talk (with a `talk_action`), Open door (with a
  `door_action`, confirmed, its button going from a closed lock through
  "Opening …" to "Door opened" with a change of shape, or with `style: slide`
  a lock to slide across instead of the question) and Ignore;
  Starting and stopping live crossfades between still and stream, never
  through an empty picture. `ring_overlay: fullscreen` also opens it over the dashboard, as a bottom
  sheet on a phone. An intercom without a camera (the Ring Intercom) works too:
  the doorbell alone, no picture, Open door as the wide button. Asked for on
  Reddit; the live demo has a doorbell and two cameras, with a "Someone rings"
  scenario.
- **Camera card: notification.** From the editor, a push when the doorbell
  rings, with the camera's picture on the companion app, and optionally when a
  person or a parcel is seen, with a pause between those. A restart or an
  integration coming back is not taken for a ring.
- **Room card: `folded_sensors`.** A folded card still shows the room at a
  glance: one reading (`[temperature]`, say) as a chip beside the name, or
  with `true` or several kinds the chip row stays under the header and only
  the tiles fold away. Asked for on Reddit.
- **Waste card: compact sizes (`layout`).** `row`, `tile` and `pill` show only
  the next collection — a line with a short date and a days chip, a square
  for a half-width slot, a chip for a header — quiet days away, tinted
  tomorrow, filled today, with overlapping icons when several bins go the
  same day; a tap then asks which bin to open. `hero_primary: date` (new)
  or `weekday` puts the date or the weekday in front, in the hero too.
  Asked for on Reddit.
- **Dutch (#70).** The cards speak Belgian Dutch as a fourth built-in
  language, card descriptions in the "Add card" picker included. Home
  Assistant's "Nederlands" (`nl`) gets it as well as `nl-BE`. Thanks to
  @Jani-Aelterman-HoGent.
- **Todo card: `entities` list picker.** Name several `todo.*` lists under
  `entities` and the header name becomes a drop-down built on the shared
  dropdown menu, so one card can show whichever list you choose. `entity` is
  the list shown first and is added to the menu when `entities` leaves it out.
  The pick is kept per user in Home Assistant's frontend data and follows them
  between devices. A list that no longer exists is skipped in favour of one that
  does, instead of leaving the card on an error with no way to switch. With one
  list, or none under `entities`, nothing changes. `entity` is now optional when
  `entities` is set. Thanks to @Richard9e98 (#66). The editor no longer marks
  `entity` as required once `entities` names the lists, and the picker speaks
  Ukrainian too.
- **Todo card: discover every list.** With neither `entity` nor `entities`, the
  card offers every `todo.*` list it can find in the same drop-down, sorted by
  name, and a list added later appears without reloading. The shared
  `include_area` / `exclude_area`, `include_labels` / `exclude_labels` and
  `exclude_entities` options narrow it, as in the battery card, resolved from the
  states and registries the frontend already holds, so it works for users
  without admin rights. Hidden lists are left out, as in the other discovering
  cards; naming one in `entities` shows it. A pick is kept per filter, so a new
  list does not make it vanish. A card with neither option used to be an
  error, so no existing card changes meaning. Thanks to @Richard9e98 (#67).
- **Climate card: swing.** `show_swing_modes` (up/down) and
  `show_swing_horizontal_modes` (left/right) set where an air conditioner's
  vanes point: each axis is a button with its arrow and the current value that
  opens a menu. In `tiles` the fan speed joins them in one row of such buttons,
  so the card gains one row rather than three; in `expressive` they sit beside
  the fan button. Off by
  default, and only for an entity that reports the values and the feature.
  Asked for on Reddit. The live demo has an air conditioner to try it on.
- **Energy flow card: consumers (`devices`).** Up to four big consumers — a
  wallbox, a heat pump — plus "Other" for the rest of the home. In the classic
  diamond they are listed underneath: their shares as one bar, then a row each
  with icon, name, an optional `secondary` line (an entity's state or a text),
  the value and its share. **`layout: flow`** draws them into the diagram:
  sources left, the home large in the middle, consumers right, joined by
  curves as thick as what flows. With `source: energy` each device is an
  energy meter shown as today's use; with `source: entities` a sensor read as
  it stands. Asked for on Reddit.
- **Presence card: `home_zone`.** Another zone can count as home, for a card on
  a second house's dashboard; Home Assistant's own home then shows as a zone.
- **Remote card: `art_mode` for a Samsung Frame.** A tap on the power button
  while the set is on sends `KEY_POWER`, which switches between art mode and
  the TV like the Frame's own remote; holding the button for 0.8 s switches it
  off. Without it the card could only switch the Frame off, never back from
  art mode to the TV (#78).
- **A translation template.** `docs/translations/template.js` holds every
  string the cards show, in English, as a ready file for your own
  translations: save a copy, set its language, translate as much as you like
  and load it as a resource. It is regenerated by `npm run docs` (#76).
- **Waste card: date sensors.** A sensor whose state is the collection date
  (`2026-12-01`, or a timestamp, as the Recycle! integration gives it) works
  next to the usual day count; the card counts the days to it.
- **Waste card: names and pictures.** A bin's name drops its device's name in
  front, which for a collection schedule is often the street address. French
  and Dutch bin names (résiduels, PMC, carton, verre, GFT, restafval, …) get
  their icon and colour. `show_entity_picture` puts the sensor's own picture in
  place of the icon, for integrations that bring pictures of their bins.

### Fixed

- **Gauge card (`style: needle`) in a half-width slot.** The value kept its
  full size and ran over the ends of the arc; it now scales with the dial.
  A full-width gauge looks as before.
- **Energy usage card: no "0 % self-sufficient" without solar.** The chip only
  shows when the energy dashboard has solar or a battery, and
  `show_self_sufficiency: false` hides it altogether.
- **Waste card: a state it cannot read is no longer a day count.** A date
  state such as `2026-11-26` came out as "in 2026 days", the year read as a
  number of days.
- **Climate card in a half-width slot.** Six HVAC modes ran off the card's
  right edge, as the mode buttons would not shrink below their icon; they
  now share the width with tighter gaps. With swing, the fan and vane
  buttons put their value under the icon instead of cutting it to "…"; in
  `expressive` the mode keeps its own line and the fan and vane buttons share
  the next, instead of one tall column of pills.
- **Swiping sideways no longer changes the view** on the camera card's
  picture, camera chips and event timeline, or on the media card's source
  row. A test now fails for any sideways-scrolling area without the guard.
- **Room, appliance and nav cards: nested cards after the app comes back.**
  Returning to a dashboard left in the background, Home Assistant rebuilds
  it; if the frontend chunk that builds cards could not be loaded just then,
  the room card said "No cards yet" until the page was reloaded. The build is
  now tried again over about fifteen seconds and whenever the card is back on
  the page, and that message only shows when there really are no cards.
- **Button card: a fan that is off shows an empty slider (#69).** It kept its
  last speed in `percentage`, so the slider stayed filled and read 100 %.
- **Energy flow card: node icons on iOS (#68).** On an iPhone the icons sat off
  their nodes, because iOS WebKit leaves HTML inside an SVG out of its scaling.
  They are now laid over the diagram instead and land in the same spot
  everywhere.
- **Cost card: "No price configured" with a price on the energy dashboard.**
  With `price_source: energy_dashboard` the card only read the grid's
  `stat_cost`, which Home Assistant leaves empty when the price is a fixed
  number or a price entity; the cost statistic it computes itself is listed
  under `energy/info` instead. The card now finds it there, the way the energy
  usage card already did. The top consumers card's cost mode with
  `price_source: energy_dashboard` reads its price the same way and had the
  same gap (#72). Thanks to @svenrienstra (#74).
- **Energy usage card: cost for a day or a week.** The cost in the source
  table covered the whole calendar month so far whenever the day or week view
  was selected, because the cost statistics were always read in monthly
  buckets, and the recorder starts a monthly bucket on the 1st. A day in late
  November showed €87 where €2.28 was right. They are now read in the same
  buckets as the energy next to them (#71). Thanks to @svenrienstra (#74).
- **Vacuum card: the Dreame map.** A Dreame robot on the Dreame Vacuum
  integration has no `image` entity for its map, but `camera` entities, and the
  card looked only for an image, so the map stayed away. It now takes the live
  map camera (`camera.…_map`, not `map_data`, saved or WiFi maps) and fetches
  its picture again every 5 seconds while the robot is out, once a minute while
  it is docked. `map_entity` still overrides it (#77).
- **Vacuum card: Valetudo showed "Error: No error".** Valetudo's error sensor
  reads `No error` when nothing is wrong, and the card only took `ok` and
  `none` for that, so a docked robot carried a red error chip for good. The
  error notification from the editor had the same list and would have
  announced "No error" each time an error cleared. Both now share one list of
  healthy states. A notification set up before this has the old list; open the
  card's editor and set it up again to update it (#73). Dreame robots report
  the same words. Thanks to @svenrienstra (#75).

### Changed

- **Climate card (expressive): the setpoint field is as wide as its value**,
  with the ± buttons joined to it and the three centred, rather than a bar
  across the whole card. In a half-width card it still shrinks to fit.
  With swing, the mode, fan and vane buttons are compact pills that share
  one line on a phone-wide card.
- **Room card: the banner picture is tappable** and does what the header does,
  folding the card or running its `tap_action` (#43).

## [2.11.0] – 2026-11-24

### Added

- **Nav card: `page_transition: slide`.** A tap moves the page sideways the
  way a swipe along the bar does, toward the tapped entry's side, so tapping
  and swiping between views look the same. A page that is not in the bar —
  from the action menu or the drawer — rises into place as with `up`; with
  reduced motion it just navigates. A change of page the card did not start
  itself — swiping on the dashboard with hass-swipe-navigation, say — slides
  the new page in from the side its entry sits on in the bar, with the pill
  handed over as on a tap.

- **Nav card: `marker_motion: spring` and `stretch`.** Two more ways for the
  pill to travel: `spring` overshoots the new entry and settles back, as the
  needle gauge does; `stretch` reaches out to the new entry first and then
  lets go of the old one, like a drop pulled across. Each view has a bar of
  its own; the new page's bar takes the move over from where the old one
  left the pill, so a tap shows the whole of it. A swipe along the bar keeps
  the plain glide: the finger has drawn the move already.

- **Nav card: `page_transition_ms` sets the slide's pace.** Under
  `page_transition: slide` it is how long the new page takes to come in
  (default 340 ms, the old page leaves in about half that), for taps, swipes
  along the bar and the dashboard's own swipes alike. The editor shows the
  slider for the slide too.

- **Ukrainian (#59).** The cards speak Ukrainian as a third built-in
  language, picked for `uk` and `uk-*`, including the card descriptions in
  the "Add card" picker. Thanks to @rodion981. Strings it does not have yet
  fall back to English; your own translations still win over it.

- **A live demo.** Every card on a made-up home with simulated values, in
  the browser, nothing to install: scenarios that set off the cards'
  notifications, a phone view, a panel to try the nav bar's variants, every
  card's YAML a click away. Published to GitHub Pages with each release.

### Fixed

- **Nav card: a tap navigates at once again.** 2.10.0 drew the tapped entry
  before handing the route over (#63). With a page transition the browser
  photographed that half-drawn bar — the entry lit, its pill still at the
  old one — so the icon flashed grey and the change came a frame late. Back
  to the behaviour of 2.9.

- **Swiping on the nav bar, sliders and graphs changed the view, and the
  wrong way.** hass-swipe-navigation 1.16.3 listens before any card sees a
  touch, so the cards' shield no longer reached it: a swipe along the nav bar
  navigated twice, once each way, and a sideways drag on a slider could
  change the view. Every drag zone now also carries the class the plugin
  leaves alone; older versions stay shielded as before.

- **Nav card: a popup no longer counts as a change of page.** A button that
  opens a popup by `#hash` left the path as it was, but the bar took the page
  before as where it came from and could slide the page in again.

- **Availability card: a device that comes back leaves the list.** When the
  card rebuilt its device index or a history lookup returned just as a device
  recovered, it compared "all online" with "all online" and kept the device
  listed as offline until the next change.

- **Weather card: the condition in a half-width slot (#46).** Beside the
  large icon the condition was cut ("Partly clo…"). Below 340px the icon and
  the temperature share the first line and the condition takes the line under
  them, across the card, wrapping to a second line if it must.

- **Leak card: "Water shut off" when the valve is closed.** The button only
  said so after its own tap; a valve closed by an automation or by hand
  still offered to shut the water off.

- **Energy usage card: bars below 1 kWh are filled (#60).** A bucket with
  less than 1 kWh drew a partly empty bar. Thanks to @rodion981.

- **No more "-0°".** A small negative that rounds to zero — -0.3 °C at no
  decimals — kept its minus sign, so the weather card showed "-0°" next to
  "0°". Every card's number formatting now drops it.

## [2.10.0] – 2026-11-23

### Added

- **Icons without a background (#64).** `m3-icon-background: none` in a
  theme removes the tinted surface behind the icons on every card, for the
  current Google Home look. Unset, nothing changes. An icon that sat in dark
  ink on a solid surface takes its colour instead, so it still reads.

- **Nav card: the action button's menu catches up with the bar (#38).**
  Menu entries take `users` and `hidden`, so an entry meant for one person
  stays theirs, and `badge` / `badge_style`, shown after the label. The
  button itself takes `users` and a `badge`; without one of its own it shows
  a dot while any entry behind it has a badge, so a count of pending updates
  is not hidden until the menu opens.

- **Weather card: `decimals` (#46).** Decimal places of the large current
  temperature, 0–2 — a station sensor that reports 5.7 no longer reads "6°".

- **Chip buttons card: `frameless` (#37).** No card around the row — no
  background, border or padding — so the chips sit in the grid like a header
  line, as on the presence card.

- **Room card: only these devices (#43).** `categories[].entities` keeps a
  category to the devices named there — on a room with fifteen switches,
  naming two beats excluding thirteen. In the editor under each category as
  "Only these devices"; empty means all of them, as before.

- **Detail card: a second sensor in the graph.** `secondary_entity` draws
  another numeric sensor into the same graph on its own scale, its figures
  at the right edge in its colour — temperature and humidity of one room in
  one card. Its reading stands beside the large one and in the tooltip;
  `secondary_color` sets its colour. Asked for on Reddit.
- **Detail card: the graph drawn like the multi graph card.** The curves
  are now bucket means about 4px wide, softened, as on the multi graph card,
  so a room reads the same in both; a month no longer shows every hourly
  swing at full height. `smoothing: none` brings back every reading,
  `strong` leaves the trend. `y_min_span` / `secondary_y_min_span` keep a
  scale from zooming into a swing of a degree. The tiles keep the readings.
  Behind the curve a faint band runs from each bucket's lowest to highest
  reading, taken from the statistics' own min and max, so a short spike the
  means flatten still shows: a heater running a minute in five reads as a
  250 W curve under a band up to 1.1 kW. The rings and the scale follow the
  band, so the maximum ring sits on the value the tile below names, and the
  tooltip adds the bucket's range.

- **Network card** (`m3-network-card`, card 59): the router — online since,
  connection type, download, upload, signal, data used — and the devices on
  the network, from device_trackers, the trackers of whole integrations or a
  list entity, merged by MAC. New devices and problems (weak signal,
  reconnects, IP conflicts, a template of your own) light up a hint line;
  search, filter chips, a detail sheet with the full MAC, "Known" and
  "Name it" with undo, kept per user. Private (random) MAC addresses are
  spotted and flagged, merged by name or hidden. On the first run everything
  already there is known.
  `clients_entity` takes several lists in order of trust, each with its own
  attribute and a default `connection` — an access point's list first
  (Wi-Fi, band, signal), the router's after as `wired`. Naming a device
  offers Home Assistant's icon search and suggestions for the usual devices.

- **Climate cards: hold − or + to keep going.** The step repeats while the
  button is held, slowly first, then faster. Steps now build on each other
  in the card and the value is sent once, a moment after the last one —
  before, a second tap within the thermostat's reply stepped from the old
  value again. Climate card and mini climate card.
- **Climate cards: type the target.** A tap on the target temperature now
  opens a field to type it, held to the thermostat's limits and step —
  climate card and mini climate card. `target_tap_action: more_info` keeps
  the details as before.

- **Availability card: notification.** The editor creates an automation that
  reports a device unreachable for `notify_minutes` (30 by default), one
  message per device, and with `notify_back` when it is back. It watches the
  devices the card knows, leaving out those muted for good.
- **Tariff card: notification.** Says when a tariff begins, with its price
  and end; with a schedule optionally a few minutes ahead, limited to the
  tariffs you pick.
- **Energy usage card: report.** Yesterday's, last week's or last month's
  use, cost and self-sufficiency as a notification, counted hour by hour as
  the card counts (Home Assistant 2025.8 or later).

### Fixed

- **Nav card: the bar answers a tap at once on a view's first visit (#63).**
  Home Assistant builds every card of a view the first time it opens, in
  the same task as the route change; on a phone that held the main thread
  for most of a second, and the bar sat through it with the old entry gone
  and the new one not drawn. A tap now draws the arrival first — entry lit,
  label shown, marker on its way — and hands the route over a frame later.
  Measured on a desktop: the first change on screen 8 ms after the tap
  instead of 225 ms. The view itself still takes as long as Home Assistant
  needs to build it.
- **Nav card: templates in the action menu, a badge that stays put (#38).**
  A Jinja name on a menu entry showed as an empty label, since nothing
  subscribed to it. With `icon_visibility: active_only` a badge jumped from
  the label onto the icon as the entry became active; it stays by the label.
- **Weather and appliance cards: centred when stretched (#46).** Beside a
  taller card in the same row the content sat at the top over an empty
  foot; it now sits in the middle. On a weather card narrower than 260px the
  chips go under the temperature as a row, so the condition is no longer cut
  to "R…".
- **Energy flow card: compact layout in a half-width slot (#54).** Four tiles
  in a phone's half-width slot put the numbers on top of each other. Below
  300px (three tiles: 200px) they now go to two columns; the arrows give way
  there, the grid and battery icons still say which way those run. The
  battery tile shows its state of charge as "64 %" in place of a label that
  was cut to "Batte…". And the card takes a `tap_action` now, in both
  layouts — navigate to a popup's hash, say; unset, a tap does nothing, as
  before.
- **Detail card: the period selector's end pills.** The selected pill at
  either end of the row now keeps its outer corners round, concentric with
  the track.
- **Room card: a header that fits a half-width slot (#43).** Below 260px the
  icon drops to 44px and the fold pill moves under the name, in place of the
  subtitle it repeats, so "Wohnzimmer" is no longer cut to its first letter.

## [2.9.0] – 2026-11-18

### Added

- **Availability card** (`m3-availability-card`, card 56): the devices Home
  Assistant cannot reach, one row per device rather than per entity.
  "Just went offline" and "Offline for a while", red after a day, filter
  chips per integration, a single line when everything answers. "Offline
  since" survives restarts (one history lookup per outage). The bell mutes a
  device for a set time, until it is back or for good, with undo; mutes are
  stored per user and follow you between devices. Helpers attached to a
  device (utility meters, templates) do not keep it online. Optional silence
  detection for named integrations. Reads only the registries the frontend
  already holds, so it works without admin rights.
- **Tariff card** (`m3-tariff-card`, card 57, refs #56). Use and cost over
  two or more tariffs (Heures Pleines / Heures Creuses or any number): total
  cost, the active tariff from an entity or a schedule with its price, its
  saving against the dearest and "until HH:MM", the split of the period,
  a tile per tariff and stacked history bars with a breakdown on tap. Cost
  from a cost entity or use × price (a price entity's daily mean).
- **Energy usage card** (`m3-energy-usage-card`, card 58, #56). The energy
  dashboard's use over a day, week, month or year in one card: a date
  selection with arrows and a segmented button, the total with the
  self-sufficiency, stacked bars (grid, battery, solar) with a breakdown on
  tap, and a table of the sources with their costs, optionally per device.
  Built on the dashboard's own configuration and statistics rather than its
  components, and counted the way the dashboard counts: the same figures.
  Cards with the same `collection_key` share their period, and native
  energy cards on the view follow along where Home Assistant exposes their
  period. A new period slides in from its side; an optional `y_axis` puts
  round values beside the bars.
- **Gauge card: `style: needle`** (refs #56). A dial for one value: a 270°
  arc in coloured ranges (`segments`), filled up to the value, a needle that
  springs to a new value, scale labels, the value in the opening and a pill
  naming the current range. Existing gauge configs are unchanged.
- **Energy flow card: `layout: compact`** (#54). The nodes side by side in
  one row, about as tall as a tile, for a half-width slot next to a weather
  or status card: arrows show which way each one runs relative to the home,
  the home tile carries the self-sufficiency, the battery icon its state of
  charge.
- **Energy flow card: one signed grid sensor** (#57). `grid_entity`
  (positive import, negative export, `grid_invert` to flip) in place of the
  import/export pair.
- **Energy card: `y_axis`**. Round values and dashed lines on the left of
  the bars, the unit at the top. Off by default.
- **Popup card: `width` and `height`** (#58). Pixels or any length
  (`700px`, `80vw`, `70vh`) for the centred sheet on a tablet or desktop,
  and `mobile_width` / `mobile_height` for a phone's bottom sheet, which
  otherwise stays the full width and takes `height`. Every size is held
  inside the screen. Without them nothing changes.

### Fixed

- **Energy flow card: the export is shown** (#57). The grid node showed the
  import alone, so a house feeding in read "0" beside a line running into
  the grid. It now shows whichever way the grid runs, with its own icon and
  "Export"; over a day the other direction is a small line under the name.
- **Nav card: a bar at the bottom no longer covers the end of the view.**
  The docked bar took no room in the view, so the last card could never
  scroll out from under it and every dashboard needed a spacer card at the
  end. The card now holds the bar's height open where it sits — the bar's
  own height plus a floating bar's gap and the phone's safe area — so placed
  last in the view it keeps the content clear. Spacer cards added for this
  can go.

## [2.8.1] – 2026-11-11

> **Upgrading:** a cost card saved from the editor before 2.8.1 may carry
> `statistic_type: state`, which the editor wrote by itself. If its `entity`
> is a meter that keeps counting, switch the statistic type to *Detect
> automatically* (or remove the line).

### Added

- **Climate card: the fan speed** (#53). `show_fan_modes: true` offers the
  entity's `fan_modes`: a row of pills under the mode row in `tiles`, a
  button with a menu beside the mode button in `expressive`. The modes Home
  Assistant names get an icon and a translated name, any other its own name.
  `fan_modes_when: fan_only` shows them only in the fan-only mode. Off by
  default, and only for an entity that reports fan modes.

- **Multi graph: a name of your own under the large value** (#52).
  `summary_name` replaces the sensor's name under the value shown large
  with `summary: entity`. The other sensors could already be renamed, each
  entry with its own `name`; the editor now says that discovered sensors
  are renamed by turning them into a fixed list.

### Fixed

- **Energy flow card: a battery that charges** (#54). With `source:
  entities` the battery sensor was read as discharge only and a negative
  reading dropped, so charging was never taken off the home, which showed
  the charge on top. The sensor is now signed as Home Assistant counts a
  battery (positive discharges, negative charges); `battery_invert` flips it,
  `battery_charge_entity` takes a separate charge sensor. A battery hidden
  with `show_battery: never` still counts. New: `battery_soc_entity` shows
  the state of charge with the battery's name, `home_entity` the home's own
  consumption sensor in place of the calculated figure.

- **Cost card: a meter that keeps counting costs what it used, not its
  reading** (#55). With `price_source: input_number` or `fixed` the card took
  each day's last reading, which is right only for a counter that resets
  daily: a grid meter at 1780 kWh cost 1780 kWh every day. The new default
  `statistic_type: auto` tells the two apart from the last week's readings
  (a daily counter drops back about every other day, a meter or a monthly
  meter at most once) and sums a running counter by the differences between
  its daily readings, a drop below 90 % counting as a reset. Not by the
  recorder's change statistic, which counts a sensor dropping out for a moment as a
  reset and adds the whole reading again. `state` and `change` still force
  either statistic. The month-end and budget notification follows the same
  choice.
  A card saved from the editor before carries `statistic_type: state`, which
  the editor used to write by itself (see *Upgrading*).

- **Cover card: a curtain's buttons move the way it does** (#51). With a
  curtain preview the open, stop and close buttons were still stacked with
  arrows up and down; they now sit side by side, pointing to the side for a
  one-sided curtain and apart and together for `curtain_split`. A group row
  of a curtain points to the side too. `button_layout` (`stacked`, `side`)
  sets the arrangement by hand, whatever the preview.

## [2.8.0] – 2026-11-10

**Upgrading:** the appliance and status cards now take the theme's primary
colour when they have no `accent_color` of their own (#44); to keep the old
blue, set `accent_color: "#85b7eb"`. Everything else new is opt-in.

### Added

- **The alarm card** (#47), card number 54: an `alarm_control_panel` —
  Alarmo, the `manual` platform, any integration — in the suite's frame and
  the theme's own colours, so it fits light and dark without UIX. The header
  says the state (disarmed, arming with the target mode, armed with a
  "Secured" pill, entry delay, triggered with the whole card in the error
  colour); connected mode buttons switch it, the active one a full pill. A
  keypad (or a text field) appears only when the panel wants a code, never
  submits by itself, and shakes on a rejected code. An entry delay counts
  down when the integration says how long (Alarmo's `delay`); open sensors
  show as chips (Alarmo's `open_sensors`, or a `sensors` list). A compact
  one-row variant opens by itself on an entry delay or an alarm.
- **The solar battery card**, card number 55: a balcony solar battery with
  its own inverter (EcoFlow STREAM, Anker SOLIX, Zendure, …), mapped entirely
  by config. The state of charge with "≈ kWh stored", a charge bar with the
  reserve and charge-limit markers, a forecast ("full at 14:20", "lasts until
  about 22:40"), a status pill (charging, supplying, ready, full), the flow
  solar → battery → house with running dots, a column per solar input, rows
  for expansion batteries and free chips. One signed battery sensor (with
  `invert`) or separate charge and discharge sensors; unreadable values show
  as "–", never as 0.
- **The appliance card works without an entity** (#41). Left out, the card
  is a plain tile — a name, an icon and a `tap_action` or `popup` — with no
  status line and nothing greyed out, so a link or popup tile sits in the
  same frame as the appliances beside it without a placeholder entity.
- **Long names on two lines** (#40). `name_wrap: true` on the appliance and
  button cards lets a name take a second line instead of being cut off with
  "…" in a half-width tile. The button card grows to fit; its icon stays the
  size of its neighbours'.
- **Tap, icon and hold actions on the light card** (#42). `tap_action`,
  `icon_tap_action` and `hold_action`, as on the button card — for example a
  compact tile that toggles on tap and opens more-info from the icon. Without
  them the card behaves as before.
- **Chips that show only when they matter** (#37). Each chip on the chip
  buttons card — and in the chip rows of the button and vacuum cards — takes
  `hidden` (a template) or `visible` (conditions in the vehicle card's
  vocabulary: a value, a threshold, a pattern, a template, or just "on"). A
  chip bar of twenty possible alerts shows only the two or three that apply.
  When none does, the card takes no room at all, its grid cell included; in
  edit mode the hidden chips show faded, so the card can still be opened.
- **Presence card: an action per person, and no frame** (#39).
  `person_actions` gives each person a `tap_action` and `hold_action` of
  their own — one card where each name opens its own page. `frameless: true`
  drops the card around the people, so compact pills sit straight in the
  dashboard grid instead of a border inside a border.
- **The weather card reads your own sensors** (#46). `sensors` puts a
  weather station's thermometer, feels-like or UV sensor in place of the
  weather entity's value — `temperature` for the large current temperature,
  the chip names for the chips — each with its own unit, falling back to the
  weather entity while the sensor is unavailable. Plus a `tap_action` on the
  current conditions.
- **A compact power summary for half-width tiles** (#45). `layout: compact`
  is one row tall: the main value — grid, or consumption with
  `main_value: consumption` — and the other values on one line beneath it,
  each behind an icon; a value that does not fit is left out whole. Plus a
  `tap_action`.
- **Grid lines, values and a "now" mark on the multi graph** (#36).
  `grid_lines` (horizontal, vertical, both, none), `y_ticks` for about how
  many horizontal lines, `show_y_labels` for their values, and
  `show_now_marker` for a dashed line where the readings end. Without them
  the graph looks as before.
- **Nav card: entries per user, pictures, and one bar for several views**
  (#38). `users` shows an entry only to the users named. `picture` draws a
  person's photo (or any image) round in place of the icon. `config_from`
  takes the whole bar from the nav card on another view, so a bar used on
  seven views is edited in one place; anything set on the pointing card as
  well wins. Also for users without admin rights.
- **The room card can show the area's picture** (#43). `area_picture: icon`
  puts the picture from Home Assistant's area settings in the icon well;
  `area_picture: banner` draws it as a band across the top of the card,
  fading into it. Without the option, or for an area without a picture,
  the card is unchanged.
- **An icon of its own for the current page** in the nav card (#38).
  `active_icon` on an entry replaces its icon while it is the current page —
  a filled icon beside the others' outlined ones.
- **Media card: volume and chips to taste** (#49). `show_volume: false`
  hides the volume row; `volume_down_action` / `volume_up_action` replace the
  slider with two step buttons running actions of their own — a soundbar
  driven by IR scripts, whose volume HA cannot set. A player that can only
  step its volume (no `volume_set`) now gets those buttons calling
  `volume_down` / `volume_up` instead of no volume row at all.
  `show_device_chip` and `show_source_chip` hide the two chips one by one.
- **Media card: compact playing layouts** (#49). `playing_layout: compact`
  shows what is playing as one row — cover, title, previous, play/pause,
  next — over the progress wave; `mini` is the row alone with a thin
  progress bar under the title. `compact_buttons` picks the buttons. The
  queue and library open in a sheet from below instead of growing the card,
  and close once a track is picked.
- **Calendar card: text size, a text colour per calendar, the calendar's
  name** (#48). `font_scale` (0.75–2) scales the event text — times,
  titles, day headings and the month's day list, the time column with them —
  for a panel read from across the room. `text_color` on a calendar colours
  its events' titles; `show_calendar_name` adds the calendar after the
  location.

- **Cover card: curtains from the side** (#51). `preview_style` sets how
  the preview draws the cover, whatever device class the entity reports:
  `shutter` from the top, `curtain` from one side, `curtain_split` two
  halves meeting in the middle, or `auto` by device class as before. A
  curtain style brings the curtain icon with it. In the editor under the
  window preview.

### Changed

- **The appliance and status cards follow the theme's colour by default**
  (#44). Without an `accent_color` they used a fixed blue, while the heading
  card beside them follows the theme's primary colour — on a Material You
  theme that put two different blues next to each other. Both now default to
  `primary`. A card with its own `accent_color` is unchanged; to keep the old
  blue, set `accent_color: "#85b7eb"`.
- **The power summary and solar battery cards answer a tap on the whole
  header**, not only on its icon: the power summary's main row (icon, label,
  number), the solar battery card's header (icon, title, subtitle, status
  pill). What the tap does is still `tap_action`.

### Fixed

- **Swiping a sheet down from its header or content** (#50). Popups, the
  detail sheet and the nav card's drawer are meant to close with a downward
  swipe anywhere while their content is at the top, but on a phone only the
  small grip answered: the browser claimed the swipe as a scroll on its first
  move, before the sheet could. The sheet now claims a downward swipe on that
  first move; an upward or sideways swipe, or one in a list that can still
  scroll up, stays the content's.
- **Media card: the cover of a Music Assistant player** (#49). The card read
  `entity_picture`, which for a player with a remotely reachable picture is
  that server's own URL — often plain http, which an https dashboard does not
  load and whose colour a canvas may not read. It now takes
  `entity_picture_local`, the same picture through Home Assistant, when the
  player has one, as Home Assistant's own dialog does; the remote card's
  now-playing bar likewise.
- **Energy flow card: the battery node** sat right under the home node and
  covered its "Home · kWh" label, with no line to the solar node. It now sits
  below the solar junction: solar charges it straight down, it feeds the home
  round the corner into the home node's side. Solar that charged the battery
  is no longer also drawn as going to the home, export is only drawn as solar
  as far as there was solar, and a self-sufficiency of 0 % leaves the bar
  empty instead of showing a stub.
- **Dates follow the profile's date format** (reported on Reddit). The multi
  graph's 30-day axis and the detail sheet's month axis and tooltip wrote
  day and month in the order of the language alone — English meant
  "11/9" even for a user whose Home Assistant profile asks for day-first
  dates. They now follow the profile's "Date format" (DMY, MDY, YMD or the
  browser's own); with the default "language" nothing changes.
- **The power summary card at half width** (#45): the self-sufficiency chip
  lay over the main number; it now moves under it. A metric that is not in
  watts (a battery's %) showed as "54 W"; it keeps its own unit.
- **A nav card whose entries are all hidden disappears** (#38) instead of
  showing "no entries yet". A card with no entries at all still says so.

## [2.7.2] – 2026-11-09

**Upgrading:** cards that find their own entities now leave out the ones
hidden in Home Assistant (#33). An entity that was hidden on purpose but
still wanted on a card has to be listed: in `include_entities` on the lights
overview, climate overview and multi graph cards, or in the card's own
entity list elsewhere.

### Added

- **Your own translations, for any language.** The cards only knew German
  and English, so in every other language they showed fixed English strings
  — "Today", "Last 7 days", "Average", "All closed" — and there was no way to
  change a word of them. A small resource file can now set
  `window.m3CardsTranslations` with strings per language (`nl`, `nl-BE`,
  `fr`, …); a partial map is fine, and whatever it leaves out falls back to
  the built-in language and then English. It also rewords the built-in
  German or English strings. Cards already on screen re-render when the file
  announces itself with a `m3-cards-translations-loaded` event, so the load
  order of the resources does not matter. See "Your own translations" in the
  README.

### Fixed

- **The energy card's running day or hour shows what was used, not the meter
  reading.** With `statistic_type: change` on a lifetime counter (a P1 meter,
  the Energy dashboard's cost sensors) `period: day` and `period: hour` took
  the entity's live state as today's or this hour's value — the whole meter
  reading, "11,556 kWh today", next to bars of 20–60 kWh. The running period
  now comes from the short-term statistics since midnight or the top of the
  hour, as month and solar mode already did and as the documentation
  describes. Periodically-resetting counters (`statistic_type: state`) still
  read their live state.
- **Hidden entities stay hidden** (#33). Discovery on the lights overview,
  climate overview, multi graph, battery, power list, openings, presence,
  occupancy, leak and updates cards showed entities the user had hidden —
  among them every member of a light group created with "hide members". It
  now skips them, as Home Assistant's own automatic dashboard does. The
  lights overview still switches a hidden light with its room, so "all off"
  leaves nothing on.
- **The to-do and calendar cards work for users who are not admins** (#32).
  Both read their items through `execute_script`, which Home Assistant only
  allows for admins: for everyone else the to-do card stayed empty (adding
  still worked) and the calendar card showed no events. They now call
  `todo.get_items` and `calendar.get_events` directly with
  `return_response`, as the weather card does for its forecast.

## [2.7.1] – 2026-11-08

### Added

- **The energy flow card shows power, and takes your own names** (#29).
  With `source: entities` the card now follows the sensors' unit: if every
  one reports power (W or kW), it shows the flow right now — "Now", the
  values in W (kW from 1000 W) and "Self-sufficiency now" — instead of watts
  under a kWh label. `pv_name`, `grid_name`, `home_name`, `battery_name`,
  `unit` and `subtitle` set the texts, also in the editor; a `unit` the card
  knows (W, kW, Wh, kWh, MWh) also converts the numbers.

### Fixed

- **The nav card no longer floats over the "add card" dialog.** Its preview
  in Home Assistant's card picker docked itself to the screen, as on a real
  view, and covered the dialog's buttons at the bottom right: the picker
  marks its previews neither as `preview` nor as `editMode`. The card now
  recognises the picker and shows an inline preview there. Reported on
  Reddit.
- **The energy flow card follows its own sensors live.** With
  `source: entities` it read them once and then every five minutes, so a
  power reading could stand five minutes behind; it now reads them on every
  change.

## [2.7.0] – 2026-11-08

### Added

- **A multi graph card** (`m3-multi-graph-card`, the 53rd). Several sensors
  of one kind as one graph on a shared scale — every room's temperature, its
  humidity, CO₂, power, any sensor device class. The sensor in focus is drawn
  thick with an area beneath it and a dot at now, the others thinner behind
  it. Chips are the legend — colour, name, current value — and pick the
  focus; the chosen one squares off and takes a tint. The header names the
  highest reading ("Office warmest", "Bathroom most humid") and shows the
  average, median, total or one sensor. Tap or drag across the graph for a
  line and a pill with the time and the focused value, while the chips show
  every reading at that moment; a vertical swipe still scrolls the page.
  Up to 48 hours it reads the history in one request for all sensors, beyond
  that the hourly statistics; each loaded range is kept, extended with live
  readings and read again after ten minutes. Curves break where a sensor was
  unavailable. Without a list it finds one sensor of its `device_class` per
  area — temperature and humidity with the climate overview card's discovery
  and filters — and a room list in the overview's format can be copied in;
  `entities` takes any sensors. Header text, icon, unit and decimals follow
  the device class. Ranges from 6 hours to 30 days; chips, extremes, axis,
  the footer's range and the range picker can each be switched off. The
  editor can turn what was found into a fixed list to reorder, rename and
  colour, and warns when the sensors report different units.

- **A vehicle card** (`m3-vehicle-card`, the 52nd). One car — charge or tank,
  range, lock, where it stands, alerts and actions — for any integration: the
  card knows meanings, not manufacturers, and every reading is a slot filled
  with an entity or a template. Parked, the charge is one line; charging, it
  becomes the hero over the suite's wave, with the limit marked on the track
  and "11 kW · full at 18:40" underneath. Electric, combustion and plug-in
  hybrid. It never guesses: unavailable is a dash, not 0 %; "parked" needs a
  sensor that says so; a charge end is shown only when the car reports one or
  `capacity_kwh` allows working it out. Alerts appear only while their
  condition holds, the card folds through its lock pill, and the editor can
  write a notification automation (charging finished, low, unlocked, not
  plugged in). Asked for on Reddit.

- **A compact presence card.** `layout: compact` shows one tile per person,
  built like a button card one row tall — the avatar in a 44px well, name,
  and "away · 2 h" — in a card 80px tall for up to two people, instead of a
  header and an avatar grid. The well is filled solid in the person's colour
  at home and tinted elsewhere; the tiles wrap on a narrow card. Everything else the
  card does (actions, popups, sorting, colours, the map) carries over. Asked
  for on Reddit: the grid is "too big for that little information".
  `shape_by_state: true` lets the shape say who is home, as on the button
  card: squarer at home, round while away — the pill and avatar in the
  compact layout, the avatar in the grid.

- **Swipe along the nav bar to change page** (`swipe_navigation: true`).
  A sideways swipe on the bar goes to the neighbouring entry: the active pill
  follows the finger with a rubber band at either end, and on release the old
  page slides out and the new one in while the bar and the background stay
  still. A flick is enough; a short slow drag springs back. Off by default, and off on a bar that
  scrolls sideways. By default a swipe to the left goes to the entry on the
  left; `swipe_direction: inverted` turns that round. While the pill travels,
  whatever it covers is drawn in the active ink, so the colours are right
  mid-swipe and not only once the pill has settled. Under the pill the entry
  it heads for is already drawn as it will be once active — its icon, its
  weight, its place after the bar has reflowed — and the pill takes on that
  size as it goes, so letting go changes nothing; it glides the rest of the
  way before the page changes. The page itself slides by a full screen width
  without fading, so frosted cards keep their blur throughout.
  On a narrow screen where the bar is wider than the screen, the bar scrolls
  and swiping is off; `bar_scroll: false` stops the finger scrolling it, so
  a swipe changes the page there too and the bar keeps the active entry in
  view by itself.

- **`shape_by_state` on five more cards.** The button card's "shape follows
  the state" now also works on the lights overview and room card tiles (off
  rounds out, on keeps its corners; the room tile's well goes from circle to
  squircle), the chip buttons (a capsule off, squarer on), and the header icon
  of the light and cover cards (a circle off or closed, a rounded square on or
  open). Off by default everywhere.

### Changed

- **A row's fill glides to a new value.** On the battery, power list, NAS and
  supply cards the fill behind a row jumped when its value changed; it now
  takes 600 ms to get there — also when the new value moves the row to
  another place in the list, where a re-inserted element would otherwise
  skip its transition. Reduced motion and `animation: off` keep the jump.

### Fixed

- **A slider button no longer jumps back after a slide.** On release the fill
  returned to the entity's old value until the device reported the new one —
  a Zigbee light does that late, often through a brightness in between, so the
  fill snapped back and then jumped. The button now holds the value it set
  until the entity confirms it (within one step), for at most four seconds.
- **The bug report form lists every card.** Its dropdown was kept by hand and
  named 17 of 52; `npm run docs` now writes it from the card docs, and CI
  checks it stays in step.
- **Every card says its version in the browser console.** Nine of them — the
  button, check-in, chip buttons, group, openings, printer, system, vacuum and
  vacuum maintenance cards — printed no banner, so "which version do you
  run?" had no quick answer for them. A test now fails for a card without one.
- **Swiping the check-in slider no longer changes the view.** With a swipe
  navigation plugin installed (hass-swipe-navigation), a sideways drag of the
  check-in card's handle also flipped to the next dashboard view: the handle
  did not shield its touch and mouse events from the plugin, as the other
  sliders do. The light, media, detail and time cards shielded only the start
  and movement of a drag and let the end through, on which the plugin acts;
  they now hold the whole gesture back.
- **The light card takes the light's own colour** (#28). `use_light_color`
  was offered in the editor and on by default, but the card never read it:
  slider, icon and power button always showed the accent colour. While the
  light is on they now show the colour it shines in — `rgb_color`, which Home
  Assistant also fills in for a colour temperature, else `hs_color`, else the
  temperature itself — and follow the colour wheel as it is dragged. A light
  that reports no colour, and `use_light_color: false`, keep `accent_color`.
- **The presence card's map appears without a native map card on the page**
  (#26). Home Assistant defines its map card only the first time a dashboard
  asks for one, and `show_map` silently drew nothing on a view without a
  native `map` card. The card now has HA load it, and says so in the console
  if that fails.
- **The leak card no longer calls a quiet sensor unreachable** (#25). It
  judged silence by `last_updated`, which only moves when the state or an
  attribute changes — and a dry sensor changes nothing for days. A row now
  shows the newest sign of life from the whole device (link quality, battery
  and the like count too), and a sensor counts as unreachable only when
  something proves the gap — a `last_reported` time, or a "last seen"
  timestamp sensor on the device (Zigbee2MQTT's `*_last_seen`, found on its
  own, or named per sensor as `last_seen_entity`). Without proof the row reads
  "last active …" and does not warn; `stale_check: activity` opts back into
  warning on mere inactivity, `stale_check: off` leaves only `unavailable`.
  The frontend's states carry no `last_reported`, so on most setups proof means
  a last-seen sensor. An unavailable sensor still warns as before. `stale_hours` now defaults to 24 instead of
  6, since many battery-powered Z-Wave sensors wake only every 12–24 hours.
- **A swipe that starts on a slider can scroll the page** (#27). Sliders used
  `touch-action: none`, so on a view full of lights scrolling mostly changed
  some light's brightness. Now the browser keeps vertical panning, and a
  touch first shows its direction: along the slider it drags, up or down it
  scrolls and the value stays as it was. A tap sets the value on release.
  This covers the light card's brightness and colour temperature, the button
  card with `show_slider`, the cover, media (seek and volume), humidifier and
  appliance sliders, and the vacuum card's stepped suction slider.
  Mouse and pen drag at once, as before.

## [2.6.0] – 2026-11-03

### Added

- **A new card: `m3-checkin-card`.** Check-in and check-out as one element
  that shows the state and switches it, on a card tinted by the state — the
  accent while in, a neutral grey while out, so out never reads as a fault.
  Three styles: `segmented`, two halves that name the states, not verbs;
  `status`, the running time large, a pulsing dot while in, and one button
  that names the action; `swipe`, a handle to slide that springs back short
  of three quarters, for a phone in a pocket or a tablet by the door. A tap
  moves it at once and goes back, with a word, if Home Assistant does not
  confirm. "Checked in for 2 h" counts from the real change: a restart or a
  mirrored entity reconnecting is seen through in the recorder.
  `user_entity_map` puts several people on one card — each viewer switches
  their own, and everyone checked in shows as avatars — and `confirm` asks
  first (`double_tap` or `hold`). A visual editor covers all of it.
- **A new card: `m3-openings-card`.** Windows and doors: while something is
  open, the count beside the header and the open sensors as one joined
  group, longest open first, with how long each has been open; a red pill
  with the outdoor temperature when one has been open too long on a cold
  day. All closed, it is one line naming the last one opened. Unreachable
  sensors never count as closed. Finds its sensors itself unless given a
  list, as the battery card does. When a window closes the card does
  not jump: the rows that stay glide into place, the closed one fades where
  it stood, the count rolls and the height eases.
- **The aquarium card knows whether the fish were fed: `feeding_entity`.** A
  Feed tile logs the feeding and stays lit for the day, a chip says when, or
  warns after `feeding_due_time`; the editor creates an evening reminder
  whose notification logs the feeding with one tap.
- **The vacuum card can fold its main buttons too.** A `controls` block —
  "Main buttons" in the editor — takes Start/Pause, dock and locate with the
  fold when named, so a folded vacuum is its header and battery, like every
  other folded card. A `collapse_blocks` list left out keeps them, as before.
- **The appliance card holds other cards: `cards`.** Any card, written as in
  a view, under the readings and folding with them under "Details" — the
  dishwasher's tablet supply inside the dishwasher, say. The room card's
  mechanism: built when their config changes, fed every hass tick.
- **The printer card notifies, as the appliance card does.** Its editor has
  the same Notifications panel: a message to every chosen phone when a print
  finishes or fails, and optionally when one starts, with the expected end
  time. The automation listens for every raw status the card reads as
  finished, error or printing — the built-in table plus `state_map` — and a
  printer coming back online is not announced as a finished print. Bambu's
  `init` joins the state table as idle, so a job starting from it is announced
  too; the card read it as idle already.
- **The printer card takes `wave_style`**, `wavy` or `flat`, as the appliance
  card does.
- **Both cards edit their chips the same way.** One shared editor panel, with
  the pill/tile choice, dividers, and arrows to reorder; the appliance card
  keeps its per-chip state rules in it.
- **The printer card takes `chips`, as the appliance card does, and both
  take dividers.** Further readings — the enclosure, the AMS, a filament
  dryer, the sockets — sit at the foot of the printer card as pills or, with
  `chip_style: tile`, as tiles. An entry with a `heading` and no `entity` is a
  divider across the full width, on either card, so readings from several
  devices stay apart. The rendering moved into a shared module, so the two
  cards draw them alike.
- **`action: sidebar` opens Home Assistant's sidebar.** A navbar usually
  takes the place of the header, and with it the button for the sidebar. The
  new action brings it back as a navbar entry, a menu item, or any M3 card's
  `tap_action`: the drawer slides in on a phone, the docked sidebar expands or
  collapses on a wide screen. Set in YAML; Home Assistant's own action editor
  does not list it.
- **A popup card, `m3-popup-card`: other cards in a bottom sheet, opened by a
  URL hash.** A button that navigates to `#remotes` opens the popup whose
  `hash` is `#remotes`, which is how Bubble Card's pop-ups work — a dashboard
  built on them keeps its buttons and swaps only the pop-up card. The sheet is
  the detail view's own: same grip, motion and close button. Back closes it,
  and closing it otherwise takes the hash back out of the address. Any card
  can go in it, on twelve columns as in a sections view, so two cards at
  `columns: 6` share a row. The cards are built on first opening and kept
  from then on. The sheet is frosted glass by default (`glass_background`,
  `card_background`), and Home Assistant's own cards in it get the M3 rim.
  `text_color` and `secondary_text_color` become the theme's text colours on
  the sheet, so the cards in it follow a light background too, and
  `animation: off` opens and closes it in place, as every card's own setting
  does.
  On the dashboard the card takes no space; in edit mode it is a placeholder
  naming its hash. Scrolling over Home Assistant's own cards in a sheet no
  longer opens the row under the thumb: their tap handler waits for a
  `touchmove` or `scroll` on `document`, which the sheet now relays.

- **A detail view of the suite's own, `m3-detail-card`, and a sheet that can
  stand in for more-info.** One entity, large. A number gets its value, a
  trend chip against the start of the period, a smoothed curve on a quiet
  scale, and its minimum, average and maximum. A door gets a timeline,
  a lamp its own M3 card with the timeline under it. Below all of these sit
  the other entities of the same device; a tap steps the view sideways to one.

  Home Assistant has no way for a card to replace the more-info dialog for
  the whole frontend, so there are two doors in. **`detail_mode: sheet`**, in
  the appearance section of every M3 editor whose card can open details,
  makes those taps open the view as a bottom sheet, frosted like the card it
  opened from (`glass_background: false` gives a solid one). The default stays
  `more_info`. The card itself works anywhere a card can go: a dashboard,
  browser_mod or bubble-card popups, the suite's own `popup` with
  `mode: custom`. Entities the view has nothing for (an `update` with its
  release notes, a button, a script) keep opening the dialog.

  History comes from long-term statistics where they exist and from the
  History API where they do not. It is thinned to 300 points without losing
  the spikes and breaks where the entity was unavailable. The curve is a
  monotone cubic, so it never swings past a reading. A meter's total is read
  from its readings, not from the statistics' `change`: on a real group of
  meters that value carried 2,894.5 kWh for a day the meter rose by 13.

  Under the hood every card now opens details through one function. Forty
  call sites used to fire `hass-more-info` themselves, and a test now fails
  if one goes back to doing so.

- **A remote-control card, `m3-remote-card`.** One card with per-brand profiles
  rather than one card per brand, because these devices differ in what they
  call each key, not in the shape of a remote control.

  **The directional pad is a ring, not a 3×3 grid.** The grid spends two of its
  nine cells on nothing, and the four that matter do not look like they belong
  together. A ring says what the control is before it is read: one shape, four
  ways out of the middle. The OK button sits *inside* the hole with a band of
  background all round it — smaller than the hole, deliberately, because
  overlapping the ring welds the two into one blob.

  A press fills its sector; OK morphs from circle to squircle. That feedback is
  not decoration: a television never reports that it received a key, so the
  animation is the only acknowledgement there is. Holding a direction repeats
  it, after a pause long enough that one tap cannot send two.

  Profiles ship for `samsung`, `google_tv`, `lg_webos`, `appletv`, `kodi` and a
  `generic` fallback. Each is a table of what that integration actually
  accepts — webOS reaches its keys through `webostv.button` and Kodi through
  `kodi.call_method`, neither of which is `remote.send_command` — and every
  entry stays overridable through `key_overrides`.

  On Android TV the card can **type**: that integration sends any command it
  does not recognise as a keycode as text, which turns a search box on a
  television from twenty-six d-pad presses into a phone keyboard.

- **The profile is read from the entity registry, not guessed from the entity
  id.** `remote.google_tv` names no integration at all, so the id heuristic
  landed on `generic` and drew a Chromecast's card — no ring, no assistant —
  for a device with a full set of Android keycodes. The registry is the only
  place that knows, and the heuristic is now only the stopgap for the first
  render.

- **Two cards for an LTE/5G router: `m3-router-card` and
  `m3-router-diagnostics-card`.** Built against a ZTE MC801A whose values reach
  Home Assistant through a pyscript app, and usable with a Fritzbox, a Huawei
  or a GL.iNet — every block is optional and appears only when its entities
  exist.

  The point of both is that they **grade** rather than print. −94 dBm means
  nothing to most people and a 24-hour plot of it means less, so the connection
  card sorts each radio reading into one of five steps and says which, with
  five bars to match. RSRP, RSRQ and SNR each get their own scale, because they
  measure different things: RSRQ is a ratio living between −3 and −20, while SNR
  is a difference that is perfectly normal at 0 and catastrophic as an RSRP.

  **5G is graded about 5 dB stricter than LTE.** An NR carrier is wider, so the
  same transmitted power is spread over more resource elements and each one
  measures lower for an equally good connection. Judged on the LTE scale, NR
  reads one step too generous throughout. On a 5G non-standalone link the
  router is on an LTE anchor *and* an NR carrier at once, so the card draws
  both rows rather than picking which half of the truth to show.

  Throughput reads its unit off the entity instead of assuming one — the same
  reading arrives as `6106 bit/s` from one integration and `0.006 Mbit/s` from
  the next — and carries a sparkline prefilled once from the recorder, so a
  freshly loaded dashboard shows a shape instead of growing one over the next
  twenty minutes.

  The diagnostics card carries modem temperatures, cell and band detail,
  reachability checks and a restart button that takes two taps and disarms
  itself after four seconds, because an armed red button left on a wall tablet
  is a trap for whoever walks past next. Its `animation` option stills the
  press shapes and the restart spinner, like every other card's.

- **The appliance card folds**, like the vacuum and printer cards:
  `collapsible` keeps the header — name, state and remaining time — and folds
  the blocks below it away behind the suite's chevron. `collapse_blocks`
  narrows what folds, `default_collapsed`, `collapse_memory` and
  `collapse_state_entity` work as on the other cards.

- **The appliance card's chips can be tiles.** `chip_style: tile` draws each
  chip as a tile in a grid, its name small above a larger value — for a card
  that is mostly read, where the figures are the point. The default stays
  the row of pills.

- **The appliance card can notify when the machine is done**, as the
  progress card already could: a "Notification" section in its editor sets
  up the automation. It listens for the state reaching a finished value and
  for the progress reaching 100% — a dryer that keeps tumbling against
  creases is done all the same — and each stays quiet once the other has
  spoken, however far apart they arrive. `done_states` overrides which states
  count as finished. **"Also notify when it starts"** adds a message when a
  run begins, with its expected end — "Waschmaschine läuft. Fertig gegen
  18:02." — once the machine has settled it; `notify_start_message` replaces
  that text, with `{geraet}` and `{ende}` (the expected end) as placeholders,
  and `idle_states` overrides which states count as not running. The editor
  shows every text prefilled with what is sent, to edit rather than to
  write from nothing; a text left as it was keeps following the language.

- **A card's notification can be filed under a category.** Wherever a card
  sets up a notification, its editor now offers the automation's category,
  from the categories Home Assistant already has for automations. The choice
  is kept where Home Assistant keeps it, on the automation's registry entry,
  so setting the notification up again leaves it alone and a category
  changed in Home Assistant's own list shows in the card too.

- **Cards vibrate when they are used.** A tap on a button, a switch, a slider
  or any other control on a card fires Home Assistant's haptic event, so the
  companion app gives the same short vibration its own toggles do. Only the
  nav and remote cards did this before. It is one listener in the shared card
  base rather than a call in each handler, and it asks the element whether it
  is a control — a tap on a card's empty surface stays silent. "Vibrate on
  tap" in the appearance section, or `haptics: false`, turns it off for a
  card; Home Assistant's "Vibrate" profile setting turns it off for a device.

- **An appliance on a smart plug, documented.** The appliance card's docs
  gain a worked example for a machine with no integration, only a plug that
  measures power: three template sensors that derive a status, a progress and
  the minutes left from the power draw — refined by the last heating phase on
  a dishwasher — plus the card and a tablet-counting automation, with a table
  of what to read off a machine's own history first.

### Fixed

- **A dryer in its anti-crease phase stays "Done".** Home Connect sets the end
  to now + 1 min on every reconnect, which it does every few minutes, so a run
  at 100 % read as one minute left and then as done, over and over. A run at
  100 % with up to two minutes left now counts as done, by one rule shared
  by the layout and the status line. The reconnects also greyed the card for
  a few seconds each time; an appliance that drops out for under 90 seconds
  keeps showing its last reading. And "Done … ago" no longer starts over with each
  reconnect: the card keeps the earliest moment it saw the machine done.
- **A printer switched off leaves its card as it was, and its camera out.**
  The tiles were held open while the printer was offline, for a socket given
  as a tile, so a card folded on purpose sprang open the moment the printer
  went off; the chevron reaches the socket as well. The camera, which could
  only show the last frame from before the power went, is left out until the
  printer is back.
- **The editors call the same setting by the same name.** An audit of every
  editor's labels, read from the running editors rather than the source:
  "Tap action", "Tippen" and "Tap-Aktion" were one setting; "Ausklappbar",
  "Raum aufklappbar" and "Faltung merken" were the fold. The fold, the three
  actions, haptics, recipients, "when to notify", auto-discovery, area and
  label filters, exclusions, forecast, comparison, self-sufficiency, data
  source, show state and attribute now read the same on every card. The
  printer editor showed thirty raw keys (`stage_entity`, `pause_action`, …)
  and now names them.
- **`wave_style: flat` is flat on the progress and light cards too.** There it
  applied only with `animation: off`, so "flat" on a card left at auto did
  nothing; the progress editor offered the field only then. It is a look, as
  on the appliance and printer cards, and reduced motion keeps the shape.
- **The weather editor showed hour labels as off** while the card drew them.
- **Editors gained the fields their cards already read:** the router's and
  vacuum maintenance card's tap action, and the fold's helper and memory on
  the vacuum and maintenance cards.
- **The waste card's `max_rows` is `max_visible`**, the name the seven other
  list cards use; the old key is still read.
- **Reloading template entities no longer announces a machine finished.**
  A reload re-creates them, and a progress derived from a status read 0 for a
  moment and then 100 again — a real number, beside a status that had "just
  changed", so it passed every check and the message went out once per
  reload. The appliance and printer notifications now count a change only when
  the reading it left had stood for a minute.
- **A folded, idle printer card is as tall as an appliance card.** It drew
  an empty controls row when there was nothing to press, which still took the
  card's gap, and its padding was 14px against the suite's 12 — together 16px
  more, all of it under the icon.
- **The fold settings ask what stays, not what goes.** "What folds away"
  listed the blocks the fold takes, and an empty list meant all of them, so
  ticking "Progress" to keep it in view folded only the progress. The
  appliance, printer, vacuum and vacuum maintenance editors now ask "Stays
  visible when folded"; the config key is unchanged.
- **Docs: the smart-plug dishwasher ends when it switches itself off.** The
  example called a run done after 10 minutes below 5 W, but a dishwasher dries
  silently at standby draw for half an hour after that while its display still
  counts down. The end is the draw falling to nothing; 90 minutes of quiet is
  only the fallback, and the lengths and the count-down after the last heating
  are measured to that point.
- **A finished appliance no longer shows "0 min left".** The remaining time
  is left out once the status is a done state: beside "Done" it said the same
  thing twice, and a remaining sensor stalled a minute short of the end said
  something else.
- **The printer card's fold chevron only shows when it folds something.**
  The appliance card got this for the dryer; on the printer, a chevron over an
  idle card with nothing left to fold did nothing, too.
- **The printer, vacuum and vacuum maintenance cards no longer print a
  version number at their foot.** It showed whenever the visual editor had
  saved the card, because the editor stamps `card_version` into the config to
  know which version last touched it. That stamp is for migrations, not for
  reading.
- **The NAS card's notification no longer arrives twice, and says what is
  wrong.** Syncthing raises a folder's `errors` and `pull_errors` in the same
  update, and the automation had a trigger for each, so every failed item sent
  two messages. It now watches the larger of the two with one trigger. The
  message named the folder's state at that moment, usually "scanning", which
  reads like a fault in itself; it now gives the number of failed items. An
  existing automation changes when notifications are switched off and on again
  in the card's editor.

- **The updates card no longer asks for the entity registry in a loop.** It
  fetches the registry once to sort updates by integration, and took an empty
  answer as "not fetched yet": when no `update` entity was in the registry, or
  the request failed, it asked again on every render, and every answer caused
  another render. It now remembers that it asked.

- **The progress card understands a completion time, and Home Connect's
  states.** It read the remaining time with `parseFloat`, so an appliance that
  reports *when* it will be done — Home Connect does, as a timestamp — showed
  "2026 min remaining", and a duration in seconds was shown as minutes. It now
  reads the remaining time the way the appliance card does: minutes, seconds,
  hours, a clock string or a completion time, which it counts down by itself.
  Home Connect's `run` and `finished`, and SmartThings' `finish`, join the
  default running and done states,
  so a Bosch or Siemens appliance works, and its "finished" notification
  fires, without listing them.

- **The appliance card speaks Home Assistant's words.** A state without a rule
  and a select option without a configured name were tidied from the raw
  value, so Home Connect's `laundry_care_dryer_program_cotton` became
  "Laundry care dryer program cotton" and `run` became "Run". They now take
  the integration's own translation — "Baumwolle", "In Betrieb" — and fall
  back to the tidied value only when there is none.

- **A dryer in its anti-crease phase reads as done.** Home Connect keeps a
  dryer at `run` for as long as nobody opens the door after the programme,
  at 100% and with its finish time behind it, so the progress card went on
  saying "0 min remaining" with its wave still travelling. Running at 100%
  with no time left now counts as done — on the appliance card too, which
  then shows its rule for a finished state.

- **A tile is the same height with or without an action.** A read-only tile
  inherited the card's line height and stood 10 px taller than one with a
  `tap_action`, which is a button and does not.
- **A switched-on tile can be read.** A chip with a `tap_action` on an entity
  that is on fills with its colour; as a tile it kept its light name and
  value on that light fill. Name, value and icon now take the fill's ink.
- **The appliance card shows its fold arrow only when there is something to
  fold.** A dryer that drops off Wi-Fi takes every chip with it, and the arrow
  then toggled an empty body, which looked like a broken arrow.
- **The appliance card's chips keep their colour when the state changes.**
  They took the colour of the current state rule, so on an idle machine whose
  rule is grey every tile went grey with it. The state now colours the icon,
  the subtitle and the bar; a chip uses its own `color` or rule, else the
  card's accent colour.
- **The weather card's daily bars are coloured by the temperature, not by
  the week.** The bar's colour ran from blue to red across the week's own
  range, so the warmest day was red even at 10 °C. Each bar is now a gradient
  on a fixed outdoor scale — blue up to 0 °C, cyan around 10, green around 17,
  yellow around 24, red from 30 — in the climate overview's colours, and a
  bar that spans several stages passes through each at its place.
- **The supply card's range ignores corrections made by hand.** Every drop
  in the counter counted as use, so setting it from 46 to 25 read as 21
  tablets used at once, and a fresh pack of 60 was promised to last 5 days.
  Only drops of one or two count now; a larger one is a correction.
- **A machine whose status and progress change together is announced as
  done.** The "finished" notification's two witnesses each stayed quiet when
  the other had already spoken. A progress derived from the status — a
  dishwasher on a smart plug — reaches 100 % in the same second the status
  turns done, so each saw the other as already announced and nothing was
  sent. A witness that changed within the last 15 seconds now counts as the
  same event, the message waits those 15 seconds, and the automation runs in
  single mode, so the twin is dropped rather than sent twice.
- **A dryer that drops off Wi-Fi is announced as done once.** The appliance
  card's "finished" notification counted the progress reaching 100 % even
  when it came back from `unavailable`, so a Home Connect dryer losing its
  connection in the anti-crease phase sent the message on every return —
  five times in half an hour. Only a crossing from a real reading counts now,
  the rule the state witness already followed. Switch the notification off
  and on in the card's editor to update an existing automation.
- **An idle Samsung washer no longer greys out as unavailable.** SmartThings
  reports an idle machine's job state as `none`, which the card counted as a
  missing entity, so it dimmed the whole card and said "Unavailable". Only
  `unavailable`, `unknown` and no state at all mean that now; `none` reads
  "Off", and an idle machine shows neither a progress bar nor "0 min left".
- **The appliance card's remaining time leaves room for the name.** "1 Std.
  58 Min." in one size took the header from a card's name, which lost all
  but four letters to an ellipsis. The figures stay large and the units are
  set small.

- **The remote card is round in a wide column.** Above 440 px it is meant to
  centre rather than stretch, but the limit sat on the inner frame, which
  draws the fill and border, while the corners come from the outer card. In a
  wider column that left a square box inside a round, empty card. The whole
  card now stays at 440 px and centres.

- **The time card follows a change made elsewhere.** Whether the shown time
  had been edited was judged against the entity, which has just moved when
  the change comes from outside, so an untouched card took every outside
  change for a conflict: it kept the old time and said "Value was changed
  elsewhere". It now compares with the value it started from, and only an
  actual edit holds on to its time. Its own Apply no longer counts as an
  outside change either, whether the new state arrives before the service
  call returns or the old one is reported once more after it.

- **One rim per card, in a popup and on a default theme.** Every card draws
  its frame round its content, and `ha-card` drew a second one from the
  theme's `--ha-card-border-width` — 1 px unless the theme turns it off. In a
  popup, which sets that border on purpose so Home Assistant's own cards get a
  rim, an M3 card stood out with a double rim whose inner corners were cut
  off; in the detail sheet the same border was a square box. `ha-card` no
  longer draws a border on any card that has its own frame. The remote and
  router cards also round that frame itself: they rounded only the outer
  card, whose clip cut the frame away at the corners.

- **The card asks every entity whether the device is on, not just one.** The
  Google TV card greyed itself out after an app restart while the box was
  plainly running: its `media_player` comes from the **Cast** integration and
  describes the cast *session*, so it reads `off` whenever nothing is casting.
  The remote entity knew all along. Any witness saying "on" now carries it.

- **A placeholder app name is no longer printed as content.** A Cast receiver
  with nothing loaded reports "Default Media Receiver", and `androidtv_remote`
  reports the raw package for the home screen — both say "nothing is playing"
  and both look like a programme title. The now-playing bar also needs an
  actual `media_title`, having previously rendered a row that said
  "Default Media Receiver" twice over.

- **The text-entry dialog is built from plain elements.** It used `ha-dialog`
  and `ha-textfield`, which Home Assistant loads lazily and which were never
  registered inside the card's shadow root: the field rendered as an unknown
  element with no height, leaving a black sheet with two buttons floating at
  the top of it.

- **Mute stopped failing on keycode profiles.** `is_volume_muted` was attached
  to every mute call, but it belongs only to `media_player.volume_mute`; a
  profile whose mute is a keycode goes through `remote.send_command`, which
  answered "not a valid option at 'is_volume_muted'".

- **The Android TV profile no longer offers an input-source button.**
  `TV_INPUT` is a valid keycode and does nothing on the devices that actually
  run that integration — a Chromecast, a Shield, a streaming stick have no
  tuner and no HDMI input to switch to.

- **The power button goes through the remote entity whenever there is one.** A
  remote's power *is* the device's power; a `media_player`'s is whatever its
  integration decided that should mean. Two devices showed the two ways that
  goes wrong: a Samsung stops declaring `TURN_ON` once its panel is off — the
  websocket is then unreachable — so the button answered "action not
  supported" instead of switching the TV on; and on a Cast entity `turn_on`
  resumes the **last receiver app**, so pressing power on a Google TV opened
  Home Assistant Cast on the television. Both are faithful executions of the
  wrong idea, and both go away once power is asked of the remote.

- **A monthly total is no longer mistaken for a live rate.** A Huawei publishes
  `current_month_download` beside `current_download_rate`, and both end in a
  word the throughput patterns want; claimed the wrong way round, the card
  showed 580 GB as a throughput. Volumes are now matched before rates. A
  Fritzbox's `max_connection_download_rate` is excluded by name for the same
  reason: a line's sync rate in the live tile is a plausible-looking lie.

- **Router temperature sensors are found by unit, not by name.** The obvious
  filter — an id containing "temp" — misses `sensor.zte_pm_modem_5g`, which
  carries "Temp" in its friendly name and nowhere in its id, so a name filter
  drew one of the two modem temperatures and silently dropped the other. The
  unit is also what keeps a unitless "PA sensor" reading −40 out of a
  temperature list.

- **Data volumes use the locale's decimal separator.** `toFixed` writes a
  decimal point whatever the language, which put "580.6 GB" on a German
  dashboard beside the card's own "2,2 dB".

### Changed

- **A battery row fills to its charge.** The battery card drew the charge as a
  thin bar under the name, too small to read on a narrow card; the row itself
  now fills to the percentage in the charge's colour, as the plug card's rows
  fill to their power. The percentage stays, and compact rows fill the same way.
- **Folding eases instead of jumping.** The appliance, printer, vacuum and
  vacuum maintenance cards dropped or added their blocks at once; the card now
  grows or shrinks into its new height over 320 ms, the edge uncovering what
  appears, as the room card already did. Reduced motion and `animation: off`
  keep the jump.
- **A card's status pill is its fold.** Where a card shows its state in a
  pill — the appliance's "Ready" and "Done", the vacuum's battery — the pill
  carries a chevron and folds the card on a tap, so the corner holds one
  element instead of a figure and an arrow beside it. The room card gets a
  pill of its own, "4 on" or "Off", drawn as the appliance's — every status
  pill now shares one tint, size and type;
  `show_active_names` names what is on under the room's name instead of
  counting it, with the names the nested cards give them. A card without a pill — a running machine showing its time,
  the printer — keeps the chevron beside its figure.
- **The appliance card draws running, done and idle each its own way.**
  Running: the time left large in the top right with "done at 15:18" under it,
  and the percentage on the bar's own line instead of a "Progress … 79 %" row
  above it. Done: a "✓ Done" pill, "Done 12 min ago" as the status, no bar,
  and with `finish_action` a full-width "Emptied" button in the supply card's
  style. Idle: the state in a pill in its own colour, the vacuum battery pill's
  shape, with "For 2 h" under the name. The fold chevron moves to a
  "Details" row at the foot, except on the one-line idle card. The height
  eases between them. New: `finish_action`, `finish_label`, `show_end_time`;
  a `finished_at` attribute on the status entity is read for "Done … ago".
- **One frame for every card.** Cards side by side stood at different
  heights because each set its own padding (12 or 14px) and its own gap
  between blocks (10 to 16px). Every content card now uses the suite's
  padding and a 12px gap, both following a group card's settings, and the
  router, remote and climate headers take the 44px icon the others have, so
  a folded card is 70px tall wherever it sits. The hero cards — room,
  aquarium, weather, cost, supply, waste — keep their larger headers.
- **Chip tiles look like button cards.** `chip_style: tile` on the
  appliance and printer cards drew a tinted box with a small icon, the
  reading large and the name small — a second design beside the button cards
  a room is usually built from. A tile now takes the button card's height,
  rim and corner, its round icon well at the same inset, the name bold with
  the reading under it, on the same glass. A switch's well is grey while off;
  on, the well becomes a filled rounded square and the tile squares its
  corners, as a button card with `shape_by_state` does. The glyph is 24px,
  which is what a button card actually shows.
- **A tile can be shown active or inactive: `appearance`.** As a room's
  button cards show it — active squared, its well filled and the icon
  inverted; inactive round. `auto`, the default, follows an on/off entity's
  state; `active` or `inactive` pins a tile, so a reading such as a tablet
  count can stand out. In the chips editor as "Tile appearance". The card's
  `tile_appearance` sets it for all its tiles at once — `active` draws every
  reading squared and filled while switches and binary sensors keep following
  their state — as "Tiles" above the list.
- **Binary sensors on chip tiles show on and off.** A door, a child lock, a
  leak sensor were drawn as plain readings, round and tinted whatever they
  said. They now take the switch's shapes: a grey round well while off, and
  on, a squared tile with a filled well — as the room card's buttons show.
- **A new card starts in the theme's primary colour; an existing one keeps
  its colour.** Eighteen cards bring an accent of their own — a house blue,
  a sun orange, purple, teal or green — which sits next to the theme's own as
  a second accent on any theme whose primary is something else. Added from
  the card picker, they now arrive with `accent_color: primary` (`ok_color`
  on the supply card) in their config, as the heading, room, nav and button
  cards already default to. A card already on a dashboard has no
  `accent_color` and keeps the colour it had, so the update recolours nobody's
  dashboard. The cards new in this release — detail, remote, router and
  router diagnostics — default to the theme's primary colour outright; the
  remote's per-brand accents are gone. Colours that carry a meaning were never
  accents and keep their own.

- **The heading card's default colour is the theme's primary colour.** It was
  the suite's house blue (`#85b7eb`), which put a blue icon between the green
  ones of the button and nav cards on any theme whose primary is not blue.
  A heading with its own `color` is unchanged; one without takes the theme's
  primary. Set `color: "#85b7eb"` to keep the old look.

- **The card omits what the device cannot do, rather than drawing dead
  buttons.** A Chromecast forced this: on the `cast` platform there is no
  remote entity, no `send_command`, no volume feature and no source list, but
  there is play/pause, seek and good metadata. It therefore gets a now-playing
  bar and a transport row and no ring at all, with a line saying why — which is
  the honest card for that device, and better than a ring whose every press is
  swallowed. A function row with nothing usable in it disappears for the same
  reason.

- **Throttle sensors are a chip, not a graph.** They read 0 almost always, and
  a 24-hour bar chart of a value that is always zero is a picture of nothing.
  The set collapses into one chip naming what it watches, or what tripped.

- **The diagnostics verdict counts faults, not highlights.** Carrier
  aggregation switches itself off whenever the link is idle, so it reads
  `ca_deactivated` most of the time on a quiet connection. That is worth
  colouring amber in the grid and not worth reporting as a finding in the
  header — a verdict that is always amber has stopped being a verdict. The
  built-in vocabulary colours; only a value named in `warn_value` counts.

- **Fibre lines are graded as a window, not a ramp.** With no radio value
  present at all, the connection card grades a line's optical receive power
  instead. It needs its own scale: an ONT is specified from about −28 dBm, below
  which nothing arrives, up to about −8 dBm, above which the receiver saturates
  and the error rate climbs again. "More signal is better" is true for RSRP and
  false here, so a fibre line graded on the LTE ramp would call a dangerously
  hot one perfect — and send whoever read it looking in the wrong place, since
  the fix for that is an attenuator.

- **Volumes are read in whatever unit they arrive in.** The ZTE app divides into
  GB, a Fritzbox reports GB, a Huawei reports raw bytes. Binary units are
  honoured as binary: GiB is 2³⁰, not 10⁹, a 7% difference and more than enough
  to put a tariff warning on the wrong side of the line.

## [2.5.0] – 2026-10-20

### Added

- **An `expressive` style for the M3 Climate Card.** `style: expressive`
  re-draws the card around Material 3 Expressive: the *current* temperature
  becomes one dominant, heavy figure, the setpoint
  becomes a single connected control — round on the outside, tight on the
  inside — instead of two circular buttons either side of a floating pill,
  the mode and preset buttons morph their shape on press, and a heat/cool
  frame around the card reports the equipment. The default stays `tiles`,
  unchanged in every detail — this is an opt-in second look, not a redesign
  of the existing one. A thermostat holding a band (`target_temp_low` /
  `target_temp_high`) gets two of the connected controls, stacked, the same
  way `tiles` stacks its two stepper rows, each in the colour of its end.

  The frame has two strengths rather than one: full while the entity's
  `hvac_action` reports `heating`/`cooling`, dimmed while heat or cool is the
  selected mode but the equipment is idle. The second level is not cosmetic —
  many integrations derive `hvac_action` from the physical valve, so a
  Homematic eTRV reports `idle` for an entire summer with the mode set to heat,
  and a frame that only lit on `heating` was invisible on that hardware.
  Entities exposing no `hvac_action` at all keep the full frame from their mode
  alone rather than sitting permanently dimmed on no evidence.
  It takes its heat and cool colours from `mode_colors`, like the mode button
  and the setpoint. `show_action_glow: false` turns it off.

  The mode button is the first consumer of `shared/dropdown-menu.ts`: it opens
  the shared body-level menu when there is a real choice to make, and with two
  modes left flips straight to the other one instead of opening a menu for a
  binary switch. Two supporting modules keep the recipe in one place —
  `shared/action-glow.ts` (the `hvac_action`/`hvac_mode` resolution plus the
  frame's markup and CSS) and `shared/climate-surface.ts` (the outline-and-wash
  setpoint recipe and the dominant figure's typography), both measured against
  the real theme surface so neither breaks on a light theme or over a
  wallpaper.

  The wash the mode button sits on carries a 13px label rather than a numeral,
  so its ink is corrected to 4.5:1 and not to the 3:1 floor the setpoint oval's
  figure takes. `test/contrast-audit.js` is what surfaced the difference: with
  both corrected to 3, the mode labels came back at 3.01-3.23 in the light
  theme, i.e. exactly on a target that was too low for their size.

  Also new, and available in both styles: `show_header_status` hides the mode
  line under the card name.

- **A room tile's humidity opens its own history.** The climate overview card
  draws two numbers per tile from two sensors, but the whole tile tapped as
  one: the temperature's dialog opened from anywhere on it, and the humidity
  reading was the only number on the card you could not get at. The humidity
  strip along the bottom is now its own tap target and opens the entity the
  percentage came from, while the name and the temperature above it keep doing
  whatever `tap_action` says. The strip is the full width of the tile and
  everything below the temperature, not the 10px line of text, so it can be hit
  on a phone. A hold still runs `hold_action` anywhere on the tile — only the
  tap differs between the two zones. `humidity_tap_action` takes it over, and
  `{ action: "none" }` restores a tile that taps as one. Where the humidity is
  a thermostat's `current_humidity` attribute there is no entity to open, so
  the strip stays plain text.

- **The mini climate card can show the humidity.** Its status line read
  `21,2 °C · Aus` and had no way to say how damp the room was; it now reads
  `21,2 °C · 59 % · Aus`, readings first and the mode last. It stays off until
  it is switched on, in the card's own editor rather than YAML-only — a card
  that silently grew a third reading would be a change to every dashboard
  using it that nobody asked for. Most thermostats report no `current_humidity`
  of their own, so `humidity_sensor` points at the room's sensor and naming one
  is itself the request to show it; for a thermostat that does report its own,
  `show_humidity: true` is enough. An unavailable sensor drops the segment
  rather than printing a dash.

- **A room card's sensor chips open their own history.** A chip states a
  reading and the question it provokes is "since when", but they were plain
  text: the temperature, the humidity and the window contact were all visible
  and none of them could be asked. Tapping a chip now opens that entity's
  dialog, where Home Assistant keeps the graph — for the temperature, humidity
  and extra-sensor chips, a single power sensor, and a window or door chip with
  exactly one contact behind it. A power chip summed from `power_entities` and
  a window chip covering several contacts stay plain, because there is no
  single history to show and a chip that does nothing should not look like one
  that failed.

- **Chip labels that don't fit slide instead of being cut off.** A label wider
  than its chip scrolls to its end and back, the way Bubble Card's scrolling
  effect does, and only when it actually overflows. Reduced motion and
  `animation: false` keep the ellipsis. Every card that draws chips gets it —
  the chip-buttons card, the button card's embedded row and the vacuum card's
  free-button row — because the fades, the smart widths and the slide now sit
  behind one `ChipRowController` in `shared/chip-buttons.ts`.

- **`stretch: smart` on the Chip Buttons Card.** Each chip gets its content
  width first and only the leftover room is shared out; when the row is too
  narrow, short chips (a temperature, a percentage) keep their full width and
  only the long ones give up space.

- **Per-chip `state_colors` and `show_name`.** A colour for one exact state
  (`unlocked: red`, `locked: green`), beside `color` / `inactive_color` and
  `use_entity_color` rather than instead of them. `show_name: false` hides the
  name; with `show_state` off as well the chip becomes a round icon button.

- **The waste card's reminder can name which bins it watches.** The editor
  gave no way to tell whether the reminder covered one bin or all of them, and
  the answer was all of them. `notify_entities` narrows it, and the panel now
  says what actually happens: **one** notification is sent, naming every bin
  that is due, rather than one per bin.

### Changed

- **A single setpoint no longer carries a caption.** The `tiles` style wrote
  "target temperature" under the one number a thermostat has, which is the
  card repeating itself — and on a narrow card it was the first thing to be
  cut off, leaving a clipped word under the value. It is gone. A *band* keeps
  its captions, because "Heat to" and "Cool above" are what name the two rows
  apart; and the reading is still announced as the target temperature to a
  screen reader, it is simply not drawn. `expressive` has always worked this
  way, so the two styles now agree.

### Behaviour changes

- **Lock chips and lock buttons swap their colouring.** An *unlocked* lock is
  now the active, accent-coloured state and a locked one the quiet, inactive
  one — the way Home Assistant's own frontend treats locks. Before, a locked
  door was highlighted and an unlocked one grey. This affects every lock on
  the Chip Buttons Card, the M3 Button Card and the M3 Aquarium Card, which
  share the list of active states — on the aquarium card a lock configured as
  a device tile also swaps its "on" / "off" text. A button card that still
  sets `state_colors.locked` stops showing that colour, since the colour only
  applies while the button is active — move it to `state_colors.unlocked`, or
  to `inactive_color` for the locked look. On a chip, `state_colors.locked`
  works in either state.

- **An inactive chip with `use_entity_color` follows the theme.** It now
  resolves to the theme's `--state-<domain>-<state>-color` and only falls back
  to the inactive grey when the theme doesn't define one. Before, every
  inactive chip went straight to grey. This holds for every domain, not only
  locks: a theme that defines, say, `--state-light-off-color` now colours
  switched-off light chips as well.

### Fixed

- **The cards render on iOS 15.** Safari learned container queries in 16.0,
  and the button card handed its icon and padding sizes to the stylesheet
  through custom properties — where a unit the browser does not know cannot
  be caught by the cascade and falls to `unset` instead. `--mdc-icon-size`
  landed on `unset`, which on ha-icon's `<svg>` means `width: auto`, which
  for an SVG with no intrinsic size means 300x150: one icon covered half the
  screen and the card lost its padding with it. Every container-query value
  that travels through a custom property is now chosen in script, with a
  pixel equivalent for browsers without the units. The expressive climate
  card's hero temperature, which was dropping to the inherited size for the
  same reason, falls back to a viewport-relative size instead.

- **Tinted fills survive on iOS 15 as solid ones.** `color-mix()` is Safari
  16.2, and 107 fills across 25 cards were mixed over the card surface with
  it — so on an older Safari an inner tile had no background at all and the
  dashboard's wallpaper showed through where a tile should be. A plain
  declaration before each mix is no help: all of them contain `var()`, which
  defers the check until after substitution, and a declaration that fails
  there resolves to `unset` rather than to the declaration before it. The
  fallbacks are therefore in an `@supports not` block, which is the one place
  only those browsers look. They give up the tint and keep the shape. The
  expressive climate card's hero temperature was the sharp edge of the same
  problem: its gradient died while `-webkit-text-fill-color: transparent`
  survived, leaving the temperature painted in nothing.

- **A nav bar that scrolls starts at its first entry.** The bar spread its
  entries with `space-around`, which on a bar too narrow for them splits the
  overflow across both ends — and the part before the scroll origin cannot be
  scrolled to at all, so the first entry sat half outside the bar and stayed
  there however hard it was swiped. Current browsers correct this themselves;
  Safari 15 does not, which is where it surfaced. A bar that fits is
  `fit-content` wide and has no free space to spread, so starting at the start
  changes nothing anywhere else.

- **The climate card's setpoint no longer breaks across two lines.** On a
  narrow card "18,0 °C" put the number on one line and dropped "°C" onto the
  next, under it — a unit reading as a second value. The number and the unit
  are now one unbreakable reading, and instead of wrapping, the number scales
  down with the width of the box it sits in: unchanged at its usual 21px
  wherever it fits, smaller only where it has to be. The unit rides at a
  fraction of the number, so the pair keeps its proportions as it shrinks.

- **The media card's indeterminate progress wave fits inside its bar again.**
  A stream with no duration draws a short wave travelling along the track.
  `buildWavePath` takes a width, and the call passed an end coordinate, so the
  segment was drawn from its start for the length of the whole bar and ran off
  the right edge — it read as one long wave rather than a short moving one.
  The track is also interrupted around it now, with the same gap a known
  position leaves after its tip; drawn straight through, the line crossed the
  wave on its own midline and made the animation look like it was running
  behind the bar.

- **The waste card's timeline dots stay inside the timeline.** A collection
  today sat at 0% and one at the far end at 100%, each pulled back by half its
  own width — so both hung half over the edge of the track. They are inset by
  their radius now.

- **A reminder about to come due is red, not the colour of the bin.** The hero
  wore the next bin's colour even while escalating, so "put it out now" on a
  grey Restmüll bin was washed in grey, which is what a card looks like when
  it is switched off. The hero icon keeps the bin's colour, so it still says
  which bin.

### Security

Three findings from the HACS store review (thanks **@frenck**), and a fourth
that following his reasoning turned up. None was exploitable by a card's own
author — they all need a value the person configuring the card does not
control, which on a shared instance is exactly the point.

- **A `url` action only opens http(s) now.** `window.open` was handed
  `url_path` unchecked, and it runs a `javascript:` target in the page's own
  context with the user's session. Cards resolve templates anywhere in their
  config, so that value can come from an entity's state — from whoever can
  write that entity. It is resolved against the current page and dropped
  unless it comes out as `http:` or `https:`. The button card, which keeps its
  own copy of the action switch, uses the same guard.
- **Values from Home Assistant are no longer spliced raw into inline CSS.** An
  `entity_picture` and a media thumbnail went into `background-image: url(…)`
  unquoted (the browse list quoted but did not escape), and a chip put the raw
  entity state into a CSS custom property *name*. A crafted value could close
  the declaration and add rules of its own. URLs now go through a checked and
  escaped `url("…")`, and anything reaching a property name is reduced to
  `[a-z0-9_]`. A picture the card refuses to load is a picture it does not
  have, so the artwork falls back to its note and an avatar to its initials
  rather than leaving an empty box — the artwork-colour sampler goes through
  the same check instead of sniffing the value with `startsWith("http")`.
- **A config colour is checked before it reaches a style.** The review raised
  templating for the `url` action: a card renders Jinja2 in *any* string it
  reads out of its config, so the value can be an entity's state. That is
  equally true of the sixty-odd colour options, which were spliced into inline
  styles as written. What such a value can do is narrower than it looks — a
  `style` attribute holds a declaration list, not rules, so it cannot reach
  another element — but it can append declarations to the one it is on, which
  is enough to lay that element over the viewport or to fire a request through
  `url()`. Both chokepoints now check: `resolveThemeColor` treats a value that
  cannot be a colour as an unset option, and `buildCssVars`, which writes the
  semicolons itself, drops an entry rather than write one carrying its own.
  Four cards carried their own two-line copy of the resolver, reading the token
  list directly, and the check was worth nothing until those were folded into
  the shared one — which only trying the attack revealed.
- **The notification editor only adopts automation ids it minted.** A stored
  `notify_automation_id` was reused on trust, so a card config pasted from
  somewhere else could point at any automation on the instance and have the
  editor overwrite it on save. It is reused only when it matches the
  `m3_<kind>_<suffix>` shape this suite creates.

## [2.4.1] – 2026-10-16

### Added

- **M3 Button Card can now embed its own row of chip buttons** via the new
  `chip_buttons` option, reusing the same editor and rendering as the
  standalone Chip Buttons Card. Layout adapts to the card's height: at a
  normal single-row height the chips sit right-aligned next to the
  icon/text, and once the card is resized taller they move to a
  bottom-anchored bar whose alignment (`chip_buttons_justify`: left/center/
  right) becomes configurable — the switch is handled purely with a CSS
  container query, so it needs no JS height measuring and adapts instantly
  as the card is resized in the dashboard editor. `chip_buttons_layout`
  decides what happens when there are more chips than fit: `wrap` (the
  default) breaks the row onto a second line, `scroll` keeps it on one line
  and scrolls it horizontally with the same edge fade the Chip Buttons Card
  uses.

- **The counter card can correct a `utility_meter`.** Its pencil could write an
  `input_number` or shift an offset helper, which covered the two cases the
  author happened to have — and not the common one: an energy or water reading
  is a `utility_meter` far more often than it is a helper. Pointed at one, the
  pencil now calls `utility_meter.calibrate`, behind a confirmation, because a
  meter carries history and the rewrite cannot be undone from the card.

  It refuses the tempting shortcut on purpose. A meter must never be corrected
  through its *source*: a falling source reads as a meter change and the whole
  new value is added on the next rise — 18,899 to 40,793 in one five-minute row,
  the last time that was learned here. So the platform is checked before the
  domain, and a helper that happens to feed a meter still gets offset mode
  while the meter itself gets calibrated.

### Changed

- **A scrolling chip row fades at the edge that has something behind it.**
  The fades lived on the chip-buttons card as an inline observer, so the row
  the button card now embeds would have had to copy them and the vacuum card's
  row had none at all. They moved into `shared/chip-buttons.ts`, which is why
  all three behave the same: a mask appears only on a side with content
  scrolled out of view, and a row that fits has none. The decision itself is a
  pure function over the scroll position, so it is tested without a layout
  engine.

- **The two setpoints of a heat/cool band are coloured.** Both cards drew the
  band's numbers in plain text. On the full card that leaves an 11-pixel label
  as the only thing saying which number is which; on the mini card, where the
  two sit side by side with no room for a label at all, it leaves their order.
  Each bound now carries the colour of the end it is: "Heat to" in the heat
  colour, "Cool above" in the cool one, taken from the same `mode_colors` as
  the mode row, so an override there retunes the band too. Nothing new to
  configure. Suggested by `enotbay` in #21.

  The low bound is the warm one. It reads backwards as a scale and correctly as
  a control: `target_temp_low` is the number the heating obeys, which is also
  the way round Home Assistant's own thermostat has it.

### Fixed

- **`adjustable: true` could silently do nothing.** On a plain `sensor` with no
  `adjust_entity` there is nothing to write to, and the card simply left the
  pencil out — an option that looks set and has no effect, with nothing saying
  why. The pencil is now drawn greyed with the reason on it. `adjustable` and
  `adjust_entity` were also undocumented; the counter card's page now has a
  section on all three ways a reading can be corrected.

- **The counter card pointed at a service that does not exist.** Its repair
  instructions named `recorder.adjust_sum_statistics`, which is a websocket
  command rather than a service: `hass.services.recorder` carries only purge,
  purge_entities, enable, disable and get_statistics, and calling it answers
  "not found". The confirmation and the documentation now point at Developer
  tools → Statistics → "Adjust sum", where the same operation actually lives.
  Both halves were measured on a throwaway meter rather than assumed.
## [2.4.0] – 2026-09-20

### Added

- **A new card: `m3-vacuum-card`.** A robot vacuum arrives in Home Assistant as
  one `vacuum` entity and two dozen sensors, and the native tile shows the first
  of them. This card is the machine instead: where it is, what it is doing, what
  it is doing it to, and the four or five things anybody actually presses.

  **The layout follows the state.** Cleaning shows the job and a pause; docked
  shows the battery and what it last cleaned; an error shows the error and stops
  pretending the rest is useful.

  **Every command is optimistic, because it has to be.** The Roborock
  integration polls every thirty seconds and pushes nothing, so a tap on Start
  changes nothing visible for up to half a minute — which reads as a broken
  button, not a slow one. The card paints the state it asked for and drops the
  guess when the real one arrives, or when it expires. An error or a
  disconnection overrides a standing guess at once: that is the one thing a user
  must not be kept from seeing for the sake of a smooth animation.

  **The cleaning mode is a menu**, because vacuum, mop and both are three
  different jobs rather than three strengths of one — sliding between them
  through "both" would say something untrue about them, and the machine's own
  app asks with a menu too. Picking one sets what the next run will do and
  starts nothing: a vacuum leaves on the one button that says Start.

  **Rooms are chips**, built from the `area` selector of `vacuum.clean_area` and
  offered only when the vacuum's `supported_features` actually carries the bit
  for it — a card that offers a button the machine cannot honour is worse than
  one that offers nothing. **Suction and mop** get M3 Expressive discrete
  sliders: a thick track with a gap either side of the handle, stop indicators,
  and a handle that widens under the finger.

  **The map is cropped to the flat, and enlarges to its own screen.** Roborock
  sends a picture of the robot's whole coordinate space, in which a flat fills a
  corner, so fitting the whole canvas leaves the floor plan a stamp in the
  middle of a 360-pixel box. The card measures where anything is actually drawn
  and hands that to `object-view-box`: same box, same layout, a plan several
  times larger. `map_fit: picture` shows the file as it comes.

  Enlarging is the other half of it. Pinching the map where it sits needs
  `touch-action: none`, and that swallows the vertical swipe the dashboard
  scrolls with. The map is the tallest thing on the card, so that left a phone
  a few pixels beside it to scroll on. The magnifier in its corner opens the
  picture full-screen instead, and the pinching, dragging and double-tapping
  happens there, where nothing is behind it to scroll. A tap on the map opens
  that same view: more-info on an `image` entity is the picture again with a
  history graph under it, which answers no question anyone had about a floor
  plan. `map_tap_action` overrides it, down to `none`.

  **The dock is a second device.** Roborock registers it separately, with
  `via_device_id` and `parent_device_id` both null, tied to the vacuum only by
  the identifier `roborock:<duid>_dock`. Discovery walks it too. Without that the
  card loses the water tanks, dust emptying, mop washing, the dock's own error
  and the child lock — everything the station knows about itself.

  It is **not tied to Roborock.** Entities are matched on the registry's
  translation key first, the entity id second, a device class third, so a vendor
  that names things differently still lands in the right blocks; and every one of
  them can be overridden in the editor when the guess is wrong.

- **A new card: `m3-vacuum-maintenance-card`.** The other half of a robot
  vacuum: filters, brushes, sensors and the mop, each with the life the vendor
  thinks it has left and a bar that goes amber before anything is urgent. Dock
  counters, cleaning totals and the station's own consumables sit alongside,
  because they are the same kind of question.

  **And reminders for the chores nothing counts.** "Change the mop every three
  runs" is not a sensor — no integration tracks it, and the vacuum has no idea
  it happened. Give the card a number of runs or hours and it works out when the
  job is due, shows it as a chip on the card, and can be ticked off there — not
  only once it has come due, because a mop changed after two of its three runs
  still wants the count to start again.

  Ticking off needs somewhere to write "changed it today", and that is an
  `input_number`. Rather than send anyone to Helpers to make one with a range
  they have to guess at, **the reminder's editor creates it**: the helper is
  made, filled in, and set to today's meter reading — which is the value that
  must not be left at zero, or a vacuum with four hundred runs behind it reports
  the mop three hundred and ninety-seven runs overdue.

  **`show_reset` puts a reset button on every part row**, behind a confirmation,
  because the counter will read "new part" whether or not one was fitted. Home
  Assistant ships Roborock's consumable resets disabled, and a disabled entity
  is not in the frontend's registry at all, so the card cannot tell that from a
  vendor having none: either way there is nothing to press, and the icon is
  greyed with the reason on it rather than left out.

  Both cards can build **real Home Assistant automations from the editor** — a
  part below its warning threshold, a reminder coming due, an error on the
  vacuum or on its dock — instead of leaving the reader to wire that up
  themselves.

- **A new card: `m3-printer-card`.** A 3D printer spends most of its life idle,
  and a dashboard built from one tile per sensor spends most of its life saying
  "unavailable" sixteen times. Here the state decides what is drawn: a printing
  machine shows its job, progress, layer count and temperatures; an idle one
  drops all of that; an offline one shows almost nothing.

  **Except the socket.** Accessories — the plug it hangs on, an AMS heater, a
  filament dryer — live in the details block, and that block stays lit while
  everything else dims. Every other control is hidden when the machine is
  unreachable because nothing sent would arrive; the socket is how it comes
  back, and dimming it would make the one thing that still works look like the
  things that do not.

  **`state_map` is why it is not a Bambu card.** Bambu reports a stage with
  eighty values, OctoPrint `Printing`/`Operational`, Moonraker Klipper's
  vocabulary, Prusa Connect something else again. The card resolves a status in
  three passes — your own map first, then a table of values seen in the wild,
  then substring rules — and anything nothing recognises reads as *idle*, never
  as an error. A vague status line is better than a red frame around a healthy
  machine.

  **The camera is a still, not a stream,** and says so on the badge. A printer's
  camera runs on the printer's own CPU and bandwidth, and a dashboard left open
  on a wall tablet would hold a stream open for hours. It refreshes every ten
  seconds and only while the card is on screen; a layer takes longer than that
  anyway. `camera_live: true` opts in.

  **AMS trays read either shape.** Some integrations publish three entities per
  tray; Bambu publishes one whose attributes carry the type, the colour and how
  much is left. Both work, and a spool that cannot report its level shows no bar
  rather than an empty one.

  **Pause, resume and stop work without configuration**, pressing the button
  entities the integration publishes — and deliberately never an emergency stop,
  which a lookup matching on the last word of `emergency_stop` would otherwise
  have taken for the job's stop. **It folds the way the vacuum cards do**, from a
  chevron at the end of the header, with `collapse_blocks` choosing what goes.
  While the printer is offline the details never fold: the socket is in there.

- **A compact mode for the light card**, via `compact: true`. It drops the power
  button and makes the header icon the toggle instead — the split the native
  tile card makes, where the icon is the control and the rest of the header
  opens more-info.

  The point is horizontal room. The power button and the icon are two lit-up
  things at opposite ends of a header already carrying a name and a subtitle,
  and in a two-column grid that is the width the name loses first. The swatch
  already tints with the light's state, so it reads as the control it has
  become without anything else being added. Everything else is unchanged.

  `renderCardHeader` grew an optional `onIconClick` for this, so any card can
  give its icon its own action; without one the swatch stays decoration and the
  whole header runs `onClick`, exactly as before.

- **Jinja2 templates in every card's own string fields.** A field containing
  `{{` or `{%` — a name, an icon, a colour, whatever that card reads out of its
  config — is now subscribed over Home Assistant's `render_template` websocket
  and pushed a new value whenever anything it reads changes. Until now a card
  could show a fixed string or one entity's raw state and nothing else, so a
  composed label meant a template-sensor helper in `configuration.yaml` for
  every card that wanted one, and a dashboard moved over from mushroom lost
  every templated label, icon and colour it had.

  Templates inside a **nested** card config — `cards:`, a popup action's
  content, a mushroom card in a slot — are deliberately left alone and handed
  to that card verbatim. It renders them itself, and it renders them live;
  resolving them here would freeze the field at whatever it said when the outer
  card was configured. The walk stops at any nested object carrying its own
  `type`.

  Nothing changes for a card that uses no templates, and it costs nothing: no
  walk, no subscription, no copy of its config. The nav card keeps its own
  per-entry templates, including the boolean `hidden` / `disabled` fields.

- **The room card's header can run an action**, via a card-level `tap_action`.
  Until now the header either folded the card or did nothing, and the only
  action the card offered was `detail_path` on a long press of a category tile
  — so a room card on an overview had no way to be the door into that room's
  own view. `tap_action` takes the standard Home Assistant action config and
  goes through the same handler the heading and status cards use, so
  `navigate` and `url` behave as they do elsewhere, and `perform-action` does
  too when it names its own `target`. `more-info` and `toggle` cannot work
  here: a room is an area, not an entity, so there is no implied target to
  hand them, and both do nothing without one.

  A tap cannot both fold the card and open a view, so a configured
  `tap_action` takes the header over from the fold and the chevron goes with
  it — it promises a fold the header no longer performs. Everything else about
  `collapsible` is untouched: the stored state is still read and applied, so
  `collapse_state_entity` and an automation can still fold a card whose header
  navigates. Leaving `tap_action` unset changes nothing at all.

  ```yaml
  type: custom:m3-room-card
  area: living_room
  tap_action:
    action: navigate
    navigation_path: /lovelace/living-room
  ```

- **The presence card's tap is configurable**, via a card-level `tap_action`.
  A tap on a person was hardcoded to more-info, so a card meant to be the way
  into a person's own dashboard view could not be one. `tap_action` takes the
  standard Home Assistant action config, sits alongside the `hold_action` the
  card already had, and targets the person actually tapped — `more-info`,
  `toggle` and a service call that names no target of its own all land on that
  row's `entity_id`. Unset, a tap opens more-info exactly as before.

  ```yaml
  type: custom:m3-presence-card
  tap_action:
    action: navigate
    navigation_path: /lovelace/people
  ```

- **`tap_action` and `hold_action` are in the presence card's editor**, under
  a new Interactions section. `hold_action` had been in the config all along
  with no field to set it from, so it was YAML-only.

- **`show_color_temp` for the light card.** The colour temperature row appeared
  on every light that reports `color_temp`, and nothing could take it away —
  `color_temp_style` only chooses between the three presets and the continuous
  slider, it does not hide the row. On a view carrying dozens of light cards
  that row is height on every one of them, paid for by people who only ever
  drag the brightness. `show_color_temp: false` leaves it out. It defaults to
  `true`, so existing dashboards look exactly as they did, and it only ever
  removes the row — a light without colour temperature support still never
  shows one. In the editor the switch sits at the top of the **Colour
  temperature** section, with the style and preset fields below it; they are
  hidden while it is off, since they have nothing left to describe.

- **A new card: `m3-appliance-card`.** A dashboard full of appliances — washing
  machine, dryer, oven, fridge, coffee machine, litter robot, printer, NAS —
  had no card for "an appliance". The progress card draws a running programme
  and offers no controls; the status card is a grid of readings; the humidifier
  card has exactly the right anatomy and is locked to `humidifier` entities. So
  every appliance was a hand-built stack of generic cards, rebuilt from scratch
  for the next one.

  This is the humidifier card's anatomy with nothing assumed about what is
  behind it: a header with a squircle icon and a status line, then five
  optional blocks — a progress bar, labelled sliders for `number` entities,
  rows of pills for `select` entities, action buttons, and status chips. A
  block whose entities are not configured is not drawn, so the same card is a
  washing machine with a progress bar and two buttons, an oven with a
  temperature slider and two programme rows, or a fridge with nothing but three
  chips.

  The status line runs on the status card's own rule shape — `value` / `regex`
  / `above` / `below` plus `label`, `icon`, `color`, first match wins, a rule
  with no condition as the catch-all — and a matched rule sets the card's
  accent, so the whole card follows the machine. Chips take the same rules of
  their own. Buttons with no `tap_action` get the one their domain implies, the
  same mapping the button card uses; everything a button, chip or header does
  goes through the shared action handler, so `confirmation` is asked for and
  `navigate` / `url` / `perform-action` behave as they do everywhere else.
  Sliders read the entity's own `min` / `max` / `step`, option rows read its
  `options` and accept a per-option icon map and an allow-list, and a remaining
  time is read whether the integration publishes minutes, seconds, `1:24:00`,
  or an absolute completion timestamp.

  ```yaml
  type: custom:m3-appliance-card
  entity: sensor.washer_machine_state
  name: Washing machine
  states:
    - { value: run, label: Washing, color: green }
    - { label: Ready, color: grey }
  progress:
    percentage_entity: sensor.washer_progress_percent
    remaining_entity: sensor.washer_completion_time
  buttons:
    - { entity: button.washer_start, name: Start, icon: mdi:play, color: green }

- **`source: synology_dsm` for the NAS card.** Discovery filtered the entity
  registry for `glances` or `systemmonitor` and nothing else, so for the many
  people whose NAS is a Synology — running Home Assistant's built-in
  **Synology DSM** integration and no Glances container at all — the card found
  no entities and rendered its empty state. Synology is now a third source, and
  it is only that: the same discovery shape, the same sections, the same
  `disk_warn` / `disk_critical` / `temp_warn` / `temp_critical` handling, the
  same rendering. Nothing about the card's design changed, and the Glances and
  System Monitor mappings are untouched.

  Entities are matched by `translation_key` exactly as before —
  `volume_percentage_used`, `volume_size_used`, `volume_size_total` and
  `volume_status` for the volume rows, `cpu_total_load`, `memory_real_usage`,
  `disk_temp`, `network_down` / `network_up` for the tiles. DSM's uptime sensor
  carries no `translation_key`, so it is found through its `unique_id` the way
  System Monitor's `last_boot` already was.

  **A Synology volume has a name, not a mount point.** Glances reports a path;
  DSM reports a volume id, so `exclude_mounts`, `mount_names` and
  `disks[].mount` take `volume_1` / `volume_2` there, and the card shows
  "Volume 1" unless `mount_names` says otherwise. Sections the NAS does not
  report — there is no free-space sensor, and `volume_size_total` ships
  disabled — simply do not render rather than showing a zero. A volume whose
  `volume_status` reads `crashed`, `degraded` or `attention` takes the
  critical/warning colour on its own row whatever its fill level says.

  ```yaml
  type: custom:m3-nas-card
  source: synology_dsm
  mount_names:
    volume_1: Media
- **A new card: M3 Search Card** (`custom:m3-search-card`). A Material 3 search
  bar that sits on the dashboard itself and opens Home Assistant's own quick
  bar — the entity search by default, the command palette with
  `mode: command` — plus an optional trailing Assist button. It reads no
  entity and needs no configuration at all: `type: custom:m3-search-card` is a
  working card.

  The gap it fills is that Home Assistant's only search entry point is in the
  header, and the header's search button is not rendered at all on a narrow
  screen. On a phone or a wall tablet there is no way to reach the entity
  search from a dashboard except by keyboard, which those devices do not have.
  The header's Assist button goes the same way, which is why this card can
  carry one.

  It opens the dialog by replaying Home Assistant's own keyboard shortcut
  rather than by firing `show-dialog`, and that is not a shortcut of its own
  taking: `ha-quick-bar` is code-split out of the frontend's main bundle, and
  the only thing that pulls it in is the frontend's own caller, which hands the
  dialog manager an `import()` callback alongside the tag. A card loaded as its
  own Lovelace resource cannot name that module path, so a bare `show-dialog`
  lands on a custom element that was never defined and fails with "Unknown
  dialog type loaded". Replaying the key hands the lazy import back to the
  handler that owns it, and leaves the card depending on a shortcut that is
  user-visible and listed in Home Assistant's own `Shift+?` dialog rather than
  on an internal module path.

  Everything that can take those shortcuts away is checked rather than assumed,
  because a control that silently does nothing is worse than one that is not
  drawn: the per-user "keyboard shortcuts" profile switch (the bar dims and
  says so), the `conversation` integration Assist needs (no integration, no
  Assist button), and the fact that the command palette is registered for
  admins only (a non-admin gets the entity search, which is at least a search).

  ```yaml
  type: custom:m3-search-card
  ```

- **The appliance card gets its own popup**, via `popup`. The card is a summary
  — a state, a progress bar, a few buttons. The full set of controls (every
  programme, every option, the history) does not belong on a dashboard tile, but
  it does belong one tap away, and `popup` is that: a `title`, a `size` of
  `normal`/`wide`/`fullscreen`, and any Lovelace card as `content`.

  A card with a popup configured opens it on tap, so the common case needs no
  `tap_action`; an explicit one still wins. `[[entity_id]]` and `[[name]]` in
  the content resolve to that card's, so one popup body can be reused across
  several appliances. An `action: popup` on a card with no `popup` falls back to
  more-info rather than opening an empty dialog.

- **Per-person popups on the presence card**, via `person_popups`. `tap_action`
  is card-level — one setting for the whole grid — so it could send everybody
  to the same place but never each person to their own. `person_popups` maps an
  `entity_id` to a popup holding any Lovelace card, with an optional `title` and
  a `size` of `normal`, `wide` or `fullscreen`.

  A person listed there opens their popup on tap, so the common case needs no
  `tap_action` at all; requiring one alongside the popup would be a second thing
  to remember that could only ever be set one way. Everyone else keeps the
  more-info a tap has always opened, so adding a popup for one person changes
  nothing for the others. An explicit `tap_action` still wins, which is how the
  popup goes on the long press instead (`hold_action: {action: popup}`).

  `[[entity_id]]` and `[[name]]` in the content are substituted with the tapped
  person's, the same placeholders the other cards' popups use. An `action: popup`
  on someone with no popup configured falls back to their more-info rather than
  opening an empty dialog.

  The card moves from `handleAction` to `runHaAction` to get the `popup` kind;
  the branches the two share behave identically, so no other action changes.

### Changed

- **The aquarium card's schedule bar is rebuilt in the Expressive shape.** It
  was an SVG that drew the day as one filled strip; it is now the same geometry
  as the suite's discrete slider — thick track, real gaps either side of each
  handle, stop indicators — so the aquarium's day and the vacuum's suction scale
  read as the same control rather than two designs that happen to sit in one
  suite. The gap is cut with `mask-image` instead of a second background, which
  is what lets it stay a gap over a gradient.

- **A chip button for a stateless domain no longer prints a state.** A scene, a
  script or a button has no state worth showing — `scene.abend` reads as a
  timestamp, `script.x` as "off" — and the chip spent a line on it anyway.
  Those domains now hide it by default; `show_state: true` brings it back for
  anyone who wants the timestamp.

- **The vacuum cards use the suite's own header and fold chevron.** Both were
  hand-rolled copies: a header that was nearly `renderCardHeader` and a chevron
  that was nearly the heading card's. Nearly is how a suite stops looking like
  one thing. The chevron moved into `shared/fold-arrow.ts` — a 26px tinted
  square that becomes a circle when the card is folded — so the next card that
  folds inherits it instead of drawing a fourth version.

- **The shared popup chrome takes an optional title and size.** It was a bare
  close-button strip at one fixed width, which is all the popups that existed
  needed. With a title it becomes a real header row, and `wide`/`fullscreen`
  widen it. Both are opt-in: a caller that passes neither renders exactly as
  before.

- **The presence card's `hold_action` now runs through the shared action
  handler**, like every other card's. It used to implement `navigate` and `url`
  itself and silently ignore the rest, so a `hold_action` of `more-info`,
  `toggle` or `perform-action` did nothing — and nothing said so, since the
  editor offered no field for it. Those now work, `confirmation` is honoured,
  and the two kinds that already worked are unchanged.

- **The status rule matcher and the domain → default-action mapping are shared
  helpers now.** Both were private methods — the matcher on the status card,
  the action mapping on the button card — and the appliance card needs exactly
  the same answers from both. They moved to `src/shared/state-rules.ts` and
  `src/shared/entity-actions.ts` unchanged, with tests, and their original
  owners call them rather than keeping a second copy that could drift. No
  behaviour change on either card.

- **The NAS card's notification setup resolves its volumes through the card's
  own discovery.** The editor looked for Glances volume sensors specifically,
  so on an **m3-system-card** the "volume full" trigger found nothing to watch
  and the automation was built without it. It now uses whichever source the
  card uses, which also means the Glances volume list finally honours
  `config_entry_id` on a dashboard with more than one NAS.

### Fixed

- **A thermostat in heat/cool showed one number or none.** In Auto a climate
  entity holds `target_temp_low` and `target_temp_high` and no `temperature` at
  all. Both climate cards read `temperature`: the mini showed nothing, and the
  full card fell back to `target_temp_high` — worse than nothing, because it
  looks like a single setpoint and is silently the top of a band, with the plus
  and minus moving only that end of it.

  Both now read the target as a band when the entity has one, and the
  attributes decide rather than the mode. The full card stacks its own stepper
  row twice, *heat to* above *cool above*; the mini prints both numbers where
  the single one used to sit and lets its one pair of buttons act on whichever
  is lit, because two spinboxes at that width would leave each number about
  thirty pixels. The bounds stop a step short of each other — heating to 21
  while cooling to 21 asks a thermostat to do both at once — and both are
  always sent, since `climate.set_temperature` reads an omitted bound as "no
  opinion" and several integrations then reset it. A single-setpoint thermostat
  renders exactly as before. Reported in #21 and #22.

- **A chip button with no `tap_action` opened more-info instead of acting.**
  `runHaAction` falls back to more-info when the config says nothing, and the
  chip row was the one place that never asked `defaultEntityAction` first — so a
  chip pointing at a script opened a dialog with a Press button in it rather
  than running the script. That module's own comment had already named the
  symptom: "a `button.` entity that opens a dialog instead of pressing is a card
  that appears not to work."

- **Closing a dialog moved the page by the height of the card that opened it.**
  The focus anchor added earlier in this release parks focus on the *card*, and
  a dialog hands focus back on close with the browser scrolling it into view. On
  a phone a vacuum card is most of the screen and its chips sit at the bottom,
  so closing a dialog opened from one scrolled the card's top edge into view and
  landed the reader on a different card. The anchor now aims at the element the
  pointer actually went down on, and falls back to the card when there is none.

- **Closing a dialog threw the dashboard back up the page.** Open a card's
  details, close them, and the view scrolled — on the test dashboard, 4,318px
  up to a light card three sections higher. A dialog hands focus back on close
  to whatever had it when it opened, and the browser scrolls that element into
  view. On a phone a tap on a card's header does not move focus, so focus was
  still wherever it had last been left: a slider tapped minutes earlier.

  The card that opens a dialog now takes focus first, without scrolling, so the
  dialog returns focus to where the user already is. It is one capture listener
  for every more-info an `m3-` card fires — 32 cards — and the same step before
  the suite's own `<dialog>`s. Focus already inside the card is left alone: a
  keyboard user who pressed Enter on a control gets focus back on that control.
  Home Assistant's own cards on the same dashboard are not touched.

## [2.3.2]

Editor tidying for the nav card, following 2.3.1.

### Fixed

- **The round button's section still appeared on a pull-up sheet.** 2.3.1 stopped
  the card drawing one there — a sheet has a drawer instead — but the editor went
  on offering it, headed "Round button's menu" on a variant that has no round
  button. Editor and card agree again: only the floating bar has one. A sheet's
  menu entries fold into the drawer's own tiles, where they can be renamed and
  reordered; they were already drawn there, but lived in a part of the config the
  editor no longer showed.

### Changed

- **The round button and its menu moved from Appearance to Entries**, directly
  under the list. They hold the same kind of thing the bar does, and moving a
  page from the bar into the menu or back meant working across two panels.

### Behoben

- **Der Abschnitt des runden Knopfes erschien weiterhin beim Pull-up-Sheet.**
  Seit 2.3.1 zeichnet die Karte dort keinen mehr — ein Sheet hat stattdessen
  eine Schublade —, der Editor bot ihn aber weiter an, überschrieben mit „Menü
  des runden Knopfes" bei einer Variante ohne runden Knopf. Editor und Karte
  sind wieder einer Meinung: nur die schwebende Leiste hat einen. Die
  Menüeinträge eines Sheets gehen in die Kacheln der Schublade über, wo sie sich
  umbenennen und umsortieren lassen — gezeichnet wurden sie dort ohnehin schon,
  sie steckten nur in einem Teil der Konfiguration, den der Editor nicht mehr
  anzeigte.

### Geändert

- **Der runde Knopf und sein Menü sind von „Darstellung" zu „Einträge"
  gewandert**, direkt unter die Liste. Sie enthalten dieselbe Art von Dingen wie
  die Leiste, und eine Seite von der Leiste ins Menü zu schieben oder zurück
  hieß bisher, zwischen zwei Bereichen zu wechseln.

## [2.3.1]

A hotfix for the nav card. Everything here was found within hours of 2.3.0
by someone building their first navigation bar, and every one of it sat in
the way of doing exactly that.

### Fixed

- **The drawer stopped responding after the editor was saved.** A pull-up
  sheet would not open — by tap or by drag — until the page was reloaded.
  Saving re-renders the card and Lit hands the drawer fresh elements, but the
  gesture kept its listeners on the discarded ones, and the code that wires
  them up returned early because a gesture object already existed. Events
  arrived at nodes nobody was listening to. It now compares the grip it is
  bound to against the one on screen, and rebinds when they differ.

- **The target page had to be typed from memory.** Every entry meant recalling
  a path like `/lovelace/garten`. It is a list of this dashboard's own views
  now, labelled "Energie — /lovelace/energie", at all four places a path is
  asked for — entries, submenu entries, drawer tiles, action-menu entries. A
  path the list cannot know is still typeable. Choosing one also fills in the
  name and icon from that view, leaving anything already written alone.

- **The round action button appeared on variants that have no place for it.**
  It is a companion to a detached pill. On `header` and `footer`, which span a
  screen edge, and on `segmented`, which runs in the content flow, it read as a
  stray dot that had fallen off the bar. Those three no longer draw one and the
  editor stops offering it; what it would have held becomes ordinary entries at
  the end of the bar, which already scrolls rather than clipping. On `sheet` the
  entries go into the drawer instead, which is what the drawer is for.

- **The pull-up sheet spanned the whole screen.** Shut it hugged its entries;
  pulled up it snapped to the full width, which on a wide monitor spread its
  tiles across the glass and read as a different object from the one just
  tapped. It keeps the bar's width now, open or shut.

- **A docked bar spilled out of its frame in the editor.** There the bar is
  drawn in the flow, inside a frame the dashboard column sizes — eight entries
  are wider than that, and the bar simply ran out past the dashed edge. It
  scrolls inside the frame, as it already does on screen.

### Changed

- **A new nav card starts as a floating bar with its labels beside the icons**,
  rather than docked with them underneath — the shape a phone's own navigation
  uses. Only what a newly added card starts with changed; an existing card that
  never named a style still falls back to `footer`, so nothing moves on a
  dashboard that was already set up.

- **Every card's reference section folds behind a summary in the README**, not
  only the three adopted in 2.3.0. Each card keeps its description and its
  screenshot visible; the YAML, the sub-sections and the options table collapse.
  Those three cards were also missing from the card index entirely.

### Behoben

- **Die Schublade reagierte nach dem Speichern des Editors nicht mehr.** Ein
  Pull-up-Sheet ließ sich weder antippen noch hochziehen, bis die Seite neu
  geladen wurde. Beim Speichern zeichnet Lit die Karte neu und gibt der
  Schublade frische Elemente; die Geste behielt ihre Lauscher auf den
  weggeworfenen, und die Stelle, die sie anhängt, stieg vorzeitig aus, weil ja
  schon eine Geste existierte. Die Ereignisse kamen bei Knoten an, an denen
  niemand horchte. Die Karte vergleicht jetzt den Griff, an dem sie hängt, mit
  dem gerade gezeichneten, und bindet sich bei Abweichung neu.

- **Die Zielseite musste aus dem Gedächtnis getippt werden.** Jeder Eintrag
  hieß, einen Pfad wie `/lovelace/garten` zu erinnern. Jetzt ist es eine Liste
  der Ansichten dieses Dashboards, beschriftet als „Energie —
  /lovelace/energie", an allen vier Stellen, an denen ein Pfad gefragt wird —
  Einträge, Untermenü, Schubladen-Kacheln, Aktionsmenü. Ein Pfad, den die Liste
  nicht kennen kann, lässt sich weiterhin eintippen. Die Auswahl füllt zudem
  Beschriftung und Icon aus der Ansicht, ohne bereits Geschriebenes anzutasten.

- **Der runde Aktionsknopf erschien bei Varianten, die keinen Platz dafür
  haben.** Er ist der Begleiter einer freistehenden Pille. Bei `header` und
  `footer`, die an einer Bildschirmkante liegen, und bei `segmented`, das im
  Fluss der Seite steht, wirkte er wie ein Punkt, der von der Leiste abgefallen
  ist. Diese drei zeichnen ihn nicht mehr, und der Editor bietet ihn dort nicht
  an; was er enthalten hätte, wird zu normalen Einträgen am Ende der Leiste,
  die bei Überlauf ohnehin scrollt. Beim `sheet` wandern die Einträge
  stattdessen in die Schublade — wofür sie da ist.

- **Das Pull-up-Sheet spannte über den ganzen Bildschirm.** Zugeklappt
  schmiegte es sich an seine Einträge, hochgezogen sprang es auf die volle
  Breite und verteilte seine Kacheln auf einem breiten Monitor über die ganze
  Fläche — als wäre es ein anderes Ding als das eben angetippte. Es behält
  jetzt die Breite der Leiste, auf wie zu.

- **Eine angedockte Leiste lief im Editor aus ihrem Rahmen.** Dort wird sie im
  Fluss gezeichnet, in einem Rahmen, dessen Breite die Dashboard-Spalte
  bestimmt — acht Einträge sind breiter als das, und die Leiste lief schlicht
  über die gestrichelte Kante hinaus. Sie scrollt jetzt innerhalb des Rahmens,
  so wie sie es am Bildschirm längst tut.

### Geändert

- **Eine neu eingefügte Nav-Karte startet als schwebende Leiste mit den
  Beschriftungen neben den Icons** statt angedockt mit Text darunter — die
  Form, die die Navigation eines Telefons selbst verwendet. Geändert hat sich
  nur, womit eine **neue** Karte beginnt; eine bestehende ohne ausdrückliche
  Variante fällt weiterhin auf `footer` zurück, damit auf einem eingerichteten
  Dashboard nichts verrutscht.

- **Im README klappt der Referenzteil jeder Karte hinter eine Zusammenfassung**,
  nicht nur bei den drei aus 2.3.0 übernommenen. Beschreibung und Screenshot
  bleiben sichtbar; YAML, Unterabschnitte und Optionstabelle klappen weg. Jene
  drei Karten fehlten außerdem vollständig im Kartenverzeichnis.

## [2.3.0]

### Added

- **Three cards from the fork** (`m3-lights-overview-card`,
  `m3-chip-buttons-card`, `m3-group-card`), built by
  [UHaFnir](https://github.com/UHaFnir/m3-cards) and adopted here with the
  suite's own conventions applied.

  **Lights Overview** groups every `light.*` entity by Home Assistant area and
  gives each room a tile that switches it — or, in `view: entities`, drops the
  grouping and lists the lights themselves, optionally with the ones that are
  on sorted first. Two independent filters decide what a room *shows* and what
  a tap actually *switches*, so a room can display a light it does not toggle.
  `group_handling` drops one side of a `light.group` and its members, so a
  group and the lights inside it are not counted twice. A tap can open a popup
  scoped to that one room instead of HA's more-info dialog.

  **Chip Buttons** is a row of compact pills, each bound to an entity, that
  wraps rather than scrolls. A chip can show its state, take its colour from
  the entity's own state colour, hold a static colour regardless of state, or
  be marked read-only so it renders as a label rather than a button.

  **Group Card** puts several cards in one surface with a shared background and
  corner radius, so a set of related cards reads as one block instead of as
  separate tiles with gaps between them.

- **Weather card: the header and the chart switch independently.**
  `show_current` and `show_chart` were one decision before; a card can now be
  just the current conditions, just the forecast chart, or both. The hourly
  strip gained `show_hourly_icons`, `show_hourly_temperatures`,
  `show_hour_labels` and a `show_temp_axis`, and it now thins its labels to a
  round stride — every 2nd, 3rd, 4th hour — rather than crowding them when the
  card is narrow. Also from UHaFnir's fork.

- **M3 Nav Card** (`m3-nav-card`) — the headline of this release: a navigation
  bar for the dashboard, in five variants: `header` and `footer` dock to an
  edge, `segmented` is an inline pill group that scrolls with the page,
  `floating` detaches into a rounded bar, and `sheet` adds a drawer that pulls
  up over the view. The four docked variants take no row of the grid: their
  slot collapses and they position themselves against the screen.

  Configurable to the level of the community's Navbar Card, in this suite's own
  design language: per-entry badges (a template, an entity's state, or a count
  of entities that are on — hidden automatically at 0/off/empty/unavailable),
  popup submenus that grow out of the button that opened them, tap/hold/
  double-tap actions with Home Assistant's haptic event, and separate desktop
  and mobile layouts.

  The desktop/mobile switch measures the card's **own** box through a
  ResizeObserver rather than the window through a media query: a card in a
  narrow column on a wide screen is narrow, and a media query would get that
  wrong.

  `name`, `icon`, `color`, `hidden`, `disabled` and the badge accept Jinja2 and
  subscribe to it — Home Assistant pushes a new value whenever anything the
  template reads changes. Only fields that actually contain `{{` or `{%` open a
  subscription, and identical templates share one.

  The sheet is dragged, and the interesting part is not the drag but the
  conflict with the content scrolling inside it: the content scrolls normally,
  and the sheet only takes over when the content is already at the top and the
  finger is going down. A release goes to the nearest snap point unless it was a
  flick, which goes the way it was thrown whatever position the sheet was in.
  In edit mode the sheet renders inline and pinned open, because a drawer docked
  to the screen covers the card the editor is trying to show, and only the first
  sheet on a view docks itself.

  `preload_views` is accepted and stored but does nothing: Home Assistant gives
  a custom card no way to warm another view, and the only workaround would
  flicker and leave a bogus history entry. Kept as a reserved key so a future
  version can implement it without a breaking config change. Card-wide
  visibility by user, device or screen size is likewise **not** reimplemented —
  Home Assistant's own `visibility` feature already does that for every card,
  and the card's `hidden` is scoped to what only a template can answer.

- **Calendar and room cards: the panel that opens over them was see-through on
  a glass theme.** Reported against the calendar card's event details, where the
  agenda rows read straight through the title and the buttons. Both panels took
  their background from the theme's card colour, which is the right source for a
  card and the wrong one for something laid over it: a glass theme makes that
  colour translucent deliberately. The colour is still used, now painted over an
  opaque base, so the panel matches the theme and hides what is behind it. The
  cards' own surfaces are untouched — a card is supposed to let the wallpaper
  through.

- **Cost card: the projected bars shot off the top of the card when the month
  was changed.** For one frame the elapsed-day count already belonged to the new
  period while the total still belonged to the old one, so the daily average —
  one month's total over the other month's days — came out several times too
  large. That average is what the dashed future bars are drawn with, and it was
  the one value the scale did not take into account: the maximum was over the
  recorded days alone. The bars ran up over the amount and the comparison chip
  until the next render corrected them. The average is now part of the scale,
  and a bar's height is clamped to the chart on top of that. The row itself
  cannot clip, because the value bubble deliberately sits above it.

- **Nav card: a tap outside an open drawer shuts it.** Every sheet behaves this
  way and this one did not: the only way back was the grip or a drag. It is a
  surface of its own rather than a listener on the document, because the tap has
  to be consumed — left to reach the page, one tap outside would shut the drawer
  *and* press whatever was under it, switching something on for someone who was
  only putting the drawer away. The surface is invisible: a dimmed scrim is the
  other honest answer, but it changes what the dashboard looks like the moment
  the drawer opens, and that was not asked for. Edit mode keeps its drawer open
  and gets no surface, or the editor would be covered by the card it is editing.

- **Nav card: a new card arrives filled in from the dashboard it landed on.**
  It used to start with two invented entries pointing at views that may not
  exist, which is a worse start than an empty one: the reader has to work out
  what the shape means before replacing it. The views are in the dashboard's own
  config, so the card offers them — the first three as entries, the next five
  behind the round button, the arrangement a bar with more pages than fit ends
  up in anyway. Subviews are left out, since they are reached from another view
  rather than from the tab strip, and a first view with no path of its own is
  addressed by its index, the way a hand-written bar does it. It is a suggestion
  and nothing else: the entries become ordinary config on the spot, and nothing
  reads the dashboard again unless "Import views" is pressed.

- **Nav card: the default colour follows the theme.** It was a fixed blue from
  the suite's palette, which under a Material You theme made the bar the one
  thing on the dashboard not wearing the colour generated from the wallpaper.
  Navigation is the frame around everything else and has no hue of its own to
  argue for, so it defaults to `primary` now, like the button card.
  `accent_color` and per-entry `color` are unchanged.

- **Nav card: `page_transition_ms`** — how long that cross-fade runs, defaulting
  to 180ms rather than the browser's 250ms, which reads as slow for a change the
  reader just asked for. Written as a single style element on the document,
  because the pseudo-elements a view transition animates live on the root and
  cannot be reached from a shadow root.

- **Nav card: `page_transition: up`** — Material's fade-through, and the setting
  worth having. A plain cross-fade between two pages that share a wallpaper and
  a navigation bar is invisible: the pages look the same while they dissolve
  into each other, so the change still reads as a jump however long it takes.
  The old page leaves first and the new one rises a little into place, which is
  what makes the change legible at all.

- **Nav card: `page_transition`** — cross-fades the whole page when a navigation
  starts from the bar. The card cannot animate Home Assistant's view swap from
  the outside, but it is what starts the swap, and a view transition wraps
  whatever the DOM does inside its callback. Only navigations get it, and a
  browser without view transitions changes page exactly as before.

- **Nav card: `marker_motion`** — `slide` moves a single shape between entries
  instead of fading one out and another in. Arriving on a page never slides:
  the marker is simply already where it belongs.

- **Nav card: `pill_size`** — scales the marker around the active entry on its
  own. The variants mark different boxes, so the same number works on both: the
  shape around the icon in the stacked variants, the whole entry where the label
  sits beside it.

- **Nav card: `label_size`**, and a bigger default for a label beside the icon.
  11px is what Material gives a label stacked under an icon, where it is the
  secondary half of the pair; set next to a 22px glyph it read as a caption
  rather than the entry's name. Beside the icon the default is 14px now, and
  `label_size` overrides either.

- **Nav card: `label_position`** — whether an entry's text sits below, above,
  right or left of its icon. The two horizontal placements also move the active
  pill so it wraps icon and text together, because a pill around the icon alone
  with the label hanging outside it is not a shape anyone draws.

- **Nav card: `inactive_only`** for `label_visibility` and `icon_visibility` —
  the missing inverse of `active_only`. Together they express a bar whose
  selected page reads as text while every other page is just an icon.

- **Nav card: the action button can open a menu.** Give `action_button` a
  `menu` and tapping it raises a stack of labelled pills out of the button —
  each with its own text, icon, colour and action — while the button itself
  morphs from a circle into a rounded square showing `close_icon`. Without a
  `menu` it stays the plain shortcut it was. The entries are always in the DOM
  and shown by a class, so they fold back into the button on the way out
  instead of blinking away.

- **Nav card: `edge_distance`** — how far the bar keeps from the screen edge it
  docks to, in px, with a slider in the editor. It is added on top of the
  device's safe area rather than replacing it, so no value can push the bar
  onto a phone's gesture bar.

- **Button card: `icon_fill: solid`** — turns the active pairing inside out. The
  well takes the accent and the glyph is darkened against it, rather than a pale
  wash of the accent carrying an accent-coloured glyph. The bolder of the two,
  and the one that reads first from across a room.

- **Button card: `icon_off`** — a second icon for while the entity is off. Many
  symbols have a struck-through twin, and that reads as "not on" before any
  colour does. Falls back to `icon` when unset, which is most cards.

- **Button card: `shape_by_state`** — the outline follows the entity, the way a
  phone's quick settings do it: a capsule while it is off, the configured corner
  radius while it is on, and the icon well going from a circle to a rounded
  square alongside. Animated, and off by default. It puts the state in a second
  channel, so a glance from across the room reads the shape before the colour.
  The on-state radius defaults to 16px rather than the card's usual 28px, since
  28px on a card one grid row tall is half its height and therefore a capsule
  already — both states computed correctly and looked identical. An explicit
  `radius` still wins.

- **Room card: `scroll_on_expand` and `scroll_duration`** — brings the card into
  view after it unfolds. A collapsed card near the bottom of a view opens
  downwards, past the edge of the screen, so the thing you just asked to see is
  the thing you cannot see. It moves by the least it can, not at all when the
  card is already fully visible, and it leaves room for anything docked over the
  bottom of the window — a navigation bar from this suite included, found
  wherever in the shadow DOM it happens to live. `scroll_duration` sets how long
  that takes; the default of 240 ms is deliberately shorter than the browser's
  own smooth scroll, which picks its pace from the distance and reads as the
  page taking its time about a tap it has already answered.

- **Room card: `collapse_memory`** — how long a fold is remembered. It was
  always kept on the device, so a card left open stayed open for good; that
  suits a dashboard someone arranged once and gets in the way of one that should
  open on its overview every time. `session` keeps the fold only while the app
  is running: it still follows you around the dashboard, and the next start
  finds every card folded again. A configured `collapse_state_entity` still
  wins, since a helper is a deliberate answer to the same question.

- **Room card: `door_entities`** — contacts counted apart from the windows, with
  a chip of their own. A door standing open and a window standing open are
  different facts, and a room card that adds them together answers neither. It
  has to be an explicit list because Home Assistant labels almost every contact
  sensor `door` whatever it is fitted to, so the distinction cannot be
  discovered. An entity listed here never counts in the window chip as well.

- **Room card: `power_entities`** — several power sensors added together, chosen
  from an entity picker in the editor. A room's consumption is usually the sum
  of its plugs, and the card could previously only name one sensor: discovery
  picked the first in the area, which in a hallway holding a mains channel meant
  a chip reporting the whole phase as if it were that room. Unavailable readings
  are skipped rather than counted as zero.

- **Room card editor: each nested card opens its own editor.** Not a hand-picked
  handful of fields — the card class is asked for its editor, the same contract
  Home Assistant uses, so a nested button card offers exactly what it offers
  anywhere else: state colours, inverted colours, the lot. It follows any card
  in the suite, and cannot fall behind when one of them grows an option. The
  picker builds button, light, cover, media and compact climate cards from an
  entity; anything else added by hand gets its editor just the same.

- **Room card editor: the cards are editable in the UI.** Entities can be added
  as tiles from a picker, reordered, removed, and each one opens to its entity,
  name, icon and tap action — so a card that should open the details rather than
  switch something off by accident is a dropdown, not a YAML edit. Card types
  the picker does not create keep their order and removal controls and say they
  are edited in YAML.

- **Room card: `mode` and `cards`.** A room card can now hold Lovelace cards of
  its own. `auto` is what it has always done — discover the area's devices and
  draw a tile per category — and `manual` draws none of that, leaving the body
  to the cards you list. Either way `cards` renders inside the folding area, so
  a collapsible room card holding that room's sockets is a few lines of config
  rather than a heading card and a hand-built section.

- **Every colour field can take the theme's colour, and now says so.** A card's
  colour has always accepted `primary`, which resolves to the theme's accent —
  under Material You, the tone generated from the wallpaper. It was a token you
  had to know to type into a free-text field. Each colour row now carries a
  palette button that sets it, and shows itself as pressed while a colour is the
  theme's. One shared row, so all 36 cards gained it at once.

- **`src/shared/template-sub.ts`** — the `render_template` websocket
  subscription manager: one subscription per unique template, ref-counted and
  shared between fields, closed together when the card leaves the page. This is
  the live, pushed subscription, not the one-shot evaluator an automation uses;
  the two are easy to confuse and have different capabilities.

- **`src/shared/sheet-gesture.ts`** — pointer drag with a velocity estimate and
  snap-point resolution, plus the scroll-versus-sheet rule above. Nothing in the
  suite tracked pointer velocity before; the light card's sliders are position-
  follows-finger with no notion of a throw.

- **`src/shared/tap-hold.ts`** — tap, hold and double-tap told apart from each
  other and from a drag. `shared/actions.ts` has said since it was written that
  the next card needing this should not write a third copy; this is that module.
  The button card is deliberately left on its own copy for now — it is the
  most-used card in the suite and gains nothing from the change today.

- **`src/shared/card-helpers.ts`** — `loadCardHelpers()` / `createCardElement()`
  for hosting arbitrary Lovelace cards, with the two lifecycle rules that are
  easy to get wrong: build on a config change and never in the render path, and
  push a fresh `hass` into every nested card on every tick.

### Changed

- The suite registers **36 cards**.

### Fixed

- **Discovering cards fetched the entity registry once per card.** Each
  `discover*` helper made its own `config/entity_registry/list` call plus the
  device and area lists, so six discovering cards on one dashboard pulled the
  same 4,496-entry registry six times over the websocket, on every reconnect.
  The frontend already holds all three registries on `hass` — this file's own
  area functions have read them from there all along — so discovery now does
  too, keeping the websocket only for a frontend old enough to lack them. The
  snapshot leaves out disabled entities, which changes nothing: discovery
  starts from `hass.states`, and a disabled entity has no state.

- **Opening "Add card" ran a full-house scan nine times over.** Home Assistant
  builds a real, `hass`-wired element of every registered card type just to
  draw its preview thumbnail in the picker. For the eight auto-discovering
  cards that meant a complete entity scan each, and for the calendar card a
  live backend fetch of every configured calendar — all to fill a thumbnail.
  Those nine cards no longer offer a picker preview.

  Both fixes were found in [UHaFnir's fork](https://github.com/UHaFnir/m3-cards)
  and reimplemented here.

- **Editors: some settings showed their raw config key instead of a name.**
  The shared appearance block supplies the glass, corner-shape and per-corner
  fields, but labelling them was left to each card — and eight editors
  (calendar, clock, cover, humidifier, leak, NAS, room, waste) never mapped
  them, so `glass_background` and `radius_preset` appeared verbatim. The block
  now labels its own fields when a card offers nothing, which fixes all eight
  at once and means a new card cannot forget. A sweep of every schema field in
  all 35 editors then found five more falling through: the animation dropdown
  on the calendar and humidifier cards, an entry's colour and the badge source
  on the nav card, and a tile override's tap action on the room card. All 610
  fields now resolve to a translated label.

- **Nav card: the marker had more air above and below it than beside it.** The
  round action button sits next to the bar rather than inside it, so it never
  saw `--nav-scale` — that variable is set on the bar, and a sibling does not
  inherit from a sibling. It also counted its glass border outside its height
  while the bar counts its own inside. Both errors made the button taller than
  the bar, a stretching row passed the difference to the bar, and centring left
  the surplus as a margin above and below the marker: 9.5 px against 6.4 px at
  the sides on a scaled-down bar. The row now shares its variables, and the
  button takes its size from the row instead of naming a number — so it is a
  circle exactly as tall as the bar at any scale, and the marker sits with the
  same air on all four sides.

- **Nav card: the bar's default corner missed the capsule by a pixel.** 30 px
  against a bar 62 px tall leaves 1 px of straight edge in the middle of each
  end, and that does not read as a rounded rectangle — it reads as a capsule
  that has been squashed, which is exactly what someone comparing it against a
  reference bar sees. Scaling the bar made it worse, because the number stayed
  while the height moved. The default is now the shape rather than a
  measurement: a radius no bar can reach, which the browser clamps to half
  whatever the height turns out to be. A configured `radius` still wins — but a
  value just under half the bar's height buys the same squashed look
  deliberately.

- **Nav card editor: the page transition sat under Appearance.** What happens
  when the page changes is behaviour; only the marker's own movement is about
  how the bar looks. Its length now appears only once a transition is chosen,
  instead of asking for a number that governs nothing.

- **Nav card: the warning for a second drawer on one view was never shown.** The
  card has always rendered the second one inline rather than docking it; the
  text explaining why existed but nothing displayed it. It now appears in the
  card's edit frame, where the situation actually arises.

- **Nav card editor: the round button was filed under Behaviour.** It is a
  visible part of the bar, and someone looking for a button to add or remove
  goes to Appearance. Moved there, above the advanced panel, so it is in view
  without opening anything.

- **Nav card editor: the round button had no on/off switch.** It exists only
  when it has an icon, so adding one meant knowing to fill an icon field and
  removing it meant clearing that field again — neither of which the editor
  said anywhere. There is a switch for it now, and the button's own fields and
  its menu appear only while it is on.

- **Nav card: the plate behind an unselected entry did not match the marker.**
  With `item_background` the faint plate was always drawn on the whole entry,
  while in the stacked variants the active marker sits on the icon — so the
  quiet tiles were half again as wide as the selected one and carried a
  different corner radius. Both now sit on whichever box the variant marks.

- **Nav card: a docked bar spanned its own column, not the view.** The bar looks
  up the tree for the view's content area so it can dock without running under
  the sidebar, and gave up after twelve steps. Nearly every step crosses a
  shadow boundary — card wrapper, section, sections view, view container — so on
  a desktop the walk ran out inside the card's own grid column and took that for
  the content area: a glass panel a few hundred pixels wide, floating in the
  middle of the screen with an edge at each end.

- **Nav card: the marker on an icon-only bar was a circle.** It should be the
  same capsule the bars with labels wear, only without words under it. A circle
  is a different shape and a heavier one, and it made a compact dock look
  unrelated to the other variants.

- **Nav card: `max_width: fit` never actually capped the bar.** The cap was
  written as `min(var(--nav-max-width), 100%)`, and that variable holds the
  keyword `fit-content` — a keyword inside `min()` is invalid at computed-value
  time, so the browser threw the whole declaration away and fell back to `none`.
  The entries hugged, the bar did not: it stayed the full width with its
  contents spread across it, which is the opposite of what the option promises.
  Hugging is done with `width: fit-content` now, and the remaining cap is a real
  length. Beside a round action button the bar no longer grows to fill the row
  either.

- **Nav card: a docked bar (`header`/`footer`) shrank to its entries.** With a
  width cap the glass panel hugged the entries and left a visible edge at each
  end, mid-screen. A docked bar is now always the full width of what it docks
  to; the cap decides how far the entries spread inside it.

- **Nav card: returning to a page slid the marker off the wrong entry.** A card
  goes on rendering while it is still mounted but no longer the page you are on:
  it hears the navigation and moves its marker to the entry you just left for.
  Home Assistant caches the view in exactly that state, so it comes back marking
  the wrong entry — and the correction was animated, sliding the pill off a
  neighbour over the length of a transition. That is the flash: not the wrong
  page being marked, but the right one arriving late. The first paint after a
  card comes back on screen no longer animates its marker.

- **Nav card: tapping an entry could flash the page next to it.** The shield
  that keeps a dashboard swipe plugin out of the bar covered the start of a
  gesture but not its end. hass-swipe-navigation decides on `touchend`, and that
  handler reads no event at all — only the start and movement it recorded
  earlier. Swallowing the start and letting the end through left it deciding a
  tap on the bar from coordinates of some earlier touch elsewhere on the page,
  and navigating one view sideways on the strength of it. That is the box that
  appeared for an instant on the entry beside the one that was tapped, always a
  neighbour, never the same one twice. The shield now covers the whole gesture.

- **Nav card: the wrong entry could flash for a frame when navigating.** The
  card corrected a stale path in `updated()` — after the render. So a render
  that started with the old path painted the old entry and put it right on the
  next frame, which is exactly a box blinking on a neighbour of the page you
  opened. The correction happens before the render now.

- **Nav card: a docked bar stopped short of both screen edges.** `header` and
  `footer` match the width of the content area so they do not run under the
  sidebar — but a view is also padded away from the screen edges, and that
  padding went into the same measurement. On a phone, where there is no sidebar,
  padding was all it ever found, so the bar sat inside a gap on both sides. An
  inset smaller than the collapsed sidebar is now read as padding and ignored.

- **Nav card: the pill around a sideways entry was not a capsule.** The corner
  radius is shared with entries the width of an icon, where it reads as a
  rounded square; stretched around an icon and a label it left the ends
  visibly flattened. A pill that wraps both is now rounded by half its own
  height, as a pill is.

- **Nav card: an entry with its label beside the icon was lopsided.** The
  stacked variants size the glyph into a 56px indicator box, which is right
  when the label sits underneath it and wrong when it sits next to it: the icon
  floated in a box more than twice its width and pushed the label off centre.
  Sideways, the glyph is now the icon and nothing else, and the entry is padded
  tight on the icon side so both ends of the pill look even.

- **Nav card: the bar appeared to jump between pages.** Every view carries its
  own nav card, and a browser drops an element's scroll offset when it leaves
  the document — which Home Assistant does to cache a view. So each bar arrived
  scrolled hard left and then corrected itself, in whichever direction the
  active entry happened to lie. Bars showing the same entries now share the
  last offset, so the row picks up where the previous page left it, and the
  correction on top of that moves the smallest distance that brings the active
  entry fully into view. Neither is animated: animating a correction that
  starts from a position the reader never saw is what made it look like a
  swipe.

- **Nav card: the bar sat on the gesture bar, not above it.** The card asked
  for `env(safe-area-inset-bottom)`, which an Android WebView reports as 0 even
  on a phone with gesture navigation. Home Assistant publishes the real value
  as `--safe-area-inset-bottom`, fed by the companion app; the card reads that
  now and keeps `env()` as the fallback for a plain browser.

- **Nav card: the active entry could be scrolled out of sight.** A bar with
  more entries than fit scrolls, and every view carries its own card — so
  navigating built a fresh bar scrolled to the far left. If the entry for that
  page sat past the right edge, the bar looked like it had jumped back to the
  first entry and lost its highlight. The highlight was always correct, just
  off-screen. The bar scrolls it into view now, and only when the page actually
  changed, so scrolling through the entries by hand is never yanked back.

- **Nav card: the active entry was one navigation behind.** Home Assistant
  keeps view elements in a cache and puts the same card back when you return to
  a view, and the card read the current path once, at construction. A card
  coming back out of that cache still knew the path it was put away with, so it
  highlighted the page you had just left until something forced a re-render.
  The path is re-read on reconnect now.

- **Nav card: a dashboard swipe plugin stole sideways drags.** A bar with more
  entries than fit scrolls sideways, and `hass-swipe-navigation` read that
  scroll as "next view" and navigated away mid-gesture. The card shields itself
  the way the light card's sliders already do (`shared/swipe.ts`) — over the
  whole card, because nothing it draws is ever a request to change the view by
  swiping.

- **Button card: `static_color` made the tile look switched off.** It works by
  rendering the card as inactive, which was only ever about colour — but the new
  off icon and state shape read that same flag, so a fridge that was running
  showed a crossed-out icon and the off outline. Those two follow the entity
  now; `static_color` keeps meaning what its name says.

- **Button card editor: it had its own copy of the colour row.** Nearly the same
  as the shared one, but with a better swatch fallback — and it missed the new
  theme button entirely. The improvement moved into the shared row and the copy
  is gone.

- **Button card editor: `icon_off` showed empty even when set.** The field was
  in the form's schema but not in the data handed to it, so a configured off
  icon was invisible to the editor.

- **Button card editor: the shape and fill switches sat under Content.** Both
  decide how the tile looks — one of them decides which way round the accent
  and the glyph are used — so they belong beside the colours.

- **Button card: the tile's corners barely moved until the end.** The off state
  asked for a 999px radius, the idiom for a capsule. A browser clamps that when
  it paints — to half the height — but interpolates the number it was given, so
  a change to 16px spent 98% of its time above the clamp: the outline sat still
  and then squared off at the last moment, while the icon well moved the whole
  way. The off radius is now measured from the card, half its actual height, so
  both shapes travel a comparable distance and arrive together.

- **Button card: the icon well changed shape before the tile did.** The well
  transitions everything it has over 0.25s on an ease curve; the tile's corners
  were given 0.3s on Material's. The inner shape therefore arrived first and the
  two read as changing for separate reasons. Both corner changes now run on the
  same clock, while the well's colours keep their own.

- **Room card: a manual room always read "all off".** The summary line counted
  the area registry's entities, but manual mode exists precisely for rooms whose
  devices the registry does not know about — so a card showing six sockets, half
  of them on, said nothing was running. It now counts what it actually shows,
  nested stacks included, and re-renders when any of those entities changes.

- **Room card: the scroll into view came to rest under a docked bar.** Two
  faults, one symptom. The search for whatever covers the bottom of the window
  asked the point what was under it, and `elementsFromPoint` hands back a shadow
  host rather than what is inside it, so following it down one branch walked
  into the card being scrolled and never reached the navigation bar two sections
  away; the tree is now walked instead. And the plausibility check that rejects
  a "bar" taller than half the screen ran on the largest match rather than on
  each candidate, so a viewport-sized fixed layer — a dashboard has several —
  took the real bar down with it.

- **Room card: the scroll waited for the fold instead of running with it.** The
  furthest the page can be scrolled was worked out once, at the moment of the
  tap — when the card is still folded and that distance barely exists. The first
  movement was therefore whatever little room happened to be there, and the real
  travel only followed afterwards, once the card had finished growing: two
  movements, one after the other, for what should be a single gesture. The
  destination is now re-asked every frame, so the scroll follows the page as it
  grows and the two land together.

- **Room card: scrolling into view did nothing with animations switched off.**
  The path that skips the fold animation returned before the scroll, so a card
  opening past the bottom of the screen stayed there. A card without animations
  still has to be visible.

- **Room card: scrolling a card into view was late and stopped too low.** It
  waited for the fold to finish and then scrolled, which reads as two movements
  with a pause between them — the destination is known before the box grows into
  it, so the two run together now. And it scrolled flush to the bottom of the
  window, which on a dashboard with a docked navigation bar leaves the card's
  last row underneath it. Anything pinned across the bottom edge is measured and
  kept clear.

- **Room card editor: the window list was a text field.** Entity ids nobody
  types from memory were asked for as comma-separated text. It is the same
  picker the power list uses now, filtered to window, door and opening sensors.

- **Room card editor: one card type showed its translation key.** The label was
  derived from the type by string surgery, and `climate-card-mini` came out as a
  key that does not exist — with a cast in the way that stopped the compiler
  from saying so. Each type now carries its own key, checked at build time.

- **Room card editor: the category section showed in manual mode.** It
  configures tiles that manual mode does not draw, so it was a section of
  switches with no effect — including a list of discovered categories that
  looked active but governed nothing.

- **Room card: a fixed blue accent.** A room is a place, not a kind of data with
  a colour of its own, so it follows the dashboard's accent now — which under a
  Material You theme is the wallpaper's tone rather than the one thing on the
  screen that had not been told about the theme.

- **Energy card: a water or gas meter's month was off by a factor of a
  thousand.** Statistics were always requested in m³ for the volume device
  classes, while the value was labelled with the entity's own unit — so a litre
  meter's month read a thousandth of the truth: 57 L of watering appeared as
  "0.06 L". The daily chart was right, because that path asks for no unit at
  all, which made the two views of the same entity disagree. The unit asked for
  is now the one the number is printed with. Multiple sources in mixed units
  still add up: they normalize to the first entity's unit instead of to m³.

### Hinzugefügt

- **Drei Karten aus dem Fork** (`m3-lights-overview-card`,
  `m3-chip-buttons-card`, `m3-group-card`), gebaut von
  [UHaFnir](https://github.com/UHaFnir/m3-cards) und hier nach den
  Gepflogenheiten dieser Sammlung übernommen.

  **Lights Overview** fasst alle `light.*`-Entitäten nach Home-Assistant-Bereich
  zusammen und gibt jedem Raum eine Kachel, die ihn schaltet — oder listet in
  `view: entities` die Lichter einzeln auf, auf Wunsch die eingeschalteten
  zuerst. Zwei getrennte Filter entscheiden, was ein Raum *zeigt* und was ein
  Tippen tatsächlich *schaltet*; ein Raum kann also ein Licht anzeigen, das er
  nicht mitschaltet. `group_handling` lässt entweder eine `light.group` oder
  ihre Mitglieder weg, damit eine Gruppe und die Lichter darin nicht doppelt
  zählen. Ein Tippen kann statt HA's more-info-Dialog ein Popup öffnen, das nur
  diesen einen Raum zeigt.

  **Chip Buttons** ist eine Reihe kompakter Pillen, jede an eine Entität
  gebunden, die umbricht statt zu scrollen. Eine Pille kann ihren Zustand
  anzeigen, ihre Farbe aus der Zustandsfarbe der Entität nehmen, unabhängig vom
  Zustand eine feste Farbe tragen oder als reine Anzeige markiert werden — dann
  ist sie eine Beschriftung, kein Knopf.

  **Group Card** legt mehrere Karten auf eine gemeinsame Fläche mit einem
  Hintergrund und einer Eckenrundung, damit zusammengehörige Karten als ein
  Block gelesen werden statt als einzelne Kacheln mit Lücken dazwischen.

- **Wetterkarte: Kopfbereich und Diagramm schalten unabhängig voneinander.**
  `show_current` und `show_chart` waren vorher eine Entscheidung; eine Karte
  kann jetzt nur die aktuellen Werte zeigen, nur das Vorhersagediagramm oder
  beides. Die Stundenleiste hat `show_hourly_icons`,
  `show_hourly_temperatures`, `show_hour_labels` und eine `show_temp_axis`
  bekommen, und sie dünnt ihre Beschriftungen jetzt auf einen runden Takt aus —
  jede 2., 3., 4. Stunde — statt sie auf einer schmalen Karte zu drängen.
  Ebenfalls aus UHaFnirs Fork.

- **M3 Nav-Karte** (`m3-nav-card`) — das Hauptstück dieser Version: eine
  Navigationsleiste fürs Dashboard, in fünf Varianten. `header` und `footer`
  docken an einen Bildschirmrand, `segmented` ist eine Pillengruppe im Fluss der
  Seite, `floating` löst sich zu einer abgerundeten Leiste, und `sheet` ergänzt
  eine Schublade, die sich über die Ansicht ziehen lässt. Die vier angedockten
  Varianten belegen keine Zeile im Raster: ihr Platz fällt zusammen, sie stellen
  sich selbst an den Bildschirm.

  Einstellbar bis auf das Niveau der Navbar Card aus der Community, aber in der
  Designsprache dieser Sammlung: Abzeichen je Eintrag — eine Vorlage, der
  Zustand einer Entität oder die Anzahl eingeschalteter Entitäten, bei 0, aus,
  leer oder nicht verfügbar automatisch ausgeblendet —, Aufklappmenüs, die aus
  dem Knopf wachsen, der sie geöffnet hat, Aktionen für Tippen, Halten und
  Doppeltippen samt haptischer Rückmeldung von Home Assistant, und getrennte
  Layouts für Desktop und Handy.

  Ob Desktop oder Handy, misst ein ResizeObserver an der **eigenen** Box der
  Karte statt am Fenster per Media Query: eine Karte in einer schmalen Spalte
  auf einem breiten Bildschirm ist schmal, und eine Media Query läge da falsch.

  `name`, `icon`, `color`, `hidden`, `disabled` und das Abzeichen nehmen Jinja2
  und abonnieren es — Home Assistant schickt einen neuen Wert, sobald sich
  irgendetwas ändert, das die Vorlage liest. Nur Felder, die tatsächlich `{{`
  oder `{%` enthalten, öffnen ein Abonnement, und gleiche Vorlagen teilen sich
  eines.

  Die Schublade wird gezogen, und das Interessante daran ist nicht das Ziehen,
  sondern der Konflikt mit dem Scrollen ihres Inhalts: der Inhalt scrollt ganz
  normal, und die Schublade übernimmt erst, wenn er schon oben steht und der
  Finger nach unten geht. Beim Loslassen springt sie zum nächsten Rastpunkt —
  außer beim Schnippen, dann fliegt sie in die geworfene Richtung, gleich wo sie
  gerade stand. Im Bearbeitungsmodus wird sie eingebettet und offen gezeichnet,
  weil eine am Bildschirm angedockte Schublade genau die Karte verdeckt, die der
  Editor zeigen will; und nur die erste Schublade einer Ansicht dockt sich an.

  `preload_views` wird angenommen und gespeichert, tut aber nichts: Home
  Assistant gibt einer eigenen Karte keine Möglichkeit, eine andere Ansicht
  vorzuwärmen, und der einzige Behelf würde flackern und einen falschen
  Verlaufseintrag hinterlassen. Der Schlüssel bleibt reserviert, damit eine
  spätere Fassung ihn umsetzen kann, ohne bestehende Konfigurationen zu brechen.
  Sichtbarkeit der ganzen Karte nach Benutzer, Gerät oder Bildschirmgröße wird
  ebenfalls **nicht** nachgebaut — Home Assistants eigenes `visibility` kann das
  längst für jede Karte, und `hidden` bleibt auf das beschränkt, was nur eine
  Vorlage beantworten kann.

- **Kalender- und Raumkarte: Das Fenster, das sich über ihnen öffnet, war bei
  Glas-Themes durchsichtig.** Gemeldet an den Termindetails der Kalenderkarte,
  wo die Agenda-Zeilen mitten durch Titel und Knöpfe zu lesen waren. Beide
  Fenster nahmen ihren Hintergrund von der Kartenfarbe des Themes — die richtige
  Quelle für eine Karte und die falsche für etwas, das darüber liegt: Ein
  Glas-Theme macht genau diese Farbe absichtlich halbtransparent. Die Farbe wird
  weiterhin benutzt, jetzt aber über einem deckenden Untergrund, sodass das
  Fenster zum Theme passt und trotzdem verdeckt, was darunter liegt. Die
  Kartenflächen selbst bleiben unangetastet — eine Karte *soll* das
  Hintergrundbild durchscheinen lassen.

- **Kostenkarte: Beim Monatswechsel schossen die Prognosebalken oben aus der
  Karte heraus.** Für einen Frame gehörte die Zahl der vergangenen Tage schon
  zur neuen Periode, die Summe aber noch zur alten — der Tagesdurchschnitt war
  damit die Summe des einen Monats geteilt durch die Tage des anderen und um ein
  Vielfaches zu groß. Genau mit diesem Durchschnitt werden die gestrichelten
  Balken gezeichnet, und er war der einzige Wert, den die Skala nicht kannte:
  Das Maximum lief nur über die erfassten Tage. Die Balken liefen über Betrag
  und Vergleichs-Chip, bis der nächste Frame es richtigstellte. Der Durchschnitt
  gehört jetzt zur Skala, und zusätzlich wird die Balkenhöhe auf das Diagramm
  begrenzt. Die Reihe selbst kann nicht abschneiden, weil die Wertblase
  absichtlich über ihr sitzt.

- **Nav-Karte: Ein Tipp außerhalb schließt die geöffnete Schublade.** Jedes
  Sheet macht das, dieses nicht: zurück kam man nur über den Griff oder durch
  Ziehen. Es ist eine eigene Fläche und kein Listener am Dokument, weil der Tipp
  *verbraucht* werden muss — ließe man ihn zur Seite durch, würde ein Tipp
  daneben die Schublade schließen *und* drücken, was darunter liegt: etwas
  eingeschaltet von jemandem, der nur die Schublade wegräumen wollte. Die Fläche
  ist unsichtbar; ein abgedunkelter Scrim wäre die andere ehrliche Antwort,
  ändert aber das Aussehen des Dashboards in dem Moment, in dem sich die
  Schublade öffnet, und danach hat niemand gefragt. Im Bearbeitungsmodus bleibt
  die Schublade offen und bekommt keine Fläche — sonst läge sie zwischen dem
  Editor und der Karte, die er bearbeitet.

- **Nav-Karte: Eine neue Karte kommt ausgefüllt vom Dashboard, auf dem sie
  landet.** Bisher begann sie mit zwei erfundenen Einträgen auf Ansichten, die
  es vielleicht gar nicht gibt — ein schlechterer Anfang als gar keiner, denn
  erst muss man verstehen, was die Form bedeutet, bevor man sie ersetzen kann.
  Die Ansichten stehen in der Konfiguration des Dashboards, also bietet die
  Karte sie an: die ersten drei als Einträge, die nächsten fünf hinter dem
  runden Knopf — die Anordnung, in der eine Leiste mit mehr Seiten als Platz
  ohnehin endet. Unteransichten bleiben außen vor, weil sie aus einer anderen
  Ansicht geöffnet werden und nicht aus der Reiterleiste, und eine erste Ansicht
  ohne eigenen Pfad wird über ihren Index angesprochen, so wie es eine von Hand
  gebaute Leiste tut. Es ist ein Vorschlag und sonst nichts: Die Einträge sind
  sofort gewöhnliche Konfiguration, und niemand liest das Dashboard erneut,
  solange nicht „Ansichten übernehmen" gedrückt wird.

- **Nav-Karte: Die Standardfarbe folgt dem Theme.** Sie war ein festes Blau aus
  der Palette der Sammlung — unter einem Material-You-Theme also das einzige auf
  dem Dashboard, das nicht den aus dem Hintergrundbild erzeugten Ton trägt. Eine
  Navigation ist der Rahmen um alles andere und hat keinen eigenen Farbton zu
  vertreten; der Standard ist jetzt `primary`, wie bei der Button-Karte.
  `accent_color` und die Farbe je Eintrag bleiben unverändert.

- **Nav-Karte: `page_transition_ms`** — wie lange diese Überblendung läuft,
  standardmäßig 180 ms statt der 250 ms des Browsers, die für einen selbst
  ausgelösten Wechsel träge wirken. Als einzelnes Style-Element im Dokument
  hinterlegt, weil die Pseudo-Elemente einer View-Transition am Wurzelelement
  hängen und aus einem Shadow Root nicht erreichbar sind.

- **Nav-Karte: `page_transition: up`** — Materials Fade-Through, und die
  Einstellung, auf die es ankommt. Ein reines Überblenden zwischen zwei Seiten
  mit gleichem Hintergrundbild und gleicher Navigationsleiste ist unsichtbar: die
  Seiten sehen gleich aus, während sie ineinander übergehen, der Wechsel wirkt
  also weiterhin wie ein Sprung, egal wie lange er dauert. Jetzt geht erst die
  alte Seite, dann steigt die neue ein Stück herein — das macht den Wechsel
  überhaupt erst sichtbar.

- **Nav-Karte: `page_transition`** — blendet die ganze Seite über, wenn die
  Navigation von der Leiste ausgeht. Die Karte kann den Ansichtswechsel von Home
  Assistant nicht von außen animieren, sie stößt ihn aber an, und eine
  View-Transition umschließt alles, was innerhalb ihres Rückrufs im DOM passiert.
  Nur Navigationen bekommen sie; ein Browser ohne View-Transitions wechselt
  genau wie bisher.

- **Nav-Karte: `marker_motion`** — `slide` bewegt eine einzelne Fläche zwischen
  den Einträgen, statt eine aus- und eine einzublenden. Beim Ankommen auf einer
  Seite gleitet nichts: die Markierung steht schlicht schon richtig.

- **Nav-Karte: `pill_size`** — skaliert allein die Markierung um den aktiven
  Eintrag. Die Varianten markieren unterschiedliche Kästen, dieselbe Zahl wirkt
  aber auf beide: die Fläche ums Icon bei den gestapelten, den ganzen Eintrag,
  wo der Text daneben steht.

- **Nav-Karte: `label_size`**, und ein größerer Standard für Text neben dem Icon.
  11px ist die Größe, die Material einem Text *unter* einem Icon gibt, wo er die
  zweite Hälfte des Paars ist; neben einer 22px-Glyphe wirkte er wie eine
  Bildunterschrift statt wie der Name des Eintrags. Neben dem Icon sind es jetzt
  standardmäßig 14px, und `label_size` überschreibt beides.

- **Nav-Karte: `label_position`** — ob der Text eines Eintrags unter, über,
  rechts oder links neben seinem Icon steht. Die beiden waagerechten Varianten
  verschieben auch die aktive Pille, sodass sie Icon und Text gemeinsam
  umschließt: eine Pille nur ums Icon, mit dem Text daneben außerhalb, ist keine
  Form, die irgendwo so gezeichnet wird.

- **Nav-Karte: `inactive_only`** für `label_visibility` und `icon_visibility` —
  das fehlende Gegenstück zu `active_only`. Zusammen ergeben sie eine Leiste,
  in der die ausgewählte Seite als Text erscheint und alle anderen als Icon.

- **Nav-Karte: Der Aktionsknopf kann ein Menü öffnen.** Bekommt `action_button`
  ein `menu`, steigen beim Antippen beschriftete Pillen aus dem Knopf auf — jede
  mit eigenem Text, Icon, eigener Farbe und Aktion — während der Knopf selbst
  vom Kreis zum abgerundeten Quadrat wird und `close_icon` zeigt. Ohne `menu`
  bleibt er die schlichte Abkürzung, die er war. Die Einträge stehen immer im
  DOM und werden nur über eine Klasse gezeigt, damit sie beim Schließen in den
  Knopf zurückklappen statt zu verschwinden.

- **Nav-Karte: `edge_distance`** — wie weit die Leiste vom Bildschirmrand
  wegrückt, an dem sie klebt, in px, mit Schieberegler im Editor. Der Wert kommt
  zusätzlich zur Safe Area des Geräts, nicht statt ihr; kein Wert kann die
  Leiste also auf die Gestenleiste des Handys schieben.

- **Button-Karte: `icon_fill: solid`** — dreht das aktive Paar um. Die Fläche
  bekommt die Akzentfarbe, die Glyphe wird dagegen abgedunkelt, statt einer
  zarten Akzentfläche mit akzentfarbener Glyphe. Die kräftigere der beiden
  Varianten, und die, die man aus einigen Metern zuerst liest.

- **Button-Karte: `icon_off`** — ein zweites Icon für den Aus-Zustand. Viele
  Symbole haben ein durchgestrichenes Gegenstück, und das liest sich schneller
  als „nicht an" als jede Farbe. Ohne Angabe gilt weiterhin `icon`.

- **Button-Karte: `shape_by_state`** — der Umriss folgt der Entität, so wie es
  die Schnelleinstellungen eines Handys machen: Kapsel im Aus, der konfigurierte
  Eckenradius im An, und das Icon-Feld wandert dabei vom Kreis zum abgerundeten
  Quadrat. Animiert, standardmäßig aus. Der Zustand steht damit in einem zweiten
  Kanal: aus einiger Entfernung liest man die Form vor der Farbe. Der Radius im
  Ein-Zustand ist standardmäßig 16px statt der sonst üblichen 28px — 28px sind
  auf einer Kachel von einer Rasterzeile Höhe die halbe Höhe und damit bereits
  eine Kapsel, beide Zustände wurden also richtig berechnet und sahen doch gleich
  aus. Ein ausdrücklich gesetzter `radius` gilt weiterhin.

- **Raumkarte: `scroll_on_expand` und `scroll_duration`** — holt die Karte nach
  dem Aufklappen ins Sichtfeld. Eine eingeklappte Karte am unteren Rand öffnet
  sich nach unten aus dem Bild heraus; ausgerechnet das, was man sehen wollte,
  sieht man dann nicht. Gescrollt wird so wenig wie möglich, gar nicht, wenn die
  Karte ohnehin ganz zu sehen ist, und mit Platz für alles, was unten am
  Fensterrand klebt — auch für eine Navigationsleiste aus dieser Sammlung, egal
  wie tief im Shadow DOM sie sitzt. `scroll_duration` bestimmt, wie lange das
  dauert; die voreingestellten 240 ms sind bewusst kürzer als das weiche
  Scrollen des Browsers, das sein Tempo aus der Entfernung ableitet und so
  wirkt, als ließe sich die Seite Zeit mit einem längst beantworteten Tippen.

- **Raumkarte: `collapse_memory`** — wie lange ein Auf- oder Zugeklappt gemerkt
  wird. Bisher immer auf dem Gerät, eine offen gelassene Karte blieb also für
  immer offen; das passt zu einem einmal eingerichteten Dashboard und steht
  einem im Weg, das jedes Mal mit der Übersicht beginnen soll. `session` merkt
  sich den Zustand nur, solange die App läuft: er folgt dir weiterhin durchs
  Dashboard, und beim nächsten Start ist wieder alles eingeklappt. Ein
  eingetragenes `collapse_state_entity` sticht das weiterhin, denn ein Helfer
  ist eine bewusste Antwort auf dieselbe Frage.

- **Raumkarte: `door_entities`** — Kontakte, die getrennt von den Fenstern zählen,
  mit eigenem Chip. Eine offene Tür und ein offenes Fenster sind verschiedene
  Tatsachen, und eine Raumkarte, die beides zusammenzählt, beantwortet keine von
  beiden. Es muss eine ausdrückliche Liste sein, weil Home Assistant fast jeden
  Kontaktsensor als `door` führt, woran er auch hängt — die Unterscheidung ist
  nicht erkennbar. Was hier steht, zählt nie zusätzlich bei den Fenstern.

- **Raumkarte: `power_entities`** — mehrere Leistungssensoren, die zusammengezählt
  werden, im Editor über einen Entitätswähler auszuwählen. Der Verbrauch eines
  Raums ist meist die Summe seiner Steckdosen, und die Karte konnte bisher nur
  einen Sensor benennen: die automatische Suche nahm den ersten im Bereich, was
  in einem Flur mit Hausanschlusszähler einen Chip ergab, der die ganze Phase als
  Raumverbrauch auswies. Nicht verfügbare Messwerte werden übersprungen statt als
  Null gezählt.

- **Raumkarten-Editor: Jede eingebettete Karte öffnet ihren eigenen Editor.**
  Keine handverlesene Auswahl an Feldern — die Karte wird nach ihrem Editor
  gefragt, über denselben Vertrag, den Home Assistant selbst nutzt. Eine
  eingebettete Button-Karte bietet damit genau das, was sie überall sonst bietet:
  Zustandsfarben, invertierte Farben, alles. Das gilt für jede Karte der Sammlung
  und kann nicht veralten, wenn eine davon eine Option dazubekommt. Der Wähler
  legt Button-, Licht-, Rollladen-, Medien- und kompakte Klima-Karten aus einer
  Entität an; alles andere von Hand eingetragene bekommt seinen Editor ebenso.

- **Raumkarten-Editor: Die Karten sind in der Oberfläche bearbeitbar.** Entitäten
  lassen sich als Kacheln hinzufügen, sortieren, entfernen, und jede klappt zu
  Entität, Name, Icon und Tipp-Aktion auf — eine Kachel, die lieber die Details
  öffnet als versehentlich etwas abzuschalten, ist damit ein Auswahlfeld statt
  einer YAML-Änderung. Kartentypen, die der Wähler nicht anlegt, behalten
  Sortierung und Entfernen und sagen, dass sie im YAML bearbeitet werden.

- **Raumkarte: `mode` und `cards`.** Eine Raumkarte kann jetzt eigene
  Lovelace-Karten aufnehmen. `auto` ist, was sie immer getan hat — die Geräte des
  Bereichs erkennen und je Gerätetyp eine Kachel zeichnen — und `manual`
  zeichnet davon nichts, sondern überlässt den Inhalt den eingetragenen Karten.
  In beiden Fällen stehen sie im aufklappbaren Bereich; eine zusammenklappbare
  Raumkarte mit den Steckdosen dieses Raums sind damit ein paar Zeilen
  Konfiguration statt einer Heading-Karte mit handgebauter Sektion.

- **Jedes Farbfeld kann die Themefarbe übernehmen — und sagt das jetzt auch.**
  Die Farbe einer Karte akzeptiert seit jeher `primary`, was den Akzent des
  Themes bedeutet: unter Material You der aus dem Hintergrundbild erzeugte Ton.
  Nur musste man dieses Wort kennen und in ein Freitextfeld tippen. Jede
  Farbzeile hat jetzt einen Palettenknopf, der das setzt, und zeigt sich
  gedrückt, solange eine Farbe die des Themes ist. Eine geteilte Zeile — alle 36
  Karten haben es damit auf einen Schlag.

- **`src/shared/template-sub.ts`** — die Verwaltung der
  `render_template`-Abonnements über die Websocket-Verbindung: ein Abonnement je
  eindeutiger Vorlage, mit Referenzzählung, von mehreren Feldern geteilt und
  gemeinsam geschlossen, wenn die Karte die Seite verlässt. Das ist das lebende,
  geschobene Abonnement, nicht der einmalige Auswerter, den eine Automatisierung
  benutzt; die beiden werden leicht verwechselt und können Unterschiedliches.

- **`src/shared/sheet-gesture.ts`** — Zeigerbewegung mit Geschwindigkeits-
  schätzung und Auflösung der Rastpunkte, dazu die oben beschriebene Regel für
  Scrollen gegen Schublade. Vorher hat in der Sammlung nichts die Geschwindigkeit
  eines Zeigers verfolgt; die Schieber der Licht-Karte folgen dem Finger und
  kennen keinen Wurf.

- **`src/shared/tap-hold.ts`** — Tippen, Halten und Doppeltippen voneinander und
  vom Ziehen unterschieden. In `shared/actions.ts` steht seit seiner Entstehung,
  dass die nächste Karte, die das braucht, keine dritte Kopie schreiben soll;
  das ist dieses Modul. Die Button-Karte bleibt bewusst noch bei ihrer eigenen
  Kopie — sie ist die meistgenutzte Karte der Sammlung und gewinnt heute nichts
  durch den Umbau.

- **`src/shared/card-helpers.ts`** — `loadCardHelpers()` / `createCardElement()`
  zum Einbetten beliebiger Lovelace-Karten, mit den beiden Lebenszyklus-Regeln,
  die man leicht falsch macht: bei einer Konfigurationsänderung bauen und
  niemals im Render-Pfad, und in jedem Tick ein frisches `hass` in jede
  eingebettete Karte schieben.

### Geändert

- Die Sammlung registriert **36 Karten**.

### Behoben

- **Erkennende Karten holten die Entitäts-Registry einmal pro Karte.** Jede
  `discover*`-Funktion setzte ihren eigenen Aufruf von
  `config/entity_registry/list` ab, dazu Geräte- und Bereichsliste. Sechs
  erkennende Karten auf einem Dashboard zogen dieselbe Registry mit 4.496
  Einträgen also sechsmal über den Websocket, und das bei jedem Neuverbinden.
  Das Frontend hält alle drei Registries ohnehin auf `hass` — die
  Bereichsfunktionen derselben Datei lesen von dort seit jeher —, und die
  Erkennung tut es jetzt auch; der Websocket bleibt nur als Rückfall für ein
  Frontend, das die Snapshots noch nicht kennt. Im Snapshot fehlen
  deaktivierte Entitäten, was nichts ändert: Die Erkennung geht von
  `hass.states` aus, und eine deaktivierte Entität hat keinen Zustand.

- **„Karte hinzufügen“ löste neunmal eine Rundum-Erkennung aus.** Home
  Assistant erzeugt von jedem angemeldeten Kartentyp ein echtes, mit `hass`
  verbundenes Element, nur um im Auswahldialog das Vorschaubild zu zeichnen.
  Bei den acht selbsterkennenden Karten bedeutete das je einen vollständigen
  Durchlauf über alle Entitäten, bei der Kalenderkarte einen echten Abruf
  sämtlicher Termine — alles für ein Vorschaubild. Diese neun Karten haben im
  Auswahldialog jetzt keine Vorschau mehr.

  Beide Funde stammen aus [UHaFnirs Fork](https://github.com/UHaFnir/m3-cards)
  und wurden hier neu umgesetzt.

- **Editoren: Einige Einstellungen zeigten ihren Konfigurationsschlüssel statt
  eines Namens.** Der gemeinsame Abschnitt „Erscheinungsbild“ liefert die
  Felder für Glas, Eckenform und Einzelecken, das Beschriften blieb aber jeder
  Karte selbst überlassen — und acht Editoren (Kalender, Uhr, Cover,
  Luftbefeuchter, Leak, NAS, Raum, Waste) haben sie nie zugeordnet, sodass dort
  `glass_background` und `radius_preset` wörtlich standen. Der Abschnitt
  beschriftet seine eigenen Felder jetzt selbst, wenn die Karte nichts liefert:
  Das behebt alle acht auf einmal, und eine neue Karte kann es nicht mehr
  vergessen. Eine Prüfung sämtlicher Schemafelder in allen 35 Editoren fand
  danach fünf weitere: die Animationsauswahl bei Kalender- und
  Luftbefeuchter-Karte, Farbe und Badge-Inhalt eines Eintrags bei der
  Navigationskarte sowie die Tap-Aktion einer Kachel-Anpassung bei der
  Raumkarte. Alle 610 Felder haben jetzt eine übersetzte Beschriftung.

- **Nav-Karte: Über und unter der Markierung war mehr Luft als daneben.** Der
  runde Aktionsknopf steht neben der Leiste, nicht in ihr, und sah `--nav-scale`
  deshalb nie — die Variable sitzt auf der Leiste, und ein Geschwister erbt
  nicht vom Geschwister. Zudem rechnete er seinen Glasrand außerhalb seiner
  Höhe, während die Leiste ihren innerhalb zählt. Beides machte den Knopf höher
  als die Leiste, eine streckende Zeile reichte die Differenz an die Leiste
  weiter, und das Zentrieren legte den Überschuss als Rand über und unter die
  Markierung: 9,5 px gegen 6,4 px an den Seiten bei verkleinerter Leiste. Die
  Zeile teilt ihre Variablen jetzt, und der Knopf nimmt seine Größe aus der
  Zeile statt aus einer Zahl — er ist damit bei jeder Skalierung ein Kreis
  von exakt Leistenhöhe, und die Markierung hat auf allen vier Seiten
  denselben Abstand.

- **Nav-Karte: Die voreingestellte Ecke der Leiste verfehlte die Kapsel um einen
  Pixel.** 30 px bei einer 62 px hohen Leiste lassen in der Mitte jedes Endes
  1 px gerade Kante stehen, und das wirkt nicht wie ein abgerundetes Rechteck,
  sondern wie eine gestauchte Kapsel — genau das, was auffällt, wenn man
  daneben eine Vorbild-Leiste hält. Beim Skalieren wurde es schlimmer, weil die
  Zahl blieb und die Höhe sich bewegte. Voreingestellt ist jetzt die Form statt
  eines Maßes: ein Radius, den keine Leiste erreicht, den der Browser also auf
  die halbe tatsächliche Höhe begrenzt. Ein gesetztes `radius` sticht das
  weiterhin — ein Wert knapp unter der halben Leistenhöhe kauft dann aber
  denselben gestauchten Eindruck mit Absicht.

- **Nav-Karten-Editor: Der Seitenübergang lag unter Darstellung.** Was beim
  Seitenwechsel passiert, ist Verhalten; nur die Bewegung der Markierung
  betrifft das Aussehen der Leiste. Die Dauer erscheint jetzt erst, wenn ein
  Übergang gewählt ist, statt nach einer Zahl zu fragen, die nichts steuert.

- **Nav-Karte: Die Warnung bei einer zweiten Schublade auf einer Ansicht wurde
  nie angezeigt.** Die Karte zeichnet die zweite seit jeher im Kartenfluss statt
  angedockt; der erklärende Text existierte, nur zeigte ihn nichts an. Er steht
  jetzt im Bearbeitungsrahmen der Karte, wo der Fall auftritt.

- **Nav-Karten-Editor: Der runde Knopf lag unter Verhalten.** Er ist ein
  sichtbarer Teil der Leiste, und wer einen Knopf hinzufügen oder entfernen will,
  sucht unter Darstellung. Dorthin verschoben, über den erweiterten Bereich,
  damit er ohne Aufklappen zu sehen ist.

- **Nav-Karten-Editor: Für den runden Knopf gab es keinen Schalter.** Er
  existiert nur, wenn er ein Icon hat — ihn hinzuzufügen hieß also zu wissen,
  dass man ein Icon-Feld ausfüllen muss, und ihn zu entfernen, dieses Feld wieder
  zu leeren. Beides stand nirgends. Jetzt gibt es einen Schalter dafür, und die
  Felder des Knopfes samt seinem Menü erscheinen nur, solange er an ist.

- **Nav-Karte: Die Fläche hinter einem nicht gewählten Eintrag passte nicht zur
  Markierung.** Mit `item_background` wurde die dezente Fläche immer auf den
  ganzen Eintrag gezeichnet, während die aktive Markierung bei den gestapelten
  Varianten auf dem Icon sitzt — die ruhigen Kacheln waren dadurch um die Hälfte
  breiter als die gewählte und hatten einen anderen Eckenradius. Beide sitzen
  jetzt auf dem Kasten, den die jeweilige Variante markiert.

- **Nav-Karte: Eine angedockte Leiste war so breit wie ihre Spalte, nicht wie die
  Ansicht.** Die Leiste sucht im Baum nach dem Inhaltsbereich der Ansicht, um
  andocken zu können, ohne unter der Seitenleiste zu verschwinden — und gab nach
  zwölf Schritten auf. Fast jeder Schritt überquert eine Shadow-Grenze
  (Kartenhülle, Sektion, Sections-Ansicht, Ansichtscontainer), am Desktop endete
  die Suche also in der Rasterspalte der Karte und hielt diese für den
  Inhaltsbereich: eine Glasfläche von ein paar hundert Pixeln, mitten im Bild,
  mit einer Kante an jedem Ende.

- **Nav-Karte: Die Markierung auf einer reinen Icon-Leiste war ein Kreis.** Sie
  soll dieselbe liegende Kapsel sein, die die Leisten mit Text tragen, nur eben
  ohne Wörter darunter. Ein Kreis ist eine andere und schwerere Form und ließ ein
  kompaktes Dock aussehen, als gehöre es nicht zu den übrigen Varianten.

- **Nav-Karte: `max_width: fit` hat die Leiste nie begrenzt.** Die Begrenzung
  stand als `min(var(--nav-max-width), 100%)` da, und diese Variable enthält das
  Schlüsselwort `fit-content` — ein Schlüsselwort in `min()` ist zum Zeitpunkt
  der Wertberechnung ungültig, der Browser verwarf also die ganze Deklaration und
  fiel auf `none` zurück. Die Einträge schmiegten sich an, die Leiste nicht: sie
  blieb über die volle Breite, mit ihrem Inhalt darin verteilt — das Gegenteil
  dessen, was die Option verspricht. Das Anschmiegen macht jetzt `width:
  fit-content`, die verbleibende Begrenzung ist eine echte Länge. Neben einem
  runden Aktionsknopf dehnt sich die Leiste ebenfalls nicht mehr auf die Zeile.

- **Nav-Karte: Eine angedockte Leiste (`header`/`footer`) schrumpfte auf ihre
  Einträge.** Mit Breitenbegrenzung schmiegte sich die Glasfläche an die Einträge
  und ließ an beiden Enden mitten im Bild eine sichtbare Kante stehen. Eine
  angedockte Leiste ist jetzt immer so breit wie das, woran sie andockt; die
  Begrenzung entscheidet nur, wie weit die Einträge darin auseinanderrücken.

- **Nav-Karte: Beim Zurückkehren auf eine Seite glitt die Markierung vom
  falschen Eintrag weg.** Eine Karte rendert weiter, solange sie noch eingehängt
  ist, aber nicht mehr die Seite zeigt, auf der man ist: sie hört den
  Seitenwechsel und schiebt ihre Markierung auf den Eintrag, zu dem man gerade
  weggegangen ist. Home Assistant speichert die Ansicht genau in diesem Zustand
  zwischen — sie kommt also mit der falschen Markierung zurück, und die Korrektur
  wurde animiert: die Pille glitt über die Dauer eines Übergangs von einem
  Nachbarn weg. Das war das Aufblitzen — nicht die falsche Seite markiert,
  sondern die richtige zu spät. Der erste Bildaufbau nach der Rückkehr animiert
  die Markierung nicht mehr.

- **Nav-Karte: Ein Tipp auf einen Eintrag konnte kurz die Nachbarseite
  aufblitzen lassen.** Die Abschirmung, die ein Wisch-Plugin des Dashboards von
  der Leiste fernhält, deckte den Anfang einer Geste ab, aber nicht ihr Ende.
  `hass-swipe-navigation` entscheidet auf `touchend`, und dieser Handler liest
  überhaupt kein Event — nur den zuvor gemerkten Anfang und die Bewegung. Wer den
  Anfang verschluckt und das Ende durchlässt, lässt das Plugin einen Tipp auf die
  Leiste anhand der Koordinaten einer früheren Berührung irgendwo sonst auf der
  Seite bewerten — und daraufhin eine Ansicht zur Seite blättern. Das war die
  Box, die für einen Moment neben dem angetippten Eintrag auftauchte: immer ein
  Nachbar, nie zweimal derselbe. Die Abschirmung deckt jetzt die ganze Geste ab.

- **Nav-Karte: Beim Wechseln konnte für einen Frame der falsche Eintrag
  aufblitzen.** Die Karte hat einen veralteten Pfad in `updated()` korrigiert —
  also nach dem Rendern. Ein Rendern, das mit dem alten Pfad begann, zeichnete
  somit den alten Eintrag und korrigierte ihn erst im nächsten Frame: genau eine
  Box, die kurz auf einem Nachbarn der geöffneten Seite aufblitzt. Die Korrektur
  passiert jetzt vor dem Rendern.

- **Nav-Karte: Eine angedockte Leiste schloss links und rechts nicht ab.**
  `header` und `footer` richten sich nach der Breite des Inhaltsbereichs, damit
  sie nicht unter der Seitenleiste verschwinden — aber eine Ansicht hat auch
  eigenen Abstand zum Bildschirmrand, und der floss in dieselbe Messung ein. Auf
  dem Handy, wo es keine Seitenleiste gibt, war dieser Abstand alles, was die
  Messung je gefunden hat; die Leiste saß also beidseitig in einer Lücke. Ein
  Abstand, der kleiner ist als die eingeklappte Seitenleiste, gilt jetzt als
  Innenabstand und wird ignoriert.

- **Nav-Karte: Die Pille um einen seitwärts gesetzten Eintrag war keine Kapsel.**
  Der Eckenradius wird mit Einträgen von Icon-Breite geteilt, wo er als
  abgerundetes Quadrat wirkt; um Icon und Text gezogen ließ derselbe Wert die
  Enden sichtbar abgeflacht. Eine Pille, die beides umschließt, ist jetzt um die
  Hälfte ihrer eigenen Höhe gerundet — eben eine Kapsel.

- **Nav-Karte: Ein Eintrag mit Text neben dem Icon war unsymmetrisch.** Die
  gestapelten Varianten geben der Glyphe eine 56px breite Indikator-Box — richtig,
  solange der Text darunter steht, falsch, sobald er daneben steht: das Icon
  schwamm in einer Box von mehr als der doppelten Breite und schob den Text aus
  der Mitte. Seitwärts ist die Glyphe jetzt nur noch das Icon, und der Eintrag
  wird auf der Icon-Seite enger gepolstert, damit beide Enden der Pille gleich
  aussehen.

- **Nav-Karte: Die Leiste schien zwischen den Seiten zu springen.** Jede Ansicht
  bringt ihre eigene Nav-Karte mit, und ein Browser verwirft die Scroll-Position
  eines Elements, sobald es das Dokument verlässt — genau das tut Home Assistant,
  um eine Ansicht zwischenzuspeichern. Jede Leiste kam also ganz links an und
  korrigierte sich dann, in welche Richtung der aktive Eintrag gerade lag.
  Leisten mit denselben Einträgen teilen sich jetzt die zuletzt bekannte
  Position, die Reihe macht also dort weiter, wo die vorige Seite sie gelassen
  hat, und die Korrektur darüber rückt nur um das kleinstmögliche Maß. Beides
  ohne Animation: eine Korrektur zu animieren, die an einer nie gesehenen
  Position beginnt, war der Grund, warum es wie ein Wisch aussah.

- **Nav-Karte: Die Leiste saß auf dem Gestenbalken statt darüber.** Die Karte
  hat `env(safe-area-inset-bottom)` gefragt, und das meldet ein Android-WebView
  auch auf einem Handy mit Gestensteuerung als 0. Home Assistant veröffentlicht
  den echten Wert als `--safe-area-inset-bottom`, gespeist von der Companion-App;
  den liest die Karte jetzt, mit `env()` als Rückfall für einen normalen Browser.

- **Nav-Karte: Der aktive Eintrag konnte außerhalb des Bildes liegen.** Eine
  Leiste mit mehr Einträgen als Platz scrollt, und jede Ansicht bringt ihre
  eigene Karte mit — beim Navigieren entstand also eine frische Leiste, ganz
  links. Lag der Eintrag der Zielseite hinter dem rechten Rand, sah es aus, als
  wäre die Leiste zum ersten Eintrag zurückgesprungen und hätte ihre Markierung
  verloren. Die Markierung stimmte immer, sie war nur nicht zu sehen. Die Leiste
  scrollt sie jetzt ins Bild, und nur bei einem echten Seitenwechsel — wer von
  Hand durch die Einträge scrollt, wird nicht zurückgerissen.

- **Nav-Karte: Der aktive Eintrag hinkte einen Schritt hinterher.** Home
  Assistant hält Ansichten in einem Cache und hängt beim Zurückkehren dieselbe
  Karte wieder ein; die Karte hat den aktuellen Pfad aber nur einmal gelesen,
  bei ihrer Konstruktion. Eine Karte aus diesem Cache kannte deshalb noch den
  Pfad, mit dem sie weggelegt wurde, und markierte die eben verlassene Seite,
  bis irgendetwas ein neues Rendern auslöste. Der Pfad wird jetzt beim
  Wiedereinhängen neu gelesen.

- **Nav-Karte: Ein Wisch-Plugin des Dashboards hat seitliche Gesten
  abgefangen.** Eine Leiste mit mehr Einträgen als Platz scrollt seitlich, und
  `hass-swipe-navigation` hat dieses Scrollen als „nächste Ansicht" gelesen und
  mitten in der Geste weggeblättert. Die Karte schirmt sich jetzt so ab, wie es
  die Schieberegler der Light-Card längst tun (`shared/swipe.ts`) — über die
  ganze Karte, weil nichts, was sie zeichnet, je ein Wisch-Seitenwechsel ist.

- **Button-Karte: `static_color` ließ die Kachel ausgeschaltet aussehen.** Die
  Option arbeitet, indem sie die Karte als inaktiv zeichnet — was immer nur die
  Farbe betraf. Das neue Aus-Icon und die Zustandsform lasen aber dasselbe
  Merkmal, ein laufender Kühlschrank zeigte also durchgestrichenes Icon und
  Aus-Umriss. Diese beiden folgen jetzt der Entität; `static_color` bedeutet
  weiterhin, was sein Name sagt.

- **Button-Karten-Editor: eine eigene Kopie der Farbzeile.** Fast dieselbe wie
  die geteilte, aber mit besserer Swatch-Auflösung — und ohne den neuen
  Themefarben-Knopf. Die Verbesserung ist in die geteilte Zeile gewandert, die
  Kopie ist weg.

- **Button-Karten-Editor: `icon_off` blieb leer, obwohl gesetzt.** Das Feld
  stand im Schema des Formulars, aber nicht in den Daten, die es bekommt — ein
  konfiguriertes Aus-Icon war für den Editor damit unsichtbar.

- **Button-Karten-Editor: Form- und Füllungsschalter lagen unter Inhalt.** Beide
  entscheiden über das Aussehen der Kachel — einer davon, herum welche Farbe
  Fläche und Glyphe tragen — und gehören damit zu den Farben.

- **Button-Karte: Die Ecken der Kachel bewegten sich erst ganz am Ende.** Der
  Aus-Zustand verlangte 999px, die übliche Schreibweise für eine Kapsel. Ein
  Browser kappt das beim Zeichnen auf die halbe Höhe, interpoliert aber die
  angegebene Zahl — ein Wechsel auf 16px verbrachte also 98% seiner Zeit
  oberhalb der Kappung: der Umriss stand still und klappte zum Schluss um,
  während das Icon-Feld die ganze Strecke zurücklegte. Der Aus-Radius wird
  jetzt an der Kachel gemessen, als deren halbe tatsächliche Höhe, damit beide
  Formen eine vergleichbare Strecke laufen und gemeinsam ankommen.

- **Button-Karte: Das Icon-Feld hat seine Form vor der Kachel geändert.** Das
  Feld überblendet alles, was es hat, in 0,25 s auf einer Ease-Kurve; die Ecken
  der Kachel bekamen 0,3 s auf Materials Kurve. Die innere Form war damit zuerst
  fertig, und die beiden wirkten, als änderten sie sich aus verschiedenen
  Gründen. Beide Formwechsel laufen jetzt auf derselben Uhr, die Farben des
  Feldes behalten ihre eigene.

- **Raumkarte: Ein manueller Raum meldete immer „Alles aus".** Die Zusammen-
  fassung zählte die Entitäten aus der Bereichsverwaltung — den manuellen Modus
  gibt es aber gerade für Räume, deren Geräte dort nicht eingetragen sind. Eine
  Karte mit sechs Steckdosen, halb davon an, behauptete also, es laufe nichts.
  Gezählt wird jetzt, was tatsächlich angezeigt wird, verschachtelte Stapel
  eingeschlossen; und die Karte zeichnet neu, sobald sich eine davon ändert.

- **Raumkarte: Das Scrollen endete unter einer angedockten Leiste.** Zwei Fehler,
  ein Symptom. Die Suche nach dem, was den unteren Fensterrand verdeckt, fragte
  den Punkt — und `elementsFromPoint` liefert den Shadow-Host statt dessen
  Inhalt, sodass der Abstieg entlang eines Zweigs in der gerade gescrollten
  Karte landete und die Navigationsleiste zwei Abschnitte weiter nie erreichte;
  jetzt wird der Baum durchlaufen. Und die Plausibilitätsgrenze, die eine
  „Leiste" von mehr als halber Bildschirmhöhe verwirft, prüfte den größten
  Treffer statt jeden einzelnen — eine bildschirmhohe fixierte Ebene, und davon
  hat ein Dashboard mehrere, riss die echte Leiste mit sich.

- **Raumkarte: Das Scrollen wartete auf das Aufklappen, statt mitzulaufen.** Wie
  weit die Seite überhaupt gescrollt werden kann, wurde einmal ermittelt — im
  Moment des Tippens, wenn die Karte noch eingeklappt ist und es diese Strecke
  praktisch nicht gibt. Die erste Bewegung war deshalb nur der Rest an Platz,
  der zufällig da war, und der eigentliche Weg kam erst danach, als die Karte
  fertig gewachsen war: zwei Bewegungen nacheinander für das, was eine einzige
  Geste sein sollte. Das Ziel wird jetzt in jedem Frame neu erfragt, sodass das
  Scrollen der wachsenden Seite folgt und beides gemeinsam ankommt.

- **Raumkarte: Ohne Animationen wurde gar nicht ins Sichtfeld gescrollt.** Der
  Zweig, der die Faltanimation überspringt, kehrte vor dem Scrollen zurück — eine
  Karte, die sich unter den Bildrand öffnet, blieb also dort. Auch ohne
  Animationen muss sie zu sehen sein.

- **Raumkarte: Das Ins-Bild-Holen kam zu spät und hörte zu tief auf.** Es wartete
  das Aufklappen ab und scrollte dann — das wirkt wie zwei Bewegungen mit einer
  Pause dazwischen. Das Ziel steht schon fest, bevor die Karte hineinwächst, also
  laufen beide jetzt gemeinsam. Und es scrollte bündig zum Fensterrand, womit auf
  einem Dashboard mit angedockter Navigationsleiste die letzte Zeile darunter
  verschwand. Was über den unteren Rand gelegt ist, wird jetzt gemessen und
  freigehalten.

- **Raumkarten-Editor: Die Fensterliste war ein Textfeld.** Entitäts-IDs, die
  niemand auswendig tippt, wurden als kommagetrennter Text verlangt. Jetzt
  derselbe Wähler wie bei der Leistungsliste, gefiltert auf Fenster-, Tür- und
  Öffnungssensoren.

- **Raumkarten-Editor: Ein Kartentyp zeigte seinen Übersetzungsschlüssel.** Die
  Beschriftung wurde per Zeichenkettenoperation aus dem Typ abgeleitet, und aus
  `climate-card-mini` wurde ein Schlüssel, den es nicht gibt — mit einem Cast
  davor, der den Compiler daran hinderte, das zu sagen. Jeder Typ trägt jetzt
  seinen eigenen Schlüssel, zur Bauzeit geprüft.

- **Raumkarten-Editor: Der Kategorien-Bereich erschien auch im manuellen Modus.**
  Er konfiguriert Kacheln, die in diesem Modus niemand zeichnet — ein Abschnitt
  voller wirkungsloser Schalter, samt einer Liste erkannter Kategorien, die
  aktiv aussah und nichts steuerte.

- **Raumkarte: ein festes Blau als Akzent.** Ein Raum ist ein Ort und keine
  Datenart mit eigener Farbe; er folgt jetzt dem Akzent des Dashboards — unter
  einem Material-You-Theme also dem Ton des Hintergrundbilds statt als einziges
  Element auf dem Bildschirm nichts vom Theme zu wissen.

- **Energiekarte: Der Monatswert eines Wasser- oder Gaszählers lag um den
  Faktor tausend daneben.** Für die Volumen-Geräteklassen wurde die Statistik
  immer in m³ angefordert, beschriftet wurde der Wert aber mit der Einheit der
  Entität — ein Literzähler zeigte im Monat also ein Tausendstel: aus 57 L
  Gießwasser wurden „0,06 L". Die Tagesansicht stimmte, weil dieser Weg gar
  keine Einheit anfordert; dieselbe Entität widersprach sich also selbst.
  Angefordert wird jetzt die Einheit, in der die Zahl auch ausgegeben wird.
  Mehrere Quellen in gemischten Einheiten addieren sich weiterhin korrekt: sie
  werden auf die Einheit der ersten Entität normalisiert statt auf m³.

## [2.2.0]

### Added

- **M3 Humidifier Card** (`m3-humidifier-card`) — target humidity, mode, fan
  speed and a device's extras in one card. Home Assistant's own humidifier card
  cannot set a fan speed, so the usual answer is a second card beside it; this
  is the one card. Asked for by the community.

  It does not insist that `entity` is a `humidifier`. Plenty of dehumidifiers
  are exposed as a switch plus a number plus a sensor, so `current_entity`,
  `target_entity` and `action_entity` say where the readings come from when the
  main entity does not carry them. Modes come from `available_modes`, from a
  `select`, or from an explicit list with a name, icon and colour each. The fan
  row reads a fan's `preset_modes`, a fan's percentage, or a `select`'s options.
  `layout` sets the order of the four blocks and hides the ones left out — one
  mechanism rather than an array plus show_* flags that can disagree with it.

  `action` is optional in the humidifier contract and many integrations omit
  it; without it the card infers drying or humidifying from the direction
  between current and target rather than showing nothing.

- **M3 Calendar Card** (`m3-calendar-card`) — an agenda and a month grid for
  any number of calendars, replacing Home Assistant's built-in calendar card in
  this suite's design language. Asked for in the repo's feedback.

  Events come from `calendar.get_events`, not from the entity attributes, which
  carry only the next event. Multi-day events appear under every day they touch
  with "day 2 of 3", a running event is tinted and badged, past ones fade, and a
  calendar that cannot be reached is named rather than silently dropped —
  showing four of five calendars without saying so would be worse.

- **`src/shared/ha-calendar.ts`** — the fetching, with one cache for the page so
  a month view and an agenda view of the same calendars make one request between
  them rather than two.
- **`src/shared/drag-throttle.ts`** — the drag throttle the light card's three
  sliders used, moved out when the humidifier card's target slider became the
  second user rather than copied.

- **M3 Leak Card — `max_visible`.** The same "show N more" toggle the power
  list, battery, NAS, updates and occupancy cards already had; the leak card
  only had the all-or-nothing `collapse_ok`. The limit steps aside during an
  alarm, because whichever sensor is wet has to be on screen without another
  tap.

- **M3 Climate Overview — `tile_tap_action: thermostat`.** A tap on a room
  opened the sensor's dialog, which is its history graph; it can now open that
  room's thermostat instead — `m3-climate-card-mini`, floating over the card and
  adjustable there. The thermostat is found in the room's own Home Assistant
  area — or, for a room that has no area because its sensors group by device,
  on that same device, which is how a thermostat reporting its own room
  temperature is found — or named per room with `climate_entity`. A room with
  no thermostat keeps the graph rather than going dead. Asked for on Reddit;
  the default is unchanged.

- **M3 Room Card — folding.** `collapsible: true` puts a chevron in the header
  and folds the card down to it. The subtitle stays, because "occupied · 3
  devices on" is exactly what a folded room still needs to say. The state
  persists per browser, or across devices in an `input_boolean`.
- **`src/shared/collapse-state.ts`** — the fold-state rule, shared by the
  heading and room cards so the two cannot drift.

- **M3 Room Card** (`m3-room-card`) — one card per area. Point it at a Home
  Assistant area and it works out the rest: which kinds of device are in the
  room, what each of them is doing, the climate readings, and whether anyone is
  in there. Nine categories are built in, `extra_domains` adds more, and a tile
  appears only for a category that actually has an entity in the room.

  The badge under each tile is the point of it: with several devices it counts
  them (`2/4`), with one it says what that device is doing — the fan's step,
  the thermostat's target, the media title, the blind's position. Entities Home
  Assistant marks as configuration or diagnostic are left out, which is what
  makes the switch category usable at all: on the author's install a living
  room holds 32 switches, of which 2 are things a person would call a switch.

  A tile holding several devices opens a picker on tap rather than switching all
  of them: a room's four lights are four decisions, not one. "All off" and "All
  on" are there for when it really is one. Individual devices can also be
  excluded in the editor, which is where a plug's indicator light goes when its
  integration does not mark it as diagnostic. Each category picks what its
  second line says — count, state, or nothing.

  Everything is read from the registry snapshots the frontend already keeps on
  `hass`, so discovery costs no websocket round-trip and can run in the render
  path, memoised against the registry object so the walk happens once per tick
  no matter how many room cards are on the dashboard.

- **M3 Heading Card** (`m3-heading-card`) — section headings for the space
  between cards, in four variants: a plain icon and title, one with a count chip
  and an action button, a divider rule with a small-caps label, and a
  collapsible one that folds away the cards below it. It draws no card of its
  own — no frame, no glass, no shadow — so it reads as a label for what follows
  rather than as another tile.

  Collapsing hides the sibling cards in the browser and writes nothing to the
  dashboard configuration, so it is a view state and not an edit. That depends
  on Home Assistant's own DOM, so every step is a check rather than an
  assumption and an unrecognised layout falls back to the plain variant: an
  arrow that visibly does nothing is worse than no arrow. The state persists in
  `localStorage`, or in an `input_boolean` when one is configured, which also
  syncs it across devices.

- **M3 Status Card** (`m3-status-card`) — shows a value large and with meaning:
  a number, a piece of text, or a yes/no state, from any entity. The point of
  the card is the mapping in between: a `states` rule list turns `off` into a
  red "No" with a cross, or a number under 20 into a warning colour, without a
  template sensor to do it. Five presets (`yes_no`, `on_off`, `ok_problem`,
  `open_closed`, `traffic`) supply ready-made rule lists in the dashboard's own
  language, and a card's own rules are tried first, so a preset can be adjusted
  without being replaced.

  One value gets the large hero treatment, several get a grid or a row list. A
  `toggle` tap switches the shown state over at once instead of waiting for
  Home Assistant to confirm it, so a "medication given" card cannot be tapped
  twice by someone who thinks the first tap missed. An optional trend chip
  compares against the same entity 24 hours ago, with `trend_inverted` for the
  values where falling is the win.

- **`src/shared/actions.ts`** — the seven-branch tap/hold action handler, moved
  out of the button card so the status card's `toggle` and `call-service` use
  the same code rather than a second copy.

- **M3 Clock Card** (`m3-clock-card`) — a clock in five styles: rounded tiles,
  digits inside lobed shapes, lockscreen typography, an organic analogue dial,
  and a sixty-segment ring. It reads no entity, so it works on any dashboard
  without setting anything up; the optional alarm, sun, day-progress and
  second-time-zone extras are the only parts that need one.

  The card only redraws while it is on screen — a clock on a wall tablet would
  otherwise animate for weeks to an empty room — and styles with nothing moving
  between whole seconds drop to a timer that wakes on the minute. Measured on a
  35-card dashboard: 12 renders in 12 seconds against roughly 1440 frames, and
  zero ticks while scrolled out of view.

- **`src/shared/shapes.ts`** — the lobed-shape generator behind those styles.
  The cookie, clover, flower and scallop shapes Material 3 Expressive uses are
  one curve with different settings, so one generator covers the family. Useful
  to any card in the suite, not just the clock.

### Fixed

- **M3 Cost Card sent a wildly wrong number to your phone.** Its notification
  automation multiplied `states(entity)` by the price. For a
  `total_increasing` sensor that state is the *meter reading*, not the month's
  consumption — so on the author's install the card said **112.66 €** for
  August while its own notification said **26,844.38 €**: 72,926.89 kWh times
  36.81 ct. The card was right; it reads long-term statistics, which is
  precisely why nobody noticed the notification disagreeing with it.

  The automation now calls `recorder.get_statistics` and sums the same daily
  buckets the card sums, with the same statistic type and the same unit
  normalisation, so the two cannot disagree again. A template can reach neither
  statistics nor history, so this had to become an action rather than a
  variable — and the budget mode's trigger had to change with it, since a
  trigger's `value_template` cannot call a service. It checks every half hour
  instead and stays once-a-month by asking itself when it last fired.

  Two smaller things fell out of the same investigation. The notification's
  entity picker had no default, which invited exactly this: the card was
  reading one sensor while its own notification read another. It now defaults
  to the card's entity, and choosing a different one says why that is worth a
  second look. And the old check for a meter's reset cycle is gone — it needed
  both `last_reset` and `next_reset`, went quiet on a sensor carrying only the
  first, and no longer matters now that the month is summed from statistics.

  **An automation created before this fix keeps its old template.** Open the
  card's notification settings and save again, or check the automation by
  hand.

- **M3 Heading Card — the divider was barely visible, in four separate ways.**
  Found while photographing the card for the README, and each one had to be
  measured rather than eyeballed:

  - Its **rules** were a tint of 18, which is 1.78:1 against a dark card and
    1.43:1 against a light one — invisible. Every other tint in the suite (6–22)
    sits *behind an icon*, where the icon carries the contrast and the fill only
    hints; a rule has nothing on top of it and has to reach 3:1 by itself. Now
    52, giving 5.47:1 and 3.30:1.
  - Its **label** sat at `opacity: 0.42`: 4.02:1 dark, 2.58:1 light, against a
    target of 4.5:1. Now 0.65. The house value for a muted label is 0.6, which
    still misses a light card at 4.35:1, so this sits above it on purpose.
  - **`color` never reached the divider at all.** It drove the icon, badge,
    action and arrow, but the rules were hardcoded to `--primary-text-color`, so
    setting a colour on a divider silently did nothing. It now drives both parts,
    and the label takes the colour at full strength — someone who names a colour
    means that colour, not a muted version of it.
  - Its **label was 10px while the titles were 15**, which read as a different
    kind of element rather than as the same heading in another variant. Both now
    come from one place, so `title_size` moves them together.

- **M3 Light Card showed the brightness twice.** The percentage stood under the
  lamp's name and again above the slider handle. The subtitle is the live one —
  it already follows the value while the handle is being dragged — and it is
  what every other card puts in that spot, so the label on the slider is gone.

- **`tintOn` on a dark surface** returned a CSS `color-mix` string rather than a
  colour. `tintInk` feeds that back in as the surface to measure ink against,
  and an unparseable surface means the ink comes back unchanged — so `tintInk`
  has been a silent no-op in every dark theme since it was written. Benign
  until now, because a light accent on its own dark tint contrasts well by
  accident.

---

**Deutsche Fassung**

### Neu

- **M3 Humidifier Card** (`m3-humidifier-card`) — Zielfeuchte, Modus,
  Lüfterstufe und die Zusatzfunktionen eines Geräts in einer Karte. Die
  eingebaute humidifier-Karte von Home Assistant kann keine Lüftergeschwindigkeit,
  deshalb steht üblicherweise eine zweite Karte daneben; das hier ist die eine.
  Aus der Community gewünscht.

  Sie setzt nicht voraus, dass `entity` eine `humidifier`-Entität ist. Viele
  Entfeuchter erscheinen als Schalter plus `number` plus `sensor`, deshalb sagen
  `current_entity`, `target_entity` und `action_entity`, woher die Werte kommen,
  wenn die Hauptentität sie nicht trägt. Modi kommen aus `available_modes`, aus
  einem `select` oder aus einer eigenen Liste mit Name, Icon und Farbe je Modus.
  Die Lüfterzeile liest `preset_modes` eines Lüfters, dessen Prozentwerte oder
  die Optionen eines `select`. `layout` bestimmt die Reihenfolge der vier Blöcke
  und blendet die weggelassenen aus — ein Mechanismus statt einer Liste plus
  `show_*`-Schaltern, die sich widersprechen können.

  `action` ist im humidifier-Vertrag optional und wird von vielen Integrationen
  weggelassen; fehlt es, leitet die Karte Ent- oder Befeuchten aus der Richtung
  zwischen Ist und Ziel ab, statt nichts zu zeigen.

- **M3 Calendar Card** (`m3-calendar-card`) — Agenda und Monatsraster für
  beliebig viele Kalender, als Ersatz für die eingebaute Kalenderkarte in der
  Designsprache dieser Suite. Aus dem Repo-Feedback gewünscht.

  Die Termine kommen über `calendar.get_events`, nicht aus den Attributen der
  Entität — die tragen nur den nächsten Termin. Mehrtägige Termine erscheinen an
  jedem betroffenen Tag mit „Tag 2 von 3", ein laufender Termin ist getönt und
  mit Abzeichen versehen, vergangene verblassen, und ein nicht erreichbarer
  Kalender wird benannt statt stillschweigend weggelassen — vier von fünf
  Kalendern zu zeigen, ohne es zu sagen, wäre schlimmer.

- **`src/shared/ha-calendar.ts`** — der Datenabruf, mit einem Zwischenspeicher
  je Seite: Eine Monats- und eine Agenda-Ansicht derselben Kalender machen
  zusammen eine Anfrage statt zwei.
- **`src/shared/drag-throttle.ts`** — die Ziehdrosselung der drei Regler der
  Light Card, herausgelöst statt kopiert, als der Feuchte-Regler der zweite
  Nutzer wurde.

- **M3 Leak Card — `max_visible`.** Derselbe „N weitere anzeigen"-Umschalter,
  den Power-List, Batterie, NAS, Updates und Belegung längst haben; die
  Leak-Karte hatte nur das Alles-oder-nichts von `collapse_ok`. Im Alarmfall
  tritt die Begrenzung zurück, denn welcher Sensor nass ist, muss ohne zweiten
  Tap sichtbar sein.

- **M3 Climate Overview — `tile_tap_action: thermostat`.** Ein Tap auf einen
  Raum öffnete den Sensordialog, also dessen Verlaufsgraphen; er kann jetzt
  stattdessen das Thermostat des Raums öffnen — `m3-climate-card-mini`,
  schwebend über der Karte und dort bedienbar. Gefunden wird es im Bereich des
  Raums — oder, wenn ein Raum mangels Bereich über sein Gerät gruppiert wird,
  an ebendiesem Gerät, womit ein Thermostat gefunden wird, das seine eigene
  Raumtemperatur meldet — oder je Raum über `climate_entity` benannt. Ein Raum
  ohne Thermostat behält den Verlauf, statt tot zu sein. Auf Reddit gewünscht;
  die Vorgabe bleibt unverändert.

- **M3 Room Card — Einklappen.** `collapsible: true` setzt einen Pfeil in die
  Kopfzeile und klappt die Karte auf ebendiese zusammen. Der Untertitel bleibt
  stehen, denn „belegt · 3 Geräte aktiv" ist genau das, was ein eingeklappter
  Raum noch sagen muss. Der Zustand bleibt je Browser erhalten oder
  geräteübergreifend in einem `input_boolean`.
- **`src/shared/collapse-state.ts`** — die Regel für den eingeklappten Zustand,
  gemeinsam genutzt von Heading- und Room-Karte, damit beide nicht auseinanderlaufen.

- **M3 Room Card** (`m3-room-card`) — eine Karte je Bereich. Man gibt ihr einen
  Bereich aus Home Assistant, den Rest findet sie selbst: welche Gerätearten im
  Raum hängen, was jede davon tut, die Klimawerte und ob jemand da ist. Neun
  Kategorien sind eingebaut, `extra_domains` ergänzt weitere, und eine Kachel
  erscheint nur für eine Kategorie, die im Raum tatsächlich eine Entität hat.

  Der Text unter der Kachel ist der eigentliche Punkt: Bei mehreren Geräten
  zählt er (`2/4`), bei einem sagt er, was dieses Gerät tut — die Stufe des
  Lüfters, die Zieltemperatur, den Medientitel, die Rollo-Position. Entitäten,
  die Home Assistant als Konfiguration oder Diagnose markiert, bleiben draußen;
  erst das macht die Schalter-Kategorie überhaupt brauchbar: Im Wohnzimmer der
  Testinstallation liegen 32 Schalter, von denen 2 das sind, was ein Mensch
  einen Schalter nennt.

  Eine Kachel mit mehreren Geräten öffnet beim Tap eine Auswahl, statt alle
  umzuschalten: Die vier Lampen eines Raums sind vier Entscheidungen, nicht
  eine. „Alles aus“ und „Alle an“ stehen für die Fälle bereit, in denen es doch
  nur eine ist. Einzelne Geräte lassen sich außerdem im Editor abwählen — dort
  landet etwa die Status-LED einer Steckdose, wenn ihre Integration sie nicht
  als Diagnose markiert. Jede Kategorie bestimmt selbst, was ihre zweite Zeile
  zeigt: zählen, Zustand oder gar nichts.

  Alles kommt aus den Registry-Daten, die das Frontend ohnehin auf `hass`
  bereithält — die Erkennung kostet also keinen Websocket-Aufruf und darf im
  Render-Pfad laufen, memoisiert gegen das Registry-Objekt, sodass der
  Durchlauf einmal pro Tick passiert, egal wie viele Raumkarten auf dem
  Dashboard liegen.

- **M3 Heading Card** (`m3-heading-card`) — Abschnitts-Überschriften für den
  Raum zwischen den Karten, in vier Varianten: schlicht mit Icon und Titel, mit
  Zähler-Chip und Aktions-Button, als Trennstrich mit Label in Versalien und
  aufklappbar mit Einklappen der Karten darunter. Sie zeichnet keine eigene
  Karte — kein Rahmen, kein Glas, kein Schatten —, damit sie als Beschriftung
  für das Folgende gelesen wird und nicht als weitere Kachel.

  Das Einklappen blendet die Geschwisterkarten im Browser aus und schreibt
  nichts in die Dashboard-Konfiguration; es ist damit ein Anzeigezustand und
  keine Bearbeitung. Das hängt vom DOM von Home Assistant ab, deshalb ist jeder
  Schritt eine Prüfung und keine Annahme, und ein unbekanntes Layout fällt auf
  die schlichte Variante zurück: Ein Pfeil, der sichtbar nichts tut, ist
  schlimmer als gar keiner. Der Zustand bleibt im `localStorage` erhalten oder,
  wenn konfiguriert, in einem `input_boolean` — dann gilt er geräteübergreifend.

- **M3 Status Card** (`m3-status-card`) — zeigt einen Wert groß und mit
  Bedeutung: eine Zahl, einen Text oder einen Ja/Nein-Zustand, aus beliebigen
  Entitäten. Der eigentliche Punkt ist die Zuordnung dazwischen: Eine
  `states`-Regelliste macht aus `off` ein rotes „Nein“ mit Kreuz oder aus einer
  Zahl unter 20 eine Warnfarbe — ohne Template-Sensor. Fünf Vorlagen (`yes_no`,
  `on_off`, `ok_problem`, `open_closed`, `traffic`) liefern fertige Regellisten
  in der Sprache des Dashboards, und eigene Regeln werden zuerst geprüft: Eine
  Vorlage lässt sich anpassen, ohne sie zu ersetzen.

  Ein Wert bekommt die große Hero-Darstellung, mehrere ein Raster oder eine
  Zeilenliste. Ein `toggle`-Tap schaltet die Anzeige sofort um, statt auf die
  Bestätigung von Home Assistant zu warten — so tippt niemand ein zweites Mal,
  weil der erste Tap scheinbar nichts getan hat. Ein optionaler Trend-Chip
  vergleicht mit derselben Entität vor 24 Stunden, mit `trend_inverted` für die
  Werte, bei denen Fallen der Gewinn ist.

- **`src/shared/actions.ts`** — der Aktions-Handler mit seinen sieben Zweigen,
  aus der Button-Karte herausgelöst, damit `toggle` und `call-service` der
  Status-Karte denselben Code nutzen statt einer zweiten Kopie.

- **M3 Clock Card** (`m3-clock-card`) — eine Uhr in fünf Stilen: runde Kacheln,
  Ziffern in gelappten Formen, Sperrbildschirm-Typografie, ein organisches
  analoges Zifferblatt und ein Ring aus sechzig Segmenten. Sie liest keine
  Entität und läuft damit auf jedem Dashboard ohne Einrichtung; nur die
  optionalen Extras — Wecker, Sonne, Tagesfortschritt, Zweitzeitzonen —
  brauchen eine.

  Die Karte zeichnet nur neu, solange sie sichtbar ist — eine Uhr auf einem
  Wandtablet würde sonst wochenlang für einen leeren Raum animieren — und Stile
  ohne Bewegung zwischen den Sekunden schalten auf einen Minutentimer um. Auf
  einem Dashboard mit 35 Karten gemessen: 12 Renders in 12 Sekunden bei rund
  1440 Frames, und null Ticks außerhalb des Sichtbereichs.

- **`src/shared/shapes.ts`** — der Formengenerator dahinter. Cookie, Kleeblatt,
  Blüte und Scallop sind dieselbe Kurve mit anderen Werten, also deckt ein
  Generator die ganze Familie ab. Für jede Karte der Suite nutzbar, nicht nur
  für die Uhr.

### Behoben

- **M3 Cost Card schickte eine völlig falsche Zahl aufs Handy.** Ihre
  Benachrichtigungs-Automation multiplizierte `states(entity)` mit dem Preis.
  Bei einem `total_increasing`-Sensor ist dieser Zustand aber der
  *Zählerstand*, nicht der Verbrauch des Monats — auf der Testinstallation
  meldete die Karte für August **112,66 €**, ihre eigene Benachrichtigung
  dagegen **26 844,38 €**: 72 926,89 kWh mal 36,81 ct. Die Karte lag richtig,
  sie liest die Langzeitstatistik; genau deshalb fiel der Widerspruch nie auf.

  Die Automation ruft jetzt `recorder.get_statistics` auf und summiert
  dieselben Tageswerte wie die Karte, mit derselben Statistik-Art und derselben
  Einheiten-Normalisierung — beide können also nicht mehr auseinanderlaufen.
  Ein Template erreicht weder Statistiken noch Verlauf, deshalb musste daraus
  eine Aktion statt einer Variablen werden. Und der Auslöser des
  Budget-Modus musste mit: Das `value_template` eines Triggers kann keinen
  Dienst aufrufen. Er prüft nun halbstündlich und bleibt trotzdem einmal im
  Monat, indem er sich selbst fragt, wann er zuletzt ausgelöst hat.

  Zwei kleinere Dinge fielen dabei mit ab. Das Auswahlfeld für die Entität der
  Benachrichtigung hatte keine Vorgabe — genau die Einladung zu diesem Fehler:
  Die Karte las den einen Sensor, ihre eigene Meldung einen anderen. Es steht
  jetzt auf der Entität der Karte, und eine abweichende Wahl sagt, warum sie
  einen zweiten Blick verdient. Und die alte Prüfung des Zählerzyklus ist
  entfallen: Sie brauchte `last_reset` **und** `next_reset`, schwieg bei einem
  Sensor mit nur dem ersten, und ist gegenstandslos, seit der Monat aus
  Statistiken summiert wird.

  **Eine vor dieser Behebung angelegte Automation behält ihr altes Template.**
  Die Benachrichtigungs-Einstellungen der Karte erneut speichern oder die
  Automation von Hand prüfen.

- **M3 Heading Card — die Trennlinie war auf vier verschiedene Weisen kaum zu
  sehen.** Aufgefallen beim Fotografieren der Karte fürs README, und jeder Punkt
  musste gemessen werden statt geschätzt:

  - Ihre **Linien** hatten eine Tönung von 18, das sind 1,78:1 auf dunkler und
    1,43:1 auf heller Karte — unsichtbar. Alle übrigen Tönungswerte der Suite
    (6–22) liegen *hinter einem Icon*, wo das Icon den Kontrast trägt und die
    Fläche nur andeutet; eine Linie hat nichts über sich und muss die 3:1 selbst
    erreichen. Jetzt 52, also 5,47:1 und 3,30:1.
  - Ihre **Beschriftung** stand auf `opacity: 0.42`: 4,02:1 dunkel, 2,58:1 hell,
    bei einem Ziel von 4,5:1. Jetzt 0,65. Der Hauswert für gedämpfte
    Beschriftungen ist 0,6, der eine helle Karte mit 4,35:1 noch verfehlt —
    dieser Wert liegt also mit Absicht darüber.
  - **`color` erreichte die Trennlinie überhaupt nicht.** Die Option steuerte
    Icon, Zähler, Aktionsknopf und Pfeil, aber die Linien standen fest auf
    `--primary-text-color`; eine Farbe auf einer Trennlinie tat also stillschweigend
    nichts. Sie steuert jetzt beide Teile, und die Beschriftung übernimmt die
    Farbe in voller Stärke — wer eine Farbe nennt, meint diese Farbe und nicht
    eine gedämpfte Fassung davon.
  - Ihre **Beschriftung war 10px groß, die Titel 15px**, was sie als andere Art
    von Element erscheinen ließ statt als dieselbe Überschrift in einer anderen
    Variante. Beide kommen jetzt aus einer Quelle, `title_size` bewegt sie
    zusammen.

- **M3 Light Card zeigte die Helligkeit doppelt.** Die Prozentangabe stand
  unter dem Namen der Lampe und noch einmal über dem Reglergriff. Die
  Unterzeile ist die lebende Anzeige — sie folgt dem Wert schon während des
  Ziehens — und sie ist das, was jede andere Karte an dieser Stelle zeigt; die
  Marke am Regler ist deshalb entfallen.

- **`tintOn` auf dunkler Fläche** gab einen CSS-`color-mix`-String zurück statt
  einer Farbe. `tintInk` reicht genau das als Bezugsfläche zurück, und eine
  nicht auflösbare Fläche heißt: Die Tinte kommt unverändert zurück — `tintInk`
  war damit in jedem dunklen Theme still wirkungslos, seit es geschrieben
  wurde. Bis jetzt folgenlos, weil ein heller Akzent auf seiner eigenen dunklen
  Tönung zufällig gut kontrastiert.

## [2.1.0]

The light theme release. Accent colours are now corrected at render time
against the surface they are actually drawn on, so the palette reads as
deliberate rather than washed out. Alongside that: a large rendering-cost
reduction, a masonry layout fix, and calendar support for the waste card.

### Added

- **M3 Waste Card — `calendar_entity`.** Read the schedule from a calendar
  whose events name the bin, instead of (or alongside) one day-count sensor per
  bin. Streams from both sources are merged; a sensor wins over a calendar entry
  with the same name.
- **Contrast tooling.** `npm run test:contrast` unit-tests the colour maths, and
  `test/contrast-audit.js` measures the *rendered* page — paste it into the
  browser console on a dashboard and run it once per theme. See
  `docs/TESTING.md`.

### Fixed

- **Accent colours in a light theme.** The 2.0 known issue is resolved. The
  palette is built for dark backgrounds — all thirteen colours fall below 4.5:1
  on a light card and all thirteen pass on a dark one — so accents used as text
  or as a data fill are now moved to their target contrast at render time. The
  correction keeps the hue and lifts the saturation rather than blending toward
  black: `#85b7eb` becomes `#0b6ed5`, not a grey-blue. Measured on a live
  35-card dashboard, the light theme now reports three findings and the dark
  theme four, and all three of the light ones appear in the dark list too —
  they are long-standing design choices, not theme faults.
- **Content on tinted surfaces.** Chips, icon wells, expand toggles and count
  badges took their colour from the card while sitting on a tint of the same
  hue, which rendered `#81c784` on `#9cdc9f` — 1.26:1. Ink is now measured
  against the surface it actually sits on.
- **Tints no longer mix toward `transparent`.** 146 surfaces mixed into
  whatever was behind the card, which through a glass card is the dashboard
  wallpaper, so the same 8% wash looked different depending on the picture
  underneath. They mix into the card surface now. Gradients and deliberate
  overlays are unchanged.
- **M3 Button Card and M3 Climate Card Mini in a masonry view.** Both make
  their card a size container so paddings can scale with height, then took
  `height: 100%`. A masonry column imposes no height, the percentage fell back
  to `auto`, and `auto` on a size-contained box is zero: the button card
  rendered a squashed 37px of content inside a 0px card, and the climate-mini
  card disappeared entirely. Sections views were never affected.
- **M3 Occupancy Card — `max_visible`.** The option had no effect; the list now
  caps at the given number with the rest behind a toggle.

### Performance

- **Cards no longer re-render on unrelated state changes.** Home Assistant
  hands every card a fresh `hass` object whenever anything in the system
  changes, so one chatty power sensor re-rendered every card on the dashboard.
  Every card now declares what it reads. Cards that discover their entities by
  scanning also watch for the entity count changing, so a newly added sensor is
  still picked up.
- **M3 Power Summary — count-up animation.** The value lerp wrote to reactive
  state on every animation frame although the reading is rounded before it is
  shown, so most frames re-rendered identical text.
- Measured together on the same 35-card dashboard, 20 seconds:
  **370 renders → 12.**

### Behaviour changes

No configuration option was removed or renamed, and no default in `const.ts`
changed — existing configs load unchanged. These change what you *see*:

- **Every card in a light theme.** Accent-coloured text and data fills are
  distinctly darker and more saturated than in 2.0. This is the fix, not a side
  effect, but it is a visible change.
- **Every card.** Tinted inner fills are opaque now rather than letting the
  wallpaper through. The card itself stays translucent.
- **M3 Climate Card Mini** has a minimum height of 112px. A tile configured
  smaller than that is raised to it. 112px is the smallest height at which the
  compact layout fits without clipping, so a tile below it was cutting off its
  own content already.

---

**Deutsche Fassung**

Das Release für das helle Theme. Akzentfarben werden jetzt beim Rendern gegen
die Fläche korrigiert, auf der sie tatsächlich liegen — die Palette wirkt
dadurch gewollt statt ausgewaschen. Dazu: deutlich weniger Renderaufwand, ein
Layout-Fehler in der Masonry-Ansicht und Kalender-Unterstützung für die
Abfallkarte.

### Neu

- **M3 Waste Card — `calendar_entity`.** Abfuhrtermine aus einem Kalender
  lesen, dessen Einträge die Tonne benennen — statt oder zusätzlich zu je einem
  Tageszähler-Sensor pro Tonne. Beide Quellen werden zusammengeführt; bei
  gleichem Namen gewinnt der Sensor.
- **Werkzeuge für Kontrastprüfung.** `npm run test:contrast` testet die
  Farbmathematik, `test/contrast-audit.js` misst die *gerenderte* Seite — in die
  Browser-Konsole eines Dashboards einfügen und je Theme einmal ausführen.
  Siehe `docs/TESTING.md`.

### Behoben

- **Akzentfarben im hellen Theme.** Die bekannte Einschränkung aus 2.0 ist
  erledigt. Die Palette ist für dunkle Hintergründe gebaut — alle dreizehn
  Farben fallen auf heller Karte unter 4,5:1 und bestehen auf dunkler — deshalb
  werden Akzente als Text oder als Datenfläche jetzt zur Laufzeit auf ihren
  Zielkontrast gezogen. Die Korrektur hält den Farbton und hebt die Sättigung,
  statt Richtung Schwarz zu blenden: `#85b7eb` wird `#0b6ed5`, kein Graublau.
  Auf einem Dashboard mit 35 Karten gemessen meldet das helle Theme jetzt drei
  Funde, das dunkle vier — und alle drei hellen stehen auch in der dunklen
  Liste. Es sind also langjährige Gestaltungsentscheidungen, keine
  Theme-Fehler.
- **Inhalt auf getönten Flächen.** Chips, Icon-Felder, Aufklapp-Umschalter und
  Zähler-Badges nahmen ihre Farbe von der Karte, saßen aber auf einer Tönung
  desselben Farbtons — das ergab `#81c784` auf `#9cdc9f`, also 1,26:1. Die
  Schrift wird jetzt gegen die Fläche gemessen, auf der sie wirklich liegt.
- **Tönungen mischen nicht mehr gegen `transparent`.** 146 Flächen mischten
  gegen das, was hinter der Karte lag — durch eine Glaskarte also gegen die
  Hintergrundtapete, sodass derselbe 8-%-Schleier je nach Bild anders aussah.
  Sie mischen jetzt in die Kartenfläche. Gradienten und bewusste Überlagerungen
  bleiben unverändert.
- **M3 Button Card und M3 Climate Card Mini in der Masonry-Ansicht.** Beide
  machen ihre Karte zum Größen-Container, damit Polster mit der Höhe skalieren
  können, und nahmen dann `height: 100%`. Eine Masonry-Spalte gibt keine Höhe
  vor, der Prozentwert fiel auf `auto` zurück, und `auto` ist auf einem
  größen-kontenierten Element null: Die Button-Karte zeigte 37 px gequetschten
  Inhalt in einer 0-px-Karte, die Mini-Klimakarte verschwand ganz.
  Sections-Ansichten waren nie betroffen.
- **M3 Occupancy Card — `max_visible`.** Die Option hatte keine Wirkung; die
  Liste wird jetzt bei der angegebenen Zahl gekappt, der Rest liegt hinter
  einem Umschalter.

### Geschwindigkeit

- **Karten rendern nicht mehr bei fremden Zustandsänderungen.** Home Assistant
  übergibt jeder Karte ein frisches `hass`-Objekt, sobald sich irgendwo im
  System etwas ändert — ein einzelner geschwätziger Stromsensor rendert so das
  ganze Dashboard neu. Jede Karte deklariert jetzt, was sie liest. Karten, die
  ihre Entitäten selbst suchen, beobachten zusätzlich die Anzahl der Entitäten,
  damit ein neu hinzugefügter Sensor weiterhin gefunden wird.
- **M3 Power Summary — Zähl-Animation.** Die Interpolation schrieb pro
  Animationsframe in reaktiven Zustand, obwohl der Wert vor der Anzeige
  gerundet wird — die meisten Frames rendern also identischen Text.
- Zusammen gemessen, dasselbe Dashboard mit 35 Karten, 20 Sekunden:
  **370 Renders → 12.**

### Achtung beim Update

Keine Konfigurationsoption wurde entfernt oder umbenannt, kein Standardwert in
`const.ts` hat sich geändert — bestehende Configs laden unverändert. Diese
Punkte ändern aber, was man **sieht**:

- **Alle Karten im hellen Theme.** Akzentfarbener Text und Datenflächen sind
  deutlich dunkler und gesättigter als in 2.0. Das ist die Behebung, kein
  Nebeneffekt — aber eine sichtbare Änderung.
- **Alle Karten.** Getönte Innenflächen sind jetzt deckend, statt die Tapete
  durchscheinen zu lassen. Die Karte selbst bleibt durchscheinend.
- **M3 Climate Card Mini** hat eine Mindesthöhe von 112 px. Eine kleiner
  konfigurierte Kachel wird darauf angehoben. 112 px ist die kleinste Höhe, bei
  der das kompakte Layout ohne Abschneiden passt — eine kleinere Kachel schnitt
  ihren Inhalt vorher bereits ab.

## [2.0.0]

Großes Funktions-Release: sechs neue Karten (23 → 29), optionale
Benachrichtigungen für mehrere Karten, eine überarbeitete Media Card und eine
von Grund auf neu strukturierte README. Enthält alle seit 1.9.0 gesammelten
Arbeiten (die zwischenzeitliche 1.9.1 wurde nie separat veröffentlicht und ist
hier aufgegangen).

### Bekannte Einschränkungen

- **Akzentfarben im hellen Theme**: Die Palette ist für dunkle Hintergründe
  entworfen (`#a58fe8` erreicht auf Weiß nur 2,4:1, auf `#1c1c1c` dagegen
  6,2:1). Werte, die in der Akzentfarbe gesetzt sind, wirken im hellen Theme
  deshalb blass. Kartenflächen und getönte Flächen sind mit dieser Version
  korrigiert; die rund 155 Vordergrund-Stellen über 17 Karten folgen in
  2.0.1, zusammen mit einer Überarbeitung der Palette.

### Achtung beim Update

Keine Konfigurationsoption wurde entfernt oder umbenannt, und kein Standardwert
in `const.ts` hat sich geändert — bestehende Configs laden unverändert. Diese
Punkte ändern aber das **Verhalten**, ohne dass man etwas anpasst:

- **M3 Media Card**: Die rechte Zeitangabe zeigt jetzt die **Restzeit mit
  Minuszeichen** statt der Gesamtdauer. Zurück mit `time_display: total`.
- **M3 Media Card**: Führende Tracknummern verschwinden aus dem Titel. Zurück
  mit `strip_track_number: false`.
- **M3 Media Card**: Bei Playern mit `BROWSE_MEDIA` erscheint die
  Bibliothekszeile, und die Transportknöpfe sind größer — **die Karte wird
  höher** und kann Dashboard-Layouts verschieben. Die Zeile lässt sich mit
  `show_browser: false` abschalten.
- **M3 Media Card**: Der Fortschritt ist wieder ein Wellen-Indikator statt
  einer geraden Linie.
- **M3 Button Card mit `show_slider: true`**: Ein Tap setzt jetzt den Wert an
  der getippten Position, statt auf die Tap-Aktion durchzufallen. Zum Schalten
  dient jetzt das Icon, dessen Standardaktion im Slider-Modus von More-Info auf
  den Domänen-Toggle wechselt — zurück mit `icon_tap_action: more-info`. Karten
  **ohne** `show_slider` sind nicht betroffen.
- **M3 Light Card**: Die Wellen-Geometrie ist schlanker (Strichstärke 14 → 6).
- **Alle Karten**: Glas-Hintergrund und getönte Flächen (Icon-Felder,
  Kacheln, Zeilen) werden jetzt aus der Kartenfläche gemischt statt gegen
  `transparent`. Im dunklen Theme ist der Unterschied
  minimal (die Karten werden leicht blickdichter), im hellen ist er groß —
  siehe „Behoben".

### Neu
- **M3 Cover Card** (`custom:m3-cover-card`): Rollladen- und
  Abdeckungssteuerung, die sich an die Fähigkeiten der Entität anpasst —
  Position, Lamellen-Neigung oder nur Auf/Zu, je nach `supported_features`.
  Einzel- und Gruppenmodus. Für Geräte ohne eigene Cover-Entität — etwa
  FingerBot-Antriebe an getrennten Schaltern — gibt es den `switch_pair`-Modus
  mit Auf-/Ab-/(optional) Stopp-Schalter; wo das Gerät keine Rückmeldung
  liefert, zeigt ein kurzes Tastenfeedback den ausgelösten Befehl.
- **M3 Leak Card** (`custom:m3-leak-card`): Überblick über Feuchte- und
  Leck-Sensoren mit den Zuständen OK, Alarm und „veraltet" (kein aktuelles
  Update). Optionaler Absperr-Knopf, der die Domäne der Absperr-Entität
  erkennt (`valve` / `switch` / `cover`). Optionale Benachrichtigung bei
  Wasseralarm.
- **M3 Waste Card** (`custom:m3-waste-card`): Abfuhrtermine als Hero mit
  „nächste Abfuhr in N Tagen", einer Zeitleiste über die nächsten zwei Wochen
  und einer Zeile je Tonne. Info- und Erinnerungsmodus, Hero-Icon einzeln oder
  mehrfach („N Tonnen"). Optionale Erinnerung zum Rausstellen zur eingestellten
  Uhrzeit. Erwartet Sensoren mit den Tagen bis zur Abfuhr (z. B. aus der
  Integration Waste Collection Schedule).
- **M3 Occupancy Card** (`custom:m3-occupancy-card`): Belegung nach Räumen
  statt nach einzelnen Sensoren. Fasst Präsenz-/Bewegungssensoren je Raum
  zusammen, zeigt „X von Y Räumen belegt" und je Raum „belegt/frei seit …".
  Automatische Erkennung über Bereiche oder eine manuelle Sensorliste.
  Optionale Benachrichtigung, wenn ein überwachter Sensor auslöst.
- **M3 Time Card** (`custom:m3-time-card`): Bearbeitet `input_datetime`-Helfer
  im Designsystem des Projekts, in mehreren Darstellungsvarianten
  (Stepper-Felder oder Scroll-Räder). Die Sichtbarkeit des
  „Übernehmen"-Knopfs ist einstellbar.
- **M3 Todo Card** (`custom:m3-todo-card`): Einkaufs- und Aufgabenlisten im
  Designsystem des Projekts, als Ersatz für HAs eingebaute `todo-list`-Karte.
  Header mit Zähler-Chip, Eingabezeile mit Radius-Morph beim Fokus, Einträge
  mit Häkchen-Morph vom Ring zum gefüllten Squircle, und ein Aufklappbereich
  für Erledigtes samt „Erledigte löschen".
- Einträge landen wahlweise oben oder unten in der Liste (`add_position`), und
  doppelte Einträge werden abgefangen: statt einer zweiten identischen Zeile
  pulst der vorhandene Eintrag kurz auf (`prevent_duplicates`).
- Schnellwahl-Chips über der Todo-Liste, gespeist aus einer festen Liste, aus
  zuvor abgehakten Einträgen oder aus den M3 Supply Cards des Dashboards — dort
  hinterlegte Einkaufstexte erscheinen als Chip, der knappste Vorrat zuerst.
- Langes Drücken öffnet eine Todo-Zeile zum Umbenennen oder Löschen. Optional
  Gruppierung nach `Kategorie: Artikel` und Umsortieren per Ziehgriff.
- Gemeinsame Benachrichtigungs-Infrastruktur für Occupancy-, Leak- und
  Waste-Karte: ein „Benachrichtigung"-Panel im Editor mit Dienst-Auswahl,
  optionalem Titel/Text und einem Schalter. Es legt eine — standardmäßig
  deaktivierte — Automatisierung an; Occupancy und Leak lösen bei einem
  Sensorwechsel aus, Waste zeitgesteuert zur Erinnerungszeit.
- **M3 Media Card — Bibliothek und Warteschlange**: Meldet der Player
  `BROWSE_MEDIA`, öffnet eine Zeile am Fuß der Karte HAs Medienbrowser —
  Breadcrumb-Navigation, Vorschaubild oder `media_class`-Icon je Zeile, Ordner
  zum Hineinnavigieren, abspielbare Einträge per Tap. Ein zweiter Reiter zeigt
  die Warteschlange, sofern die Integration eine liefert; Cast und Spotify tun
  das nicht und bekommen den Reiter gar nicht erst. Ebenen mit tausenden
  Einträgen werden bei 100 Zeilen gekappt (`show_browser`, `default_tab`,
  `browse_height`).
- **M3 Media Card — Metadaten und Chips**: Titel zweizeilig, Interpretenzeile
  mit Radio-Fallback über `media_channel`, dritte Zeile mit Album und Jahr.
  Darunter Chips für Ausgabegerät und Quelle, optional Titelnummer, Jahr und
  Bitrate über `meta_chips`. Führende Tracknummern werden entfernt
  (`strip_track_number`), ohne Titel wie `1979` oder `365 Dreams` anzutasten.
- **M3 Media Card — Fortschritt**: Wellen-Indikator, der beim Pausieren flach
  ausläuft. Streams ohne Dauer zeigen ein wanderndes Wellensegment und einen
  „Live"-Chip. Restzeit mit Minuszeichen, umschaltbar über `time_display`.
  Spulen mit 200-ms-Drosselung.

### Geändert
- **M3 Media Card**: Transportleiste in der Reihenfolge Shuffle · Zurück ·
  Play/Pause · Vor · Repeat, mit neuen Größen. Der Play-Knopf ist der
  Zustandsanzeiger der Zeile — Kreis pausiert, Squircle beim Abspielen, mit
  überblendendem Symbol. Repeat läuft jetzt dreistufig (aus → alle → einer).
  Alle Knöpfe morphen beim Tippen kurz die Ecken ein.
- **M3 Media Card**: `FEATURE.STOP` fehlte in der Feature-Maske. Player, die
  nicht pausieren, aber stoppen können, zeigen jetzt ein Stopp-Symbol.
- **M3 Media Card**: Die Akzentfarbe aus dem Cover ist nicht mehr der
  Durchschnitt aller Pixel — der ergibt Hintergrund plus Motiv addiert, also
  meist einen entsättigten Braunton. Stattdessen wird die dominante gesättigte
  Farbe gewählt und danach auf mindestens 3,2:1 gegen die dunkle Tinte
  gebracht. Ein Cover, das vorher `#4c3d56` bei 1,71:1 lieferte (praktisch
  unsichtbares Symbol), landet jetzt bei einem lesbaren Violett. Farbwechsel
  blenden über 400 ms über.
- **M3 Button Card**: Der Slider übernimmt jetzt auch beim Tippen, nicht nur
  beim Ziehen, und bleibt bei ausgeschaltetem Licht bedienbar. Das Icon wird
  im Slider-Modus zum Schalter.
- Drags auf Slidern und Rädern werden von Swipe-Plugins des Dashboards
  abgeschirmt (`shared/swipe.ts`), damit ein seitlicher Wisch nicht die
  Ansicht wechselt.
- **M3 Counter Card**: Optionale Korrektur des Zählerstands direkt im Header
  (opt-in und mit Warnhinweis), plus Fix der ARIA-Bereichsangabe im
  12-Stunden-Format.
- Rad-Drags der neuen Zeit-/Wähl-Elemente werden von Swipe-Plugins des
  Dashboards abgeschirmt, damit ein Drehen am Rad nicht die Ansicht wechselt.
- README von Grund auf neu strukturiert: ein Einsteiger-Katalog nach
  Themenbereichen, je Karte Code, Erklärung und ein eigenes Bild sowie ein
  aktualisiertes Gesamtbild mit allen Karten. Beispiel-Entitäts-IDs
  anonymisiert.

### Behoben
- **Alle Karten im hellen Theme**: Der Glas-Hintergrund mischte seinen
  Schleier aus `--primary-text-color`. Im hellen Theme ist die dunkel, sodass
  die Fläche den Hintergrund zusätzlich verdunkelte — und darauf stand dann
  dunkler Text. Über einem dunklen Dashboard-Hintergrundbild waren die Karten
  praktisch unlesbar. Gemischt wird jetzt aus der Kartenfläche, die HA ohnehin
  themekorrekt liefert: hell im hellen Theme, dunkel im dunklen. Damit stimmt
  der Kontrast von selbst, ohne Theme-Erkennung und unabhängig davon, was
  hinter dem Dashboard liegt. Bestand seit 1.0.0.
- **Alle Karten im hellen Theme**: `tintBackground` mischte getönte Flächen
  ebenfalls gegen `transparent` — eine 14-%-Tönung war damit zu 86 %
  durchsichtig, und was durchschien, war der Schleier über dem
  Hintergrundbild. Icon-Felder, Kacheln und Balken waren dadurch kaum zu
  erkennen. Gemischt wird jetzt in die Kartenfläche, wodurch die Tönung
  definiert ist und in beiden Themes gleich stark wirkt.
- **M3 Light Card**: Die Wellenanimation rief bei jedem Frame
  `requestUpdate()` und baute damit die komplette Karte samt Farbrad neu auf,
  solange eine Lampe an war. Eine Instanz erzeugte 1820 Renders in 15 Sekunden
  — 73 % eines Dashboards mit 35 Karten. Der Frame schreibt jetzt nur noch das
  `d`-Attribut des einen Pfades: 1820 → 9.
- **M3 Media Card**: Dieselbe Ursache im Fortschrittsbalken — ein `@state`-Feld
  mit Millisekunden-Genauigkeit wurde in `updated()` neu berechnet, sodass
  jeder Render den nächsten auslöste. Die präzise Position ist jetzt entkoppelt,
  reaktiv ist nur noch die ganze Sekunde.
- **M3 Media Card**: Der Power-Knopf der Kompaktansicht trug den Icon-Namen als
  `aria-label`. Alle Icon-Knöpfe haben jetzt lokalisierte Beschriftungen.

### Leistung
- `shouldUpdate` in 15 von 29 Karten (`shared/should-update.ts`). HA weist
  `hass` bei jeder Zustandsänderung im gesamten System neu zu, sodass bisher
  jede Karte bei jedem fremden Sensor neu rendert. Umgestellte Karten rendern
  nur noch, wenn eine ihrer eigenen Entitäten sich ändert. Bewusst ausgenommen
  sind Karten mit Auto-Discovery und solche, deren Entitäten aus dem
  Energie-Dashboard, Statistiken oder der Registry stammen — dort ließe sich
  die Liste nicht vollständig ableiten, und eine unvollständige Liste würde
  eine Karte still aufhören lassen zu reagieren.
- Intl-Formatter werden zwischengespeichert statt bei jedem Aufruf neu gebaut
  (41 Stellen, teils pro Listenzeile pro Render).

### Aufgeräumt
- 27 ungenutzte Konstanten und 30 tote Übersetzungsschlüssel entfernt;
  `noUnusedLocals` und `noUnusedParameters` sind jetzt aktiv.
- Button- und Cover-Karte waren die einzigen zwei von 23 Karten mit Timern
  ohne `disconnectedCallback`; der Arm-Timeout der Leak-Karte wurde nie
  verfolgt. Alle drei räumen jetzt auf.
- Die neun kartenspezifischen `_formatNumber` nutzen jetzt die gemeinsame
  Funktion. Zwei davon fingen einen unbrauchbaren Locale-Tag ab, sieben nicht
  — der Schutz gilt jetzt für alle.

## [1.9.0]

### Neu
- **M3 Supply Card** (`custom:m3-supply-card`): Vorratsverwaltung für
  Verbrauchsmaterial. Ein Vorrat steht groß als Hero mit einem Punkt je
  verbleibender Einheit (ab 40 Stück ein Balken), Stepper mit Wiederholung
  beim Halten und ein „Packung nachgefüllt"-Knopf; weitere Vorräte folgen als
  Zeilen mit Füllstandsbalken, ein Tap macht sie zum Hero. Zustandsfarben und
  Schwellwerte sind pro Artikel einstellbar.
- Reichweiten-Schätzung aus der Historie des Helfers. Geteilt wird durch den
  Zeitraum, den die Daten tatsächlich abdecken, nicht durch das angefragte
  Fenster — der Recorder bewahrt standardmäßig nur 10 Tage auf, sonst
  verspräche die Karte die dreifache Reichweite. Eine Schätzung erscheint erst
  nach mindestens 3 Verbrauchsereignissen und 2 Tagen Beobachtung; wer sofort
  eine Zahl will, setzt `usage_per_week`.
- Benachrichtigung, wenn ein Vorrat zur Neige geht: als Abend-Digest mit allen
  Vorräten in einer Nachricht, wöchentlich oder sofort beim Unterschreiten.
  Auslöse-Niveau wählbar zwischen leer, kritisch und knapp, jeweils über die
  Schwellwerte des einzelnen Artikels. Über `notify_items` lässt sich die
  Meldung auf einzelne Vorräte begrenzen statt auf alle der Karte.
- Anbindung an die To-do-Listen von Home Assistant: ein Chip im Hero schreibt
  den Vorrat auf die Einkaufsliste, `auto_add_to_list` erledigt es ungefragt
  in der Automatisierung — inklusive Dublettenprüfung, damit eine tägliche
  Erinnerung die Liste nicht vollschreibt.

## [1.8.2]

### Behoben
- **Alle Karten mit Benachrichtigung** (Updates, Akku, Steckdosen, NAS): Die
  vom Editor erzeugte Automatisierung stürzte ab, sobald man sie im
  Automatisierungs-Menü von Hand ausführte — also genau bei dem Versuch, das
  Ankommen der Push zu testen. „Ausführen“ überspringt den Auslöser und
  startet die Aktionen ohne Auslöser-Kontext; jede Textvorlage las aber
  `trigger.to_state` und lief in einen `UndefinedError`, ohne dass eine
  Benachrichtigung rausging. Die Vorlagen greifen jetzt auf `s` zu — beim
  echten Auslöser die auslösende Entität, beim Handstart eine
  Beispiel-Entität. Bevorzugt wird eine, auf die die Bedingung gerade
  zutrifft, damit der Test die echte Formulierung mit echten Werten zeigt
  statt eines Geräts, dem nichts fehlt.
- **Versionsstempel**: `CARD_VERSION` stand seit dem ersten Release auf
  `1.0.0`. Die Konsolen-Zeile jeder Karte (`M3-BATTERY-CARD v1.0.0`) nannte
  damit eine Version, die es nie gab — ausgerechnet die Angabe, nach der man
  bei einer Fehlermeldung als Erstes fragt. Steht jetzt auf `1.8.2`.
- **Versionsstempel in der Konfiguration**: `stampVersion()` lief im
  `setConfig()` der Karte und beschrieb damit nur die Kopie im
  Arbeitsspeicher — gespeichert wurde der Stempel nie, kein einziges
  `card_version` landete je in einem Dashboard. Gestempelt wird jetzt beim
  Verlassen des Editors, also auf dem einzigen Weg, auf dem eine
  Konfiguration tatsächlich geschrieben wird.

- **M3 NAS Card**: Die Benachrichtigung ging nie raus — bei keinem Auslöser.
  Die Namenstabelle wurde als roher JSON-Text in `variables` geschrieben;
  Home Assistant reicht so etwas als Zeichenkette weiter, und der Zugriff
  `nas_names.get(...)` scheiterte an „NodeStrClass object has no attribute
  'get'“. In `{{ }}` gefasst rendert HA sie zu einem echten Dictionary.
- **M3 Updates Card**: Meldung und Liste sagten „Update“ doppelt („AdGuard
  Home Update: Update auf 6.2.1 verfügbar“, Zeile „M3 Cards Update“). Der
  `friendly_name` einer Update-Entität endet auf das Wort, das die Karte mit
  Überschrift und Versionsspalte ohnehin sagt. Add-ons und Integrationen
  liefern ein sauberes `title`-Attribut, HACS-Einträge nicht — dort wird die
  Endung jetzt abgeschnitten. Betrifft Einzelmeldung, Sammelmeldung, die
  Update-Liste und die Liste der nicht erreichbaren Komponenten, die einen
  Namen ab sofort alle gleich bilden.

## [1.8.1]

### Geändert
- Nur Dokumentation, keine Änderung am ausgelieferten `m3-cards.js` — das
  Bundle ist byte-identisch mit v1.8.0.
- Neues Übersichtsbild mit allen 22 Karten; das bisherige zeigte noch die
  ersten achtzehn.
- Eigene Screenshots für die M3 Updates Card, die M3 NAS Card und die
  M3 System Card in ihren jeweiligen Abschnitten.
- Die Bildunterschrift des Übersichtsbilds behauptete, alle Namen seien
  generische Demo-Daten. Das stimmte für die Aufnahme nicht; sie nennt jetzt
  die Karten, die für das Bild simulierte Zustände zeigen.

Grund für das Release: HACS rendert das README des veröffentlichten Stands,
nicht das des Standard-Branches. Die Bilder wurden nach dem Tag v1.8.0
ergänzt und waren dort deshalb nicht sichtbar.

## [1.8.0]

### Hinzugefügt
- **Neue Karte: M3 Updates Card** (`custom:m3-updates-card`). Übersicht aller
  verfügbaren Updates in einer Kachel.
  - **Header** in der gemeinsamen Designsprache der Listen-Karten: Icon
    links, Kartenname als Titel, Status als Untertitel („Alles aktuell“ /
    „{n} Updates verfügbar“ / „{name} wird installiert“) und ein Zähler-Chip
    rechts.
  - **Kern-Boxen** für Core, Betriebssystem und Supervisor mit
    `{installed} → {latest}`, MAJOR-Badge und Install-Button. Die
    MAJOR-Erkennung versteht beide Versionsschemata: bei
    HA-Kalenderversionen (`2026.8.1`) zählt der Wechsel von Jahr oder Monat,
    bei SemVer (`5.8.0`) die erste Zahl.
  - **Bestätigungsschritt** vor Kern-Updates (`require_confirm`, Standard an).
    Der Button entschärft sich nach fünf Sekunden von selbst — auf einem
    Wandtablet soll kein scharfer „startet-HA-neu“-Button liegenbleiben.
  - **Gruppierung über die Integration** statt über den `entity_id`-Namen. Bei
    eingebundener zweiter Instanz hätte eine Namensregel zwei
    ununterscheidbare Core-Boxen erzeugt; die zweite Instanz bekommt jetzt
    eine eigene Gruppe. Reihenfolge und Sichtbarkeit der Gruppen sind im
    Editor per Pfeiltasten bzw. `include_types` einstellbar.
  - **Backup-Chip** im Header (`backup_entity`), grün bis `backup_warn_days`,
    danach orange, ohne Zeitstempel rot.
  - **Übersprungene Updates** stehen gedimmt am Ende mit eigenem Button zum
    Wiederanzeigen — und zählen nicht mehr als „aktuell“.
  - **Aufklappbereich** für bereits aktuelle Komponenten, `max_visible` für
    die Update-Liste selbst.
  - **Benachrichtigung** sofort, täglich oder wöchentlich, mit denselben
    Freitextfeldern wie die übrigen Karten.
  - **Verbindungsverlust** während eines Core-Updates wird als solcher
    angezeigt statt als eingefrorenes Banner.
  - Nicht erreichbare Update-Entities zählen nicht als „aktuell“ und lassen
    sich unter den erreichbaren Komponenten aufklappen — mit Gruppe statt
    Version, damit sichtbar wird, welche Integration gerade nichts liefert.
- **Neue Karten: M3 NAS Card und M3 System Card** (`custom:m3-nas-card`,
  `custom:m3-system-card`). Speicherbelegung pro Volume mit Balken, darunter
  CPU, RAM, Temperatur und Netzwerk als Statuskacheln, dazu der Zustand der
  Syncthing-Ordner. Beide teilen sich eine Implementierung und unterscheiden
  sich nur in der Datenquelle: Glances für ein NAS, System Monitor für die
  eigene Instanz.
  - Entitäten werden über den `translation_key` der Entity-Registry erkannt,
    nicht über den Anzeigenamen — den übersetzt Home Assistant, eine
    Namensregel funktioniert nur in einer Sprache.
  - Fehlt ein Prozent-Sensor (System Monitor liefert `disk_use_percent`
    standardmäßig deaktiviert), wird die Belegung aus „belegt“ und „frei“
    berechnet, statt das Volume wegzulassen.
  - Laufwerkssensoren haben Vorrang vor SoC-Thermals — sonst zeigt die Karte
    49 °C, während die Platten bei 32 °C liegen.
  - Mount-Pfade werden gekürzt (`/rootfs` entfällt, UUID-Volumes werden zu
    „Volume a1b2c3d4“), `mount_names` überschreibt das.
  - **Benachrichtigungen** für Sync-Fehler (inklusive `pull_errors`, die auch
    bei Zustand `idle` auftreten), volle Platten und ausbleibende Daten.
    Pausierte Ordner lösen bewusst nichts aus.
- **Eigene Benachrichtigungstexte.** Jedes Benachrichtigungs-Panel hat jetzt
  zwei Freitextfelder für Titel und Nachricht. Leer lassen behält den
  bisherigen Text, sodass sich für bestehende Konfigurationen nichts ändert.
  Platzhalter in geschweiften Klammern werden beim Anlegen der
  Automatisierung durch die passende Vorlage ersetzt; welche es gibt, steht
  je Karte direkt unter den Feldern:
  - Energy: `{wert}`, `{einheit}`, `{zeitraum}`
  - Cost: `{betrag}`, `{waehrung}`, `{budget}`, `{zeitraum}`
  - Battery: `{anzahl}`, `{liste}`, `{geraet}`, `{wert}`
  - Progress: `{geraet}`
  - Power List: `{geraet}`, `{watt}`, `{stunden}`
  - Climate Overview / Top Consumers: `{anzahl}`, `{liste}`
  - Aquarium: `{tage}`
  Emoji sind möglich. Unbekannte Platzhalter bleiben sichtbar stehen, statt
  stillschweigend zu verschwinden — ein Tippfehler fällt so in der Nachricht
  auf, statt eine Lücke zu hinterlassen.

### Behoben
- **M3 Climate Overview Card**: Die Namen an der Vergleichsskala waren
  entweder alle weg oder unlesbar übereinander. Bis acht Räume wurde jeder
  Name gezeichnet — mittig auf seinem Punkt, ohne Prüfung, ob daneben schon
  einer steht; ab neun Räumen fiel die Beschriftung komplett weg. Liegen
  Räume dicht beieinander, überlagerten sich die Namen zu Buchstabensalat.
  Jetzt werden die Namen kollisionsfrei auf zwei Reihen verteilt: kältester
  und wärmster Raum zuerst, damit die Enden der Skala nie ihren Namen
  verlieren, der Rest von links nach rechts, solange Platz ist. Namen am
  Rand rutschen nach innen statt aus der Karte zu ragen. Neue Option
  `show_scale_labels`, falls nur die Punkte gewünscht sind.

## [1.7.0]

### Hinzugefügt
- **Benachrichtigungen direkt aus dem Kachel-Editor.** Acht Karten können
  jetzt eine echte Home-Assistant-Automatisierung anlegen, die auch
  benachrichtigt, wenn kein Dashboard geöffnet ist. Jede hat im Editor einen
  Abschnitt „Benachrichtigung" mit Ein/Aus-Schalter (standardmäßig aus),
  Empfängerauswahl aus den eigenen `notify.*`-Diensten und einer Statuszeile,
  die den tatsächlichen Zustand der Automatisierung anzeigt:
  - **M3 Battery Card** — schwache Batterien; täglich oder wöchentlich als
    Sammelnachricht, oder sofort beim Unterschreiten. Freier Schwellwert
    (Standard 1 %), plus `notify_exclude_entities`, um einzelne Geräte
    stummzuschalten, ohne sie aus der Kachel zu entfernen.
  - **M3 Energy Card** — Tagesertrag bzw. Monatsabschluss.
  - **M3 Cost Card** — Warnung bei fast erreichtem Budget (Standard 90 %)
    und Monatsabschluss.
  - **M3 Progress Card** — „Gerät ist fertig", ausgelöst nur beim echten
    Übergang von einem Lauf- in einen Fertig-Zustand.
  - **M3 Power List Card** — „Gerät läuft seit N Stunden", mit Schwellwert,
    Dauer und Ausschlussliste für Dauerläufer.
  - **M3 Climate Overview Card** — täglicher Digest zum Schimmelrisiko,
    exakt nach derselben Regel wie das Warnsymbol der Kachel.
  - **M3 Top Consumers Card** — Wochenrangliste, sofern die Verbraucher über
    wöchentliche `utility_meter`-Helfer laufen (siehe Einschränkung unten).
  - **M3 Aquarium Card** — die bestehende Reinigungs-Erinnerung nutzt jetzt
    dieselbe Basis und denselben Schalter.

### Geändert
- Die Benachrichtigungs-Mechanik liegt jetzt in einem gemeinsamen Modul
  (`shared/notify-editor.ts`) statt je Karte dupliziert zu sein.
- Das Empfängerfeld hieß „Benachrichtigung an", was sich im Deutschen wie
  ein Ein-Schalter liest. Es heißt jetzt „Empfänger".

### Behoben
- **M3 Power List Card**: Mit gesetztem `max_visible` wurden alle
  ausgeblendeten Geräte als inaktiv behandelt — auch die, die gerade Strom
  verbrauchen und nur wegen des Limits nach unten gerutscht sind. Sie
  erschienen ausgegraut mit durchgestrichenem Stecker-Symbol, und der Zähler
  am Umschalter zählte sie als „inaktive Geräte" mit. Aktive Geräte behalten
  jetzt auch aufgeklappt ihre normale Darstellung und stehen dort oben; der
  Umschalter heißt in dem Fall „N weitere Geräte anzeigen".
- **M3 Power List Card**: Die Balkenlängen richten sich jetzt nach dem
  stärksten Verbraucher insgesamt statt nur nach dem der sichtbaren Zeilen —
  bei Sortierung nach Name oder aufsteigender Leistung konnte der größte
  Verbraucher sonst aus der Skala fallen.
- **M3 Battery Card**: `notify_service` war als Konfigurationsfeld
  deklariert, wurde aber nirgends ausgewertet und hatte keine Wirkung.
- Automatisierungs-IDs wurden aus dem Kartennamen abgeleitet, wodurch zwei
  gleichnamige Karten dieselbe Automatisierung überschrieben. Sie werden
  jetzt einmalig erzeugt und in der Kartenkonfiguration abgelegt; bestehende
  Automatisierungen werden dabei übernommen, nicht verwaist.
- **M3 Energy Card**: Der Meldungstext behauptete „Heute verbraucht", sobald
  die Karte nicht ausdrücklich im Solar-Modus lief — falsch für den
  häufigen Fall, eine Standard-Karte auf einen Erzeugungszähler zu richten.
  Der Text ist jetzt neutral („Heute:"), im Solar-Modus weiterhin „Heute
  erzeugt:".

### Einschränkungen
Ein Jinja-Template in einer Automatisierung kann die Langzeitstatistik nicht
lesen — nur den aktuellen Zustand einer Entität. Energy, Cost und Top
Consumers beziehen ihre Zahlen aber genau daher. Diese drei funktionieren
deshalb nur, wenn eine Entität den Periodenwert bereits als Zustand hält,
also ein periodengebundener `utility_meter`. Ist das nicht der Fall, bleibt
der Schalter gesperrt und der Editor nennt den Grund, statt eine
Automatisierung zu erzeugen, die plausible, aber falsche Zahlen meldet.

## [1.6.0]

### Hinzugefügt
- **M3 Aquarium Card**: Reinigungs-Erinnerung direkt aus dem Kachel-Editor.
  Im Abschnitt „Wartung → Erinnerung“ lassen sich ein oder mehrere
  Benachrichtigungsziele (aus den eigenen `notify.*`-Diensten) und eine
  tägliche Prüfzeit wählen; ein Klick auf „Erinnerung einrichten“ legt eine
  echte Home-Assistant-Automatisierung an, die auch dann benachrichtigt,
  wenn kein Dashboard geöffnet ist. Fehlt ein Intervall-Helfer, wird er
  automatisch mit angelegt. Erneutes Klicken aktualisiert dieselbe
  Automatisierung, statt Duplikate zu erzeugen.
- **M3 Aquarium Card**: neue Option `cleaning_interval_entity` — ein
  `input_number`-Helfer als Reinigungsintervall. Hat Vorrang vor der festen
  Zahl und wird von Kachel-Chip und Erinnerungs-Automatisierung gemeinsam
  gelesen, sodass beide nicht auseinanderlaufen können.

## [1.5.0]

### Hinzugefügt
- **M3 Aquarium Card** (`custom:m3-aquarium-card`) — neue Karte:
  Geräte-Raster (Taglicht, Nachtlicht, Pumpe, Heizer, CO2 + beliebig
  viele weitere Geräte), Tagesbogen-Beleuchtungsplan (manuelle
  Phasenliste oder `schedule`-Helfer), optionale Kamera als Standbild,
  Banner oder echter Live-Stream, Status-Chips (Temperaturabweichung,
  Heizer ohne Leistung, Wasserstand, pH/TDS, fällige Reinigung) und
  vollständiger visueller Editor.
- **M3 Climate Overview Card**: individuelle Farbe pro Raum
  (`rooms[].color`) — überschreibt die automatische Temperatur-Einfärbung
  für einzelne Thermometer, statt nur die fünf globalen Farbstufen zu
  nutzen.
- **Farbstärke-Regler**: jede Karte, die eine Akzent-/Themenfarbe als
  Hintergrund-Tönung verwendet, hat jetzt einen 0–100-Regler direkt neben
  der Farbauswahl im Editor, der steuert, wie kräftig diese Farbe den
  Hintergrund einfärbt (ersetzt die bisher fest einprogrammierten
  Prozentwerte). Unveränderte Karten sehen dabei exakt wie vorher aus —
  der Regler startet immer beim bisherigen Standardwert.
- Deutsche Farbnamen (`grau`, `rot`, `blau`, `grün`, `gelb`, `lila`/
  `violett`, `rosa`, `braun`, `schwarz`, `weiß`, `türkis`, `hellblau`,
  `hellgrün`, `dunkelgrau`) werden jetzt in jedem Farbfeld erkannt, nicht
  nur die englischen Namen.

### Behoben
- **M3 Climate Overview Card**: die Editor-Option „Akzentfarbe“ hatte
  keinerlei Effekt — sie wurde beim Rendern der Karte nie ausgelesen.
  Färbt jetzt korrekt das Header-Icon ein.
- Ein deutscher Farbname wie `grau` in einem Farbfeld ergab bisher keine
  gültige CSS-Farbe und ließ den betroffenen Hintergrund komplett
  durchsichtig werden, statt eine sichtbare Fehlermeldung oder zumindest
  eine erkennbare Farbe zu liefern (siehe „Hinzugefügt“ oben).
- Energie-Statistiken (u.a. Energy-, Cost-, Power-Karten): ein negativer
  „Change“-Wert für einen Zeitraum wird jetzt auf 0 begrenzt, statt
  Balken/Durchschnitte/Summen zu verfälschen — trat vereinzelt auf, wenn
  der Recorder beim Neuladen einer Entität genau an einer Tagesgrenze die
  Kontinuität der Langzeitstatistik verliert und den Wert nach einem
  Zähler-Reset fälschlich als Abnahme statt als neuen Zyklus verbucht.

## [1.4.0]

### Hinzugefügt
- **M3 Counter Card**: neuer Editor-Abschnitt „Kalibrierung“ für
  `utility_meter`-Entitäten — Zählerstand direkt aus dem Dashboard-Editor
  auf einen neuen Wert setzen (z.B. um ihn an einen analogen Zähler
  anzugleichen), ohne Umweg über die Entwicklerwerkzeuge. Erscheint
  automatisch nur bei passenden Entitäten, die Statistik-Historie bleibt
  unangetastet.

### Geändert
- **M3 Energy Card**: die Monatsansicht zeigt jetzt immer alle 12 Monate
  (mit Null für Monate vor Erstellung der Entität) statt bei fehlender
  Historie komplett zu blockieren — verhält sich damit wie länger
  bestehende Zähler.
- **M3 Energy Card**: der Monats-Durchschnitt wird nur noch über Monate mit
  echten Daten gemittelt, statt durch Platzhalter-Nullen vor Erstellung der
  Entität verwässert zu werden.

## [1.3.0]

### Hinzugefügt
- **M3 Energy Card**: neue Option `unit`, um die angezeigte Einheit zu
  überschreiben — nötig für abgeleitete Zähler (z.B. Utility-Meter-Helfer),
  die keine eigene `unit_of_measurement` melden und sonst pauschal "kWh"
  anzeigen würden.

## [1.2.0]

### Hinzugefügt
- **M3 Cost Card**: neuer Preis-Einheit-Modus `custom` — frei definierbare
  Einheit (z.B. "€/m³") plus ein Mengen-Umrechnungsfaktor, damit die Karte
  auch für Wasser, Gas oder beliebige andere Zähler funktioniert, nicht nur
  für kWh-Strompreise.

## [1.1.0]

### Hinzugefügt
- **M3 Climate Overview Card** — raumweise Übersicht aller Temperatur-/
  Feuchte-Sensoren, automatisch gruppiert nach Bereich (Fallback: Gerät
  oder Entity-Name), mit Farbstufen, Vergleichsskala, Hinweis-Chip für
  den auffälligsten Raum sowie optionalen Trendpfeilen und
  Schimmel-Warnungen.
- **M3 Light Card**: echte Farbtemperatur-Steuerung (Presets + Slider),
  HS-Farbrad mit Palette, Szenen-Zeile und Gruppenmitglieder-Liste für
  Licht-Gruppen — inkl. vollständiger Editor-Unterstützung.
- **M3 Energy Flow Card**: Batterie-Knoten im Fluss-Diagramm, `battery_color`
  und `show_battery` sind jetzt tatsächlich wirksam.

### Geändert
- M3 Climate Card und M3 Energy Flow Card nutzen jetzt das gemeinsame
  Erscheinungsbild-Panel im Editor (Eckenradius-Presets, Ecken einzeln).
- Englisches README ist jetzt Standard, Deutsch liegt unter `README.de.md`.

## [1.0.0] — Erste Veröffentlichung (Beta)

Erste öffentliche Version.
