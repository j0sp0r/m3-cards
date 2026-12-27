---
title: M3 Fan Card
type: m3-fan-card
category: climate
display: Fan
summary: A fan or an air purifier — the turning rotor is the slider's handle, with presets, oscillation, direction, fine dust and filter
table_order: 4
section_order: 67
---

A fan or an air purifier in one card. The rotor sits on the slider and is its
handle: drag it to set the speed. It turns as fast as the device runs, gains
petals with the speed and turns the other way in reverse.

<img src="../images/fan-card.png" alt="Fan Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-fan-card
entity: fan.living_room
```

That is the whole configuration for a fan. The card reads from the entity what
it can do and draws only that: a fan without oscillation has no button for it,
and the other blocks keep their size.

### The speed

- Dragging sets the speed, all the way to the left switches off. A tap on the
  rail jumps to that speed.
- While it is off, a tap on the rotor starts the fan with its last speed.
- Up to ten speeds the slider snaps, with a dot for each, and says "Level 2";
  above that it shows percent.
- **A device that names no speed**, as many purifiers do in their automatic
  mode, gets one unbroken bar and the word "Auto". Dragging still sets a speed.
- **A fan that can only be on or off** gets the same rail as a wide switch.

### An air purifier

```yaml
type: custom:m3-fan-card
entity: fan.air_purifier
icon: mdi:air-purifier
pm25_entity: sensor.air_purifier_pm25
filter_entity: sensor.air_purifier_filter
temperature_entity: sensor.air_purifier_temperature
```

The three sensors appear as chips, and the air also as a word beside the state.
A tap on a chip opens its history. The editor offers matching sensors of the
same device to pick from; nothing is taken over on its own.

Fine dust is good up to 12 µg/m³ and moderate up to 35, bad above; `pm25_good`
and `pm25_moderate` move both limits. The filter chip turns amber at
`filter_warn` or below.

### Presets

Up to four presets are buttons, more become a menu. So do long names on a
narrow card. Common ones such as sleep, turbo or nature have a name in your
language and an icon; `presets` picks, orders and renames them:

```yaml
type: custom:m3-fan-card
entity: fan.living_room
presets:
  - preset: sleep_mode
    name: Night
    icon: mdi:bed
  - preset: turbo
```

### Smaller

`size: row`, `tile` or `pill` show the rotor in place of the icon, the speed and
an on/off button; a tap opens the whole card. With `collapsible` the card folds
to its header instead.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `entity` | — | Required. A `fan` |
| `name` | the entity's name | |
| `icon` | the entity's, else `mdi:fan` | The icon in the header |
| `pm25_entity` | — | Fine dust sensor |
| `pm25_good` / `pm25_moderate` | `12` / `35` | Limits in µg/m³ |
| `filter_entity` | — | What is left of the filter |
| `filter_warn` | `10` | At or below this the filter chip warns |
| `temperature_entity` | — | Temperature chip |
| `presets` | all of the device | List of `preset`, `name`, `icon` |
| `preset_style` | `auto` | `auto`, `pills` or `dropdown` |
| `show_oscillate` | `true` | The oscillation button, if the device can |
| `show_direction` | `true` | The direction button, if the device can |
| `size` | `full` | `full`, or a compact card: `row`, `tile`, `pill` |
| `expand_mode` | `inline` | Where a compact or folded card opens: in place, or `sheet` for the bottom sheet |
| `shape_by_state` | `false` | While it is on, the corners tighten to the button cards' active radius |
| `active_fill` | `false` | While it is on, the card takes a wash of its colour |
| `collapsible` | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | `false`, `240` | An opening card scrolls itself into view |
| `fold_when_idle` | `false` | Fold by itself when it is switched off, once |
| `accent_color` | `primary` | Rotor, slider and active buttons |
| `text_color`, `secondary_text_color`, `card_background` | theme | |
| `animation` | `auto` | `auto` follows the system's reduce-motion setting; `off` stops the rotor and every transition |

The details sheet of a `fan` shows this card at the top.

</details>
