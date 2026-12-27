---
title: M3 Heating Card
type: m3-heating-card
category: climate
display: Heating
summary: Every thermostat as a tile that fills to its target; hold and drag up or down to change it
table_order: 5
section_order: 64
---

The heating at a glance: one tile per thermostat, two to a row. Each tile is
a level. It fills from the bottom to the target temperature, between the
thermostat's own minimum and maximum. The tile says how the room is doing
in words: *Heating*, *Reached* or *Off*, with the temperature now beside it.
The icon well is round while the thermostat is off and squares up while it
is on (`shape_by_state`).

```yaml
type: custom:m3-heating-card
```

That is every climate entity. `entities` picks and orders them, and a room
can carry its own `name` and `icon`:

```yaml
type: custom:m3-heating-card
entities:
  - climate.living_room
  - entity: climate.bathroom
    name: Bath
chips:
  - name: All eco 17°
    icon: mdi:leaf
    tap_action:
      action: perform-action
      perform_action: script.heating_eco
```

### One tile on its own

With `entity` instead of `entities`, the card is a single thermostat's tile
and nothing else — no card, header or chips round it — to sit in a room
card or a grid beside other tiles. It takes half a row and two rows of
height by default; in a room card, `grid_options: { rows: 2 }` gives it the
same.

```yaml
type: custom:m3-heating-card
entity: climate.bedroom
name: Thermostat
grid_options:
  rows: 2
```

### Changing the temperature

Hold a tile for a moment — a tick of haptics says it has picked the level
up — then drag up or down. The number follows your finger in the
thermostat's own steps, and the target is set once, when you let go. A plain
swipe still scrolls the page: on a phone, up and down is how a dashboard
scrolls, and the tiles fill almost the whole card, so a swipe that changed
the temperature would leave nowhere to scroll from. With a mouse the drag
starts at once.

A tap on the tile opens the thermostat's details, and the icon switches it
on and off. `show_arrows` adds up/down arrows that step it one notch at a
time (several taps in a row are sent as one call), and `show_now_line` a
dashed line at the room's temperature now — under the fill, the room is
still warming. Both are off by default: the drag is the way to change it,
and the tile reads cleaner without them. A thermostat holding a heat/cool band shows
the band and has no level to drag.

`color_by_temperature` gives each tile the colour of its setpoint: blue for
a cool 11 °C, through amber around 19 °C, to red-orange at 25 °C. The colour
blends as the value changes, so a drag moves smoothly through it.
`show_humidity` puts the room's humidity beside the temperature now — the
thermostat's own, or a sensor's given as `humidity_entity` on that room (or
on the card, with `entity`).

`chips` puts action buttons under the tiles — everything to eco, a window
open — each with a `name`, an `icon` and a `tap_action`.

A switched-off thermostat's tile is grey, so the rooms that are off stand
apart from the warm ones at a glance.
`off_style: plain` leaves it on the bare glass instead, as a switched-off
button card is — for a lone tile in a room card among the plugs.

### Folding

`collapsible: true` puts a fold arrow in the header, as on the appliance,
vacuum and printer cards. Folded, the card is just its header with the
summary ("2 of 5 heating"), and the tiles and chips fold away. It remembers
the fold per device, per session with `collapse_memory: session`, or in an
`input_boolean` given as `collapse_state_entity`, so it is the same on every
screen. `default_collapsed` decides how it starts. Folding needs the header,
so it does nothing with `show_header: false` or `entity`.

```yaml
type: custom:m3-heating-card
collapsible: true
default_collapsed: true
```

<details>
<summary>Configuration, examples & options</summary>

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entities` | list | every climate entity | The thermostats: an id, or `{ entity, name, icon, humidity_entity }` |
| `entity` | string | – | One thermostat's tile alone, with nothing round it |
| `name` | string | `Heating` | The header's name |
| `icon` | string | `mdi:fire` | The header's icon |
| `color` | string | `#ef8a5a` | The heating colour: the fill, and the icon while heating |
| `color_by_temperature` | boolean | `false` | Each tile coloured by its setpoint, blue (cool) to red-orange (hot), blending |
| `show_humidity` | boolean | `false` | The humidity beside the temperature now |
| `humidity_entity` | string | – | With `entity`: a humidity sensor for the tile (per room: in `entities`) |
| `columns` | number | auto | Tiles per row (1–6); left out, as many square tiles as fit `tile_size` — two on a phone |
| `tile_size` | number | `150` | A tile's least width in px (90–400); the tiles are square, so this is roughly their size |
| `tile_height` | number | — | A fixed tile height in px instead of square tiles |
| `step` | number | the thermostat's | The setpoint step |
| `show_header` | boolean | `true` | The header with the summary |
| `show_arrows` | boolean | `false` | Up/down arrows for single steps |
| `show_now_line` | boolean | `false` | A dashed line at the temperature now |
| `shape_by_state` | boolean | `true` | Icon well round while off, squared while on |
| `off_style` | `grey` \| `plain` | `grey` | A switched-off tile: grey, or the bare glass of an off button card |
| `power_position` | `left` \| `right` | `left` | The side of the tile the on/off button sits on |
| `chips` | list | – | Action chips: `name`, `icon`, `tap_action` |
| `collapsible` | boolean | `false` | A fold arrow in the header; folded, only the header and its summary show |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed` | boolean | `false` | Start folded |
| `collapse_memory` | `device` \| `session` | `device` | Where the fold is remembered |
| `collapse_state_entity` | string | – | An `input_boolean` holding the fold, the same on every device |
| `scroll_on_expand` | boolean | `false` | Scroll the card into view when it unfolds |
| `glass_background` | boolean | `true` | Frosted glass |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |
| `radius` | number | `28` | The card's corner radius |

</details>
