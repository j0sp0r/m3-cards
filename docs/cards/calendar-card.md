---
title: M3 Calendar Card
type: m3-calendar-card
category: household
display: Calendar
summary: Agenda and month grid for any number of calendars
table_order: 14
section_order: 34
---

An agenda and a month grid for any number of calendars, in this suite's design
language.

<img src="../images/calendar-card.png" alt="Calendar Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-calendar-card
entities:
  - calendar.family
  - calendar.work
```

A bare entity id is accepted alongside the full object, because that is what
people write first:

```yaml
entities:
  - entity: calendar.family
    name: Family
    color: "#85b7eb"
  - calendar.work
```

Without a colour each calendar takes one from a palette, in order.

### The two views

`view` is `agenda` or `month`; the switch in the header changes it, and
`show_view_switch: false` fixes it.

The **agenda** groups by day, with "Today" in the accent colour, then
"Tomorrow", then weekday names. Each row carries the start time above the end
time, a bar in its calendar's colour, the title and the location. A running
event is tinted and carries a **now** badge; a finished one fades. `max_events`
caps the list and adds a "+n more" line.

<img src="../images/calendar-card-month.png" alt="Calendar Card, month view" width="440">

The **month** grid draws up to three dots per day in the calendars' colours, a
third dot becoming a "+" when there are more. Today is tinted, a tapped day
fills with the accent colour and lists its events below the grid. The week
starts on whatever `hass.locale.first_weekday` says.

### Where the events come from

`calendar.get_events`, not the entity attributes — those carry only the next
event, which is no use for a list. Results are cached for five minutes, shared
between cards, and re-read when a calendar entity changes state.

A calendar that cannot be reached is named in a line under the header rather
than silently dropped: showing four of five calendars without saying so would be
worse than saying so.

### Multi-day and all-day events

A multi-day event appears under **every** day it touches, with "day 2 of 3"
where the location would be — a Tuesday showing nothing while a three-day trip
runs would be wrong. In the month grid it puts a dot on each of its days.

An all-day event shows **all day** in its calendar's colour instead of a time.
It never carries the *now* badge: "running right now" needs a time, and under a
heading that already says Today the badge would say nothing.

### Per calendar: marker, title filter, all-day expiry

With many calendars the colour bar alone is hard to tell apart. `label` puts a
marker in front of each of a calendar's titles: an emoji or a short tag, an
`mdi:` icon, or an entity id — a person's profile picture, their initial when
there is none. `include` keeps only the events whose title contains one of its
words, `exclude` leaves out those that do (both case-insensitive, a
comma-separated string or a list) — a team calendar narrowed to your own
events. `all_day_until` takes today's all-day events off the list from that
time on: the bin collection that is done by midday. All four are in the editor
under each calendar.

```yaml
type: custom:m3-calendar-card
entities:
  - entity: calendar.family_anna
    label: person.anna
  - entity: calendar.bins
    label: "🗑️"
    all_day_until: "12:00"
  - entity: calendar.work_team
    include: Müller
```

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `entities` | — | Required. Entity ids or `{entity, name, color, text_color, label, include, exclude, all_day_until}`; `text_color` colours the titles of that calendar's events, the rest as described above |
| `view` | `agenda` | `agenda` or `month` |
| `show_view_switch` | `true` | The Agenda / Month control in the header |
| `days_ahead` | `7` | Agenda window, 1–30 |
| `max_events` | `0` | 0 shows everything in the window |
| `hide_past_today` | `false` | Hide today's finished events instead of fading them |
| `show_adjacent_days` | `true` | Draw the neighbouring months' days in the grid |
| `show_next_chip` | `false` | Header chip with the next event and how far off it is |
| `show_calendar_filter` | `false` | A chip per calendar under the header that switches it off and on; each device remembers its choice |
| `show_add_event` | `false` | A + button in the header for a new event — title, calendar, day, all-day or a time — through `calendar.create_event`. Shown only where a calendar takes new events (Local Calendar, CalDAV, Google and others) |
| `show_calendar_name` | `false` | The event's calendar after its location (agenda) or before its time (the month's day list) |
| `all_day_style` | `default` | All-day events in the agenda: `default` gives them the time column with an "all day" label, `compact` a slim row of only the bar, the marker and the title — for days with several of them |
| `font_scale` | `1` | Size of the event text, 0.75–2 — times, titles, day headings, the day list. `1.4` suits a wall panel; the header stays as it is |
| `tap_action` | `detail` | `detail`, `more-info`, `navigate`, `none` |
| `navigation_path` | `/calendar` | Where `navigate` goes, and the dialog's button |
| `collapsible` | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. |
| `expand_mode` | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `animation` | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |

</details>
