---
title: M3 Aquarium Card
type: m3-aquarium-card
category: special
display: Aquarium
summary: Water against its target, the lighting day, equipment and care tasks — one accent, every fact once
table_order: 0
section_order: 18
---

A per-aquarium card in the Material 3 Expressive style: the water temperature
against its target, the lighting day, the equipment as a row of buttons
and the care tasks as a list. One accent colour; amber or red only for a task
that is due, coral only for water outside its range. Every fact appears once.

<img src="../images/aquarium-card.png" alt="M3 Aquarium Card" width="440"> <img src="../images/aquarium-card-classic.png" alt="The layout before 2.16 (variant: classic)" width="440">

*Left: the card since 2.16, full and compact. Right: the layout before,
still there as `variant: classic`.*

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-aquarium-card
name: Aquarium
subtitle: 60 l · Shrimp
water_temperature_entity: sensor.aquarium_water_temperature
target: 25
light_day:
  entity: switch.aquarium_light_day
pump:
  entity: switch.aquarium_pump
heater:
  entity: switch.aquarium_heater
heater_power_entity: sensor.aquarium_heater_power
schedule:
  - { type: day, from: "10:00", to: "18:00" }
  - { type: night, from: "18:00", to: "22:00" }
feeding_entity: input_datetime.aquarium_fed
cleaning_entity: input_datetime.aquarium_cleaned
cleaning_interval: 14
camera_entity: camera.aquarium
collapsible: true
```

### Temperature

The water temperature is the large number: in the accent colour while it is
inside the target band, coral outside it. Beside it a pill says "In range" or
"2.4 K below target", and under that the target, with "heater on" when the
heater runs because the water is too cold. A heater that is on but draws no
power (`heater_power_entity` at 0 W) while the water is too cold gets a line of its own in coral.

The band below runs from `scale_min` to `scale_max` (18–30 °C), with the
target band lit and a dot for the water now. The target comes from
`target_entity` (a `number`, `input_number` or a thermostat's setpoint) or
`target`, each ± `tolerance` (1 K); without either, the old `target_range`
still works. `ph_entity` and `tds_entity` add a quiet line of their values.
A tap opens the temperature's details.

### Lighting day

A tonal panel with the phase — *Day*, *Night* or *Break* — and when the light
changes next ("Light until 18:00", "Light from 10:00"), over a 24-hour bar
with a marker for now. `schedule` lists the phases:

```yaml
schedule:
  - { type: day, from: "10:00", to: "18:00" }
  - { type: pause, from: "13:00", to: "14:00" }   # light off at noon
  - { type: co2, from: "09:00", to: "17:00" }     # a thin line under the bar
  - { type: night, from: input_datetime.night_on, to: "23:00" }
```

`from` and `to` take a time or an `input_datetime` holding one; a phase may
run over midnight. The old spelling `{device: day, start, end}` reads as well,
and `schedule_entity` (a `schedule` helper) gives today's ranges as day.

### Equipment

A row of buttons, icon over name. A device that is off is a pill with round ends on
the neutral tone; one that is on is a squarer tile in the accent colour, so
the shape says the state as well as the colour. More than `max_devices_per_row` (5) wrap into a second
row, balanced (seven as four and three). A device that is unavailable is
dimmed with a small warning badge and does nothing.

What a tap does is the device's `mode`:

- `toggle` switches it (a `button`, `script` or `scene` is pressed instead);
- `confirm` asks first;
- `readonly` only shows it, and a tap opens its details.

Left out, the heater and the pump are `readonly` — no stray tap switches off
what keeps the fish alive — and everything else is `toggle`; in a `devices`
list, a name or entity containing heater, pump or filter counts the same. A
long press opens the details of any of them.

The five slots (`light_day`, `light_night`, `pump`, `heater`, `co2`) and
`extra_devices` still work; `devices` replaces them all with one list:

```yaml
devices:
  - { entity: switch.aquarium_light, name: Light, icon: mdi:white-balance-sunny }
  - { entity: switch.uv_sterilizer, name: UV, mode: confirm }
  - { entity: switch.filter }               # read-only by its name
