---
title: M3 Inbox Card
type: m3-inbox-card
category: household
display: Inbox
summary: Home Assistant's notifications and your own notices in one list — the most urgent first, swiped away with an undo, and no card when there is nothing
table_order: 30
section_order: 71
---

What needs looking at, in one place: Home Assistant's own notifications and
notices you define yourself, such as "roof window open and it rains". The most
urgent one is on top, and swiping takes an entry away. With nothing to show there is no
card, and the cards below move up.

<img src="../images/inbox-card.png" alt="Inbox Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-inbox-card
```

That alone shows Home Assistant's notifications.

### Three layouts

<img src="../images/inbox-card-layouts.png" alt="The three layouts: groups, list, stack" width="820">

- `layout: groups` (the default): under the headings "Needs you now", "Notices"
  and "Home Assistant". Every row is alike and has its way out at the end; a tap
  opens it, with its text and buttons.
- `layout: list`: one list. The first entry is open with its button if it is
  critical or a warning, the rest is one line each.
- `layout: stack`: one entry at a time, the card keeps its height. "Later" puts
  it at the back of the pile, swiping takes it away. The header says where you
  are and how many are urgent, if more than one is.

### Your own notices

```yaml
type: custom:m3-inbox-card
rules:
  - title: Roof window open, it rains
    text: The bathroom window is open.
    icon: mdi:window-open-variant
    conditions:
      - entity: binary_sensor.bathroom_window
        state: "on"
      - entity: binary_sensor.rain
        state: "on"
    actions:
      - name: Close window
        icon: mdi:window-closed-variant
        tap_action:
          action: perform-action
          perform_action: cover.close_cover
          target:
            entity_id: cover.bathroom_window
  - title: Water in the basement
    level: critical
    conditions:
      - entity: binary_sensor.basement_leak
        state: "on"
  - title: Humid for half an hour
    level: info
    for: 30
    conditions:
      - condition: numeric_state
        entity: sensor.bathroom_humidity
        above: 70
```

- A notice stands while **all** its conditions hold, and goes by itself; for a
  moment it says "Done". The conditions have the form of a dashboard card's
  visibility: `state` / `state_not`, `numeric_state` with `above` / `below` (a
  number or an entity), and `and`, `or`, `not` around others.
- `level` decides the order, the colour and the shape of the icon: a burst for
  `critical`, a soft triangle for `warning`, a circle for `info`. Home
  Assistant's notifications have a square.
- An entity that cannot be reached meets no condition, so a dead battery does not
  report an open window. Ask for it by name to be told: `state: unavailable`.
- `title` and `text` take templates: `{{ states('sensor.washer_time') }}`.
- **The card only looks while a dashboard is open.** For a message on the phone
  you still need an automation.

### Taking an entry away

Swipe it to either side, or open it and use its button; with a mouse there is a
cross at the end of the row, on the keyboard the delete key. "Undo" is there for
six seconds.

- **A notification of Home Assistant is deleted, for everyone in the house.**
  Home Assistant keeps no copy and does not tell users apart, so the card only
  sends the deletion once the time to undo is over.
- **A notice of your own is hidden, for you alone**, on all your devices, until
  its conditions have ended and begin again. From the button also for an hour
  or until six in the morning.
- A `critical` one comes back after an hour if it still holds.
- Where the beginning is not known, with a measured value for example, hiding
  ends after a day at the latest.

### Smaller

`size: row`, `tile` or `pill` show the most urgent entry's shape and how many
there are; a tap opens the whole card. With `collapsible` the card folds to its
header instead.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `name` | Inbox | |
| `icon` | `mdi:inbox-full-outline` | The icon in the header |
| `notifications` | `true` | Home Assistant's own notifications |
| `notifications_exclude` | — | List of titles or ids to leave out; `*` stands for anything, as in `config_entry_*` |
| `rules` | — | Your own notices, see below |
| `layout` | `groups` | `groups`, `list` or `stack`, see above |
| `max_items` | `5` | How many entries before "Show more"; not in the stack |
| `open_first` | by `layout` | `urgent`: the first entry is open if it is critical or a warning (default in the list). `never` (default in groups), `always` |
| `when_empty` | `hide` | `row` keeps a quiet "All done" |
| `show_header` | `auto` | `auto`: no header above a single entry. `true`, `false` |
| `show_clear_all` | `true` | The button that deletes all of Home Assistant's notifications, from two on |
| `swipe` | `true` | Swipe entries away |
| `size` | `full` | `full`, or a compact card: `row`, `tile`, `pill` |
| `expand_mode` | `inline` | Where a compact or folded card opens: in place, or `sheet` for the bottom sheet |
| `collapsible` | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | `false`, `240` | An opening card scrolls itself into view |
| `detail_mode` | `sheet` | What a button with `more-info` opens |
| `accent_color` | `primary` | Header and quiet notices |
| `text_color`, `secondary_text_color`, `card_background` | theme | |
| `animation` | `auto` | `auto` follows the system's reduce-motion setting; `off` stops every transition |

A rule:

| Option | Default | What it does |
| --- | --- | --- |
| `title` | — | Required |
| `text` | — | Shown whole once the entry is open |
| `conditions` | — | Required; all of them have to hold |
| `level` | `warning` | `critical`, `warning` or `info` |
| `for` | `0` | Minutes the conditions have to hold first |
| `icon`, `color` | by `level` | |
| `actions` | — | Two at most: `name`, `icon`, `tap_action` |

</details>
