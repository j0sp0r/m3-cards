---
title: M3 History Card
type: m3-history-card
category: system
display: History
summary: Several entities' states as timelines below each other — doors, switches, a washing machine — read together at any moment
table_order: 8
section_order: 70
---

What was open, on or running, and when: one timeline per entity, below each
other on one time axis, like Home Assistant's history graph. A finger along any
bar reads all of them at that moment — a line through every row, the time below
and each entity's state then, with how long it lasted. A tap on a name opens
the entity's details.

<img src="../images/history-card.png" alt="History Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-history-card
entities:
  - binary_sensor.front_door
  - binary_sensor.terrace_door
  - cover.garage_door
  - entity: sensor.washing_machine
    icon: mdi:washing-machine
```

Anything whose states are words works: doors, windows, motion, switches,
lights, covers, locks, people, vacuums, a machine's status. The active state of
a pair is drawn in the entity's colour and the other left as the bare track, so
a door's bar shows when it was open. With more states each has its colour, the
same as in the detail sheet, and "off", "idle" and the like stay bare. Where
the bar is an outlined, hatched block nothing is known: the entity was unavailable, or it is
before the recorder's first entry. Dropouts too short to show are left out;
sliding along the bar still names them. Buttons, scenes and events are a mark for
each time they happened.

The bars follow Home Assistant's own history: changes appear as they happen,
and how far back they go is the recorder's to decide (`purge_keep_days`, ten
days unless changed).

### Colours and names for states

`states` are the status card's rules — `value`, `regex`, `above` or `below`,
with `color`, `icon` and `label`. The first that matches wins, and one without
a condition covers the rest. On the card they hold for every entity, on an
entity for that one, before the card's:

```yaml
type: custom:m3-history-card
entities:
  - entity: sensor.washing_machine
    states:
      - value: run
        label: Washing
        color: blue
      - value: finished
        label: Empty me
        color: orange
  - entity: binary_sensor.front_door
    color: red
```

### Numbers

A number has no states to draw. Rules turn it into bands — a battery red below
20 %, orange below 50 %, green above:

```yaml
type: custom:m3-history-card
entities:
  - entity: sensor.phone_battery
    states:
      - below: 20
        color: red
      - below: 50
        color: orange
      - color: green
```

For a curve there is the [multi graph card](multi-graph-card.md).

### Smaller

`layout: inline` puts the name beside its bar, and `height` makes the bars
thinner:

```yaml
type: custom:m3-history-card
layout: inline
height: 12
value: duration          # how long each was active
ranges: [24h]            # one range, so no picker
entities:
  - binary_sensor.front_door
  - switch.desk
```

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `entities` | list | – | **Required.** The timelines from top to bottom: an id, or an object with `entity`, `name`, `icon`, `color` and `states` |
| `name` / `icon` | string | "History" | Title and header icon |
| `show_header` | boolean | `true` | The header |
| `show_subtitle` | boolean | `true` | What changed last, and when, under the title |
| `states` | list | – | Colour, icon and text by state for every entity, see above |
| `ranges` | list of `6h` / `12h` / `24h` / `48h` / `7d` / `30d` | `[24h, 7d]` | The periods offered below the timelines |
| `default_range` | one of `ranges` | the first | The period on opening |
| `show_ranges` | boolean | `true` | The picker; with one range there is none anyway |
| `layout` | `stacked` \| `inline` | `stacked` | The name above its bar, or beside it |
| `value` | `state` \| `duration` \| `changes` \| `none` | `state` | At the end of each name: the state now, how long it was active in the period, how often it changed, or nothing |
| `height` | number | `20` | A bar's height in px, 8 to 48 |
| `max_visible` | number | `0` | Rows before "Show N more"; 0 shows all |
| `show_axis` | boolean | `true` | The times below the bars |
| `accent_color` | string | `primary` | The header icon and the chosen period |
| `collapsible` / `default_collapsed` | boolean | `false` | Folds to the header |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | Scroll the card into view when it unfolds, clear of a docked navbar; how long that takes, in ms |
| `detail_mode` | `sheet` \| `more_info` | `sheet` | What a tap on a name opens |
| `text_color` / `secondary_text_color` | string | theme default | Text colours |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Respects `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |

</details>