power_entity: sensor.aquarium_power         # beside the heading
```

### Care

A list group headed "Care · 1 open". Each task says where it stands — "Not
yet · last yesterday 18:10", "Due for 3 days", "In 4 days", "Done today".
A task that is due sits on amber with a button ("Fed", "Cleaned"); the others
end in a tick. More than two days late it turns red. For feeding that means:
not yet today is amber from the due time on, a whole day missed is amber
all day, three days without food are red. The button stamps the helper with now, and a snackbar offers
**Undo**, which puts the previous time back.

- `feeding_entity` (+ `feeding_due_time`, 19:00) is the daily *Feed* task,
  due once the time has passed;
- `cleaning_entity` (+ `cleaning_interval` or `cleaning_interval_entity`) is
  *Clean*, due every so many days;
- `tasks` adds more:

```yaml
tasks:
  - name: Filter
    icon: mdi:air-filter
    last: input_datetime.aquarium_filter
    interval_days: 30
    button_label: Rinsed
  - name: Fertiliser
    last: input_datetime.aquarium_fertiliser   # daily without interval_days
    due_time: "09:00"
```

A `water_level_entity` (a `binary_sensor`, on = low) that reports low adds a
"Top up the water" row. `leak_entities` — leak sensors around the tank, `on`
meaning wet — put a red "Water leak" row naming the sensor at the very top of
the list while any of them is wet; tapping it opens the sensor. An `input_button` as the helper works too, without
the undo; an `action` on a task runs that instead of stamping the time.

### Camera

`camera_mode: button` (the default with a `camera_entity`) puts a round
button in the header that opens the live stream in a sheet. `banner` lays a
narrow still behind the header instead, refreshed every `camera_refresh`
seconds; without a picture it falls back to the button. There is never a
large placeholder.

### Compact and folded

`variant: compact` is one row: the name, "Day · 1 task open" (or "all
done") and the temperature in its state colour. It does not unfold — for
that, use the full card with `collapsible`, which folded looks the same.
`tap_action` decides what a tap does, by default the temperature's details —
or, say, navigating to a page with the full card, and then a chevron shows
that the row leads somewhere:

```yaml
type: custom:m3-aquarium-card
variant: compact
name: Aquarium
water_temperature_entity: sensor.aquarium_water_temperature
target: 25
feeding_entity: input_datetime.aquarium_fed
schedule:
  - { type: day, from: "10:00", to: "18:00" }
tap_action:
  action: navigate
  navigation_path: /lovelace/aquarium
