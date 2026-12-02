---
title: M3 Heating Card
type: m3-heating-card
category: climate
display: Heating
summary: Every thermostat as a tile that fills to its target; hold and drag, or step, to change it
table_order: 5
section_order: 64
---

The heating at a glance: one tile per thermostat, two to a row. Each tile is
a level. It fills from the bottom to the target temperature, between the
thermostat's own minimum and maximum, and a dashed line marks the room's
temperature now. Under the fill, the room is still warming; at or over it,
the target is reached. The tile says so in words too: *Heating*, *Reached*,
or *Off*, with the temperature now beside it.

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

### Changing the temperature

Hold a tile for a moment — a tick of haptics says it has picked the level
up — then drag up or down. The number follows your finger in the
thermostat's own steps, and the target is set once, when you let go. A plain
swipe still scrolls the page: on a phone, up and down is how a dashboard
scrolls, and the tiles fill almost the whole card, so a swipe that changed
the temperature would leave nowhere to scroll from. With a mouse the drag
starts at once.

The arrows on the right step it one notch at a time; several taps in a row
are sent as one call. A tap on the tile opens the thermostat's details, and
the icon switches it on and off. A thermostat holding a heat/cool band shows
the band and has no level to drag.

`chips` puts action buttons under the tiles — everything to eco, a window
open — each with a `name`, an `icon` and a `tap_action`.

<details>
<summary>Configuration, examples & options</summary>

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entities` | list | every climate entity | The thermostats: an id, or `{ entity, name, icon }` |
| `name` | string | `Heating` | The header's name |
| `icon` | string | `mdi:fire` | The header's icon |
| `color` | string | `#ef8a5a` | The heating colour: the fill, and the icon while heating |
| `columns` | number | `2` | Tiles per row |
| `step` | number | the thermostat's | The setpoint step |
| `show_header` | boolean | `true` | The header with the summary |
| `chips` | list | – | Action chips: `name`, `icon`, `tap_action` |
| `glass_background` | boolean | `true` | Frosted glass |

</details>
