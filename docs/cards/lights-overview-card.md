---
title: M3 Lights Overview Card
type: m3-lights-overview-card
category: light
display: Lights Overview
summary: Every light grouped by area, with separate display and toggle filters
table_order: 4
section_order: 36
---

A room-by-room light overview, on the same pattern as Climate Overview above
(the two are meant to sit stacked on a dashboard): one tile per room with its
on/off state and count, or a flat list of every light. A tap toggles the
room's lights; hold opens a popup.

<img src="../images/lights-overview-card.png" alt="Lights Overview Card" width="440">
<img src="../images/lights-overview-card-popup.png" alt="Lights Overview Card, popup" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-lights-overview-card
auto_discover: true
```

### Entity source and room grouping

- **`auto_discover: true`** (default): finds every `light` entity assigned to
  a Home Assistant **area** and groups it into that area's tile. Unlike
  Climate Overview, a light with no area is dropped rather than becoming its
  own tile — a room-by-room overview has nothing useful to show for a light
  it can't group. Filter with `include_area` / `exclude_entities` /
  `include_labels` / `exclude_labels` / `include_state` / `exclude_state`.
- **`rooms`**: a manual list (`name`, `icon`, `entities`, `toggle_entities`)
  instead of auto-discovery.
- **`view`**: `rooms` (default, one tile per room) or `entities` (one tile
  per light, with the room name as a caption).
- **`group_handling`**: when a `light.group` and its members would otherwise
  both count as separate lights in the same room, drop one side —
  `prefer_groups` counts only the group, `prefer_members` only the members.
  Default `all` counts both.

### What's shown vs. what a tap switches

A tile's on/off state and count reflect every light the display filter above
lets through. What a **tap** actually switches can be narrower: set
`toggle_filter` (same vocabulary as the display filter) to switch only a
subset, or `exclude_toggle_entities` as a shorthand for "show it, but don't
switch it" on specific entities — useful for a light on a schedule or a
scene-only fixture that should be visible but not part of the room-wide
toggle. `toggle_inherit_filters: false` makes `toggle_filter` stand alone
instead of narrowing the display filter. A manual room's `toggle_entities`
defaults to its `entities`.

### Tap, hold and the popup

Same action system as Climate Overview: `tap_action` (default `toggle`) /
`hold_action` (default `popup`, or `more-info` in `entities` view) /
`double_tap_action`, with `popup.mode` choosing what hold opens —
**`default-grid`** (this same card again, scoped to the tapped room),
**`default-detail`** (HA's more-info dialog), or **`custom`** (an arbitrary
Lovelace card built from `popup.card`, with `[[area_id]]`, `[[entity_id]]`,
`[[name]]` placeholders resolved against the tapped room).

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `auto_discover` | boolean | `true` | Automatic discovery of lights by area |
| `include_domains` | list | `["light"]` | Which domains auto-discovery sweeps. A lamp on a smart plug is a `switch`, and nothing in Home Assistant says which switches are lighting — add `switch` and narrow the result with the include/exclude filters, or list the entities per room under `rooms` instead |
| `include_area` / `exclude_area` | list\<string\> | – | Filter for auto-discovery |
| `include_floor` / `exclude_floor` | list\<string\> | – | Floor filter for discovery: only these floors, or none of them |
| `include_entities` / `exclude_entities` | list\<string\> | – | Entity filter for auto-discovery |
| `include_labels` / `exclude_labels` | list\<string\> | – | Label filter for auto-discovery |
| `include_state` / `exclude_state` | list\<string\> | – | State filter (`on`/`off`/`unavailable`/`unknown`, or a custom value) |
| `group_handling` | `all` \| `prefer_groups` \| `prefer_members` | `all` | How a `light.group` and its members are counted |
| `rooms` | list (`name`, `icon`, `entities`, `toggle_entities`) | – | Manual room list instead of auto-discovery |
| `name` / `icon` | string | "Lights" / `mdi:lightbulb-group` | Header |
| `view` | `rooms` \| `entities` | `rooms` | Tile per room, or a flat per-light list |
| `sort` | `name` \| `area` \| `on_first` | `name` | Tile order. `area` follows Home Assistant: by floor, then as the areas are arranged in the area settings |
| `group_by_floor` | `false` | A heading per floor (in Home Assistant's order), the rooms under it in the card's order; rooms without a floor last |
| `show_header` | boolean | `true` | Card header |
| `show_count` | boolean | `true` | "N/total on" on a multi-light tile |
| `shape_by_state` | boolean | `false` | A tile whose lights are all off rounds out; one with a light on keeps its corners |
| `show_area` | boolean | `true` | Room name caption in `entities` view |
| `hide_device_name` | boolean | `false` | In `entities` view, a light's name without its device's in front ("KitchenSwitch Kitchen Light" becomes "Kitchen Light"), as Home Assistant's own cards show it. Handy for a switch shown as a light |
| `name_source` | `full` \| `entity` \| `device` \| `area` | `full` | In `entities` view, what a light is called; wins over `hide_device_name`: the full name, without the device's name in front, the device's name alone, or the area's |
| `use_light_color` | boolean | `false` | In `entities` view, a tile that is on takes the color its lamp shines in, or its white's warmth; `on_color` where the lamp reports none |
| `brightness_slider` | boolean | `false` | In `entities` view (and so in the room popups), a dimmable light's tile is its own brightness slider, as in Google Home: it fills from the left to the brightness and the tile is the track: a tap sets the brightness under the finger, a sideways drag follows the finger, a tap on the icon or name toggles and a hold still opens the details |
| `update_on_release` | boolean | `false` | With `brightness_slider`: change the light once, on letting go, instead of while dragging |
| `slider_direction` | `horizontal` \| `vertical` | `horizontal` | With `brightness_slider`: fill from the left and drag sideways, or fill from the bottom and drag up/down after holding the tile for a moment (a quick swipe still scrolls; a mouse drags at once); vertical tiles look like the heating card's — square, as many to a row as fit `tile_size`, the icon in a well beside the name and the brightness large at the bottom; there only the icon toggles — and `columns` sets how many share a row |
| `tile_size` | number | `150` | Vertical slider tiles: a tile's least width in px (90–400); square unless `tile_height` is set |
| `tile_height` | number | — | Vertical slider tiles: a fixed height in px instead of square |
| `columns` | number | auto | Tiles per row (1–6); left out, as many as fit, and a lone tile takes the whole width |
| `collapsible` | boolean | `false` | A fold arrow in the header; folded, only the header and its summary show (needs the header) |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed` | boolean | `false` | Start folded |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | Scroll the card into view when it unfolds, clear of a docked navbar; how long that takes, in ms |
| `collapse_memory` | `device` \| `session` | `device` | Where the fold is remembered |
| `collapse_state_entity` | string | – | An `input_boolean` holding the fold, the same on every device |
| `hide_empty_rooms` | boolean | `false` | Drop rooms with no matching lights |
| `toggle_filter` | object (same fields as the display filter) | – | Narrower filter for what a tap actually switches |
| `exclude_toggle_entities` | list\<string\> | – | Shorthand: show these, but never toggle them |
| `toggle_inherit_filters` | boolean | `true` | Whether `toggle_filter` narrows the display filter or stands alone |
| `toggle_group_handling` | `all` \| `prefer_groups` \| `prefer_members` | `group_handling` | `group_handling`, applied to the toggle set instead |
| `tap_action` / `hold_action` / `double_tap_action` | action config | toggle / popup / none | Tap/hold/double-tap actions; adds a `popup` action kind |
| `popup` | object (`mode`, `title`, `view`, `sort`, `show_area`, `show_header`, `card`, filter fields) | – | Popup shown by the `popup` action — see above |
| `on_color` / `off_color` | string | theme default | Tile color by state |
| `accent_color` / `accent_opacity` | string / number | theme default / `12` | Header icon accent |
| `tile_tint_opacity` | number | – | Tile background tint strength |
| `text_color` / `secondary_text_color` | string | theme default | Room names/values vs. secondary text |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Respects `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |

</details>
