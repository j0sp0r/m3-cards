---
title: M3 Plant Card
type: m3-plant-card
category: household
display: Plants
summary: Soil moisture of every plant, the thirstiest on top, with how long each has been dry
table_order: 23
section_order: 69
---

Every plant and its soil moisture. The thirstiest come first: each row's well
fills to the moisture, a dashed line marks the plant's minimum, and the shape
says the state at a glance — a squircle when moist, a cookie when dry, a
flower once it has been dry longer than `overdue_after`, a scallop when too
wet. Under the name: the area and how long the plant has been below its
minimum. A plant with a valve, switch or script gets a button to water it;
while it runs, the button shows the time left.

<img src="../images/plant-card.png" alt="Plant Card: six plants, basil overdue, fern and tomatoes dry, the orchid too wet, the lemon tree being watered" width="440">

<details>
<summary>Configuration, examples & options</summary>

Plants by hand — a soil moisture sensor or a `plant.*` entity each, with its
own minimum, area or valve where needed:

```yaml
type: custom:m3-plant-card
plants:
  - sensor.basil_moisture
  - { entity: sensor.fern_moisture, threshold: 40 }
  - { entity: sensor.tomatoes_moisture, valve: valve.tomato_drip }
  - { entity: plant.orchid }
```

Or every sensor with the `moisture` device class, narrowed by area, floor or
label. Plants listed as well keep their own values:

```yaml
type: custom:m3-plant-card
auto_discover: true
exclude_area: [garage]
moisture_threshold: 25
moisture_max: 70
```

### Grouped by room

`group_by: area` (or `floor`) puts a heading over each room with its
temperature and humidity, from the area's own sensors. A valve for a whole
area shows as **Water all** in its heading:

```yaml
type: custom:m3-plant-card
auto_discover: true
group_by: area
areas:
  - { area: garden, valve: valve.garden_zone }
```

A tap on the water button asks first (`confirm_watering: false` leaves that
out). A `valve` is opened and closed, a `script`, `scene` or `button` run,
anything else switched on and off.

### More readings per plant

`readings` adds what else the plant's device measures under each row (#233):
light, nutrients (soil conductivity), temperature, humidity and battery. With a
range, a small bar shows where the value stands in it; outside of it, the value
is colored and carries an arrow. A tap opens that sensor.

```yaml
type: custom:m3-plant-card
readings: [light, conductivity, temperature, battery]
plants:
  - { entity: plant.fern }
  - entity: sensor.basil_moisture
    light: sensor.kitchen_window_light
    light_min: 1000
    light_max: 20000
```

<img src="../images/plant-card-readings.png" alt="Plant Card with light, nutrients, temperature and battery under each plant" width="440">

The sensors are found on the plant's own device. For a `plant.*` entity of the
[plant integration](https://github.com/Olen/homeassistant-plant) the ranges come
from it as well, the battery from the sensor behind it. Anything else is set
per plant. A device with several soil sensors, such as a gateway, is
left out: its readings belong to no single plant.

A `plant.*` entity without a `moisture` attribute takes its moisture, and its
minimum and maximum, from the plant's device too.

### Compact sizes

`layout: row`, `tile` or `pill` show only how many plants need water, with
their wells side by side — or, when all are moist, the driest. With more than
one plant and no `tap_action`, a tap opens the full card in place; `expand_on_tap` keeps that for
a single plant too. Without either, `tap_action` decides.

### Notification

The editor's **Notification** section creates an automation with one trigger
per plant: below its own minimum for its own `overdue_after` hours. The
message names the plant, its moisture and the minimum. With `auto_discover`,
the plants found when the automation is saved are the ones it watches —
save it again after adding a sensor.

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `plants` | list | – | Entity id, or `{ entity, name, icon, threshold, max, overdue_after, area, valve }`; for `readings` also `light`, `conductivity`, `temperature`, `humidity`, `battery` (a sensor each) with `…_min` and `…_max` (a battery only `_min`, default 20) |
| `auto_discover` | boolean | `false` | Every soil moisture sensor (`device_class: moisture`) |
| `include_area` / `exclude_area` / `include_floor` / `exclude_floor` / `include_label` / `exclude_label` / `exclude_entities` | list | – | Narrow the discovery |
| `moisture_threshold` | number | `30` | Percent; below it a plant needs water |
| `moisture_max` | number | – | Percent; above it a plant is too wet. Off unless set |
| `overdue_after` | number | `24` | Hours below the minimum before a plant is overdue |
| `sort` | `thirst` \| `moisture` \| `name` \| `area` | `thirst` | Overdue first, then dry (longest first), too wet, moist |
| `name_source` | `full` \| `entity` \| `device` \| `area` | `full` | What a plant without a `name` of its own is called: the full name, without the device's name in front, the device's name alone, or the area's |
| `group_by` | `none` \| `area` \| `floor` | `none` | A heading per room or floor |
| `show_environment` | boolean | `true` | Temperature and humidity in the headings |
| `areas` | list | – | `{ area, valve }`: **Water all** for a whole area |
| `readings` | list | – | Under each plant: `light`, `conductivity`, `temperature`, `humidity`, `battery` |
| `max_visible` | number | `0` | Rows shown before "show more" (0 = all) |
| `confirm_watering` | boolean | `true` | Ask before a valve opens |
| `layout` | `full` \| `row` \| `tile` \| `pill` | `full` | Everything, or a count in a compact size |
| `expand_on_tap` | boolean | `false` | With a compact layout, a tap opens the full card in place |
| `expand_mode` | string | `inline` | Where `expand_on_tap` opens the full card: `inline` grows it in place, `sheet` opens it in the bottom sheet so the cards around it stay put (#179) |
| `tap_action` | action | – | Otherwise what a tap on a compact card does |
| `ok_color` / `dry_color` / `overdue_color` / `wet_color` | colour | – | The four states; `wet_color` also colours the water button |
| `name` / `icon` | string | – | Header |
| `notify_service` / `notify_enabled` | – | – | Optional notification for plants dry too long (off by default) |
| `glass_background`, `radius`, `corners`, `card_background`, `text_color`, `secondary_text_color`, `animation` | – | – | Appearance, as on the other cards |

</details>
