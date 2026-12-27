---
title: M3 Schedule Card
type: m3-schedule-card
category: household
display: Schedule
summary: A schedule helper for the week — days with the same times in one row, times to drag, step or type, saved by themselves with an undo, or as seven lanes or a 24-hour ring
table_order: 31
section_order: 72
---

Shows one of Home Assistant's schedule helpers and lets you change it where you
see it. Days with the same times share a row, so a change to the working week is
one change.

<img src="../images/schedule-card.png" alt="Schedule Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-schedule-card
entity: schedule.living_room_heating
```

A schedule helper is made under Settings → Devices & services → Helpers. It only
says "on" or "off"; what happens then is up to your automations.

### Changing times

Tap a row to open it. Only the open row can be dragged, so scrolling past the
card changes nothing.

- **Drag** a time to move it, or one of its ends to make it longer or shorter.
  It stops at its neighbour and at midnight.
- **Plus and minus** move the chosen end by one step; hold to go on.
- **Type** the time: tap the chosen start or end once more. An end before the
  start runs past midnight and is entered on the next day.
- **The day buttons** say which days the times apply to. A day you add gets
  these times; take it out again and it has its old ones back, as long as the
  row is open.
- **A new time**: the button, or tap a free spot and then the plus. It takes
  over what the time before it carries, such as the temperature.

With a keyboard the arrow keys move the focused time or end, with Shift by an
hour, and Delete removes it.

### Saving

A second and a half after the last change the card saves it. The arrow in the
header takes changes back, step by step, while the row is open. With
`save: confirm` nothing applies until you press "Save".

If saving fails, the old times come back and the message offers another try. If
someone else changes the schedule at the same time, both changes stay when they
are on different days; on the same day theirs stands and you can still take
yours.

Only administrators can change a schedule in Home Assistant. For everyone else,
for schedules written in YAML and with `read_only: true` the card shows the
times without letting you change them.

### Three layouts

<img src="../images/schedule-card-layouts.png" alt="The three layouts: grouped, week, ring" width="820">

- `layout: grouped` (the default): one row for each set of days with the same
  times.
- `layout: week`: seven lanes, each day in its place; the one you tap grows. The
  copy button puts its times on other days.
- `layout: ring`: one day as a 24-hour clock with midnight on top, and a small
  ring for each day to choose from.

### A value on the times

Each time of a schedule can carry additional data. The card shows the
`temperature` on it if there is one; `value_key` picks another entry and
`value_unit` its unit. The card does not change the value, and keeps everything
a time carries when you change the time.

```yaml
type: custom:m3-schedule-card
entity: schedule.fan
value_key: speed
value_unit: "%"
```

### Options

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | **required** | A `schedule` helper |
| `name` / `icon` | string | from the entity | |
| `layout` | `grouped` \| `week` \| `ring` | `grouped` | See above |
| `save` | `auto` \| `confirm` | `auto` | By itself after the last change, or with a button |
| `step` | number | `15` | Minutes of one step when dragging and with plus and minus. A typed time is taken to the minute |
| `read_only` | boolean | `false` | Show the times, change nothing |
| `value_key` | string | `temperature` | Which entry of a time's additional data is shown |
| `value_unit` | string | for a temperature Home Assistant's | |
| `first_weekday` | `monday` … `sunday` | from your profile | |
| `size` | `full` \| `row` \| `tile` \| `pill` | `full` | A compact size; a tap opens the card |
| `expand_mode` | `inline` \| `sheet` | `inline` | Open in place or as a popup |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | – | `false`, `240` | An opening card scrolls itself into view |
| `accent_color` | string | `primary` | |
| `text_color` / `secondary_text_color` / `card_background` | string | theme | |
| `glass_background` | boolean | `true` | |
| `animation` | `auto` \| `on` \| `off` | `auto` | |
| `radius` / `corners` | number / object | `28` | |

</details>
