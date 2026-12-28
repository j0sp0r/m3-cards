---
title: M3 Departures Card
type: m3-departures-card
category: household
display: Departures
summary: Live public-transport departures from any transit integration, with line colours, delays, platforms and when to leave
table_order: 21
section_order: 66
---

The next buses and trains from your stop, the way a departure board shows
them: the line in its own colour, where it goes, the platform, the time
left and the clock time. A late departure shows how late and when it was
due, a cancelled one is struck through, a changed platform is marked. The
next departure you can still make sits large on top; with a walking time,
the card says when to leave and greys out what you can no longer reach.

It reads the departures sensors of most transit integrations without any
mapping — it recognises them by their attributes:

| Integration | Attribute |
| --- | --- |
| [Berlin Transport](https://github.com/vas3k/home-assistant-berlin-transport) (VBB/BVG, and its forks for other cities) | `departures` |
| [DB Infoscreen](https://github.com/FaserF/ha-db_infoscreen) (Deutsche Bahn) | `next_departures` |
| [Wiener Linien](https://github.com/rolandzeiner/wiener-linien-austria) | `departures` |
| [HVV Departures](https://www.home-assistant.io/integrations/hvv_departures/) (Hamburg) | `next` |
| [HAFAS](https://github.com/akloeckner/hacs-hafas) | `connections` |
| [RMV](https://www.home-assistant.io/integrations/rmvtransport/) (Rhein-Main) | `next_departures` |
| [Swiss public transport](https://www.home-assistant.io/integrations/swiss_public_transport/) and others built on transport.opendata.ch | `departures` |
| One entity per departure ([Entur](https://www.home-assistant.io/integrations/entur_public_transport/), [GTFS](https://www.home-assistant.io/integrations/gtfs/), …) | the entity's state |

Anything else works through `fields` — see below.

<img src="../images/departures-card.png" alt="Departures Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-departures-card
entity: sensor.main_street
walking_time: 4
```

Several stops are merged into one list, sorted by time; a departure two
sensors both list is shown once. A stop given as an object can carry its own
walking time, name or `fields`:

```yaml
type: custom:m3-departures-card
name: Leaving home
entities:
  - sensor.main_street
  - entity: sensor.central_station
    walking_time: 12
lines: [U2, S1]
max: 5
```

### Layouts

- `list` (default) — the next reachable departure large on top, then one
  row each.
- `grouped` — one row per line and destination, with the ones after it:
  "then 9 min · 1 hr 5 min".
- `row` — just the next departure in one line, for a narrow column or a
  section next to other cards.

### Sensors without a line: `line`

Some integrations put each departure in an entity of its own and leave the
line out, because it is part of how the integration was set up: IDFM for
Paris is one. The badge then shows "?". Name the line yourself — for the
card, or per stop when the stops serve different lines:

```yaml
type: custom:m3-departures-card
entities:
  - entity: sensor.idfm_nanterre_ville_0
    line: A
    line_color: "#e3051c"
    line_type: suburban
  - entity: sensor.idfm_nanterre_ville_1
    line: A
    line_color: "#e3051c"
    line_type: suburban
```

They only fill in what the sensor leaves out: a line, colour or type the
sensor reports wins.

### Other integrations: `fields`

Each field is a key in the departure, or a dotted path into it
(`line.name`); a list of keys tries them in turn. Times may be ISO
timestamps, unix seconds or milliseconds, `HH:MM`, or minutes from now; a
delay may be a number of seconds or minutes (`delay_unit`) or `H:MM:SS`.
Whichever of planned time, expected time and delay is missing is worked out
from the other two.

```yaml
type: custom:m3-departures-card
entity: sensor.my_stop
fields:
  list: upcoming          # the attribute that holds the list
  line: route.short_name
  destination: headsign
  time: expected_departure
  planned_time: scheduled_departure
  delay: delay_seconds
  delay_unit: s
  platform: track
  cancelled: is_cancelled
  color: route.color
```

Left out, each field falls back to the usual names (`line`, `destination`,
`direction`, `platform`, `delay`, `cancelled`, …), so usually only the odd
one needs naming.

### Arrival stops

Turn on `show_arrival_options` in the visual editor or in YAML to show the
arrival stops for the next departure and each visible departure row. For
later trains condensed into a single grouped row, switch to `list` to see
each train's stops. The card keeps each train as one departure. Sensors
without arrival options use the regular layout.

By default, the card reads `arrival_options` from each departure as a list of
objects with `station`, optional `station_id`, and optional `arrival_time`.
Use absolute timestamps with a timezone for journeys with an explicit date.
A clock-only arrival is read as the first matching clock time on or after
departure. If the arrival time is unknown, the station name still shows.

Use `fields` to map other lists. The `arrival_options` path is relative to
the departure. The remaining arrival paths are relative to each stop in the
list, and each can be a list of alternatives.

```yaml
type: custom:m3-departures-card
entity: sensor.my_stop
show_arrival_options: true
fields:
  arrival_options: journey.alight_at
  arrival_station: [stop.display_name, stop.name]
  arrival_station_id: stop.id
  arrival_time: timing.expected
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | the first departures sensor | One stop |
| `entities` | list | — | Several stops, as ids or `{ entity, name, walking_time, source, fields, line, line_color, line_type }` |
| `line` / `line_color` / `line_type` | string | — | The line, its badge colour and vehicle type for sensors that report none (IDFM); per stop wins |
| `source` | string | `auto` | `berlin_transport`, `db_infoscreen`, `wiener_linien`, `hvv`, `hafas`, `rmv`, `swiss_transport`, or `entity` (one entity per departure) |
| `fields` | object | — | Where to find each field, see above |
| `walking_time` | number | the integration's, if any | Minutes to walk to the stop |
| `hide_unreachable` | boolean | `false` | Leave out what you can no longer reach, rather than greying it |
| `layout` | string | `list` | `list`, `grouped` or `row` |
| `max` | number | `6` | Rows under the hero |
| `time_format` | string | `both` | `countdown` ("4 min"), `clock` ("12:54") or `both` |
| `hero_time_format` | string | `countdown` | The same for the next departure on top: `countdown` ("in 4 min"), `clock` ("12:54") or `both` ("in 4 min · 12:54") |
| `now_threshold` | number | `0` | Up to this many minutes left reads "now" |
| `lines` | list | — | Only these lines |
| `types` | list | — | Only these vehicles: `bus`, `tram`, `subway`, `suburban`, `regional`, `train`, `ferry`, `taxi`, `other` |
| `exclude_destinations` | list | — | Leave out destinations containing one of these |
| `show_hero` | boolean | `true` | The next departure large on top |
| `show_header` | boolean | `false` (`true` without hero) | A header with the stop's name |
| `show_platform` | boolean | `true` | Platform chip, marked when it changed |
| `show_delay` | boolean | `true` | Delay and timetable time |
| `show_notes` | boolean | `true` | The integration's first notice for a departure |
| `show_arrival_options` | boolean | `false` | Arrival stops and times for each displayed departure |
| `name` / `icon` | string | the stop's | Header and hero |
| `glass_background` | boolean | `true` | Frosted glass |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |
| `radius` | number | `28` | The card's corner radius |

A line's colour comes from the integration where it gives one (Berlin
Transport does); otherwise from the kind of vehicle. A tap on a row opens the
sensor's own dialog. The countdown runs in the card and only while it is on
screen.

Countdowns, walking time and delays use localized minutes, hours and days,
with zero units omitted. A clock time on a different day includes the date.

</details>
