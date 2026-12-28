---
title: M3 Active Card
type: m3-active-card
category: household
display: Active
summary: The lamps, sockets and players that are on right now, one tap switches it off — and no card while nothing is on
table_order: 21
section_order: 66
---

<img src="../images/active-card.png" alt="Active Card" width="440">

For the start page: what is still on, and one tap to switch it off. Each
device that is on is a tile with its reading and its room, drawn as a button
card that is on. A tap switches it off, a hold opens its details, and a
sideways drag on a dimmable lamp sets its brightness. Switched off, the tile
stands there as off for a moment — another tap brings the device back — and
goes, and with the last one the whole card goes too, without leaving a gap.

It shows only what you give it. A house has a hundred switches that are always
on, child locks and LED settings among them, so nothing is picked up by
itself: list the devices, or give them a label.

```yaml
type: custom:m3-active-card
entities:
  - light.floor_lamp
  - light.kitchen
  - entity: switch.computer
    in_use_above: 10
```

### In use or only switched on

The socket of a computer is on all day; what matters is whether the computer
is. `in_use_above` is the line between standby and use, in watts:

- **At or below it**, a tap switches the device off at once.
- **Above it**, the tile says "85 W · In use" and a tap asks first. With
  `in_use_action: block` it does not switch at all.
- **"All off" and "Room off"** leave a device in use on, and say so.
- **With no reading** the card asks as well, rather than cutting the power to
  something that may be running.

The reading comes from the power sensor on the same device, or from
`power_entity`. Some devices draw the same in standby as in use; for those,
`in_use_entity` takes the answer from somewhere else — the power sensor of
another device, held against `in_use_above`, or any entity that is on during
use:

```yaml
type: custom:m3-active-card
entities:
  - entity: switch.monitor_right
    in_use_above: 10
  - entity: switch.monitor_left
    in_use_entity: sensor.monitor_right_power
    in_use_above: 10
```

<details>
<summary>Configuration, examples & options</summary>

### By label

With a label, a new device joins the card without editing it. Create one in
Home Assistant (Settings → Areas, labels & zones), give it to the devices, and
name it here. An entity counts with its own label or its device's; settings
such as a child lock stay out. A lamp and a switch on the same device are
shown once, as the lamp; the sockets of a power strip each keep their tile.

```yaml
type: custom:m3-active-card
label: quick_off
exclude:
  areas: [garden]
  entities: ["switch.aquarium_*"]
```

### By room, with a protected device

```yaml
type: custom:m3-active-card
label: quick_off
view: rooms
protected:
  - switch.printer
when_empty: row
```

A protected device is never switched by "All off" or "Room off", and on its
own only after a question.

### Undo

After switching off, a message offers to undo it for five seconds: lamps come
back with their brightness and color, a thermostat with its mode and
temperature. A socket gets its power back; whether the computer behind it
starts again is up to the computer.

### Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entities` | list | – | The devices: entity ids, or entries with the options below |
| `label` | string / list | – | Everything carrying one of these labels, in addition to `entities` |
| `domains` | list | `light`, `switch`, `fan`, `media_player`, `climate`, `input_boolean` | Which kinds of entity the label brings in |
| `areas` | list | – | Keeps what the label brings in to these areas |
| `exclude` | object | – | What the label should not bring in: `entities` (with `*`), `areas`, `labels`, `device_classes` |
| `in_use_above` | number | – | The threshold in W for every measured socket without its own |
| `in_use_action` | string | `confirm` | Switching off a device in use: `confirm` asks, `block` refuses |
| `protected` | list | – | Never switched by "All off" or "Room off", on their own only after a question |
| `confirm_all` | boolean | `false` | Ask before "All off" and "Room off" |
| `view` | string | `tiles` | `tiles`, or `rooms` with a heading and a "Room off" button per room |
| `columns` | number | `2` (`1` in `rooms`) | Tiles per row, 1–3; fewer on a narrow card |
| `max_items` | number | `8` | Tiles before "show more" |
| `when_empty` | string | `hide` | Nothing on: `hide` takes the card off the dashboard, `row` shows "All off". While the dashboard is edited the card always stays |
| `long_on_minutes` | object | `light: 180`, `switch: 240`, `media_player: 240`, `climate: 120`, `fan: 180` | On for longer than this, a device moves to the top in amber, with the time; `0` is never. A device in use does not count |
| `media_active_states` | list | `playing`, `paused`, `buffering`, `on` | When a player counts as on |
| `media_off` | string | `turn_off` | `pause` pauses players instead. A player that cannot turn off is paused either way |
| `name` / `icon` | string | "On now" / by kind | The header |
| `color` | string | by kind | One color for all tiles, such as `primary`; an entry's own `color` wins |
| `show_header` | boolean | `true` | The header with the number and the measured power |
| `show_filters` | boolean | `true` | Chips that filter by kind, from two kinds on; "All off" then switches that kind |
| `show_all_off` | boolean | `true` | The "All off" button |
| `brightness_slider` | boolean | `true` | A sideways drag on a dimmable lamp's tile sets its brightness; `false` leaves the swipe to the dashboard |
| `tap_action` | action | switches off | A tap on a tile; set, it does this instead |
| `hold_action` | action | `more-info` | A hold on a tile |
| `animation` | string | `auto` | `off` for no movement; reduced motion always wins |
| `glass_background` | boolean | `true` | Frosted glass |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |

The header's power is the sum of what is measured. With nothing measured it is
left out rather than guessed.

An entry in `entities` takes:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | – | The entity |
| `name` / `icon` / `color` | string | the entity's name / – / by kind | How the tile looks |
| `in_use_above` | number | the card's | The threshold in W; `0` for none |
| `in_use_entity` | string | – | What tells whether it is in use, when its own meter does not |
| `in_use_action` | string | the card's | `confirm` or `block` |
| `power_entity` | string | the device's | The power sensor |
| `protected` | boolean | `false` | As above |
| `long_on_minutes` | number | by kind | As above |
| `tap_action` / `hold_action` | action | the card's | As above |

</details>