```

`collapsible: true` gives the full card a fold arrow; folded, it is the same
row. It remembers the fold per device, or in `collapse_state_entity`, and
`default_collapsed` decides how it starts — two tanks fit above each other.

### Coming from 2.15

Nothing has to change: an existing card renders in the new layout, with
nothing lost.

| Before | Now |
|---|---|
| `light_day` … `co2`, `extra_devices` | The equipment group, in that order; heater and pump `readonly` unless `mode: toggle` |
| `target_range: [25, 27]` | The target band; "target" is its middle |
| `schedule: [{device, start, end}]` | Read as is; `{type, from, to}` adds pauses and CO₂ |
| `feeding_*`, `cleaning_*` | The *Feed* and *Clean* tasks; their reminders unchanged |
| `camera_style: thumbnail` / `live` | `camera_mode: button` |
| `camera_style: banner` / `none` | `banner` / `none` |
| The chips under the card | Their facts moved into the temperature pill and the care list |
| `accent_opacity` | The tint of the icon wells and pills |
| `tile_tint_opacity`, `camera_live_on_tap` | Only `variant: classic` |

`variant: classic` keeps the old layout exactly.

### Cleaning reminder

The care list only shows while you're looking at the dashboard, so the editor's
**Wartung → Erinnerung** section can create a real Home Assistant automation
that notifies you even when nothing is open. Pick one or more notify targets
(the dropdown is built from your own `notify.*` services) and a daily check
time, then press "Erinnerung einrichten". The card then:

- creates an `input_number` interval helper if `cleaning_interval_entity`
  isn't set yet, seeded with the current `cleaning_interval`, and writes it
  back into the card config;
- creates (or updates) an automation that fires daily at the chosen time and
  notifies each selected target when more days have passed since
  `cleaning_entity` than the interval helper allows.

The automation id is derived from `cleaning_entity`, so pressing the button
again updates the same automation instead of creating duplicates. It's a
completely normal automation — visible and editable under Settings →
Automations. Because both the care list and the automation read the same
`cleaning_interval_entity` helper, changing the interval there updates both
at once.

### Feeding reminder

Feeding is counted by the calendar day, not the last 24 hours, and anything
else that stamps the helper counts too, such as a Zigbee button in an
automation.

The editor's **Maintenance → Feeding** section creates the reminder, as it
does for cleaning: at `feeding_due_time` it notifies the chosen targets if
the fish have not been fed today. The notification carries a **Fed ✓**
button that stamps the helper, and any feeding — the card, a button or the
notification — clears the notification from the phones again.

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `variant` | `full` \| `compact` \| `classic` | `full` | The card, one row, or the layout before 2.16 |
| `name` / `icon` / `subtitle` | string | `Aquarium` / `mdi:fish` / – | Header |
| `water_temperature_entity` | string | – | `sensor` with `device_class: temperature` |
| `target` / `target_entity` | number / string | – | The target temperature, or an entity holding it (`number`, `input_number`, `climate`) |
| `tolerance` | number | `1` | The target band, ± K |
| `target_range` | `[number, number]` | `[24, 26]` | The band without `target` |
| `scale_min` / `scale_max` | number | `18` / `30` | The temperature band's ends |
| `heater_power_entity` | string | – | Power sensor; 0 W with the heater on is flagged while the water is below its band. Within it, a heater with its own thermostat rests |
| `ph_entity` / `tds_entity` | string | – | A line of water values under the band |
| `devices` | list of `{entity, name, icon, mode}` | – | The equipment; replaces the slots |
| `light_day` / `light_night` / `pump` / `heater` / `co2` / `extra_devices` | object / list | – | The old slots, still read |
| `mode` (per device) | `toggle` \| `confirm` \| `readonly` | heater/pump/filter `readonly`, else `toggle` | What a tap does |
| `max_devices_per_row` | number | `5` | Buttons per row before wrapping |
| `power_entity` | string | – | Beside the equipment heading |
| `schedule` | list of `{type, from, to, color}` | – | Lighting phases: `day`, `night`, `pause`, `co2`; `{device, start, end}` reads too |
| `schedule_entity` | string | – | A `schedule` helper as the day |
| `show_schedule` | boolean | `true` | The lighting day |
| `feeding_entity` / `feeding_due_time` | string | – / `19:00:00` | The daily feeding task |
| `cleaning_entity` / `cleaning_interval` / `cleaning_interval_entity` | string / number / string | – / `14` / – | The cleaning task |
| `tasks` | list of `{name, icon, last, interval_days, daily, due_time, button_label, action}` | – | More care tasks |
| `water_level_entity` | string | – | `binary_sensor`, on = low: a care row |
| `leak_entities` | list | – | Leak sensors (`binary_sensor`, on = wet): a red care row at the top while any is wet |
| `camera_entity` / `camera_mode` | string / `button` \| `banner` \| `none` | – / `button` | The camera |
| `camera_refresh` | number | `10` | Banner refresh in seconds (`0` = off) |
| `tap_action` | action | `more-info` | Compact: what a tap does |
| `collapsible` | boolean | `false` | Fold arrow; folded, the compact row |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | | – | As on the room card |
| `cleaning_notify_*`, `feeding_notify_*` | | – | The reminders, set up from the editor |
| `accent_color` / `accent_opacity` | string / number | aqua / `18` | The one accent, and its tint |
| `text_color` / `secondary_text_color` / `card_background` | string | theme | Colours |
| `animation` | `auto` \| `on` \| `off` | `auto` | The fish's swim, the morphs; off with reduced motion |
| `glass_background` | boolean | `true` | Frosted glass background |
| `radius` / `corners` | number / object | `28` | Corner radius |
| `camera_style`, `camera_live_on_tap`, `tile_tint_opacity` | | | `variant: classic` only |

</details>
