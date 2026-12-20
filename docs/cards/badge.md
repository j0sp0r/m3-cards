---
title: M3 Badge
type: m3-badge
kind: badge
category: household
display: Badge
summary: Not a card but a badge: an entity as a frosted M3 pill in a view's badge row
table_order: 8
section_order: 63
---

Home Assistant's badges, the small pills along the top of a view, in the
suite's look. It is a badge, not a card: add it where badges go, under
*Badges* when editing a view, and pick **M3 Badge**.

A frosted pill with a rim, the icon in a round tonal well, and the name set
small over the value. It is Material 3 Expressive held still: something that
is on says so with its shape, not with motion. The well squares up and fills
with the colour, and the pill squares a little, as the room's button tiles do.

```yaml
type: custom:m3-badge
entity: sensor.living_room_temperature
```

`layout: inline` puts the name and the value on one line. `show_name`,
`show_state` and `show_icon` leave a part out; with both name and value
off, the badge is a round button around the icon. `color` sets the well's
colour (a theme name or a hex value). `states` gives a state its own label,
icon or colour, as the status rules of the cards do.

```yaml
type: custom:m3-badge
entity: binary_sensor.front_door
name: Front door
states:
  - { value: "on", label: Open, color: amber, icon: mdi:door-open }
  - { label: Closed, icon: mdi:door-closed }
```

A tap opens the entity's details, the M3 detail sheet or, with `detail_mode: more_info`, Home Assistant's dialog (#162); `tap_action` and `hold_action` change that.

<details>
<summary>Configuration, examples & options</summary>

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | – | **Required.** The entity it shows |
| `name` | string | friendly name | The name |
| `icon` | string | the entity's | The icon |
| `color` | string | `primary` | The well's colour, and the fill while on |
| `layout` | string | `stacked` | `stacked` (name over value) or `inline` (one line) |
| `show_name` | boolean | `true` | The name |
| `show_state` | boolean | `true` | The value |
| `show_icon` | boolean | `true` | The icon well |
| `states` | list | – | Per-state `label`, `icon` and `color`, matched by `value`, `regex`, `above` or `below` |
| `detail_mode` | string | `sheet` | `more_info` opens Home Assistant's dialog instead of the M3 detail sheet |
| `tap_action` | action | `more-info` | On a tap |
| `hold_action` | action | – | On a long press |

</details>
