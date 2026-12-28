---
title: M3 Air Quality Card
type: m3-air-quality-card
category: climate
display: Air Quality
summary: The air of every room and what to do about it — air now, only briefly or keep the window shut; says whether an open window helps, never folds a carbon monoxide warning away, and shows each value with its past, as rooms, a list or a day
table_order: 6
section_order: 75
---

Shows how good the air in your rooms is and what to do about it.

<img src="../images/air-quality-card.png" alt="Air Quality Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-air-quality-card
```

Every room with an air sensor is found on its own, together with its windows. The
sensor and the window contact have to be in the same room in Home Assistant.

The worst value of a room decides. The shape shows it without colour too: a circle
is good, a wavy edge moderate, a strongly wavy one bad. Tap the large room to see
all its values and the last 12 hours, with the times a window was open. Tap a
chosen value once more to open its own page.

### "Air the room" only when it helps

- With the window **shut**, the card says whether to air now, soon, only briefly
  (in frost, or with a lot of fine dust outside) or later (in the heat).
- With the window **open**, it says whether it works: the value is falling, it is
  not falling, or the window can be shut again. For CO₂ it also tells you in about
  how many minutes the air will be good, if the readings allow it.
- Fine dust, ozone and NO₂ can come from outside. Give the card values from outside,
  and it says to keep the window shut when it is no better there.

```yaml
type: custom:m3-air-quality-card
outdoor:
  temperature: weather.home
  pm25: sensor.outdoor_pm25
rooms:
  - area: bedroom
    purifier: fan.air_purifier
  - area: living_room
    window: binary_sensor.terrace_door
```

A door is not taken for a window by itself, because it may lead into the hall. Name
it in `window` if it leads outside. An air purifier appears with a button when there
is too much fine dust, or while it runs.

### Three layouts

<img src="../images/air-quality-card-layouts.png" alt="The three layouts: rooms, list, day" width="820">

- `layout: rooms` (the default): the worst room large, the others as tiles.
- `layout: list`: a row for each room, the worst at the top.
- `layout: day`: the last 24 hours of each room. The taller the bar, the worse.

### What counts as good

| Value | Good up to | Bad above | From |
| --- | --- | --- | --- |
| CO₂ | 1000 ppm | 2000 ppm | German Environment Agency (UBA), guide values for indoor air |
| PM2.5 | 15 µg/m³ | 30 | UBA air quality index, hourly |
| PM10 | 27 µg/m³ | 54 | UBA air quality index, hourly |
| NO₂ | 30 µg/m³ | 60 | UBA air quality index, hourly |
| Ozone | 72 µg/m³ | 144 | UBA air quality index, hourly |
| VOC in µg/m³ | 1000 | 3000 | Steps for the sum of all VOC |
| VOC index | 150 | – | Sensirion's example for an air purifier |
| Radon | 100 Bq/m³ | 300 | WHO, and the German reference value |
| AQI | 50 | 100 | US scale |

These limits are for the moment, not for a whole day or year. Sensors for the home
estimate, above all fine dust and VOC. Every limit can be changed:

```yaml
thresholds:
  carbon_dioxide:
    good: 800
    bad: 1400
```

- **VOC index**: 100 is what is usual in this room over 24 hours, not an amount. The
  card therefore says "more gases than usual" and never "bad". Such sensors, for
  example in IKEA's VINDSTYRKA, have no device class; the card finds them if their
  entity ends in `voc_index`.
- **Radon** is rated by the mean of the last 7 days.
- **VOC in ppb, PM1 and PM4** are shown without a rating until you set a limit.
- Humidity is only shown.

### Carbon monoxide

> [!WARNING]
> The card does not replace a CO alarm. Put a certified one wherever something burns.

If a room has a CO sensor or a detector (`binary_sensor` with the class
`carbon_monoxide`), the card shows it and never calls it "good". From 9 ppm it
warns, from 30 ppm or when a detector goes off it tells everyone to get out. The
warning also stands on a folded card. `co_warn` and `co_alarm` can only be lowered.

### Messages on the phone

The editor sets up two separate automations. Both are off by default.

- **Air the room**: when a value has been bad for 15 minutes and the window is shut,
  not in your quiet hours, and not if the air outside is no better. If the value was
  already bad when Home Assistant started, there is no message.
- **Carbon monoxide**: at once, also in the quiet hours and through "do not disturb".

After changing rooms or limits, press the button in the editor again.

### Options

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `name` / `icon` | string | – | |
| `layout` | `rooms` \| `list` \| `day` | `rooms` | See above |
| `rooms` | list | found | Rooms to adjust or add, see below |
| `auto_discover` | boolean | `true` | `false` shows only the rooms in `rooms` |
| `include_area`, `exclude_area`, `include_floor`, `exclude_floor`, `include_entities`, `exclude_entities`, `include_labels`, `exclude_labels` | list | – | Which sensors are found. CO sensors ignore the `include_` ones |
| `values` | list | all | Which values: `carbon_dioxide`, `pm25`, `pm10`, `pm1`, `pm4`, `volatile_organic_compounds`, `volatile_organic_compounds_parts`, `voc_index`, `nitrogen_dioxide`, `ozone`, `radon`, `aqi`, `humidity` |
| `thresholds` | object | see above | `good` and `bad` for each value |
| `outdoor` | object | – | `temperature` (a sensor or `weather`), `pm25`, `pm10`, `ozone`, `nitrogen_dioxide`, `pollen` (only shown) |
| `show_outdoor` | boolean | `true` | The line with the values from outside |
| `cold_below` / `hot_above` | number | `0` / `30` | °C outside from which to air briefly or later |
| `hours` | `6` \| `12` \| `24` | `12` | How far the graph reaches back |
| `max_rooms` | number | `6` | More rooms are behind a button |
| `stale_hours` | number | `3` | After this long without a sign of life a value is not rated; needs a "last seen" sensor on the device |
| `co_warn` / `co_alarm` | number | `9` / `30` | ppm, only lower |
| `read_only` | boolean | `false` | No button for the air purifier |
| `notify_service`, `notify_title`, `notify_minutes`, `notify_quiet_from`, `notify_quiet_to` | – | – | For the messages on the phone |
| `size` | `full` \| `row` \| `tile` \| `pill` | `full` | A compact size; a tap opens the card |
| `expand_mode` | `inline` \| `sheet` | `inline` | Open in place or as a popup |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | – | `false`, `240` | An opening card scrolls itself into view |
| `text_color` / `secondary_text_color` / `card_background` | string | theme | |
| `glass_background` | boolean | `true` | |
| `animation` | `auto` \| `on` \| `off` | `auto` | |
| `radius` / `corners` | number / object | `28` | |

Each room:

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `area` | string | – | A room of Home Assistant; what you leave out is found |
| `name` | string | the area's | |
| `sensors` | list | found | Entities, or `entity` with `kind` (one of the names in `values`) for a sensor without a device class |
| `window` | string or list | found | Window contacts, and doors that lead outside |
| `purifier` | string | – | A `fan` or `switch` |

</details>
