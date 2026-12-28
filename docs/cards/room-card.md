---
title: M3 Room Card
type: m3-room-card
category: household
display: Room
summary: One card per area: every device type it finds, climate readings and presence
table_order: 11
section_order: 31
---

One card per room. Point it at a Home Assistant area and it works out the rest:
which kinds of device are in there, what each of them is doing, the climate
readings, and whether anyone is in the room.

<img src="../images/room-card.png" alt="Room Card, discovering an area" width="440">
<img src="../images/room-card-manual.png" alt="Room Card holding cards of its own" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-room-card
area: living_room
```

That is the whole minimal configuration. Everything below only overrides what
the card already found.

### What it detects

Every entity assigned to the area, directly or through its device, grouped by
domain into nine built-in categories — light, fan, humidifier, climate, media,
cover, switch, vacuum, lock — plus anything named in `extra_domains`. A tile
appears only for a category that actually has an entity in the room, so the
grid grows with the house rather than showing empty placeholders.

Three kinds of entity are left out, and the first one matters more than it
sounds: entities Home Assistant marks as configuration or diagnostic. A single
smart plug contributes a child lock, an indicator light and a power-on
behaviour, all in the `switch` domain. Measured on one real install, a living
room holds 32 switches, of which 2 are things a person would call a switch.
Hidden and disabled entities are left out too, because the user has already
said they do not want to see them.

### The badges

The badge under each tile is the point of the card. With more than one device
it counts them — `2/4`. With exactly one it says what that device is doing:

| Category | Badge |
| --- | --- |
| `fan` | Preset, or the step derived from the fan's own `percentage_step` |
| `humidifier` | The target humidity |
| `climate` | The target temperature, or the HVAC mode when it has none |
| `media_player` | The title, or the source, shortened to 16 characters |
| `cover` | Open, Closed, or the position in percent |
| `lock` | Locked / Unlocked |
| everything else | On / Off |

An unavailable entity counts as not on; a category where *every* entity is
unavailable shows `—`, dims to 40% and cannot be tapped.

### Presence

A `binary_sensor` in the area with device class `occupancy`, `motion` or
`presence` is picked up on its own. While the room is occupied a dot pulses on
the room icon, the card takes a 7% wash of the presence colour, and the
subtitle reads "occupied · 3 devices on" instead of just the count.

`presence_style: dot_only` keeps the dot and drops the wash; `none` switches
the whole thing off. The pulse respects `animation: off` and the system's
reduced-motion setting.

### Sensor chips

Temperature, humidity and power, discovered from the area. Temperature and
humidity come from Home Assistant's own area settings first when they are set
there — a deliberate choice beats anything the card could guess — and from a
matching `device_class` otherwise. The power chip only appears above
`power_threshold` (5W by default): a room drawing 0.4W is a room drawing
nothing, and a chip saying so costs a row on every card that has a plug in it.

**A chip opens its own history.** A chip states a reading, and the question it
provokes is "since when" — so tapping one opens that entity's dialog, which is
where Home Assistant keeps the graph. It works for the temperature, humidity
and extra-sensor chips, for a single power sensor, and for the window or door
chip where exactly one contact is behind it.

Two kinds stay plain on purpose, because there is no single history to show: a
power chip summed from `power_entities`, and a window or door chip covering
several contacts. Those keep their old look and answer no press, so a chip that
does nothing never looks like one that failed.

### Choosing what appears

Each category also has its own `badge` mode: `auto` counts when it holds
several devices and reports the one device's state when it holds one, `count`
and `state` force either, and `none` drops the line entirely.

A category can take whether it is active from an entity of its own,
`active_entity`: a floor heating whose thermostat is in heat mode all season
is active only while its relay is on. The tile counts as active while that
entity is on, open, heating, cooling or playing. `active_style` sets how an
active tile looks: `tint` colours it (the default), `badge` keeps it neutral
with a small `active_icon` in the corner, `dot` with a small dot, `none`
changes nothing. `active_icon` and `active_color` replace the icon and colour
while active.

```yaml
categories:
  - domain: climate
    name: Floor heating
    active_entity: binary_sensor.living_room_floor_heating_relay
    active_style: badge
    active_icon: mdi:fire
    active_color: deep-orange
```

### Devices in another tile

A heater or a fan on a smart plug is a `switch` to Home Assistant, so it lands
on the switches tile. `add_entities` puts it where it belongs: on the climate
tile, counted and switched with the thermostats. Devices from another room
work too. A gathered device leaves the tile of its own kind.

```yaml
categories:
  - domain: climate
    add_entities:
      - switch.heater_plug
      - switch.fan_plug
```

A category of your own works the same way: give it a name that is no domain,
list it in `extra_domains`, and fill it with `add_entities`. In the editor it
appears in the category list as soon as it is named there.

```yaml
extra_domains:
  - heaters
categories:
  - domain: heaters
    name: Heaters
    icon: mdi:radiator
    add_entities:
      - switch.heater_plug
      - switch.towel_rail
