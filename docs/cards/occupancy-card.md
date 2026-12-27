---
title: M3 Occupancy Card
type: m3-occupancy-card
category: presence
display: Occupancy
summary: Room-by-room presence with an activity timeline
table_order: 1
section_order: 23
---

Room-by-room presence. Each row is a room; it counts as occupied when any of
its sensors is `on`. Auto-discovery groups `binary_sensor`s of
`device_class: occupancy`/`motion`/`presence` by area (falling back to device,
then to the individual sensor), and an optional activity timeline shows when
each room was busy over the last few hours.

<img src="../images/occupancy-card.png" alt="Occupancy Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-occupancy-card
auto_discover: true
# or a manual list (turn auto_discover off):
# sensors:
#   - entity: binary_sensor.living_room_presence
#     name: Living room
```

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `auto_discover` | boolean | `true` | Find occupancy/motion/presence sensors automatically |
| `include_area` | list | – | Restrict discovery to these areas |
| `exclude_area` | list\<string\> | – | Areas left out of discovery |
| `include_floor` / `exclude_floor` | list\<string\> | – | Floor filter for discovery: only these floors, or none of them |
| `include_label` / `exclude_label` | list | – | Only sensors carrying one of these labels / none carrying one, on the entity or its device; an excluded label wins |
| `exclude_entities` | list | – | Sensors to skip |
| `sensors` | list | – | Manual rooms: `{ entity, name, icon }` (wins over discovery) |
| `sort` | `occupied_first` \| `name` \| `last_active` | `occupied_first` | Row order |
| `name_source` | `full` \| `entity` \| `device` \| `area` | `area` | What a found row with one sensor is called; a row with several keeps the area's name: the full name, without the device's name in front, the device's name alone, or the area's |
| `group_by_floor` | `false` | A heading per floor (in Home Assistant's order), the rooms under it in the card's order; rooms without a floor last |
| `show_timeline` | boolean | `true` | Activity timeline under the rows |
| `timeline_hours` | number | `3` | Hours the timeline covers (1–24) |
| `max_visible` | number | – | Cap visible rows, rest collapsible |
| `notify_service` / `notify_enabled` | – | – | Optional per-sensor "occupancy detected" push (off by default) |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` |  | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |

</details>
