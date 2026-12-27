---
title: M3 Humidifier Card
type: m3-humidifier-card
category: household
display: Humidifier
summary: Target humidity, mode, fan speed and extras — and it need not be a humidifier entity
table_order: 12
section_order: 32
---

Target humidity, mode, fan speed and a device's extras in one card. Home
Assistant's own humidifier card cannot set a fan speed, so the usual answer is a
second card beside it — this is the one card.

It also does not insist that `entity` is a `humidifier`. Plenty of dehumidifiers
are exposed as a switch plus a number plus a sensor, and those work here too;
see "Devices that are not humidifier entities" below.

<img src="../images/humidifier-card.png" alt="Humidifier Card" width="440">

<sub>The same device twice: everything, and then `layout: [slider, modes]`.</sub>

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-humidifier-card
entity: humidifier.basement
```

That is the whole configuration for a device that reports properly: the current
and target humidity, the modes and the range all come off the entity.

### The four blocks

| Block | What it draws |
| --- | --- |
| `slider` | The target-humidity slider, with the label and value above it. Its wave only moves while the device is actually working; at idle it flattens to a bar, which is what the screenshot above shows |
| `modes` | A pill per mode, plus an off pill — turning the device off is not a mode. A device without modes gets the two pills Off and On |
| `fan` | A pill per fan step, with a three-bar icon that fills with the step |
| `chips` | Water tank, toggleable switches, read-only readings |

`layout` sets both the order and what appears at all. Leaving a block out of the
list hides it — one mechanism rather than an array plus a set of `show_*` flags
that can contradict it.

```yaml
type: custom:m3-humidifier-card
entity: humidifier.basement
layout: [slider, modes]     # no fan row, no chips
```

### Devices that are not humidifier entities

A Tuya or Zigbee dehumidifier is often a `switch` for on/off, a `number` for the
target and a `sensor` for the reading. Point the card at the switch and name the
rest:

```yaml
type: custom:m3-humidifier-card
entity: switch.basement_dehumidifier
device_kind: dehumidifier
current_entity: sensor.basement_humidity
target_entity: number.basement_target
mode_entity: select.basement_mode        # modes from a select
fan_entity: select.basement_fan_speed    # fan speed from a select
tank_entity: sensor.basement_tank
controls:
  - entity: switch.basement_ioniser
    name: Ioniser
    icon: mdi:air-filter
    color: "#8f79e0"
sensors:
  - entity: sensor.basement_filter
    label: Filter ok
    icon: mdi:air-filter
```

`humidifier`, `switch`, `fan`, `select`, `input_select`, `number` and
`input_number` are all handled; the card works out which service each one wants.

### Modes

Modes come from `available_modes`, from `mode_entity`'s options, or from an
explicit `modes` list. Each mode may carry a name, an icon and a colour, and an
unrecognised mode still gets a deliberate-looking colour from a palette rather
than a grey one.

```yaml
modes:
  - mode: sleep
    name: Night
    icon: mdi:weather-night
    color: "#8f79e0"
  - mode: turbo
    hidden: true
```

`mode_style` is `icon_label`, `icon_only`, or `dropdown`; more than five modes
switch to a dropdown on their own, and a narrow card drops the labels.

### Fan speed

The row reads whichever of the three shapes the entity has: a fan's
`preset_modes`, a fan's percentage (mapped to off / low / medium / high), or a
`select`'s options. `fan_steps` overrides all of it:

```yaml
fan_steps:
  - { name: Off }
  - { name: Quiet, preset: sleep }
  - { name: Normal, percentage: 60 }
  - { name: Max, option: turbo }
```

### Smaller

`size` shows the reading and what the device is doing, and leaves the rest for
a tap:

| `size` | Shows |
| --- | --- |
| `row` | One line: icon, name, "52 % · Humidifying · Target 55 %", and the on/off button |
| `tile` | A half-width square: the humidity large, the on/off button in its corner |
| `pill` | A chip with the icon and the humidity |

A tap opens the full card, in place or with `expand_mode: sheet` in the bottom
sheet; a tap on its header closes it again. A full tank is said first, since it
has stopped the device.

For a tile with the target to adjust on it, there is the
[mini humidifier card](humidifier-card-mini.md).

```yaml
type: custom:m3-humidifier-card
entity: humidifier.bedroom
size: tile
expand_mode: sheet
```

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `entity` | — | Required. The thing the card turns on and off |
| `current_entity` | the entity's `current_humidity` | Where the reading comes from |
| `target_entity` | the entity's `humidity` | Where the target lives |
| `action_entity` | the entity's `action` | Drying / humidifying / idle |
| `device_kind` | from `device_class` | `humidifier` or `dehumidifier` — wording and icon |
| `min_humidity` / `max_humidity` | from the entity, else 30 / 80 | Slider range |
| `humidity_step` | the entity's `target_humidity_step`, else `1` | Step for dragging and for the arrow keys |
| `mode_entity` | — | A `select` holding the mode |
| `modes` | from the entity | Explicit list, with name, icon, colour, `hidden` |
| `mode_style` | `icon_label` | `icon_label`, `icon_only`, `dropdown` |
| `mode_buttons` | `separate` | `separate`, `connected`, `grow`: the mode and fan rows as single buttons, as one bar with the chosen one as a full pill, or with the chosen button wider than the rest |
| `wave_style` | `wavy` | `wavy`, `flat`: the target slider's filled part moves while the device works, or stays a straight line |
| `fan_entity` | — | A `fan` or a `select`. Unset hides the row |
| `fan_steps` | derived | Explicit steps |
| `tank_entity` | — | A level sensor or a `binary_sensor` |
| `tank_warn` / `tank_full` | `70` / `95` | Percentages at which the chip turns amber, then red |
| `tank_style` | `chip` | `chip` or `bar` (hidden) |
| `controls` | — | Chips that toggle: switch, button, select |
| `sensors` | — | Read-only chips |
| `layout` | all four | Which blocks, in which order |
| `size` | `full` | `full`, or a compact card: `row`, `tile`, `pill` — see "Smaller" |
| `expand_mode` | `inline` | Where a tap on a compact card opens the full one: `inline` grows it in place, `sheet` opens it in the bottom sheet, so the cards around it stay put. With `collapsible` it says where the chevron opens the card |
| `shape_by_state` | `false` | While it is on, the corners tighten to the button cards' active radius; off, the card keeps its own |
| `collapsible` | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `fold_when_idle` | `false` | Fold by itself when it is switched off, once |
| `active_fill` | `false` | While it is on, the card takes a wash of its colour, like a lamp's brightness fill on a button card |
| `animation` | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |

### What it does when things are missing

`action` is optional in the humidifier contract and many integrations omit it.
Without it the card infers drying or humidifying from the direction between
current and target rather than showing nothing. A device with no modes gets no
mode row. A tank sensor that is a plain `binary_sensor` shows a chip only when
it is full — "not full" is not news.

</details>
