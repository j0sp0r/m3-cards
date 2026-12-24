---
title: M3 Humidifier Card Mini
type: m3-humidifier-card-mini
category: household
display: Humidifier Mini
summary: The mini climate card's tile for a humidifier or dehumidifier
table_order: 12
section_order: 33
---

A humidifier or dehumidifier as the mini climate card's tile: icon and on/off
button on top, name and "current humidity · what it is doing" below, the target
humidity between minus and plus at the bottom. Same size, same places, so the
two stand side by side in a room as a pair. Modes, fan speed and extras are the
full humidifier card's; a tap on the name opens it.

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-humidifier-card-mini
entity: humidifier.bedroom
```

The step, the range and the kind of device come off the entity. A tap on the
target opens a field to type it, and holding minus or plus keeps stepping; the
value is sent once, a moment after the last step.

### Devices that are not humidifier entities

As on the full card, `entity` may be a `switch` or a `fan`, with the readings
named beside it:

```yaml
type: custom:m3-humidifier-card-mini
entity: switch.basement_dehumidifier
device_kind: dehumidifier
current_entity: sensor.basement_humidity
target_entity: number.basement_target_humidity
```

Without a target there is nothing to step, and the bottom row shows a dash.

## Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `entity` | string | **Required** | `humidifier.*`, or a `switch.*`/`fan.*` with the readings below |
| `name` | string | entity `friendly_name` | Displayed name |
| `icon` | string | by kind of device | Icon in the icon tile |
| `device_kind` | `humidifier` \| `dehumidifier` | from `device_class` | Decides the default icon |
| `current_entity` | string | the entity's `current_humidity` | Sensor for the current humidity |
| `target_entity` | string | the entity itself | Where the target is read and set: a `number.*`, an `input_number.*` or another `humidifier.*` |
| `action_entity` | string | the entity's `action` | Sensor that says `drying`, `humidifying`, `idle` or `off` |
| `target_tap_action` | `edit` \| `more_info` | `edit` | A tap on the target: a field to type the value, or the details |
| `humidity_step` | number | the entity's `target_humidity_step`, else `1` | Step of minus and plus, in % |
| `min_humidity` / `max_humidity` | number | from the entity | Range of the target, in % |
| `accent_color` | string | the mode's colour | Icon, on/off button and plus while the device is on |
| `power_fill` | `tint` \| `solid` | `tint` | `solid` fills the on/off button with the colour while on |
| `shape_by_state` | boolean | `false` | While it is on, the corners tighten to the button cards' active shape, and the on/off button turns from a circle into a squircle |
| `active_fill` | boolean | `false` | While it is on, the card takes a wash of its colour |
| `glass_background` | boolean | `true` | Frosted glass background (off for solid themes) |
| `animation` | string | `auto` | `auto` follows the system's reduce-motion setting; `off` stops every transition. `auto`, `on` or `off` |
| `unavailable_style` | `dimmed` \| `normal` \| `hidden` | `dimmed` | Display when the entity is `unavailable`/`unknown` |
| `radius` | number (px) | `28` | Card corner radius |
| `corners` | object | – | Optional per-corner override: `top_left`, `top_right`, `bottom_right`, `bottom_left` (px) |

</details>