```

Whole categories can be hidden or reordered, and individual devices can be
switched off in the editor's category list — each category shows every device
it found, with a toggle. An excluded device disappears from the tile, from its
count, and from anything the tile switches. This is where a plug's indicator
light goes when its integration does not mark it as a diagnostic entity.

The sensor chips work the same way: `temperature_entity`, `humidity_entity` and
`power_entity` override what was discovered, and `extra_sensors` adds chips in
the order given.

A tap on a chip opens its sensor. `sensor_actions` gives the temperature, humidity and
power chip a tap and a hold of their own (#237), and an entry in `extra_sensors` takes
`tap_action` and `hold_action` directly:

```yaml
type: custom:m3-room-card
area: living_room
sensor_actions:
  temperature:
    tap_action:
      action: more-info
      entity: climate.living_room
    hold_action:
      action: more-info
extra_sensors:
  - entity: sensor.living_room_co2
    tap_action:
      action: navigate
      navigation_path: /lovelace/air
```

Without an `entity`, `more-info` opens the chip's own sensor.

### What counts as active

An open cover counts as an active device, so a room can say "1 device active" all day.
With `cover_active: moving` a cover counts only while it opens or closes (#236). Its tile
keeps its color and position.

### Interaction

With one device behind a tile, a tap toggles it. With several, a tap opens a
picker listing each device with its own state — a room's four lights are four
decisions, not one — plus "All off" and "All on" for when it really is one
decision. Set `category_tap: toggle` to skip the picker and switch everything
at once.

The picker stays inside the card by default (`category_picker_mode: inline`).
Set `category_picker_mode: dialog` to open it in the shared M3 modal above the
dashboard, with a scrolling device list and the same controls and live states.
Each category can override the mode; leaving it unset inherits the card's
setting. Both settings are available in the visual editor. `detail_mode`
continues to choose how an individual entity's details open.

```yaml
type: custom:m3-room-card
area: living_room
category_picker_mode: dialog
categories:
  - domain: switch
    category_picker_mode: inline
```

Whatever the route, only devices that actually answer are switched, so the
result matches what the tile showed. A hold opens `detail_path` if one is set,
otherwise more-info for the first entity. Vacuums and locks have no meaningful
toggle, so a tap opens more-info instead of the card guessing at something a
person would rather decide.

### Tapping the header

The header is the card's title bar, and by default it either folds the card
(with `collapsible: true`) or does nothing at all. `tap_action` gives it a
normal Home Assistant action instead — most usefully `navigate`, so the room
card on an overview becomes the way into that room's own view.

```yaml
type: custom:m3-room-card
area: living_room
tap_action:
  action: navigate
  navigation_path: /lovelace/living-room
```

`navigate` and `url` work as they do everywhere, and `none` makes the header
deliberately inert. `perform-action` works as long as the action names its own
`target`.

`more-info` and `toggle` do **not** work here, and it is worth saying plainly:
a room card is an area, not an entity, so it has no implied target to hand
them, and both quietly do nothing without one. Point them at a tile's
`categories[].tap_action` instead, which does have an entity behind it.

A tap cannot both fold the card and open a view, so `tap_action` takes the
header over from the fold. The card still folds from its pill — "4 on ⌄" or
"Off ⌄", drawn as the appliance cards' pill — and the stored state is still
read and applied, so `collapse_state_entity` and an automation can fold it
too. `show_active_names: true` names what is on under the room's name —
"Kaffeemaschine, Radio" — instead of counting it, using the names the nested
cards give them.

To keep the fold on the header and still reach the room's view in one tap,
give the icon its own action with `icon_tap_action` (#113). A tap on the icon
runs it; a tap anywhere else on the header still folds the card.

```yaml
type: custom:m3-room-card
area: living_room
collapsible: true
icon_tap_action:
  action: navigate
  navigation_path: /lovelace/living-room
