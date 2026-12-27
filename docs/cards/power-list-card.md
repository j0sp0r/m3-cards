---
title: M3 Power List Card
type: m3-power-list-card
category: energy
display: Power List
summary: Sorted list of power sensors with threshold filter and share bar
table_order: 5
section_order: 8
---

Replaces an `entities` card for smart-plug/power overviews: shows power
sensors as a sorted list with share bars, hiding inactive devices behind a
collapsible section by default.

<img src="../images/power-list-card.png" alt="Power List Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-power-list-card
auto_discover: true
name: Smart Plugs
```

### Entity source

- **Manual list** (`entities`): an array with `entity` (required) and
  optionally `name`, `icon`, `type` (`consumer` | `producer`, default
  `consumer`) per entry. The editor manages the list as a simple sensor
  picker; per-entry name/icon/type overrides can be fine-tuned directly in
  the card's YAML editor.
- **`auto_discover: true`**: automatically picks up every `sensor` entity
  with `device_class: power`, optionally restricted to `include_area` /
  `include_label`, plus `exclude_entities` to exclude specific ones.
- **`source: energy`**: the power sensors of the Energy dashboard's
  individual devices, named as there. Where the Energy dashboard has a device
  *included in* another one — single plugs behind a main plug —
  `energy_untracked: true` shows the main device's row as its untracked rest:
  its power minus what the devices included in it draw, never below 0. The
  row reads "Name · untracked", and the header total no longer counts those
  devices twice. Only devices with a power sensor of their own can be
  subtracted; an excluded one still is.

```yaml
type: custom:m3-power-list-card
source: energy
energy_untracked: true
```

### Sorting, threshold, producers

- `threshold` (default `1` W) determines when a device counts as "active"
  — prevents sensor noise (e.g. 0.2 W) from showing up as active.
- `sort` sorts the active consumer rows: `power_desc` (default),
  `power_asc`, `name`, or `config` (order as configured).
- Entries with `type: producer` (e.g. a balcony solar unit) appear in
  their own, visually distinct section above the consumer list and don't
  count toward the consumers' sorting or total.
- `max_visible` (default `3`, `0` = all active) limits the visible consumer
  rows; the rest move into the collapsible section for inactive devices.
- The list smoothly reorders when crossing the threshold (respects the
  `animation` option and `prefers-reduced-motion`).

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `entities` | list | – | Manual sensor list (ignored if `auto_discover: true`) |
| `source` | `energy` | – | The power sensors the Energy dashboard has for its individual devices, named as there; `exclude_entities` still applies |
| `energy_untracked` | boolean | `false` | With `source: energy`: a device others are included in shows only what they leave untracked |
| `auto_discover` | boolean | `false` | Automatically pick up all sensors with `device_class: power` |
| `include_area` / `include_label` | string[] | – | Only for `auto_discover` — restrict to areas/labels |
| `exclude_area` | list\<string\> | – | Areas left out of discovery |
| `include_floor` / `exclude_floor` | list\<string\> | – | Floor filter for discovery: only these floors, or none of them |
| `exclude_label` | string[] | – | Leaves out what carries one of these labels, on the entity or its device; wins over `include_label`. Discovery only |
| `exclude_entities` | string[] | – | Only for `auto_discover` — exclude specific entities |
| `threshold` | number | `1` | Threshold in W above which a device counts as "active" |
| `sort` | `power_desc` \| `power_asc` \| `name` \| `config` | `power_desc` | Sorting of active consumers |
| `max_visible` | number | `3` | Max. visible active rows (`0` = all) |
| `show_idle_toggle` | boolean | `true` | Show the collapsible section for inactive/overflow devices |
| `show_idle` | boolean | `false` | List every device at all times, idle ones below the active ones, with no toggle |
| `name` | string | "Smart Plugs" | Displayed name |
| `icon` | string | `mdi:power-socket-de` | Icon in the icon tile |
| `subtitle` | string | "{active} of {total} active" | Subtitle override |
| `accent_color` | string | `#85b7eb`; `primary` on a card added from the card picker | Color of consumer icons/values |
| `producer_color` | string | `#f0a24a` | Producer-section color |
| `bar_tint_color` | string | accent color | Share-bar color |
| `text_color` / `secondary_text_color` | string | theme default | Name / subtitle & total |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Reorder animation; `auto`/`on` respect `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` |  | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |

</details>