```

Note this is card-level and separate from `categories[].tap_action`, which
governs a tap on one category tile inside the body, and from `detail_path`,
which opens on a hold of a tile.

### The area's picture

A picture set for the area in Home Assistant's own area settings can show on
the card. `area_picture: icon` puts it in the icon well in place of the icon —
the card stays the same height. `area_picture: banner` draws it as a band
across the top of the card, edge to edge and fading into the card at its foot,
with the header below it. A tap on the banner does what a tap on the header
does: it folds the card, or runs the `tap_action`. Left out, or for an area
without a picture, the card is as it always was.

```yaml
type: custom:m3-room-card
area: living_room
area_picture: banner
```

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `area` | string | – | The HA area id. Required |
| `mode` | `auto` \| `manual` | `auto` | `auto` discovers the area's devices and draws a tile per category; `manual` draws none of that and shows only `cards` |
| `cards` | list | – | Lovelace cards drawn inside the folding body — below the tiles in `auto`, on their own in `manual`. Written as in a view; each entry also accepts `visible` (`{ entity, value? }` or `{ template }`) and `hidden` to show or hide it dynamically |
| `cards_columns` | number | `2` | How many of those cards sit side by side ; a card with `grid_options: { columns: full }` (or 12) takes the whole row, and `rows: 2` (up to 4) makes it as tall as that many rows, with the others beside it |
| `name` / `icon` | string | the area's own | The icon falls back to a guess from the room name |
| `area_picture` | `icon` \| `banner` | – | The area's picture in the icon well, or as a band across the top |
| `icon_tap_action` | action | – | What a tap on the room icon does (#113). Unset, the icon belongs to the header |
| `tap_action` | action | – | What a tap on the header does. Unset, it folds the card when `collapsible` is on. Set, it takes the header over from the fold; the pill still folds the card. |
| `detail_path` | string | – | Opened on hold |
| `extra_domains` | list | – | Domains beyond the built-in nine |
| `category_order` | list | – | Domains in the order you want them; the rest follow behind |
| `hidden_categories` | list | – | |
| `excluded_entities` | list | – | Individual devices to leave out, whatever category they fall into |
| `include_labels` | list | – | Only the area's devices carrying one of these labels — on the entity or on its device — as on the overview cards |
| `exclude_labels` | list | – | The area's devices carrying any of these labels are left out; an exclusion wins over an include |
| `category_tap` | `list` \| `toggle` | `list` | What a tap does when a tile holds several devices |
| `category_picker_mode` | `inline` \| `dialog` | `inline` | Open the device picker inside the card or in the viewport-level M3 modal. Applies when `category_tap: list` opens a picker |
| `categories` | list | – | Per category: `{ domain, name, icon, color, hidden, badge, tap_action, category_picker_mode, entities, add_entities, active_entity, active_style, active_icon, active_color }`. `category_picker_mode` overrides the card setting (`inline` or `dialog`), inheriting it when unset; `entities` keeps only the devices named there, for a room where naming two beats excluding thirteen; `add_entities` brings in devices of any kind, from other rooms too (see [Devices in another tile](#devices-in-another-tile)); `active_entity` decides whether the tile is active, `active_style` (`tint`, `badge`, `dot`, `none`) how that shows |
| `show_sensors` | boolean | `true` | |
| `temperature_entity` / `humidity_entity` / `power_entity` | string | discovered | |
| `heating_tint` | boolean | `false` | The temperature in orange while the room is being heated: a thermostat that reports `heating`, or, if it reports nothing, one whose target is above the reading |
| `heating_entities` | list | the area's thermostats | What says that it heats, also a pump, a relay or a valve position |
| `power_threshold` | number | `5` | Watts |
| `extra_sensors` | list | – | More chips, in order: an entity id, or `{ entity, icon, color, states, tap_action, hold_action }`. Without an `icon` the entity's own is shown, or its device class's; `states` are rules (`value`, `regex`, `above`, `below` → `icon`, `color`, `label`), first match wins |
| `sensor_actions` | object | – | `temperature`, `humidity`, `power`, each with `tap_action` and `hold_action` |
| `cover_active` | `open` \| `moving` | `open` | Whether an open cover counts as an active device, or only one that moves |
| `show_windows` | boolean | `true` | The window and door chip |
| `window_entities` | list | – | Overrides the discovery |
| `door_entities` | list | – | Contacts counted apart from the windows — a door, or something that is not a way in at all, like a blind's position contact. Home Assistant labels almost every contact sensor `door`, so which is which cannot be discovered |
| `presence_entity` | string | discovered | |
| `presence_style` | `tint` \| `dot_only` \| `none` | `tint` | |
| `collapsible` | boolean | `false` | Fold the card down to its header. On a card narrower than 260px (a half-width slot on a phone) the fold pill sits under the name instead of beside it |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `shape_by_state` | boolean | `false` | An idle category tile rounds out and its icon well becomes a circle; an active one keeps its corners and squircle, as on the button card |
| `default_collapsed` | boolean | `false` | |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | Scroll the card into view when it unfolds, clear of a docked navbar; how long that takes, in ms |
| `folded_sensors` | boolean \| list | `false` | The room at a glance while folded. One kind (e.g. `[temperature]`) sits as a chip beside the name. More than one stay as a row under the header, folded or open; the other chips sit with the tiles and fold away with them. `true` keeps the whole row. Windows and doors show only while one is open. Kinds: `temperature`, `humidity`, `power`, `windows`, `doors`; needs `show_sensors` |
| `collapse_state_entity` | string | – | An `input_boolean` holding the folded state |
| `strip_area_name` | boolean | `false` | Remove the room's name from a single device's name. Off because it assumes a convention |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |

The editor builds tiles from an entity picker — as a button, light, cover, media, compact climate or status card — and each row opens that card's own editor plus a visibility section (entity/state or Jinja2 template), so a nested card is as configurable as it is anywhere else. Any other Lovelace card can be added by hand and gets its own editor too.

</details>
